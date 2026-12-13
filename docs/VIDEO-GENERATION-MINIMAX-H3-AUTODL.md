# MiniMax H3 视频生成：AutoDL 部署方案

> 状态：AutoDL 部署与集成手册。仓库已包含桌面端视频工坊和 FastAPI 网关起步代码，但不包含 AutoDL GPU 实例、H3 权重或已配置好的 ComfyUI 工作流。部署者仍需按实际模型与工作流完成配置和验收。
>
> 推荐路线：**AutoDL 单卡 RTX 5090 32GB（量化 + CPU offload）+ 最新 ComfyUI 原生 H3 节点 + MiniMax H3 ComfyUI 量化权重 + 本仓库 FastAPI 网关**。先用 T2VA/FL2VA 跑通，再按需启用 Ref2VA。预算充足时优先选择 48GB/80GB 显存实例，减少 offload。

## 1. 为什么采用这套方案

MiniMax H3 不是普通的单一 T2V 模型，而是一套音视频多模态生成系统：

| 模型 | 用途 | AniForge 场景 |
|---|---|---|
| H3-Base-FL2VA | 文本生成视频；可选首帧、尾帧或首尾帧 | 从分镜关键帧生成镜头片段 |
| H3-Base-Ref2VA | 使用图片、视频、音频作为参考生成 | 角色外观、服装、场景和动作参考一致性 |

H3 原生生成视频与立体声音频，支持 4–15 秒片段。官方将任务划分为 T2VA（纯文本）、FL2VA（可选首帧/尾帧）和 Ref2VA（多模态参考）；Ref2VA 最多支持 9 张图片、3 段视频和 3 段音频。开源 H3-Base 本地工作流以 768p 为基线；官方完整 2K 流程还需要托管的 H3-Context-IR 和 H3-Regenerate-2K 阶段。

本项目选择 ComfyUI 而不是直接把模型加载进 Tauri：
- ComfyUI 已有 H3 工作流节点和可视化调试能力。
- API 工作流可版本化，便于复现镜头生成参数。
- 模型、显存和 CUDA 依赖都留在 AutoDL，桌面端只负责提交任务与管理素材。
- 以后可替换为 SGLang/vLLM 或云端 H3 API，不改变桌面端的任务模型。

## 2. AutoDL 实例规格

### 推荐实例

| 项目 | 建议 |
|---|---|
| GPU | 1 × RTX 5090 32GB |
| CPU / 内存 | 16 vCPU 起；系统内存建议 128GB 或以上，至少预留充足 CPU offload 空间 |
| 系统盘 | 50GB 起，用于系统、Python、ComfyUI |
| 数据盘 | 200GB 起，推荐 300–500GB；模型、缓存、输入输出必须放数据盘 |
| 系统 | Ubuntu 22.04/24.04，使用 AutoDL 提供的 NVIDIA CUDA PyTorch 镜像 |
| 推理界面 | ComfyUI，固定可复现版本并在验收后保存环境镜像 |

**显存说明：** 5090 32GB 是采用消费卡量化模型与 CPU offload 的成本优先路线，不等同于 BF16 全量常驻显存。若 AutoDL 有预算充足的 80GB GPU（例如 A100 80GB/H100 80GB），优先选择 80GB 级别以降低 offload 压力。不同 ComfyUI 节点版本、分辨率、帧数和参考素材会改变峰值显存；首次部署必须先做短片冒烟测试。

32GB 显存应采用 pruned INT8/FP8/NVFP4 等适配 ComfyUI 的量化组合，并启用模型 offload；模型权重与文本编码器的显存占用叠加后，仍可能超过显存容量。量化文件的来源、精度和兼容性必须逐项核对。

## 3. 目录规划

将模型与生成素材放在 AutoDL 数据盘（以下假设为 `/root/autodl-tmp`）：

```text
/root/autodl-tmp/h3/
├── cache/
│   ├── huggingface/
│   ├── pip/
│   └── torch/
├── models/                 # H3 模型文件或指向 ComfyUI 模型目录的软链接
├── input/                  # AniForge 上传的关键帧/参考素材
├── output/                 # 最终视频
├── workflows/              # FL2VA / Ref2VA API JSON
├── deploy/                 # 启动、检查、备份脚本
├── logs/
└── tmp/
```

初始化：

```bash
mkdir -p /root/autodl-tmp/h3/{cache/huggingface,cache/pip,cache/torch,models,input,output,workflows,deploy,logs,tmp}
export HF_HOME=/root/autodl-tmp/h3/cache/huggingface
export HUGGINGFACE_HUB_CACHE=/root/autodl-tmp/h3/cache/huggingface/hub
export PIP_CACHE_DIR=/root/autodl-tmp/h3/cache/pip
export TORCH_HOME=/root/autodl-tmp/h3/cache/torch
export TMPDIR=/root/autodl-tmp/h3/tmp
```

不要把约 60GiB 的模型下载到系统盘。AutoDL 环境镜像通常不等于数据盘备份，需分别保存环境镜像和数据盘/模型文件。

## 4. 安装与模型准备

### 4.1 安装 ComfyUI

1. 从 AutoDL 控制台创建实例，先确认 GPU、驱动、数据盘挂载。
2. 在数据盘创建 ComfyUI 目录并拉取官方仓库：
   ```bash
   cd /root/autodl-tmp
   git clone https://github.com/Comfy-Org/ComfyUI.git
   cd ComfyUI
   python -m venv --system-site-packages .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
   使用 AutoDL 镜像自带 PyTorch/CUDA 环境时，先确认 venv 能识别 torch 与 CUDA；不要在不匹配的情况下盲目升级 PyTorch。
3. 将 ComfyUI 模型目录放到数据盘：
   ```bash
   mkdir -p /root/autodl-tmp/h3/models
   mv models /root/autodl-tmp/h3/models/comfyui-models
   ln -s /root/autodl-tmp/h3/models/comfyui-models models
   ```
   如果 models 目录原本不存在，先创建空目录再按需配置 ComfyUI 的模型路径。
4. 基础 T2V/I2V/R2V 工作流要求 ComfyUI 0.30.0+；建议使用最新 Nightly，避免核心 H3 节点尚未进入 Stable 的情况。若选用 pruned_w6a8 权重，需要 ComfyUI 0.38.0+。
5. 启动 ComfyUI 并只监听本机回环地址：
   ```bash
   python main.py --listen 127.0.0.1 --port 8188
   ```
6. 在 ComfyUI Template Library → Video → MiniMax H3 选择 T2V / I2V / R2V 模板，按提示下载对应模型。先跑通一个草稿视频，再导出 API Format JSON。
7. 记录 ComfyUI commit、Python、PyTorch、CUDA、H3 权重版本和模板 JSON SHA-256。不要在可用环境上直接执行无版本约束的全量升级。

硬件与环境检查：

```bash
nvidia-smi
free -h
df -h
python - <<'PY'
import torch
print("torch:", torch.__version__)
print("cuda:", torch.version.cuda)
print("cuda available:", torch.cuda.is_available())
print("gpu:", torch.cuda.get_device_name(0) if torch.cuda.is_available() else "none")
PY
```

### 4.2 模型选择

优先从官方 ComfyUI H3 工作流模板弹出的模型下载器选择权重，或从 Comfy-Org/MiniMax-H3 手动下载。只下载当前工作流使用的 FL2VA / Ref2VA Transformer、文本编码器、视频 VAE 和音频 VAE，不要下载仓库中所有精度变体。

官方 ComfyUI 指南列出的 Transformer 选择：

| 权重变体 | 文件大小参考 | 说明 |
|---|---:|---|
| pruned_w6a8 | 16 GB | 最小 INT8 路径，需 ComfyUI 0.38.0+ |
| pruned_int8_convrot | 21 GB | 官方模板默认选项 |
| pruned_fp8_scaled | 21 GB | FP8 量化版本 |
| pruned_bf16 | 40 GB | 未量化 pruned |
| bf16 | 66 GB | 完整 BF16 |

FL2VA 与 Ref2VA 均有对应变体。视频 VAE、音频 VAE 也需要单独下载；官方模板使用 INT8 视频 VAE 与 FP32 音频 VAE。请优先使用模板推荐的配套文件，不要把旧版教程中的模型文件名直接套用到当前模型仓库。

**AutoDL 选择建议：**
- RTX 5090 32GB：优先采用 Comfy-Org 当前模板支持的量化组合。官方模型卡对支持 CUDA 13.0 的环境优先推荐 `int8_convrot`；不能使用时再考虑 `fp8_scaled` 或模板明确支持的更小量化版本，并启用 CPU offload。先用 0.4MP 草稿分辨率和短时长验收，再逐步提高到约 1MP。
- 48GB / 80GB 显存：可减少 offload，允许更高分辨率或更宽松的推理设置。
- 不要只按 Transformer 文件大小估算显存。Qwen3-VL 文本编码器、视频/音频 VAE、激活与工作区同样占用显存和系统内存。

下载前记录 Hugging Face repo、revision、具体文件名、文件大小和 SHA-256。只下载实际工作流需要的模型文件；模型缓存、权重与输出均放数据盘。

### 4.4 复用已有模型文件：软链接而不是重复下载

如果 AutoDL 实例中已经存在完整且版本匹配的 H3 权重，可以把 ComfyUI 的模型文件链接到原文件。软链接只创建目录项，不复制权重，也不会减少模型本身所需的磁盘空间或显存。

先检查源目录是否真实可访问：

```bash
find /root/autodl-tmp /root -type f \\( \
  -name 'minimax_h3_fl2va_pruned_int8_convrot.safetensors' -o \
  -name 'minimax_h3_ref2va_pruned_int8_convrot.safetensors' -o \
  -name 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors' -o \
  -name 'minimax_h3_video_vae_int8_convrot.safetensors' -o \
  -name 'minimax_h3_audio_vae_fp32.safetensors' \\) 2>/dev/null
```

将找到的文件路径作为源文件，按下表链接到 ComfyUI：

| 文件 | ComfyUI 目标目录 |
|---|---|
| `minimax_h3_fl2va_pruned_int8_convrot.safetensors` | `models/diffusion_models/` |
| `minimax_h3_ref2va_pruned_int8_convrot.safetensors` | `models/diffusion_models/` |
| `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` | `models/text_encoders/` |
| `minimax_h3_video_vae_int8_convrot.safetensors` | `models/vae/` |
| `minimax_h3_audio_vae_fp32.safetensors` | `models/vae/` |

示例（请把源路径替换成 find 找到的实际路径）：

```bash
COMFY=/root/autodl-tmp/ComfyUI
SOURCE=/root/autodl-tmp/shared-models/MiniMax-H3
mkdir -p "$COMFY/models/diffusion_models" "$COMFY/models/text_encoders" "$COMFY/models/vae"
ln -sfn "$SOURCE/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors" "$COMFY/models/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors"
ln -sfn "$SOURCE/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors" "$COMFY/models/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors"
ln -sfn "$SOURCE/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors" "$COMFY/models/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
ln -sfn "$SOURCE/vae/minimax_h3_video_vae_int8_convrot.safetensors" "$COMFY/models/vae/minimax_h3_video_vae_int8_convrot.safetensors"
ln -sfn "$SOURCE/vae/minimax_h3_audio_vae_fp32.safetensors" "$COMFY/models/vae/minimax_h3_audio_vae_fp32.safetensors"
find -L "$COMFY/models" -type l -print
```

**重要限制：**
- 软链接只有在目标文件已经存在、当前实例有读取权限且挂载路径在 ComfyUI 运行环境内可见时才有效。
- AutoDL「公开数据」文档描述的常规流程是把公开数据复制 / 解压到实例数据盘，并没有保证一个对所有实例都可用的只读公共模型挂载路径。因此不能假设某个公开数据路径可直接软链接；先用 `test -r "$SOURCE/具体文件名"` 验证。
- 如果 ComfyUI 在 Docker 容器中运行，宿主机源路径还必须 bind-mount 到容器内，并在容器内创建 / 解析软链接；宿主机可见不代表容器内可见。
- 不要把软链接指向临时下载目录或会在关机 / 回收时消失的缓存。若源文件在系统盘而系统盘镜像被替换，链接会失效。优先使用持久化数据盘中的既有模型文件。
- AutoDL 保存的系统镜像不包含数据盘内容；镜像与模型数据需分别管理。

### 4.3 工作流

准备两份 ComfyUI **Save (API Format)** JSON：

- workflows/h3-fl2va-api.json：本地 API 工作流，支持纯文本与首帧/尾帧控制。
- workflows/h3-ref2va-api.json：参考生成工作流，支持角色/场景图片，以及工作流节点支持的视频、音频参考。

ComfyUI 官方工作流模板包括 video_minimax_h3_t2v.json、video_minimax_h3_i2v.json、video_minimax_h3_r2v.json，以及 API 模板 api_minimax_h3_t2v.json、api_minimax_h3_r2v.json、api_minimax_h3_flf2v.json。建议先从官方模板导出 API JSON，再按网关配置映射节点 ID。

将工作流中正向提示词、负向提示词、seed、首帧/尾帧/参考素材、时长和分辨率输入节点设为可由 API 覆盖的参数。对于多张参考图/多段参考音视频，H3_INPUT_MAP 可配置为多个 [node_id, input_name] 路径，由网关将上传文件依次分配到对应节点。H3 时长按 24 FPS 的 17k+5 帧网格向上取整；例如模板默认 5 秒会输出 124 帧。宽高建议使用 32 的倍数，16:9 的约 1MP 设置为 1344×768。不要使用普通 UI workflow JSON 代替 API JSON。

## 5. 网络与安全：不要直接暴露 ComfyUI

推荐拓扑：

```text
AniForge AI (Tauri)
    │ HTTPS + API Token
    ▼
AutoDL 公网入口 / 受控隧道
    │
    ▼
FastAPI Video Gateway (鉴权、任务映射、文件传输)
    │ 127.0.0.1
    ▼
ComfyUI API (默认 8188)
    │
    ▼
MiniMax H3 FL2VA / Ref2VA
    │
    ▼
/root/autodl-tmp/h3/output
```

安全要求：
- ComfyUI 只监听 `127.0.0.1`，不直接开放到公网。
- 网关负责 API Token 校验、请求大小限制、任务状态映射和下载授权。
- AutoDL SSH 连接凭据、网关 Token、MiniMax 云 API Key 只放在服务端环境变量或权限为 `0600` 的私有配置中，禁止提交到 Git。
- 生产环境使用 HTTPS。临时调试优先 SSH 隧道，不要把 ComfyUI 无鉴权端口暴露到公网。
- 上传素材限制大小、类型、数量与时长；校验文件名，避免路径穿越。输出下载链接应有有效期或鉴权。

## 6. AniForge 与服务端 API 契约

桌面端已增加「视频工坊」及「模型设置 → 服务与提示词中心 → MiniMax H3 视频生成服务」配置。视频服务使用独立 Token，不复用图像生成 API Key：

| 配置项 | 说明 |
|---|---|
| Provider | AutoDL MiniMax H3 Gateway（当前实现） |
| Gateway URL | FastAPI 网关 HTTPS 地址 |
| API Token | AniForge 到网关的独立令牌 |
| Submit Path | 默认 `/api/v1/video/jobs` |
| Job Path | 默认 `/api/v1/video/jobs/{job_id}` |
| Cancel Path | 默认 `/api/v1/video/jobs/{job_id}/cancel` |
| Download Path | 默认 `/api/v1/video/jobs/{job_id}/download` |
| Default Workflow | `fl2va` 或 `ref2va` |
| Poll Interval | 任务状态轮询间隔 |

本仓库已提供网关起步实现：services/h3-gateway/app.py，依赖清单、.env.example 与操作说明位于同目录。它实现 Token 鉴权、任务记录、ComfyUI 提交/轮询、上传与 MP4 下载。部署时必须把工作流节点 ID/输入名替换成你导出的实际 API JSON 节点；.env.example 中的 ID 只是占位示例。当前实现为单实例单 worker 起步服务，尚未达到多租户生产级队列能力。

建议网关接口：

### 创建任务

`POST /api/v1/video/jobs`，`multipart/form-data`：

- `workflow`: `fl2va` 或 `ref2va`
- `prompt`, `negative_prompt`
- `duration_seconds`: 4–15
- `aspect_ratio`: 例如 `16:9`
- `seed`: 可选整数；`-1` 表示随机
- `first_frame`, `last_frame`: FL2VA 可选文件
- `reference_images[]`, `reference_videos[]`, `reference_audios[]`: Ref2VA 可选文件
- `project_id`, `storyboard_id`: AniForge 关联标识

成功返回：

```json
{
  "job_id": "server-generated-id",
  "status": "queued",
  "workflow": "fl2va",
  "created_at": "2026-01-01T00:00:00Z"
}
```

### 查询任务

`GET /api/v1/video/jobs/{job_id}`：

```json
{
  "job_id": "server-generated-id",
  "status": "queued|running|succeeded|failed|cancelled",
  "progress": 0,
  "stage": "queued|encoding|sampling|decoding|saving",
  "error": null,
  "video": null
}
```

完成后 `video` 返回文件名、MIME type、时长、宽高、帧率、音频信息与受控下载路径。网关内部映射 ComfyUI 的 `prompt_id`，通过 `/history/{prompt_id}` 读取执行结果，通过 `/view` 下载生成文件。

### 取消任务与下载

- `POST /api/v1/video/jobs/{job_id}/cancel`：请求取消队列任务；正在执行的任务可能需要由网关调用 ComfyUI 队列管理接口。
- `GET /api/v1/video/jobs/{job_id}/download`：鉴权后流式下载 MP4，不能直接把 ComfyUI 文件系统路径交给桌面端。

### 任务持久化

网关应使用 SQLite 或轻量数据库持久化 `job_id`、ComfyUI `prompt_id`、项目/分镜 ID、工作流版本、seed、最终提示词、状态、错误和输出文件元数据。ComfyUI 队列本身不应被当作长期任务数据库。服务重启后应能从 ComfyUI history 与输出目录恢复可识别任务。

## 7. 漫剧工作流建议

1. 剧本生成 → 分场 → 分镜拆解。
2. 角色/场景设定图生成并由用户确认，作为参考素材库。
3. 为每个分镜生成静帧关键帧；重要镜头人工确认首帧/尾帧。
4. 用 FL2VA 生成 4–15 秒镜头片段，优先从首帧控制开始；需要明确动作落点时再提供尾帧。
5. 对角色一致性要求高的镜头使用 Ref2VA，传入角色设定图、服装图和场景参考。
6. 每次生成保存工作流版本、模型版本、提示词、负向提示词、seed、关键帧和输出视频。
7. 对超过 15 秒的场景拆成多个镜头生成，再由后续时间线模块拼接；不要要求一个 H3 请求一次生成完整长场景。

H3 能生成原生音频，但漫剧对白、角色配音和音色锁定仍由独立 TTS / 音频后期模块负责，不要把原生环境音等同于完整角色配音系统。AniForge 桌面端已支持视频任务提交、状态轮询、预览与下载，并可将已完成视频按分镜顺序导入时间线；对白 TTS、音频素材上传、淡入淡出、语音优先背景音乐 ducking、字幕同步与 FFmpeg 成片渲染也已接入。

## 8. 启动、验收与运维

ComfyUI 启动参数与具体 H3 节点版本绑定，按官方 H3 ComfyUI 教程提供的启动方式运行。服务启动后至少检查：

- `/system_stats` 返回成功，GPU 可见。
- `/queue` 可正常读取。
- FL2VA、Ref2VA 工作流中的所有节点均已安装。
- 五类模型文件均能被 loader 正确识别。
- 用低分辨率/短时长做一次 FL2VA 文生视频。
- 用一张角色参考图做一次 Ref2VA 冒烟测试。
- 输出 MP4 可解码，视频帧率/时长正常，音轨存在且可播放。
- 重启 ComfyUI 和网关后，历史任务和已完成输出仍可查询。

建议使用 `screen` 或 `systemd` 管理进程，日志写入数据盘；定期清理临时缓存但不要自动删除项目关联输出。模型文件和工作流 JSON 应有独立备份。

## 9. 质量与成本控制

- 固定模型 revision、工作流 JSON、seed、帧率、时长和宽高比，方便复现。
- 用角色参考图和首尾帧控制减少人物漂移与动作跳变；seed 不能保证跨模型/版本完全一致。
- 先低成本短片验证动作与构图，再提高时长或分辨率。
- 同一 GPU 建议串行执行 H3 任务；网关维护有界队列，避免多个大任务同时抢显存。
- 记录每个任务的排队时间、推理时间、峰值显存、输出大小和失败原因，用真实数据估算 AutoDL 费用。
- 关机前确认任务已结束、结果已下载/备份；AutoDL 计费和实例回收策略以控制台当前规则为准。

## 10. 授权与内容安全

部署前阅读 MiniMax H3 当前 Community License 和 Acceptable Use Policy。按官方 ComfyUI H3 指南：使用自有硬件在美国、欧盟、英国或韩国进行商业用途，或年收入超过 2,000 万美元，需取得相应商业许可；其他地区且年收入低于该门槛的商业用途可能适用免费社区许可，但需在产品中标注 “Powered by MiniMax H3”。通过 Comfy Cloud 生成的内容另按其商业许可规则执行。正式上线前务必核对你所在地区、产品收入、输出使用地区和最新许可证，不要仅凭此摘要判断商业授权。

## 11. 官方资料与参考部署

- MiniMax H3 官方仓库：<https://github.com/MiniMax-AI/MiniMax-H3>
- 官方模型：<https://huggingface.co/MiniMaxAI/MiniMax-H3>
- 官方 H3 部署/工作流教程：<https://design.minimax.io/h3>
- Comfy-Org H3 ComfyUI 权重：<https://huggingface.co/Comfy-Org/MiniMax-H3>
- 官方 ComfyUI H3 教程：<https://docs.comfy.org/tutorials/video/minimax/minimax-h3>
- H3 集成索引及显存量化参考：<https://github.com/MiniMax-AI/awesome-minimax-h3-integration>
- 社区 AutoDL 部署参考：<https://github.com/JuneYaooo/minimax-h3-autodl>

> 版本提示：H3、ComfyUI 节点和 CUDA 依赖仍在演进。本文锁定的是可复现部署策略，不应将示例版本号永久化；每次升级先复制环境、记录 commit 和模型 revision，再进行冒烟测试。


## FFmpeg 成片渲染

在运行 FastAPI 网关的 AutoDL 主机安装 FFmpeg：

```bash
sudo apt-get update
sudo apt-get install -y ffmpeg
ffmpeg -version
```

网关提供异步渲染接口：`POST /api/v1/render/jobs` 接收已完成的 H3 job_id、每镜头入点/时长、画幅、帧率和字幕；随后可通过 `GET /api/v1/render/jobs/{render_id}` 查询进度，并从 `GET /api/v1/render/jobs/{render_id}/download` 下载 MP4。默认最多 80 个片段、总时长 1800 秒，可通过 `MAX_RENDER_CLIPS` 和 `MAX_RENDER_SECONDS` 调整。

当前渲染会统一视频尺寸、帧率和像素格式后拼接；支持上传音频轨道的时间定位、裁剪、音量、淡入淡出和语音优先背景音乐 ducking，并可将字幕封装为可开关的 MP4 文本字幕轨道。当前不提供转场特效，也不把字幕烧录进画面。

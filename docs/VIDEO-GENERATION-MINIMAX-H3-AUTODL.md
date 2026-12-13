# MiniMax H3 视频生成：AutoDL 部署方案

> 状态：部署设计与操作手册。此文档定义 AniForge AI 的目标视频推理服务，不代表仓库已经包含可直接启动的 H3 服务端或桌面端视频生成 UI。
>
> 推荐路线：**AutoDL 单卡 RTX 5090 32GB + ComfyUI + MiniMax H3 INT8/NVFP4 量化模型 + 轻量 FastAPI 网关**。先用 FL2VA 完成文生视频/首尾帧视频，再按需启用 Ref2VA 多模态参考生成。

## 1. 为什么采用这套方案

MiniMax H3 不是普通的单一 T2V 模型，而是一套音视频多模态生成系统：

| 模型 | 用途 | AniForge 场景 |
|---|---|---|
| H3-Base-FL2VA | 文本生成视频；可选首帧、尾帧或首尾帧 | 从分镜关键帧生成镜头片段 |
| H3-Base-Ref2VA | 使用图片、视频、音频作为参考生成 | 角色外观、服装、场景和动作参考一致性 |

H3 原生生成视频与立体声音频，典型规格为 4–15 秒、24 FPS、32 kHz stereo；开源 Base 权重默认短边 768p。官方 2K 工作流还会使用托管的 H3-Context-IR 和 H3-Regenerate-2K 阶段，不能把本地 768p 推理误认为本地原生 2K。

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

社区 AutoDL 部署记录给出了 RTX 5090 32GB 单卡的量化 ComfyUI 路线，模型文件总量约 59.08 GiB。它可作为部署参考，不是对所有 AutoDL 镜像/驱动组合的性能保证。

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
2. 使用独立 Python 环境安装 ComfyUI，避免与 AniForge 或其他项目共用依赖。
3. 按官方 MiniMax H3 ComfyUI 教程安装 H3 节点和依赖。
4. 固定 ComfyUI commit、PyTorch/CUDA 组合、节点版本；不要在可用环境上直接执行无版本约束的全量升级。
5. 先启动一次 ComfyUI，确认基础界面和 GPU 可用，再安装/加载 H3 工作流。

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

模型仓库建议使用 `Comfy-Org/MiniMax-H3` 的 ComfyUI 单文件量化权重。先下载 FL2VA 所需组件，跑通后再下载 Ref2VA Transformer：

| 组件 | 参考文件 | 用途 |
|---|---|---|
| FL2VA Transformer | `minimax_h3_fl2va_pruned_int8_convrot.safetensors` | 文生视频/首尾帧 |
| Ref2VA Transformer | `minimax_h3_ref2va_pruned_int8_convrot.safetensors` | 多模态参考视频 |
| Text Encoder | `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` | 文本/多模态编码 |
| Video VAE | `minimax_h3_video_vae_fp16.safetensors` | 视频解码 |
| Audio VAE | `minimax_h3_audio_vae_fp32.safetensors` | 音频解码 |

以上组合约 59GiB，下载前核对模型仓库当前文件名、revision、文件大小和 SHA-256。不要把未验证的镜像站文件视为可信模型文件。模型缓存、权重与输出均放数据盘。

官方仓库也提供原始 BF16 checkpoint 及 SGLang/vLLM 等部署路线；本方案选择 ComfyUI 量化权重，是为了优先适配 AutoDL 单卡消费级 GPU 和可视化工作流。

### 4.3 工作流

准备两份 ComfyUI **Save (API Format)** JSON：

- `workflows/h3-fl2va-api.json`：首选工作流，支持纯文本、首帧、尾帧、首尾帧。
- `workflows/h3-ref2va-api.json`：增强工作流，支持角色/场景参考图，以及官方节点支持的参考视频、音频。

将工作流中正向提示词、负向提示词、seed、首帧/尾帧/参考素材输入节点设为可由 API 覆盖的参数。不要使用普通 UI workflow JSON 代替 API JSON。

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

桌面端后续在「模型设置 → 服务与提示词中心」增加独立的「视频生成」配置，不复用图像生成 API Key：

| 配置项 | 说明 |
|---|---|
| Provider | `AutoDL MiniMax H3` / `ComfyUI Direct (仅开发调试)` / 后续云端 API |
| Gateway URL | FastAPI 网关 HTTPS 地址 |
| API Token | AniForge 到网关的独立令牌 |
| Submit Path | 默认 `/api/v1/video/jobs` |
| Job Path | 默认 `/api/v1/video/jobs/{job_id}` |
| Cancel Path | 默认 `/api/v1/video/jobs/{job_id}/cancel` |
| Download Path | 默认 `/api/v1/video/jobs/{job_id}/download` |
| Default Workflow | `fl2va` 或 `ref2va` |
| Timeout / Poll Interval | 请求超时和轮询间隔 |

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

H3 能生成原生音频，但漫剧对白、角色配音、音色锁定、字幕与多轨混音仍应由独立的 TTS/音频后期模块负责，不要把原生环境音等同于完整配音系统。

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

部署前阅读 MiniMax H3 仓库当前 Community License 和 Acceptable Use Policy。官方当前说明要求：使用 H3 的商业产品在 UI 中显著标注 “MiniMax H3”；年收入超过 2,000 万美元的商业产品/服务需另行取得书面授权；向第三方提供托管服务时应实施合理内容安全措施。正式上线前应重新核对许可证最新版本。

## 11. 官方资料与参考部署

- MiniMax H3 官方仓库：<https://github.com/MiniMax-AI/MiniMax-H3>
- 官方模型：<https://huggingface.co/MiniMaxAI/MiniMax-H3>
- 官方 H3 部署/工作流教程：<https://design.minimax.io/h3>
- Comfy-Org H3 量化模型：<https://huggingface.co/Comfy-Org/MiniMax-H3>
- 社区 AutoDL 单卡部署参考（硬件、目录、模型清单和校验流程）：<https://github.com/JuneYaooo/minimax-h3-autodl>

> 版本提示：H3、ComfyUI 节点和 CUDA 依赖仍在演进。本文锁定的是可复现部署策略，不应将示例版本号永久化；每次升级先复制环境、记录 commit 和模型 revision，再进行冒烟测试。

# AniForge AI · AutoDL 系统镜像制作与一键部署

本指南将 AutoDL 的 GPU 实例整理成可复用的 AniForge H3 推理环境。目标是：首次实例完成安装、模型链接和真实推理验收后，在 AutoDL 控制台保存系统盘镜像；以后创建新实例时选择该镜像，并挂载 / 恢复数据盘即可启动服务。

> **重要：AutoDL 普通容器实例不支持在实例内部使用 Docker，也不支持把外部 Docker 镜像直接导入为平台系统镜像。** 因此本方案制作的是 AutoDL 控制台可保存的系统盘环境，不是 GHCR/Docker 镜像。AutoDL 的系统盘镜像与 `/root/autodl-tmp` 数据盘分开管理。

## 1. 部署结构

| 位置 | 内容 | 是否进入 AutoDL 系统镜像 |
|---|---|---|
| `/opt/aniforge-ai` | AniForge 网关代码、部署脚本、Python 网关虚拟环境 | 是 |
| `/opt/ComfyUI` | ComfyUI 代码、ComfyUI Python 虚拟环境 | 是 |
| `/root/autodl-tmp/h3/models/comfyui-models` | H3 扩散模型、文本编码器、视频 / 音频 VAE | 否，数据盘 |
| `/root/autodl-tmp/h3/workflows` | FL2VA / Ref2VA API 工作流 JSON | 否，数据盘 |
| `/root/autodl-tmp/h3/input`、`output`、`renders` | 上传素材、生成视频、最终 MP4 | 否，数据盘 |
| `/root/autodl-tmp/h3/jobs.sqlite3` | 网关任务数据库 | 否，数据盘 |
| `/root/autodl-tmp/h3/.env` | 网关 Token、ComfyUI 地址、H3_INPUT_MAP | 否，数据盘，权限 0600 |

ComfyUI 的 `models` 目录会软链接到数据盘。这样保存系统镜像时不会把几十 GB 模型塞进系统盘，模型文件也不会因为更新 ComfyUI 代码而重复下载。

## 2. AutoDL 实例规格

推荐从 AutoDL 官方 PyTorch 镜像开始，优先选择 Python 3.12 / PyTorch 2.8 / CUDA 12.8 或更新的适配镜像，并确认 GPU 型号与驱动满足所选 H3 量化模型要求。

- GPU：RTX 5090 32GB 可作为量化 + CPU offload 起点；预算充足时优先 48GB / 80GB 显存。
- 系统盘：建议至少 30GB，ComfyUI、Python 环境和 AniForge 网关安装在系统盘。
- 数据盘：建议 200–500GB，存放模型、缓存、工作流、输入输出和数据库。
- 模型精度：Comfy-Org 模型卡对支持 CUDA 13.0 的环境优先推荐 `int8_convrot`；不能使用时再考虑 `fp8_scaled` 或工作流明确支持的 `w6a8`。不要把某一量化版本的工作流和另一精度文件混用。
- 先以短时长、低分辨率完成推理验证，再逐步提高分辨率。32GB 显存并不代表可以将全部模型组件同时常驻显存。

Comfy-Org H3 权重包括 FL2VA / Ref2VA diffusion model、Qwen3-VL text encoder、video VAE 和 audio VAE。只准备当前需要的组件；若需要角色参考视频功能，则同时准备 FL2VA 与 Ref2VA 两套 diffusion 权重。

## 3. 首次安装

以 root 用户登录 AutoDL 实例。把仓库克隆到**系统盘**，不要放在数据盘：

```bash
git clone --depth 1 --branch deploy/autodl-image \
  https://github.com/lipeilin375/aniforge-ai.git /opt/aniforge-ai
cd /opt/aniforge-ai
bash scripts/autodl/setup-autodl.sh
```

安装脚本会：

1. 安装 Git、FFmpeg、Python 构建工具和图像运行库。
2. 检查 AutoDL 基础镜像预装的 PyTorch 是否能访问 GPU，不会擅自下载另一套 CUDA / PyTorch。
3. 将 ComfyUI 安装到 `/opt/ComfyUI`，使用继承基础镜像 Python 包的 venv。
4. 安装 AniForge FastAPI 网关依赖。
5. 将 ComfyUI 模型目录迁移 / 软链接到数据盘。
6. 创建数据目录和私有 `.env`，首次安装时生成随机网关 Token。
7. 记录 AniForge / ComfyUI commit、Python、PyTorch 和 CUDA 版本。

如果你希望固定 ComfyUI 版本，可以在运行脚本前设置 `COMFYUI_REF`，例如：

```bash
COMFYUI_REF=master bash scripts/autodl/setup-autodl.sh
```

脚本使用 `--system-site-packages` 创建虚拟环境，目的是复用 AutoDL 基础镜像自带的 PyTorch。若基础镜像本身没有可用的 CUDA PyTorch，脚本会停止，不会盲目安装一个可能与驱动不兼容的版本。

## 4. 复用已存在的 MiniMax H3 权重

先确定已有权重路径，并确认文件可读：

```bash
find /root/autodl-tmp /root -type f \\( \
  -name 'minimax_h3_fl2va_pruned_int8_convrot.safetensors' -o \
  -name 'minimax_h3_fl2va_pruned_fp8_scaled.safetensors' -o \
  -name 'minimax_h3_fl2va_pruned_w6a8.safetensors' -o \
  -name 'minimax_h3_ref2va_pruned_int8_convrot.safetensors' -o \
  -name 'minimax_h3_ref2va_pruned_fp8_scaled.safetensors' -o \
  -name 'minimax_h3_ref2va_pruned_w6a8.safetensors' -o \
  -name 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors' \\) 2>/dev/null
```

假设已有权重都在 `/root/autodl-tmp/shared-models`，执行：

```bash
bash /opt/aniforge-ai/scripts/link-h3-models.sh \
  /root/autodl-tmp/shared-models /opt/ComfyUI
```

脚本会：

- 在源目录递归查找可用的 FL2VA / Ref2VA INT8、FP8、W6A8 量化文件。
- 链接 Qwen3-VL 文本编码器、视频 VAE 和音频 VAE。
- 不复制模型文件。
- 不覆盖 ComfyUI 目录里已经存在的模型文件；如果目标文件已存在，会保留并报告。
- 缺少必需模型时明确报错。

**软链接不会凭空提供模型文件。** 如果 AutoDL 公共数据并没有在当前实例中以可读路径挂载，仍需先将公开数据下载 / 解压到数据盘。AutoDL 官方公开数据说明的常规流程是将数据解压到实例数据盘，并未承诺所有公开数据都有一个可直接软链接的公共挂载路径。

若模型位于 Hugging Face 缓存目录，先确认文件实际可读，再把该缓存目录作为脚本第一个参数。不要链接到可能被清理的临时缓存或其他实例无法访问的本机路径。

## 5. 配置 ComfyUI API 工作流

在 ComfyUI 中打开 MiniMax H3 官方模板，按实际模型精度配置节点，然后分别导出 **Save (API Format)**：

- `/root/autodl-tmp/h3/workflows/h3-fl2va-api.json`
- `/root/autodl-tmp/h3/workflows/h3-ref2va-api.json`

不要将普通 UI workflow JSON 直接当作 API JSON 使用。

编辑：

```bash
nano /root/autodl-tmp/h3/.env
```

重点核对：

- `COMFYUI_URL=http://127.0.0.1:8188`
- `ANIFORGE_VIDEO_API_TOKEN`：首次安装自动生成；AniForge 桌面端设置中填写同一个 Token。
- `H3_INPUT_MAP`：必须根据导出的 API JSON 检查 prompt、negative prompt、seed、first / last frame、reference images / videos / audios、duration frames、width、height 的节点 ID 和输入名。

`.env.example` 中的节点 ID 只是示例，不是通用节点编号。网关在缺少 prompt 或已上传媒体对应的映射时会拒绝任务，不会静默丢弃参考素材。

## 6. 启动与检查

```bash
bash /opt/aniforge-ai/scripts/autodl/start-services.sh
bash /opt/aniforge-ai/scripts/autodl/status-services.sh
bash /opt/aniforge-ai/scripts/autodl/verify-install.sh
```

日志：

- `/root/autodl-tmp/h3/logs/comfyui.log`
- `/root/autodl-tmp/h3/logs/gateway.log`

停止服务：

```bash
bash /opt/aniforge-ai/scripts/autodl/stop-services.sh
```

网关监听 `127.0.0.1:8090`，ComfyUI 只监听 `127.0.0.1:8188`。不要把 ComfyUI 8188 直接暴露到公网。需要远程访问时，在网关前配置 HTTPS 反向代理或受控隧道，只转发到 `127.0.0.1:8090`。

真实验收至少完成：

1. `GET http://127.0.0.1:8188/system_stats` 成功且能看到 GPU。
2. `GET http://127.0.0.1:8090/health` 返回 `comfyui=online`。
3. 使用实际 FL2VA API 工作流生成一段短视频。
4. 使用一张角色参考图通过 Ref2VA 生成一段短视频。
5. 确认输出 MP4 可解码，原生音轨可播放。
6. 上传一个音频素材，执行一次 FFmpeg 时间线渲染，确认音频混合和软字幕轨道正常。
7. 重启服务，再确认任务数据库与已完成输出仍可读取。

## 7. 保存 AutoDL 系统镜像

**只有在真实推理验收通过后才保存镜像。** 建议先停止服务，避免保存时仍有模型加载或任务运行：

```bash
bash /opt/aniforge-ai/scripts/autodl/stop-services.sh
```

然后在 AutoDL 控制台：

1. 关闭实例。
2. 在实例「更多操作」中选择「保存镜像」。
3. 命名时记录 AniForge commit、ComfyUI commit、Python / PyTorch / CUDA 版本，例如 `AniForge-H3-torch2.8-cu128-2026xxxx`。
4. 等待镜像保存完成，在镜像列表确认可用。

AutoDL 普通容器实例保存的镜像是**系统盘环境**。本方案的 `/opt/aniforge-ai`、`/opt/ComfyUI` 和虚拟环境会进入镜像；`/root/autodl-tmp` 中的模型、工作流、数据库、配置、素材和成片不会被包含。

新实例部署时：

1. 选择刚保存的 AniForge 系统镜像。
2. 为实例准备数据盘。
3. 将原数据盘重新挂载 / 迁移，或从备份恢复 `/root/autodl-tmp/h3` 数据。
4. 检查 ComfyUI 模型软链接仍指向有效文件。
5. 执行 `start-services.sh` 和 `verify-install.sh`。

不要把系统镜像当作模型权重备份。重要模型、数据库和最终视频应另行备份到 AutoDL 文件存储或其他持久化存储。AutoDL 实例长期释放、跨主机迁移和数据盘迁移规则以控制台当前政策为准。

## 8. 常见问题

### ComfyUI 启动后找不到模型

检查：

```bash
readlink -f /opt/ComfyUI/models
find /opt/ComfyUI/models -type l -print
ls -lh /opt/ComfyUI/models/diffusion_models
```

确认目标文件存在且当前容器用户可读。软链接断开通常意味着数据盘未挂载、源路径变化或模型文件被移动。

### ComfyUI 能启动，但 CUDA 不可用

```bash
nvidia-smi
/opt/ComfyUI/.venv/bin/python -c 'import torch; print(torch.__version__, torch.version.cuda, torch.cuda.is_available())'
```

确认使用的是 AutoDL GPU 实例与其预装 PyTorch 环境。不要在运行中的实例上随意升级 CUDA / PyTorch。

### 网关健康检查显示 ComfyUI offline

```bash
tail -n 100 /root/autodl-tmp/h3/logs/comfyui.log
tail -n 100 /root/autodl-tmp/h3/logs/gateway.log
```

先确认 ComfyUI 的 8188 端口本机可访问，再检查网关 `.env` 中的 `COMFYUI_URL`。

### 想使用 Docker 镜像部署

AutoDL 标准容器实例内部不支持 Docker，也不支持导入外部 Docker 镜像作为系统镜像。请使用本指南的初始化脚本制作 AutoDL 平台镜像；若使用裸金属服务器或 AutoDL 私有云，则需另行按其 Docker / 镜像仓库能力设计部署。

## 9. 官方资料

- AutoDL 镜像保存与加载：<https://api.autodl.com/docs/image/>
- AutoDL 实例系统盘、数据盘与 Docker 限制：<https://api.autodl.com/docs/env/>
- AutoDL 依赖安装与环境复用：<https://www.autodl.com/docs/deps/>
- AutoDL 公开数据：<https://www.autodl.com/docs/public_data/>
- Comfy-Org MiniMax H3 权重：<https://huggingface.co/Comfy-Org/MiniMax-H3>
- ComfyUI MiniMax H3 指南：<https://docs.comfy.org/tutorials/video/minimax/minimax-h3>
- MiniMax H3 官方模型说明：<https://huggingface.co/MiniMaxAI/MiniMax-H3>

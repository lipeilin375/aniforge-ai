# AniForge AI

AniForge AI 是一个基于 Tauri 2 + Vite 的桌面漫剧创作工作台，支持从故事创意到剧本、分镜和视觉素材的本地项目管理。

## 当前功能

- 项目管理：项目创建与本地 SQLite 持久化。
- AI 剧本：兼容 OpenAI Chat Completions API 的文本模型。
- 智能分镜：将剧本拆解为镜头、景别、运镜与画面提示词。
- 角色与资产：管理角色、场景和道具设定。
- MiniMax H3 视频工坊：
  - FL2VA 首尾帧视频与 Ref2VA 多模态参考任务提交。
  - 自动增强视频提示词，约束角色外观、动作节拍、运镜和连续性。
  - 异步任务状态、进度查询、预览与 MP4 下载。
  - 通过独立 FastAPI 网关连接 AutoDL ComfyUI，不将 H3 模型打包进桌面应用。
- AI 图像工坊：
  - 云端图像 API：兼容 OpenAI Images 风格的图像生成接口。
  - 本地 ComfyUI：自定义提交、历史查询、图片读取路径及 API 工作流。
  - 图像生成前可调用文本模型进行提示词增强，输出完整画面提示词、负面提示词与连续性约束。
  - ComfyUI 工作流支持 `{{PROMPT}}`、`{{NEGATIVE_PROMPT}}`、`{{SEED}}` 占位符。
  - 生成结果、最终提示词、连续性约束和种子记录关联项目并持久化。

## 统一服务配置

进入「模型设置 → 服务与提示词中心」，当前已接入的服务均可修改：

| 服务 | 可配置项目 |
|---|---|
| 文本模型 | Base URL、请求路径、模型 ID、API Key、自定义请求头、温度 |
| 云端图像 API | Base URL、请求路径、模型 ID、独立 API Key、自定义请求头、响应格式 |
| ComfyUI | 服务地址、提交路径、历史查询路径、图片读取路径、自定义请求头、API 工作流、基础种子 |
| MiniMax H3 视频网关 | Gateway URL、独立 Token、任务提交/查询/取消/下载路径、轮询间隔 |

自定义请求头使用 JSON 对象，例如：

```json
{
  "HTTP-Referer": "https://your-app.example",
  "X-Title": "AniForge AI"
}
```

密钥与配置保存在当前设备的应用本地存储中。请勿在公共设备保存密钥。

## 分阶段提示词工程

设置页提供四套可编辑系统提示词，并支持恢复默认模板：

1. **剧本创作**：约束人物动机、戏剧结构、场景因果、对白差异和设定连续性。
2. **分镜拆解**：约束动作节拍、景别机位、轴线、视线、道具位置、光源方向和镜头连续性，输出结构化 JSON。
3. **图像提示词增强**：把粗略描述扩写为包含角色锚点、动作表情、空间关系、构图、镜头、光线、色彩、材质和负面约束的最终提示词。
4. **视频提示词增强**：为 H3 生成动作时间节拍、摄影机运动、连续性约束和音频方向。

图像工坊会展示最终提示词，并把提示词与生成图像一起归档。自动增强依赖已配置的文本模型接口。

## ComfyUI 配置

1. 在 ComfyUI 中加载工作流。
2. 导出 **Save (API Format)** JSON，不要使用普通 UI workflow JSON。
3. 在正向、负向文本编码节点分别放入 `{{PROMPT}}` 和 `{{NEGATIVE_PROMPT}}`。
4. 在 KSampler 等种子输入节点中将 seed 值替换为 `{{SEED}}`。
5. 在 AniForge AI 设置页填写 ComfyUI 服务地址、各接口路径并粘贴 API 工作流。
6. 如桌面应用跨域请求被拦截，请按 ComfyUI 部署方式配置允许来源/CORS。

固定种子只有在工作流确实使用 `{{SEED}}` 时才生效。不同模型、采样器、工作流和硬件仍可能带来差异。

## 减少无效抽卡

- 默认使用较低文本温度，降低剧本和提示词增强输出的随机波动。
- 生成图像前先进行结构化提示词增强。
- 对角色外观、服装、场景、镜头和光线建立连续性锚点。
- 保存最终提示词、负面提示词和 ComfyUI seed，便于复现与迭代。
- 云端图像服务是否支持固定 seed 取决于服务商；提示词工程不能保证完全消除随机性。

## 开发与构建

环境要求：Node.js 22、Rust stable，以及 Tauri 2 对应的系统依赖。

```bash
npm install
npm run dev
npm run build
npm run tauri -- dev
npm run tauri -- build
```

## 视频生成：MiniMax H3 + AutoDL

桌面端已包含视频工坊，支持 FL2VA/Ref2VA 任务提交、提示词增强、任务轮询、预览和下载。仓库同时提供 FastAPI 网关起步服务：`services/h3-gateway/`。AutoDL 侧需要自行部署 ComfyUI H3 模型、导出对应 API 工作流，并按实际节点 ID 配置 H3_INPUT_MAP。推荐 RTX 5090 32GB 量化/offload 起步，预算充足时使用更大显存实例。

详细硬件规划、模型准备、安装步骤、网关配置、API 契约、网络安全、验收标准见 [AutoDL MiniMax H3 部署方案](docs/VIDEO-GENERATION-MINIMAX-H3-AUTODL.md)。网关的部署与安全注意事项见 [H3 Gateway README](services/h3-gateway/README.md)。

注意：仓库提供的是网关起步实现，不包含 AutoDL 实例或模型权重。ComfyUI 工作流节点 ID 必须按你的实际 API JSON 修改；剪辑时间线、配音/字幕、多轨混音和完整 MP4 剪辑导出仍属于后续开发。H3 本地 Base 工作流以 768p 为基线，官方 2K 流程还需托管增强服务。

## 当前边界

本阶段已覆盖文本模型、分镜模型、云端图像 API、ComfyUI 图像生成，以及 MiniMax H3 视频任务工坊与网关起步服务。AutoDL 实例部署、具体 H3 模型权重和 ComfyUI 工作流需要使用者自行配置并验收；配音/字幕、多轨时间线、镜头拼接和完整 MP4 剪辑导出仍属于后续开发范围。

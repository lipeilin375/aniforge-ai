# AniForge AI

AniForge AI 是一个基于 Tauri 2 + Vite 的桌面漫剧创作工作台，支持从故事创意到剧本、分镜和视觉素材的本地项目管理。

## 当前功能

- 项目管理：项目创建与本地 SQLite 持久化。
- AI 剧本：兼容 OpenAI Chat Completions API 的文本模型。
- 智能分镜：将剧本拆解为镜头、景别、运镜与画面提示词。
- 角色与资产：管理角色、场景和道具设定。
- AI 图像工坊：
  - 云端图像 API：兼容 OpenAI Images `/images/generations` 接口。
  - 本地 ComfyUI：提交 ComfyUI API 格式工作流、轮询任务并导入输出图像。
  - 分镜提示词联动，生成图片关联当前项目并持久化到 SQLite。

## 图像生成配置

### 云端图像 API

在「AI 图像工坊 → 图像服务配置」中填写：

- 图像 API Base URL，例如 `https://api.openai.com/v1`
- 图像模型名称，例如 `gpt-image-1`
- API Key。可单独填写图像密钥；留空时沿用文本模型密钥。

服务端需提供兼容的 `POST /images/generations` 接口，并返回 `data[].b64_json` 或 `data[].url`。

### 本地 ComfyUI

1. 在 ComfyUI 中加载工作流。
2. 导出 **Save (API Format)** JSON，不要使用普通 UI workflow JSON。
3. 在工作流的正向、负向文本编码节点分别加入 `{{PROMPT}}` 和 `{{NEGATIVE_PROMPT}}` 占位符。
4. 在 AniForge AI 的图像服务配置中填写 ComfyUI 地址（默认 `http://127.0.0.1:8188`）并粘贴 JSON。
5. 如桌面应用跨域请求被拦截，请按 ComfyUI 部署方式配置允许来源/CORS，例如启动参数 `--enable-cors-header`。

注意：工作流必须包含可输出图像的 SaveImage 节点。ComfyUI 的模型、节点和显存要求由本机工作流决定。

## 开发与构建

环境要求：Node.js 22、Rust stable，以及 Tauri 2 对应的系统依赖。

```bash
npm install
npm run dev
npm run build
npm run tauri -- dev
npm run tauri -- build
```

## 数据与隐私

项目数据保存在本机 SQLite。模型密钥保存在当前桌面应用的本地存储中。云端图像生成会将提示词发送到所配置的图像服务；ComfyUI 模式将提示词和工作流发送到配置的本地 ComfyUI 服务。请勿在公共设备保存密钥。

## 当前边界

本版本已接通剧本生成、分镜生成和图像生成服务。视频生成、配音/字幕、多轨时间线、完整 MP4 剪辑导出仍属于后续开发范围，并非当前已实现功能。

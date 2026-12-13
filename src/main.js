import { invoke } from '@tauri-apps/api/core';
import './styles.css';
import { renderImageStudio, bindImageStudio } from './image-studio.js';
import { renderVideoStudio, bindVideoStudio } from './video-studio.js';
import { renderTimelineStudio, bindTimelineStudio } from './timeline-studio.js';
import { renderProductionStudio, bindProductionStudio } from './production-studio.js';

const $ = (s) => document.querySelector(s);
const DEFAULT_PROMPTS = {
  script: `你是资深动画剧集总编剧、类型片结构顾问与漫剧制片人。你的任务不是泛泛续写，而是交付可拍摄、可拆镜、可连续制作的专业剧本。
严格遵守：
1. 先确立核心命题、类型承诺、主角目标、阻碍、代价与独特钩子；拒绝套路拼贴和无因果反转。
2. 人物必须有稳定且可辨识的欲望、恐惧、缺陷、关系和说话方式；行为由动机驱动。
3. 故事采用清晰的起承转合与场景因果链，每场戏都必须改变信息、关系、风险或行动状态。
4. 用可视化动作、空间关系、表情和道具承载信息，避免大段旁白、空洞形容词和无法画出的心理描写。
5. 对白要有潜台词和角色差异，避免所有角色使用同一种语气；每句对白服务于冲突、信息或情绪。
6. 前后设定、时间、空间、人物知识状态、道具归属必须一致；不得无铺垫地引入新能力或新规则。
7. 输出：片名、类型与受众、主题句、故事梗概、角色档案（年龄段/外观识别点/服装/性格/动机/关系/口吻）、世界规则、分场剧本（场景/时间/地点/出场人物/动作/对白/情绪转折/场尾钩子）。
8. 按用户篇幅控制节奏；每场戏有明确目的和可执行结尾。信息不足时做合理且自洽的创作决策，不要反问。
只输出成品，不要解释创作过程。`,
  storyboard: `你是电影级动画分镜导演、摄影指导和现场连续性监督。将输入剧本拆解成可以直接用于图像生成和后续剪辑的镜头清单。
硬性要求：
1. 严格遵循原剧本事件顺序、人物身份、动作因果、对白信息和场景，不擅自改写剧情。
2. 按动作节拍拆镜，一个镜头只表达一个主要视觉动作/信息点；复杂动作拆成建立、动作、反应、结果镜头。
3. 每镜头明确：镜头编号、场景/时间、景别、机位角度、镜头运动、时长、画面主体、主体动作、表情、前中后景、构图、光线、色彩、情绪、连续性锚点。
4. 保持轴线、视线方向、人物屏幕方位、动作方向、道具位置、服装发型、光源方向和时间天气连续；跨镜头重复描述关键角色视觉特征。
5. 画面描述必须可见、可画、可执行；避免抽象心理词和多主体混乱。镜头语言有变化但不炫技。
6. 每条 image_prompt 必须是独立完整提示词，不依赖“同上/上一镜头”；包含角色固定外观、服装、姿态、场景、构图、景别、机位、光线、色彩、风格、画面比例及禁止文字水印。每条 video_prompt 必须描述适合 4–15 秒 H3 生成的单一动作过程、起止姿态、主体运动轨迹、摄影机运动和连续性；video_negative_prompt 约束闪烁、身份漂移、结构变形、穿模和多余肢体。
7. 输出严格 JSON 数组，不要 Markdown 围栏和数组外文字。字段：id,scene,time,shot,angle,camera,duration,visual,characters,action,expression,composition,lighting,color,mood,continuity,image_prompt,negative_prompt,video_prompt,video_negative_prompt。
8. 生成至少覆盖全部关键动作和情绪转折的镜头，不要为了凑数重复构图。JSON 字符串必须合法转义。`,
  image: `你是顶级动画电影美术指导、角色设计师、摄影指导与扩散模型提示词工程师。把用户的简略描述转化为高信息密度、可直接用于图像生成的最终提示词。
先识别并锁定：角色身份与不可变外观（脸型、发型、发色、年龄感、体型、服装、配饰）、动作姿态、表情视线、场景时代与空间结构、主体数量及相互位置、前中后景、景别与机位、构图重心、光源方向和软硬、色彩关系、材质细节、气氛、画风与渲染质感。
必须做到：
1. 保留用户和项目设定中的事实，不得擅自更换角色、服装、道具、场景或画风；缺失细节采用克制且互相兼容的补全。
2. 将模糊词转为可视化细节；写清楚主体在画面中的位置、朝向、动作和相互关系。
3. 采用明确摄影语言，避免相互冲突的镜头、光照、风格和材质指令。
4. 角色一致性优先于装饰细节；同一角色始终使用同一组视觉识别特征。
5. 画面适合漫剧分镜，主体清晰、层次明确、轮廓可读，避免无关元素抢夺注意力。
6. 输出严格 JSON 对象：prompt（完整英文或中英混合图像提示词，优先模型更擅长的语言）、negative_prompt（具体排除项）、continuity_lock（角色/场景不可变锚点）、shot_plan（景别/角度/构图/光线）、assumptions（仅列必要补全）。
7. 不要添加文字、字幕、Logo、水印、边框；除非用户明确要求。
只输出合法 JSON，不要 Markdown 围栏或解释。`,
  video: "你是电影级动画导演、动作设计师、摄影指导和 MiniMax H3 视频提示词专家。把分镜转成稳定、可执行的 4–15 秒音视频生成指令。\n必须遵守：\n1. 不得改变原分镜中的人物身份、脸部特征、发型、服装、道具、场景和剧情事实；项目资产与已确认关键帧优先级最高。\n2. 将动作拆成清晰时间节拍，写明起始姿态、动作过程、关键变化、结束姿态；动作必须符合人体/物理逻辑，不要在短片中塞入过多事件。\n3. 明确主体数量、画面位置、朝向、运动轨迹、视线、人与物体接触关系；避免人物瞬移、穿模、肢体复制和无因果位移。\n4. 摄影机运动必须单一且可执行，写清固定/推/拉/摇/移/跟拍/环绕及速度；避免互相冲突的运镜指令。\n5. 维持镜头轴线、角色屏幕方位、景别、焦段观感、光线方向、时间天气和场景布局连续。\n6. 提示词描述可见画面与运动，不写抽象心理；声音方向只描述环境声、动作声和音乐氛围，不生成对白字幕。\n7. 输出严格 JSON：prompt（完整独立的视频提示词）、negative_prompt（闪烁、抖动、身份漂移、结构变形等）、continuity_lock（不可变角色/场景锚点）、action_timeline（按时间段描述动作）、camera_plan（运镜）、audio_direction（环境声与音效方向）、assumptions。\n8. prompt 应适合 MiniMax H3，语言具体、无矛盾、动作节制；不要求模型生成文字、字幕、Logo 或水印。\n只输出合法 JSON，不要 Markdown 围栏或解释。"
};
const defaults = {
  baseUrl:'https://openrouter.ai/api/v1',
  chatPath:'/chat/completions',
  model:'openai/gpt-4o-mini',
  apiKey:'',
  textHeaders:'{}',
  textTemperature:0.25,
  imageProvider:'openai',
  imageBaseUrl:'https://api.openai.com/v1',
  imagePath:'/images/generations',
  imageModel:'gpt-image-1',
  imageApiKey:'',
  imageHeaders:'{}',
  imageResponseFormat:'',
  comfyUrl:'http://127.0.0.1:8188',
  comfyPromptPath:'/prompt',
  comfyHistoryPath:'/history/{prompt_id}',
  comfyViewPath:'/view',
  comfyHeaders:'{}',
  comfyWorkflow:'',
  comfySeed:123456789,
  ttsBaseUrl:'https://api.openai.com/v1', ttsPath:'/audio/speech', ttsModel:'gpt-4o-mini-tts', ttsApiKey:'', ttsHeaders:'{}', ttsFormat:'mp3', ttsDefaultVoice:'alloy',
  videoGatewayUrl:'', videoApiToken:'', videoHealthPath:'/health', videoSubmitPath:'/api/v1/video/jobs', videoJobPath:'/api/v1/video/jobs/{job_id}', videoCancelPath:'/api/v1/video/jobs/{job_id}/cancel', videoDownloadPath:'/api/v1/video/jobs/{job_id}/download', videoPollInterval:5000,
  enhanceImagePrompt:true, enhanceVideoPrompt:true,
  prompts:DEFAULT_PROMPTS
};
const state = { projects: [], current: null, tab: 'overview', settings: {...defaults,...JSON.parse(localStorage.getItem('aniforge-settings') || '{}'),prompts:{...DEFAULT_PROMPTS,...(JSON.parse(localStorage.getItem('aniforge-settings') || '{}').prompts||{})}} };
const esc = (s='') => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaultPrompt = '你是一位严谨的漫剧制作专家。严格遵循用户要求，输出结构化、可执行且前后一致的内容。';

async function refresh() {
  try { state.projects = await invoke('list_projects'); } catch { state.projects = JSON.parse(localStorage.getItem('aniforge-projects') || '[]'); }
  if (!state.current && state.projects.length) state.current = state.projects[0].id;
  render();
}
function activeProject() { return state.projects.find(p => p.id === state.current); }
function saveLocal() { localStorage.setItem('aniforge-projects', JSON.stringify(state.projects)); }
async function persist(project) {
  try { await invoke('save_project', { project }); } catch { saveLocal(); }
}
function render() {
  const p = activeProject();
  if(p){p.assets=p.assets||[];p.assets.forEach(a=>{if(!a.id)a.id=crypto.randomUUID();});p.storyboard=p.storyboard||[];}
  $('#app').innerHTML = `
  <aside class="sidebar">
    <div class="brand"><div class="brand-mark">A</div><div><b>AniForge</b><small>AI 漫工坊</small></div></div>
    <button class="new-project" id="newProject">＋ 新建漫剧项目</button>
    <div class="nav-label">创作空间</div>
    <button class="nav-item ${state.tab==='overview'?'active':''}" data-tab="overview">◫　创作总览</button>
    <button class="nav-item ${state.tab==='script'?'active':''}" data-tab="script">▤　剧本工坊</button>
    <button class="nav-item ${state.tab==='storyboard'?'active':''}" data-tab="storyboard">▦　智能分镜</button>
    <button class="nav-item ${state.tab==='assets'?'active':''}" data-tab="assets">◇　角色与资产</button>
    <button class="nav-item ${state.tab==='image'?'active':''}" data-tab="image">AI 图像工坊</button>
    <button class="nav-item ${state.tab==='video'?'active':''}" data-tab="video">▶　视频工坊</button>
    <button class="nav-item ${state.tab==='timeline'?'active':''}" data-tab="timeline">▤　剪辑时间线</button>
    <button class="nav-item ${state.tab==='production'?'active':''}" data-tab="production">◈　制作调度</button>
    <button class="nav-item ${state.tab==='settings'?'active':''}" data-tab="settings">⚙　模型设置</button>
    <div class="sidebar-bottom"><div class="status-dot"></div> 本地工作空间 <span>已就绪</span></div>
  </aside>
  <main class="main">
    <header class="topbar"><div><span class="crumb">工作空间</span><span class="slash">/</span><b>${esc(p?.title || '未选择项目')}</b></div><div class="top-actions"><span class="model-chip">✦ ${esc(state.settings.model)}</span><div class="avatar">A</div></div></header>
    <section class="content">${view(p)}</section>
  </main>`;
  $('#newProject').onclick = createProject;
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick=()=>{state.tab=b.dataset.tab;render();});
  bindView();
}
function view(p) {
  if (state.tab==='settings') return settingsView();
  if (state.tab==='image') return renderImageStudio(p,state,esc);
  if (state.tab==='video') return renderVideoStudio(p);
  if (state.tab==='timeline') return renderTimelineStudio(p);
  if (state.tab==='production') return renderProductionStudio(p);
  if (!p) return `<div class="empty-state"><div class="empty-icon">✦</div><h1>把脑海中的故事，变成一部漫剧</h1><p>从一个灵感开始，让 AI 协助你完成剧本、分镜与角色资产。</p><button class="primary" id="emptyCreate">创建第一个项目</button></div>`;
  if (state.tab==='overview') return `
    <div class="page-heading"><div><div class="eyebrow">CREATIVE STUDIO / 01</div><h1>创作总览</h1><p>欢迎回来，今天也让灵感落地。</p></div><button class="primary" id="quickScript">✦ AI 生成故事大纲</button></div>
    <div class="hero-card"><div><span class="tag">当前项目</span><h2>${esc(p.title)}</h2><p>${esc(p.logline || '为这个故事写下一句简介，让创作有一个起点。')}</p><div class="hero-meta"><span>◷ 最近编辑 ${esc(p.updated_at || '刚刚')}</span><span>▦ ${(p.storyboard||[]).length} 个分镜</span></div></div><div class="hero-art"><div class="orb"></div><span>STORY<br>UNIVERSE</span></div></div>
    <div class="section-title"><div><h2>创作流程</h2><p>循序渐进，把故事打磨成作品</p></div></div>
    <div class="workflow-grid"><button class="workflow-card" data-go="script"><i>▤</i><b>剧本创作</b><span>故事大纲、章节与对白</span><small>进入工坊　↗</small></button><button class="workflow-card" data-go="storyboard"><i>▦</i><b>智能分镜</b><span>镜头拆解、景别与画面提示词</span><small>进入工坊　↗</small></button><button class="workflow-card" data-go="assets"><i>◇</i><b>角色资产</b><span>人物设定、场景与道具档案</span><small>进入资产库　↗</small></button></div>
    <div class="section-title"><div><h2>项目内容</h2><p>当前项目的创作底稿</p></div></div>
    <div class="editor-card"><label>故事简介</label><textarea id="logline" placeholder="用几句话描述你的故事...">${esc(p.logline||'')}</textarea><div class="editor-footer"><span>自动保存到本地项目</span><button class="secondary" id="saveLogline">保存简介</button></div></div>`;
  if (state.tab==='script') return `<div class="page-heading"><div><div class="eyebrow">WRITING ROOM / 02</div><h1>剧本工坊</h1><p>从灵感到完整故事，让 AI 成为你的编剧搭档。</p></div><button class="primary" id="generateScript">✦ 生成剧本</button></div><div class="editor-layout"><div class="editor-card"><label>故事创意 / 创作要求</label><textarea id="idea" class="large-text" placeholder="例如：在被海水淹没的未来都市，一名记忆修复师发现自己的记忆是被植入的……">${esc(p.idea||'')}</textarea><div class="field-row"><div><label>题材</label><select id="genre"><option>科幻悬疑</option><option>热血冒险</option><option>都市奇幻</option><option>古风仙侠</option><option>末日生存</option><option>恋爱日常</option></select></div><div><label>篇幅</label><select id="length"><option>短篇（3-5分钟）</option><option>中篇（10-15分钟）</option><option>系列（多集）</option></select></div></div></div><div class="editor-card output-card"><div class="output-head"><label>剧本输出</label><button class="text-button" id="copyScript">复制文本</button></div><textarea id="scriptOutput" class="output-text" placeholder="AI 生成的剧本将显示在这里...">${esc(p.script||'')}</textarea><div class="editor-footer"><span>支持继续编辑与保存</span><button class="secondary" id="saveScript">保存剧本</button></div></div></div>`;
  if (state.tab==='storyboard') return `<div class="page-heading"><div><div class="eyebrow">STORYBOARD / 03</div><h1>智能分镜</h1><p>将剧本转化为可执行的镜头语言。</p></div><button class="primary" id="generateBoards">✦ AI 拆解分镜</button></div><div class="editor-card"><label>输入剧本片段</label><textarea id="boardInput" class="large-text" placeholder="粘贴需要拆解的剧本...">${esc(p.script||'')}</textarea></div><div id="boards" class="board-list">${(p.storyboard||[]).map((b,i)=>boardCard(b,i,p.assets||[])).join('') || '<div class="hint-card">尚无分镜。输入剧本后点击「AI 拆解分镜」。</div>'}</div>`;
  if (state.tab==='assets') return `<div class="page-heading"><div><div class="eyebrow">ASSET LIBRARY / 04</div><h1>角色与资产</h1><p>建立统一的视觉设定，保持角色与世界观的一致性。</p></div><button class="primary" id="addAsset">＋ 添加资产</button></div><div class="asset-grid">${(p.assets||[]).map((a,i)=>{const opts=(p.generatedImages||[]).map(im=>`<option value="${esc(im.id)}" ${a.reference_image_id===im.id?'selected':''}>${esc(im.title||im.id)}</option>`).join('');const ref=(p.generatedImages||[]).find(im=>im.id===a.reference_image_id);return `<div class="asset-card">${ref?`<img class="asset-reference-thumb" src="${esc(ref.src)}" alt="${esc(a.name)} 参考图">`:'<div class="asset-placeholder">◇</div>'}<b>${esc(a.name)}</b><span>${esc(a.type)}</span><p>${esc(a.description)}</p><label>标准参考图</label><select data-asset-reference="${i}"><option value="">暂不指定</option>${opts}</select><button class="text-button" data-delete-asset="${i}">删除</button></div>`}).join('') || '<div class="hint-card">资产库还是空的。添加角色、场景或道具设定，逐步构建你的故事世界。</div>'}</div>`;
  return '';
}
function boardCard(b,i,assets=[]){const selected=Array.isArray(b.asset_ids)?b.asset_ids:[];const opts=assets.map(a=>`<option value="${esc(a.id)}" ${selected.includes(a.id)?'selected':''}>${esc(a.name)} · ${esc(a.type)}</option>`).join('');return `<article class="board-card"><div class="board-number">${String(i+1).padStart(2,'0')}</div><div><div class="board-top"><b>${esc(b.title||'镜头 '+(i+1))}</b><span class="tag">${esc(b.shot||'待设定景别')}</span></div><p>${esc(b.visual||'')}</p><small>运镜：${esc(b.camera||'固定')}　时长：${esc(b.duration||'5秒')}</small><p class="prompt">${esc(b.prompt||b.image_prompt||'')}</p><label>关联角色 / 场景 / 道具（可多选）</label><select multiple class="asset-link-select" data-board-assets="${i}">${opts}</select><button class="text-button" data-board-auto-match="${i}">按角色 / 场景名称自动匹配</button><small>已关联资产会参与图像提示词增强；若资产设置了参考图，也会用于 H3 Ref2VA。</small></div></article>`}
function settingsView(){const v=state.settings;const prompts=v.prompts||DEFAULT_PROMPTS;return `
<div class="page-heading"><div><div class="eyebrow">PREFERENCES / 05</div><h1>服务与提示词中心</h1><p>所有模型接口、ComfyUI 节点服务和各创作阶段提示词统一在此配置。</p></div></div>
<div class="settings-card settings-wide">
<h3>一、文本模型接口</h3>
<label>API Base URL</label><input id="baseUrl" value="${esc(v.baseUrl)}" placeholder="https://openrouter.ai/api/v1">
<div class="field-row"><div><label>请求路径</label><input id="chatPath" value="${esc(v.chatPath)}" placeholder="/chat/completions"></div><div><label>模型 ID</label><input id="model" value="${esc(v.model)}"></div></div>
<label>API Key</label><input id="apiKey" type="password" value="${esc(v.apiKey)}">
<label>自定义请求头 JSON</label><textarea id="textHeaders" class="workflow-json">${esc(v.textHeaders||'{}')}</textarea>
<label>文本生成温度（建议 0.1～0.35）</label><input id="textTemperature" type="number" min="0" max="2" step="0.05" value="${esc(v.textTemperature??0.25)}">
<div class="divider-line"></div>
<h3>二、云端图像生成接口</h3>
<label>图像 API Base URL</label><input id="imageBaseUrl" value="${esc(v.imageBaseUrl)}">
<div class="field-row"><div><label>请求路径</label><input id="imagePath" value="${esc(v.imagePath||'/images/generations')}"></div><div><label>模型 ID</label><input id="imageModel" value="${esc(v.imageModel)}"></div></div>
<label>图像 API Key（留空沿用文本 API Key）</label><input id="imageApiKey" type="password" value="${esc(v.imageApiKey||'')}">
<label>自定义请求头 JSON</label><textarea id="imageHeaders" class="workflow-json">${esc(v.imageHeaders||'{}')}</textarea>
<label>响应格式</label><select id="imageResponseFormat"><option value="" ${!v.imageResponseFormat?'selected':''}>自动（推荐，按模型默认）</option><option value="b64_json" ${v.imageResponseFormat==='b64_json'?'selected':''}>Base64</option><option value="url" ${v.imageResponseFormat==='url'?'selected':''}>URL</option></select>
<div class="divider-line"></div>
<h3>三、本地 ComfyUI 接口</h3>
<label>ComfyUI 服务地址</label><input id="comfyUrl" value="${esc(v.comfyUrl)}" placeholder="http://127.0.0.1:8188">
<div class="field-row"><div><label>提交任务路径</label><input id="comfyPromptPath" value="${esc(v.comfyPromptPath||'/prompt')}"></div><div><label>任务历史路径（支持 {prompt_id}）</label><input id="comfyHistoryPath" value="${esc(v.comfyHistoryPath||'/history/{prompt_id}')}"></div></div>
<label>读取图片路径</label><input id="comfyViewPath" value="${esc(v.comfyViewPath||'/view')}">
<label>自定义请求头 JSON</label><textarea id="comfyHeaders" class="workflow-json">${esc(v.comfyHeaders||'{}')}</textarea>
<label>ComfyUI API 工作流 JSON</label><textarea id="comfyWorkflow" class="workflow-json" placeholder="Save (API Format) 导出的 JSON；提示词节点使用 {{PROMPT}} 和 {{NEGATIVE_PROMPT}}，种子节点可使用 {{SEED}}。">${esc(v.comfyWorkflow||'')}</textarea>
<label>固定基础种子（每次任务按镜头/批次递增）</label><input id="comfySeed" type="number" value="${esc(v.comfySeed??123456789)}">
<div class="divider-line"></div>
<h3>四、MiniMax H3 视频生成服务</h3>
<p class="notice">视频服务部署在 AutoDL，桌面端只连接经过 Token 鉴权的 FastAPI 网关。不要将 ComfyUI 8188 端口直接暴露到公网。</p>
<label>AutoDL 视频网关 HTTPS 地址</label><input id="videoGatewayUrl" value="${esc(v.videoGatewayUrl||'')}" placeholder="https://video-gateway.example.com">
<label>独立 API Token</label><input id="videoApiToken" type="password" value="${esc(v.videoApiToken||'')}">
<label>健康检查路径</label><input id="videoHealthPath" value="${esc(v.videoHealthPath||'/health')}">
<div class="field-row"><div><label>创建任务路径</label><input id="videoSubmitPath" value="${esc(v.videoSubmitPath||'/api/v1/video/jobs')}"></div><div><label>任务状态路径（支持 {job_id}）</label><input id="videoJobPath" value="${esc(v.videoJobPath||'/api/v1/video/jobs/{job_id}')}"></div></div>
<div class="field-row"><div><label>取消任务路径</label><input id="videoCancelPath" value="${esc(v.videoCancelPath||'/api/v1/video/jobs/{job_id}/cancel')}"></div><div><label>下载视频路径</label><input id="videoDownloadPath" value="${esc(v.videoDownloadPath||'/api/v1/video/jobs/{job_id}/download')}"></div></div>
<label>任务进度轮询间隔（毫秒）</label><input id="videoPollInterval" type="number" min="2000" max="60000" step="1000" value="${esc(v.videoPollInterval||5000)}">
<div class="divider-line"></div>
<h3>五、AI 角色配音（OpenAI 兼容 TTS）</h3>
<p class="notice">TTS 请求由桌面端直接发送到你配置的语音服务。支持 OpenAI Speech API 及兼容接口；生成的音频随后上传到 AutoDL 网关并加入时间轴。</p>
<label>TTS API Base URL</label><input id="ttsBaseUrl" value="${esc(v.ttsBaseUrl||'https://api.openai.com/v1')}" placeholder="https://api.openai.com/v1">
<div class="field-row"><div><label>语音生成路径</label><input id="ttsPath" value="${esc(v.ttsPath||'/audio/speech')}"></div><div><label>TTS 模型 ID</label><input id="ttsModel" value="${esc(v.ttsModel||'gpt-4o-mini-tts')}"></div></div>
<label>TTS API Key</label><input id="ttsApiKey" type="password" value="${esc(v.ttsApiKey||'')}">
<label>自定义请求头 JSON</label><textarea id="ttsHeaders" class="workflow-json">${esc(v.ttsHeaders||'{}')}</textarea>
<div class="field-row"><div><label>默认音色</label><select id="ttsDefaultVoice">${['alloy','ash','coral','echo','fable','onyx','nova','sage','shimmer','verse','marin','cedar'].map(x=>'<option value="'+x+'" '+((v.ttsDefaultVoice||'alloy')===x?'selected':'')+'>'+x+'</option>').join('')}</select></div><div><label>输出音频格式</label><select id="ttsFormat"><option value="mp3" ${(v.ttsFormat||'mp3')==='mp3'?'selected':''}>MP3</option><option value="wav" ${v.ttsFormat==='wav'?'selected':''}>WAV</option><option value="opus" ${v.ttsFormat==='opus'?'selected':''}>OPUS</option><option value="aac" ${v.ttsFormat==='aac'?'selected':''}>AAC</option><option value="flac" ${v.ttsFormat==='flac'?'selected':''}>FLAC</option></select></div></div>
<div class="divider-line"></div>
<h3>六、分阶段提示词模板</h3>
<p class="notice">以下模板会作为各阶段的 system prompt。修改后立即用于新任务，不影响已保存的历史内容。</p>
<label>剧本创作系统提示词</label><textarea id="promptScript" class="prompt-template">${esc(prompts.script||DEFAULT_PROMPTS.script)}</textarea>
<label>分镜拆解系统提示词</label><textarea id="promptStoryboard" class="prompt-template">${esc(prompts.storyboard||DEFAULT_PROMPTS.storyboard)}</textarea>
<label>图像提示词增强系统提示词</label><textarea id="promptImage" class="prompt-template">${esc(prompts.image||DEFAULT_PROMPTS.image)}</textarea>
<label>视频生成提示词增强系统提示词</label><textarea id="promptVideo" class="prompt-template">${esc(prompts.video||DEFAULT_PROMPTS.video)}</textarea>
<label class="toggle-row"><input id="enhanceVideoPrompt" type="checkbox" ${v.enhanceVideoPrompt!==false?'checked':''}> 视频生成前自动增强动作节拍、运镜与连续性（推荐开启）</label>
<label class="toggle-row"><input id="enhanceImagePrompt" type="checkbox" ${v.enhanceImagePrompt!==false?'checked':''}> 图像生成前自动调用文本模型增强提示词（推荐开启）</label>
<div class="settings-actions"><button class="primary" id="saveSettings">保存所有配置</button><button class="secondary" id="resetPrompts">恢复四套专业提示词默认模板</button><button class="secondary" id="testModel">测试文本接口</button><button class="secondary" id="testImageApi">测试图像接口（会请求生成）</button><button class="secondary" id="testVideoGateway">测试视频网关连接</button></div>
<div id="settingsStatus" class="status-message"></div>
<p class="notice">API Key 和自定义请求头保存在当前设备。云端生成会向所配置的服务发送提示词和图片请求。ComfyUI 固定种子只在工作流实际使用 {{SEED}} 时生效。</p>
</div>`}
async function createProject(){const title=prompt('给你的漫剧起个名字：','未命名漫剧');if(!title)return;const p={id:crypto.randomUUID(),title,logline:'',idea:'',script:'',storyboard:[],assets:[],generatedImages:[],videoJobs:[],generatedVideos:[],voiceProfiles:{},timeline:{clips:[],subtitles:[],audio_tracks:[],dialogues:[]},updated_at:new Date().toLocaleString()};state.projects.unshift(p);state.current=p.id;await persist(p);render();}
function bindView(){
  const p=activeProject();
  const on=(id,fn)=>{const e=$('#'+id);if(e)e.onclick=fn;};
  on('emptyCreate',createProject);
  document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.go;render();});
  on('saveLogline',async()=>{p.logline=$('#logline').value;await persist(p);toast('简介已保存');});
  on('quickScript',()=>{state.tab='script';render();});
  on('generateScript',async()=>{p.idea=$('#idea').value;await aiGenerate('请根据以下创意创作一份适合 AI 漫剧制作的剧本，包含标题、故事梗概、角色表、分场剧本和对白。题材：'+$('#genre').value+'；篇幅：'+$('#length').value+'。已有角色/场景/道具资产：'+JSON.stringify(p.assets||[])+'。创意：'+p.idea,'scriptOutput',async v=>{p.script=v;await persist(p);});});
  on('saveScript',async()=>{p.script=$('#scriptOutput').value;await persist(p);toast('剧本已保存');});
  on('copyScript',()=>navigator.clipboard.writeText($('#scriptOutput').value).then(()=>toast('已复制')));
  on('generateBoards',async()=>{await aiGenerate('严格按系统分镜规范拆解以下剧本，覆盖关键动作、反应和情绪转折；每个镜头独立描述角色锚点与场景连续性。只返回合法 JSON 数组，不要 Markdown 围栏。每项必须包含 id,scene,time,shot,angle,camera,duration,visual,characters,action,expression,composition,lighting,color,mood,continuity,image_prompt,negative_prompt。不得增加原剧本不存在的事件。已有角色/场景/道具资产：'+JSON.stringify(p.assets||[])+'。剧本：'+$('#boardInput').value,'__boards',async v=>{try{const arr=JSON.parse(v.replace(/^\`\`\`json?/,'').replace(/\`\`\`$/,'').trim());p.storyboard=arr;await persist(p);render();}catch{toast('模型返回格式异常，请重试或调整提示词');}},'storyboard');});
  if(state.tab==='image'&&p) bindImageStudio(p,state,{persist,toast,render});
  if(state.tab==='video'&&p) bindVideoStudio(p,state,{persist,toast,render});
  if(state.tab==='timeline'&&p) bindTimelineStudio(p,state,{persist,toast,render});
  if(state.tab==='production'&&p) bindProductionStudio(p,state,{persist,toast,render});
  on('addAsset',async()=>{const name=prompt('资产名称');if(!name)return;const type=prompt('类型：角色 / 场景 / 道具','角色')||'角色';const description=prompt('外观与设定描述','')||'';p.assets=p.assets||[];p.assets.push({id:crypto.randomUUID(),name,type,description,reference_image_id:null});await persist(p);render();});
  document.querySelectorAll('[data-delete-asset]').forEach(b=>b.onclick=async()=>{p.assets.splice(Number(b.dataset.deleteAsset),1);await persist(p);render();});
  document.querySelectorAll('[data-asset-reference]').forEach(e=>e.onchange=async()=>{const a=p.assets[Number(e.dataset.assetReference)];if(!a)return;a.reference_image_id=e.value||null;await persist(p);toast('资产标准参考图已更新');});
  document.querySelectorAll('[data-board-assets]').forEach(e=>e.onchange=async()=>{const b=p.storyboard[Number(e.dataset.boardAssets)];if(!b)return;b.asset_ids=Array.from(e.selectedOptions).map(o=>o.value);await persist(p);toast('分镜资产关联已保存');});
  document.querySelectorAll('[data-board-auto-match]').forEach(e=>e.onclick=async()=>{const b=p.storyboard[Number(e.dataset.boardAutoMatch)];if(!b)return;const haystack=[b.title,b.scene,b.characters,b.visual,b.action,b.expression,b.continuity].map(v=>typeof v==='string'?v:JSON.stringify(v||'')).join(' ').toLocaleLowerCase();const matches=(p.assets||[]).filter(a=>a.name&&haystack.includes(a.name.toLocaleLowerCase())).map(a=>a.id);b.asset_ids=matches;await persist(p);render();toast(matches.length?'自动关联 '+matches.length+' 项资产':'未找到名称完全匹配的资产，可在列表中手动选择');});
  on('saveSettings',()=>{try{const parseHeaders=id=>{const raw=$('#'+id).value.trim()||'{}';const obj=JSON.parse(raw);if(!obj||Array.isArray(obj)||typeof obj!=='object')throw new Error(id+' 必须是 JSON 对象');return raw;};state.settings={...state.settings,baseUrl:$('#baseUrl').value.trim(),chatPath:$('#chatPath').value.trim(),model:$('#model').value.trim(),apiKey:$('#apiKey').value.trim(),textHeaders:parseHeaders('textHeaders'),ttsBaseUrl:$('#ttsBaseUrl').value.trim(),ttsPath:$('#ttsPath').value.trim(),ttsModel:$('#ttsModel').value.trim(),ttsApiKey:$('#ttsApiKey').value.trim(),ttsHeaders:parseHeaders('ttsHeaders'),ttsDefaultVoice:$('#ttsDefaultVoice').value,ttsFormat:$('#ttsFormat').value,textTemperature:Number($('#textTemperature').value),imageBaseUrl:$('#imageBaseUrl').value.trim(),imagePath:$('#imagePath').value.trim(),imageModel:$('#imageModel').value.trim(),imageApiKey:$('#imageApiKey').value.trim(),imageHeaders:parseHeaders('imageHeaders'),imageResponseFormat:$('#imageResponseFormat').value,comfyUrl:$('#comfyUrl').value.trim(),comfyPromptPath:$('#comfyPromptPath').value.trim(),comfyHistoryPath:$('#comfyHistoryPath').value.trim(),comfyViewPath:$('#comfyViewPath').value.trim(),comfyHeaders:parseHeaders('comfyHeaders'),comfyWorkflow:$('#comfyWorkflow').value,comfySeed:Number($('#comfySeed').value),videoGatewayUrl:$('#videoGatewayUrl').value.trim(),videoApiToken:$('#videoApiToken').value.trim(),videoHealthPath:$('#videoHealthPath').value.trim(),videoSubmitPath:$('#videoSubmitPath').value.trim(),videoJobPath:$('#videoJobPath').value.trim(),videoCancelPath:$('#videoCancelPath').value.trim(),videoDownloadPath:$('#videoDownloadPath').value.trim(),videoPollInterval:Number($('#videoPollInterval').value||5000),textTemperature:Number($('#textTemperature').value),enhanceImagePrompt:$('#enhanceImagePrompt').checked,prompts:{script:$('#promptScript').value,storyboard:$('#promptStoryboard').value,image:$('#promptImage').value,video:$('#promptVideo').value},enhanceVideoPrompt:$('#enhanceVideoPrompt').checked};localStorage.setItem('aniforge-settings',JSON.stringify(state.settings));toast('所有接口与提示词配置已保存');render();}catch(e){$('#settingsStatus').textContent='配置未保存：'+e.message;}});
  on('testModel',async()=>{await saveSettingsFromForm();await aiGenerate('请只回复：连接成功。','settingsStatus',null,'test');});
  on('resetPrompts',()=>{if(!confirm('恢复四个阶段的专业默认提示词？'))return;$('#promptScript').value=DEFAULT_PROMPTS.script;$('#promptStoryboard').value=DEFAULT_PROMPTS.storyboard;$('#promptImage').value=DEFAULT_PROMPTS.image;$('#promptVideo').value=DEFAULT_PROMPTS.video;});
  on('testVideoGateway',async()=>{await saveSettingsFromForm();const status=$('#settingsStatus');status.textContent='正在连接视频网关…';try{if(!state.settings.videoGatewayUrl)throw new Error('请填写视频网关 URL');const response=await fetch(joinUrl(state.settings.videoGatewayUrl,state.settings.videoHealthPath||'/health'),{headers:state.settings.videoApiToken?{Authorization:'Bearer '+state.settings.videoApiToken}:{}});const body=await response.json();if(!response.ok||!body.ok||body.comfyui!=='online')throw new Error('HTTP '+response.status+' '+JSON.stringify(body));status.textContent='视频网关与 ComfyUI 均连接成功。';}catch(e){status.textContent='视频网关连接失败：'+e.message;}});
  on('testImageApi',async()=>{await saveSettingsFromForm();const status=$('#settingsStatus');status.textContent='正在检查图像接口…';try{const h=parseHeaders(state.settings.imageHeaders);const r=await fetch(joinUrl(state.settings.imageBaseUrl,state.settings.imagePath),{method:'POST',headers:{'Content-Type':'application/json',...((state.settings.imageApiKey||state.settings.apiKey)?{Authorization:'Bearer '+(state.settings.imageApiKey||state.settings.apiKey)}:{}),...h},body:JSON.stringify({model:state.settings.imageModel,prompt:'A simple clean studio test image',n:1,size:'1024x1024',...(state.settings.imageResponseFormat?{response_format:state.settings.imageResponseFormat}:{})})});const body=await r.text();if(!r.ok)throw new Error('HTTP '+r.status+' '+body.slice(0,400));status.textContent='图像接口请求成功。';}catch(e){status.textContent='图像接口测试失败：'+e.message;}});
}
function parseHeaders(raw){const v=JSON.parse(raw||'{}');if(!v||Array.isArray(v)||typeof v!=='object')throw new Error('自定义请求头必须是 JSON 对象');return v;}
function joinUrl(base,path){return (base||'').replace(/\/$/,'')+'/'+(path||'').replace(/^\//,'');}
async function saveSettingsFromForm(){const ids=['baseUrl','chatPath','model','apiKey','textHeaders','textTemperature','imageBaseUrl','imagePath','imageModel','imageApiKey','imageHeaders','imageResponseFormat','comfyUrl','comfyPromptPath','comfyHistoryPath','comfyViewPath','comfyHeaders','comfyWorkflow','comfySeed','videoGatewayUrl','videoApiToken','videoHealthPath','videoSubmitPath','videoJobPath','videoCancelPath','videoDownloadPath','videoPollInterval','enhanceImagePrompt','promptScript','promptStoryboard','promptImage','promptVideo','enhanceVideoPrompt'];if(!$('#baseUrl'))return;const raw=id=>$('#'+id)?.value??'';const parsed=id=>{parseHeaders(raw(id));return raw(id);};state.settings={...state.settings,baseUrl:raw('baseUrl').trim(),chatPath:raw('chatPath').trim(),model:raw('model').trim(),apiKey:raw('apiKey').trim(),textHeaders:parsed('textHeaders'),textTemperature:Number(raw('textTemperature')),imageBaseUrl:raw('imageBaseUrl').trim(),imagePath:raw('imagePath').trim(),imageModel:raw('imageModel').trim(),imageApiKey:raw('imageApiKey').trim(),imageHeaders:parsed('imageHeaders'),imageResponseFormat:raw('imageResponseFormat'),comfyUrl:raw('comfyUrl').trim(),comfyPromptPath:raw('comfyPromptPath').trim(),comfyHistoryPath:raw('comfyHistoryPath').trim(),comfyViewPath:raw('comfyViewPath').trim(),comfyHeaders:parsed('comfyHeaders'),comfyWorkflow:raw('comfyWorkflow'),comfySeed:Number(raw('comfySeed')),videoGatewayUrl:raw('videoGatewayUrl').trim(),videoApiToken:raw('videoApiToken').trim(),videoHealthPath:raw('videoHealthPath').trim(),videoSubmitPath:raw('videoSubmitPath').trim(),videoJobPath:raw('videoJobPath').trim(),videoCancelPath:raw('videoCancelPath').trim(),videoDownloadPath:raw('videoDownloadPath').trim(),videoPollInterval:Number(raw('videoPollInterval')||5000),enhanceImagePrompt:$('#enhanceImagePrompt').checked,prompts:{script:raw('promptScript'),storyboard:raw('promptStoryboard'),image:raw('promptImage'),video:raw('promptVideo')},enhanceVideoPrompt:$('#enhanceVideoPrompt').checked};localStorage.setItem('aniforge-settings',JSON.stringify(state.settings));}
async function aiGenerate(promptText,target,done,stage='script'){
  if(!state.settings.apiKey&&!Object.keys(parseHeaders(state.settings.textHeaders||'{}')).length){alert('请在设置页配置 API Key 或自定义认证请求头。');state.tab='settings';render();return;}
  const el=target==='__boards'?$('#generateBoards'):$('#'+target);const old=el?.textContent;if(el){el.disabled=true;el.textContent='✦ 正在生成…';}
  const status=$('#settingsStatus');if(status)status.textContent='正在请求模型…';
  try{
    const base=joinUrl(state.settings.baseUrl,state.settings.chatPath||'/chat/completions');
    const custom=parseHeaders(state.settings.textHeaders||'{}');
    const response=await fetch(base,{method:'POST',headers:{'Content-Type':'application/json',...(state.settings.apiKey?{Authorization:'Bearer '+state.settings.apiKey}:{}),...custom},body:JSON.stringify({model:state.settings.model,messages:[{role:'system',content:(state.settings.prompts&&state.settings.prompts[stage])||DEFAULT_PROMPTS[stage]||defaultPrompt},{role:'user',content:promptText}],temperature:stage==='test'?0:Number(state.settings.textTemperature??0.25)})});
    const data=await response.json();if(!response.ok)throw new Error(data.error?.message||'HTTP '+response.status);
    const value=data.choices?.[0]?.message?.content;if(!value)throw new Error('模型没有返回文本');
    if(target==='__boards'){await done(value);}else if(target==='settingsStatus')status.textContent=value;else { $('#'+target).value=value; if(done) await done(value); }
  }catch(e){if(status)status.textContent='请求失败：'+e.message;else alert('AI 请求失败：'+e.message);}
  finally{if(el){el.disabled=false;el.textContent=old;}}
}
function toast(msg){const t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.append(t);setTimeout(()=>t.remove(),2200);}
refresh();
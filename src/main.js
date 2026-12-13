import { invoke } from '@tauri-apps/api/core';
import './styles.css';
import { renderImageStudio, bindImageStudio } from './image-studio.js';

const $ = (s) => document.querySelector(s);
const defaults = {baseUrl:'https://openrouter.ai/api/v1',model:'openai/gpt-4o-mini',apiKey:'',imageProvider:'openai',imageBaseUrl:'https://api.openai.com/v1',imageModel:'gpt-image-1',comfyUrl:'http://127.0.0.1:8188',comfyWorkflow:''};
const state = { projects: [], current: null, tab: 'overview', settings: {...defaults,...JSON.parse(localStorage.getItem('aniforge-settings') || '{}')} };
const esc = (s='') => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaultPrompt = '你是一位专业的动画编剧与分镜导演。请根据用户提供的创意，输出结构清晰、可制作的中文漫剧内容。';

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
  $('#app').innerHTML = `
  <aside class="sidebar">
    <div class="brand"><div class="brand-mark">A</div><div><b>AniForge</b><small>AI 漫工坊</small></div></div>
    <button class="new-project" id="newProject">＋ 新建漫剧项目</button>
    <div class="nav-label">创作空间</div>
    <button class="nav-item ${state.tab==='overview'?'active':''}" data-tab="overview">◫　创作总览</button>
    <button class="nav-item ${state.tab==='script'?'active':''}" data-tab="script">▤　剧本工坊</button>
    <button class="nav-item ${state.tab==='storyboard'?'active':''}" data-tab="storyboard">▦　智能分镜</button>
    <button class="nav-item ${state.tab==='assets'?'active':''}" data-tab="assets">◇　角色与资产</button>
    <button class="nav-item" data-tab="image">AI 图像工坊</button>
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
  if (!p) return `<div class="empty-state"><div class="empty-icon">✦</div><h1>把脑海中的故事，变成一部漫剧</h1><p>从一个灵感开始，让 AI 协助你完成剧本、分镜与角色资产。</p><button class="primary" id="emptyCreate">创建第一个项目</button></div>`;
  if (state.tab==='overview') return `
    <div class="page-heading"><div><div class="eyebrow">CREATIVE STUDIO / 01</div><h1>创作总览</h1><p>欢迎回来，今天也让灵感落地。</p></div><button class="primary" id="quickScript">✦ AI 生成故事大纲</button></div>
    <div class="hero-card"><div><span class="tag">当前项目</span><h2>${esc(p.title)}</h2><p>${esc(p.logline || '为这个故事写下一句简介，让创作有一个起点。')}</p><div class="hero-meta"><span>◷ 最近编辑 ${esc(p.updated_at || '刚刚')}</span><span>▦ ${(p.storyboard||[]).length} 个分镜</span></div></div><div class="hero-art"><div class="orb"></div><span>STORY<br>UNIVERSE</span></div></div>
    <div class="section-title"><div><h2>创作流程</h2><p>循序渐进，把故事打磨成作品</p></div></div>
    <div class="workflow-grid"><button class="workflow-card" data-go="script"><i>▤</i><b>剧本创作</b><span>故事大纲、章节与对白</span><small>进入工坊　↗</small></button><button class="workflow-card" data-go="storyboard"><i>▦</i><b>智能分镜</b><span>镜头拆解、景别与画面提示词</span><small>进入工坊　↗</small></button><button class="workflow-card" data-go="assets"><i>◇</i><b>角色资产</b><span>人物设定、场景与道具档案</span><small>进入资产库　↗</small></button></div>
    <div class="section-title"><div><h2>项目内容</h2><p>当前项目的创作底稿</p></div></div>
    <div class="editor-card"><label>故事简介</label><textarea id="logline" placeholder="用几句话描述你的故事...">${esc(p.logline||'')}</textarea><div class="editor-footer"><span>自动保存到本地项目</span><button class="secondary" id="saveLogline">保存简介</button></div></div>`;
  if (state.tab==='script') return `<div class="page-heading"><div><div class="eyebrow">WRITING ROOM / 02</div><h1>剧本工坊</h1><p>从灵感到完整故事，让 AI 成为你的编剧搭档。</p></div><button class="primary" id="generateScript">✦ 生成剧本</button></div><div class="editor-layout"><div class="editor-card"><label>故事创意 / 创作要求</label><textarea id="idea" class="large-text" placeholder="例如：在被海水淹没的未来都市，一名记忆修复师发现自己的记忆是被植入的……">${esc(p.idea||'')}</textarea><div class="field-row"><div><label>题材</label><select id="genre"><option>科幻悬疑</option><option>热血冒险</option><option>都市奇幻</option><option>古风仙侠</option><option>末日生存</option><option>恋爱日常</option></select></div><div><label>篇幅</label><select id="length"><option>短篇（3-5分钟）</option><option>中篇（10-15分钟）</option><option>系列（多集）</option></select></div></div></div><div class="editor-card output-card"><div class="output-head"><label>剧本输出</label><button class="text-button" id="copyScript">复制文本</button></div><textarea id="scriptOutput" class="output-text" placeholder="AI 生成的剧本将显示在这里...">${esc(p.script||'')}</textarea><div class="editor-footer"><span>支持继续编辑与保存</span><button class="secondary" id="saveScript">保存剧本</button></div></div></div>`;
  if (state.tab==='storyboard') return `<div class="page-heading"><div><div class="eyebrow">STORYBOARD / 03</div><h1>智能分镜</h1><p>将剧本转化为可执行的镜头语言。</p></div><button class="primary" id="generateBoards">✦ AI 拆解分镜</button></div><div class="editor-card"><label>输入剧本片段</label><textarea id="boardInput" class="large-text" placeholder="粘贴需要拆解的剧本...">${esc(p.script||'')}</textarea></div><div id="boards" class="board-list">${(p.storyboard||[]).map((b,i)=>boardCard(b,i)).join('') || '<div class="hint-card">尚无分镜。输入剧本后点击「AI 拆解分镜」。</div>'}</div>`;
  if (state.tab==='assets') return `<div class="page-heading"><div><div class="eyebrow">ASSET LIBRARY / 04</div><h1>角色与资产</h1><p>建立统一的视觉设定，保持角色与世界观的一致性。</p></div><button class="primary" id="addAsset">＋ 添加资产</button></div><div class="asset-grid">${(p.assets||[]).map((a,i)=>`<div class="asset-card"><div class="asset-placeholder">◇</div><b>${esc(a.name)}</b><span>${esc(a.type)}</span><p>${esc(a.description)}</p><button class="text-button" data-delete-asset="${i}">删除</button></div>`).join('') || '<div class="hint-card">资产库还是空的。添加角色、场景或道具设定，逐步构建你的故事世界。</div>'}</div>`;
  return '';
}
function boardCard(b,i){return `<article class="board-card"><div class="board-number">${String(i+1).padStart(2,'0')}</div><div><div class="board-top"><b>${esc(b.title||'镜头 '+(i+1))}</b><span class="tag">${esc(b.shot||'待设定景别')}</span></div><p>${esc(b.visual||'')}</p><small>运镜：${esc(b.camera||'固定')}　时长：${esc(b.duration||'5秒')}</small><p class="prompt">${esc(b.prompt||'')}</p></div></article>`}
function settingsView(){return `<div class="page-heading"><div><div class="eyebrow">PREFERENCES / 05</div><h1>模型设置</h1><p>连接兼容 OpenAI Chat Completions API 的模型服务。</p></div></div><div class="settings-card"><label>API Base URL</label><input id="baseUrl" value="${esc(state.settings.baseUrl)}" placeholder="https://openrouter.ai/api/v1"><label>模型名称</label><input id="model" value="${esc(state.settings.model)}" placeholder="openai/gpt-4o-mini"><label>API Key</label><input id="apiKey" type="password" value="${esc(state.settings.apiKey)}" placeholder="sk-..."><p class="notice">密钥仅保存在当前设备的应用本地存储中。请勿在公共设备上保存密钥。</p><button class="primary" id="saveSettings">保存模型配置</button><button class="secondary" id="testModel">发送测试请求</button><div id="settingsStatus" class="status-message"></div></div>`}
async function createProject(){const title=prompt('给你的漫剧起个名字：','未命名漫剧');if(!title)return;const p={id:crypto.randomUUID(),title,logline:'',idea:'',script:'',storyboard:[],assets:[],updated_at:new Date().toLocaleString()};state.projects.unshift(p);state.current=p.id;await persist(p);render();}
function bindView(){
  const p=activeProject();
  const on=(id,fn)=>{const e=$('#'+id);if(e)e.onclick=fn;};
  on('emptyCreate',createProject);
  document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.go;render();});
  on('saveLogline',async()=>{p.logline=$('#logline').value;await persist(p);toast('简介已保存');});
  on('quickScript',()=>{state.tab='script';render();});
  on('generateScript',async()=>{p.idea=$('#idea').value;await aiGenerate('请根据以下创意创作一份适合 AI 漫剧制作的剧本，包含标题、故事梗概、角色表、分场剧本和对白。题材：'+$('#genre').value+'；篇幅：'+$('#length').value+'。创意：'+p.idea,'scriptOutput',async v=>{p.script=v;await persist(p);});});
  on('saveScript',async()=>{p.script=$('#scriptOutput').value;await persist(p);toast('剧本已保存');});
  on('copyScript',()=>navigator.clipboard.writeText($('#scriptOutput').value).then(()=>toast('已复制')));
  on('generateBoards',async()=>{await aiGenerate('将以下剧本拆解为分镜。只返回 JSON 数组，不要 Markdown 代码围栏。每项字段：title,shot,visual,camera,duration,prompt。至少生成 5 个镜头。剧本：'+$('#boardInput').value,'__boards',async v=>{try{const arr=JSON.parse(v.replace(/^\`\`\`json?/,'').replace(/\`\`\`$/,'').trim());p.storyboard=arr;await persist(p);render();}catch{toast('模型返回格式异常，请重试或调整提示词');}});});
  if(state.tab==='image') bindImageStudio(p,state,{persist,toast,render});
  on('addAsset',async()=>{const name=prompt('资产名称');if(!name)return;const type=prompt('类型：角色 / 场景 / 道具','角色')||'角色';const description=prompt('外观与设定描述','')||'';p.assets=p.assets||[];p.assets.push({name,type,description});await persist(p);render();});
  document.querySelectorAll('[data-delete-asset]').forEach(b=>b.onclick=async()=>{p.assets.splice(Number(b.dataset.deleteAsset),1);await persist(p);render();});
  on('saveSettings',()=>{state.settings={baseUrl:$('#baseUrl').value.trim(),model:$('#model').value.trim(),apiKey:$('#apiKey').value.trim()};localStorage.setItem('aniforge-settings',JSON.stringify(state.settings));toast('模型配置已保存');render();});
  on('testModel',async()=>{state.settings={baseUrl:$('#baseUrl').value.trim(),model:$('#model').value.trim(),apiKey:$('#apiKey').value.trim()};await aiGenerate('请只回复：连接成功。','settingsStatus');});
}
async function aiGenerate(promptText,target,done){
  if(!state.settings.apiKey){alert('请先在「模型设置」中填写 API Key。');state.tab='settings';render();return;}
  const el=target==='__boards'?$('#generateBoards'):$('#'+target);const old=el?.textContent;if(el){el.disabled=true;el.textContent='✦ 正在生成…';}
  const status=$('#settingsStatus');if(status)status.textContent='正在请求模型…';
  try{
    const base=state.settings.baseUrl.replace(/\/$/,'');
    const response=await fetch(base+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+state.settings.apiKey},body:JSON.stringify({model:state.settings.model,messages:[{role:'system',content:defaultPrompt},{role:'user',content:promptText}],temperature:0.7})});
    const data=await response.json();if(!response.ok)throw new Error(data.error?.message||'HTTP '+response.status);
    const value=data.choices?.[0]?.message?.content;if(!value)throw new Error('模型没有返回文本');
    if(target==='__boards'){await done(value);}else if(target==='settingsStatus')status.textContent=value;else { $('#'+target).value=value; if(done) await done(value); }
  }catch(e){if(status)status.textContent='请求失败：'+e.message;else alert('AI 请求失败：'+e.message);}
  finally{if(el){el.disabled=false;el.textContent=old;}}
}
function toast(msg){const t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.append(t);setTimeout(()=>t.remove(),2200);}
refresh();
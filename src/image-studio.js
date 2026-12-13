const $ = (s) => document.querySelector(s);
const join = (base,path) => (base||'').replace(/\/$/,'')+'/'+(path||'').replace(/^\//,'');
function headers(raw){const h=JSON.parse(raw||'{}');if(!h||Array.isArray(h)||typeof h!=='object')throw new Error('请求头必须是 JSON 对象');return h;}
function tokens(v,p,n,seed){if(typeof v==='string'){if(v==='{{SEED}}')return Number(seed);return v.replaceAll('{{PROMPT}}',p).replaceAll('{{NEGATIVE_PROMPT}}',n).replaceAll('{{SEED}}',String(seed));}if(Array.isArray(v))return v.map(x=>tokens(x,p,n,seed));if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,tokens(x,p,n,seed)]));return v;}
function toData(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});}
function parseJson(text){const fence=String.fromCharCode(96).repeat(3);const clean=String(text||'').replace(new RegExp('^'+fence+'(?:json)?\\s*','i'),'').replace(new RegExp('\\s*'+fence+'$'),'').trim();try{return JSON.parse(clean);}catch(e){const a=clean.indexOf('{'),b=clean.lastIndexOf('}');if(a>=0&&b>a)return JSON.parse(clean.slice(a,b+1));throw new Error('增强模型未返回合法 JSON');}}
export function renderImageStudio(project,state,esc){
 project=project||{generatedImages:[],storyboard:[],assets:[]};
 const images=project.generatedImages||[];
 const options=(project.storyboard||[]).map((b,i)=>'<option value="'+i+'">'+esc('镜头 '+(i+1)+' · '+(b.title||'未命名镜头'))+'</option>').join('');
 const cards=images.slice().reverse().map(x=>'<article class="generated-card"><img src="'+esc(x.src)+'" alt="'+esc(x.prompt||'AI 图像')+'"><div class="generated-meta"><b>'+esc(x.title||'AI 图像')+'</b><small>'+esc(x.provider||'')+' · '+esc(x.created_at||'')+'</small><p>'+esc(x.prompt||'')+'</p><details><summary>最终提示词</summary><p>'+esc(x.finalPrompt||x.prompt||'')+'</p></details><button class="text-button" data-delete-image="'+esc(x.id)+'">从项目移除</button></div></article>').join('');
 return '<div class="page-heading"><div><div class="eyebrow">IMAGE STUDIO / 06</div><h1>AI 图像工坊</h1><p>先进行提示词工程化增强，再调用图像模型或 ComfyUI。</p></div><span class="tag">提示词增强流水线</span></div>'+
 '<div class="image-workspace"><section class="editor-card image-controls"><div class="field-row"><div><label>生成引擎</label><select id="imageProvider"><option value="openai">云端图像 API</option><option value="comfyui">本地 ComfyUI</option></select></div><div><label>画面尺寸</label><select id="imageSize"><option value="1024x1024">1:1 方形</option><option value="1536x1024">3:2 横版</option><option value="1024x1536">2:3 竖版</option></select></div></div>'+
 '<label>原始画面描述</label><textarea id="imagePrompt" class="large-text" placeholder="描述主体、场景、动作或选择一个分镜……"></textarea><label>负面提示词补充</label><textarea id="negativePrompt" class="negative-prompt" placeholder="模型专属排除项"></textarea>'+
 '<div class="field-row"><div><label>关联分镜</label><select id="imageBoard"><option value="">不关联分镜</option>'+options+'</select></div><div><label>生成数量</label><select id="imageCount"><option value="1">1 张</option><option value="2">2 张</option><option value="3">3 张</option><option value="4">4 张</option></select></div></div>'+
 '<div class="image-actions"><button class="primary" id="generateImage">✦ 增强提示词并生成</button><button class="secondary" id="useBoardPrompt">从选中分镜填入提示词</button></div>'+
 '<div class="pipeline-steps"><span data-step="enhance">01 提示词增强</span><span data-step="submit">02 提交生成</span><span data-step="collect">03 收集结果</span><span data-step="save">04 保存资产</span></div>'+
 '<label>最终发送给图像模型的提示词</label><textarea id="finalImagePrompt" class="large-text final-prompt" placeholder="增强结果会显示在这里"></textarea><label>最终负面提示词</label><textarea id="finalNegativePrompt" class="negative-prompt"></textarea><div id="imageStatus" class="status-message"></div>'+
 '<p class="notice">设置页可配置所有服务地址、请求路径、密钥、请求头和提示词模板。ComfyUI 工作流支持 {{PROMPT}}、{{NEGATIVE_PROMPT}}、{{SEED}}。</p></section>'+
 '<section class="image-gallery"><div class="gallery-heading"><div><h2>项目图像资产</h2><p>'+images.length+' 张已生成图片</p></div></div><div class="generated-grid">'+(cards||'<div class="hint-card">暂无图像资产。</div>')+'</div></section></div>';
}
async function enhance(settings,raw,negative,board,assets){
 if(settings.enhanceImagePrompt===false)return {prompt:raw,negative_prompt:negative};
 const textHeaders=headers(settings.textHeaders);if(!settings.apiKey&&!Object.keys(textHeaders).length)throw new Error('提示词增强需要文本 API Key 或自定义认证请求头，请在设置页配置或关闭自动增强。');
 const system=(settings.prompts&&settings.prompts.image)||'你是专业动画美术指导和图像提示词工程师。输出完整、精确、可执行的图像提示词 JSON。';
 const user='将以下输入扩写为图像生成最终提示词。\n原始描述：'+raw+'\n用户负面提示词：'+negative+'\n分镜信息：'+JSON.stringify(board||{})+'\n角色和资产设定：'+JSON.stringify(assets||[])+'\n要求：角色外观、服装、发型、道具、场景、主体数量和空间关系保持一致；明确动作、表情、景别、机位、构图、前中后景、光线方向、色彩、材质、风格；排除文字水印与结构错误。只输出 JSON：{prompt,negative_prompt,continuity_lock,shot_plan}。prompt 必须完整独立，可直接送入图像模型。';
 const h=textHeaders;
 const r=await fetch(join(settings.baseUrl,settings.chatPath||'/chat/completions'),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+settings.apiKey,...h},body:JSON.stringify({model:settings.model,messages:[{role:'system',content:system},{role:'user',content:user}],temperature:Math.min(Number(settings.textTemperature||0.2),0.25)})});
 const data=await r.json();if(!r.ok)throw new Error(data.error&&data.error.message||'提示词增强 HTTP '+r.status);
 const out=parseJson(data.choices&&data.choices[0]&&data.choices[0].message&&data.choices[0].message.content);
 if(!out.prompt)throw new Error('增强结果缺少 prompt 字段');
 return {prompt:out.prompt,negative_prompt:[out.negative_prompt||'',negative||''].filter(Boolean).join(', '),continuity_lock:out.continuity_lock||'',shot_plan:out.shot_plan||''};
}
async function cloud(settings,prompt,negative,count,size){
 const key=settings.imageApiKey||settings.apiKey;const custom=headers(settings.imageHeaders);if(!key&&!Object.keys(custom).length)throw new Error('请在设置页配置图像 API Key 或自定义认证请求头');
 const body={model:settings.imageModel,prompt:negative?prompt+'\nNegative prompt: '+negative:prompt,n:count,size};
 if(settings.imageResponseFormat)body.response_format=settings.imageResponseFormat;
 const r=await fetch(join(settings.imageBaseUrl,settings.imagePath||'/images/generations'),{method:'POST',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{}),...custom},body:JSON.stringify(body)});
 const data=await r.json();if(!r.ok)throw new Error(data.error&&data.error.message||'图像 API HTTP '+r.status);
 if(!Array.isArray(data.data)||!data.data.length)throw new Error('图像 API 未返回图片');
 return Promise.all(data.data.map(async x=>{if(x.b64_json)return 'data:image/png;base64,'+x.b64_json;if(x.url){const r2=await fetch(x.url);if(!r2.ok)throw new Error('下载图片失败');return toData(await r2.blob());}throw new Error('响应中没有 b64_json 或 url');}));
}
async function comfy(settings,prompt,negative,count,progress){
 let workflow;try{workflow=JSON.parse(settings.comfyWorkflow||'{}');}catch(e){throw new Error('ComfyUI 工作流 JSON 格式错误');}
 if(!Object.keys(workflow).length)throw new Error('请在设置页粘贴 ComfyUI API 工作流');
 const base=settings.comfyUrl,head={'Content-Type':'application/json',...headers(settings.comfyHeaders)},out=[];
 for(let i=0;i<count;i++){
  const seed=Number(settings.comfySeed||0)+i;progress('提交 ComfyUI 任务 '+(i+1)+'/'+count+'，seed='+seed);
  const q=await fetch(join(base,settings.comfyPromptPath||'/prompt'),{method:'POST',headers:head,body:JSON.stringify({prompt:tokens(workflow,prompt,negative,seed),client_id:crypto.randomUUID()})});
  const queued=await q.json();if(!q.ok||!queued.prompt_id)throw new Error(queued.error&&queued.error.message||JSON.stringify(queued.node_errors||{})||'ComfyUI 提交失败');
  let history=null;const hp=settings.comfyHistoryPath||'/history/{prompt_id}';
  for(let n=0;n<300;n++){await new Promise(resolve=>setTimeout(resolve,1000));const path=hp.replaceAll('{prompt_id}',encodeURIComponent(queued.prompt_id));const hr=await fetch(join(base,path),{headers:headers(settings.comfyHeaders)});if(!hr.ok)continue;const h=await hr.json();history=h[queued.prompt_id];if(history&&history.outputs&&Object.keys(history.outputs).length)break;if(n%10===0)progress('ComfyUI 正在生成第 '+(i+1)+' 张…');}
  if(!history||!history.outputs)throw new Error('ComfyUI 任务超时');
  const files=Object.values(history.outputs).flatMap(node=>node.images||[]);if(!files.length)throw new Error('工作流没有 SaveImage 输出');
  for(const file of files){const qs=new URLSearchParams({filename:file.filename,subfolder:file.subfolder||'',type:file.type||'output'});const vr=await fetch(join(base,settings.comfyViewPath||'/view')+'?'+qs,{headers:headers(settings.comfyHeaders)});if(!vr.ok)throw new Error('读取 ComfyUI 图片失败');out.push(await toData(await vr.blob()));}
 }
 return out;
}
export function bindImageStudio(project,state,helpers){
 if(!project)return;
 const settings=state.settings,provider=$('#imageProvider');if(provider)provider.value=settings.imageProvider||'openai';
 $('#useBoardPrompt').addEventListener('click',()=>{const i=$('#imageBoard').value;if(i==='')return helpers.toast('请先选择分镜');const b=(project.storyboard||[])[Number(i)];$('#imagePrompt').value=b.image_prompt||b.prompt||b.visual||b.title||'';});
 $('#generateImage').addEventListener('click',async()=>{
  const raw=$('#imagePrompt').value.trim(),negative=$('#negativePrompt').value.trim(),count=Number($('#imageCount').value||1),size=$('#imageSize').value,idx=$('#imageBoard').value;
  if(!raw)return helpers.toast('请先填写画面提示词');
  const board=idx===''?null:(project.storyboard||[])[Number(idx)],button=$('#generateImage'),status=$('#imageStatus');settings.imageProvider=$('#imageProvider').value;localStorage.setItem('aniforge-settings',JSON.stringify(settings));
  const step=(name,msg)=>{document.querySelectorAll('[data-step]').forEach(x=>x.classList.toggle('active',x.dataset.step===name));status.textContent=msg;};
  button.disabled=true;button.textContent='✦ 正在执行流水线…';
  try{
   step('enhance','步骤 1/4：正在分析角色、场景、镜头和画面连续性…');
   const linkedAssets=board&&Array.isArray(board.asset_ids)?(project.assets||[]).filter(a=>board.asset_ids.includes(a.id)):(project.assets||[]);const promptInfo=await enhance(settings,raw,negative,board,linkedAssets);
   $('#finalImagePrompt').value=promptInfo.prompt;$('#finalNegativePrompt').value=promptInfo.negative_prompt;
   step('submit','步骤 2/4：正在提交 '+(settings.imageProvider==='comfyui'?'ComfyUI':'云端图像 API')+' 任务…');
   const name=settings.imageProvider==='comfyui'?'ComfyUI':'Cloud Image API';
   const images=settings.imageProvider==='comfyui'?await comfy(settings,promptInfo.prompt,promptInfo.negative_prompt,count,msg=>{status.textContent='步骤 2/4：'+msg;}):await cloud(settings,promptInfo.prompt,promptInfo.negative_prompt,count,size);
   step('collect','步骤 3/4：已收到 '+images.length+' 张图像，正在整理资产…');
   project.generatedImages=project.generatedImages||[];
   images.forEach((src,i)=>project.generatedImages.push({id:crypto.randomUUID(),title:idx===''?'AI 生成图像':'镜头 '+(Number(idx)+1)+' · 生成图像',src,prompt:raw,finalPrompt:promptInfo.prompt,negativePrompt:promptInfo.negative_prompt,continuityLock:promptInfo.continuity_lock||'',shotPlan:promptInfo.shot_plan||'',asset_ids:board&&Array.isArray(board.asset_ids)?board.asset_ids.slice():[],storyboard_id:board?.id||String(Number(idx)+1),provider:name,seed:settings.imageProvider==='comfyui'?Number(settings.comfySeed||0)+i:null,created_at:new Date().toLocaleString()}));
   project.updated_at=new Date().toLocaleString();step('save','步骤 4/4：正在保存图像、提示词与连续性记录…');await helpers.persist(project);
   status.textContent='完成：'+images.length+' 张图像已保存，最终提示词与连续性约束已归档。';helpers.render();
  }catch(e){status.textContent='生成失败：'+(e.message||String(e));}
  finally{button.disabled=false;button.textContent='✦ 增强提示词并生成';}
 });
 document.querySelectorAll('[data-delete-image]').forEach(b=>b.addEventListener('click',async()=>{project.generatedImages=(project.generatedImages||[]).filter(x=>x.id!==b.dataset.deleteImage);await helpers.persist(project);helpers.render();}));
}

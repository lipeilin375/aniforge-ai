const $ = (s) => document.querySelector(s);
const join = (base, path) => (base || '').replace(/\/$/, '') + '/' + (path || '').replace(/^\//, '');
const authHeaders = (settings) => ({ Authorization: 'Bearer ' + (settings.videoApiToken || '') });
function escapeHtml(value='') { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function boardOptions(project) {
  return (project.storyboard || []).map((b, i) => '<option value="' + i + '">镜头 ' + String(i + 1).padStart(2, '0') + ' · ' + escapeHtml(b.title || b.scene || b.visual || '') + '</option>').join('');
}
function jobCard(job) {
  const status = ({queued:'排队中',running:'生成中',succeeded:'已完成',failed:'失败',cancelled:'已取消'})[job.status] || job.status;
  const progress = Math.max(0, Math.min(100, Number(job.progress || 0)));
  const actions = (job.status === 'queued' ? '<button class="secondary" data-cancel-job="' + escapeHtml(job.job_id) + '">取消排队任务</button>' : '') +
    (job.status === 'succeeded' ? '<button class="secondary" data-preview-video="' + escapeHtml(job.job_id) + '">加载预览</button><button class="secondary" data-download-video="' + escapeHtml(job.job_id) + '">下载 MP4</button>' : '');
  return '<article class="video-job-card" data-job-card="' + escapeHtml(job.job_id) + '">' +
    '<div class="video-job-head"><div><b>' + escapeHtml(job.title || job.workflow || 'H3 视频任务') + '</b><small>' + escapeHtml(job.workflow || '') + ' · ' + escapeHtml(job.created_at || '') + '</small></div><span class="video-status ' + escapeHtml(job.status) + '">' + status + '</span></div>' +
    '<div class="video-progress"><span style="width:' + progress + '%"></span></div><small class="video-job-stage">' + escapeHtml(job.stage || 'queued') + ' · ' + progress + '%</small>' +
    (job.error ? '<p class="video-error">' + escapeHtml(job.error) + '</p>' : '') +
    '<div class="video-job-actions">' + actions + '</div><div class="video-preview" id="video-preview-' + escapeHtml(job.job_id) + '"></div></article>';
}
export function renderVideoStudio(project) {
  if (!project) return '<div class="empty-state"><div class="empty-icon">▶</div><h1>视频工坊</h1><p>先创建或选择一个漫剧项目，再从分镜生成视频。</p></div>';
  const jobs = project.videoJobs || [];
  return '<div class="page-heading"><div><div class="eyebrow">VIDEO STUDIO / 06</div><h1>MiniMax H3 视频工坊</h1><p>将分镜、关键帧与角色参考素材转成可管理的视频镜头。</p></div><span class="tag">MiniMax H3</span></div>' +
  '<div class="video-workspace"><section class="editor-card video-create"><div class="video-section-title"><b>创建视频任务</b><small>通过 AutoDL 网关调用 ComfyUI H3 工作流</small></div>' +
  '<div class="field-row"><div><label>生成模式</label><select id="videoWorkflow"><option value="fl2va">FL2VA · 文本 / 首尾帧</option><option value="ref2va">Ref2VA · 多模态参考</option></select></div><div><label>关联分镜</label><select id="videoBoard"><option value="">不关联分镜</option>' + boardOptions(project) + '</select></div></div>' +
  '<label>视频动作与镜头提示词</label><textarea id="videoPrompt" class="large-text" placeholder="描述镜头主体、动作节拍、场景、镜头运动、情绪与结尾状态。"></textarea>' +
  '<label>负面提示词</label><textarea id="videoNegative" class="negative-prompt" placeholder="避免角色变形、肢体错误、闪烁、镜头跳变等……"></textarea>' +
  '<label>增强后的最终视频提示词（自动生成，可手动修改）</label><textarea id="videoFinalPrompt" class="large-text final-prompt" placeholder="提交前自动生成详细视频提示词"></textarea>' +
  '<label>最终负面提示词</label><textarea id="videoFinalNegative" class="negative-prompt"></textarea>' +
  '<div class="field-row"><div><label>时长</label><select id="videoDuration">' + [4,5,6,8,10,12,15].map(n => '<option value="' + n + '"' + (n === 5 ? ' selected' : '') + '>' + n + ' 秒</option>').join('') + '</select></div><div><label>画面比例</label><select id="videoRatio"><option>16:9</option><option>9:16</option><option>1:1</option><option>4:3</option><option>3:4</option></select></div></div>' +
  '<div class="field-row"><div><label>随机种子（-1 为随机）</label><input id="videoSeed" type="number" value="-1" min="-1"></div><div><label>生成说明</label><div class="video-hint">H3 单段建议 4–15 秒。长场景拆成多个分镜。</div></div></div><div class="divider-line"></div>' +
  '<div id="fl2vaInputs"><label>首帧图片（可选）</label><input id="videoFirstFrame" type="file" accept="image/png,image/jpeg,image/webp"><label>尾帧图片（可选）</label><input id="videoLastFrame" type="file" accept="image/png,image/jpeg,image/webp"></div>' +
  '<div id="ref2vaInputs" hidden><label>角色 / 场景参考图片（最多 9 张）</label><input id="videoRefImages" type="file" accept="image/*" multiple><label>动作 / 镜头参考视频（最多 3 个）</label><input id="videoRefVideos" type="file" accept="video/*" multiple><label>音频参考（最多 3 个）</label><input id="videoRefAudios" type="file" accept="audio/*" multiple></div>' +
  '<div class="video-actions"><button class="secondary" id="previewVideoPrompt">✦ 增强提示词预览</button><button class="primary" id="submitVideoJob">✦ 提交 H3 生成任务</button><button class="secondary" id="fillVideoFromBoard">从分镜填充</button><button class="secondary" id="batchStoryboardVideos">批量提交未生成分镜</button></div><div id="videoStudioStatus" class="status-message"></div><div id="videoBatchStatus" class="status-message"></div>' +
  '<p class="notice">生成会消耗 AutoDL GPU 运行时间。首帧/尾帧用于 FL2VA；角色图片、视频和音频参考用于 Ref2VA。请先在设置页配置网关 URL 与 Token。</p></section>' +
  '<section class="video-jobs"><div class="gallery-heading"><div><h2>项目视频任务</h2><p>' + jobs.length + ' 个任务 · 自动刷新进度</p></div></div><div id="videoJobList">' + (jobs.length ? jobs.slice().reverse().map(jobCard).join('') : '<div class="hint-card">尚无视频任务。选择一个分镜开始生成。</div>') + '</div></section></div>';
}
export function bindVideoStudio(project, state, helpers) {
  if (!project) return;
  const settings = state.settings, mode = $('#videoWorkflow');
  const toggleMode = () => { const ref = mode.value === 'ref2va'; $('#fl2vaInputs').hidden = ref; $('#ref2vaInputs').hidden = !ref; };
  mode.addEventListener('change', () => { toggleMode(); lastPromptInfo=null; $('#videoFinalPrompt').value=''; $('#videoFinalNegative').value=''; }); toggleMode();
  const getBoard = () => { const value = $('#videoBoard').value; return value === '' ? null : (project.storyboard || [])[Number(value)]; };
  const assetsForBoard = board => board&&Array.isArray(board.asset_ids)?(project.assets||[]).filter(a=>board.asset_ids.includes(a.id)):(project.assets||[]);
  let lastPromptInfo = null;
  const fillBoard = () => {
    const board = getBoard(); if (!board) return helpers.toast('请先选择一个分镜');
    $('#videoPrompt').value = board.video_prompt || [board.visual,board.action,board.expression,board.camera,board.composition,board.lighting,board.continuity].filter(Boolean).join('；');
    $('#videoNegative').value = board.video_negative_prompt || board.negative_prompt || 'flicker, jitter, identity drift, deformed anatomy, extra limbs, inconsistent costume, text, watermark';
    $('#videoFinalPrompt').value='';$('#videoFinalNegative').value='';lastPromptInfo=null;
  };
  $('#fillVideoFromBoard').addEventListener('click', fillBoard);
  $('#previewVideoPrompt').addEventListener('click', async () => {
    const raw=$('#videoPrompt').value.trim();if(raw.length<3)return helpers.toast('请先填写具体的视频提示词');
    const button=$('#previewVideoPrompt');button.disabled=true;button.textContent='正在增强…';
    try {
      lastPromptInfo=await enhanceVideoPrompt(raw,$('#videoNegative').value.trim(),getBoard(),Number($('#videoDuration').value),$('#videoRatio').value);
      $('#videoFinalPrompt').value=lastPromptInfo.prompt;$('#videoFinalNegative').value=lastPromptInfo.negative_prompt||'';
      $('#videoStudioStatus').textContent='提示词增强完成。检查最终提示词后，再提交生成任务。';
    } catch(error) { $('#videoStudioStatus').textContent='提示词增强失败：'+error.message; }
    finally {button.disabled=false;button.textContent='✦ 增强提示词预览';}
  });
  $('#videoBoard').addEventListener('change', () => { if ($('#videoBoard').value !== '') fillBoard(); else { lastPromptInfo=null; $('#videoFinalPrompt').value=''; $('#videoFinalNegative').value=''; } });
  ['videoDuration','videoRatio'].forEach(id=>$('#'+id).addEventListener('change',()=>{lastPromptInfo=null;$('#videoFinalPrompt').value='';$('#videoFinalNegative').value='';}));
  $('#videoPrompt').addEventListener('input',()=>{lastPromptInfo=null;$('#videoFinalPrompt').value='';$('#videoFinalNegative').value='';});
  $('#videoNegative').addEventListener('input',()=>{lastPromptInfo=null;$('#videoFinalPrompt').value='';$('#videoFinalNegative').value='';});
  function parseModelJson(value) {
    const cleaned=String(value||'').replace(/^```(?:json)?/i,'').replace(/```$/,'').trim();
    try{return JSON.parse(cleaned);}catch(_){}
    const start=cleaned.indexOf('{'),end=cleaned.lastIndexOf('}');
    if(start>=0&&end>start)return JSON.parse(cleaned.slice(start,end+1));
    throw new Error('视频提示词增强结果不是合法 JSON');
  }
  async function enhanceVideoPrompt(raw, negative, board, duration, ratio) {
    if(settings.enhanceVideoPrompt===false)return {prompt:raw,negative_prompt:negative,continuity_lock:'',action_timeline:'',camera_plan:'',audio_direction:''};
    const custom=JSON.parse(settings.textHeaders||'{}');
    if(!settings.apiKey&&!Object.keys(custom).length)throw new Error('视频提示词增强需要文本模型接口，请配置 API Key 或关闭视频自动增强');
    const system=(settings.prompts&&settings.prompts.video)||'你是专业视频提示词工程师。输出合法 JSON，包含 prompt、negative_prompt、continuity_lock、action_timeline、camera_plan、audio_direction。';
    const user='请将用户分镜转换成适合 MiniMax H3 的完整视频生成提示词。\n原始提示词：'+raw+'\n用户负面提示词：'+negative+'\n时长：'+duration+' 秒；比例：'+ratio+'\n分镜：'+JSON.stringify(board||{})+'\n项目角色、场景、道具资产：'+JSON.stringify(assetsForBoard(board))+'\n要求：锁定角色身份和服装，动作节拍符合时长，摄影机运动单一明确，保持空间与光照连续；不要擅自增加角色或剧情；输出 JSON：prompt,negative_prompt,continuity_lock,action_timeline,camera_plan,audio_direction。';
    const response=await fetch(join(settings.baseUrl,settings.chatPath||'/chat/completions'),{
      method:'POST',
      headers:{'Content-Type':'application/json',...(settings.apiKey?{Authorization:'Bearer '+settings.apiKey}:{}),...custom},
      body:JSON.stringify({model:settings.model,messages:[{role:'system',content:system},{role:'user',content:user}],temperature:Math.min(Number(settings.textTemperature??0.2),0.2)})
    });
    const data=await response.json();
    if(!response.ok)throw new Error(data.error?.message||'视频提示词增强 HTTP '+response.status);
    const result=parseModelJson(data.choices?.[0]?.message?.content);
    if(!result.prompt)throw new Error('视频提示词增强缺少 prompt 字段');
    return {...result,negative_prompt:[result.negative_prompt||'',negative||''].filter(Boolean).join(', ')};
  }
  const persistJobs = async () => { project.updated_at = new Date().toLocaleString(); await helpers.persist(project); };
  const apiPath = (template,id) => template.replaceAll('{job_id}', encodeURIComponent(id));
  async function request(path, options={}) {
    const response = await fetch(join(settings.videoGatewayUrl,path),{...options,headers:{...authHeaders(settings),...(options.headers||{})}});
    if (!response.ok) throw new Error('视频服务 HTTP ' + response.status + ': ' + (await response.text()).slice(0,500));
    return response;
  }
  async function pollJob(job) {
    try {
      const response = await request(apiPath(settings.videoJobPath || '/api/v1/video/jobs/{job_id}',job.job_id));
      const result = await response.json(); Object.assign(job,result);
      if (result.status === 'succeeded') {
        project.generatedVideos = project.generatedVideos || [];
        if (!project.generatedVideos.some(v => v.job_id === job.job_id)) project.generatedVideos.push({
          id: crypto.randomUUID(),job_id:job.job_id,title:job.title || ('镜头视频 · ' + job.workflow),
          workflow:job.workflow,prompt:job.prompt || '',negative_prompt:job.negative_prompt||'',continuity_lock:job.continuity_lock||'',action_timeline:job.action_timeline||'',camera_plan:job.camera_plan||'',audio_direction:job.audio_direction||'',seed:job.seed,created_at:job.created_at,
          download_path:apiPath(settings.videoDownloadPath || '/api/v1/video/jobs/{job_id}/download',job.job_id)
        });
      }
      await persistJobs();
    } catch(error) { job.poll_error = error.message; }
  }
  async function refreshJobs() {
    const active=(project.videoJobs||[]).filter(j=>['queued','running'].includes(j.status)); if(!active.length)return;
    for(const job of active)await pollJob(job);
    const list=$('#videoJobList'); if(list){list.innerHTML=(project.videoJobs||[]).slice().reverse().map(jobCard).join('');bindJobButtons();}
  }
  async function preview(jobId) {
    const target=$('#video-preview-'+CSS.escape(jobId)); if(!target)return; target.textContent='正在加载视频…';
    try { const response=await request(apiPath(settings.videoDownloadPath || '/api/v1/video/jobs/{job_id}/download',jobId)); const url=URL.createObjectURL(await response.blob()); target.innerHTML='<video controls playsinline preload="metadata" src="'+url+'"></video>'; }
    catch(error){target.textContent=error.message;}
  }
  async function download(jobId) {
    const job=(project.videoJobs||[]).find(j=>j.job_id===jobId); if(!job)return;
    try { const response=await request(apiPath(settings.videoDownloadPath || '/api/v1/video/jobs/{job_id}/download',jobId)); const url=URL.createObjectURL(await response.blob()); const a=document.createElement('a');a.href=url;a.download=(job.title||'aniforge-video')+'-'+jobId.slice(0,8)+'.'+((job.video?.filename||'mp4').split('.').pop()||'mp4');a.click();setTimeout(()=>URL.revokeObjectURL(url),30000); }
    catch(error){helpers.toast(error.message);}
  }
  function bindJobButtons() {
    document.querySelectorAll('[data-cancel-job]').forEach(button=>button.onclick=async()=>{
      const id=button.dataset.cancelJob;
      try { await request(apiPath(settings.videoCancelPath || '/api/v1/video/jobs/{job_id}/cancel',id),{method:'POST'});const job=project.videoJobs.find(j=>j.job_id===id);if(job)job.status='cancelled';await persistJobs();await refreshJobs(); }
      catch(error){helpers.toast(error.message);}
    });
    document.querySelectorAll('[data-preview-video]').forEach(button=>button.onclick=()=>preview(button.dataset.previewVideo));
    document.querySelectorAll('[data-download-video]').forEach(button=>button.onclick=()=>download(button.dataset.downloadVideo));
  }
  bindJobButtons();
  $('#submitVideoJob').addEventListener('click',async()=>{
    const rawPrompt=$('#videoPrompt').value.trim(); if(rawPrompt.length<3)return helpers.toast('请先填写具体的视频提示词');
    if(!settings.videoGatewayUrl||!settings.videoApiToken)return helpers.toast('请先在设置页配置视频网关 URL 和 Token');
    const workflow=mode.value,board=getBoard(),button=$('#submitVideoJob'),status=$('#videoStudioStatus');
    let prompt=rawPrompt, negative=$('#videoNegative').value.trim(), promptInfo=lastPromptInfo||{};
    button.disabled=true;button.textContent='正在提交…';status.textContent='正在准备视频任务…';
    try {
      if(!$('#videoFinalPrompt').value.trim()) {
        status.textContent='步骤 1/3：正在锁定角色外观、动作节拍、运镜与音频方向…';
        promptInfo=await enhanceVideoPrompt(rawPrompt,negative,board,Number($('#videoDuration').value),$('#videoRatio').value);
        $('#videoFinalPrompt').value=promptInfo.prompt;$('#videoFinalNegative').value=promptInfo.negative_prompt||negative;
      }
      prompt=$('#videoFinalPrompt').value.trim();
      negative=$('#videoFinalNegative').value.trim()||negative;
      const requestData={workflow,prompt,negative_prompt:negative,duration_seconds:Number($('#videoDuration').value),aspect_ratio:$('#videoRatio').value,seed:Number($('#videoSeed').value),project_id:project.id,storyboard_id:board?.id|| (board?String((project.storyboard||[]).indexOf(board)+1):'')};
      const form=new FormData();form.append('request_json',JSON.stringify(requestData));
      const add=(field,file)=>{if(file)form.append(field,file);};
      if(workflow==='fl2va'){add('first_frame',$('#videoFirstFrame').files[0]);add('last_frame',$('#videoLastFrame').files[0]);}
      else {
        const appendMany=(field,files)=>Array.from(files||[]).forEach(file=>form.append(field,file));
        appendMany('reference_images',$('#videoRefImages').files);appendMany('reference_videos',$('#videoRefVideos').files);appendMany('reference_audios',$('#videoRefAudios').files);
      }
      const response=await request(settings.videoSubmitPath || '/api/v1/video/jobs',{method:'POST',body:form});const created=await response.json();
      const job={...created,title:board?'镜头 '+requestData.storyboard_id:'新视频任务',duration_seconds:requestData.duration_seconds,aspect_ratio:requestData.aspect_ratio,prompt,negative_prompt:negative,continuity_lock:promptInfo.continuity_lock||'',action_timeline:promptInfo.action_timeline||'',camera_plan:promptInfo.camera_plan||'',audio_direction:promptInfo.audio_direction||'',workflow,progress:0,stage:'queued'};
      project.videoJobs=project.videoJobs||[];project.videoJobs.push(job);await persistJobs();
      status.textContent='任务已提交：'+created.job_id+'。正在等待 AutoDL GPU。';
      const list=$('#videoJobList');if(list){list.innerHTML=project.videoJobs.slice().reverse().map(jobCard).join('');bindJobButtons();}
      await pollJob(job);const updated=$('#videoJobList');if(updated){updated.innerHTML=project.videoJobs.slice().reverse().map(jobCard).join('');bindJobButtons();}
      if(['queued','running'].includes(job.status))setTimeout(tick,interval);
    } catch(error){status.textContent='任务提交失败：'+error.message;}
    finally{button.disabled=false;button.textContent='✦ 提交 H3 生成任务';}
  });
  $('#batchStoryboardVideos').addEventListener('click',async()=>{
    const button=$('#batchStoryboardVideos'),status=$('#videoBatchStatus');
    const boards=project.storyboard||[];
    if(!boards.length)return helpers.toast('请先生成分镜');
    if(!settings.videoGatewayUrl||!settings.videoApiToken)return helpers.toast('请先在设置页配置视频网关 URL 和 Token');
    const pending=boards.map((board,index)=>({board,index})).filter(({board,index})=>{
      const key=String(board.id||index+1);
      return !(project.videoJobs||[]).some(job=>String(job.storyboard_id||job.storyboard_index||'')===key&&['queued','running','succeeded'].includes(job.status));
    });
    if(!pending.length)return helpers.toast('所有分镜都已有排队、生成中或成功的视频任务');
    button.disabled=true;let succeeded=0,failed=0;
    try{
      for(let i=0;i<pending.length;i++){
        const {board,index}=pending[i];
        status.textContent='正在提交分镜 '+(index+1)+'（'+(i+1)+'/'+pending.length+'）…';
        try{
          const raw=String(board.video_prompt||[board.visual,board.action,board.expression,board.camera,board.composition,board.lighting,board.continuity].filter(Boolean).join('；')).trim();
          if(raw.length<3)throw new Error('分镜缺少可用的视频提示词');
          const durationMatch=String(board.duration||'5').match(/[0-9]+(?:\.[0-9]+)?/);
          const duration=Math.max(4,Math.min(15,Math.round(Number(durationMatch?.[0]||5))));
          const allowedRatios=['16:9','9:16','1:1','4:3','3:4'];
          const ratio=allowedRatios.includes(board.aspect_ratio)?board.aspect_ratio:'16:9';
          const negative=board.video_negative_prompt||board.negative_prompt||'flicker, jitter, identity drift, deformed anatomy, extra limbs, text, watermark';
          const info=await enhanceVideoPrompt(raw,negative,board,duration,ratio);
          const linkedAssets=assetsForBoard(board),referenceImages=[];
          for(const asset of linkedAssets){
            if(referenceImages.length>=9)break;
            if(!asset.reference_image_id)continue;
            const image=(project.generatedImages||[]).find(item=>item.id===asset.reference_image_id);
            if(!image?.src)continue;
            const imageResponse=await fetch(image.src);
            if(!imageResponse.ok)throw new Error('无法读取资产「'+asset.name+'」的参考图');
            const blob=await imageResponse.blob();
            referenceImages.push({file:new File([blob],(asset.name||'asset').replace(/[^a-z0-9_-]/gi,'_')+'.'+((blob.type.split('/')[1]||'png').replace('jpeg','jpg')),{type:blob.type||'image/png'}),asset});
          }
          const workflow=referenceImages.length?'ref2va':'fl2va';
          const requestData={workflow,prompt:info.prompt,negative_prompt:info.negative_prompt||negative,duration_seconds:duration,aspect_ratio:ratio,seed:-1,project_id:project.id,storyboard_id:String(board.id||index+1)};
          const form=new FormData();form.append('request_json',JSON.stringify(requestData));
          referenceImages.forEach(item=>form.append('reference_images',item.file));
          const response=await request(settings.videoSubmitPath||'/api/v1/video/jobs',{method:'POST',body:form});
          const created=await response.json();
          const job={...created,title:'镜头 '+String(index+1).padStart(2,'0')+' · '+(board.title||board.scene||''),storyboard_id:String(board.id||index+1),storyboard_index:index,duration_seconds:duration,aspect_ratio:ratio,prompt:info.prompt,negative_prompt:info.negative_prompt||negative,continuity_lock:info.continuity_lock||'',action_timeline:info.action_timeline||'',camera_plan:info.camera_plan||'',audio_direction:info.audio_direction||'',workflow,reference_asset_ids:referenceImages.map(item=>item.asset.id),progress:0,stage:'queued'};
          project.videoJobs=project.videoJobs||[];project.videoJobs.push(job);await persistJobs();succeeded++;
          status.textContent='已提交 '+succeeded+'/'+pending.length+'，失败 '+failed+'；当前镜头 '+(index+1)+' 已进入队列。';
        }catch(error){failed++;status.textContent='镜头 '+(index+1)+' 提交失败：'+error.message+'。继续处理后续分镜…';}
      }
      status.textContent='批量提交结束：成功 '+succeeded+' 个，失败 '+failed+' 个。视频任务将在 AutoDL 队列中执行。';
      const list=$('#videoJobList');if(list){list.innerHTML=(project.videoJobs||[]).slice().reverse().map(jobCard).join('');bindJobButtons();}
      if((project.videoJobs||[]).some(j=>['queued','running'].includes(j.status)))setTimeout(tick,interval);
    }finally{button.disabled=false;}
  });
  const interval=Math.max(2000,Number(settings.videoPollInterval||5000));
  const tick=async()=>{await refreshJobs();if((project.videoJobs||[]).some(j=>['queued','running'].includes(j.status)))setTimeout(tick,interval);};
  if((project.videoJobs||[]).some(j=>['queued','running'].includes(j.status)))setTimeout(tick,interval);
}

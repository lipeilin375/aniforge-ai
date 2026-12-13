const $ = (s) => document.querySelector(s);
const esc = (v='') => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => Math.max(0, Number(v) || 0);
const ensure = p => { p.timeline=p.timeline||{clips:[],subtitles:[],audio_tracks:[]};p.timeline.clips=p.timeline.clips||[];p.timeline.subtitles=p.timeline.subtitles||[];p.timeline.audio_tracks=p.timeline.audio_tracks||[];return p.timeline; };
const total = clips => clips.reduce((s,c)=>s+num(c.duration),0);
const time = v => {const n=Math.round(num(v)*1000),h=Math.floor(n/3600000),m=Math.floor(n%3600000/60000),s=Math.floor(n%60000/1000),ms=n%1000;return [h,m,s].map(x=>String(x).padStart(2,'0')).join(':')+','+String(ms).padStart(3,'0');};
const saveFile = (name,text,type='application/json') => {const u=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
const clipMarkup = (c,i,count) => '<article class="timeline-clip"><div class="timeline-index">'+String(i+1).padStart(2,'0')+'</div><div class="timeline-clip-main"><div class="timeline-clip-title"><b>'+esc(c.title||'镜头 '+(i+1))+'</b><span>'+esc(c.job_id)+'</span></div><div class="timeline-clip-fields"><label>片段名称<input data-clip-title="'+i+'" value="'+esc(c.title||'')+'"></label><label>源视频入点（秒）<input type="number" min="0" step="0.1" data-clip-in="'+i+'" value="'+esc(c.in_point||0)+'"></label><label>剪辑时长（秒）<input type="number" min="0.1" max="300" step="0.1" data-clip-duration="'+i+'" value="'+esc(c.duration||5)+'"></label></div><div class="timeline-clip-actions"><button class="secondary" data-clip-preview="'+i+'">预览</button><button class="secondary" data-clip-up="'+i+'" '+(i===0?'disabled':'')+'>上移</button><button class="secondary" data-clip-down="'+i+'" '+(i===count-1?'disabled':'')+'>下移</button><button class="text-button" data-clip-remove="'+i+'">移除</button></div></div></article>';
const audioMarkup = (a,i) => '<div class="subtitle-row audio-track-row"><label>音频素材<input value="'+esc(a.filename||'音频 '+(i+1))+'" disabled></label><label>时间线起点（秒）<input type="number" min="0" step="0.1" data-audio-start="'+i+'" value="'+esc(a.start||0)+'"></label><label>源音频入点（秒）<input type="number" min="0" step="0.1" data-audio-in="'+i+'" value="'+esc(a.source_in||0)+'"></label><label>使用时长（秒）<input type="number" min="0.1" step="0.1" data-audio-duration="'+i+'" value="'+esc(a.duration||10)+'"></label><label>音量（0-2）<input type="number" min="0" max="2" step="0.05" data-audio-volume="'+i+'" value="'+esc(a.volume??1)+'"></label><button class="text-button" data-audio-remove="'+i+'">删除</button></div>';
const subMarkup = (s,i) => '<div class="subtitle-row"><label>开始秒数<input type="number" min="0" step="0.1" data-sub-start="'+i+'" value="'+esc(s.start||0)+'"></label><label>结束秒数<input type="number" min="0" step="0.1" data-sub-end="'+i+'" value="'+esc(s.end||0)+'"></label><label class="subtitle-copy">字幕内容<input data-sub-text="'+i+'" value="'+esc(s.text||'')+'" placeholder="输入对白或旁白"></label><button class="text-button" data-sub-remove="'+i+'">删除</button></div>';
export function renderTimelineStudio(project){
 if(!project)return '<div class="empty-state"><h1>剪辑时间线</h1><p>先创建项目，再编排视频镜头。</p></div>';
 const t=ensure(project),jobs=project.videoJobs||[],videos=(project.generatedVideos||[]).filter(v=>v.job_id&&jobs.some(j=>j.job_id===v.job_id));
 const opts=videos.map(v=>'<option value="'+esc(v.job_id)+'">'+esc(v.title||v.job_id)+'</option>').join('');
 return '<div class="page-heading"><div><div class="eyebrow">POST PRODUCTION / 07</div><h1>剪辑时间线</h1><p>编排 H3 镜头、管理对白字幕，并导出剪辑清单。</p></div><span class="tag">'+t.clips.length+' 个片段</span></div>'+
 '<div class="timeline-summary"><div><small>时间线总时长</small><b>'+total(t.clips).toFixed(1)+' 秒</b></div><div><small>字幕条目</small><b>'+t.subtitles.length+'</b></div><div><small>可用视频素材</small><b>'+videos.length+'</b></div></div>'+
 '<div class="timeline-layout"><section class="editor-card"><div class="video-section-title"><b>镜头轨道</b><small>从视频工坊已完成的任务中添加素材，可调整顺序与片段时长。</small></div><div class="timeline-add"><select id="timelineVideoSelect"><option value="">选择已完成的视频素材</option>'+opts+'</select><button class="primary" id="timelineAddClip" '+(videos.length?'':'disabled')+'>＋ 添加片段</button></div><div class="timeline-ruler"><span>00:00</span><span>播放顺序 / 片段时长</span><span>'+time(total(t.clips)).slice(0,8)+'</span></div><div id="timelineClipList" class="timeline-clip-list">'+(t.clips.length?t.clips.map((c,i)=>clipMarkup(c,i,t.clips.length)).join(''):'<div class="hint-card">还没有片段。先在视频工坊生成视频，再添加到时间线。</div>')+'</div><div class="divider-line"></div><div class="video-section-title"><b>字幕轨道</b><small>时间以整条成片的秒数为准，可导出标准 SRT 字幕。</small></div><div id="subtitleList" class="subtitle-list">'+(t.subtitles.length?t.subtitles.map(subMarkup).join(''):'<div class="hint-card">暂无字幕。</div>')+'</div><button class="secondary" id="addSubtitle">＋ 添加字幕条目</button></section>'+
 '<section class="editor-card timeline-preview-panel"><div class="video-section-title"><b>镜头预览</b><small>按时间线顺序逐段预览，字幕按全片时间轴叠加。</small></div><div id="timelinePlayer" class="timeline-player"><div class="timeline-player-empty">选择一个片段开始预览。</div></div><div id="timelineSubtitleOverlay" class="timeline-subtitle-overlay"></div><div id="timelinePreviewStatus" class="status-message"></div><div class="divider-line"></div><div class="video-section-title"><b>导出</b><small>通过 AutoDL 网关的 FFmpeg 引擎拼接 MP4，字幕可封装为可开关字幕轨道。</small></div><label>成片画幅</label><select id="renderAspectRatio"><option value="9:16">竖屏 9:16</option><option value="16:9">横屏 16:9</option><option value="1:1">正方形 1:1</option><option value="4:3">横屏 4:3</option><option value="3:4">竖屏 3:4</option></select><div class="video-actions"><button class="primary" id="renderTimeline">✦ 渲染最终 MP4</button><button class="secondary" id="exportEditList">导出剪辑清单 JSON</button><button class="secondary" id="exportSrt">导出字幕 SRT</button></div><div id="renderStatus" class="status-message"></div><div id="renderOutput"></div></section></div>';
}
export function bindTimelineStudio(project,state,helpers){
 if(!project)return;const t=ensure(project),jobs=project.videoJobs||[],videos=project.generatedVideos||[];let objectUrl=null;
 const save=async()=>{project.updated_at=new Date().toLocaleString();await helpers.persist(project);};
 const summary=()=>{const el=document.querySelector('.timeline-summary');if(el)el.innerHTML='<div><small>时间线总时长</small><b>'+total(t.clips).toFixed(1)+' 秒</b></div><div><small>字幕条目</small><b>'+t.subtitles.length+'</b></div><div><small>可用视频素材</small><b>'+videos.filter(v=>jobs.some(j=>j.job_id===v.job_id)).length+'</b></div>';};
 const draw=()=>{const c=$('#timelineClipList'),s=$('#subtitleList'),a=$('#audioTrackList');if(a)a.innerHTML=t.audio_tracks.length?t.audio_tracks.map(audioMarkup).join(''):'<div class="hint-card">暂无音频。</div>';if(c)c.innerHTML=t.clips.length?t.clips.map((v,i)=>clipMarkup(v,i,t.clips.length)).join(''):'<div class="hint-card">还没有片段。</div>';if(s)s.innerHTML=t.subtitles.length?t.subtitles.map(subMarkup).join(''):'<div class="hint-card">暂无字幕。</div>';summary();bindRows();};
 async function preview(i){
  const clip=t.clips[i],job=jobs.find(j=>j.job_id===clip?.job_id);if(!job)return helpers.toast('找不到对应的视频任务');
  const status=$('#timelinePreviewStatus'),player=$('#timelinePlayer');status.textContent='正在加载视频…';
  try{const base=(state.settings.videoGatewayUrl||'').replace(/\/$/,'');const path=(state.settings.videoDownloadPath||'/api/v1/video/jobs/{job_id}/download').replaceAll('{job_id}',encodeURIComponent(job.job_id));const res=await fetch(base+'/'+path.replace(/^\//,''),{headers:{Authorization:'Bearer '+(state.settings.videoApiToken||'')}});if(!res.ok)throw new Error('HTTP '+res.status+' '+(await res.text()).slice(0,200));if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(await res.blob());player.innerHTML='<video id="timelineVideoElement" controls playsinline preload="metadata" src="'+objectUrl+'"></video><div class="timeline-player-controls"><button class="secondary" id="timelinePlayNext">播放下一镜</button><span>镜头 '+(i+1)+' / '+t.clips.length+'</span></div>';
  const video=$('#timelineVideoElement'),overlay=$('#timelineSubtitleOverlay'),offset=t.clips.slice(0,i).reduce((sum,c)=>sum+num(c.duration),0),inPoint=num(clip.in_point),outPoint=inPoint+num(clip.duration);const update=()=>{const now=offset+Math.max(0,video.currentTime-inPoint),sub=t.subtitles.find(x=>now>=num(x.start)&&now<num(x.end));overlay.textContent=sub?.text||'';if(outPoint>inPoint&&video.currentTime>=outPoint){video.pause();if(i+1<t.clips.length)preview(i+1);}};video.addEventListener('loadedmetadata',()=>{video.currentTime=inPoint;update();});video.addEventListener('timeupdate',update);video.addEventListener('ended',()=>{if(i+1<t.clips.length)preview(i+1);});update();$('#timelinePlayNext').onclick=()=>{if(i+1<t.clips.length)preview(i+1);};status.textContent='已加载 '+(clip.title||'镜头 '+(i+1))+'，字幕时间轴起点 '+offset.toFixed(1)+' 秒。';
  }catch(e){status.textContent='预览加载失败：'+e.message;}
 }
 function bindRows(){
  document.querySelectorAll('[data-clip-preview]').forEach(b=>b.onclick=()=>preview(Number(b.dataset.clipPreview)));
  document.querySelectorAll('[data-clip-up]').forEach(b=>b.onclick=async()=>{const i=Number(b.dataset.clipUp);if(i>0){[t.clips[i-1],t.clips[i]]=[t.clips[i],t.clips[i-1]];await save();draw();}});
  document.querySelectorAll('[data-clip-down]').forEach(b=>b.onclick=async()=>{const i=Number(b.dataset.clipDown);if(i<t.clips.length-1){[t.clips[i+1],t.clips[i]]=[t.clips[i],t.clips[i+1]];await save();draw();}});
  document.querySelectorAll('[data-clip-remove]').forEach(b=>b.onclick=async()=>{t.clips.splice(Number(b.dataset.clipRemove),1);await save();draw();});
  document.querySelectorAll('[data-clip-in]').forEach(e=>e.onchange=async()=>{const c=t.clips[Number(e.dataset.clipIn)],n=Number(e.value);if(!Number.isFinite(n)||n<0)return helpers.toast('入点不能小于 0');c.in_point=n;await save();});
  document.querySelectorAll('[data-clip-title]').forEach(e=>e.onchange=async()=>{t.clips[Number(e.dataset.clipTitle)].title=e.value.trim();await save();});
  document.querySelectorAll('[data-clip-duration]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<=0)return helpers.toast('时长必须大于 0');t.clips[Number(e.dataset.clipDuration)].duration=Math.min(300,n);await save();summary();});
  document.querySelectorAll('[data-audio-start]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<0)return helpers.toast('音频起点不能小于 0');t.audio_tracks[Number(e.dataset.audioStart)].start=n;await save();});
  document.querySelectorAll('[data-audio-in]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<0)return helpers.toast('源音频入点不能小于 0');t.audio_tracks[Number(e.dataset.audioIn)].source_in=n;await save();});
  document.querySelectorAll('[data-audio-duration]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<=0)return helpers.toast('音频时长必须大于 0');t.audio_tracks[Number(e.dataset.audioDuration)].duration=n;await save();});
  document.querySelectorAll('[data-audio-volume]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<0||n>2)return helpers.toast('音量范围为 0 到 2');t.audio_tracks[Number(e.dataset.audioVolume)].volume=n;await save();});
  document.querySelectorAll('[data-audio-remove]').forEach(b=>b.onclick=async()=>{t.audio_tracks.splice(Number(b.dataset.audioRemove),1);await save();draw();});
  document.querySelectorAll('[data-sub-start]').forEach(e=>e.onchange=async()=>{t.subtitles[Number(e.dataset.subStart)].start=num(e.value);await save();});
  document.querySelectorAll('[data-sub-end]').forEach(e=>e.onchange=async()=>{t.subtitles[Number(e.dataset.subEnd)].end=num(e.value);await save();});
  document.querySelectorAll('[data-sub-text]').forEach(e=>e.onchange=async()=>{t.subtitles[Number(e.dataset.subText)].text=e.value;await save();});
  document.querySelectorAll('[data-sub-remove]').forEach(e=>e.onclick=async()=>{t.subtitles.splice(Number(e.dataset.subRemove),1);await save();draw();});
 }
 $('#timelineAddClip').onclick=async()=>{const id=$('#timelineVideoSelect').value;if(!id)return helpers.toast('请选择视频素材');const v=videos.find(x=>x.job_id===id),j=jobs.find(x=>x.job_id===id);if(!v||!j)return helpers.toast('素材记录不完整');if(t.clips.some(x=>x.job_id===id))return helpers.toast('该视频已在时间线上');t.clips.push({id:crypto.randomUUID(),job_id:id,title:v.title||j.title||'新镜头',in_point:0,duration:Number(j.duration_seconds||j.duration||5),source:v.download_path||''});await save();draw();helpers.toast('已添加到时间线');};
 $('#timelineUploadAudio').onclick=async()=>{
  const file=$('#timelineAudioFile').files?.[0];if(!file)return helpers.toast('请先选择音频文件');
  if(!state.settings.videoGatewayUrl||!state.settings.videoApiToken)return helpers.toast('请先在设置页配置视频网关 URL 和 Token');
  const button=$('#timelineUploadAudio');button.disabled=true;
  try{const form=new FormData();form.append('file',file);const base=state.settings.videoGatewayUrl.replace(/\/$/,'');const response=await fetch(base+'/api/v1/audio/assets',{method:'POST',headers:{Authorization:'Bearer '+state.settings.videoApiToken},body:form});if(!response.ok)throw new Error('HTTP '+response.status+' '+(await response.text()).slice(0,300));const asset=await response.json();t.audio_tracks.push({id:crypto.randomUUID(),asset_id:asset.asset_id,filename:asset.filename,start:0,source_in:0,duration:Math.max(0.1,total(t.clips)||10),volume:1});await save();draw();$('#timelineAudioFile').value='';helpers.toast('音频已上传并添加到时间线');}
  catch(error){helpers.toast('音频上传失败：'+error.message);}
  finally{button.disabled=false;}
 };
 $('#addSubtitle').onclick=async()=>{t.subtitles.push({id:crypto.randomUUID(),start:0,end:3,text:''});await save();draw();};

 const renderButton=$('#renderTimeline');
 renderButton.onclick=async()=>{
  if(!t.clips.length)return helpers.toast('请先添加至少一个视频片段');
  if(!state.settings.videoGatewayUrl||!state.settings.videoApiToken)return helpers.toast('请先在设置页配置视频网关 URL 和 Token');
  renderButton.disabled=true;const status=$('#renderStatus'),output=$('#renderOutput');status.textContent='正在提交 FFmpeg 渲染任务…';output.innerHTML='';
  const base=state.settings.videoGatewayUrl.replace(/\/$/,'');
  const request=async(path,options={})=>{const response=await fetch(base+'/'+path.replace(/^\//,''),{...options,headers:{Authorization:'Bearer '+state.settings.videoApiToken,...(options.headers||{})}});if(!response.ok)throw new Error('HTTP '+response.status+' '+(await response.text()).slice(0,500));return response;};
  try{
   const payload={clips:t.clips.map(c=>({job_id:c.job_id,in_point:num(c.in_point),out_point:num(c.in_point)+num(c.duration)})),subtitles:t.subtitles.filter(x=>String(x.text||'').trim()&&num(x.end)>num(x.start)),aspect_ratio:$('#renderAspectRatio').value,fps:24,audio_tracks:t.audio_tracks.map(a=>({asset_id:a.asset_id,start:num(a.start),source_in:num(a.source_in),duration:num(a.duration),volume:Math.max(0,Math.min(2,Number(a.volume??1)))}))};
   const created=await (await request('/api/v1/render/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})).json();
   status.textContent='渲染任务已创建：'+created.render_id+'。正在处理视频片段…';
   let result;
   for(let i=0;i<1800;i++){await new Promise(resolve=>setTimeout(resolve,4000));result=await (await request('/api/v1/render/jobs/'+encodeURIComponent(created.render_id))).json();status.textContent='FFmpeg：'+result.stage+' · '+result.progress+'%';if(result.status==='succeeded'||result.status==='failed')break;}
   if(!result||result.status!=='succeeded')throw new Error(result?.error||'渲染等待超时，请稍后检查网关任务日志');
   const video=await request('/api/v1/render/jobs/'+encodeURIComponent(created.render_id)+'/download');
   const url=URL.createObjectURL(await video.blob());const a=document.createElement('a');a.href=url;a.download=(project.title||'aniforge')+'-final.mp4';a.click();
   output.innerHTML='<video controls playsinline preload="metadata" src="'+url+'" style="width:100%;margin-top:12px;border-radius:8px"></video>';
   status.textContent='成片渲染完成，已开始下载。任务 ID：'+created.render_id;
   t.render={render_id:created.render_id,status:'succeeded',created_at:new Date().toISOString(),aspect_ratio:payload.aspect_ratio};await save();
  }catch(error){status.textContent='成片渲染失败：'+error.message;}
  finally{renderButton.disabled=false;}
 };
 $('#exportEditList').onclick=()=>{const payload={format:'aniforge-edit-list',version:1,project:{id:project.id,title:project.title},duration_seconds:total(t.clips),clips:t.clips.map((c,i)=>({...c,order:i,start_seconds:t.clips.slice(0,i).reduce((s,x)=>s+num(x.duration),0)})),subtitles:t.subtitles};saveFile((project.title||'aniforge')+'-edit-list.json',JSON.stringify(payload,null,2));};
 $('#exportSrt').onclick=()=>{const srt=t.subtitles.slice().sort((a,b)=>num(a.start)-num(b.start)).map((s,i)=>(i+1)+'\n'+time(s.start)+' --> '+time(s.end)+'\n'+(s.text||'')+'\n').join('\n');saveFile((project.title||'aniforge')+'.srt',srt,'text/plain;charset=utf-8');};
 draw();
}

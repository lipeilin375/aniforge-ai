const $ = (s) => document.querySelector(s);
const esc = (v='') => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => Math.max(0, Number(v) || 0);
const ensure = p => { p.timeline=p.timeline||{clips:[],subtitles:[],audio_tracks:[],dialogues:[]};p.timeline.clips=p.timeline.clips||[];p.timeline.subtitles=p.timeline.subtitles||[];p.timeline.audio_tracks=p.timeline.audio_tracks||[];p.timeline.dialogues=p.timeline.dialogues||[];p.voiceProfiles=p.voiceProfiles||{};return p.timeline; };
const total = clips => clips.reduce((s,c)=>s+num(c.duration),0);
const time = v => {const n=Math.round(num(v)*1000),h=Math.floor(n/3600000),m=Math.floor(n%3600000/60000),s=Math.floor(n%60000/1000),ms=n%1000;return [h,m,s].map(x=>String(x).padStart(2,'0')).join(':')+','+String(ms).padStart(3,'0');};
const saveFile = (name,text,type='application/json') => {const u=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
const clipMarkup = (c,i,count) => '<article class="timeline-clip"><div class="timeline-index">'+String(i+1).padStart(2,'0')+'</div><div class="timeline-clip-main"><div class="timeline-clip-title"><b>'+esc(c.title||'镜头 '+(i+1))+'</b><span>'+esc(c.job_id)+'</span></div><div class="timeline-clip-fields"><label>片段名称<input data-clip-title="'+i+'" value="'+esc(c.title||'')+'"></label><label>源视频入点（秒）<input type="number" min="0" step="0.1" data-clip-in="'+i+'" value="'+esc(c.in_point||0)+'"></label><label>剪辑时长（秒）<input type="number" min="0.1" max="300" step="0.1" data-clip-duration="'+i+'" value="'+esc(c.duration||5)+'"></label></div><div class="timeline-clip-actions"><button class="secondary" data-clip-preview="'+i+'">预览</button><button class="secondary" data-clip-up="'+i+'" '+(i===0?'disabled':'')+'>上移</button><button class="secondary" data-clip-down="'+i+'" '+(i===count-1?'disabled':'')+'>下移</button><button class="text-button" data-clip-remove="'+i+'">移除</button></div></div></article>';
const voices=['alloy','ash','coral','echo','fable','onyx','nova','sage','shimmer','verse','marin','cedar'];
const dialogueMarkup = (d,i) => '<div class="dialogue-row"><label>角色<input data-dialogue-speaker="'+i+'" value="'+esc(d.speaker||'')+'" placeholder="角色名称"></label><label>对白内容<textarea data-dialogue-text="'+i+'" rows="2" placeholder="输入该角色要说的话">'+esc(d.text||'')+'</textarea></label><div class="dialogue-fields"><label>音色<select data-dialogue-voice="'+i+'">'+voices.map(v=>'<option value="'+v+'" '+((d.voice||'alloy')===v?'selected':'')+'>'+v+'</option>').join('')+'</select></label><label>语速<input type="number" min="0.25" max="4" step="0.05" data-dialogue-speed="'+i+'" value="'+esc(d.speed||1)+'"></label><label>时间线起点<input type="number" min="0" step="0.1" data-dialogue-start="'+i+'" value="'+esc(d.start||0)+'"></label><button class="secondary" data-dialogue-generate="'+i+'">生成配音</button><button class="text-button" data-dialogue-remove="'+i+'">删除</button></div><label>声音表达 / 语气指导<input data-dialogue-style="'+i+'" value="'+esc(d.instructions||'')+'" placeholder="例如：年轻男性，克制、低声，带一点疲惫感"></label><div class="dialogue-status" data-dialogue-status="'+i+'">'+esc(d.status||'尚未生成')+'</div></div>';
const audioMarkup = (a,i) => '<div class="subtitle-row audio-track-row"><label>音频素材<input value="'+esc(a.filename||'音频 '+(i+1))+'" disabled></label><label>时间线起点（秒）<input type="number" min="0" step="0.1" data-audio-start="'+i+'" value="'+esc(a.start||0)+'"></label><label>源音频入点（秒）<input type="number" min="0" step="0.1" data-audio-in="'+i+'" value="'+esc(a.source_in||0)+'"></label><label>使用时长（秒）<input type="number" min="0.1" step="0.1" data-audio-duration="'+i+'" value="'+esc(a.duration||10)+'"></label><label>音量（0-2）<input type="number" min="0" max="2" step="0.05" data-audio-volume="'+i+'" value="'+esc(a.volume??1)+'"></label><label>淡入（秒）<input type="number" min="0" max="30" step="0.1" data-audio-fade-in="'+i+'" value="'+esc(a.fade_in||0)+'"></label><label>淡出（秒）<input type="number" min="0" max="30" step="0.1" data-audio-fade-out="'+i+'" value="'+esc(a.fade_out||0)+'"></label><label class="audio-duck-label"><input type="checkbox" data-audio-duck="'+i+'" '+(a.duck_under_voice?'checked':'')+'> 背景音乐（对白时自动压低）</label><button class="text-button" data-audio-remove="'+i+'">删除</button></div>';
const subMarkup = (s,i) => '<div class="subtitle-row"><label>开始秒数<input type="number" min="0" step="0.1" data-sub-start="'+i+'" value="'+esc(s.start||0)+'"></label><label>结束秒数<input type="number" min="0" step="0.1" data-sub-end="'+i+'" value="'+esc(s.end||0)+'"></label><label class="subtitle-copy">字幕内容<input data-sub-text="'+i+'" value="'+esc(s.text||'')+'" placeholder="输入对白或旁白"></label><button class="text-button" data-sub-remove="'+i+'">删除</button></div>';
export function renderTimelineStudio(project){
 if(!project)return '<div class="empty-state"><h1>剪辑时间线</h1><p>先创建项目，再编排视频镜头。</p></div>';
 const t=ensure(project),jobs=project.videoJobs||[],videos=(project.generatedVideos||[]).filter(v=>v.job_id&&jobs.some(j=>j.job_id===v.job_id));
 const opts=videos.map(v=>'<option value="'+esc(v.job_id)+'">'+esc(v.title||v.job_id)+'</option>').join('');
 return '<div class="page-heading"><div><div class="eyebrow">POST PRODUCTION / 07</div><h1>剪辑时间线</h1><p>编排 H3 镜头、管理对白字幕，并导出剪辑清单。</p></div><span class="tag">'+t.clips.length+' 个片段</span></div>'+
 '<div class="timeline-summary"><div><small>时间线总时长</small><b>'+total(t.clips).toFixed(1)+' 秒</b></div><div><small>字幕条目</small><b>'+t.subtitles.length+'</b></div><div><small>可用视频素材</small><b>'+videos.length+'</b></div></div>'+
 '<div class="timeline-layout"><section class="editor-card"><div class="video-section-title"><b>镜头轨道</b><small>从视频工坊已完成的任务中添加素材，可调整顺序与片段时长。</small></div><div class="timeline-add"><select id="timelineVideoSelect"><option value="">选择已完成的视频素材</option>'+opts+'</select><button class="primary" id="timelineAddClip" '+(videos.length?'':'disabled')+'>＋ 添加片段</button><button class="secondary" id="timelineAddAllClips" '+(videos.length?'':'disabled')+'>按分镜顺序导入全部成片</button></div><div class="timeline-ruler"><span>00:00</span><span>播放顺序 / 片段时长</span><span>'+time(total(t.clips)).slice(0,8)+'</span></div><div id="timelineClipList" class="timeline-clip-list">'+(t.clips.length?t.clips.map((c,i)=>clipMarkup(c,i,t.clips.length)).join(''):'<div class="hint-card">还没有片段。先在视频工坊生成视频，再添加到时间线。</div>')+'</div><div class="divider-line"></div><div class="video-section-title"><b>角色对白与 AI 配音</b><small>为每句对白指定角色音色、语速、语气与时间线位置；生成后自动上传并加入下方音频轨道。</small></div><div id="dialogueList" class="dialogue-list">'+(t.dialogues.length?t.dialogues.map(dialogueMarkup).join(''):'<div class="hint-card">暂无对白。添加对白后可逐句生成角色配音。</div>')+'</div><div class="timeline-add"><button class="secondary" id="importScriptDialogues">从剧本提取对白</button><button class="secondary" id="addDialogue">＋ 添加角色对白</button><button class="secondary" id="generateAllDialogues">批量生成未完成配音</button><button class="secondary" id="syncDialogueSubtitles">将对白同步为字幕</button></div><div class="divider-line"></div><div class="video-section-title"><b>音频轨道</b><small>上传对白、旁白或背景音乐，设置时间线位置、源入点、时长与音量；最终渲染时混入 MP4。</small></div><div class="timeline-add"><input id="timelineAudioFile" type="file" accept="audio/wav,audio/mpeg,audio/mp4,audio/aac,audio/flac,audio/ogg,.wav,.mp3,.m4a,.aac,.flac,.ogg"><button class="secondary" id="timelineUploadAudio">上传音频素材</button></div><div id="audioTrackList" class="subtitle-list">'+(t.audio_tracks.length?t.audio_tracks.map(audioMarkup).join(''):'<div class="hint-card">暂无音频。可上传对白、旁白或背景音乐。</div>')+'</div><div class="divider-line"></div><div class="video-section-title"><b>字幕轨道</b><small>时间以整条成片的秒数为准，可导出标准 SRT 字幕。</small></div><div id="subtitleList" class="subtitle-list">'+(t.subtitles.length?t.subtitles.map(subMarkup).join(''):'<div class="hint-card">暂无字幕。</div>')+'</div><button class="secondary" id="addSubtitle">＋ 添加字幕条目</button></section>'+
 '<section class="editor-card timeline-preview-panel"><div class="video-section-title"><b>镜头预览</b><small>按时间线顺序逐段预览，字幕按全片时间轴叠加。</small></div><div id="timelinePlayer" class="timeline-player"><div class="timeline-player-empty">选择一个片段开始预览。</div></div><div id="timelineSubtitleOverlay" class="timeline-subtitle-overlay"></div><div id="timelinePreviewStatus" class="status-message"></div><div class="divider-line"></div><div class="video-section-title"><b>导出</b><small>通过 AutoDL 网关的 FFmpeg 引擎拼接 MP4，字幕可封装为可开关字幕轨道。</small></div><label>成片画幅</label><select id="renderAspectRatio"><option value="9:16">竖屏 9:16</option><option value="16:9">横屏 16:9</option><option value="1:1">正方形 1:1</option><option value="4:3">横屏 4:3</option><option value="3:4">竖屏 3:4</option></select><div class="video-actions"><button class="primary" id="renderTimeline">✦ 渲染最终 MP4</button><button class="secondary" id="exportEditList">导出剪辑清单 JSON</button><button class="secondary" id="exportSrt">导出字幕 SRT</button></div><div id="renderStatus" class="status-message"></div><div id="renderOutput"></div></section></div>';
}
export function bindTimelineStudio(project,state,helpers){
 if(!project)return;const t=ensure(project),jobs=project.videoJobs||[],videos=project.generatedVideos||[];let objectUrl=null;
 const save=async()=>{project.updated_at=new Date().toLocaleString();await helpers.persist(project);};
 const summary=()=>{const el=document.querySelector('.timeline-summary');if(el)el.innerHTML='<div><small>时间线总时长</small><b>'+total(t.clips).toFixed(1)+' 秒</b></div><div><small>字幕条目</small><b>'+t.subtitles.length+'</b></div><div><small>可用视频素材</small><b>'+videos.filter(v=>jobs.some(j=>j.job_id===v.job_id)).length+'</b></div>';};
 const draw=()=>{const c=$('#timelineClipList'),s=$('#subtitleList'),a=$('#audioTrackList'),d=$('#dialogueList');if(d)d.innerHTML=t.dialogues.length?t.dialogues.map(dialogueMarkup).join(''):'<div class="hint-card">暂无对白。</div>';if(a)a.innerHTML=t.audio_tracks.length?t.audio_tracks.map(audioMarkup).join(''):'<div class="hint-card">暂无音频。</div>';if(c)c.innerHTML=t.clips.length?t.clips.map((v,i)=>clipMarkup(v,i,t.clips.length)).join(''):'<div class="hint-card">还没有片段。</div>';if(s)s.innerHTML=t.subtitles.length?t.subtitles.map(subMarkup).join(''):'<div class="hint-card">暂无字幕。</div>';summary();bindRows();};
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
  document.querySelectorAll('[data-dialogue-speaker]').forEach(e=>e.onchange=async()=>{const d=t.dialogues[Number(e.dataset.dialogueSpeaker)];d.speaker=e.value.trim();if(d.speaker&&project.voiceProfiles[d.speaker])d.voice=project.voiceProfiles[d.speaker];await save();});
  document.querySelectorAll('[data-dialogue-text]').forEach(e=>e.onchange=async()=>{t.dialogues[Number(e.dataset.dialogueText)].text=e.value;await save();});
  document.querySelectorAll('[data-dialogue-voice]').forEach(e=>e.onchange=async()=>{const d=t.dialogues[Number(e.dataset.dialogueVoice)];d.voice=e.value;if(d.speaker)project.voiceProfiles[d.speaker]=e.value;await save();});
  document.querySelectorAll('[data-dialogue-speed]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<0.25||n>4)return helpers.toast('语速范围为 0.25 到 4');t.dialogues[Number(e.dataset.dialogueSpeed)].speed=n;await save();});
  document.querySelectorAll('[data-dialogue-start]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<0)return helpers.toast('对白起点不能小于 0');t.dialogues[Number(e.dataset.dialogueStart)].start=n;await save();});
  document.querySelectorAll('[data-dialogue-style]').forEach(e=>e.onchange=async()=>{t.dialogues[Number(e.dataset.dialogueStyle)].instructions=e.value;await save();});
  document.querySelectorAll('[data-dialogue-remove]').forEach(e=>e.onclick=async()=>{t.dialogues.splice(Number(e.dataset.dialogueRemove),1);await save();draw();});
  document.querySelectorAll('[data-dialogue-generate]').forEach(b=>b.onclick=()=>generateDialogue(Number(b.dataset.dialogueGenerate),b));
  document.querySelectorAll('[data-audio-start]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<0)return helpers.toast('音频起点不能小于 0');t.audio_tracks[Number(e.dataset.audioStart)].start=n;await save();});
  document.querySelectorAll('[data-audio-in]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<0)return helpers.toast('源音频入点不能小于 0');t.audio_tracks[Number(e.dataset.audioIn)].source_in=n;await save();});
  document.querySelectorAll('[data-audio-duration]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<=0)return helpers.toast('音频时长必须大于 0');t.audio_tracks[Number(e.dataset.audioDuration)].duration=n;await save();});
  document.querySelectorAll('[data-audio-fade-in]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<0||n>30)return helpers.toast('淡入时长需在 0 到 30 秒之间');t.audio_tracks[Number(e.dataset.audioFadeIn)].fade_in=n;await save();});
  document.querySelectorAll('[data-audio-fade-out]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<0||n>30)return helpers.toast('淡出时长需在 0 到 30 秒之间');t.audio_tracks[Number(e.dataset.audioFadeOut)].fade_out=n;await save();});
  document.querySelectorAll('[data-audio-duck]').forEach(e=>e.onchange=async()=>{t.audio_tracks[Number(e.dataset.audioDuck)].duck_under_voice=e.checked;await save();});
  document.querySelectorAll('[data-audio-volume]').forEach(e=>e.onchange=async()=>{const n=Number(e.value);if(!Number.isFinite(n)||n<0||n>2)return helpers.toast('音量范围为 0 到 2');t.audio_tracks[Number(e.dataset.audioVolume)].volume=n;await save();});
  document.querySelectorAll('[data-audio-remove]').forEach(b=>b.onclick=async()=>{t.audio_tracks.splice(Number(b.dataset.audioRemove),1);await save();draw();});
  document.querySelectorAll('[data-sub-start]').forEach(e=>e.onchange=async()=>{t.subtitles[Number(e.dataset.subStart)].start=num(e.value);await save();});
  document.querySelectorAll('[data-sub-end]').forEach(e=>e.onchange=async()=>{t.subtitles[Number(e.dataset.subEnd)].end=num(e.value);await save();});
  document.querySelectorAll('[data-sub-text]').forEach(e=>e.onchange=async()=>{t.subtitles[Number(e.dataset.subText)].text=e.value;await save();});
  document.querySelectorAll('[data-sub-remove]').forEach(e=>e.onclick=async()=>{t.subtitles.splice(Number(e.dataset.subRemove),1);await save();draw();});
 }
 $('#timelineAddAllClips').onclick=async()=>{
  const available=videos.filter(v=>v.job_id&&jobs.some(j=>j.job_id===v.job_id));
  const boardIndex=job=>{
   if(Number.isInteger(job.storyboard_index))return job.storyboard_index;
   const id=String(job.storyboard_id||'');
   return (project.storyboard||[]).findIndex((b,i)=>String(b.id||i+1)===id);
  };
  const ordered=available.slice().sort((a,b)=>{
   const ja=jobs.find(j=>j.job_id===a.job_id),jb=jobs.find(j=>j.job_id===b.job_id);
   const ia=boardIndex(ja),ib=boardIndex(jb);
   return (ia<0?Number.MAX_SAFE_INTEGER:ia)-(ib<0?Number.MAX_SAFE_INTEGER:ib);
  });
  let added=0;
  for(const v of ordered){
   if(t.clips.some(c=>c.job_id===v.job_id))continue;
   const j=jobs.find(x=>x.job_id===v.job_id);
   t.clips.push({id:crypto.randomUUID(),job_id:v.job_id,title:v.title||j?.title||'新镜头',in_point:0,duration:Number(j?.duration_seconds||j?.duration||5),source:v.download_path||''});
   added++;
  }
  if(!added)return helpers.toast('没有新的已完成视频可导入');
  await save();draw();helpers.toast('已按分镜顺序导入 '+added+' 个视频片段');
 };
 $('#timelineAddClip').onclick=async()=>{const id=$('#timelineVideoSelect').value;if(!id)return helpers.toast('请选择视频素材');const v=videos.find(x=>x.job_id===id),j=jobs.find(x=>x.job_id===id);if(!v||!j)return helpers.toast('素材记录不完整');if(t.clips.some(x=>x.job_id===id))return helpers.toast('该视频已在时间线上');t.clips.push({id:crypto.randomUUID(),job_id:id,title:v.title||j.title||'新镜头',in_point:0,duration:Number(j.duration_seconds||j.duration||5),source:v.download_path||''});await save();draw();helpers.toast('已添加到时间线');};
 $('#importScriptDialogues').onclick=async()=>{
  const script=String(project.script||'');if(!script.trim())return helpers.toast('当前项目还没有剧本');
  const lines=script.split(/\r?\n/),found=[];
  for(const line of lines){const m=line.trim().match(/^([^：:]{1,18})[：:]\s*(.+)$/);if(!m)continue;const speaker=m[1].trim(),text=m[2].trim();if(!speaker||!text||/^(旁白说明|场景|时间|地点|人物|第.{1,8}[集章幕场])/.test(speaker))continue;found.push({speaker,text});}
  if(!found.length)return helpers.toast('没有识别到“角色名：对白”格式的台词');
  const existing=new Set(t.dialogues.map(d=>d.speaker+'|'+d.text));let start=t.dialogues.reduce((v,d)=>Math.max(v,num(d.start)+Math.max(0.5,d.text.length/4.2)),0),added=0;
  for(const item of found){const key=item.speaker+'|'+item.text;if(existing.has(key))continue;const duration=Math.max(0.8,item.text.length/4.2);t.dialogues.push({id:crypto.randomUUID(),speaker:item.speaker,text:item.text,voice:project.voiceProfiles[item.speaker]||state.settings.ttsDefaultVoice||'alloy',speed:1,start:Number(start.toFixed(2)),instructions:'',estimated_duration:duration,status:'待生成（时间为估算值，请按分镜调整）'});start+=duration+0.25;existing.add(key);added++;}
  await save();draw();helpers.toast('识别到 '+found.length+' 句对白，新增 '+added+' 句。请调整时间轴后生成配音。');
 };
 $('#syncDialogueSubtitles').onclick=async()=>{
  let count=0;
  for(const d of t.dialogues){
   if(!String(d.text||'').trim())continue;
   const audio=t.audio_tracks.find(a=>a.dialogue_id===d.id);
   const duration=Math.max(0.3,num(audio?.duration||d.actual_duration||d.estimated_duration||d.text.length/4.2));
   const start=num(d.start),existing=t.subtitles.find(x=>x.dialogue_id===d.id);
   if(existing){existing.start=start;existing.end=start+duration;existing.text=d.text.trim();}
   else t.subtitles.push({id:crypto.randomUUID(),dialogue_id:d.id,start,end:start+duration,text:d.text.trim()});
   count++;
  }
  await save();draw();helpers.toast('已同步 '+count+' 条对白字幕，可在字幕轨道继续微调');
 };
 $('#addDialogue').onclick=async()=>{t.dialogues.push({id:crypto.randomUUID(),speaker:'',text:'',voice:state.settings.ttsDefaultVoice||'alloy',speed:1,start:0,estimated_duration:1,instructions:'',status:'尚未生成'});await save();draw();};
 async function generateDialogue(index,button,silent=false){
  const d=t.dialogues[index],status=document.querySelector('[data-dialogue-status="'+index+'"]'),settings=state.settings;
  if(!d.speaker?.trim()){if(!silent)helpers.toast('请填写角色名称');return false;}
  if(!d.text?.trim()){if(!silent)helpers.toast('请填写对白内容');return false;}
  if(!settings.ttsBaseUrl||!settings.ttsModel){if(!silent)helpers.toast('请先在模型设置中配置 TTS 地址和模型');return false;}
  if(!settings.videoGatewayUrl||!settings.videoApiToken){if(!silent)helpers.toast('请先配置 AutoDL 视频网关，用于保存配音素材');return false;}
  button.disabled=true;if(status)status.textContent='正在请求语音模型…';
  try{
   let custom={};try{custom=JSON.parse(settings.ttsHeaders||'{}');}catch{throw new Error('TTS 自定义请求头不是有效 JSON');}
   if(!custom||Array.isArray(custom)||typeof custom!=='object')throw new Error('TTS 自定义请求头必须是 JSON 对象');
   const headers={'Content-Type':'application/json',...custom};if(settings.ttsApiKey)headers.Authorization='Bearer '+settings.ttsApiKey;
   const base=settings.ttsBaseUrl.replace(/\/$/,'');const path=(settings.ttsPath||'/audio/speech').replace(/^\//,'');
   const payload={model:settings.ttsModel,input:d.text.trim(),voice:d.voice||settings.ttsDefaultVoice||'alloy',response_format:settings.ttsFormat||'mp3',speed:Number(d.speed||1)};
   if(d.instructions?.trim())payload.instructions=d.instructions.trim();
   const response=await fetch(base+'/'+path,{method:'POST',headers,body:JSON.stringify(payload)});
   if(!response.ok)throw new Error('TTS HTTP '+response.status+' '+(await response.text()).slice(0,400));
   const blob=await response.blob();if(!blob.size)throw new Error('TTS 返回了空音频');
   const object=URL.createObjectURL(blob);let duration=Math.max(1,d.text.length/4);
   duration=await new Promise(resolve=>{const audio=new Audio();audio.preload='metadata';audio.onloadedmetadata=()=>{const n=audio.duration;URL.revokeObjectURL(object);resolve(Number.isFinite(n)&&n>0?n:Math.max(1,d.text.length/4));};audio.onerror=()=>{URL.revokeObjectURL(object);resolve(Math.max(1,d.text.length/4));};audio.src=object;});
   const ext=(settings.ttsFormat||'mp3').toLowerCase(),file=new File([blob],(d.speaker||'voice')+'-'+Date.now()+'.'+ext,{type:blob.type||'audio/mpeg'});
   const form=new FormData();form.append('file',file);
   const upload=await fetch(settings.videoGatewayUrl.replace(/\/$/,'')+'/api/v1/audio/assets',{method:'POST',headers:{Authorization:'Bearer '+settings.videoApiToken},body:form});
   if(!upload.ok)throw new Error('音频上传 HTTP '+upload.status+' '+(await upload.text()).slice(0,300));
   const asset=await upload.json();
   t.audio_tracks.push({id:crypto.randomUUID(),asset_id:asset.asset_id,filename:d.speaker+' · '+d.text.slice(0,18),start:num(d.start),source_in:0,duration,volume:1,dialogue_id:d.id});
   d.actual_duration=duration;d.status='已生成 · '+duration.toFixed(1)+' 秒';if(d.speaker)project.voiceProfiles[d.speaker]=d.voice||'alloy';
   await save();draw();if(!silent)helpers.toast('角色配音已生成并加入音频轨道');return true;
  }catch(error){if(status)status.textContent='生成失败：'+error.message;if(!silent)helpers.toast('配音生成失败：'+error.message);return false;}
  finally{button.disabled=false;}
 }
 $('#generateAllDialogues').onclick=async()=>{
  const button=$('#generateAllDialogues');
  if(!state.settings.ttsBaseUrl||!state.settings.ttsModel)return helpers.toast('请先在模型设置中配置 TTS 服务');
  if(!state.settings.videoGatewayUrl||!state.settings.videoApiToken)return helpers.toast('请先配置 AutoDL 视频网关');
  const pending=t.dialogues.map((d,index)=>({d,index})).filter(({d})=>!t.audio_tracks.some(a=>a.dialogue_id===d.id));
  if(!pending.length)return helpers.toast('所有对白都已有配音');
  button.disabled=true;let succeeded=0,failed=0;
  try{
   for(let i=0;i<pending.length;i++){
    const {d,index}=pending[i];const status=document.querySelector('[data-dialogue-status="'+index+'"]');
    if(status)status.textContent='批量生成 '+(i+1)+'/'+pending.length+'…';
    const ok=await generateDialogue(index,{disabled:false},true);
    if(ok)succeeded++;else failed++;
   }
   helpers.toast('批量配音完成：成功 '+succeeded+' 句，失败 '+failed+' 句');
  }finally{button.disabled=false;}
 };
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
   const payload={clips:t.clips.map(c=>({job_id:c.job_id,in_point:num(c.in_point),out_point:num(c.in_point)+num(c.duration)})),subtitles:t.subtitles.filter(x=>String(x.text||'').trim()&&num(x.end)>num(x.start)),aspect_ratio:$('#renderAspectRatio').value,fps:24,audio_tracks:t.audio_tracks.map(a=>({asset_id:a.asset_id,start:num(a.start),source_in:num(a.source_in),duration:num(a.duration),volume:Math.max(0,Math.min(2,Number(a.volume??1))),fade_in:Math.max(0,Math.min(30,num(a.fade_in))),fade_out:Math.max(0,Math.min(30,num(a.fade_out))),duck_under_voice:!!a.duck_under_voice}))};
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

const $ = (s) => document.querySelector(s);
const esc = (v='') => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statusText = {queued:'排队中',running:'生成中',succeeded:'已完成',failed:'失败',cancelled:'已取消'};
function inspect(project){
  const boards=project.storyboard||[],assets=project.assets||[],images=project.generatedImages||[],jobs=project.videoJobs||[];
  const rows=boards.map((b,i)=>{
    const linked=Array.isArray(b.asset_ids)?assets.filter(a=>b.asset_ids.includes(a.id)):[];
    const refs=linked.filter(a=>a.reference_image_id&&images.some(im=>im.id===a.reference_image_id));
    const missingRefs=linked.filter(a=>!a.reference_image_id||!images.some(im=>im.id===a.reference_image_id));
    const related=jobs.filter(j=>j.storyboard_index===i||String(j.storyboard_id||'')===String(b.id||i+1));
    const latest=related[related.length-1];
    const duration=Number(String(b.duration||'5').match(/[\d.]+/)?.[0]||5);
    const issues=[];
    if(!linked.length)issues.push('未关联角色 / 场景 / 道具');
    if(linked.length&&missingRefs.length)issues.push('有 '+missingRefs.length+' 项关联资产缺少有效标准参考图');
    if(!b.image_prompt&&!b.visual)issues.push('缺少画面描述或图像提示词');
    if(!b.video_prompt&&!b.action)issues.push('缺少动作描述或视频提示词');
    if(duration<4||duration>15)issues.push('时长不在 H3 建议的 4–15 秒范围');
    if(!Number.isInteger(duration))issues.push('H3 当前接口要求整数秒时长');
    return {board:b,index:i,linked,refs,missingRefs,latest,issues,duration};
  });
  const succeeded=rows.filter(r=>r.latest?.status==='succeeded').length;
  const running=rows.filter(r=>['queued','running'].includes(r.latest?.status)).length;
  const failed=rows.filter(r=>['failed','cancelled'].includes(r.latest?.status)).length;
  const ready=rows.filter(r=>!r.issues.length).length;
  return {rows,assets,images,jobs,succeeded,running,failed,ready,unlinked:assets.filter(a=>!a.reference_image_id||!images.some(im=>im.id===a.reference_image_id)).length};
}
function action(label,tab,kind='secondary'){return '<button class="'+kind+'" data-production-go="'+tab+'">'+label+'</button>';}
export function renderProductionStudio(project){
  if(!project)return '<div class="empty-state"><h1>制作调度中心</h1><p>先创建项目，再开始制作预检。</p></div>';
  const r=inspect(project),all=r.rows.length,ready=r.ready;
  const cards=r.rows.map(x=>{
    const b=x.board,job=x.latest;
    const label=job?(statusText[job.status]||job.status):'尚未提交';
    const cls=job?.status||'pending';
    return '<article class="production-shot"><div class="production-shot-index">'+String(x.index+1).padStart(2,'0')+'</div><div class="production-shot-main"><div class="production-shot-head"><b>'+esc(b.title||b.scene||'镜头 '+(x.index+1))+'</b><span class="production-pill '+esc(cls)+'">'+esc(label)+'</span></div><p>'+esc(b.visual||b.action||'尚无画面描述')+'</p><div class="production-shot-meta"><span>关联资产 '+x.linked.length+'</span><span>有效参考图 '+x.refs.length+'</span><span>预计 '+x.duration+' 秒</span></div>'+(x.issues.length?'<ul class="production-issues">'+x.issues.map(v=>'<li>'+esc(v)+'</li>').join('')+'</ul>':'<div class="production-ok">预检通过，可进入视频生成队列</div>')+(job?.error?'<p class="video-error">'+esc(job.error)+'</p>':'')+'</div></article>';
  }).join('');
  const pct=all?Math.round(ready/all*100):0;
  return '<div class="page-heading"><div><div class="eyebrow">PRODUCTION CONTROL / 08</div><h1>制作调度中心</h1><p>先检查依赖，再按资产、图像、视频、剪辑的顺序推进整部漫剧。</p></div><span class="tag">本地预检 · 不调用模型</span></div>'+
  '<div class="production-banner"><div><b>制作就绪度</b><p>根据当前分镜、资产关联、标准参考图和提示词完整度计算。</p></div><div class="production-score"><strong>'+pct+'%</strong><span>'+ready+' / '+all+' 个分镜通过</span></div><div class="production-progress"><span style="width:'+pct+'%"></span></div></div>'+
  '<div class="production-metrics"><div><small>分镜总数</small><b>'+all+'</b></div><div><small>视频已完成</small><b>'+r.succeeded+'</b></div><div><small>正在生成 / 排队</small><b>'+r.running+'</b></div><div><small>失败 / 已取消</small><b>'+r.failed+'</b></div><div><small>资产待补参考图</small><b>'+r.unlinked+'</b></div></div>'+
  '<section class="editor-card production-pipeline"><div class="video-section-title"><b>自动化制作流水线</b><small>按依赖顺序推进。每一步都保留人工确认，模型调用不会在后台自动发生。</small></div><div class="production-stages">'+
  '<div class="production-stage"><span>01</span><b>资产准备</b><small>'+r.assets.length+' 项资产 · '+r.images.length+' 张生成图</small>'+action('检查 / 补齐资产','assets')+'</div>'+
  '<div class="production-stage"><span>02</span><b>分镜关联</b><small>'+r.rows.filter(x=>x.linked.length).length+' / '+all+' 镜头已关联资产</small>'+action('完善分镜关联','storyboard')+'</div>'+
  '<div class="production-stage"><span>03</span><b>视频生成</b><small>'+r.succeeded+' / '+all+' 镜头已有成片</small>'+action('前往 H3 视频工坊','video','primary')+'</div>'+
  '<div class="production-stage"><span>04</span><b>剪辑与导出</b><small>'+((project.timeline?.clips)||[]).length+' 个片段已进入时间线</small>'+action('编排并渲染','timeline')+'</div></div></section>'+
  '<section class="editor-card"><div class="video-section-title"><b>分镜预检明细</b><small>检查项：资产关联、有效标准参考图、画面 / 动作描述、H3 建议时长与现有任务状态。</small></div><div class="production-shot-list">'+(cards||'<div class="hint-card">还没有分镜。先完成剧本拆解，调度中心会自动生成预检明细。</div>')+'</div></section>'+
  '<div class="production-footer"><span>预检结果为本地静态检查，不代表模型服务或网关可用。</span>'+action('测试网关 / 模型设置','settings')+'</div>';
}
export function bindProductionStudio(project,state,helpers){
  if(!project)return;
  document.querySelectorAll('[data-production-go]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.productionGo;helpers.render();});
}

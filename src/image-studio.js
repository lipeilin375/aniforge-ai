const $ = (selector) => document.querySelector(selector);

export function renderImageStudio(project, state, esc) {
  const settings = state.settings;
  const images = project.generatedImages || [];
  const boardOptions = (project.storyboard || []).map((board, index) =>
    '<option value="' + index + '">镜头 ' + (index + 1) + ' · ' + esc(board.title || '未命名镜头') + '</option>'
  ).join('');
  const cards = images.slice().reverse().map((item) =>
    '<article class="generated-card"><img src="' + esc(item.src) + '" alt="' + esc(item.prompt || 'AI 生成图像') + '" loading="lazy"><div class="generated-meta"><b>' +
    esc(item.title || 'AI 生成图像') + '</b><small>' + esc(item.provider || '') + ' · ' + esc(item.created_at || '') +
    '</small><p>' + esc(item.prompt || '') + '</p><button class="text-button" data-delete-image="' + esc(item.id) + '">从项目移除</button></div></article>'
  ).join('');
  return [
    '<div class="page-heading"><div><div class="eyebrow">IMAGE STUDIO / 06</div><h1>AI 图像工坊</h1><p>将角色设定、场景概念与分镜画面转化为可用视觉素材。</p></div><span class="tag">图像生成</span></div>',
    '<div class="image-workspace"><section class="editor-card image-controls">',
    '<div class="field-row"><div><label>生成引擎</label><select id="imageProvider"><option value="openai">云端图像 API</option><option value="comfyui">本地 ComfyUI</option></select></div><div><label>画面尺寸</label><select id="imageSize"><option value="1024x1024">1:1 方形</option><option value="1536x1024">3:2 横版</option><option value="1024x1536">2:3 竖版</option></select></div></div>',
    '<label>画面提示词</label><textarea id="imagePrompt" class="large-text" placeholder="描述主体、环境、构图、光线、色彩与画风……"></textarea>',
    '<label>负面提示词</label><textarea id="negativePrompt" class="negative-prompt" placeholder="例如：模糊、低质量、畸形手指、文字、水印"></textarea>',
    '<div class="field-row"><div><label>关联分镜（可选）</label><select id="imageBoard"><option value="">不关联分镜</option>' + boardOptions + '</select></div><div><label>生成数量</label><select id="imageCount"><option value="1">1 张</option><option value="2">2 张</option><option value="3">3 张</option><option value="4">4 张</option></select></div></div>',
    '<div class="image-actions"><button class="primary" id="generateImage">✦ 开始生成</button><button class="secondary" id="useBoardPrompt">从选中分镜填入提示词</button></div><div id="imageStatus" class="status-message"></div>',
    '<details class="image-config"><summary>图像服务配置</summary><label>云端图像 API Base URL</label><input id="imageBaseUrl" value="' + esc(settings.imageBaseUrl || 'https://api.openai.com/v1') + '"><label>图像模型</label><input id="imageModel" value="' + esc(settings.imageModel || 'gpt-image-1') + '"><label>API Key（留空则沿用文本模型 Key）</label><input id="imageApiKey" type="password" value="' + esc(settings.imageApiKey || '') + '"><label>ComfyUI 地址</label><input id="comfyUrl" value="' + esc(settings.comfyUrl || 'http://127.0.0.1:8188') + '"><label>ComfyUI API 工作流 JSON</label><textarea id="comfyWorkflow" class="workflow-json" placeholder="粘贴 Save (API Format) 导出的 JSON。正向/负向文本节点中分别使用 {{PROMPT}} 与 {{NEGATIVE_PROMPT}}。">' + esc(settings.comfyWorkflow || '') + '</textarea><button class="secondary" id="saveImageConfig">保存图像配置</button></details>',
    '<p class="notice">云端模式调用 /images/generations；本地模式提交 ComfyUI API 工作流并轮询任务结果。图片会保存到当前项目。ComfyUI 需允许跨域请求，例如启动参数 --enable-cors-header。</p></section>',
    '<section class="image-gallery"><div class="gallery-heading"><div><h2>项目图像资产</h2><p>' + images.length + ' 张已生成图片</p></div></div><div class="generated-grid">' +
    (cards || '<div class="hint-card">还没有生成图像。配置好图像服务后，从一条画面提示词开始。</div>') + '</div></section></div>'
  ].join('');
}

function replaceTokens(value, prompt, negative) {
  if (typeof value === 'string') return value.replaceAll('{{PROMPT}}', prompt).replaceAll('{{NEGATIVE_PROMPT}}', negative);
  if (Array.isArray(value)) return value.map((item) => replaceTokens(item, prompt, negative));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceTokens(item, prompt, negative)]));
  return value;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function cloudGenerate(settings, prompt, negative, count, size) {
  const base = (settings.imageBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
  const key = settings.imageApiKey || settings.apiKey;
  if (!key) throw new Error('请在图像服务配置中填写 API Key，或在模型设置中配置文本模型 Key');
  const response = await fetch(base + '/images/generations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({
      model: settings.imageModel || 'gpt-image-1',
      prompt: negative ? prompt + '\n\nNegative prompt: ' + negative : prompt,
      n: count,
      size,
      response_format: 'b64_json'
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || '图像 API HTTP ' + response.status);
  if (!Array.isArray(data.data) || !data.data.length) throw new Error('图像 API 未返回图片');
  return Promise.all(data.data.map(async (item) => {
    if (item.b64_json) return 'data:image/png;base64,' + item.b64_json;
    if (item.url) {
      const imageResponse = await fetch(item.url);
      if (!imageResponse.ok) throw new Error('下载云端生成图片失败');
      return blobToDataUrl(await imageResponse.blob());
    }
    throw new Error('图像 API 响应中没有 b64_json 或 url');
  }));
}

async function comfyGenerate(settings, prompt, negative, count, onProgress) {
  const base = (settings.comfyUrl || 'http://127.0.0.1:8188').replace(/\/$/, '');
  let workflow;
  try { workflow = JSON.parse(settings.comfyWorkflow || '{}'); }
  catch { throw new Error('ComfyUI 工作流 JSON 格式错误'); }
  if (!workflow || !Object.keys(workflow).length) throw new Error('请先保存 ComfyUI API 格式工作流');
  const results = [];
  for (let index = 0; index < count; index++) {
    onProgress('正在提交 ComfyUI 任务 ' + (index + 1) + '/' + count + '…');
    const response = await fetch(base + '/prompt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: replaceTokens(workflow, prompt, negative), client_id: crypto.randomUUID() })
    });
    const queued = await response.json();
    if (!response.ok || !queued.prompt_id) throw new Error(queued.error?.message || JSON.stringify(queued.node_errors || {}) || 'ComfyUI 提交任务失败');
    let history = null;
    for (let attempt = 0; attempt < 240; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const historyResponse = await fetch(base + '/history/' + queued.prompt_id);
      if (!historyResponse.ok) continue;
      const historyData = await historyResponse.json();
      history = historyData[queued.prompt_id];
      if (history && history.outputs && Object.keys(history.outputs).length) break;
      if (attempt % 10 === 0) onProgress('ComfyUI 正在生成第 ' + (index + 1) + ' 张…');
    }
    if (!history || !history.outputs) throw new Error('ComfyUI 任务超时，请检查队列与工作流');
    const files = Object.values(history.outputs).flatMap((node) => node.images || []);
    if (!files.length) throw new Error('工作流已完成，但没有找到 SaveImage 输出');
    for (const file of files) {
      const query = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder || '', type: file.type || 'output' });
      const imageResponse = await fetch(base + '/view?' + query.toString());
      if (!imageResponse.ok) throw new Error('读取 ComfyUI 输出图片失败');
      results.push(await blobToDataUrl(await imageResponse.blob()));
    }
  }
  return results;
}

export function bindImageStudio(project, state, helpers) {
  const settings = state.settings;
  const provider = $('#imageProvider');
  if (provider) provider.value = settings.imageProvider || 'openai';
  const saveConfig = () => {
    settings.imageProvider = $('#imageProvider').value;
    settings.imageBaseUrl = $('#imageBaseUrl').value.trim();
    settings.imageModel = $('#imageModel').value.trim();
    settings.imageApiKey = $('#imageApiKey').value.trim();
    settings.comfyUrl = $('#comfyUrl').value.trim();
    settings.comfyWorkflow = $('#comfyWorkflow').value;
    localStorage.setItem('aniforge-settings', JSON.stringify(settings));
  };
  $('#saveImageConfig')?.addEventListener('click', () => {
    saveConfig();
    helpers.toast('图像服务配置已保存');
  });
  $('#useBoardPrompt')?.addEventListener('click', () => {
    const selected = $('#imageBoard').value;
    if (selected === '') return helpers.toast('请先选择一个分镜');
    const board = (project.storyboard || [])[Number(selected)];
    $('#imagePrompt').value = board.prompt || board.visual || board.title || '';
  });
  $('#generateImage')?.addEventListener('click', async () => {
    const prompt = $('#imagePrompt').value.trim();
    const negative = $('#negativePrompt').value.trim();
    const count = Number($('#imageCount').value || 1);
    const size = $('#imageSize').value;
    if (!prompt) return helpers.toast('请先填写画面提示词');
    saveConfig();
    const button = $('#generateImage');
    const status = $('#imageStatus');
    button.disabled = true;
    button.textContent = '✦ 正在生成…';
    status.textContent = '正在连接图像服务…';
    try {
      const providerName = settings.imageProvider === 'comfyui' ? 'ComfyUI' : 'Cloud Image API';
      const images = settings.imageProvider === 'comfyui'
        ? await comfyGenerate(settings, prompt, negative, count, (message) => { status.textContent = message; })
        : await cloudGenerate(settings, prompt, negative, count, size);
      const boardIndex = $('#imageBoard').value;
      project.generatedImages = project.generatedImages || [];
      images.forEach((src) => project.generatedImages.push({
        id: crypto.randomUUID(),
        title: boardIndex === '' ? 'AI 生成图像' : '镜头 ' + (Number(boardIndex) + 1) + ' · 生成图像',
        src,
        prompt,
        negativePrompt: negative,
        provider: providerName,
        created_at: new Date().toLocaleString()
      }));
      project.updated_at = new Date().toLocaleString();
      await helpers.persist(project);
      status.textContent = '生成完成，已将 ' + images.length + ' 张图片保存到当前项目。';
      helpers.render();
    } catch (error) {
      status.textContent = '生成失败：' + (error?.message || String(error));
    } finally {
      const currentButton = $('#generateImage');
      if (currentButton) { currentButton.disabled = false; currentButton.textContent = '✦ 开始生成'; }
    }
  });
  document.querySelectorAll('[data-delete-image]').forEach((button) => {
    button.addEventListener('click', async () => {
      project.generatedImages = (project.generatedImages || []).filter((image) => image.id !== button.dataset.deleteImage);
      await helpers.persist(project);
      helpers.render();
    });
  });
}

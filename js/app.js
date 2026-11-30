import { World } from './simulation/world.js';
import { S, materialById, gravityNames } from './simulation/species.js';
import { Renderer } from './render.js';
import { EditHistory, Timeline } from './history.js';
import { presets, loadPreset } from './presets.js';
import { mountUI } from './components/ui.js';
import { icon } from './components/icons.js';

mountUI();
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const world = new World();
const canvas = $('#world');
const overlay = $('#overlay');
const overlayContext = overlay.getContext('2d');
const renderer = new Renderer(canvas, world);
const history = new EditHistory();
const timeline = new Timeline();
const dialog = $('#app-dialog');
const storageKey = 'sandspiel-lab:world:v1';
let selected = S.Sand, tool = 'brush', brushSize = 7, mirror = false, running = true, speed = 1, grid = false;
let sceneName = '空白世界', pointer = null, stroke = null, toastTimeout, dialogReturnFocus;
let previousTime = performance.now(), accumulator = 0, frames = 0, fpsStart = previousTime;
let readoutKey = '', hoverKey = '', hoverEnabled = true;

loadPreset(world, 'blank');
timeline.reset(world);
for (const preset of presets) {
  const previewWorld = new World();
  loadPreset(previewWorld, preset.id);
  new Renderer($(`[data-preview="${preset.id}"]`), previewWorld).draw();
}

function toast(message) {
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { $('#toast').hidden = true; }, 3200);
}

function sync() {
  $('#undo-button').disabled = !history.past.length;
  $('#redo-button').disabled = !history.future.length;
  $('#play-button').innerHTML = `${icon(running ? 'pause' : 'play', 16)}<span>${running ? '暂停' : '继续'}</span>`;
  $('#play-button').setAttribute('aria-label', running ? '暂停模拟' : '继续模拟');
  $('#gravity-value').textContent = gravityNames[world.gravity];
  $('#gravity-button').setAttribute('aria-label', `重力方向：${gravityNames[world.gravity]}，点击切换`);
  $('#gravity-icon').style.transform = `rotate(${world.gravity * 90}deg)`;
  $('#scene-label').textContent = sceneName;
  $('#scene-menu > summary').title = `预设场景：${sceneName}`;
  $('#canvas-size').value = String(world.width);
  canvas.dataset.tick = String(world.tick);
  $('#particle-count').textContent = `${world.count().toLocaleString('en-US')} 粒子`;
  $('#rewind-button').disabled = !timeline.frames.some(frame => frame.tick < world.tick);
  $('#rewind-note').textContent = `回溯记录 ${timeline.seconds.toFixed(1)} s`;
}

function selectMaterial(id) {
  const material = materialById.get(id);
  if (!material || id === S.Empty) return;
  selected = id;
  $$('[data-material]').forEach(button => {
    const active = Number(button.dataset.material) === selected;
    button.setAttribute('aria-pressed', String(active));
  });
  $('#current-material').textContent = material.name;
  $('#material-description').textContent = material.description;
  if (['eraser', 'dropper', 'wind'].includes(tool)) selectTool('brush');
  drawOverlay();
}

function selectTool(nextTool) {
  tool = nextTool;
  $$('[data-tool]').forEach(button => {
    const active = button.dataset.tool === tool;
    button.setAttribute('aria-pressed', String(active));
  });
  drawOverlay();
}

function setBrush(size) {
  brushSize = Math.max(1, Math.min(39, Number(size)));
  $('#brush-size').value = brushSize;
  $('#brush-value').textContent = `${brushSize} px`;
  $$('[data-size]').forEach(button => {
    const active = Number(button.dataset.size) === brushSize;
    button.setAttribute('aria-pressed', String(active));
  });
  drawOverlay();
}

function capture() {
  history.capture(world);
  sync();
}

function afterRestore(message) {
  running = false;
  timeline.reset(world);
  accumulator = 0;
  renderer.draw();
  drawOverlay();
  sync();
  if (message) toast(message);
}

function undo() { if (history.undo(world)) afterRestore('已撤销'); }
function redo() { if (history.redo(world)) afterRestore('已重做'); }
function pause() { running = !running; accumulator = 0; sync(); }
function changeGravity() {
  capture();
  world.gravity = (world.gravity + 1) % 4;
  timeline.reset(world);
  sync();
}
function toggleMirror() {
  mirror = !mirror;
  $('#mirror-button').setAttribute('aria-pressed', String(mirror));
  drawOverlay();
}
function rewind() {
  if (!timeline.frames.some(frame => frame.tick < world.tick)) return;
  capture();
  const before = world.tick;
  timeline.rewind(world);
  running = false;
  accumulator = 0;
  renderer.draw();
  sync();
  toast(`已回溯 ${((before - world.tick) / 30).toFixed(1)} 秒`);
}

function point(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: Math.max(0, Math.min(world.width - 1, Math.floor((event.clientX - rect.left) / rect.width * world.width))), y: Math.max(0, Math.min(world.height - 1, Math.floor((event.clientY - rect.top) / rect.height * world.height))) };
}

function paint(from, to, strokeTool, erase = false) {
  const radius = (brushSize - 1) / 2;
  if (strokeTool === 'wind') {
    const dx = to.x - from.x, dy = to.y - from.y;
    world.wind(to.x, to.y, Math.max(8, radius * 2), dx, dy);
    if (mirror) world.wind(world.width - 1 - to.x, to.y, Math.max(8, radius * 2), -dx, dy);
  } else {
    world.line(from.x, from.y, to.x, to.y, radius, erase || strokeTool === 'eraser' ? S.Empty : selected, mirror);
  }
  renderer.draw();
}

function updateHoverLabel() {
  const label = $('#material-tooltip');
  const hide = () => { if (!label.hidden) label.hidden = true; hoverKey = ''; };
  if (!pointer) return hide();
  const type = world.get(pointer.x, pointer.y);
  const key = `${pointer.x},${pointer.y},${type}`;
  if (key !== readoutKey) {
    readoutKey = key;
    $('#pointer-readout').textContent = `${String(pointer.x).padStart(3, '0')}, ${String(pointer.y).padStart(3, '0')}  ·  ${materialById.get(type)?.name || '空白'}`;
  }
  if (stroke || !hoverEnabled || !type) return hide();
  if (key === hoverKey) return;
  hoverKey = key;
  label.textContent = materialById.get(type).name;
  label.style.left = `${(pointer.x + 0.5) / world.width * 100}%`;
  label.style.top = `${(pointer.y + 0.5) / world.height * 100}%`;
  label.classList.toggle('left', pointer.x < world.width * 0.08);
  label.classList.toggle('right', pointer.x > world.width * 0.92);
  label.classList.toggle('below', pointer.y < world.height * 0.08);
  label.hidden = false;
}

function drawOverlay() {
  if (overlay.width !== world.width * 2 || overlay.height !== world.height * 2) {
    overlay.width = world.width * 2;
    overlay.height = world.height * 2;
    pointer = null;
    readoutKey = '';
    $('#pointer-readout').textContent = '—';
  }
  updateHoverLabel();
  const context = overlayContext;
  context.clearRect(0, 0, overlay.width, overlay.height);
  if (grid) {
    context.beginPath();
    context.strokeStyle = '#7d6a8218';
    context.lineWidth = 1;
    for (let x = 0; x <= overlay.width; x += 20) {
      context.moveTo(x, 0); context.lineTo(x, overlay.height);
    }
    for (let y = 0; y <= overlay.height; y += 20) {
      context.moveTo(0, y); context.lineTo(overlay.width, y);
    }
    context.stroke();
  }
  if (mirror) {
    context.beginPath();
    context.setLineDash([5, 6]);
    context.strokeStyle = '#9375b27a';
    context.lineWidth = 1;
    context.moveTo(overlay.width / 2, 0); context.lineTo(overlay.width / 2, overlay.height); context.stroke();
    context.setLineDash([]);
  }
  if (!pointer) return;
  const radius = tool === 'wind' ? Math.max(8, brushSize - 1) : brushSize / 2;
  const cursors = mirror ? [pointer, { x: world.width - 1 - pointer.x, y: pointer.y }] : [pointer];
  for (const cursor of cursors) {
    context.beginPath();
    context.strokeStyle = tool === 'eraser' || stroke?.erase ? '#b96976cc' : '#655571bb';
    context.lineWidth = 1.5;
    context.arc(cursor.x * 2 + 1, cursor.y * 2 + 1, Math.max(2, radius * 2), 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#fff8';
    context.fillRect(cursor.x * 2, cursor.y * 2, 2, 2);
  }
  if (stroke?.tool === 'line') {
    context.beginPath();
    context.strokeStyle = `${materialById.get(selected).color}aa`;
    context.lineWidth = brushSize * 2;
    context.lineCap = 'round';
    context.moveTo(stroke.start.x * 2 + 1, stroke.start.y * 2 + 1);
    context.lineTo(pointer.x * 2 + 1, pointer.y * 2 + 1);
    context.stroke();
    if (mirror) {
      context.beginPath();
      context.moveTo((world.width - 1 - stroke.start.x) * 2 + 1, stroke.start.y * 2 + 1);
      context.lineTo((world.width - 1 - pointer.x) * 2 + 1, pointer.y * 2 + 1);
      context.stroke();
    }
  }
}

canvas.addEventListener('contextmenu', event => event.preventDefault());
canvas.addEventListener('pointerdown', event => {
  if (stroke || ![0, 2].includes(event.button)) return;
  event.preventDefault();
  if (event.pointerType === 'touch') hoverEnabled = false;
  canvas.focus({ preventScroll: true });
  pointer = point(event);
  if (tool === 'dropper' && event.button === 0) {
    const type = world.get(pointer.x, pointer.y);
    if (type !== S.Empty) { selectMaterial(type); toast(`已拾取：${materialById.get(type).name}`); }
    else toast('这里是空白，试着拾取有颜色的粒子。');
    return;
  }
  capture();
  stroke = { id: event.pointerId, start: pointer, last: pointer, tool: event.button === 2 ? 'eraser' : tool, erase: event.button === 2 };
  canvas.setPointerCapture(event.pointerId);
  if (stroke.tool !== 'line') paint(pointer, pointer, stroke.tool, stroke.erase);
  drawOverlay();
});
canvas.addEventListener('pointermove', event => {
  if (stroke && stroke.id !== event.pointerId) return;
  hoverEnabled = event.pointerType !== 'touch';
  pointer = point(event);
  if (stroke && stroke.tool !== 'line') {
    paint(stroke.last, pointer, stroke.tool, stroke.erase);
    stroke.last = pointer;
  }
  drawOverlay();
});
function finishStroke(event) {
  if (!stroke || (event && event.pointerId !== stroke.id)) return;
  if (stroke.tool === 'line' && event?.type !== 'pointercancel') paint(stroke.start, pointer || stroke.last, 'line');
  const id = stroke.id;
  stroke = null;
  if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  timeline.reset(world);
  drawOverlay();
  sync();
}
canvas.addEventListener('pointerup', finishStroke);
canvas.addEventListener('pointercancel', finishStroke);
canvas.addEventListener('lostpointercapture', finishStroke);
canvas.addEventListener('pointerleave', () => { if (!stroke) { pointer = null; drawOverlay(); } });
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  setBrush(brushSize + (event.deltaY < 0 ? 2 : -2));
}, { passive: false });
window.addEventListener('blur', () => finishStroke({ type: 'pointercancel', pointerId: stroke?.id }));

$$('[data-material]').forEach(button => button.addEventListener('click', () => selectMaterial(Number(button.dataset.material))));
$$('[data-tool]').forEach(button => button.addEventListener('click', () => selectTool(button.dataset.tool)));
$('#material-filter').addEventListener('change', event => {
  const group = event.target.value;
  $$('[data-material]').forEach(button => { button.hidden = group !== 'all' && button.dataset.group !== group && button.dataset.ecology !== group; });
});
$('#brush-size').addEventListener('input', event => setBrush(event.target.value));
$$('[data-size]').forEach(button => button.addEventListener('click', () => setBrush(button.dataset.size)));
$('#play-button').addEventListener('click', pause);
$('#step-button').addEventListener('click', () => {
  running = false;
  world.step();
  timeline.record(world);
  renderer.draw();
  sync();
});
$('#speed').addEventListener('change', event => { speed = Number(event.target.value); accumulator = 0; });
$('#canvas-size').addEventListener('change', event => {
  const size = Number(event.target.value);
  event.target.value = String(world.width);
  if (size === world.width) return;
  const resize = () => {
    capture();
    world.resize(size, size);
    afterRestore(`画布已调整为 ${size} × ${size}`);
  };
  if (size < world.width && world.count()) {
    confirm('缩小画布？', '保留左上角区域，右侧和底部超出的内容将被裁切。可撤销。', '缩小画布', resize);
  } else resize();
});
$('#undo-button').addEventListener('click', undo);
$('#redo-button').addEventListener('click', redo);
$('#gravity-button').addEventListener('click', changeGravity);
$('#mirror-button').addEventListener('click', toggleMirror);
$('#rewind-button').addEventListener('click', rewind);
$('#grid-button').addEventListener('click', () => {
  grid = !grid;
  $('#grid-button').setAttribute('aria-pressed', String(grid));
  drawOverlay();
});
$('#expand-button').addEventListener('click', () => {
  const expanded = $('.sandbox').classList.toggle('expanded');
  $('#expand-button').setAttribute('aria-pressed', String(expanded));
  $('#expand-button').setAttribute('aria-label', expanded ? '收起画布' : '展开画布');
});

function closeMenus(restoreFocus = false) {
  $$('[data-menu][open]').forEach(menu => {
    menu.open = false;
    if (restoreFocus) menu.querySelector('summary').focus();
  });
}
document.addEventListener('click', event => {
  if (!event.target.closest('[data-menu]') || event.target.closest('.menu-panel button')) closeMenus();
});

function openDialog(title, content) {
  dialogReturnFocus = document.activeElement.closest('[data-menu]')?.querySelector('summary') || document.activeElement;
  closeMenus();
  $('#dialog-title').textContent = title;
  $('#dialog-content').innerHTML = `<div class="dialog-body">${content}</div>`;
  dialog.showModal();
  accumulator = 0;
}
$('#close-dialog').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
});
dialog.addEventListener('close', () => { accumulator = 0; dialogReturnFocus?.focus({ preventScroll: true }); });

function confirm(title, message, label, action) {
  openDialog(title, `<p>${message}</p><div class="dialog-actions"><button class="outline-button" id="cancel-action">取消</button><button class="primary-button" id="confirm-action">${label}</button></div>`);
  $('#cancel-action').addEventListener('click', () => dialog.close());
  $('#confirm-action').addEventListener('click', () => { action(); dialog.close(); });
}
$('#clear-button').addEventListener('click', () => confirm('清空画布？', '移除全部粒子，可撤销。已保存的存档不受影响。', '清空画布', () => {
  capture(); world.clear(); sceneName = '空白世界'; timeline.reset(world); renderer.draw(); sync();
  $$('[data-preset]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.preset === 'blank')));
  toast('已清空画布');
}));
$$('[data-preset]').forEach(button => button.addEventListener('click', () => {
  const preset = presets.find(item => item.id === button.dataset.preset);
  const apply = () => {
    capture(); loadPreset(world, preset.id); timeline.reset(world); sceneName = preset.name; accumulator = 0;
    $$('[data-preset]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    renderer.draw(); sync();
  };
  if (world.count()) confirm(`载入${preset.name}？`, '替换当前画布，可撤销。未保存的内容不会自动存档。', '载入场景', apply);
  else apply();
}));

function showHelp() {
  openDialog('帮助', `
    <p>选择材料后拖动画布绘制；右键或橡皮擦除，滚轮调整笔刷。鼠标悬停画布上的粒子会显示材料名称。</p>
    <div class="keyboard-grid"><span>播放 / 暂停<kbd>Space</kbd></span><span>画笔 / 橡皮<kbd>B / E</kbd></span><span>直线 / 吸管<kbd>L / I</kbd></span><span>风力<kbd>W</kbd></span><span>镜像 / 重力<kbd>M / G</kbd></span><span>时间回溯<kbd>R</kbd></span><span>笔刷大小<kbd>[ / ]</kbd></span><span>撤销<kbd>Ctrl Z</kbd></span><span>重做<kbd>Ctrl Shift Z</kbd></span><span>单步模拟<kbd>.</kbd></span></div>
    <details class="help-detail"><summary>绘制与模拟</summary><ul><li>触屏拖动绘制，选择橡皮后擦除。</li><li>直线工具松手落笔；风力沿拖动方向吹动粒子。</li><li>镜像同步绘制左右两侧；重力按下、左、上、右切换。</li><li>回溯保留约 12 秒状态，每次最多退回 3 秒；修改画布会重新记录。</li><li>暂停后仍可绘制，单步推进一次模拟。</li><li>聚焦画布后，方向键移动光标，Shift 加速，Enter 绘制。Mac 使用 Cmd 撤销和重做。</li></ul></details>
    <details id="help-about" class="help-detail"><summary>关于</summary>
      <p>独立复刻 <a href="https://github.com/MaxBittker/sandspiel" target="_blank" rel="noreferrer">Sandspiel</a>，原作 © 2018 Max Bittker，MIT 许可。</p>
      <p>支持 300 / 450 / 600 像素画布、37 种材料与风力，可组合营养成分、基质、植物、真菌与动物；支持四向重力、镜像和时间回溯。</p>
      <p>使用 JavaScript 与 Canvas 2D，不含原作 Rust / WASM、WebGL 流体求解器和在线社区；材料反应为近似实现。模拟、存档及导出均在本地完成。</p>
    </details>
  `);
}
$('#help-button').addEventListener('click', showHelp);

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportWorld() {
  download(new Blob([world.serialize()], { type: 'application/json' }), `shajie-world-${new Date().toISOString().slice(0, 10)}.json`);
  toast('世界已导出为 JSON 文件，可以在另一台设备继续。');
}
$('#capture-button').addEventListener('click', () => {
  renderer.draw();
  const image = document.createElement('canvas');
  image.width = image.height = 1200;
  const context = image.getContext('2d');
  context.imageSmoothingEnabled = false;
  context.drawImage(canvas, 0, 0, 1200, 1200);
  image.toBlob(blob => {
    if (blob) { download(blob, 'shajie-lab.png'); toast('已导出 1200 × 1200 像素的 PNG 图片。'); }
    else toast('图片导出失败，请重试。');
  }, 'image/png');
});
$('#save-button').addEventListener('click', () => {
  openDialog('保存世界', `<div class="save-actions"><button id="save-local" class="outline-button">${icon('save', 17)} 保存到浏览器（覆盖上次存档）</button><button id="export-world" class="outline-button">${icon('download', 17)} 导出 JSON 存档</button></div><p>清除浏览器数据会删除本地存档。需备份或跨设备使用，请导出文件。</p>`);
  $('#save-local').addEventListener('click', () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ savedAt: Date.now(), sceneName, state: world.serialize() }));
      dialog.close(); toast('已保存到此浏览器，随时可以读取。');
    } catch { toast('浏览器存储不可用或空间不足，请选择导出世界文件。'); }
  });
  $('#export-world').addEventListener('click', exportWorld);
});
$('#load-button').addEventListener('click', () => {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch { toast('无法读取浏览器存档，可以改用文件导入。'); }
  const valid = saved && typeof saved.state === 'string';
  const savedDate = valid && Number.isFinite(saved.savedAt) ? new Date(saved.savedAt).toLocaleString('zh-CN') : '';
  openDialog('读取存档', `<p>替换当前画布，可撤销。</p><div class="storage-note" id="storage-note"></div><div class="save-actions"><button id="load-local" class="outline-button" ${valid ? '' : 'disabled'}>${icon('load', 17)} 读取浏览器存档</button><button id="import-world" class="outline-button">${icon('download', 17)} 导入 JSON 存档</button></div>`);
  $('#storage-note').textContent = valid ? `最近保存：${savedDate}` : '暂无浏览器存档';
  $('#load-local').addEventListener('click', () => {
    try {
      const imported = World.fromSerialized(saved.state);
      capture(); world.restore(imported.snapshot()); sceneName = '已读取的世界';
      dialog.close(); afterRestore('存档已读取，点击继续。');
    } catch { toast('存档损坏或版本不兼容，当前画布未改变。'); }
  });
  $('#import-world').addEventListener('click', () => $('#import-file').click());
});
$('#import-file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) { toast('文件过大，请选择 8 MB 以内的沙界 JSON 存档。'); return; }
  try {
    const imported = World.fromSerialized(await file.text());
    capture(); world.restore(imported.snapshot()); sceneName = '导入的世界';
    dialog.close(); afterRestore('世界已导入，点击继续。');
  } catch { toast('这不是有效的沙界存档，当前画布未改变。'); }
});

window.addEventListener('keydown', event => {
  if (dialog.open) return;
  if (event.key === 'Escape' && $('[data-menu][open]')) {
    event.preventDefault();
    closeMenus(true);
    return;
  }
  if (event.target.matches('input, select, textarea') || event.altKey) return;
  const key = event.key.toLowerCase();
  if (event.ctrlKey || event.metaKey) {
    if (key === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
    if (key === 'y') { event.preventDefault(); redo(); }
    return;
  }
  if (event.target === canvas && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) {
    event.preventDefault();
    hoverEnabled = true;
    pointer ||= { x: Math.floor(world.width / 2), y: Math.floor(world.height * 0.4) };
    if (key === 'enter') { capture(); paint(pointer, pointer, tool === 'line' ? 'brush' : tool); timeline.reset(world); sync(); }
    else {
      const offset = event.shiftKey ? 10 : 1;
      pointer.x = Math.max(0, Math.min(world.width - 1, pointer.x + (key === 'arrowleft' ? -offset : key === 'arrowright' ? offset : 0)));
      pointer.y = Math.max(0, Math.min(world.height - 1, pointer.y + (key === 'arrowup' ? -offset : key === 'arrowdown' ? offset : 0)));
    }
    drawOverlay();
    return;
  }
  if (key === ' ' && event.target.closest('button, summary, a')) return;
  const actions = { ' ': pause, b: () => selectTool('brush'), e: () => selectTool('eraser'), l: () => selectTool('line'), i: () => selectTool('dropper'), w: () => selectTool('wind'), m: toggleMirror, g: changeGravity, r: rewind, '[': () => setBrush(brushSize - 2), ']': () => setBrush(brushSize + 2), '?': showHelp, '.': () => $('#step-button').click(), escape: () => { if ($('.sandbox').classList.contains('expanded')) $('#expand-button').click(); } };
  if (actions[key]) { event.preventDefault(); actions[key](); }
});

document.addEventListener('visibilitychange', () => { previousTime = performance.now(); accumulator = 0; });

function animate(now) {
  const delta = Math.min(now - previousTime, 100);
  previousTime = now;
  if (!document.hidden && !dialog.open) {
    if (running) {
      accumulator += delta * speed;
      while (accumulator >= 1000 / 30) {
        if (stroke && ['brush', 'eraser'].includes(stroke.tool)) paint(pointer, pointer, stroke.tool, stroke.erase);
        world.step();
        if (!stroke) timeline.record(world);
        accumulator -= 1000 / 30;
      }
      renderer.draw();
    }
    frames++;
    if (now - fpsStart >= 600) {
      $('#fps').textContent = `${Math.round(frames * 1000 / (now - fpsStart))} FPS`;
      fpsStart = now; frames = 0; sync();
    }
  } else { accumulator = 0; fpsStart = now; frames = 0; }
  canvas.dataset.tick = String(world.tick);
  if (pointer && !stroke) updateHoverLabel();
  requestAnimationFrame(animate);
}

selectMaterial(S.Sand);
renderer.draw();
sync();
requestAnimationFrame(animate);

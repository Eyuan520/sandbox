import { icon } from './icons.js';
import { materials } from '../simulation/species.js';
import { presets } from '../presets.js';
import { canvasSizes } from '../simulation/world.js';

const toolButton = (tool, label, shortcut, active = false) => `
  <button class="tool-button" data-tool="${tool}" aria-label="${label}" aria-pressed="${active}" title="${label} (${shortcut})">
    ${icon(tool)}<span>${label}</span>
  </button>`;

export function mountUI() {
  document.querySelector('#app').innerHTML = `
    <header class="app-header">
      <h1 class="brand">沙界</h1>
      <nav class="header-actions" aria-label="工作台菜单">
        <details id="scene-menu" class="menu" data-menu name="workbench-menu">
          <summary aria-label="选择预设场景"><span>预设场景</span><span id="scene-label" class="sr-only">空白世界</span>${icon('chevron', 14)}</summary>
          <div class="menu-panel scene-list">
            ${presets.map(preset => `
              <button class="scene-option" data-preset="${preset.id}" aria-label="载入${preset.name}" aria-pressed="${preset.id === 'blank'}">
                <canvas data-preview="${preset.id}" width="300" height="300" aria-hidden="true"></canvas>
                <span>${preset.name}</span>
              </button>`).join('')}
          </div>
        </details>
        <details id="file-menu" class="menu" data-menu name="workbench-menu">
          <summary>文件${icon('chevron', 14)}</summary>
          <div class="menu-panel file-actions">
            <button id="save-button">${icon('save', 17)}保存世界</button>
            <button id="load-button">${icon('load', 17)}读取存档</button>
            <button id="capture-button">${icon('download', 17)}导出图片</button>
            <button id="clear-button" class="danger">${icon('trash', 17)}清空画布</button>
          </div>
        </details>
        <button id="help-button" class="header-button">帮助</button>
      </nav>
    </header>
    <main class="workspace">
      <aside class="brush-panel" aria-label="笔刷与绘制设置">
        <section class="brush-section" aria-labelledby="brush-heading">
          <div class="section-heading"><h2 id="brush-heading">笔刷</h2><output id="brush-value" for="brush-size">7 px</output></div>
          <input type="range" id="brush-size" min="1" max="39" step="2" value="7" aria-label="笔刷大小" />
          <div class="brush-presets" role="group" aria-label="预设笔刷大小">
            ${[1, 3, 7, 19, 39].map(size => `
              <button data-size="${size}" aria-label="${size} 像素笔刷" aria-pressed="${size === 7}" title="${size} px">
                <i style="width:${Math.min(16, 3 + size / 3)}px;height:${Math.min(16, 3 + size / 3)}px" aria-hidden="true"></i>
              </button>`).join('')}
          </div>
        </section>
        <div class="drawing-controls" role="group" aria-label="绘制设置">
          <button id="mirror-button" class="setting-button" aria-pressed="false" title="镜像绘制 (M)">
            ${icon('mirror', 18)}<span>镜像</span><span class="switch" aria-hidden="true"></span>
          </button>
          <button id="gravity-button" class="setting-button" title="切换重力 (G)">
            <span id="gravity-icon">${icon('gravity', 18)}</span><span>重力</span><span id="gravity-value">向下</span>
          </button>
        </div>
        <div class="canvas-size-control">
          <label for="canvas-size">画布</label>
          <select id="canvas-size" aria-label="画布尺寸">
            ${canvasSizes.map(size => `<option value="${size}">${size} × ${size}</option>`).join('')}
          </select>
        </div>
      </aside>
      <section class="sandbox" aria-label="粒子沙盒工作台">
        <div class="canvas-toolbar">
          <div class="tools" role="group" aria-label="绘制工具">
            ${toolButton('brush', '画笔', 'B', true)}
            ${toolButton('line', '直线', 'L')}
            ${toolButton('eraser', '橡皮', 'E')}
            ${toolButton('dropper', '吸管', 'I')}
            ${toolButton('wind', '风力', 'W')}
          </div>
          <div class="history-tools" role="group" aria-label="编辑历史">
            <button class="icon-button" id="undo-button" aria-label="撤销" title="撤销 (Ctrl+Z)" disabled>${icon('undo')}</button>
            <button class="icon-button" id="redo-button" aria-label="重做" title="重做 (Ctrl+Shift+Z)" disabled>${icon('redo')}</button>
          </div>
        </div>
        <div class="canvas-stage">
          <div class="canvas-wrap">
            <canvas id="world" width="300" height="300" tabindex="0" aria-label="交互沙盒画布：拖动绘制，右键擦除。方向键移动光标，Enter 放置材料。"></canvas>
            <canvas id="overlay" width="600" height="600" aria-hidden="true"></canvas>
            <div id="material-tooltip" class="material-tooltip" aria-hidden="true" hidden></div>
          </div>
        </div>
        <div class="playback-bar">
          <div class="playback-controls" role="group" aria-label="模拟控制">
            <button id="play-button" class="play-button" aria-label="暂停模拟" title="播放 / 暂停 (Space)">${icon('pause', 16)}<span>暂停</span></button>
            <button id="step-button" class="icon-button" aria-label="单步模拟" title="单步模拟 (.)">${icon('step', 18)}</button>
            <select id="speed" aria-label="模拟速度">
              <option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option>
            </select>
            <button id="rewind-button" class="text-button" aria-label="时间回溯" title="回溯最多 3 秒 (R)" disabled>${icon('rewind', 17)}<span>回溯</span></button>
          </div>
          <div class="view-controls" role="group" aria-label="画布视图">
            <details id="stats-menu" class="menu stats-menu" data-menu name="workbench-menu">
              <summary>状态</summary>
              <div class="menu-panel stats-panel" aria-label="模拟状态">
                <output id="particle-count">0 粒子</output>
                <output id="fps">0 FPS</output>
                <output id="pointer-readout">—</output>
                <output id="rewind-note">回溯记录 0.0 s</output>
              </div>
            </details>
            <button id="grid-button" class="icon-button" aria-label="显示网格" aria-pressed="false" title="显示网格">${icon('grid', 17)}</button>
            <button id="expand-button" class="icon-button" aria-label="展开画布" aria-pressed="false" title="展开画布">${icon('expand', 17)}</button>
          </div>
        </div>
      </section>
      <aside class="control-panel" aria-label="材料">
        <section class="materials-section" aria-labelledby="materials-heading">
          <details id="materials-panel" class="materials-panel" open>
            <summary>
              <h2 id="materials-heading">材料</h2>
              <span id="current-material" class="current-material">沙子</span>${icon('chevron', 14)}
            </summary>
            <div class="material-filter-row">
              <label for="material-filter">分类</label>
              <select id="material-filter" aria-label="材料分类">
                <option value="all">全部</option>
                <optgroup label="生态">
                  <option value="nutrient">营养成分</option><option value="substrate">基质</option>
                  <option value="plant">植物</option><option value="fungus">真菌</option><option value="animal">动物</option>
                </optgroup>
                <optgroup label="材料类型">
                  <option value="solid">固体</option><option value="liquid">液体</option><option value="life">生命</option>
                  <option value="energy">能量</option><option value="special">特殊</option>
                </optgroup>
              </select>
            </div>
            <div class="material-grid" role="group" aria-label="材料调色盘">
              ${materials.map(material => `
                <button class="material-button" data-material="${material.id}" data-group="${material.group}" data-ecology="${material.ecology || ''}" aria-pressed="${material.id === 2}" title="${material.name}：${material.description}">
                  <span class="material-swatch" style="--swatch:${material.color}" aria-hidden="true"></span>${material.name}
                </button>`).join('')}
            </div>
            <details id="material-details" class="material-details">
              <summary>材料特性</summary>
              <p id="material-description"></p>
            </details>
          </details>
        </section>
      </aside>
    </main>
    <div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
    <dialog id="app-dialog" aria-labelledby="dialog-title">
      <div class="dialog-head"><h2 id="dialog-title"></h2><button class="icon-button" id="close-dialog" aria-label="关闭对话框">${icon('close')}</button></div>
      <div id="dialog-content"></div>
    </dialog>
    <input type="file" id="import-file" accept="application/json,.json" hidden />
  `;
}

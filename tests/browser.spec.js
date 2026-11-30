import { test, expect } from '@playwright/test';

async function openFileAction(page, id, activation = 'click') {
  const menu = page.locator('details#file-menu');
  await menu.locator('summary')[activation]();
  await expect(menu).toHaveAttribute('open', '');
  await page.locator(`#${id}`)[activation]();
  await expect(menu).not.toHaveAttribute('open', '');
}

async function selectPreset(page, name, activation = 'click') {
  const menu = page.locator('details#scene-menu');
  await menu.locator('summary')[activation]();
  await expect(menu).toHaveAttribute('open', '');
  const preset = page.getByRole('button', { name: `载入${name}`, exact: true });
  await preset[activation]();
  await expect(menu).not.toHaveAttribute('open', '');
  if (await page.locator('#confirm-action').isVisible()) await page.locator('#confirm-action')[activation]();
  await expect(page.locator('#scene-label')).toHaveText(name);
  await expect(menu.locator('[data-preset][aria-pressed="true"]')).toHaveCount(1);
  await expect(menu.locator(`[aria-label="载入${name}"]`)).toHaveAttribute('aria-pressed', 'true');
}

async function blank(page) {
  await page.goto('/');
  await page.getByRole('button', { name: '暂停模拟', exact: true }).click();
  await selectPreset(page, '空白世界');
  await expect(page.locator('#particle-count')).toHaveText('0 粒子');
}

async function downloadBuffer(download) {
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function expectControlsFit(page, selector, boundary) {
  const controls = page.locator(selector);
  expect(await controls.count()).toBeGreaterThan(0);
  for (const control of await controls.all()) await expect(control).toBeVisible();
  const clipped = await controls.evaluateAll((elements, boundary) => {
    const region = document.querySelector(boundary).getBoundingClientRect();
    return elements.filter(element => {
      const box = element.getBoundingClientRect();
      const inside = (rect, x = true, y = true) =>
        (!x || (box.left >= rect.left - 1 && box.right <= rect.right + 1)) &&
        (!y || (box.top >= rect.top - 1 && box.bottom <= rect.bottom + 1));
      if (!inside(region) || box.left < 0 || box.right > innerWidth) return true;
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (!inside(parent.getBoundingClientRect(), /hidden|clip|auto|scroll/.test(style.overflowX), /hidden|clip|auto|scroll/.test(style.overflowY))) return true;
      }
      return false;
    }).map(element => element.id || element.getAttribute('aria-label') || element.textContent.trim());
  }, boundary);
  expect(clipped).toEqual([]);
}

async function position(page, x, y) {
  const canvas = page.locator('#world');
  const box = await canvas.boundingBox();
  const { width, height } = await canvas.evaluate(canvas => ({ width: canvas.width, height: canvas.height }));
  return { x: box.x + (x + 0.5) / width * box.width, y: box.y + (y + 0.5) / height * box.height };
}

async function dot(page, x, y, options) {
  const pos = await position(page, x, y);
  await page.mouse.click(pos.x, pos.y, options);
}

async function pixel(page, x, y) {
  return page.locator('#world').evaluate((canvas, [x, y]) => Array.from(canvas.getContext('2d').getImageData(x, y, 1, 1).data), [x, y]);
}

async function exportState(page) {
  await openFileAction(page, 'save-button');
  const pendingDownload = page.waitForEvent('download');
  await page.locator('#export-world').click();
  const download = await pendingDownload;
  expect(download.suggestedFilename()).toMatch(/\.json$/);
  const state = JSON.parse((await downloadBuffer(download)).toString());
  await page.locator('#close-dialog').click();
  return state;
}

async function importState(page, state) {
  await openFileAction(page, 'load-button');
  await page.locator('#import-file').setInputFiles({
    name: 'fixture-v1.json', mimeType: 'application/json',
    buffer: Buffer.isBuffer(state) ? state : Buffer.from(JSON.stringify(state)),
  });
  await expect(page.locator('#app-dialog')).not.toBeVisible();
  await expect(page.locator('#play-button')).toHaveAccessibleName('继续模拟');
}

// Test-owned v1 fixtures enter through the real file input, never engine internals.
function fixture(size, entries = [], metadata = {}) {
  const state = {
    format: 'sandspiel-lab', version: 1, width: size, height: size,
    cells: Array(size * size).fill(0), life: Array(size * size).fill(0), aux: Array(size * size).fill(0),
    tick: 0, seed: 123456789, gravity: 0, ...metadata,
  };
  for (const [x, y, species, life = 0, aux = 0] of entries) {
    const index = y * size + x;
    state.cells[index] = species;
    state.life[index] = life;
    state.aux[index] = aux;
  }
  return state;
}

function resizedFixture(state, size) {
  const resized = fixture(size, [], { tick: state.tick, seed: state.seed, gravity: state.gravity });
  for (const field of ['cells', 'life', 'aux']) {
    for (let y = 0; y < Math.min(size, state.height); y++) {
      for (let x = 0; x < Math.min(size, state.width); x++) resized[field][y * size + x] = state[field][y * state.width + x];
    }
  }
  return resized;
}

function speciesAt(state, x, y) {
  return state.cells[y * state.width + x];
}

function speciesPoints(state, species, left = 0, right = state.width - 1) {
  const points = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = left; x <= right; x++) if (speciesAt(state, x, y) === species) points.push([x, y]);
  }
  return points;
}

async function advance(page, count = 1) {
  const tick = Number(await page.locator('#world').getAttribute('data-tick'));
  for (let i = 0; i < count; i++) await page.getByRole('button', { name: '单步模拟', exact: true }).click();
  await expect(page.locator('#world')).toHaveAttribute('data-tick', String(tick + count));
  await expect(page.locator('#play-button')).toHaveAccessibleName('继续模拟');
}

async function drag(page, from, to, steps = 5) {
  const start = await position(page, ...from), end = await position(page, ...to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps });
  await page.mouse.up();
}

async function expectCanvasSize(page, size) {
  await expect(page.getByRole('combobox', { name: '画布尺寸', exact: true })).toHaveValue(String(size));
  for (const dimension of ['width', 'height']) {
    await expect(page.locator('#world')).toHaveAttribute(dimension, String(size));
    await expect(page.locator('#overlay')).toHaveAttribute(dimension, String(size * 2));
  }
  const world = await page.locator('#world').boundingBox(), overlay = await page.locator('#overlay').boundingBox();
  for (const dimension of ['x', 'y', 'width', 'height']) expect(Math.abs(world[dimension] - overlay[dimension])).toBeLessThanOrEqual(1);
}

const empty = [245, 238, 235, 255];
const legacyMaterials = [
  [1, '墙', 'solid'], [2, '沙子', 'solid'], [3, '水', 'liquid'], [4, '气体', 'energy'],
  [5, '复制器', 'special'], [6, '火', 'energy'], [7, '木头', 'solid'], [8, '熔岩', 'liquid'],
  [9, '冰', 'solid'], [11, '植物', 'life'], [12, '酸液', 'liquid'], [13, '石头', 'solid'],
  [14, '粉尘', 'energy'], [15, '螨虫', 'life'], [16, '油', 'liquid'], [17, '火箭', 'special'],
  [18, '真菌', 'life'], [19, '树种子', 'life'], [20, '蒸汽', 'energy'], [21, '黑曜石', 'solid'],
  [22, '草种子', 'life'], [23, '花种子', 'life'], [24, '草', 'life'], [25, '花', 'life'],
];
const ecologyMaterials = [
  [26, '湿度', 'energy'], [27, '糖', 'solid'], [28, '氮', 'solid'], [29, '泥土', 'solid'],
  [30, '海带', 'life'], [31, '藤蔓', 'life'], [32, '菌丝', 'life'], [33, '泡泡帽', 'life'],
  [34, '蠕虫', 'life'], [35, '蚂蚁', 'life'], [36, '蜗牛', 'life'], [37, '虾', 'life'],
  [38, '珊瑚', 'life'],
];
const ecologyFilters = [
  ['nutrient', '营养成分', [26, 27, 28]],
  ['substrate', '基质', [29, 13, 3]],
  ['plant', '植物', [19, 22, 23, 24, 25, 11, 30, 31, 38]],
  ['fungus', '真菌', [18, 32, 33]],
  ['animal', '动物', [15, 34, 35, 36, 37]],
];

test('defaults to a blank world, names the preset menu and places brush settings left of the canvas', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#play-button')).toHaveAccessibleName('暂停模拟');
  await expect(page.locator('#particle-count')).toHaveText('0 粒子');
  await expect(page.locator('#scene-menu > summary')).toContainText('预设场景');
  await expect(page.locator('#scene-label')).toHaveText('空白世界');
  const brush = await page.locator('.brush-panel').boundingBox();
  const sandbox = await page.locator('.sandbox').boundingBox();
  const materials = await page.locator('.control-panel').boundingBox();
  expect(brush.x + brush.width).toBeLessThanOrEqual(sandbox.x + 1);
  expect(materials.x).toBeGreaterThanOrEqual(sandbox.x + sandbox.width - 1);
  await expect(page.locator('.brush-panel #canvas-size')).toHaveCount(1);
  await expect(page.locator('.control-panel #canvas-size')).toHaveCount(0);
  const menu = page.locator('details#scene-menu');
  await menu.locator('summary').click();
  expect(await menu.locator('[data-preset]').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label'))))
    .toEqual(['载入浮岛花园', '载入熔岩海岸', '载入一场小烟火', '载入海底世界', '载入蘑菇林地', '载入蚁丘农场', '载入空白世界']);
  await menu.locator('summary').click();
  await expect(page.locator('#particle-count')).toHaveText('0 粒子');
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileSandbox = await page.locator('.sandbox').boundingBox();
  const mobileMaterials = await page.locator('.control-panel').boundingBox();
  const mobileBrush = await page.locator('.brush-panel').boundingBox();
  expect(mobileMaterials.y).toBeGreaterThanOrEqual(mobileSandbox.y + mobileSandbox.height - 1);
  expect(mobileBrush.y).toBeGreaterThanOrEqual(mobileMaterials.y + mobileMaterials.height - 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('live garden animates, renders all materials, pauses and steps without console errors', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#particle-count')).toHaveText('0 粒子');
  await selectPreset(page, '浮岛花园');
  await expect(page.locator('[data-material]')).toHaveCount(37);
  await expect.poll(async () => Number(await page.locator('#world').getAttribute('data-tick'))).toBeGreaterThan(15);
  await page.getByRole('button', { name: '暂停模拟', exact: true }).click();
  const tick = Number(await page.locator('#world').getAttribute('data-tick'));
  await page.getByRole('button', { name: '单步模拟', exact: true }).click();
  await expect(page.locator('#world')).toHaveAttribute('data-tick', String(tick + 1));
  await expect(page.locator('#play-button')).toHaveAccessibleName('继续模拟');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('desktop.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('painting, right-click erasing, undo and redo change actual canvas pixels', async ({ page }) => {
  await blank(page);
  await dot(page, 80, 80);
  expect(await pixel(page, 80, 80)).not.toEqual(empty);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  expect(await pixel(page, 80, 80)).toEqual(empty);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  expect(await pixel(page, 80, 80)).not.toEqual(empty);
  await dot(page, 80, 80, { button: 'right' });
  expect(await pixel(page, 80, 80)).toEqual(empty);
});

test('sand actually falls while walls remain in place', async ({ page }) => {
  await blank(page);
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  await dot(page, 80, 80);
  await page.locator('[data-material="1"]').click();
  await dot(page, 100, 80);
  await page.getByRole('button', { name: '单步模拟', exact: true }).click();
  expect(await pixel(page, 80, 80)).toEqual(empty);
  expect(await pixel(page, 80, 81)).not.toEqual(empty);
  expect(await pixel(page, 100, 80)).not.toEqual(empty);
});

test('mirrored lines, material filters, eyedropper, brush and grid work', async ({ page }) => {
  await blank(page);
  await page.locator('#material-filter').selectOption('liquid');
  await expect(page.locator('[data-material]:visible')).toHaveCount(4);
  await page.locator('#material-filter').selectOption('all');
  await expect(page.locator('[data-material]:visible')).toHaveCount(37);
  await page.locator('[data-material="1"]').click();
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  await page.locator('#mirror-button').click();
  await page.getByRole('button', { name: '直线', exact: true }).click();
  const start = await position(page, 30, 60), end = await position(page, 70, 60);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
  expect(await pixel(page, 50, 60)).toEqual(empty);
  await page.mouse.up();
  expect(await pixel(page, 50, 60)).not.toEqual(empty);
  expect(await pixel(page, 249, 60)).not.toEqual(empty);
  await page.getByRole('button', { name: '吸管', exact: true }).click();
  await dot(page, 50, 60);
  await expect(page.locator('[data-material="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-material][aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator('[data-tool="brush"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#grid-button').click();
  await expect(page.locator('#grid-button')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#brush-size').fill('19');
  await expect(page.locator('#brush-value')).toHaveText('19 px');
});

test('wind drag displaces particles and speed control remains usable', async ({ page }) => {
  await blank(page);
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  await dot(page, 100, 100);
  await page.getByRole('button', { name: '风力', exact: true }).click();
  const start = await position(page, 90, 100), end = await position(page, 115, 100);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 20 });
  await page.mouse.up();
  expect(await pixel(page, 100, 100)).toEqual(empty);
  await expect(page.locator('#particle-count')).toHaveText('1 粒子');
  await page.locator('#speed').selectOption('2');
  await expect(page.locator('#speed')).toHaveValue('2');
});

test('gravity and rewind affect simulation state, not only labels', async ({ page }) => {
  await blank(page);
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  await dot(page, 180, 80);
  await page.locator('#gravity-button').click();
  await expect(page.locator('#gravity-value')).toHaveText('向左');
  await page.getByRole('button', { name: '单步模拟', exact: true }).click();
  expect(await pixel(page, 179, 80)).not.toEqual(empty);
  expect(await pixel(page, 180, 80)).toEqual(empty);
  await page.getByRole('button', { name: '继续模拟', exact: true }).click();
  await expect.poll(async () => Number(await page.locator('#world').getAttribute('data-tick'))).toBeGreaterThan(25);
  await page.getByRole('button', { name: '暂停模拟', exact: true }).click();
  const tick = Number(await page.locator('#world').getAttribute('data-tick'));
  await page.locator('#rewind-button').click();
  expect(Number(await page.locator('#world').getAttribute('data-tick'))).toBeLessThan(tick);
  await expect(page.getByRole('button', { name: '继续模拟', exact: true })).toBeVisible();
});

test('local storage persists through reload and JSON export/import round-trips', async ({ page }) => {
  await blank(page);
  await dot(page, 66, 77);
  const expectedPixel = await pixel(page, 66, 77);
  await openFileAction(page, 'save-button');
  await page.locator('#save-local').click();
  await page.reload();
  await openFileAction(page, 'load-button');
  await page.locator('#load-local').click();
  expect(await pixel(page, 66, 77)).toEqual(expectedPixel);
  await expect(page.getByRole('button', { name: '继续模拟', exact: true })).toBeVisible();
  await openFileAction(page, 'save-button');
  const pendingDownload = page.waitForEvent('download');
  await page.locator('#export-world').click();
  const exported = await pendingDownload;
  const filepath = await exported.path();
  expect(exported.suggestedFilename()).toMatch(/\.json$/);
  await page.locator('#close-dialog').click();
  await dot(page, 66, 77, { button: 'right' });
  expect(await pixel(page, 66, 77)).toEqual(empty);
  await openFileAction(page, 'load-button');
  await page.locator('#import-file').setInputFiles(filepath);
  await expect(page.locator('#app-dialog')).not.toBeVisible();
  expect(await pixel(page, 66, 77)).toEqual(expectedPixel);
});

test('bad imports preserve live world and PNG export produces a real image', async ({ page }) => {
  await blank(page);
  await dot(page, 60, 70);
  const before = await pixel(page, 60, 70);
  await openFileAction(page, 'load-button');
  await expect(page.locator('#load-local')).toBeDisabled();
  await page.locator('#import-file').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"bad"}') });
  await expect(page.locator('#toast')).toContainText('不是有效');
  expect(await pixel(page, 60, 70)).toEqual(before);
  await page.locator('#close-dialog').click();
  const pendingDownload = page.waitForEvent('download');
  await openFileAction(page, 'capture-button');
  const downloaded = await pendingDownload;
  expect(downloaded.suggestedFilename()).toBe('shajie-lab.png');
  const png = await downloadBuffer(downloaded);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(1200);
});

test('clear confirmation cancels safely, presets and keyboard controls work', async ({ page }) => {
  await blank(page);
  await dot(page, 60, 60);
  await openFileAction(page, 'clear-button');
  await page.locator('#cancel-action').click();
  expect(await pixel(page, 60, 60)).not.toEqual(empty);
  await openFileAction(page, 'clear-button');
  await page.locator('#confirm-action').click();
  expect(await pixel(page, 60, 60)).toEqual(empty);
  for (const name of ['熔岩海岸', '一场小烟火', '浮岛花园']) {
    await selectPreset(page, name);
    await expect(page.locator('#particle-count')).not.toHaveText('0 粒子');
  }
  await page.locator('#world').focus();
  await page.keyboard.press('m');
  await expect(page.locator('#mirror-button')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('e');
  await expect(page.locator('[data-tool="eraser"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('?');
  await expect(page.getByRole('heading', { name: '帮助', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#app-dialog')).not.toBeVisible();
  await page.locator('#expand-button').click();
  await expect(page.locator('.sandbox')).toHaveClass(/expanded/);
  await page.keyboard.press('Escape');
  await expect(page.locator('.sandbox')).not.toHaveClass(/expanded/);
});

test('ecology presets fill real material scenes and scale to 450', async ({ page }) => {
  test.setTimeout(60_000);
  await blank(page);
  await page.locator('#canvas-size').selectOption('450');
  for (const [name, species] of [['海底世界', [3, 30, 37, 38]], ['蘑菇林地', [29, 33, 32]], ['蚁丘农场', [29, 35, 34]]]) {
    await selectPreset(page, name);
    await expectCanvasSize(page, 450);
    const state = await exportState(page);
    for (const id of species) expect(speciesPoints(state, id).length).toBeGreaterThan(0);
    expect(state.cells.filter(Boolean).length).toBeGreaterThan(1000);
  }
  await selectPreset(page, '空白世界');
  await page.locator('#canvas-size').selectOption('300');
  await selectPreset(page, '蘑菇林地');
  await page.screenshot({ path: test.info().outputPath('preset-grove-desktop.png'), fullPage: true });
});

test('320px phone, tablet and laptop keep all toolbar controls inside the workspace', async ({ page }) => {
  await page.goto('/');
  await page.locator('#play-button').click();
  const toolbarControls = '.canvas-toolbar :is(button, select, input, summary), .playback-bar :is(button, select, input, summary)';
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expectControlsFit(page, toolbarControls, '.sandbox');
    await expectControlsFit(page, '.brush-panel :is(button, select, input, summary)', '.brush-panel');
    await expectControlsFit(page, '.control-panel :is(button, select, input, summary)', '.control-panel');
    await expectControlsFit(page, '.brush-panel select#canvas-size', '.brush-panel');
    await expect(page.locator('[data-material]:visible')).toHaveCount(37);
    for (const name of ['树种子', '黑曜石', '草种子', '花种子', '草', '花']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expectControlsFit(page, '.header-actions > button, .header-actions > details > summary', 'body');
    await expect(page.locator('.playback-bar #expand-button')).toBeVisible();
    for (const id of ['scene-menu', 'file-menu', 'stats-menu']) {
      await page.locator(`#${id} > summary`).click();
      await expect(page.locator(`#${id}`)).toHaveAttribute('open', '');
      await expectControlsFit(page, `#${id} .menu-panel, #${id} .menu-panel :is(button, output)`, 'body');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.locator(`#${id} > summary`).click();
    }
    await selectPreset(page, '空白世界');
    await expect(page.locator('#particle-count')).toHaveText('0 粒子');
    await openFileAction(page, 'load-button');
    await expect(page.locator('#app-dialog')).toBeVisible();
    await expectControlsFit(page, '#app-dialog button', '#app-dialog');
    await page.locator('#close-dialog').click();
    await page.locator('#expand-button').click();
    await expect(page.locator('#expand-button')).toHaveAttribute('aria-pressed', 'true');
    await expectControlsFit(page, toolbarControls, '.sandbox');
    await page.locator('#expand-button').click();
    await expect(page.locator('#expand-button')).toHaveAttribute('aria-pressed', 'false');
  }
});

test('mobile touch painting, edge strokes and layout have no horizontal overflow', async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('button', { name: '暂停模拟', exact: true }).click();
  await selectPreset(page, '浮岛花园', 'tap');
  await page.screenshot({ path: testInfo.outputPath('mobile.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await selectPreset(page, '空白世界', 'tap');
  await page.locator('#world').scrollIntoViewIfNeeded();
  const tap = await position(page, 120, 70);
  await page.touchscreen.tap(tap.x, tap.y);
  expect(await pixel(page, 120, 70)).not.toEqual(empty);
  const edge = await position(page, 0, 0);
  await page.touchscreen.tap(edge.x, edge.y);
  expect(await pixel(page, 0, 0)).not.toEqual(empty);
  const painted = await pixel(page, 120, 70), paintedEdge = await pixel(page, 0, 0);
  await openFileAction(page, 'save-button', 'tap');
  await page.locator('#save-local').tap();
  await openFileAction(page, 'clear-button', 'tap');
  await page.locator('#cancel-action').tap();
  expect(await pixel(page, 120, 70)).toEqual(painted);
  await openFileAction(page, 'clear-button', 'tap');
  await page.locator('#confirm-action').tap();
  expect(await pixel(page, 120, 70)).toEqual(empty);
  expect(await pixel(page, 0, 0)).toEqual(empty);
  await openFileAction(page, 'load-button', 'tap');
  await page.locator('#load-local').tap();
  expect(await pixel(page, 120, 70)).toEqual(painted);
  expect(await pixel(page, 0, 0)).toEqual(paintedEdge);
  const pendingDownload = page.waitForEvent('download');
  await openFileAction(page, 'capture-button', 'tap');
  expect((await pendingDownload).suggestedFilename()).toBe('shajie-lab.png');
  await page.getByRole('button', { name: '橡皮', exact: true }).tap();
  await page.locator('#world').scrollIntoViewIfNeeded();
  const erase = await position(page, 120, 70);
  await page.touchscreen.tap(erase.x, erase.y);
  expect(await pixel(page, 120, 70)).toEqual(empty);
  expect(errors).toEqual([]);
  await context.close();
});

test('native menus support Enter and Space, and Escape restores summary focus', async ({ page }) => {
  await blank(page);
  const tick = await page.locator('#world').getAttribute('data-tick');
  for (const [id, content] of [['scene-menu', '[data-preset]'], ['file-menu', '#save-button'], ['stats-menu', '#particle-count']]) {
    const menu = page.locator(`details#${id}`), summary = menu.locator('summary');
    for (const key of ['Enter', 'Space']) {
      await summary.focus();
      await summary.press(key);
      await expect(menu).toHaveAttribute('open', '');
      await expect(page.locator('[data-menu][open]')).toHaveCount(1);
      await expect(menu.locator(content).first()).toBeVisible();
      await summary.press(key);
      await expect(menu).not.toHaveAttribute('open', '');
      await expect(menu.locator(content).first()).not.toBeVisible();
      await summary.press(key);
      await expect(menu).toHaveAttribute('open', '');
      if (id !== 'stats-menu') await menu.locator('button').first().focus();
      await page.keyboard.press('Escape');
      await expect(page.locator('[data-menu][open]')).toHaveCount(0);
      await expect(summary).toBeFocused();
      await expect(page.locator('#play-button')).toHaveAccessibleName('继续模拟');
      await expect(page.locator('#world')).toHaveAttribute('data-tick', tick);
    }
  }
  expect(await pixel(page, 150, 120)).toEqual(empty);
  await expect(page.locator('#particle-count')).toHaveText('0 粒子');
});

test('only one native menu opens at a time and outside clicks close every menu', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-menu][open]')).toHaveCount(0);
  for (const id of ['scene-menu', 'file-menu', 'stats-menu', 'scene-menu']) {
    await page.locator(`#${id} > summary`).click();
    await expect(page.locator(`#${id}`)).toHaveAttribute('open', '');
    await expect(page.locator('[data-menu][open]')).toHaveCount(1);
  }
  await page.getByRole('heading', { name: '沙界', exact: true }).click();
  await expect(page.locator('[data-menu][open]')).toHaveCount(0);
  for (const id of ['scene-menu', 'file-menu', 'stats-menu']) {
    await page.locator(`#${id} > summary`).click();
    await expect(page.locator(`#${id}`)).toHaveAttribute('open', '');
    await page.getByRole('heading', { name: '沙界', exact: true }).click();
    await expect(page.locator('[data-menu][open]')).toHaveCount(0);
    await expect(page.locator(`#${id} .menu-panel`)).not.toBeVisible();
  }
});

test('compact UI keeps native accessible controls, material descriptions and help attribution', async ({ page }) => {
  await blank(page);
  await expect(page.locator('.hero, #hero, .intro, #intro, .site-footer, .marketing-footer, footer')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('沙界');
  await expect(page.getByRole('navigation', { name: '工作台菜单' })).toBeVisible();
  for (const [id, name] of [['scene-menu', '选择预设场景'], ['file-menu', '文件'], ['stats-menu', '状态'], ['material-details', '材料特性']]) {
    await expect(page.locator(`details#${id} > summary`)).toHaveAccessibleName(name);
    await expect(page.locator(`details#${id}`)).not.toHaveAttribute('open', '');
  }
  await expect(page.getByRole('combobox', { name: '材料分类', exact: true })).toHaveAttribute('id', 'material-filter');
  await expect(page.getByRole('combobox', { name: '模拟速度', exact: true })).toHaveAttribute('id', 'speed');
  await expect(page.getByRole('combobox', { name: '画布尺寸', exact: true })).toHaveAttribute('id', 'canvas-size');
  await expect(page.locator('.brush-panel select#canvas-size')).toHaveCount(1);
  expect(await page.locator('#canvas-size option').evaluateAll(options => options.map(option => option.value))).toEqual(['300', '450', '600']);
  await expect(page.getByRole('slider', { name: '笔刷大小', exact: true })).toHaveValue('7');
  for (const button of await page.locator('.canvas-toolbar button, .playback-bar button, .drawing-controls button').all()) {
    await expect(button).toHaveAccessibleName(/\S/);
  }
  await expect(page.locator('[data-material="2"]')).toHaveAttribute('aria-pressed', 'true');
  const description = page.locator('#material-details #material-description');
  await expect(description).not.toBeVisible();
  await page.locator('#material-details > summary').press('Enter');
  await expect(description).toBeVisible();
  await expect(description).toHaveText('细小的沙粒向下坠落，堆成沙丘，也会沉入水底。');
  await page.getByRole('button', { name: '墙', exact: true }).click();
  await expect(page.locator('[data-material="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-material][aria-pressed="true"]')).toHaveCount(1);
  await expect(description).toHaveText('不受重力和酸液影响的边界，用来建造容器与地形。');
  await page.locator('#material-details > summary').press('Space');
  await expect(description).not.toBeVisible();
  await page.locator('#material-details > summary').press('Space');
  await expect(description).toBeVisible();
  await expect(page.locator('#play-button')).toHaveAccessibleName('继续模拟');
  await page.getByRole('button', { name: '帮助', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '帮助', exact: true })).toBeVisible();
  const about = page.locator('#app-dialog details#help-about');
  await expect(about).not.toHaveAttribute('open', '');
  await expect(about.locator('summary')).toHaveAccessibleName(/\S/);
  const attribution = about.locator('a[href="https://github.com/MaxBittker/sandspiel"]');
  await expect(attribution).not.toBeVisible();
  await about.locator('summary').press('Enter');
  await expect(about).toHaveAttribute('open', '');
  await expect(about).toContainText('Max Bittker');
  await expect(about).toContainText('MIT');
  await expect(attribution).toBeVisible();
  await expect(attribution).toHaveAccessibleName(/Sandspiel/i);
  await page.keyboard.press('Escape');
  await expect(page.locator('#app-dialog')).not.toBeVisible();
  await expect(page.locator('#help-button')).toBeFocused();
});

test('pre-existing v1 browser saves and JSON files retain their exported data', async ({ page }) => {
  const key = 'sandspiel-lab:world:v1';
  // Fixed v1 payload, independent of the current serializer or engine internals.
  const legacy = {
    format: 'sandspiel-lab', version: 1, width: 300, height: 300,
    cells: Array(90000).fill(0), life: Array(90000).fill(0), aux: Array(90000).fill(0),
    tick: 42, seed: 123456789, gravity: 1,
  };
  legacy.cells[77 * 300 + 66] = 1;
  legacy.cells[80 * 300 + 180] = 2;
  legacy.life[80 * 300 + 180] = 321;
  legacy.cells[110 * 300 + 90] = 5;
  legacy.aux[110 * 300 + 90] = 3;
  const saved = { savedAt: 1700000000000, sceneName: '旧版世界', state: JSON.stringify(legacy) };
  await page.addInitScript(({ key, saved }) => localStorage.setItem(key, JSON.stringify(saved)), { key, saved });
  await page.goto('/');
  await openFileAction(page, 'load-button');
  await expect(page.locator('#load-local')).toBeEnabled();
  await page.locator('#load-local').click();
  await expect(page.locator('#play-button')).toHaveAccessibleName('继续模拟');
  await expect(page.locator('#particle-count')).toHaveText('3 粒子');
  await expect(page.locator('#gravity-value')).toHaveText('向左');
  await expect(page.locator('#world')).toHaveAttribute('data-tick', '42');
  const points = [[66, 77], [180, 80], [90, 110]];
  const pixels = await Promise.all(points.map(([x, y]) => pixel(page, x, y)));
  for (const value of pixels) expect(value).not.toEqual(empty);
  await openFileAction(page, 'clear-button');
  await page.locator('#confirm-action').click();
  for (const [x, y] of points) expect(await pixel(page, x, y)).toEqual(empty);
  await openFileAction(page, 'load-button');
  await page.locator('#import-file').setInputFiles({ name: 'legacy-v1.json', mimeType: 'application/json', buffer: Buffer.from(saved.state) });
  await expect(page.locator('#app-dialog')).not.toBeVisible();
  expect(await Promise.all(points.map(([x, y]) => pixel(page, x, y)))).toEqual(pixels);
  await expect(page.locator('#particle-count')).toHaveText('3 粒子');
  await openFileAction(page, 'save-button');
  const pendingDownload = page.waitForEvent('download');
  await page.locator('#export-world').click();
  expect(JSON.parse((await downloadBuffer(await pendingDownload)).toString())).toEqual(legacy);
  await page.locator('#save-local').click();
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  expect(stored).toEqual({ savedAt: expect.any(Number), sceneName: expect.any(String), state: expect.any(String) });
  expect(JSON.parse(stored.state)).toEqual(legacy);
});

test('painted tree, grass and flower seeds grow distinct, static and burnable vegetation', async ({ page }, testInfo) => {
  await blank(page);
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  await page.getByRole('button', { name: '直线', exact: true }).click();
  await page.getByRole('button', { name: '墙', exact: true }).click();
  await drag(page, [0, 221], [299, 221]);
  await page.getByRole('button', { name: '沙子', exact: true }).click();
  await drag(page, [0, 220], [299, 220]);
  await page.getByRole('button', { name: '画笔', exact: true }).click();
  // This one-cell water pocket cannot drain; its neighboring seed has the same soil.
  await page.getByRole('button', { name: '墙', exact: true }).click();
  await dot(page, 268, 219);
  await page.getByRole('button', { name: '水', exact: true }).click();
  await dot(page, 269, 219);
  for (const [name, id, x] of [['树种子', 19, 60], ['草种子', 22, 140], ['花种子', 23, 210], ['草种子', 22, 270]]) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator(`[data-material="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
    await dot(page, x, 219);
  }
  const planted = await exportState(page);
  expect([60, 140, 210, 270].map(x => speciesAt(planted, x, 219))).toEqual([19, 22, 23, 22]);
  await advance(page, 18);
  const watered = await exportState(page);
  expect(speciesAt(watered, 270, 219)).toBe(24);
  expect([60, 140, 210].map(x => speciesAt(watered, x, 219))).toEqual([19, 22, 23]);
  await advance(page, 17);
  const grown = await exportState(page);
  expect([60, 140, 210].map(x => speciesAt(grown, x, 219))).toEqual([7, 24, 24]);
  const wood = speciesPoints(grown, 7, 20, 100), leaves = speciesPoints(grown, 11, 20, 100);
  expect(wood.length).toBeGreaterThan(5);
  expect(wood.some(([x, y]) => x !== 60 && y < 219)).toBe(true);
  expect(leaves.length).toBeGreaterThan(5);
  const grass = speciesPoints(grown, 24, 120, 160), petals = speciesPoints(grown, 25, 185, 235);
  expect(grass.length).toBeGreaterThan(1);
  expect(grass.some(([x, y]) => x !== 140 && y < 219)).toBe(true);
  expect(petals.length).toBeGreaterThan(2);
  expect(petals.some(([x, y]) => x !== 210 && y < 219)).toBe(true);
  for (const x of [140, 210]) {
    const [r, g, b, alpha] = await pixel(page, x, 219);
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
    expect(alpha).toBe(255);
  }
  const petalColors = await Promise.all(petals.map(([x, y]) => pixel(page, x, y)));
  expect(petalColors.some(([r, g, b]) => r > g || b > g)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('grown-plants.png'), fullPage: true });
  await advance(page, 3);
  const settled = await exportState(page);
  expect(speciesPoints(settled, 24, 120, 160)).toEqual(grass);
  expect(speciesPoints(settled, 24, 185, 235)).toEqual(speciesPoints(grown, 24, 185, 235));
  expect(speciesPoints(settled, 25, 185, 235)).toEqual(petals);
  for (const [name, x] of [['草', 25], ['花', 35]]) {
    await page.getByRole('button', { name, exact: true }).click();
    await dot(page, x, 180);
  }
  const direct = await exportState(page);
  expect(speciesAt(direct, 25, 180)).toBe(24);
  expect(speciesAt(direct, 35, 180)).toBe(25);
  // Ignite an exposed edge of each newly grown species, without replacing it.
  const targets = [];
  for (const [species, points] of [[24, grass], [25, petals]]) {
    const target = points.flatMap(([x, y]) => [[0, -1], [1, 0], [-1, 0], [0, 1]]
      .filter(([dx, dy]) => speciesAt(settled, x + dx, y + dy) === 0)
      .map(([dx, dy]) => ({ x, y, fireX: x + dx, fireY: y + dy, species })))[0];
    expect(target).toBeDefined();
    targets.push(target);
  }
  await page.getByRole('button', { name: '火', exact: true }).click();
  for (const target of targets) await dot(page, target.fireX, target.fireY);
  await advance(page);
  const burning = await exportState(page);
  for (const { x, y, species } of targets) {
    expect(speciesAt(burning, x, y)).toBe(species);
    expect(burning.life[y * burning.width + x]).toBeGreaterThan(0);
  }
});

test('one paused step turns adjacent water and lava into steam and dark static obsidian', async ({ page }) => {
  await blank(page);
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  for (const [name, x] of [['水', 120], ['熔岩', 121], ['黑曜石', 180]]) {
    await page.getByRole('button', { name, exact: true }).click();
    await dot(page, x, 120);
  }
  const before = await exportState(page);
  expect([120, 121, 180].map(x => speciesAt(before, x, 120))).toEqual([3, 8, 21]);
  await advance(page);
  const reacted = await exportState(page);
  expect([120, 121, 180].map(x => speciesAt(reacted, x, 120))).toEqual([20, 21, 21]);
  const dark = await pixel(page, 121, 120);
  expect(dark[3]).toBe(255);
  expect(Math.max(...dark.slice(0, 3))).toBeLessThan(110);
  await advance(page, 3);
  const settled = await exportState(page);
  expect(speciesAt(settled, 121, 120)).toBe(21);
  expect(speciesAt(settled, 180, 120)).toBe(21);
  expect(await pixel(page, 121, 120)).toEqual(dark);
});

test('all ecology materials paint their exact IDs while native taxonomy and legacy filters remain independent', async ({ page }) => {
  await blank(page);
  const palette = [...legacyMaterials, ...ecologyMaterials];
  const visibleIds = () => page.locator('[data-material]:visible').evaluateAll(buttons =>
    buttons.map(button => Number(button.dataset.material)).sort((a, b) => a - b));
  expect(await visibleIds()).toEqual(palette.map(([id]) => id));
  for (const [id, name, group] of palette) {
    const button = page.getByRole('button', { name, exact: true });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('data-material', String(id));
    await expect(button).toHaveAttribute('data-group', group);
  }
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  const tick = await page.locator('#world').getAttribute('data-tick');
  for (const [index, [id, name]] of ecologyMaterials.entries()) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator(`[data-material="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-material][aria-pressed="true"]')).toHaveCount(1);
    await page.locator('#world').scrollIntoViewIfNeeded();
    await dot(page, 30 + index * 20, 100);
    expect(await pixel(page, 30 + index * 20, 100)).not.toEqual(empty);
  }
  const painted = await exportState(page);
  expect(ecologyMaterials.map((_, index) => speciesAt(painted, 30 + index * 20, 100)))
    .toEqual(ecologyMaterials.map(([id]) => id));
  expect(painted.cells.filter(Boolean)).toHaveLength(13);
  await expect(page.locator('#world')).toHaveAttribute('data-tick', tick);
  await expect(page.locator('#play-button')).toHaveAccessibleName('继续模拟');
  const filter = page.locator('select#material-filter');
  const legacyGroups = ['solid', 'liquid', 'life', 'energy', 'special'];
  expect(await filter.locator('option').evaluateAll(options => options.map(option => option.value).sort()))
    .toEqual(['all', ...legacyGroups, ...ecologyFilters.map(([value]) => value)].sort());
  for (const [value, label, ids] of ecologyFilters) {
    await expect(filter.locator(`option[value="${value}"]`)).toHaveText(label);
    await filter.selectOption({ label });
    expect(await visibleIds()).toEqual([...ids].sort((a, b) => a - b));
    for (const id of ids) {
      await expect(page.locator(`[data-material="${id}"]`)).toHaveAttribute('data-ecology', value);
      await expect(page.locator(`[data-material="${id}"]`)).toHaveAttribute('data-group', palette.find(([type]) => type === id)[2]);
    }
    await filter.selectOption('all');
    expect(await visibleIds()).toEqual(palette.map(([id]) => id));
  }
  for (const group of legacyGroups) {
    await filter.selectOption(group);
    expect(await visibleIds()).toEqual(palette.filter(([, , value]) => value === group).map(([id]) => id));
    if (group === 'liquid') await expect(page.locator('[data-material]:visible')).toHaveCount(4);
    await filter.selectOption('all');
    await expect(page.locator('[data-material]:visible')).toHaveCount(37);
  }
  expect(await exportState(page)).toEqual(painted);
});

test('kelp, shrimp and coral can be painted directly into water with mirror and undo while solid walls stay intact', async ({ page }) => {
  await blank(page);
  const entries = [];
  for (let y = 100; y <= 120; y++) {
    for (let x = 40; x <= 259; x++) entries.push([x, y, y === 120 ? 1 : 3]);
  }
  const pond = fixture(300, entries);
  await importState(page, pond);
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  await page.locator('#mirror-button').click();
  for (const [id, name, x] of [[30, '海带', 60], [37, '虾', 80], [38, '珊瑚', 100]]) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.locator('#world').scrollIntoViewIfNeeded();
    await dot(page, x, 110);
    const painted = await exportState(page);
    for (const px of [x, 299 - x]) expect(speciesAt(painted, px, 110)).toBe(id);
    await dot(page, x, 120);
    const blocked = await exportState(page);
    for (const px of [x, 299 - x]) expect(speciesAt(blocked, px, 120)).toBe(1);
    expect(speciesPoints(blocked, id)).toHaveLength(2);
  }
  await page.getByRole('button', { name: '沙子', exact: true }).click();
  await page.locator('#world').scrollIntoViewIfNeeded();
  await dot(page, 120, 110);
  expect(speciesAt(await exportState(page), 120, 110)).toBe(3);
  await page.getByRole('button', { name: '海带', exact: true }).click();
  await page.locator('#world').scrollIntoViewIfNeeded();
  const before = await exportState(page);
  await dot(page, 140, 110);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  expect(await exportState(page)).toEqual(before);
});

test('hovering a canvas cell shows its material name and hides over empty space', async ({ page }) => {
  await blank(page);
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  await page.getByRole('button', { name: '珊瑚', exact: true }).click();
  await page.locator('#world').scrollIntoViewIfNeeded();
  await dot(page, 80, 80);
  const tooltip = page.locator('#material-tooltip');
  const coral = await position(page, 80, 80);
  await page.mouse.move(coral.x, coral.y);
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveText('珊瑚');
  const wrap = await page.locator('.canvas-wrap').boundingBox();
  const tip = await tooltip.boundingBox();
  expect(tip.x).toBeGreaterThanOrEqual(wrap.x - 1);
  expect(tip.x + tip.width).toBeLessThanOrEqual(wrap.x + wrap.width + 1);
  const emptySpot = await position(page, 30, 30);
  await page.mouse.move(emptySpot.x, emptySpot.y);
  await expect(tooltip).toBeHidden();
  await page.mouse.click(coral.x, coral.y);
  await expect(tooltip).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(tooltip).toBeHidden();
  await page.getByRole('button', { name: '7 像素笔刷', exact: true }).click();
  await page.getByRole('button', { name: '沙子', exact: true }).click();
  const center = await position(page, 150, 120);
  await page.mouse.click(center.x, center.y);
  await page.mouse.move(5, 5);
  await page.locator('#world').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveText('沙子');
  await expect(page.locator('#pointer-readout')).toContainText('沙子');
});

test('kelp, climbing vines and rounded mushroom caps grow in their habitats without crossing solid boundaries', async ({ page }) => {
  test.setTimeout(60_000);
  await blank(page);
  const entries = [];
  for (let y = 170; y <= 230; y++) {
    for (let x = 25; x <= 95; x++) entries.push([x, y, x === 25 || x === 95 || y === 230 ? 1 : 3]);
  }
  for (const x of [40, 55, 70, 85]) entries.push([x, 229, 30]);
  for (let y = 185; y <= 230; y++) entries.push([130, y, 1], [150, y, 1]);
  entries.push([131, 229, 31], [151, 229, 31]);
  for (let x = 190; x <= 270; x++) entries.push([x, 231, 1], [x, 230, 29, 240]);
  for (const x of [205, 230, 255]) entries.push([x, 229, 33]);
  entries.push([110, 140, 30], [170, 140, 31], [275, 140, 33]);
  const planted = fixture(300, entries);
  await importState(page, planted);
  await advance(page, 120);
  const grown = await exportState(page);
  expect(speciesPoints(grown, 30, 26, 94).length).toBeGreaterThan(4);
  expect(speciesPoints(grown, 31, 129, 155).length).toBeGreaterThan(2);
  const caps = speciesPoints(grown, 33, 190, 270);
  expect(caps.length).toBeGreaterThan(30);
  for (const [x, y] of caps) {
    expect(y).toBeLessThan(229);
    expect(grown.aux[y * 300 + x]).toBe(33);
  }
  for (const [x, y] of speciesPoints(planted, 1)) expect(speciesAt(grown, x, y)).toBe(1);
  for (const [x, y, id] of [[110, 140, 30], [170, 140, 31], [275, 140, 33]]) {
    expect(speciesAt(grown, x, y)).toBe(id);
    expect(speciesAt(grown, x, y - 1)).toBe(0);
  }
  await page.screenshot({ path: test.info().outputPath('ecology-habitats.png'), fullPage: true });
});

test('moisture hydrates soil, stores adjacent nutrients and visibly darkens the wet soil after a real step', async ({ page }) => {
  await blank(page);
  const entries = [];
  for (const [x, nutrient] of [[60, 27], [140, 28], [220, 0]]) {
    for (let dx = -2; dx <= 2; dx++) entries.push([x + dx, 221, 1]);
    for (let y = 218; y <= 220; y++) entries.push([x - 2, y, 1], [x + 2, y, 1]);
    entries.push([x, 220, 29]);
    if (nutrient) entries.push([x, 219, 26, 120], [x - 1, 220, nutrient]);
  }
  await importState(page, fixture(300, entries));
  const dryColors = await Promise.all([60, 140, 220].map(x => pixel(page, x, 220)));
  await advance(page);
  const hydrated = await exportState(page);
  for (const [index, [x, nutrient]] of [[60, 27], [140, 28]].entries()) {
    expect(speciesAt(hydrated, x, 220)).toBe(29);
    expect(hydrated.life[220 * 300 + x]).toBeGreaterThan(0);
    expect(hydrated.life[220 * 300 + x]).toBeLessThanOrEqual(240);
    expect(hydrated.aux[220 * 300 + x]).toBe(nutrient);
    expect(speciesPoints(hydrated, nutrient)).toHaveLength(0);
    const wetColor = await pixel(page, x, 220);
    expect(wetColor[3]).toBe(255);
    expect(wetColor.slice(0, 3).reduce((sum, value) => sum + value, 0))
      .toBeLessThan(dryColors[index].slice(0, 3).reduce((sum, value) => sum + value, 0));
  }
  expect(speciesPoints(hydrated, 26)).toHaveLength(0);
  expect(speciesAt(hydrated, 220, 220)).toBe(29);
  expect(hydrated.life[220 * 300 + 220]).toBe(0);
  expect(hydrated.aux[220 * 300 + 220]).toBe(0);
  expect(await pixel(page, 220, 220)).toEqual(dryColors[2]);
});

test('seeded mycelium spreads in wet soil over 80 real steps while the matching dry bed stays fixed', async ({ page }) => {
  test.setTimeout(60_000);
  await blank(page);
  const entries = [];
  for (const left of [45, 185]) {
    for (let y = 204; y <= 219; y++) {
      for (let x = left - 1; x <= left + 31; x++) {
        const boundary = y === 204 || y === 219 || x === left - 1 || x === left + 31;
        entries.push([x, y, boundary ? 1 : 29, !boundary && left === 45 ? 240 : 0]);
      }
    }
    for (const dx of [3, 8, 13, 18, 23, 28]) entries.push([left + dx, 210, 32]);
  }
  const planted = fixture(300, entries, { seed: 123456789 });
  await importState(page, planted);
  await advance(page, 80);
  const grown = await exportState(page);
  const wet = speciesPoints(grown, 32, 45, 75);
  expect(wet.length).toBeGreaterThan(speciesPoints(planted, 32, 45, 75).length);
  expect(speciesPoints(grown, 29, 45, 75).length).toBeLessThan(speciesPoints(planted, 29, 45, 75).length);
  expect(speciesPoints(grown, 32, 185, 215)).toEqual(speciesPoints(planted, 32, 185, 215));
  expect(speciesPoints(grown, 29, 185, 215)).toEqual(speciesPoints(planted, 29, 185, 215));
  for (const [x, y] of wet) expect(grown.life[y * grown.width + x]).toBe(0);
  const [x, y] = wet.find(([x, y]) => speciesAt(planted, x, y) !== 32);
  expect(await pixel(page, x, y)).not.toEqual(empty);
});

test('animals move through prepared soil, water and ground for 48 steps without losing populations, and ants eat sugar', async ({ page }) => {
  test.setTimeout(60_000);
  await blank(page);
  const entries = [];
  for (const [left, species, life] of [[30, 29, 240], [210, 3, 0]]) {
    for (let y = 179; y <= 210; y++) {
      for (let x = left - 1; x <= left + 40; x++) {
        const boundary = y === 179 || y === 210 || x === left - 1 || x === left + 40;
        entries.push([x, y, boundary ? 1 : species, boundary ? 0 : life]);
      }
    }
  }
  for (const floor of [199, 229]) {
    for (let y = floor - 2; y <= floor; y++) {
      for (let x = 89; x <= 140; x++) {
        if (y !== floor - 1 || x === 89 || x === 140) entries.push([x, y, 1]);
      }
    }
  }
  for (const x of [40, 50, 60]) entries.push([x, 192, 34]);
  for (const x of [220, 230, 240]) entries.push([x, 192, 37]);
  for (const x of [100, 112, 124]) entries.push([x, 198, 35], [x + 1, 198, 27], [x, 228, 36]);
  const prepared = fixture(300, entries, { seed: 123456789 });
  await importState(page, prepared);
  await advance(page, 3);
  const moving = await exportState(page);
  for (const species of [34, 35, 37]) {
    expect(speciesPoints(moving, species)).not.toEqual(speciesPoints(prepared, species));
  }
  expect(speciesPoints(moving, 27)).toHaveLength(0);
  await advance(page, 5);
  const crawling = await exportState(page);
  expect(speciesPoints(crawling, 36)).not.toEqual(speciesPoints(prepared, 36));
  await advance(page, 40);
  const settled = await exportState(page);
  expect(settled.tick).toBe(48);
  for (const state of [moving, crawling, settled]) {
    for (const species of [3, 29, 34, 35, 36, 37]) {
      expect(speciesPoints(state, species)).toHaveLength(speciesPoints(prepared, species).length);
    }
  }
  for (const [x, y] of speciesPoints(settled, 37)) expect(settled.life[y * settled.width + x]).toBe(0);
});

test('all new IDs and life/aux round-trip at 600 through paint undo, import undo and old 300 v1 files', async ({ page }) => {
  test.setTimeout(60_000);
  await blank(page);
  const legacy = fixture(300, legacyMaterials.map(([id], index) => [
    20 + index * 10, 80, id, id === 6 ? 30 : id === 20 ? 180 : 0, id === 5 ? 25 : 0,
  ]), { tick: 42, gravity: 1 });
  await importState(page, legacy);
  expect(await exportState(page)).toEqual(legacy);
  const entries = [
    [26, 120, 0], [27, 0, 0], [28, 0, 0], [29, 240, 27],
    [30, 0, 0], [31, 0, 0], [32, 0, 0], [33, 0, 33],
    [34, 0, 0], [35, 0, 0], [36, 0, 0], [37, 17, 0], [38, 0, 0],
  ].map(([id, life, aux], index) => [340 + index * 20, 420, id, life, aux]);
  entries.push([560, 440, 29], [570, 440, 29, 1, 28], [590, 440, 33]);
  const large = fixture(600, entries, { tick: 987, seed: 305419896, gravity: 3 });
  await importState(page, large);
  await expectCanvasSize(page, 600);
  const exported = await exportState(page);
  expect(exported).toEqual(large);
  for (const [id] of ecologyMaterials) expect(speciesPoints(exported, id).length).toBeGreaterThan(0);
  const soilColor = await pixel(page, 400, 420);
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  await page.locator('#world').scrollIntoViewIfNeeded();
  await dot(page, 400, 420, { button: 'right' });
  expect(await pixel(page, 400, 420)).toEqual(empty);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  expect(await exportState(page)).toEqual(large);
  expect(await pixel(page, 400, 420)).toEqual(soilColor);
  await importState(page, legacy);
  await expectCanvasSize(page, 300);
  expect(await exportState(page)).toEqual(legacy);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expectCanvasSize(page, 600);
  expect(await exportState(page)).toEqual(large);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expectCanvasSize(page, 300);
  expect(await exportState(page)).toEqual(legacy);
  await importState(page, exported);
  await expectCanvasSize(page, 600);
  expect(await exportState(page)).toEqual(large);
});

test('material disclosure preserves selection and filters while supporting keyboard, drawing and eyedropper when collapsed', async ({ page }) => {
  await blank(page);
  const panel = page.locator('#materials-panel'), summary = panel.locator(':scope > summary');
  await expect(panel).toHaveAttribute('open', '');
  await expect(summary).toHaveAccessibleName('材料 沙子');
  await page.locator('#material-filter').selectOption('liquid');
  await page.getByRole('button', { name: '水', exact: true }).click();
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  await page.locator('#material-details > summary').click();
  await summary.click();
  await expect(panel).not.toHaveAttribute('open', '');
  await expect(summary).toHaveAccessibleName('材料 水');
  await expect(page.locator('#material-filter')).not.toBeVisible();
  await expect(page.locator('[data-material]:visible')).toHaveCount(0);
  await expect(page.locator('#material-description')).not.toBeVisible();
  await summary.press('Tab');
  await expect(summary).not.toBeFocused();
  await summary.focus();
  await page.locator('#world').scrollIntoViewIfNeeded();
  await dot(page, 120, 120);
  expect(speciesAt(await exportState(page), 120, 120)).toBe(3);
  await expect(panel).not.toHaveAttribute('open', '');
  await summary.press('Space');
  await expect(panel).toHaveAttribute('open', '');
  await expect(page.locator('#material-filter')).toHaveValue('liquid');
  await expect(page.locator('[data-material]:visible')).toHaveCount(4);
  await expect(page.locator('[data-material="3"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#material-description')).toBeVisible();
  await page.locator('#material-filter').selectOption('all');
  await page.getByRole('button', { name: '墙', exact: true }).click();
  await expect(page.locator('#current-material')).toHaveText('墙');
  await summary.press('Enter');
  await page.getByRole('button', { name: '吸管', exact: true }).click();
  await dot(page, 120, 120);
  await expect(page.locator('#current-material')).toHaveText('水');
  await expect(panel).not.toHaveAttribute('open', '');
  await expect(page.locator('[data-tool="brush"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#world')).toHaveAttribute('data-tick', '0');
  await page.screenshot({ path: test.info().outputPath('materials-collapsed-desktop.png'), fullPage: true });
  await summary.press('Enter');
  await expect(page.locator('[data-material]:visible')).toHaveCount(37);
  await page.screenshot({ path: test.info().outputPath('materials-expanded-desktop.png'), fullPage: true });
});

test('320 and 390 touch material panels collapse without hiding drawing settings or losing the chosen category', async ({ browser }) => {
  for (const width of [320, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    try {
      await blank(page);
      const panel = page.locator('#materials-panel'), summary = panel.locator(':scope > summary');
      await page.locator('#material-filter').selectOption('animal');
      await page.getByRole('button', { name: '虾', exact: true }).tap();
      const before = await page.locator('.control-panel').boundingBox();
      await summary.tap();
      await expect(panel).not.toHaveAttribute('open', '');
      await expect(summary).toHaveAccessibleName('材料 虾');
      const after = await page.locator('.control-panel').boundingBox();
      expect(after.height).toBeLessThan(before.height - 70);
      await expectControlsFit(page, '#materials-panel > summary', '.control-panel');
      await expectControlsFit(page, '#brush-size, .brush-presets button, #mirror-button, #gravity-button, #canvas-size', '.brush-panel');
      await page.getByRole('button', { name: '1 像素笔刷', exact: true }).tap();
      await page.locator('#world').scrollIntoViewIfNeeded();
      const spot = await position(page, 30, 30);
      await page.touchscreen.tap(spot.x, spot.y);
      expect(speciesAt(await exportState(page), 30, 30)).toBe(37);
      await expect(panel).not.toHaveAttribute('open', '');
      await page.screenshot({ path: test.info().outputPath(`materials-collapsed-${width}.png`), fullPage: true });
      await summary.tap();
      await expect(panel).toHaveAttribute('open', '');
      await expect(page.locator('#material-filter')).toHaveValue('animal');
      await expect(page.locator('[data-material]:visible')).toHaveCount(5);
      await expect(page.locator('[data-material="37"]')).toHaveAttribute('aria-pressed', 'true');
      await page.locator('#material-filter').selectOption('all');
      await expectControlsFit(page, '[data-material], #material-filter, #materials-panel > summary', '.control-panel');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      expect(overflow).toBe(false);
      await page.screenshot({ path: test.info().outputPath(`materials-expanded-${width}.png`), fullPage: true });
    } finally { await context.close(); }
  }
});

test('600 resize pauses and preserves every overlapping cell, life and aux through undo and redo', async ({ page }) => {
  await blank(page);
  await page.getByRole('button', { name: '继续模拟', exact: true }).click();
  await page.getByRole('combobox', { name: '画布尺寸', exact: true }).selectOption('600');
  await expect(page.locator('#play-button')).toHaveAccessibleName('继续模拟');
  await expectCanvasSize(page, 600);
  await page.locator('#canvas-size').selectOption('300');
  await expect(page.locator('#app-dialog')).not.toBeVisible();
  const original = fixture(300, [
    [66, 77, 1], [299, 298, 2, 321], [90, 110, 5, 0, 25], [210, 200, 25, 17], [299, 299, 21],
  ], { tick: 42, gravity: 1 });
  await importState(page, original);
  await page.locator('#canvas-size').selectOption('600');
  await expectCanvasSize(page, 600);
  const enlarged = resizedFixture(original, 600);
  expect(await exportState(page)).toEqual(enlarged);
  expect(await pixel(page, 66, 77)).not.toEqual(empty);
  expect(await pixel(page, 132, 154)).toEqual(empty);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expectCanvasSize(page, 300);
  expect(await exportState(page)).toEqual(original);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expectCanvasSize(page, 600);
  expect(await exportState(page)).toEqual(enlarged);
});

test('600 lower-right mouse, keyboard, mirrored lines and wind use full canvas and overlay bounds', async ({ page }) => {
  await blank(page);
  await page.locator('#canvas-size').selectOption('600');
  await expectCanvasSize(page, 600);
  await page.getByRole('button', { name: '1 像素笔刷', exact: true }).click();
  await page.getByRole('button', { name: '墙', exact: true }).click();
  await dot(page, 520, 510);
  expect(await pixel(page, 520, 510)).not.toEqual(empty);
  const cursor = await position(page, 588, 588);
  await page.mouse.move(cursor.x, cursor.y);
  await page.locator('#world').focus();
  for (const key of ['Shift+ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(key);
  expect(await pixel(page, 599, 599)).not.toEqual(empty);
  await page.keyboard.press('m');
  await page.keyboard.press('l');
  await expect(page.locator('#mirror-button')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-tool="line"]')).toHaveAttribute('aria-pressed', 'true');
  const start = await position(page, 440, 480), end = await position(page, 480, 480);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
  expect(await pixel(page, 460, 480)).toEqual(empty);
  expect(await pixel(page, 139, 480)).toEqual(empty);
  for (const x of [460, 139]) {
    expect(await page.locator('#overlay').evaluate((canvas, x) => canvas.getContext('2d').getImageData(x * 2 + 1, 961, 1, 1).data[3], x)).toBeGreaterThan(0);
  }
  await page.mouse.up();
  for (const x of [440, 460, 480, 119, 139, 159]) expect(await pixel(page, x, 480)).not.toEqual(empty);
  await page.keyboard.press('b');
  await page.getByRole('button', { name: '沙子', exact: true }).click();
  await dot(page, 520, 540);
  expect(await pixel(page, 79, 540)).not.toEqual(empty);
  await page.getByRole('button', { name: '风力', exact: true }).click();
  await drag(page, [510, 540], [540, 540], 25);
  expect(await pixel(page, 520, 540)).toEqual(empty);
  expect(await pixel(page, 79, 540)).toEqual(empty);
  const state = await exportState(page);
  const sand = speciesPoints(state, 2);
  expect(sand).toHaveLength(2);
  expect(sand.some(([x, y]) => x > 520 && y === 540)).toBe(true);
  expect(sand.some(([x, y]) => x < 79 && y === 540)).toBe(true);
  expect(speciesAt(state, 520, 510)).toBe(1);
  expect(speciesAt(state, 599, 599)).toBe(1);
  await page.locator('#grid-button').click();
  expect(await page.locator('#overlay').evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(1000, 1100, 2, 20).data;
    return data.some((value, index) => index % 4 === 3 && value > 0);
  })).toBe(true);
  await expectCanvasSize(page, 600);
});

test('shrinking cancels without changes, crops only right and bottom, and can be undone', async ({ page }) => {
  await blank(page);
  const original = fixture(600, [
    [60, 70, 1, 123], [299, 299, 5, 0, 23], [500, 100, 21], [100, 500, 24], [590, 590, 25, 27],
  ], { tick: 77, seed: 987654321, gravity: 2 });
  await importState(page, original);
  await page.locator('#canvas-size').selectOption('300');
  await expect(page.locator('#app-dialog')).toBeVisible();
  await expect(page.locator('#app-dialog')).toContainText(/右/);
  await expect(page.locator('#app-dialog')).toContainText(/下|底/);
  await expect(page.locator('#app-dialog')).toContainText(/裁/);
  await expect(page.locator('#world')).toHaveAttribute('width', '600');
  await page.locator('#cancel-action').click();
  await expectCanvasSize(page, 600);
  expect(await exportState(page)).toEqual(original);
  await page.locator('#canvas-size').selectOption('300');
  await page.locator('#confirm-action').click();
  await expect(page.locator('#app-dialog')).not.toBeVisible();
  await expectCanvasSize(page, 300);
  expect(await exportState(page)).toEqual(resizedFixture(original, 300));
  await expect(page.locator('#particle-count')).toHaveText('2 粒子');
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expectCanvasSize(page, 600);
  expect(await exportState(page)).toEqual(original);
  await openFileAction(page, 'clear-button');
  await page.locator('#confirm-action').click();
  for (const size of [450, 300]) {
    await page.locator('#canvas-size').selectOption(String(size));
    await expect(page.locator('#app-dialog')).not.toBeVisible();
    await expectCanvasSize(page, size);
    await expect(page.locator('#particle-count')).toHaveText('0 粒子');
  }
});

test('600 v1 files round-trip all metadata, accept over 4 MB, reject over 8 MB and keep PNG at 1200', async ({ page }) => {
  await blank(page);
  const legacy = fixture(300, [[66, 77, 1], [180, 80, 2, 321], [90, 110, 5, 0, 3]], { tick: 42, gravity: 1 });
  await importState(page, legacy);
  const large = fixture(600, [
    [12, 34, 19, 12], [410, 420, 21], [430, 440, 22, 17], [450, 460, 23, 18],
    [470, 480, 24], [490, 500, 25], [510, 520, 5, 0, 25], [599, 599, 2, 65535],
  ], { tick: 987, seed: 305419896, gravity: 3 });
  const pretty = Buffer.from(JSON.stringify(large, null, 2));
  expect(pretty.length).toBeGreaterThan(4 * 1024 * 1024);
  expect(pretty.length).toBeLessThan(8 * 1024 * 1024);
  await importState(page, pretty);
  await expectCanvasSize(page, 600);
  const exported = await exportState(page);
  expect(exported).toEqual(large);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expectCanvasSize(page, 300);
  expect(await exportState(page)).toEqual(legacy);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expectCanvasSize(page, 600);
  expect(await exportState(page)).toEqual(large);
  await importState(page, legacy);
  await expectCanvasSize(page, 300);
  expect(await exportState(page)).toEqual(legacy);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expectCanvasSize(page, 600);
  expect(await exportState(page)).toEqual(large);
  await dot(page, 570, 570);
  expect(await pixel(page, 570, 570)).not.toEqual(empty);
  await importState(page, exported);
  expect(await exportState(page)).toEqual(large);
  expect(await pixel(page, 570, 570)).toEqual(empty);
  await openFileAction(page, 'load-button');
  const json = Buffer.from(JSON.stringify(exported));
  await page.locator('#import-file').setInputFiles({
    name: 'too-large.json', mimeType: 'application/json',
    buffer: Buffer.concat([json, Buffer.alloc(8 * 1024 * 1024 + 1 - json.length, 0x20)]),
  });
  await expect(page.locator('#toast')).toContainText(/8\s*MB/);
  await page.locator('#close-dialog').click();
  await expectCanvasSize(page, 600);
  expect(await exportState(page)).toEqual(large);
  const pendingDownload = page.waitForEvent('download');
  await openFileAction(page, 'capture-button');
  const png = await downloadBuffer(await pendingDownload);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(1200);
});

test('450 native presets reach the full selected bounds and their exported size imports correctly', async ({ page }) => {
  await blank(page);
  await page.locator('#canvas-size').selectOption('450');
  let exported;
  for (const [name, groundY] of [['浮岛花园', 449], ['熔岩海岸', 449], ['一场小烟火', 417]]) {
    await selectPreset(page, name);
    await expectCanvasSize(page, 450);
    exported = await exportState(page);
    expect([exported.width, exported.height]).toEqual([450, 450]);
    expect(exported.cells).toHaveLength(450 * 450);
    // The base scene spans all 300 columns; a scaled scene must span all 450.
    expect(exported.cells.slice(groundY * 450, (groundY + 1) * 450).every(species => species !== 0)).toBe(true);
    for (const x of [0, 224, 449]) expect(await pixel(page, x, groundY)).not.toEqual(empty);
    expect(exported.cells.some((species, index) => species !== 0 && index % 450 > 400 && Math.floor(index / 450) > 400)).toBe(true);
  }
  await selectPreset(page, '空白世界');
  await page.locator('#canvas-size').selectOption('300');
  await importState(page, exported);
  await expectCanvasSize(page, 450);
  expect(await exportState(page)).toEqual(exported);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expectCanvasSize(page, 300);
  await expect(page.locator('#particle-count')).toHaveText('0 粒子');
});

test('mobile native size selection and far-corner touch work with all 37 palette cells', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto('http://127.0.0.1:5173');
    await page.getByRole('button', { name: '暂停模拟', exact: true }).tap();
    await selectPreset(page, '空白世界', 'tap');
    for (const size of [450, 600]) {
      await page.getByRole('combobox', { name: '画布尺寸', exact: true }).selectOption(String(size));
      await expectCanvasSize(page, size);
      await expect(page.locator('#app-dialog')).not.toBeVisible();
    }
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator('[data-material]:visible')).toHaveCount(37);
      await expectControlsFit(page, '[data-material], #material-filter', '.control-panel');
      await expectControlsFit(page, '#brush-size, .brush-presets button, #mirror-button, #gravity-button, #canvas-size', '.brush-panel');
      expect(await page.locator('[data-material]').evaluateAll(buttons => buttons.some(button => {
        for (let parent = button.parentElement; parent?.closest('.control-panel'); parent = parent.parentElement) {
          const style = getComputedStyle(parent);
          if (/auto|scroll/.test(`${style.overflowX} ${style.overflowY}`)) return true;
        }
        return false;
      }))).toBe(false);
      const filter = page.locator('select#material-filter');
      await expect(filter).toHaveAccessibleName('材料分类');
      for (const [value, label, ids] of ecologyFilters) {
        await filter.selectOption({ label });
        await expect(filter).toHaveValue(value);
        expect(await page.locator('[data-material]:visible').evaluateAll(buttons =>
          buttons.map(button => Number(button.dataset.material)).sort((a, b) => a - b)))
          .toEqual([...ids].sort((a, b) => a - b));
        await expectControlsFit(page, '[data-material]:visible, #material-filter', '.control-panel');
        await filter.selectOption('all');
        await expect(page.locator('[data-material]:visible')).toHaveCount(37);
      }
      await expectControlsFit(page, '.canvas-toolbar :is(button, select), .playback-bar :is(button, select)', '.sandbox');
    }
    await page.getByRole('button', { name: '黑曜石', exact: true }).tap();
    await page.locator('#world').scrollIntoViewIfNeeded();
    const corner = await position(page, 595, 592);
    await page.touchscreen.tap(corner.x, corner.y);
    expect(await pixel(page, 595, 592)).not.toEqual(empty);
    await page.getByRole('button', { name: '墙', exact: true }).tap();
    await page.locator('#mirror-button').tap();
    await page.locator('#world').scrollIntoViewIfNeeded();
    const mirrored = await position(page, 580, 550);
    await page.touchscreen.tap(mirrored.x, mirrored.y);
    expect(await pixel(page, 580, 550)).not.toEqual(empty);
    expect(await pixel(page, 19, 550)).not.toEqual(empty);
    const state = await exportState(page);
    expect(speciesAt(state, 595, 592)).toBe(21);
    expect(speciesAt(state, 580, 550)).toBe(1);
    expect(speciesAt(state, 19, 550)).toBe(1);
    await page.locator('#canvas-size').selectOption('450');
    await expect(page.locator('#app-dialog')).toBeVisible();
    await page.locator('#cancel-action').tap();
    await expectCanvasSize(page, 600);
    expect(await pixel(page, 595, 592)).not.toEqual(empty);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

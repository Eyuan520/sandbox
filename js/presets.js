import { S } from './simulation/species.js';
import { World } from './simulation/world.js';

function ellipse(world, cx, cy, rx, ry, type, ragged = false) {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const distance = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (distance < 1 && (!ragged || distance < 0.8 || world.random() > 0.3)) world.set(x, y, type);
    }
  }
}

function tree(world, x, y, size = 1) {
  const top = y - 48 * size;
  world.line(x, y, x - 2, top, 2 * size, S.Wood, false, true);
  world.line(x - 1, y - 22 * size, x - 20 * size, top - 5 * size, size, S.Wood, false, true);
  world.line(x - 1, y - 29 * size, x + 19 * size, top - 8 * size, size, S.Wood, false, true);
  ellipse(world, x - 21 * size, top - 7 * size, 19 * size, 12 * size, S.Plant, true);
  ellipse(world, x + 19 * size, top - 11 * size, 21 * size, 13 * size, S.Plant, true);
  ellipse(world, x - 3 * size, top - 21 * size, 25 * size, 17 * size, S.Plant, true);
}

function garden(world) {
  for (let x = 0; x < 300; x++) {
    const valley = Math.exp(-(((x - 179) / 45) ** 2)) * 34;
    const surface = Math.floor(234 + Math.sin(x / 27) * 5 + valley);
    for (let y = surface; y < 300; y++) {
      world.set(x, y, y < surface + 5 ? S.Sand : S.Wall);
      if (y > surface + 14 && (x * 7 + y * 19) % 71 < 7) world.set(x, y, S.Stone);
    }
    if (x > 112 && x < 237) for (let y = 248; y < surface; y++) world.set(x, y, S.Water);
    if (surface < 246 && x % 3 === 0) world.paint(x, surface - 2, 1, S.Plant);
  }
  tree(world, 64, 231, 1.13);
  tree(world, 266, 229, 0.68);
  for (let x = 180; x < 262; x++) {
    const edge = Math.abs(x - 221) / 41;
    const top = Math.floor(149 + Math.sin(x / 13) * 2);
    const bottom = Math.floor(177 - edge * 21 + Math.sin(x / 4) * 2);
    for (let y = top; y <= bottom; y++) world.set(x, y, y < top + 3 ? S.Sand : S.Wall);
    if (x % 3 === 0) world.paint(x, top - 1, 1, S.Plant);
  }
  tree(world, 215, 149, 0.7);
  world.line(247, 148, 257, 148, 2, S.Empty);
  world.paint(250, 145, 2, S.Cloner);
  world.paint(250, 141, 2, S.Water);
  world.line(256, 151, 256, 225, 1, S.Water);
  for (let x = 8; x < 295; x += 11) {
    const valley = Math.exp(-(((x - 179) / 45) ** 2)) * 34;
    const y = Math.floor(234 + Math.sin(x / 27) * 5 + valley) - 1;
    if (y >= 245 || world.get(x, y) !== S.Empty) continue;
    world.set(x, y, x % 2 ? S.FlowerSeed : S.GrassSeed, 35);
    world.growSeed(x, y, world.index(x, y));
  }
  ellipse(world, 117, 211, 9, 4, S.Wall);
  world.paint(120, 207, 2, S.Fungus);
}

function volcano(world) {
  for (let x = 0; x < 300; x++) {
    const surface = Math.floor(251 - Math.max(0, 1 - Math.abs(x - 105) / 85) * 114);
    for (let y = surface; y < 300; y++) world.set(x, y, y < surface + 3 ? S.Stone : S.Wall);
    if (x > 180) for (let y = 215; y < surface; y++) world.set(x, y, S.Water);
  }
  world.line(101, 132, 109, 152, 6, S.Empty);
  world.paint(105, 137, 5, S.Lava);
  world.paint(104, 151, 3, S.Cloner);
  world.paint(104, 146, 3, S.Lava);
  world.line(103, 132, 135, 130, 3, S.Lava);
  world.paint(77, 105, 5, S.Gas);
  world.paint(107, 85, 4, S.Gas);
  tree(world, 270, 247, 0.6);
}

function fireworks(world) {
  world.line(0, 278, 299, 278, 3, S.Wall);
  for (let x = 50; x < 280; x += 65) {
    world.line(x - 16, 274, x - 16, 244, 1, S.Wall);
    world.line(x + 16, 274, x + 16, 244, 1, S.Wall);
    world.paint(x, 261, 10, S.Dust);
    world.paint(x, 241, 3, S.Fire);
  }
  for (let x = 70; x <= 230; x += 80) {
    world.paint(x, 175, 3, S.Rocket);
    world.paint(x, 180, 3, x === 150 ? S.Water : S.Dust);
  }
}

function wet(world, x, y, radius = 2) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const i = world.index(x + dx, y + dy);
      if (i >= 0 && world.cells[i] === S.Soil) world.life[i] = 240;
    }
  }
}

function seabed(world) {
  const floor = x => Math.floor(268 + Math.sin(x / 26) * 5 + Math.cos(x / 61) * 4);
  for (let x = 0; x < 300; x++) {
    const top = floor(x);
    for (let y = top; y < 300; y++) world.set(x, y, y < top + 5 ? S.Sand : S.Wall);
    for (let y = 104; y < top; y++) world.set(x, y, S.Water);
    if ((x * 13) % 89 < 6) world.set(x, top - 1, S.Stone);
  }
  world.line(150, floor(150), 150, 224, 5, S.Stone, false, true);
  ellipse(world, 150, 216, 24, 10, S.Obsidian);
  world.line(66, floor(66), 80, 238, 3, S.Stone, false, true);
  world.line(252, floor(252), 238, 246, 3, S.Stone, false, true);
  world.line(96, 264, 136, 258, 2, S.Wood, false, true);
  world.line(110, 258, 106, 242, 1, S.Wood, false, true);
  for (const [x, height] of [[38, 26], [56, 14], [86, 38], [118, 22], [176, 30], [196, 16], [226, 34], [258, 24], [284, 12]]) {
    for (let h = 0; h < height; h++) {
      world.set(x, floor(x) - 1 - h, S.Kelp);
      if (h < height * 0.6) world.set(x + 1, floor(x) - 1 - h, S.Kelp);
    }
  }
  for (const [x, height] of [[70, 12], [132, 16], [204, 10], [244, 14]]) {
    for (let h = 0; h < height; h++) {
      const y = floor(x) - 1 - h;
      world.set(x, y, S.Coral);
      if (h % 2 === 0) world.set(x + 1, y, S.Coral);
      if (h % 5 === 2) {
        world.set(x - 1, y, S.Coral);
        world.set(x - 2, y + 1, S.Coral);
      }
    }
  }
  for (const [x, y] of [[52, 210], [90, 170], [128, 232], [182, 150], [214, 240], [246, 190], [276, 226]]) world.set(x, y, S.Shrimp);
  for (const [x, y] of [[70, 150], [156, 128], [222, 170], [288, 210]]) world.paint(x, y, 1, S.Gas);
}

function grove(world) {
  const ground = x => Math.floor(234 + Math.sin(x / 23) * 7 + Math.cos(x / 53) * 5);
  for (let x = 0; x < 300; x++) {
    const top = ground(x);
    for (let y = top; y < 300; y++) world.set(x, y, y < top + 7 ? S.Soil : S.Wall);
  }
  for (const x of [38, 76, 114, 152, 190, 228, 266]) {
    const top = ground(x);
    wet(world, x, top + 2, 3);
    world.set(x, top - 1, S.BubbleCap);
    world.growMushroom(x, top - 1);
  }
  for (let x = 0; x < 300; x += 4) world.paint(x, ground(x) - 1, 1, S.Plant);
  for (const x of [22, 58, 96, 134, 172, 210, 248, 286]) {
    const top = ground(x) - 1;
    if (world.get(x, top) === S.Empty) world.set(x, top, x % 3 === 0 ? S.GrassSeed : S.FlowerSeed, 34);
  }
  for (const x of [50, 132, 170, 208, 286]) {
    wet(world, x, ground(x) + 1, 2);
    world.paint(x, ground(x) - 1, 1, S.Mycelium);
  }
  for (const x of [64, 104, 164, 244, 276]) world.paint(x, ground(x) - 9, 1, S.Moisture);
}

function tunnel(world, left, top, width, height) {
  for (let y = top; y < top + height; y++) {
    for (let x = left; x < left + width; x++) {
      world.set(x, y, x === left || x === left + width - 1 || y === top || y === top + height - 1 ? S.Stone : S.Empty);
    }
  }
}

function antfarm(world) {
  const surface = x => Math.floor(178 + Math.sin(x / 19) * 7 + Math.cos(x / 43) * 4);
  world.line(18, 288, 282, 288, 3, S.Wall);
  world.line(18, 120, 18, 288, 2, S.Wall);
  world.line(282, 120, 282, 288, 2, S.Wall);
  for (let x = 21; x <= 279; x++) {
    const top = surface(x);
    for (let y = top; y < 288; y++) world.set(x, y, y < top + 3 ? S.Sand : y < top + 10 ? S.Soil : S.Wall);
    if (x % 6 === 0) world.paint(x, top - 1, 1, S.Plant);
  }
  tunnel(world, 34, 206, 64, 11);
  tunnel(world, 160, 224, 76, 13);
  for (const x of [54, 132, 214]) wet(world, x, surface(x) + 8, 3);
  for (const x of [64, 118, 168, 238]) {
    const top = surface(x) - 1;
    if (world.get(x, top) === S.Empty) world.set(x, top, x % 2 ? S.GrassSeed : S.FlowerSeed, 34);
  }
  world.line(92, surface(92) - 2, 92, surface(92) - 9, 2, S.Wood);
  for (const x of [76, 112, 158, 204, 240]) world.paint(x, surface(x) - 2, 1, S.Sugar);
  for (const x of [42, 70, 84, 126, 146, 174, 190, 220, 236, 258, 272]) world.set(x, surface(x) - 1, S.Ant);
  for (const [x, y] of [[46, 215], [78, 215], [172, 235], [212, 235], [226, 235]]) world.set(x, y, S.Ant);
  for (const x of [58, 106, 152, 198, 246]) world.set(x, surface(x) + 5, S.Worm);
  for (const x of [96, 228]) world.set(x, surface(x) - 1, S.Snail);
  for (const x of [50, 164, 250]) world.paint(x, surface(x) - 5, 1, S.Moisture);
}

export const presets = [
  { id: 'garden', name: '浮岛花园', subtitle: '水流 · 生长 · 微型生态', tag: '从这里开始', build: garden },
  { id: 'volcano', name: '熔岩海岸', subtitle: '熔岩 · 冷却 · 造陆', tag: '看一场反应', build: volcano },
  { id: 'fireworks', name: '一场小烟火', subtitle: '粉尘 · 火箭 · 连锁反应', tag: '点燃想象', build: fireworks },
  { id: 'seabed', name: '海底世界', subtitle: '海水 · 海带 · 虾群', tag: '潜入水下', build: seabed },
  { id: 'grove', name: '蘑菇林地', subtitle: '湿土 · 菌丝 · 泡泡帽', tag: '看真菌生长', build: grove },
  { id: 'antfarm', name: '蚁丘农场', subtitle: '泥土 · 蚂蚁 · 糖', tag: '观察小动物', build: antfarm },
  { id: 'blank', name: '空白世界', subtitle: '什么也没有，除了可能性', tag: '自由创作', build: () => {} },
];

export function loadPreset(world, id) {
  world.clear();
  world.gravity = 0;
  world.seed = 42871;
  const preset = presets.find(preset => preset.id === id);
  if (world.width === 300 && world.height === 300) {
    preset?.build(world);
    return;
  }
  const source = new World();
  preset?.build(source);
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      const from = Math.floor(y * source.height / world.height) * source.width + Math.floor(x * source.width / world.width);
      const to = y * world.width + x;
      world.cells[to] = source.cells[from];
      world.life[to] = source.life[from];
      world.aux[to] = source.aux[from];
    }
  }
  world.seed = source.seed;
}

import { S, materialById } from './simulation/species.js';

const colors = Array.from({ length: Math.max(...Object.values(S)) + 1 }, (_, id) => {
  const hex = materialById.get(id)?.color || '#f5eeeb';
  return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16));
});
const dustColors = [[214, 140, 169], [155, 151, 207], [123, 189, 184], [228, 181, 103]];
const petalColors = [[220, 128, 161], [173, 136, 202], [232, 157, 98], [235, 226, 220], [232, 185, 70]];
const coralColors = [[217, 123, 136], [228, 146, 124], [196, 110, 130]];
const seeds = new Set([S.Seed, S.GrassSeed, S.FlowerSeed]);
const burningMaterials = new Set([S.Wood, S.Plant, S.Oil, S.Fungus, S.Grass, S.Flower, S.Sugar, S.Kelp, S.Vine, S.Mycelium, S.BubbleCap]);

export class Renderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.world = world;
    canvas.width = world.width;
    canvas.height = world.height;
    this.context = canvas.getContext('2d', { alpha: false });
    this.image = this.context.createImageData(world.width, world.height);
  }

  draw() {
    const { cells, life, aux, width, height, tick } = this.world;
    if (this.canvas.width !== width || this.canvas.height !== height || this.image.width !== width || this.image.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.image = this.context.createImageData(width, height);
    }
    const data = this.image.data;
    for (let i = 0; i < cells.length; i++) {
      const type = cells[i], p = i * 4;
      const noise = (((i * 16807 + (i % width) * 997) ^ (i >> 4)) & 31) - 15;
      let [r, g, b] = colors[type];
      let variation = type === S.Empty ? 0 : noise * (type === S.Obsidian ? 0.3 : type === S.Plant || type === S.Wall ? 0.8 : 0.55);
      if (type === S.Dust) [r, g, b] = dustColors[(i + Math.floor(tick / 12)) % 4];
      if (type === S.Flower) [r, g, b] = petalColors[aux[i]] || petalColors[0];
      if (type === S.Coral) [r, g, b] = coralColors[(i * 7 + Math.floor(i / width)) % 3];
      if (type === S.Soil && life[i] > 0) {
        const wetness = Math.min(life[i] / 240, 1);
        r -= wetness * 28; g -= wetness * 23; b -= wetness * 16;
      }
      if (type === S.Mycelium) variation += noise > 6 ? 20 : -4;
      if (type === S.BubbleCap && aux[i] === S.BubbleCap && (i * 13 + Math.floor(i / width)) % 11 < 2) {
        r = 236; g = 211; b = 181;
      }
      if (type === S.Fire || (life[i] > 0 && (burningMaterials.has(type) || (seeds.has(type) && aux[i] === S.Fire)))) {
        r = 248; g = 116 + ((i * 7 + tick * 13) % 100); b = 53;
      }
      if (type === S.Lava) variation += Math.sin(i + tick * 0.1) * 13;
      data[p] = r + variation;
      data[p + 1] = g + variation;
      data[p + 2] = b + variation;
      data[p + 3] = 255;
    }
    this.context.putImageData(this.image, 0, 0);
  }
}

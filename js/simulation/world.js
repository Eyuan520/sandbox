import { S, validSpecies, gravityVectors } from './species.js';

export const canvasSizes = [300, 450, 600];

const liquids = new Set([S.Water, S.Oil, S.Acid, S.Lava]);
const gases = new Set([S.Gas, S.Fire, S.Steam, S.Moisture]);
const waterlike = new Set([S.Water, S.Moisture]);
const seeds = new Set([S.Seed, S.GrassSeed, S.FlowerSeed]);
const nutrients = new Set([S.Sugar, S.Nitrogen]);
const organisms = new Set([S.Kelp, S.Vine, S.Mycelium, S.BubbleCap]);
const reefs = new Set([S.Coral]);
const animals = new Set([S.Worm, S.Ant, S.Snail, S.Shrimp]);
const hazards = new Set([S.Fire, S.Lava, S.Acid]);
const vineSupports = new Set([S.Wall, S.Wood, S.Stone, S.Obsidian, S.Soil]);
const greens = new Set([S.Grass, S.Flower, S.Plant, S.Kelp, S.Vine]);
const fuels = new Set([S.Wood, S.Plant, ...seeds, S.Grass, S.Flower, S.Fungus, S.Oil, S.Gas, S.Dust, S.Sugar, ...organisms]);
const mobile = new Set([S.Sand, S.Water, S.Oil, S.Acid, S.Lava, ...gases, S.Dust, ...seeds, S.Mite, ...nutrients, S.Soil, ...animals]);
const density = { [S.Empty]: 0, [S.Fire]: 0.05, [S.Moisture]: 0.08, [S.Steam]: 0.1, [S.Gas]: 0.2, [S.Oil]: 1, [S.Water]: 2, [S.Acid]: 2.1, [S.Lava]: 3, [S.Dust]: 4, [S.Seed]: 4, [S.GrassSeed]: 4, [S.FlowerSeed]: 4, [S.Sugar]: 4.5, [S.Nitrogen]: 4.5, [S.Sand]: 5, [S.Soil]: 5.5, [S.Stone]: 6, [S.Rocket]: 6 };
const neighbors = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export class World {
  constructor(width = 300, height = 300, seed = 42871) {
    this.width = width;
    this.height = height;
    this.cells = new Uint8Array(width * height);
    this.life = new Uint16Array(width * height);
    this.aux = new Uint8Array(width * height);
    this.updated = new Uint32Array(width * height);
    this.tick = 0;
    this.seed = seed >>> 0 || 1;
    this.gravity = 0;
  }

  random() {
    let n = this.seed;
    n ^= n << 13;
    n ^= n >>> 17;
    n ^= n << 5;
    this.seed = n >>> 0;
    return this.seed / 4294967296;
  }

  index(x, y) {
    return x < 0 || y < 0 || x >= this.width || y >= this.height ? -1 : y * this.width + x;
  }

  get(x, y) {
    const index = this.index(x, y);
    return index < 0 ? S.Wall : this.cells[index];
  }

  set(x, y, type, life) {
    const index = this.index(x, y);
    if (index < 0) return;
    this.cells[index] = type;
    this.life[index] = life ?? (type === S.Fire ? 25 + Math.floor(this.random() * 45) : type === S.Steam ? 180 + Math.floor(this.random() * 180) : type === S.Moisture ? 120 : 0);
    this.aux[index] = 0;
    this.updated[index] = this.tick;
  }

  clear() {
    this.cells.fill(0);
    this.life.fill(0);
    this.aux.fill(0);
    this.updated.fill(0);
    this.tick = 0;
  }

  paint(x, y, radius, type, mirror = false, replace = false) {
    const cx = Math.round(x), cy = Math.round(y), r = Math.max(0, Math.round(radius));
    const aquatic = type === S.Kelp || type === S.Shrimp || type === S.Coral;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const px = cx + dx, py = cy + dy;
        if (replace || type === S.Empty || this.get(px, py) === S.Empty || (aquatic && this.get(px, py) === S.Water)) this.set(px, py, type);
        const mx = this.width - 1 - px;
        if (mirror && (replace || type === S.Empty || this.get(mx, py) === S.Empty || (aquatic && this.get(mx, py) === S.Water))) this.set(mx, py, type);
      }
    }
  }

  line(x1, y1, x2, y2, radius, type, mirror = false, replace = false) {
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
    for (let step = 0; step <= steps; step++) {
      this.paint(x1 + (x2 - x1) * step / steps, y1 + (y2 - y1) * step / steps, radius, type, mirror, replace);
    }
  }

  swap(from, to) {
    for (const array of [this.cells, this.life, this.aux]) {
      const value = array[from];
      array[from] = array[to];
      array[to] = value;
    }
    this.updated[from] = this.tick;
    this.updated[to] = this.tick;
  }

  move(x, y, nx, ny, sink = true) {
    const destination = this.index(nx, ny);
    if (destination < 0) return false;
    const origin = this.index(x, y), type = this.cells[origin], other = this.cells[destination];
    if (other === S.Empty || (sink && (liquids.has(other) || gases.has(other)) && (density[type] ?? 0) > density[other])) {
      this.swap(origin, destination);
      return true;
    }
    return false;
  }

  wind(x, y, radius, dx, dy) {
    const length = Math.hypot(dx, dy);
    if (length < 0.1) return;
    const sx = Math.round(dx / length), sy = Math.round(dy / length);
    for (let pass = 0; pass < 3; pass++) {
      for (let oy = -radius; oy <= radius; oy++) {
        for (let ox = -radius; ox <= radius; ox++) {
          if (ox * ox + oy * oy > radius * radius) continue;
          const px = Math.round(x + ox), py = Math.round(y + oy);
          if (mobile.has(this.get(px, py)) && this.random() < 0.65) this.move(px, py, px + sx, py + sy, false);
        }
      }
    }
  }

  ignite(x, y) {
    const i = this.index(x, y);
    if (i < 0) return;
    const type = this.cells[i];
    if (!fuels.has(type)) return;
    if (type === S.Gas || type === S.Dust) {
      this.set(x, y, S.Fire, 40 + Math.floor(this.random() * 50));
      for (let k = 0; k < 8; k++) {
        const nx = x + Math.floor(this.random() * 9) - 4;
        const ny = y + Math.floor(this.random() * 9) - 4;
        if (this.get(nx, ny) === S.Empty) this.set(nx, ny, S.Fire, 15 + k * 2);
        else if (fuels.has(this.get(nx, ny))) {
          const neighbor = this.index(nx, ny);
          this.life[neighbor] ||= 20;
          if (seeds.has(this.cells[neighbor])) this.aux[neighbor] = S.Fire;
        }
      }
    } else if (this.life[i] === 0 || (seeds.has(type) && this.aux[i] !== S.Fire)) {
      this.life[i] = type === S.Wood ? 120 : type === S.Oil ? 85 : 45;
      if (seeds.has(type)) this.aux[i] = S.Fire;
    }
  }

  react(x, y, type) {
    const i = this.index(x, y);
    if (animals.has(type) && neighbors.some(([dx, dy]) => hazards.has(this.get(x + dx, y + dy)))) {
      this.set(x, y, S.Empty);
      return true;
    }
    // Seeds share the lifetime register with germination; aux distinguishes ignition.
    if (fuels.has(type) && this.life[i] > 0 && (!seeds.has(type) || this.aux[i] === S.Fire)) {
      for (const [dx, dy] of neighbors) {
        if (waterlike.has(this.get(x + dx, y + dy))) {
          this.life[i] = 0;
          if (seeds.has(type)) this.aux[i] = 0;
          return false;
        }
      }
      if (--this.life[i] === 0) {
        this.set(x, y, S.Fire);
        return true;
      }
      const [gx, gy] = gravityVectors[this.gravity];
      if (this.get(x - gx, y - gy) === S.Empty && this.random() < 0.3) this.set(x - gx, y - gy, S.Fire);
      for (const [dx, dy] of neighbors) if (this.random() < 0.07) this.ignite(x + dx, y + dy);
    }
    const offset = Math.floor(this.random() * 4);
    for (let k = 0; k < 4; k++) {
      const [dx, dy] = neighbors[(k + offset) % 4], nx = x + dx, ny = y + dy;
      const other = this.get(nx, ny);
      if (hazards.has(type) && animals.has(other)) this.set(nx, ny, S.Empty);
      if (type === S.Lava && waterlike.has(other)) {
        this.set(x, y, S.Obsidian);
        this.set(nx, ny, S.Steam);
        return true;
      }
      if (waterlike.has(type) && other === S.Lava) {
        this.set(nx, ny, S.Obsidian);
        this.set(x, y, S.Steam);
        return true;
      }
      if ((type === S.Fire || type === S.Lava) && other === S.Ice) this.set(nx, ny, S.Water);
      if (type === S.Moisture && other === S.Fire) this.set(nx, ny, S.Empty);
      if (type === S.Fire && waterlike.has(other)) {
        this.set(x, y, S.Empty);
        if (this.random() < 0.2) this.set(nx, ny, S.Steam);
        return true;
      }
      if ((type === S.Fire || type === S.Lava) && fuels.has(other)) this.ignite(nx, ny);
      if (type === S.Ice && other === S.Water && this.random() < 0.008) this.set(nx, ny, S.Ice);
      if (type === S.Acid && other !== S.Empty && other !== S.Wall && other !== S.Acid && other !== S.Fire && this.random() < 0.045) {
        this.set(nx, ny, S.Empty);
        this.life[i]++;
        if (this.life[i] > 4) this.set(x, y, S.Empty);
        return this.cells[i] === S.Empty;
      }
      if (type === S.Plant && other === S.Water && this.random() < 0.007) this.set(nx, ny, S.Plant);
      if (type === S.Fungus && other === S.Wood && this.random() < 0.009) this.set(nx, ny, S.Fungus);
    }
    return false;
  }

  wetAt(x, y) {
    return neighbors.some(([dx, dy]) => {
      const i = this.index(x + dx, y + dy), type = this.get(x + dx, y + dy);
      return waterlike.has(type) || (type === S.Soil && this.life[i] > 0);
    });
  }

  nutrient(x, y, consume = true, stored = true) {
    for (const [dx, dy] of neighbors) {
      const nx = x + dx, ny = y + dy, i = this.index(nx, ny), type = this.get(nx, ny);
      if (nutrients.has(type)) {
        if (consume) this.set(nx, ny, S.Empty);
        return type;
      }
      if (stored && type === S.Soil && nutrients.has(this.aux[i])) {
        const food = this.aux[i];
        if (consume) this.aux[i] = 0;
        return food;
      }
    }
    return 0;
  }

  hydrateSoil(x, y, i) {
    let wet = false;
    for (const [dx, dy] of neighbors) {
      const nx = x + dx, ny = y + dy, other = this.get(nx, ny);
      if (other === S.Water) wet = true;
      if (other === S.Moisture && !neighbors.some(([ax, ay]) => this.get(nx + ax, ny + ay) === S.Lava)) {
        wet = true;
        this.set(nx, ny, S.Empty);
      }
      if (!this.aux[i] && nutrients.has(other)) {
        this.aux[i] = other;
        this.set(nx, ny, S.Empty);
      }
    }
    this.life[i] = wet ? 240 : Math.max(0, Math.min(240, this.life[i]) - (this.tick % 8 === 0 ? 1 : 0));
  }

  growEcology(x, y, i, type) {
    if (this.life[i] > 0) return;
    const [gx, gy] = gravityVectors[this.gravity];
    const wet = this.wetAt(x, y);
    if (type === S.Coral) {
      const targets = neighbors.map(([dx, dy]) => [x + dx, y + dy]).filter(([nx, ny]) => this.get(nx, ny) === S.Water);
      if (!targets.length || this.random() >= 0.006) return;
      this.set(...targets[Math.floor(this.random() * targets.length)], type);
      return;
    }
    if (type === S.BubbleCap) {
      if (this.aux[i] !== S.BubbleCap && wet && this.tick % 30 === 0 && [S.Soil, S.Wood, S.Mycelium].includes(this.get(x + gx, y + gy))) this.growMushroom(x, y);
      return;
    }
    let targets;
    if (type === S.Kelp) {
      targets = [[x - gx, y - gy]].filter(([nx, ny]) => this.get(nx, ny) === S.Water);
    } else if (type === S.Vine) {
      targets = [[x - gx, y - gy], [x + gy, y - gx], [x - gy, y + gx]].filter(([nx, ny]) =>
        this.get(nx, ny) === S.Empty && neighbors.some(([dx, dy]) => this.index(nx + dx, ny + dy) >= 0 && vineSupports.has(this.get(nx + dx, ny + dy))));
    } else {
      if (!wet) return;
      targets = neighbors.map(([dx, dy]) => [x + dx, y + dy]).filter(([nx, ny]) => [S.Soil, S.Wood].includes(this.get(nx, ny)));
    }
    if (!targets.length) return;
    const food = this.nutrient(x, y, false);
    if (this.random() >= 0.025 * (food ? 3 : 1) * (type === S.Vine && wet ? 2 : 1)) return;
    const target = type === S.Mycelium ? targets[Math.floor(this.random() * targets.length)] : targets[0];
    if (food) this.nutrient(x, y);
    this.set(...target, type);
  }

  growMushroom(x, y) {
    const [gx, gy] = gravityVectors[this.gravity];
    const height = 4 + Math.floor(this.random() * 4), radius = 3 + Math.floor(this.random() * 2);
    const point = (u, h) => [x + gy * u - gx * h, y - gx * u - gy * h];
    for (let h = 1; h <= height; h++) if (this.get(...point(0, h)) !== S.Empty) return;
    this.nutrient(x, y);
    for (let h = 0; h < height; h++) this.set(...point(0, h), S.Wood);
    const queue = [[0, 0]], seen = new Set(['0,0']);
    for (let at = 0; at < queue.length; at++) {
      const [u, h] = queue[at], [nx, ny] = point(u, height + h);
      if (h < 0 || (u / radius) ** 2 + (h / (radius * 0.8)) ** 2 > 1 || this.get(nx, ny) !== S.Empty) continue;
      this.set(nx, ny, S.BubbleCap);
      this.aux[this.index(nx, ny)] = S.BubbleCap;
      for (const [du, dh] of neighbors) {
        const key = `${u + du},${h + dh}`;
        if (!seen.has(key)) { seen.add(key); queue.push([u + du, h + dh]); }
      }
    }
  }

  surfaceAt(x, y) {
    return neighbors.some(([dx, dy]) => {
      const other = this.get(x + dx, y + dy);
      return other !== S.Empty && !liquids.has(other) && !gases.has(other) && !animals.has(other) && other !== S.Mite;
    });
  }

  moveAnimal(x, y, i, type) {
    const [gx, gy] = gravityVectors[this.gravity];
    const around = neighbors.map(([dx, dy]) => [x + dx, y + dy]);
    if (type === S.Shrimp) {
      const water = around.filter(([nx, ny]) => this.get(nx, ny) === S.Water);
      if (water.length) {
        this.life[i] = 0;
        const food = around.find(([nx, ny]) => this.get(nx, ny) === S.Kelp);
        if (food) this.set(...food, S.Empty);
        const [nx, ny] = water[Math.floor(this.random() * water.length)];
        this.swap(i, this.index(nx, ny));
      } else if (++this.life[i] >= 90) this.set(x, y, S.Empty);
      else this.move(x, y, x + gx, y + gy, false);
      return;
    }
    if (this.tick % (type === S.Snail ? 8 : 3) !== 0) return;
    if (type === S.Worm) {
      const soil = around.filter(([nx, ny]) => this.get(nx, ny) === S.Soil);
      const wet = soil.filter(([nx, ny]) => this.life[this.index(nx, ny)] > 0);
      const choices = wet.length ? wet : soil;
      if (choices.length) {
        const [nx, ny] = choices[Math.floor(this.random() * choices.length)];
        this.swap(i, this.index(nx, ny));
      } else this.move(x, y, x + gx, y + gy, false);
      return;
    }
    if (!this.surfaceAt(x, y)) {
      this.move(x, y, x + gx, y + gy, false);
      return;
    }
    const food = around.find(([nx, ny]) => type === S.Ant ? this.get(nx, ny) === S.Sugar : greens.has(this.get(nx, ny)));
    if (food) this.set(...food, S.Empty);
    const choices = around.filter(([nx, ny]) => this.get(nx, ny) === S.Empty && this.surfaceAt(nx, ny));
    if (!choices.length) return;
    let target = choices[Math.floor(this.random() * choices.length)];
    if (type === S.Ant) {
      let nearest, distance = Infinity;
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.abs(dx) + Math.abs(dy);
          if (d <= 4 && d < distance && this.get(x + dx, y + dy) === S.Sugar) { nearest = [x + dx, y + dy]; distance = d; }
        }
      }
      if (nearest) {
        const distanceTo = ([nx, ny]) => Math.abs(nx - nearest[0]) + Math.abs(ny - nearest[1]);
        for (const choice of choices) if (distanceTo(choice) < distanceTo(target)) target = choice;
      }
    }
    this.move(x, y, ...target, false);
  }

  growSeed(x, y, i) {
    if (this.aux[i] === S.Fire) return false;
    const [gx, gy] = gravityVectors[this.gravity];
    const support = this.get(x + gx, y + gy);
    if (![S.Sand, S.Plant, S.Fungus, S.Wood, S.Grass, S.Soil].includes(support)) return false;
    this.life[i] += this.wetAt(x, y) ? 2 : 1;
    const soil = this.index(x + gx, y + gy);
    if (this.nutrient(x, y, true, false)) this.life[i] += 8;
    else if (support === S.Soil && nutrients.has(this.aux[soil])) {
      this.aux[soil] = 0;
      this.life[i] += 8;
    }
    if (this.life[i] < 35) return true;
    this.growPlant(x, y, this.cells[i]);
    return true;
  }

  growPlant(x, y, seedType) {
    const [gx, gy] = gravityVectors[this.gravity];
    const rootType = seedType === S.Seed ? S.Wood : S.Grass;
    const owned = new Set([this.index(x, y)]);
    this.set(x, y, rootType);
    // Cardinal paths in gravity-relative coordinates keep growth connected.
    const place = (u, h, type, aux = 0) => {
      const nx = x + gy * u - gx * h, ny = y - gx * u - gy * h;
      const i = this.index(nx, ny);
      if (i < 0) return false;
      if (owned.has(i)) return true;
      if (this.cells[i] !== S.Empty) return false;
      this.set(nx, ny, type);
      this.aux[i] = aux;
      owned.add(i);
      return true;
    };
    const path = (u, h, endU, endH, type = rootType) => {
      const startU = u, startH = h;
      const steps = Math.max(Math.abs(endU - u), Math.abs(endH - h), 1);
      for (let step = 1; step <= steps; step++) {
        const nextU = Math.round(startU + (endU - startU) * step / steps);
        const nextH = Math.round(startH + (endH - startH) * step / steps);
        if (nextH !== h) {
          if (!place(u, nextH, type)) break;
          h = nextH;
        }
        if (nextU !== u) {
          if (!place(nextU, h, type)) break;
          u = nextU;
        }
      }
      return [u, h];
    };
    // Flood from an attached tip to avoid detached foliage behind obstacles.
    const cluster = (u, h, type, inside, hue = 0, flower = false) => {
      const queue = [[0, 0]], visited = new Set(['0,0']);
      for (let at = 0; at < queue.length; at++) {
        const [du, dh] = queue[at];
        if (!inside(du, dh) || !place(u + du, h + dh, type, flower && Math.abs(du) + Math.abs(dh) <= 1 ? 4 : hue)) continue;
        for (const [a, b] of neighbors) {
          const key = `${du + a},${dh + b}`;
          if (!visited.has(key)) { visited.add(key); queue.push([du + a, dh + b]); }
        }
      }
    };
    if (seedType === S.Seed) {
      const height = 22 + Math.floor(this.random() * 15);
      const [, tip] = path(0, 0, 0, height);
      // A blocked leader must not sprout a crown through the obstruction.
      if (tip < height) return;
      for (let h = 0; h < height * 0.6; h++) {
        const radius = h < height * 0.2 ? 2 : 1;
        for (const side of [-1, 1]) path(0, h, radius * side, h);
      }
      const tips = [];
      const firstSide = this.random() < 0.5 ? -1 : 1;
      for (let branch = 0; branch < 5; branch++) {
        const h = Math.floor(height * (0.38 + branch * 0.115));
        const side = firstSide * (branch % 2 ? -1 : 1);
        const reach = 5 + Math.floor(this.random() * 6) - Math.floor(branch / 2);
        const rise = 2 + Math.floor(this.random() * 5);
        const end = path(0, h, side * reach, Math.min(height - 1, h + rise));
        if (Math.abs(end[0]) > 2) tips.push(end);
      }
      tips.push([0, height]);
      // All wood is laid first, so foliage never interrupts a later trunk.
      for (const [u, h] of tips) {
        const rx = 4 + Math.floor(this.random() * 3), ry = 3 + Math.floor(this.random() * 3);
        const phase = this.random() * Math.PI * 2;
        cluster(u, h, S.Plant, (du, dh) => {
          if (h + dh <= height * 0.3) return false;
          const angle = Math.atan2(dh / ry, du / rx);
          const edge = 1 + 0.13 * Math.sin(angle * 3 + phase) + 0.08 * Math.cos(angle * 5 - phase);
          return (du / rx) ** 2 + (dh / ry) ** 2 <= edge ** 2;
        });
      }
    } else if (seedType === S.GrassSeed) {
      const height = 5 + Math.floor(this.random() * 5);
      if (path(0, 0, 0, height)[1] < height) return;
      for (const side of [-1, 1]) {
        for (let blade = 1; blade <= 2; blade++) {
          const base = path(0, 0, side * blade, 0);
          if (base[0] !== side * blade) break;
          const tall = Math.max(3, height - blade - Math.floor(this.random() * 2));
          path(base[0], 0, side * (blade + 1 + Math.floor(this.random() * 2)), tall);
        }
      }
    } else {
      const height = 8 + Math.floor(this.random() * 6);
      if (path(0, 0, 0, height)[1] < height) return;
      for (let h = 3; h < height - 1; h += 3) {
        const side = (h / 3) % 2 ? -1 : 1;
        const end = path(0, h, side * (2 + Math.floor(this.random() * 2)), h + 1);
        if (end[0] === side * 2 || end[0] === side * 3) place(end[0], end[1] + 1, S.Grass);
      }
      const hue = Math.floor(this.random() * 4), center = height + 1;
      if (!place(0, center, S.Flower, 4)) return;
      cluster(0, center, S.Flower, (du, dh) => {
        const radius = 2.65 + 0.65 * Math.cos(5 * Math.atan2(dh, du) - Math.PI / 2);
        return du * du + dh * dh <= radius * radius;
      }, hue, true);
    }
  }

  step() {
    this.tick++;
    const [gx, gy] = gravityVectors[this.gravity];
    const px = gy, py = -gx;
    const reverse = this.tick % 2 === 0;
    for (let row = 0; row < this.height; row++) {
      const y = gy > 0 ? this.height - 1 - row : gy < 0 ? row : (reverse ? row : this.height - 1 - row);
      for (let column = 0; column < this.width; column++) {
        const x = gx > 0 ? this.width - 1 - column : gx < 0 ? column : (reverse ? column : this.width - 1 - column);
        const i = y * this.width + x, type = this.cells[i];
        if (!type || type === S.Wall || this.updated[i] === this.tick) continue;
        this.updated[i] = this.tick;
        if (this.react(x, y, type)) continue;
        if (organisms.has(type) || reefs.has(type)) { this.growEcology(x, y, i, type); continue; }
        if (animals.has(type)) { this.moveAnimal(x, y, i, type); continue; }
        if (type === S.Soil) this.hydrateSoil(x, y, i);
        if (type === S.Moisture) {
          const soil = neighbors.find(([dx, dy]) => this.get(x + dx, y + dy) === S.Soil);
          if (soil) {
            const target = this.index(x + soil[0], y + soil[1]);
            this.life[target] = 240;
            this.updated[target] = this.tick;
            this.set(x, y, S.Empty);
            continue;
          }
        }
        if ([S.Wood, S.Ice, S.Obsidian, S.Grass, S.Flower].includes(type)) continue;
        if (type === S.Plant || type === S.Fungus) {
          if (this.random() < (type === S.Plant ? 0.001 : 0.006)) {
            const [dx, dy] = neighbors[Math.floor(this.random() * 4)];
            const nx = x + dx, ny = y + dy;
            if (this.get(nx, ny) === S.Empty && neighbors.some(([ax, ay]) => this.get(nx + ax, ny + ay) === S.Wood)) this.set(nx, ny, type);
          }
          continue;
        }
        if (type === S.Cloner) {
          if (!this.aux[i]) {
            for (const [dx, dy] of neighbors) {
              const other = this.get(x + dx, y + dy);
              if (other && other !== S.Wall && other !== S.Cloner) { this.aux[i] = other; break; }
            }
          } else if (this.random() < 0.2) {
            const [dx, dy] = neighbors[Math.floor(this.random() * 4)];
            if (this.get(x + dx, y + dy) === S.Empty) this.set(x + dx, y + dy, this.aux[i]);
          }
          continue;
        }
        if (type === S.Mite) {
          if (neighbors.some(([dx, dy]) => [S.Fire, S.Lava, S.Water, S.Oil].includes(this.get(x + dx, y + dy)))) {
            this.set(x, y, S.Empty);
            continue;
          }
          const [dx, dy] = neighbors[Math.floor(this.random() * 4)];
          const food = this.get(x + dx, y + dy);
          if (seeds.has(food) || [S.Plant, S.Grass, S.Flower, S.Wood, S.Dust].includes(food)) this.set(x + dx, y + dy, food === S.Dust && this.random() < 0.1 ? S.Mite : S.Empty);
          this.move(x, y, x + dx, y + dy, false);
          continue;
        }
        if (type === S.Rocket) {
          if (!this.aux[i]) {
            for (const [dx, dy] of neighbors) {
              const other = this.get(x + dx, y + dy);
              if (other && ![S.Wall, S.Rocket, S.Cloner].includes(other)) { this.aux[i] = other; this.life[i] = 80; break; }
            }
          }
          if (this.aux[i]) {
            const cargo = this.aux[i];
            if (this.life[i]-- === 0) { this.set(x, y, S.Fire); continue; }
            if (this.move(x, y, x - gx, y - gy, false)) this.set(x, y, cargo);
            else { this.paint(x, y, 3, cargo); this.set(x, y, S.Fire); }
          } else this.move(x, y, x + gx, y + gy);
          continue;
        }
        if (seeds.has(type) && this.growSeed(x, y, i)) continue;
        const direction = this.random() < 0.5 ? 1 : -1;
        if (gases.has(type)) {
          if (type === S.Fire && this.life[i]-- <= 1) { this.set(x, y, S.Empty); continue; }
          if ((type === S.Steam || type === S.Moisture) && this.life[i]-- <= 1) { this.set(x, y, S.Water); continue; }
          if (type === S.Fire && this.random() < 0.3) continue;
          if (this.move(x, y, x - gx + px * direction, y - gy + py * direction, false)) continue;
          if (this.move(x, y, x - gx, y - gy, false)) continue;
          this.move(x, y, x + px * direction, y + py * direction, false);
          continue;
        }
        if (type === S.Lava && this.tick % 3 !== 0) continue;
        if (this.move(x, y, x + gx, y + gy)) continue;
        if (type === S.Stone) continue;
        if (this.move(x, y, x + gx + px * direction, y + gy + py * direction)) continue;
        if (this.move(x, y, x + gx - px * direction, y + gy - py * direction)) continue;
        if (liquids.has(type)) {
          const spread = type === S.Water ? 4 : type === S.Lava ? 1 : 2;
          for (const sign of [direction, -direction]) {
            let farthest = 0;
            for (let distance = 1; distance <= spread; distance++) {
              if (this.get(x + px * sign * distance, y + py * sign * distance) !== S.Empty) break;
              farthest = distance;
            }
            if (farthest && this.move(x, y, x + px * sign * farthest, y + py * sign * farthest, false)) break;
          }
        }
      }
    }
  }

  resize(width, height) {
    const cells = new Uint8Array(width * height);
    const life = new Uint16Array(width * height);
    const aux = new Uint8Array(width * height);
    const updated = new Uint32Array(width * height);
    const overlapWidth = Math.min(width, this.width), overlapHeight = Math.min(height, this.height);
    for (let y = 0; y < overlapHeight; y++) {
      const start = y * this.width, end = start + overlapWidth;
      cells.set(this.cells.subarray(start, end), y * width);
      life.set(this.life.subarray(start, end), y * width);
      aux.set(this.aux.subarray(start, end), y * width);
    }
    this.width = width;
    this.height = height;
    this.cells = cells;
    this.life = life;
    this.aux = aux;
    this.updated = updated;
  }

  snapshot() {
    return { width: this.width, height: this.height, cells: this.cells.slice(), life: this.life.slice(), aux: this.aux.slice(), tick: this.tick, seed: this.seed, gravity: this.gravity };
  }

  restore(snapshot) {
    if (snapshot.width !== this.width || snapshot.height !== this.height) this.resize(snapshot.width, snapshot.height);
    this.cells.set(snapshot.cells);
    this.life.set(snapshot.life);
    this.aux.set(snapshot.aux);
    this.tick = snapshot.tick;
    this.seed = snapshot.seed;
    this.gravity = snapshot.gravity;
    this.updated.fill(0);
  }

  serialize() {
    const snapshot = this.snapshot();
    return JSON.stringify({ format: 'sandspiel-lab', version: 1, ...snapshot, cells: Array.from(snapshot.cells), life: Array.from(snapshot.life), aux: Array.from(snapshot.aux) });
  }

  static fromSerialized(text) {
    const value = JSON.parse(text);
    // Validate untrusted dimensions before constructing any world-sized arrays.
    if (!value || !canvasSizes.includes(value.width) || value.height !== value.width) {
      throw new Error('不是有效的沙界存档，或画布尺寸不匹配。');
    }
    const world = new World(value.width, value.height);
    world.deserialize(text);
    return world;
  }

  deserialize(text) {
    const value = JSON.parse(text), size = this.cells.length;
    const validArray = (array, max, allowed) => Array.isArray(array) && array.length === size && array.every(n => Number.isInteger(n) && n >= 0 && n <= max && (!allowed || allowed.has(n)));
    if (!value || value.format !== 'sandspiel-lab' || value.version !== 1 || value.width !== this.width || value.height !== this.height ||
      !validArray(value.cells, 255, validSpecies) || !validArray(value.life, 65535) || !validArray(value.aux, 255, validSpecies) ||
      !Number.isSafeInteger(value.tick) || value.tick < 0 || value.tick > 0xffffff00 ||
      !Number.isInteger(value.seed) || value.seed < 1 || value.seed > 0xffffffff ||
      !Number.isInteger(value.gravity) || value.gravity < 0 || value.gravity > 3) {
      throw new Error('不是有效的沙界存档，或画布尺寸不匹配。');
    }
    this.restore(value);
  }

  count() {
    let total = 0;
    for (const cell of this.cells) if (cell) total++;
    return total;
  }
}

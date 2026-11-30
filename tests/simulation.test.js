import test from 'node:test';
import assert from 'node:assert/strict';
import { World, canvasSizes } from '../js/simulation/world.js';
import { S, validSpecies, materials } from '../js/simulation/species.js';
import { EditHistory, Timeline } from '../js/history.js';
import { Renderer } from '../js/render.js';

const SEED = 42871;
const SEED_TYPES = [S.Seed, S.GrassSeed, S.FlowerSeed];
const CARDINALS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const GRAVITIES = [
  ['down', 0, 0, 1], ['left', 1, -1, 0],
  ['up', 2, 0, -1], ['right', 3, 1, 0],
];

function advance(world, ticks) {
  for (let i = 0; i < ticks; i++) world.step();
}

function positions(world, type) {
  const result = [];
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      if (world.get(x, y) === type) result.push([x, y]);
    }
  }
  return result;
}

function count(world, type) {
  return positions(world, type).length;
}

function fill(world, type) {
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) world.set(x, y, type);
  }
  return world;
}

function chamber(width = 5, height = 5) {
  return fill(new World(width, height, SEED), S.Wall);
}

function eventually(world, predicate, ticks, message) {
  for (let i = 0; i < ticks && !predicate(); i++) world.step();
  assert.ok(predicate(), `${message} (seed ${SEED}, tick ${world.tick})`);
}

function assertConnected(world, indices, root) {
  const expected = new Set(indices), seen = new Set([root]), queue = [root];
  assert.ok(expected.has(root), 'growth includes its root');
  for (let at = 0; at < queue.length; at++) {
    const i = queue[at], x = i % world.width, y = Math.floor(i / world.width);
    for (const [dx, dy] of CARDINALS) {
      const next = world.index(x + dx, y + dy);
      if (expected.has(next) && !seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  assert.equal(seen.size, expected.size, 'every new cell has a cardinal path to the root');
}

function growthIndices(world, before) {
  return Array.from(world.cells.keys()).filter(i => world.cells[i] !== S.Empty && world.cells[i] !== before.cells[i]);
}

function replayWorld() {
  const world = new World(16, 16, SEED);
  world.line(0, 15, 15, 15, 0, S.Wall);
  world.paint(5, 3, 2, S.Sand);
  world.paint(7, 11, 2, S.Water);
  world.paint(8, 8, 1, S.Oil);
  world.set(10, 9, S.Gas);
  world.set(2, 12, S.Wood);
  world.set(3, 12, S.Cloner);
  world.set(11, 12, S.Rocket);
  world.set(12, 12, S.Wood);
  world.set(2, 3, S.Fire, 140);
  world.set(2, 4, S.Wood);
  return world;
}

test('species IDs are unique; reserved ID 10 is not a species', () => {
  assert.equal(validSpecies.size, Object.values(S).length);
  assert.deepEqual([...validSpecies].sort((a, b) => a - b), Object.values(S).sort((a, b) => a - b));
  assert.equal(validSpecies.has(10), false);
});

test('sand falls one cell per tick and carries its particle state', () => {
  const world = new World(7, 8, SEED);
  world.set(3, 1, S.Sand, 42);
  world.aux[world.index(3, 1)] = S.Wood;
  world.step();
  assert.equal(world.tick, 1);
  assert.deepEqual(positions(world, S.Sand), [[3, 2]]);
  assert.equal(world.life[world.index(3, 2)], 42);
  assert.equal(world.aux[world.index(3, 2)], S.Wood);
  assert.equal(world.life[world.index(3, 1)], 0);
  assert.equal(world.aux[world.index(3, 1)], 0);
  assert.equal(world.count(), 1);
});

test('a falling stream forms a stable sand pile without losing grains', () => {
  const world = new World(25, 20, SEED);
  for (let grain = 1; grain <= 80; grain++) {
    assert.equal(world.get(12, 1), S.Empty, 'the inlet must not overwrite grains');
    world.set(12, 1, S.Sand);
    advance(world, 3);
    assert.equal(world.count(), grain);
  }
  advance(world, 200);
  const grains = positions(world, S.Sand);
  assert.equal(grains.length, 80);
  assert.ok(new Set(grains.map(([x]) => x)).size >= 9, 'pile spreads sideways');
  assert.ok(grains.some(([, y]) => y < 19), 'pile has height');
  assert.ok(grains.some(([, y]) => y === 19), 'pile rests on the bottom');
  for (const [x, y] of grains) {
    for (const dx of [-1, 0, 1]) {
      assert.notEqual(world.get(x + dx, y + 1), S.Empty, 'settled grains have no downhill escape');
    }
  }
  const settled = world.cells.slice();
  advance(world, 30);
  assert.deepEqual(world.cells, settled);
});

test('sand, water, oil, and walls conserve their separate masses', () => {
  const world = new World(18, 18, SEED);
  world.line(0, 17, 17, 17, 0, S.Wall);
  world.paint(5, 3, 2, S.Sand);
  world.paint(8, 9, 3, S.Water);
  world.paint(12, 5, 2, S.Oil);
  const types = [S.Sand, S.Water, S.Oil, S.Wall];
  const initial = types.map(type => count(world, type));
  for (let tick = 0; tick < 250; tick++) {
    world.step();
    assert.deepEqual(types.map(type => count(world, type)), initial, `mass at tick ${world.tick}`);
    assert.equal(world.count(), initial.reduce((sum, n) => sum + n, 0));
  }
});

test('a full-width wall stops sand without moving or losing the wall', () => {
  const world = new World(11, 12, SEED);
  world.line(0, 6, 10, 6, 0, S.Wall);
  world.paint(5, 2, 2, S.Sand);
  const grains = count(world, S.Sand);
  advance(world, 150);
  assert.equal(count(world, S.Sand), grains);
  assert.ok(positions(world, S.Sand).every(([, y]) => y < 6));
  assert.equal(count(world, S.Wall), 11);
  for (let x = 0; x < 11; x++) assert.equal(world.get(x, 6), S.Wall);
});

test('water flows laterally across empty space when downward paths are blocked', () => {
  const world = new World(13, 5, SEED);
  world.line(0, 4, 12, 4, 0, S.Wall);
  world.set(6, 3, S.Water);
  world.step();
  const [[x, y]] = positions(world, S.Water);
  assert.equal(y, 3);
  assert.equal(Math.abs(x - 6), 4, 'water spreads up to four unobstructed cells');
  assert.equal(world.get(6, 3), S.Empty);
});

test('water cannot teleport through a one-cell wall into empty space', () => {
  const world = new World(12, 7, SEED);
  world.line(0, 6, 11, 6, 0, S.Wall);
  world.line(4, 0, 4, 5, 0, S.Wall);
  world.set(3, 5, S.Water);
  for (let tick = 0; tick < 200; tick++) {
    world.step();
    assert.equal(count(world, S.Water), 1);
    assert.ok(positions(world, S.Water).every(([x]) => x < 4), `crossed wall at tick ${world.tick}`);
  }
});

test('water sinks below oil in a sealed column without changing either mass', () => {
  const world = chamber(5, 10);
  for (let y = 1; y <= 4; y++) world.set(2, y, S.Water);
  for (let y = 5; y <= 8; y++) world.set(2, y, S.Oil);
  advance(world, 100);
  for (let y = 1; y <= 4; y++) assert.equal(world.get(2, y), S.Oil);
  for (let y = 5; y <= 8; y++) assert.equal(world.get(2, y), S.Water);
  assert.equal(count(world, S.Water), 4);
  assert.equal(count(world, S.Oil), 4);
});

test('adjacent lava and trapped water react into obsidian and steam', () => {
  const world = chamber();
  world.set(2, 2, S.Lava);
  world.set(3, 2, S.Water);
  const occupied = world.count();
  world.step();
  assert.equal(world.get(2, 2), S.Obsidian);
  assert.equal(world.get(3, 2), S.Steam);
  assert.equal(count(world, S.Lava), 0);
  assert.equal(count(world, S.Water), 0);
  assert.ok(world.life[world.index(3, 2)] >= 180);
  assert.equal(world.count(), occupied);
});

test('fire ignites wood, which burns down into fire after its fuel lifetime', () => {
  const world = chamber();
  world.set(2, 2, S.Fire, 500);
  world.set(3, 2, S.Wood);
  world.step();
  assert.equal(world.get(3, 2), S.Wood);
  assert.equal(world.life[world.index(3, 2)], 120);
  eventually(world, () => world.get(3, 2) === S.Fire, 125, 'wood must finish burning');
});

test('water extinguishes adjacent fire before its lifetime expires', () => {
  const world = chamber();
  world.set(2, 2, S.Fire, 500);
  world.set(3, 2, S.Water);
  world.step();
  assert.equal(count(world, S.Fire), 0);
  assert.equal(world.get(2, 2), S.Empty);
  // Extinguishing may turn the water into steam, but must not destroy it.
  assert.equal(count(world, S.Water) + count(world, S.Steam), 1);
});

test('water resets burning wood fuel without consuming the wood', () => {
  const world = chamber();
  world.set(2, 2, S.Wood, 80);
  world.set(3, 2, S.Water);
  world.step();
  assert.equal(world.get(2, 2), S.Wood);
  assert.equal(world.life[world.index(2, 2)], 0);
  assert.equal(count(world, S.Fire), 0);
  assert.equal(world.get(3, 2), S.Water);
});

test('ice eventually freezes trapped neighboring water', () => {
  const world = chamber();
  world.set(2, 2, S.Ice);
  world.set(3, 2, S.Water);
  eventually(world, () => world.get(3, 2) === S.Ice, 2000, 'water must freeze');
  assert.equal(count(world, S.Ice), 2);
  assert.equal(count(world, S.Water), 0);
});

for (const [name, heat] of [['fire', S.Fire], ['lava', S.Lava]]) {
  test(`${name} melts neighboring ice into water`, () => {
    const world = chamber();
    world.set(2, 2, heat, 500);
    world.set(3, 2, S.Ice);
    world.step();
    assert.equal(world.get(3, 2), S.Water);
    assert.equal(count(world, S.Ice), 0);
  });
}

test('acid corrodes wood but cannot eat its wall enclosure', () => {
  const world = chamber();
  world.set(2, 2, S.Acid);
  world.set(3, 2, S.Wood);
  const walls = positions(world, S.Wall);
  eventually(world, () => count(world, S.Wood) === 0, 1000, 'acid must corrode wood');
  advance(world, 1000);
  assert.deepEqual(positions(world, S.Wall), walls);
  assert.equal(count(world, S.Acid), 1);
  const [[x, y]] = positions(world, S.Acid);
  assert.equal(world.life[world.index(x, y)], 1, 'walls must not consume acid capacity');
});

test('plants consume neighboring water to grow', () => {
  const world = chamber();
  world.set(2, 2, S.Plant);
  world.set(3, 2, S.Water);
  eventually(world, () => world.get(3, 2) === S.Plant, 2000, 'plant must absorb water');
  assert.equal(count(world, S.Plant), 2);
  assert.equal(count(world, S.Water), 0);
});

test('a supported seed germinates after 35 ticks into a trunk and leaves', () => {
  const world = new World(35, 40, SEED);
  world.set(17, 36, S.Wood);
  world.set(17, 35, S.Seed);
  for (let age = 1; age <= 34; age++) {
    world.step();
    assert.equal(world.get(17, 35), S.Seed, `unheated seed must remain a seed at tick ${age}`);
    assert.equal(world.life[world.index(17, 35)], age, 'germination age increases each tick');
  }
  world.step();
  assert.equal(world.get(17, 35), S.Wood);
  assert.equal(count(world, S.Seed), 0);
  assert.equal(world.get(17, 34), S.Wood, 'trunk grows opposite gravity');
  assert.ok(count(world, S.Wood) > 2, 'seed grows beyond itself and its original support');
  assert.ok(count(world, S.Plant) > 0, 'seed grows leaves');
  assert.ok(positions(world, S.Plant).every(([, y]) => y < 35));
});

test('a seed can burn, be extinguished, and resume germination', () => {
  const world = new World(7, 9, SEED);
  world.set(3, 7, S.Wood);
  world.set(3, 6, S.Seed);
  advance(world, 5);
  world.ignite(3, 6);
  assert.equal(world.aux[world.index(3, 6)], S.Fire);
  world.set(4, 6, S.Water);
  world.step();
  assert.equal(world.aux[world.index(3, 6)], 0);
  assert.equal(world.get(3, 6), S.Seed);
  eventually(world, () => world.get(3, 6) === S.Wood, 100, 'extinguished seed can germinate');
});

test('unsupported seeds fall; a wall is not germination substrate', () => {
  const world = new World(7, 8, SEED);
  world.set(3, 1, S.Seed);
  world.step();
  assert.deepEqual(positions(world, S.Seed), [[3, 2]]);
  advance(world, 100);
  assert.equal(count(world, S.Seed), 1);
  assert.equal(count(world, S.Wood), 0);
  assert.equal(count(world, S.Plant), 0);
});

test('cloner remembers a neighboring material and copies it after the source is removed', () => {
  const world = chamber(7, 7);
  for (const [x, y] of [[3, 2], [4, 3], [3, 4], [2, 3]]) world.set(x, y, S.Empty);
  world.set(3, 3, S.Cloner);
  world.set(3, 2, S.Wood);
  world.step();
  assert.equal(world.aux[world.index(3, 3)], S.Wood);
  world.set(3, 2, S.Empty);
  eventually(world, () => count(world, S.Wood) === 4, 1000, 'cloner must fill its empty neighbors');
  assert.equal(world.get(3, 3), S.Cloner);
  assert.equal(count(world, S.Cloner), 1);
});

test('mites eat adjacent wood and move into the eaten cell', () => {
  const world = chamber();
  world.set(2, 2, S.Mite);
  world.set(3, 2, S.Wood);
  eventually(world, () => count(world, S.Wood) === 0, 100, 'mite must eat wood');
  assert.equal(world.get(3, 2), S.Mite);
  assert.equal(world.get(2, 2), S.Empty);
  assert.equal(count(world, S.Mite), 1);
});

test('fungus colonizes neighboring wood', () => {
  const world = chamber();
  world.set(2, 2, S.Fungus);
  world.set(3, 2, S.Wood);
  eventually(world, () => world.get(3, 2) === S.Fungus, 2000, 'fungus must colonize wood');
  assert.equal(count(world, S.Fungus), 2);
  assert.equal(count(world, S.Wood), 0);
});

for (const [name, gravity, gx, gy] of GRAVITIES) {
  test(`gravity ${name}: sand falls along gravity and settles at the boundary`, () => {
    const world = new World(9, 9, SEED);
    world.gravity = gravity;
    world.set(4, 4, S.Sand);
    world.step();
    assert.deepEqual(positions(world, S.Sand), [[4 + gx, 4 + gy]]);
    advance(world, 30);
    assert.deepEqual(positions(world, S.Sand), [[4 + gx * 4, 4 + gy * 4]]);
    assert.equal(world.count(), 1);
  });

  test(`gravity ${name}: gas rises against gravity`, () => {
    const world = new World(9, 9, SEED);
    world.gravity = gravity;
    world.set(4, 4, S.Gas);
    world.step();
    const [[x, y]] = positions(world, S.Gas);
    assert.equal((x - 4) * gx + (y - 4) * gy, -1);
    assert.equal(world.count(), 1);
  });

  test(`gravity ${name}: a loaded rocket launches opposite gravity with a material trail`, () => {
    const world = new World(13, 13, SEED);
    world.gravity = gravity;
    world.set(6, 6, S.Rocket);
    world.set(6 + gy, 6 - gx, S.Wood);
    world.step();
    assert.deepEqual(positions(world, S.Rocket), [[6 - gx, 6 - gy]]);
    assert.equal(world.get(6, 6), S.Wood);
    const rocketIndex = world.index(6 - gx, 6 - gy);
    assert.equal(world.aux[rocketIndex], S.Wood);
    assert.equal(world.life[rocketIndex], 79);
    world.step();
    assert.deepEqual(positions(world, S.Rocket), [[6 - gx * 2, 6 - gy * 2]]);
    assert.equal(world.get(6 - gx, 6 - gy), S.Wood);
    assert.equal(count(world, S.Wood), 3);
  });
}

test('mirrored circular brushes clip at both canvas edges without wrapping rows', () => {
  const world = new World(11, 7, SEED);
  world.paint(0, 0, 2, S.Sand, true);
  const expected = [];
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 11; x++) {
      if (x * x + y * y <= 4 || (10 - x) ** 2 + y * y <= 4) expected.push([x, y]);
    }
  }
  assert.deepEqual(positions(world, S.Sand), expected);
  assert.equal(world.count(), 12);
  assert.equal(world.cells.length, 77);
  const before = world.snapshot();
  world.paint(-20, -20, 2, S.Water, true, true);
  assert.deepEqual(world.snapshot(), before);
});

test('painting preserves existing cells unless replacing or erasing', () => {
  const world = new World(7, 7, SEED);
  world.set(3, 3, S.Wall);
  world.paint(3, 3, 1, S.Sand);
  assert.equal(world.get(3, 3), S.Wall);
  assert.equal(count(world, S.Sand), 4);
  world.paint(3, 3, 0, S.Water, false, true);
  assert.equal(world.get(3, 3), S.Water);
  world.paint(3, 3, 1, S.Empty);
  assert.equal(world.count(), 0);
});

test('continuous strokes fill every pixel between distant pointer events', () => {
  const world = new World(21, 21, SEED);
  world.line(1, 2, 19, 2, 0, S.Wall);
  world.line(2, 19, 2, 3, 0, S.Wall);
  world.line(3, 3, 18, 18, 0, S.Wall);
  for (let x = 1; x <= 19; x++) assert.equal(world.get(x, 2), S.Wall);
  for (let y = 3; y <= 19; y++) assert.equal(world.get(2, y), S.Wall);
  for (let n = 3; n <= 18; n++) assert.equal(world.get(n, n), S.Wall);
  const mirror = new World(21, 21, SEED);
  mirror.line(1, 1, 4, 18, 0, S.Sand, true);
  for (let y = 1; y <= 18; y++) {
    const x = Math.round(1 + 3 * (y - 1) / 17);
    assert.equal(mirror.get(x, y), S.Sand);
    assert.equal(mirror.get(20 - x, y), S.Sand);
  }
  mirror.line(10, 10, 10, 10, 0, S.Wall);
  assert.equal(mirror.get(10, 10), S.Wall, 'zero-length strokes paint a dot');
});

test('wind displaces mobile grains in its direction without moving static materials', () => {
  const world = new World(15, 9, SEED);
  world.set(3, 4, S.Sand, 17);
  world.set(4, 3, S.Wall);
  world.set(4, 5, S.Wood);
  for (let i = 0; i < 30 && world.get(3, 4) === S.Sand; i++) world.wind(3, 4, 3, 1, 0);
  const [[x, y]] = positions(world, S.Sand);
  assert.ok(x > 3, 'wind moves the grain rightward');
  assert.equal(y, 4);
  assert.equal(world.life[world.index(x, y)], 17);
  assert.equal(world.get(4, 3), S.Wall);
  assert.equal(world.get(4, 5), S.Wood);
  assert.equal(world.count(), 3);
  assert.equal(world.tick, 0, 'wind is an edit, not a simulation tick');
});

test('wind cannot push through walls; zero wind is a complete no-op', () => {
  const world = new World(9, 9, SEED);
  world.set(3, 4, S.Water);
  world.line(4, 0, 4, 8, 0, S.Wall);
  const before = world.snapshot();
  world.wind(3, 4, 3, 0, 0);
  assert.deepEqual(world.snapshot(), before);
  for (let i = 0; i < 40; i++) world.wind(3, 4, 3, 1, 0);
  assert.deepEqual(positions(world, S.Water), [[3, 4]]);
  assert.equal(count(world, S.Wall), 9);
});

test('new material IDs and palette labels preserve the original species contract', () => {
  assert.equal(S.Seed, 19);
  assert.deepEqual([S.Obsidian, S.GrassSeed, S.FlowerSeed, S.Grass, S.Flower], [21, 22, 23, 24, 25]);
  assert.equal(materials.length, 37);
  assert.equal(new Set(materials.map(material => material.id)).size, 37);
  assert.deepEqual([S.Seed, S.Obsidian, S.GrassSeed, S.FlowerSeed, S.Grass, S.Flower].map(id => materials.find(material => material.id === id).name), ['树种子', '黑曜石', '草种子', '花种子', '草', '花']);
});

for (const [name, gravity] of GRAVITIES) {
  test(`gravity ${name}: mobile water and lava react from every side and scan order`, () => {
    for (const [dx, dy] of CARDINALS) {
      for (const tick of [0, 1, 2]) {
        const world = new World(11, 11, SEED);
        world.gravity = gravity;
        world.tick = tick;
        world.set(5, 5, S.Lava);
        world.set(5 + dx, 5 + dy, S.Water);
        world.step();
        assert.equal(world.get(5, 5), S.Obsidian);
        assert.equal(world.get(5 + dx, 5 + dy), S.Steam, 'contact reacts before either particle can move');
        assert.equal(world.updated[world.index(5, 5)], world.tick);
        assert.equal(world.updated[world.index(5 + dx, 5 + dy)], world.tick);
        assert.equal(world.count(), 2);
        advance(world, 25);
        assert.deepEqual(positions(world, S.Obsidian), [[5, 5]], 'obsidian remains suspended without support');
      }
    }
  });
}

test('obsidian is noncombustible and windproof, but acid can corrode it', () => {
  const world = new World(9, 9, SEED);
  world.set(4, 4, S.Obsidian);
  world.ignite(4, 4);
  assert.equal(world.life[world.index(4, 4)], 0);
  world.set(4, 3, S.Fire, 500);
  advance(world, 20);
  world.wind(4, 4, 4, 1, 0);
  assert.deepEqual(positions(world, S.Obsidian), [[4, 4]]);
  const acid = chamber();
  acid.set(2, 2, S.Acid);
  acid.set(3, 2, S.Obsidian);
  eventually(acid, () => count(acid, S.Obsidian) === 0, 1000, 'acid must corrode obsidian');
});

for (const seedType of SEED_TYPES) {
  test(`seed ${seedType}: dry germination takes 35 ticks without spontaneous fire; water takes 18`, () => {
    for (const wet of [false, true]) {
      const world = chamber(7, 7);
      world.set(3, 4, S.Grass);
      world.set(3, 3, seedType);
      if (wet) world.set(4, 3, S.Water);
      const ticks = wet ? 18 : 35;
      for (let age = 1; age < ticks; age++) {
        world.step();
        assert.equal(world.get(3, 3), seedType);
        assert.equal(world.life[world.index(3, 3)], age * (wet ? 2 : 1));
        assert.equal(world.aux[world.index(3, 3)], 0);
        assert.equal(count(world, S.Fire), 0);
      }
      world.step();
      assert.equal(world.get(3, 3), seedType === S.Seed ? S.Wood : S.Grass);
      assert.equal(count(world, S.Fire), 0);
      if (wet) assert.equal(world.get(4, 3), S.Water);
    }
  });

  test(`seed ${seedType}: ignition, extinction, renewed growth, and burning out`, () => {
    const world = chamber(7, 7);
    world.set(3, 4, S.Grass);
    world.set(3, 3, seedType, 12);
    world.ignite(3, 3);
    assert.equal(world.life[world.index(3, 3)], 45, 'ignition replaces germination age');
    assert.equal(world.aux[world.index(3, 3)], S.Fire);
    world.set(4, 3, S.Water);
    world.step();
    assert.equal(world.get(3, 3), seedType);
    assert.equal(world.aux[world.index(3, 3)], 0);
    assert.equal(world.life[world.index(3, 3)], 2, 'extinguished seed starts a new germination age');
    eventually(world, () => world.get(3, 3) !== seedType, 35, 'extinguished seeds can grow');
    assert.equal(world.get(3, 3), seedType === S.Seed ? S.Wood : S.Grass);
    const burning = chamber();
    burning.set(2, 2, seedType, 30);
    burning.ignite(2, 2);
    advance(burning, 44);
    assert.equal(burning.get(2, 2), seedType);
    assert.equal(burning.life[burning.index(2, 2)], 1);
    burning.step();
    assert.equal(burning.get(2, 2), S.Fire);
  });

  test(`seed ${seedType}: motion, sinking, wind, and nongerminating walls`, () => {
    const world = new World(9, 9, SEED);
    world.set(4, 2, seedType, 12);
    world.aux[world.index(4, 2)] = S.Wood;
    world.move(4, 2, 4, 3);
    assert.equal(world.get(4, 3), seedType);
    assert.equal(world.life[world.index(4, 3)], 12);
    assert.equal(world.aux[world.index(4, 3)], S.Wood);
    world.set(4, 4, S.Water);
    assert.equal(world.move(4, 3, 4, 4), true, 'seeds sink into water');
    assert.equal(world.get(4, 3), S.Water);
    const wind = new World(15, 9, SEED);
    wind.set(4, 4, seedType, 12);
    for (let i = 0; i < 30 && wind.get(4, 4) === seedType; i++) wind.wind(4, 4, 3, 1, 0);
    assert.ok(positions(wind, seedType)[0][0] > 4);
    const unsupported = chamber();
    unsupported.set(2, 2, seedType);
    advance(unsupported, 100);
    assert.equal(unsupported.get(2, 2), seedType);
    assert.equal(unsupported.life[unsupported.index(2, 2)], 0);
  });
}

for (const type of [S.Grass, S.Flower]) {
  test(`mature material ${type}: static, combustible, and extinguishable`, () => {
    const world = new World(9, 9, SEED);
    world.set(4, 4, type);
    world.aux[world.index(4, 4)] = type === S.Flower ? 3 : 0;
    const original = world.cells.slice();
    advance(world, 10);
    world.wind(4, 4, 3, 1, 0);
    assert.deepEqual(world.cells, original);
    world.ignite(4, 4);
    assert.equal(world.life[world.index(4, 4)], 45);
    world.set(4, 3, S.Water);
    world.step();
    assert.equal(world.get(4, 4), type);
    assert.equal(world.life[world.index(4, 4)], 0);
    assert.equal(world.aux[world.index(4, 4)], type === S.Flower ? 3 : 0, 'water preserves petal hue');
    const burning = chamber();
    burning.set(2, 2, type);
    burning.ignite(2, 2);
    advance(burning, 45);
    assert.equal(burning.get(2, 2), S.Fire);
  });
}

for (const type of [S.GrassSeed, S.FlowerSeed, S.Grass, S.Flower]) {
  test(`new organic material ${type}: mites can eat it and cloners remember it`, () => {
    const world = chamber();
    world.set(2, 2, S.Mite);
    world.set(3, 2, type);
    eventually(world, () => count(world, type) === 0, 100, 'mite must eat new organic material');
    assert.equal(world.get(3, 2), S.Mite);
    const cloner = chamber();
    cloner.set(2, 2, S.Cloner);
    cloner.set(3, 2, type);
    cloner.step();
    assert.equal(cloner.aux[cloner.index(2, 2)], type);
    cloner.set(3, 2, S.Empty);
    eventually(cloner, () => count(cloner, type) > 0, 1000, 'cloner must copy remembered material');
  });
}

for (const [name, gravity, gx, gy] of GRAVITIES) {
  for (const seedType of SEED_TYPES) {
    test(`gravity ${name}, seed ${seedType}: connected and distinct mature geometry`, () => {
      const world = new World(121, 121, SEED);
      world.gravity = gravity;
      world.set(60 + gx, 60 + gy, S.Grass);
      world.set(60, 60, seedType, 34);
      const before = world.snapshot();
      world.step();
      const indices = growthIndices(world, before);
      assertConnected(world, indices, world.index(60, 60));
      const local = indices.map(i => {
        const dx = i % world.width - 60, dy = Math.floor(i / world.width) - 60;
        return [dx * gy - dy * gx, -dx * gx - dy * gy, world.cells[i]];
      });
      const height = Math.max(...local.map(([, h]) => h)) + 1;
      assert.ok(local.every(([, h]) => h >= 0), 'all growth is opposite gravity or at root level');
      if (seedType === S.Seed) {
        assert.ok(height >= 24 && height <= 44, `tree height ${height}`);
        assert.equal(world.get(60, 60), S.Wood);
        assert.equal(world.get(60 - gx, 60 - gy), S.Wood);
        assert.ok(count(world, S.Plant) > 100, 'full foliage, not a few scattered leaves');
        assertConnected(world, positions(world, S.Wood).map(([x, y]) => world.index(x, y)), world.index(60, 60));
        const wood = local.filter(([, , type]) => type === S.Wood);
        const trunkTop = Math.max(...wood.filter(([u]) => u === 0).map(([, h]) => h));
        for (let h = 0; h <= trunkTop; h++) assert.equal(world.get(60 - gx * h, 60 - gy * h), S.Wood, 'uninterrupted central trunk');
        assert.equal(wood.filter(([, h]) => h === 0).length, 5, 'wide rooted base');
        assert.equal(wood.filter(([, h]) => h === trunkTop).length, 1, 'tapered leader');
        assert.ok(wood.some(([u, h]) => u < -3 && h > 5));
        assert.ok(wood.some(([u, h]) => u > 3 && h > 5));
        const woodSet = new Set(wood.map(([u, h]) => `${u},${h}`));
        assert.ok(wood.some(([u, h]) => !woodSet.has(`${-u},${h}`)), 'branches are asymmetrical');
      } else if (seedType === S.GrassSeed) {
        assert.ok(height >= 4 && height <= 10, `grass height ${height}`);
        assert.ok(local.every(([, , type]) => type === S.Grass));
        const tips = local.filter(([, h]) => h >= 3);
        assert.ok(new Set(tips.map(([u]) => u)).size >= 5, 'a tuft has multiple separate blades');
      } else {
        assert.ok(height >= 10 && height <= 18, `flower height ${height}`);
        assert.ok(count(world, S.Flower) >= 15, 'a recognizable petal head');
        assert.ok(local.some(([u, h, type]) => Math.abs(u) >= 2 && h >= 3 && type === S.Grass), 'stalk has connected side leaves');
        const hues = new Set(positions(world, S.Flower).map(([x, y]) => world.aux[world.index(x, y)]));
        assert.equal(hues.size, 2, 'one hue plus golden center per bloom');
        assert.ok(hues.has(4));
        assert.ok([...hues].every(hue => hue >= 0 && hue <= 4 && validSpecies.has(hue)));
      }
      assert.ok(indices.every(i => world.updated[i] === world.tick), 'new growth does not move in the same tick');
    });

    test(`gravity ${name}, seed ${seedType}: clipping, solids, and blocked leaders are safe`, () => {
      for (const blocked of [false, true]) {
        const world = new World(31, 31, SEED);
        world.gravity = gravity;
        const x = 15 + gx * 12 - gy * 14, y = 15 + gy * 12 + gx * 14;
        world.set(x + gx, y + gy, S.Grass);
        world.set(x, y, seedType, 34);
        if (blocked) world.set(x - gx, y - gy, S.Obsidian, 123);
        // A barrier beside the growing plant keeps its nonzero life/aux intact.
        for (let h = 2; h < 23; h++) {
          world.set(x + gy * 2 - gx * h, y - gx * 2 - gy * h, S.Wall, 321);
          const i = world.index(x + gy * 2 - gx * h, y - gx * 2 - gy * h);
          if (i >= 0) world.aux[i] = S.Flower;
        }
        const before = world.snapshot();
        world.step();
        const indices = growthIndices(world, before);
        assertConnected(world, indices, world.index(x, y));
        for (let i = 0; i < before.cells.length; i++) {
          if (![S.Wall, S.Obsidian].includes(before.cells[i])) continue;
          assert.equal(world.cells[i], before.cells[i]);
          assert.equal(world.life[i], before.life[i]);
          assert.equal(world.aux[i], before.aux[i]);
        }
        if (blocked) assert.deepEqual(indices, [world.index(x, y)], 'no growth through the first blocked trunk cell');
        assert.equal(world.cells.length, 31 * 31);
        assert.ok(indices.every(i => validSpecies.has(world.cells[i])));
        const short = new World(9, 9, SEED);
        short.gravity = gravity;
        const bx = 4 - gx * 3, by = 4 - gy * 3;
        short.set(bx + gx, by + gy, S.Grass);
        short.set(bx, by, seedType, 34);
        const shortBefore = short.snapshot();
        short.step();
        const clipped = growthIndices(short, shortBefore);
        assertConnected(short, clipped, short.index(bx, by));
        assert.ok(clipped.length <= 2, 'the leader clips at the nearby boundary without wrapping');
      }
    });
  }
}

test('snapshots are detached copies and restore all persistent state', () => {
  const world = replayWorld();
  advance(world, 7);
  world.gravity = 2;
  const snapshot = world.snapshot();
  const expected = structuredClone(snapshot);
  world.set(0, 0, S.Fire, 12);
  world.life[1] = 456;
  world.aux[2] = S.Oil;
  world.gravity = 1;
  advance(world, 4);
  assert.deepEqual(snapshot, expected);
  world.restore(snapshot);
  assert.deepEqual(world.snapshot(), expected);
  assert.ok(world.updated.every(value => value === 0), 'restore invalidates per-tick update markers');
  world.cells[0] = S.Wall;
  world.life[0] = 123;
  world.aux[0] = S.Water;
  assert.deepEqual(snapshot, expected, 'restore must not alias the saved arrays');
});

test('serialization round-trips exact cells, lifetimes, aux, dimensions, gravity, tick, and RNG', () => {
  const world = replayWorld();
  advance(world, 7);
  world.gravity = 3;
  assert.ok(world.life.some(value => value > 0));
  assert.ok(world.aux.some(value => value > 0));
  const imported = new World(world.width, world.height, 999);
  imported.deserialize(world.serialize());
  assert.ok(imported.cells instanceof Uint8Array);
  assert.ok(imported.life instanceof Uint16Array);
  assert.ok(imported.aux instanceof Uint8Array);
  assert.deepEqual(imported.snapshot(), world.snapshot());
  assert.equal(imported.serialize(), world.serialize());
  const savedSeed = world.seed;
  for (let i = 0; i < 80; i++) {
    world.step();
    imported.step();
    assert.deepEqual(imported.snapshot(), world.snapshot(), `replay tick ${world.tick}`);
  }
  assert.notEqual(world.seed, savedSeed, 'replay actually consumes RNG state');
});

test('serialization preserves all valid species and integer boundary values', () => {
  const ids = [...validSpecies];
  const world = new World(8, 5, SEED);
  assert.ok(world.cells.length >= ids.length);
  ids.forEach((id, i) => {
    world.cells[i] = id;
    world.life[i] = i % 2 ? 65535 : 0;
    world.aux[i] = ids[ids.length - 1 - i];
  });
  world.tick = 0xffffff00;
  world.seed = 0xffffffff;
  world.gravity = 3;
  const imported = new World(8, 5, 1);
  imported.deserialize(world.serialize());
  assert.deepEqual(imported.snapshot(), world.snapshot());
});

test('growth snapshots and v1 saves replay deterministically across all three seed types', () => {
  const world = new World(161, 101, SEED);
  SEED_TYPES.forEach((type, index) => {
    const x = 30 + index * 50;
    world.set(x, 71, S.Grass);
    world.set(x, 70, type);
  });
  advance(world, 12);
  const saved = world.snapshot();
  const restored = new World(1, 1, 1);
  restored.restore(saved);
  const imported = new World(161, 101, 1);
  imported.deserialize(world.serialize());
  for (let tick = 0; tick < 55; tick++) {
    world.step();
    restored.step();
    imported.step();
    assert.deepEqual(restored.snapshot(), world.snapshot());
    assert.deepEqual(imported.snapshot(), world.snapshot());
  }
  assert.equal(count(world, S.Seed) + count(world, S.GrassSeed) + count(world, S.FlowerSeed), 0);
  assert.ok(count(world, S.Wood) > 30 && count(world, S.Plant) > 100);
  assert.ok(count(world, S.Grass) > 30 && count(world, S.Flower) > 15);
  assert.equal(imported.serialize(), world.serialize());
  assert.ok(saved.cells.includes(S.FlowerSeed), 'growth never mutates its snapshot');
});

test('growth varies with deterministic RNG, including all four whole-bloom petal hues', () => {
  const hues = new Set(), treeShapes = new Set();
  for (let n = 1; n <= 24; n++) {
    const world = new World(101, 71, SEED * n);
    world.set(25, 61, S.Grass);
    world.set(25, 60, S.Seed, 34);
    world.set(75, 61, S.Grass);
    world.set(75, 60, S.FlowerSeed, 34);
    world.step();
    treeShapes.add(JSON.stringify(positions(world, S.Wood)));
    const bloom = new Set(positions(world, S.Flower).map(([x, y]) => world.aux[world.index(x, y)]));
    assert.equal(bloom.size, 2);
    assert.ok(bloom.delete(4));
    hues.add([...bloom][0]);
  }
  assert.equal(treeShapes.size, 24, 'different seeds create distinct branch arrangements');
  assert.deepEqual([...hues].sort(), [0, 1, 2, 3]);
});

test('resize preserves top-left cells/life/aux exactly, clears new space, and crops right/bottom', () => {
  assert.deepEqual(canvasSizes, [300, 450, 600]);
  const world = new World(4, 3, SEED);
  const ids = [...validSpecies];
  for (let i = 0; i < world.cells.length; i++) {
    world.cells[i] = ids[(i + 12) % ids.length];
    world.life[i] = 65535 - i;
    world.aux[i] = ids[i];
    world.updated[i] = 77;
  }
  world.tick = 77;
  world.gravity = 3;
  const before = world.snapshot(), oldCells = world.cells;
  world.resize(6, 5);
  assert.notEqual(world.cells, oldCells);
  assert.deepEqual([world.tick, world.seed, world.gravity], [before.tick, before.seed, before.gravity]);
  assert.deepEqual([world.width, world.height], [6, 5]);
  for (const key of ['cells', 'life', 'aux']) {
    assert.equal(world[key].length, 30);
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 6; x++) assert.equal(world[key][y * 6 + x], x < 4 && y < 3 ? before[key][y * 4 + x] : 0, `${key} at ${x},${y}`);
    }
  }
  assert.equal(world.updated.length, 30);
  assert.ok(world.updated.every(value => value === 0));
  world.set(5, 4, S.Flower, 43);
  world.resize(3, 2);
  for (const key of ['cells', 'life', 'aux']) {
    assert.equal(world[key].length, 6);
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 3; x++) assert.equal(world[key][y * 3 + x], before[key][y * 4 + x]);
    }
  }
  assert.equal(world.updated.length, 6);
  assert.deepEqual([world.tick, world.seed, world.gravity], [before.tick, before.seed, before.gravity]);
  world.resize(6, 5);
  assert.equal(world.get(5, 4), S.Empty, 'cropped pixels do not reappear');
  world.restore(before);
  assert.deepEqual(world.snapshot(), before, 'dimension-changing restore recovers cropped data');
  world.cells[0] = S.Empty;
  assert.notEqual(world.cells[0], before.cells[0], 'restore keeps detached storage');
});

test('history undo/redo restores canvas dimensions and exact state across resize and import', () => {
  const world = new World(300, 300, SEED), reference = world;
  world.set(299, 299, S.Seed, 12);
  world.aux[world.index(299, 299)] = S.Fire;
  world.tick = 19;
  world.gravity = 2;
  const initial = world.snapshot(), history = new EditHistory();
  history.capture(world);
  world.resize(450, 450);
  world.set(449, 449, S.Flower);
  world.aux[world.index(449, 449)] = 4;
  const enlarged = world.snapshot();
  const source = new World(600, 600, SEED + 1);
  source.set(599, 599, S.Obsidian);
  source.set(350, 350, S.GrassSeed, 18);
  source.gravity = 1;
  history.capture(world);
  world.restore(World.fromSerialized(source.serialize()).snapshot());
  const imported = world.snapshot();
  assert.equal(world, reference, 'imports retain the shared world reference');
  assert.equal(history.undo(world), true);
  assert.deepEqual(world.snapshot(), enlarged);
  assert.equal(history.undo(world), true);
  assert.deepEqual(world.snapshot(), initial);
  assert.equal(history.redo(world), true);
  assert.deepEqual(world.snapshot(), enlarged);
  assert.equal(history.redo(world), true);
  assert.deepEqual(world.snapshot(), imported);
  assert.equal(world.updated.length, 600 * 600);
  assert.ok(world.updated.every(value => value === 0));
});

for (const size of canvasSizes) {
  test(`factory imports strict version 1 saves at ${size} square`, () => {
    const world = new World(size, size, SEED);
    world.set(0, 0, S.Seed, 12);
    world.set(size - 1, size - 1, size === 300 ? S.Steam : S.Obsidian, 180);
    // The 300 fixture uses only original IDs and the unchanged v1 schema.
    if (size !== 300) {
      world.set(10, 10, S.Flower);
      world.aux[world.index(10, 10)] = 4;
    }
    world.tick = 321;
    world.gravity = 2;
    const text = world.serialize();
    assert.equal(JSON.parse(text).version, 1);
    const imported = World.fromSerialized(text);
    assert.deepEqual(imported.snapshot(), world.snapshot());
    assert.ok(imported.cells instanceof Uint8Array && imported.life instanceof Uint16Array && imported.aux instanceof Uint8Array);
    if (size !== 300) assert.throws(() => new World(300, 300).deserialize(text), /尺寸不匹配/);
  });
}

test('factory rejects malformed dimensions before any typed-array allocation', t => {
  const badDimensions = [
    [null, null], [null, 300], [300, null], ['300', '300'], [300, '300'],
    [0, 0], [-300, -300], [300.5, 300.5], [301, 301], [300, 450],
    [600, 300], [601, 601], [1000000000, 1000000000], [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    [{ value: 300 }, 300], [[300], [300]], [undefined, undefined],
  ];
  let allocations = 0;
  for (const key of ['Uint8Array', 'Uint16Array', 'Uint32Array']) {
    t.mock.method(globalThis, key, function () { allocations++; throw new Error('unexpected allocation'); });
  }
  for (const [width, height] of badDimensions) {
    assert.throws(() => World.fromSerialized(JSON.stringify({ width, height })), /不是有效的/);
  }
  for (const text of ['null', '[]', '42', '"300"', '{}', '{broken']) assert.throws(() => World.fromSerialized(text));
  assert.equal(allocations, 0, 'untrusted dimensions never reach allocation');
});

test('factory delegates strict content validation and failed cross-size import is transactional', () => {
  const world = new World(300, 300, SEED);
  world.set(10, 10, S.Seed, 16);
  const before = world.snapshot(), updated = world.updated.slice();
  const source = new World(600, 600, SEED);
  const payload = JSON.parse(source.serialize());
  payload.aux[100] = 10;
  assert.throws(() => world.restore(World.fromSerialized(JSON.stringify(payload)).snapshot()), /不是有效的/);
  assert.deepEqual(world.snapshot(), before);
  assert.deepEqual(world.updated, updated);
  payload.aux[100] = 0;
  payload.cells.pop();
  assert.throws(() => World.fromSerialized(JSON.stringify(payload)), /不是有效的/);
  payload.cells.push(0);
  payload.version = 2;
  assert.throws(() => World.fromSerialized(JSON.stringify(payload)), /不是有效的/);
});

function fakeCanvas() {
  const context = {
    allocations: [], drawn: null,
    createImageData(width, height) {
      this.allocations.push([width, height]);
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData(image, x, y) { this.drawn = image; assert.equal(x, 0); assert.equal(y, 0); },
  };
  return { width: 0, height: 0, context, getContext(type) { assert.equal(type, '2d'); return context; } };
}

test('renderer reallocates after resize and differently sized restore, retaining world and canvas refs', () => {
  const world = new World(3, 2, SEED), canvas = fakeCanvas(), renderer = new Renderer(canvas, world);
  const initial = world.snapshot();
  renderer.draw();
  assert.equal(canvas.context.allocations.length, 1);
  world.resize(7, 5);
  world.set(6, 4, S.Obsidian);
  renderer.draw();
  assert.deepEqual([canvas.width, canvas.height, renderer.image.data.length], [7, 5, 140]);
  assert.equal(renderer.image.data.at(-1), 255, 'new far corner is painted');
  const image = renderer.image;
  renderer.draw();
  assert.equal(renderer.image, image, 'unchanged dimensions reuse ImageData');
  world.restore(initial);
  renderer.draw();
  assert.deepEqual([canvas.width, canvas.height, renderer.image.data.length], [3, 2, 24]);
  assert.deepEqual(canvas.context.allocations, [[3, 2], [7, 5], [3, 2]]);
  assert.equal(renderer.world, world);
  assert.equal(renderer.canvas, canvas);
  assert.equal(canvas.context.drawn, renderer.image);
});

test('renderer covers every species, flower hues/center, subtle obsidian, and marked burning seeds', () => {
  const world = new World(8, 5, SEED), renderer = new Renderer(fakeCanvas(), world);
  [...validSpecies].forEach((type, i) => { world.cells[i] = type; });
  renderer.draw();
  assert.ok(Array.from(renderer.image.data).every(Number.isFinite));
  const pixel = () => Array.from(renderer.image.data.slice(0, 3));
  const hues = new Set();
  for (let hue = 0; hue <= 4; hue++) {
    world.set(0, 0, S.Flower);
    world.aux[0] = hue;
    renderer.draw();
    hues.add(JSON.stringify(pixel()));
  }
  assert.equal(hues.size, 5, 'four petal hues and one golden center');
  assert.ok(pixel()[0] > pixel()[1] && pixel()[1] > pixel()[2], 'golden center');
  for (const type of SEED_TYPES) {
    world.set(0, 0, type);
    renderer.draw();
    const dormant = pixel();
    world.life[0] = 34;
    renderer.draw();
    assert.deepEqual(pixel(), dormant, 'germination age is not rendered as fire');
    world.ignite(0, 0);
    renderer.draw();
    assert.notDeepEqual(pixel(), dormant);
    assert.ok(pixel()[0] > 230 && pixel()[2] < 65);
  }
  for (const type of [S.Grass, S.Flower]) {
    world.set(0, 0, type);
    world.ignite(0, 0);
    renderer.draw();
    assert.ok(pixel()[0] > 230 && pixel()[2] < 65);
  }
  world.set(0, 0, S.Obsidian);
  renderer.draw();
  const dark = pixel();
  assert.ok(dark.every(channel => channel < 100));
  world.tick += 15;
  renderer.draw();
  assert.deepEqual(pixel(), dark, 'static deterministic obsidian shading');
  world.set(0, 0, S.Grass);
  renderer.draw();
  assert.ok(pixel()[1] > pixel()[0] && pixel()[1] > pixel()[2], 'grass is distinctly green');
});

const invalidImports = [
  ['unknown cell ID 10', value => { value.cells[0] = 10; }],
  ['unknown aux ID 10', value => { value.aux[0] = 10; }],
  ['out-of-range cell ID', value => { value.cells[0] = 256; }],
  ['negative cell ID', value => { value.cells[0] = -1; }],
  ['fractional cell ID', value => { value.cells[0] = 2.5; }],
  ['string cell ID', value => { value.cells[0] = '2'; }],
  ['null cell ID', value => { value.cells[0] = null; }],
  ['short cells array', value => { value.cells.pop(); }],
  ['long life array', value => { value.life.push(0); }],
  ['short aux array', value => { value.aux.pop(); }],
  ['non-array cells', value => { value.cells = {}; }],
  ['missing life array', value => { delete value.life; }],
  ['null aux array', value => { value.aux = null; }],
  ['negative life', value => { value.life[0] = -1; }],
  ['overflowing life', value => { value.life[0] = 65536; }],
  ['fractional life', value => { value.life[0] = 0.5; }],
  ['string aux ID', value => { value.aux[0] = '7'; }],
  ['wrong width', value => { value.width++; }],
  ['wrong height', value => { value.height++; }],
  ['same-area wrong dimensions', value => { value.width = 8; value.height = 32; }],
  ['null width', value => { value.width = null; }],
  ['null height', value => { value.height = null; }],
  ['string width', value => { value.width = '16'; }],
  ['missing height', value => { delete value.height; }],
  ['negative width', value => { value.width = -16; }],
  ['fractional height', value => { value.height = 16.5; }],
  ['negative gravity', value => { value.gravity = -1; }],
  ['out-of-range gravity', value => { value.gravity = 4; }],
  ['fractional gravity', value => { value.gravity = 1.5; }],
  ['string gravity', value => { value.gravity = '0'; }],
  ['negative tick', value => { value.tick = -1; }],
  ['overflowing tick', value => { value.tick = 0xffffff01; }],
  ['zero RNG seed', value => { value.seed = 0; }],
  ['overflowing RNG seed', value => { value.seed = 0x100000000; }],
  ['fractional RNG seed', value => { value.seed = 1.5; }],
  ['wrong format', value => { value.format = 'other'; }],
  ['unsupported version', value => { value.version = 2; }],
];

for (const [name, mutate] of invalidImports) {
  test(`invalid import is transactional: ${name}`, () => {
    const world = replayWorld();
    advance(world, 5);
    const before = world.snapshot();
    const updated = world.updated.slice();
    const payload = JSON.parse(world.serialize());
    mutate(payload);
    let error;
    try { world.deserialize(JSON.stringify(payload)); } catch (caught) { error = caught; }
    assert.deepEqual(world.snapshot(), before, 'rejected imports must preserve persistent state');
    assert.deepEqual(world.updated, updated, 'rejected imports must preserve update markers');
    assert.ok(error instanceof Error, 'invalid imports must throw');
  });
}

for (const text of ['{broken json', 'null', '[]']) {
  test(`malformed import is transactional: ${text}`, () => {
    const world = replayWorld();
    advance(world, 3);
    const before = world.snapshot();
    const updated = world.updated.slice();
    assert.throws(() => world.deserialize(text));
    assert.deepEqual(world.snapshot(), before);
    assert.deepEqual(world.updated, updated);
  });
}

test('edit history undo/redo restores exact state and RNG across multiple edits', () => {
  const world = replayWorld();
  const history = new EditHistory();
  const initial = world.snapshot();
  assert.equal(history.undo(world), false);
  assert.equal(history.redo(world), false);
  history.capture(world);
  advance(world, 5);
  world.gravity = 1;
  world.paint(12, 3, 1, S.Acid);
  const first = world.snapshot();
  history.capture(world);
  advance(world, 7);
  world.gravity = 2;
  const second = world.snapshot();
  assert.equal(history.undo(world), true);
  assert.deepEqual(world.snapshot(), first);
  assert.equal(history.undo(world), true);
  assert.deepEqual(world.snapshot(), initial);
  assert.equal(history.undo(world), false);
  assert.equal(history.redo(world), true);
  assert.deepEqual(world.snapshot(), first);
  assert.equal(history.redo(world), true);
  assert.deepEqual(world.snapshot(), second);
  assert.equal(history.redo(world), false);
});

test('a new captured edit discards redo history and history respects its limit', () => {
  const world = new World(5, 5, SEED);
  const history = new EditHistory(2);
  for (let x = 0; x < 3; x++) {
    history.capture(world);
    world.set(x, 0, S.Wall);
  }
  assert.equal(history.past.length, 2);
  assert.equal(history.undo(world), true);
  assert.equal(world.count(), 2);
  assert.equal(history.undo(world), true);
  assert.equal(world.count(), 1);
  assert.equal(history.undo(world), false);
  history.capture(world);
  world.set(4, 4, S.Sand);
  const branch = world.snapshot();
  assert.equal(history.redo(world), false);
  assert.deepEqual(world.snapshot(), branch);
});

test('timeline records intervals, rewinds, truncates the future, and replays deterministically', () => {
  const world = replayWorld();
  const timeline = new Timeline(12, 5);
  timeline.reset(world);
  const snapshots = [world.snapshot()];
  for (let i = 0; i < 30; i++) {
    world.step();
    timeline.record(world);
    snapshots.push(world.snapshot());
  }
  assert.deepEqual(timeline.frames.map(frame => frame.tick), [0, 5, 10, 15, 20, 25, 30]);
  assert.equal(timeline.seconds, 1);
  assert.equal(timeline.rewind(world, 17), true);
  assert.equal(world.tick, 10, 'rewind chooses the latest saved frame at or before target tick 13');
  assert.deepEqual(world.snapshot(), snapshots[10]);
  assert.deepEqual(timeline.frames.map(frame => frame.tick), [0, 5, 10]);
  while (world.tick < 30) {
    world.step();
    timeline.record(world);
    assert.deepEqual(world.snapshot(), snapshots[world.tick], `replayed tick ${world.tick}`);
  }
});

test('timeline limits retained frames, falls back to the oldest, and resets cleanly', () => {
  const world = replayWorld();
  const timeline = new Timeline(3, 4);
  timeline.reset(world);
  assert.equal(timeline.seconds, 0);
  assert.equal(timeline.rewind(world), false);
  for (let i = 0; i < 16; i++) {
    world.step();
    timeline.record(world);
  }
  assert.deepEqual(timeline.frames.map(frame => frame.tick), [8, 12, 16]);
  const oldest = structuredClone(timeline.frames[0]);
  assert.equal(timeline.seconds, 8 / 30);
  assert.equal(timeline.rewind(world, 100), true);
  assert.deepEqual(world.snapshot(), oldest);
  assert.equal(timeline.frames.length, 1);
  assert.equal(timeline.rewind(world), false);
  world.step();
  timeline.reset(world);
  assert.equal(timeline.frames.length, 1);
  assert.deepEqual(timeline.frames[0], world.snapshot());
  assert.equal(timeline.seconds, 0);
});

const ECOLOGY_TYPES = [S.Moisture, S.Sugar, S.Nitrogen, S.Soil, S.Kelp, S.Vine, S.Mycelium, S.BubbleCap, S.Worm, S.Ant, S.Snail, S.Shrimp, S.Coral];
const ECOLOGY_PLANTS = [S.Kelp, S.Vine, S.Mycelium, S.BubbleCap];
const ANIMALS = [S.Worm, S.Ant, S.Snail, S.Shrimp];

test('ecology IDs extend the v1 species contract without using reserved ID 10', () => {
  assert.deepEqual(ECOLOGY_TYPES, Array.from({ length: 13 }, (_, i) => 26 + i));
  assert.equal(validSpecies.size, 38);
  assert.equal(materials.length, 37);
  assert.ok(ECOLOGY_TYPES.every(id => validSpecies.has(id)));
  const world = new World(13, 1, SEED);
  ECOLOGY_TYPES.forEach((type, x) => world.set(x, 0, type));
  assert.deepEqual(Array.from(world.cells), ECOLOGY_TYPES);
  assert.deepEqual(Array.from(world.life), [120, ...Array(12).fill(0)]);
  assert.ok(world.aux.every(value => value === 0));
});

for (const type of [S.Kelp, S.Shrimp, S.Coral]) {
  test(`aquatic material ${type} paints water with mirrored lines but never replaces solids`, () => {
    const world = new World(20, 10, SEED);
    world.cells.fill(S.Water);
    world.life.fill(71);
    world.aux.fill(S.Flower);
    for (const x of [2, 17]) world.set(x, 5, S.Wall, 123);
    world.line(1, 5, 3, 5, 0, type, true);
    for (const x of [1, 3, 16, 18]) {
      assert.equal(world.get(x, 5), type);
      assert.equal(world.life[world.index(x, 5)], 0);
      assert.equal(world.aux[world.index(x, 5)], 0);
    }
    for (const x of [2, 17]) {
      assert.equal(world.get(x, 5), S.Wall);
      assert.equal(world.life[world.index(x, 5)], 123);
    }
    assert.equal(count(world, S.Water), 194);
    world.paint(7, 5, 0, S.Sand);
    assert.equal(world.get(7, 5), S.Water);
    assert.equal(world.life[world.index(7, 5)], 71);
    assert.equal(world.aux[world.index(7, 5)], S.Flower);
  });
}

for (const [name, gravity, gx, gy] of GRAVITIES) {
  test(`ecology gravity ${name}: coral branches into water only and never disturbs solids`, t => {
    const reef = chamber(11, 11);
    reef.gravity = gravity;
    reef.set(5, 5, S.Coral);
    reef.set(5 - gx, 5 - gy, S.Water);
    reef.set(5 + gx, 5 + gy, S.Wall, 123);
    t.mock.method(reef, 'random', () => 0);
    reef.growEcology(5, 5, reef.index(5, 5), S.Coral);
    assert.equal(reef.get(5 - gx, 5 - gy), S.Coral);
    assert.equal(reef.get(5 + gx, 5 + gy), S.Wall);
    assert.equal(reef.life[reef.index(5 + gx, 5 + gy)], 123);
    const dry = chamber(11, 11);
    dry.gravity = gravity;
    dry.set(5, 5, S.Coral);
    advance(dry, 200);
    assert.deepEqual(positions(dry, S.Coral), [[5, 5]]);
    assert.equal(dry.count(), 121);
    const burning = chamber(11, 11);
    burning.set(5, 5, S.Coral);
    burning.ignite(5, 5);
    assert.equal(burning.life[burning.index(5, 5)], 0);
    burning.set(6, 5, S.Fire, 500);
    advance(burning, 600);
    assert.equal(burning.get(5, 5), S.Coral);
    assert.equal(count(burning, S.Fire), 0);
  });
}

test('coral grows a new branch through adjacent water during a real step', () => {
  const world = chamber(11, 11);
  world.set(5, 5, S.Coral);
  world.set(5, 4, S.Water);
  eventually(world, () => count(world, S.Coral) === 2, 3000, 'coral branches into adjacent water');
  assert.equal(world.get(5, 4), S.Coral);
  assert.equal(count(world, S.Water), 0);
  assert.equal(count(world, S.Fire), 0);
});

test('trapped moisture lasts 120 ticks and condenses into one water cell', () => {
  const world = chamber();
  world.set(2, 2, S.Moisture);
  advance(world, 119);
  assert.equal(world.get(2, 2), S.Moisture);
  assert.equal(world.life[world.index(2, 2)], 1);
  world.step();
  assert.equal(world.get(2, 2), S.Water);
  assert.equal(world.life[world.index(2, 2)], 0);
  assert.equal(world.count(), 25);
});

for (const [name, gravity, gx, gy] of GRAVITIES) {
  test(`ecology gravity ${name}: mist rises and granular nutrients/soil fall once`, () => {
    for (const type of [S.Moisture, S.Sugar, S.Nitrogen, S.Soil]) {
      const world = new World(11, 11, SEED);
      world.gravity = gravity;
      world.set(5, 5, type);
      if (type === S.Soil) { world.life[60] = 123; world.aux[60] = S.Nitrogen; }
      world.step();
      const [[x, y]] = positions(world, type);
      assert.equal((x - 5) * gx + (y - 5) * gy, type === S.Moisture ? -1 : 1);
      assert.equal(world.count(), 1);
      assert.equal(world.updated[world.index(x, y)], 1);
      if (type === S.Moisture) assert.equal(world.life[world.index(x, y)], 119);
      if (type === S.Soil) {
        assert.equal(world.life[world.index(x, y)], 123);
        assert.equal(world.aux[world.index(x, y)], S.Nitrogen);
        assert.equal(count(world, S.Fire), 0);
      }
    }
  });

  test(`ecology gravity ${name}: mist hydrates soil and never erases lava`, () => {
    for (const [dx, dy] of CARDINALS) {
      for (const tick of [0, 1, 2]) {
        const soil = chamber(7, 7);
        soil.gravity = gravity;
        soil.tick = tick;
        soil.set(3, 3, S.Soil);
        soil.set(3 + dx, 3 + dy, S.Moisture);
        soil.step();
        assert.equal(count(soil, S.Soil), 1);
        const [[sx, sy]] = positions(soil, S.Soil);
        assert.equal(soil.life[soil.index(sx, sy)], 240);
        assert.equal(count(soil, S.Moisture), 0);
        assert.equal(count(soil, S.Water), 0);
        const lava = new World(11, 11, SEED);
        lava.gravity = gravity;
        lava.tick = tick;
        lava.set(5, 5, S.Lava);
        lava.set(5 + dx, 5 + dy, S.Moisture);
        lava.step();
        assert.equal(lava.get(5, 5), S.Obsidian);
        assert.equal(lava.get(5 + dx, 5 + dy), S.Steam);
        assert.equal(lava.count(), 2);
      }
    }
  });

  test(`ecology gravity ${name}: kelp consumes only the bounded water column`, () => {
    const world = chamber(11, 11);
    world.gravity = gravity;
    world.set(5, 5, S.Kelp);
    world.set(5 - gx, 5 - gy, S.Water);
    world.set(5 - gx * 2, 5 - gy * 2, S.Water);
    const walls = positions(world, S.Wall);
    eventually(world, () => count(world, S.Kelp) === 3, 1500, 'kelp must grow against gravity through water');
    assert.equal(count(world, S.Water), 0);
    assert.deepEqual(positions(world, S.Wall), walls);
    assert.equal(world.get(5 - gx * 2, 5 - gy * 2), S.Kelp);
    assert.equal(world.updated[world.index(5 - gx * 2, 5 - gy * 2)], world.tick);
    advance(world, 100);
    assert.equal(count(world, S.Kelp), 3);
    const dry = new World(11, 11, SEED);
    dry.gravity = gravity;
    dry.set(5, 5, S.Kelp);
    advance(dry, 500);
    assert.deepEqual(positions(dry, S.Kelp), [[5, 5]], 'kelp cannot grow on dry land');
  });

  test(`ecology gravity ${name}: vines climb supports without floating or overwriting them`, () => {
    const world = new World(21, 21, SEED);
    world.gravity = gravity;
    for (let h = 0; h < 6; h++) world.set(10 + gy - gx * h, 10 - gx - gy * h, S.Wall, 123);
    world.set(10, 10, S.Vine);
    const before = world.snapshot();
    eventually(world, () => world.get(10 - gx * 5, 10 - gy * 5) === S.Vine, 2500, 'vine climbs beside a wall');
    for (const [x, y] of positions(world, S.Vine)) {
      assert.ok(CARDINALS.some(([dx, dy]) => world.get(x + dx, y + dy) === S.Wall), 'each segment touches support');
    }
    assertConnected(world, positions(world, S.Vine).map(([x, y]) => world.index(x, y)), world.index(10, 10));
    for (let i = 0; i < before.cells.length; i++) if (before.cells[i] === S.Wall) {
      assert.equal(world.cells[i], S.Wall);
      assert.equal(world.life[i], 123);
    }
    const floating = new World(11, 11, SEED);
    floating.gravity = gravity;
    floating.set(5, 5, S.Vine);
    advance(floating, 500);
    assert.deepEqual(positions(floating, S.Vine), [[5, 5]]);
  });

  test(`ecology gravity ${name}: bubble caps form connected mature mushrooms only once`, () => {
    const world = new World(31, 31, SEED);
    world.gravity = gravity;
    world.set(15 + gx, 15 + gy, S.Wood);
    world.set(15, 15, S.BubbleCap);
    world.set(15 + gy, 15 - gx, S.Moisture);
    world.tick = 29;
    const before = world.snapshot();
    // Keep the nearby mist still while the deterministic sprouting tick is tested.
    world.updated[world.index(15 + gy, 15 - gx)] = 30;
    world.step();
    const indices = growthIndices(world, before);
    assertConnected(world, indices, world.index(15, 15));
    const wood = indices.filter(i => world.cells[i] === S.Wood);
    assert.ok(wood.length >= 4 && wood.length <= 7, `stem height ${wood.length}`);
    const caps = positions(world, S.BubbleCap);
    assert.ok(caps.length >= 15, 'cap has a rounded head, not a single tip');
    const widths = caps.map(([x, y]) => (x - 15) * gy - (y - 15) * gx);
    assert.ok(Math.max(...widths) >= 3 && Math.max(...widths) <= 4);
    assert.equal(Math.min(...widths), -Math.max(...widths));
    for (const [x, y] of caps) {
      const i = world.index(x, y);
      assert.equal(world.aux[i], S.BubbleCap);
      assert.equal(world.life[i], 0);
      assert.equal(world.updated[i], 30);
    }
    world.set(15 + gy, 15 - gx, S.Empty);
    const shape = world.cells.slice();
    advance(world, 120);
    assert.deepEqual(world.cells, shape);
  });
}

for (const nutrient of [S.Sugar, S.Nitrogen]) {
  test(`soil stores one nutrient ${nutrient}, stays wet beside water, and dries slowly`, () => {
    const world = chamber(7, 7);
    world.set(3, 3, S.Soil);
    world.set(4, 3, nutrient);
    world.set(2, 3, nutrient);
    world.set(3, 2, S.Water);
    world.step();
    assert.equal(world.aux[world.index(3, 3)], nutrient);
    assert.equal(count(world, nutrient), 1, 'storage has room for only one grain');
    assert.equal(world.life[world.index(3, 3)], 240);
    advance(world, 31);
    assert.equal(count(world, nutrient), 1, 'full soil does not keep consuming food');
    assert.equal(world.life[world.index(3, 3)], 240);
    for (const [x, y] of positions(world, S.Water)) world.set(x, y, S.Wall);
    advance(world, 8);
    assert.equal(world.life[world.index(3, 3)], 239);
    advance(world, 239 * 8);
    assert.equal(world.life[world.index(3, 3)], 0);
    assert.equal(world.get(3, 3), S.Soil);
    assert.equal(count(world, S.Fire), 0);
    assert.equal(world.aux[world.index(3, 3)], nutrient);
  });

  test(`nutrient ${nutrient} sinks through water while conserving particle state`, () => {
    const world = chamber();
    world.set(2, 1, nutrient);
    world.set(2, 2, S.Water, 71);
    world.aux[world.index(2, 2)] = S.Grass;
    world.step();
    assert.equal(world.get(2, 2), nutrient);
    assert.equal(world.get(2, 1), S.Water);
    assert.equal(world.life[world.index(2, 1)], 71);
    assert.equal(world.aux[world.index(2, 1)], S.Grass);
    assert.equal(count(world, nutrient), 1);
    assert.equal(count(world, S.Water), 1);
  });
}

for (const seedType of SEED_TYPES) {
  test(`ecology seed ${seedType}: dry soil takes 35 ticks; wet soil or mist takes 18`, () => {
    for (const wet of ['dry', 'soil', 'mist']) {
      const world = chamber(7, 7);
      world.set(3, 4, S.Soil, wet === 'soil' ? 240 : 0);
      world.set(3, 3, seedType);
      if (wet === 'mist') world.set(4, 3, S.Moisture);
      const ticks = wet === 'dry' ? 35 : 18;
      advance(world, ticks - 1);
      assert.equal(world.get(3, 3), seedType);
      assert.equal(world.life[world.index(3, 3)], (ticks - 1) * (wet === 'dry' ? 1 : 2));
      world.step();
      assert.equal(world.get(3, 3), seedType === S.Seed ? S.Wood : S.Grass);
      assert.equal(count(world, S.Fire), 0);
    }
  });

  for (const nutrient of [S.Sugar, S.Nitrogen]) {
    test(`ecology seed ${seedType}: nutrient ${nutrient} gives one consumed +8 bonus`, () => {
      for (const stored of [false, true]) {
        const world = chamber(7, 7);
        world.set(3, 4, S.Soil, 240);
        world.set(3, 3, seedType);
        if (stored) world.aux[world.index(3, 4)] = nutrient;
        else world.set(4, 3, nutrient);
        world.step();
        assert.equal(world.life[world.index(3, 3)], 10);
        assert.equal(world.aux[world.index(3, 4)], 0);
        assert.equal(count(world, nutrient), 0);
        world.step();
        assert.equal(world.life[world.index(3, 3)], 12, 'no repeated bonus from the consumed grain');
        advance(world, 11);
        assert.equal(world.get(3, 3), seedType);
        assert.equal(world.life[world.index(3, 3)], 34);
        world.step();
        assert.equal(world.get(3, 3), seedType === S.Seed ? S.Wood : S.Grass);
        assert.equal(world.aux[world.index(3, 3)], 0);
      }
    });
  }
}

for (const host of [S.Soil, S.Wood]) {
  test(`mycelium requires moisture to colonize host ${host} and clears host state`, () => {
    const world = chamber(7, 7);
    world.set(3, 3, S.Mycelium);
    world.set(4, 3, host);
    advance(world, 400);
    assert.equal(world.get(4, 3), host, 'dry mycelium cannot colonize');
    world.set(3, 2, S.Water);
    if (host === S.Soil) {
      world.life[world.index(4, 3)] = 240;
      world.aux[world.index(4, 3)] = S.Nitrogen;
    } else world.aux[world.index(4, 3)] = S.Sugar;
    eventually(world, () => world.get(4, 3) === S.Mycelium, 1000, 'wet mycelium consumes its host');
    assert.equal(count(world, S.Mycelium), 2);
    assert.equal(world.life[world.index(4, 3)], 0);
    assert.equal(world.aux[world.index(4, 3)], 0);
    assert.equal(world.updated[world.index(4, 3)], world.tick);
    assert.equal(count(world, S.Fire), 0);
    assert.equal(count(world, S.Wall), 46);
  });
}

test('wet soil alone permits mycelium spread without free water or mist', () => {
  const world = chamber();
  world.set(2, 2, S.Mycelium);
  world.set(3, 2, S.Soil, 240);
  eventually(world, () => world.get(3, 2) === S.Mycelium, 1000, 'wet soil supports fungal colonization');
  assert.equal(world.life[world.index(3, 2)], 0);
  assert.equal(count(world, S.Mycelium), 2);
});

for (const type of [S.Kelp, S.Vine, S.Mycelium]) {
  test(`ecology growth ${type}: nutrients boost a single generation and are consumed`, t => {
    for (const nutrient of [S.Sugar, S.Nitrogen]) {
      const world = chamber(9, 9);
      world.set(4, 4, type);
      world.set(4, 3, type === S.Kelp ? S.Water : type === S.Mycelium ? S.Soil : S.Empty);
      world.set(5, 4, nutrient);
      if (type === S.Mycelium) world.life[world.index(4, 3)] = 240;
      t.mock.method(world, 'random', () => 0.05);
      world.step();
      assert.equal(world.get(4, 3), type, 'nutrient makes a draw above the base growth chance succeed');
      assert.equal(count(world, nutrient), 0);
      assert.equal(count(world, type), 2);
      assert.equal(world.life[world.index(4, 3)], 0);
      assert.equal(world.updated[world.index(4, 3)], 1);
      world.set(4, 2, type === S.Kelp ? S.Water : type === S.Mycelium ? S.Soil : S.Empty);
      if (type === S.Mycelium) world.life[world.index(4, 2)] = 240;
      world.step();
      assert.equal(count(world, type), 2, 'consumed nutrients do not keep boosting growth');
    }
  });
}

for (const [name, gravity, gx, gy] of GRAVITIES) {
  test(`ecology gravity ${name}: blocked and boundary mushroom growth never disconnects`, () => {
    for (const edge of [false, true]) {
      const world = new World(19, 19, SEED);
      world.gravity = gravity;
      const x = 9 - gx * (edge ? 8 : 0), y = 9 - gy * (edge ? 8 : 0);
      world.set(x + gx, y + gy, S.Wood);
      world.set(x, y, S.BubbleCap);
      world.set(x + gy, y - gx, S.Moisture);
      if (!edge) world.set(x - gx, y - gy, S.Obsidian, 123);
      world.tick = 29;
      world.updated[world.index(x + gy, y - gx)] = 30;
      const before = world.snapshot();
      world.step();
      assert.deepEqual(world.cells, before.cells, 'a blocked stem leaves the starter intact');
      assert.deepEqual(world.life, before.life);
      assert.equal(world.get(x, y), S.BubbleCap);
      assert.equal(world.aux[world.index(x, y)], 0);
    }
    const clipped = new World(25, 25, SEED);
    clipped.gravity = gravity;
    const x = 12 + gy * 11, y = 12 - gx * 11;
    clipped.set(x + gx, y + gy, S.Wood);
    clipped.set(x, y, S.BubbleCap);
    clipped.set(x - gy, y + gx, S.Moisture);
    for (let h = 4; h < 11; h++) clipped.set(x - gy * 2 - gx * h, y + gx * 2 - gy * h, S.Obsidian, 123);
    clipped.tick = 29;
    clipped.updated[clipped.index(x - gy, y + gx)] = 30;
    const before = clipped.snapshot();
    clipped.step();
    assertConnected(clipped, growthIndices(clipped, before), clipped.index(x, y));
    for (let i = 0; i < before.cells.length; i++) if (before.cells[i] === S.Obsidian) {
      assert.equal(clipped.cells[i], S.Obsidian);
      assert.equal(clipped.life[i], 123);
    }
    assert.equal(clipped.cells.length, 625);
  });

  test(`ecology gravity ${name}: worms swap wet soil without losing substrate state`, () => {
    const world = chamber(9, 9);
    world.gravity = gravity;
    world.set(4, 4, S.Worm);
    world.set(4 + gy, 4 - gx, S.Soil, 175);
    world.aux[world.index(4 + gy, 4 - gx)] = S.Nitrogen;
    world.set(4 - gy, 4 + gx, S.Soil);
    const walls = positions(world, S.Wall);
    advance(world, 2);
    assert.deepEqual(positions(world, S.Worm), [[4, 4]]);
    world.step();
    assert.deepEqual(positions(world, S.Worm), [[4 + gy, 4 - gx]]);
    assert.equal(world.get(4, 4), S.Soil);
    assert.equal(world.life[world.index(4, 4)], 175);
    assert.equal(world.aux[world.index(4, 4)], S.Nitrogen);
    assert.equal(world.life[world.index(4 + gy, 4 - gx)], 0);
    assert.equal(count(world, S.Soil), 2);
    assert.deepEqual(positions(world, S.Wall), walls);
    assert.equal(world.count(), 81);
  });

  test(`ecology gravity ${name}: unsupported animals fall instead of flying`, () => {
    for (const type of ANIMALS) {
      const world = new World(11, 11, SEED);
      world.gravity = gravity;
      world.set(5, 5, type);
      const interval = type === S.Snail ? 8 : type === S.Shrimp ? 1 : 3;
      advance(world, interval - 1);
      assert.deepEqual(positions(world, type), [[5, 5]]);
      world.step();
      assert.deepEqual(positions(world, type), [[5 + gx, 5 + gy]]);
      assert.equal(world.count(), 1);
      assert.equal(world.life[world.index(5 + gx, 5 + gy)], type === S.Shrimp ? 1 : 0);
    }
  });

  test(`ecology gravity ${name}: shrimp swap water while preserving water state`, () => {
    const world = chamber(9, 9);
    world.gravity = gravity;
    world.set(4, 4, S.Shrimp, 80);
    world.set(4 - gx, 4 - gy, S.Water, 71);
    world.aux[world.index(4 - gx, 4 - gy)] = S.Grass;
    world.step();
    assert.equal(world.get(4 - gx, 4 - gy), S.Shrimp);
    assert.equal(world.life[world.index(4 - gx, 4 - gy)], 0);
    assert.equal(world.get(4, 4), S.Water);
    assert.equal(world.life[world.index(4, 4)], 71);
    assert.equal(world.aux[world.index(4, 4)], S.Grass);
    advance(world, 150);
    assert.equal(count(world, S.Shrimp), 1);
    assert.equal(count(world, S.Water), 1);
    const [[wx, wy]] = positions(world, S.Water);
    assert.equal(world.life[world.index(wx, wy)], 71);
    assert.equal(world.aux[world.index(wx, wy)], S.Grass);
    assert.equal(world.count(), 81);
  });
}

test('bubble cap starters need moisture, a substrate, and the 30-tick sprouting interval', () => {
  for (const support of [S.Soil, S.Wood, S.Mycelium]) {
    const world = new World(25, 25, SEED);
    world.set(12, 19, support);
    world.set(12, 18, S.BubbleCap);
    world.line(0, 20, 24, 20, 0, S.Wall);
    advance(world, 60);
    assert.equal(count(world, S.BubbleCap), 1, 'dry starters stay dormant');
    world.set(13, 18, S.Moisture);
    world.tick = 28;
    world.updated[world.index(13, 18)] = 29;
    world.step();
    assert.equal(count(world, S.BubbleCap), 1, 'wet growth waits for tick 30');
    world.updated[world.index(13, 18)] = 30;
    world.step();
    assert.ok(count(world, S.BubbleCap) > 1);
  }
  const floating = new World(19, 19, SEED);
  floating.set(9, 9, S.BubbleCap);
  floating.set(10, 9, S.Moisture);
  floating.tick = 29;
  floating.updated[floating.index(10, 9)] = 30;
  floating.step();
  assert.equal(count(floating, S.BubbleCap), 1);
  assert.equal(count(floating, S.Wood), 0);
});

test('ants follow nearby sugar along supported surfaces and consume it every three ticks', () => {
  const world = chamber(15, 7);
  for (let x = 1; x <= 13; x++) world.set(x, 3, S.Empty);
  world.set(4, 3, S.Ant);
  world.set(8, 3, S.Sugar);
  const walls = positions(world, S.Wall);
  advance(world, 2);
  assert.deepEqual(positions(world, S.Ant), [[4, 3]]);
  world.step();
  assert.deepEqual(positions(world, S.Ant), [[5, 3]], 'food at radius four biases the crawl');
  advance(world, 9);
  assert.equal(count(world, S.Sugar), 0);
  assert.equal(count(world, S.Ant), 1);
  assert.deepEqual(positions(world, S.Wall), walls);
  assert.ok(positions(world, S.Ant).every(([x, y]) => world.surfaceAt(x, y)));
});

for (const food of [S.Grass, S.Flower, S.Plant, S.Kelp, S.Vine]) {
  test(`snails graze greenery ${food} only on their eight-tick cadence`, () => {
    const world = chamber();
    world.set(2, 2, S.Snail);
    world.set(3, 2, food);
    advance(world, 7);
    assert.equal(world.get(3, 2), food);
    assert.equal(world.get(2, 2), S.Snail);
    world.step();
    assert.equal(count(world, food), 0);
    assert.equal(world.get(3, 2), S.Snail);
    assert.equal(world.get(2, 2), S.Empty);
    assert.equal(world.life[world.index(3, 2)], 0);
  });
}

for (const type of ANIMALS) {
  test(`animal ${type}: walls and other solids cannot be burrowed through`, () => {
    for (const solid of [S.Wall, S.Stone, S.Obsidian]) {
      const world = fill(new World(5, 5, SEED), solid);
      world.set(2, 2, type);
      const before = world.cells.slice();
      advance(world, 40);
      assert.deepEqual(world.cells, before);
      assert.equal(world.count(), 25);
      assert.equal(world.life[world.index(2, 2)], type === S.Shrimp ? 40 : 0);
    }
  });

  for (const hazard of [S.Fire, S.Lava, S.Acid]) {
    test(`animal ${type}: contact with hazard ${hazard} is lethal in either scan order`, () => {
      for (const [dx, dy] of CARDINALS) {
        const world = chamber(7, 7);
        world.set(3, 3, type);
        world.set(3 + dx, 3 + dy, hazard, 120);
        world.step();
        assert.equal(count(world, type), 0);
        assert.equal(count(world, S.Wall), 47);
      }
    });
  }
}

test('worms avoid water without displacing it', () => {
  const world = chamber();
  world.set(2, 2, S.Worm);
  world.set(2, 3, S.Water, 91);
  advance(world, 90);
  assert.equal(world.get(2, 2), S.Worm);
  assert.equal(world.get(2, 3), S.Water);
  assert.equal(world.life[world.index(2, 3)], 91);
  assert.equal(world.count(), 25);
});

test('shrimp graze kelp only when wet and die on their 90th dry tick, never burning', () => {
  const wet = chamber();
  wet.set(2, 2, S.Shrimp, 80);
  wet.set(2, 1, S.Water);
  wet.set(3, 2, S.Kelp);
  wet.step();
  assert.equal(count(wet, S.Kelp), 0);
  assert.equal(count(wet, S.Water), 1);
  assert.equal(count(wet, S.Shrimp), 1);
  assert.equal(wet.life[wet.index(...positions(wet, S.Shrimp)[0])], 0);
  const dry = chamber();
  dry.set(2, 2, S.Shrimp);
  dry.set(3, 2, S.Kelp);
  dry.ignite(2, 2);
  assert.equal(dry.life[dry.index(2, 2)], 0, 'dry counter is not a fuel register');
  advance(dry, 89);
  assert.equal(dry.get(2, 2), S.Shrimp);
  assert.equal(dry.life[dry.index(2, 2)], 89);
  assert.equal(dry.get(3, 2), S.Kelp);
  assert.equal(count(dry, S.Fire), 0);
  dry.step();
  assert.equal(dry.get(2, 2), S.Empty);
  assert.equal(dry.life[dry.index(2, 2)], 0);
  assert.equal(dry.aux[dry.index(2, 2)], 0);
});

for (const type of [S.Sugar, ...ECOLOGY_PLANTS]) {
  test(`ecology fuel ${type}: combustion, water/mist extinction, and acid corrosion`, () => {
    for (const wet of [S.Water, S.Moisture]) {
      const world = chamber();
      world.set(2, 2, type);
      if (type === S.BubbleCap) world.aux[world.index(2, 2)] = S.BubbleCap;
      world.ignite(2, 2);
      assert.equal(world.life[world.index(2, 2)], 45);
      world.set(3, 2, wet);
      world.step();
      assert.equal(world.get(2, 2), type);
      assert.equal(world.life[world.index(2, 2)], 0);
      assert.equal(world.aux[world.index(2, 2)], type === S.BubbleCap ? S.BubbleCap : 0);
      assert.equal(count(world, S.Fire), 0);
    }
    const burning = chamber();
    burning.set(2, 2, type);
    burning.ignite(2, 2);
    advance(burning, 44);
    assert.equal(burning.get(2, 2), type);
    assert.equal(burning.life[burning.index(2, 2)], 1);
    burning.step();
    assert.equal(burning.get(2, 2), S.Fire);
    const acid = chamber();
    acid.set(2, 2, S.Acid);
    acid.set(3, 2, type);
    eventually(acid, () => count(acid, type) === 0, 1000, 'acid corrodes new organic material');
    assert.equal(count(acid, S.Wall), 23);
  });
}

test('moisture extinguishes flames and marked seeds; nitrogen and soil are not fuels', () => {
  const world = chamber();
  world.set(2, 2, S.Fire, 500);
  world.set(3, 2, S.Moisture);
  world.step();
  assert.equal(count(world, S.Fire), 0);
  assert.equal(count(world, S.Moisture) + count(world, S.Steam), 1);
  for (const type of SEED_TYPES) {
    const seed = chamber(7, 7);
    seed.set(3, 3, type, 20);
    seed.set(3, 4, S.Wood);
    seed.ignite(3, 3);
    seed.set(4, 3, S.Moisture);
    seed.step();
    assert.equal(seed.aux[seed.index(3, 3)], 0);
    assert.equal(seed.life[seed.index(3, 3)], 2);
  }
  for (const type of [S.Soil, S.Nitrogen]) {
    const inert = chamber();
    inert.set(2, 2, type, type === S.Soil ? 240 : 0);
    inert.ignite(2, 2);
    assert.equal(inert.life[inert.index(2, 2)], type === S.Soil ? 240 : 0);
    inert.set(3, 2, S.Fire, 500);
    advance(inert, 100);
    assert.equal(inert.get(2, 2), type);
    assert.equal(inert.life[inert.index(2, 2)], type === S.Soil ? 228 : 0);
  }
});

for (const type of ECOLOGY_TYPES) {
  test(`ecology species ${type}: cloners remember and reproduce the ID with default state`, () => {
    const world = chamber(7, 7);
    world.set(3, 3, S.Cloner);
    world.set(4, 3, type);
    world.step();
    assert.equal(world.aux[world.index(3, 3)], type);
    world.set(4, 3, S.Empty);
    eventually(world, () => count(world, type) > 0, 1000, 'cloner copies ecology material');
    const [[x, y]] = positions(world, type);
    assert.equal(world.life[world.index(x, y)], type === S.Moisture ? 120 : 0);
    assert.equal(world.aux[world.index(x, y)], 0);
    assert.equal(world.updated[world.index(x, y)], world.tick);
  });
}

test('wind moves free ecology particles but not the four static growth materials', () => {
  for (const type of ECOLOGY_TYPES) {
    const world = new World(19, 9, SEED);
    world.set(4, 4, type);
    const life = world.life[world.index(4, 4)];
    world.aux[world.index(4, 4)] = type === S.Soil ? S.Sugar : 0;
    for (let n = 0; n < 20; n++) world.wind(4, 4, 3, 1, 0);
    const [[x, y]] = positions(world, type);
    assert.equal(y, 4);
    assert.equal(world.life[world.index(x, y)], life);
    assert.equal(world.aux[world.index(x, y)], type === S.Soil ? S.Sugar : 0);
    assert.equal(world.count(), 1);
    if (ECOLOGY_PLANTS.includes(type) || type === S.Coral) assert.equal(x, 4);
    else assert.ok(x > 4);
  }
});

test('ecology mixtures replay exactly through snapshots, v1 serialization, resize, and history', () => {
  const world = new World(48, 48, SEED);
  world.line(0, 40, 47, 40, 0, S.Wall);
  world.paint(12, 37, 4, S.Soil);
  world.paint(34, 37, 4, S.Water);
  ECOLOGY_TYPES.forEach((type, n) => world.set(5 + n * 3, 30, type));
  world.set(12, 33, S.GrassSeed);
  world.set(14, 37, S.Mycelium);
  world.set(10, 37, S.Soil, 240);
  world.aux[world.index(10, 37)] = S.Nitrogen;
  world.set(8, 35, S.BubbleCap);
  world.aux[world.index(8, 35)] = S.BubbleCap;
  advance(world, 17);
  const saved = world.snapshot(), history = new EditHistory();
  history.capture(world);
  world.resize(61, 61);
  world.set(60, 60, S.Shrimp, 80);
  assert.equal(history.undo(world), true);
  assert.deepEqual(world.snapshot(), saved);
  const restored = new World(1, 1, 1);
  restored.restore(saved);
  const imported = new World(48, 48, 1);
  imported.deserialize(world.serialize());
  for (let tick = 0; tick < 180; tick++) {
    if (tick % 45 === 0) world.gravity = restored.gravity = imported.gravity = tick / 45;
    world.step();
    restored.step();
    imported.step();
    assert.deepEqual(restored.snapshot(), world.snapshot());
    assert.deepEqual(imported.snapshot(), world.snapshot());
    assert.ok(world.aux.every(value => validSpecies.has(value)));
    assert.ok(world.cells.every(value => validSpecies.has(value)));
  }
  assert.equal(imported.serialize(), world.serialize());
  assert.deepEqual(Object.keys(JSON.parse(world.serialize())).sort(), ['format', 'version', 'width', 'height', 'cells', 'life', 'aux', 'tick', 'seed', 'gravity'].sort());
});

test('new growth is limited to one generation per tick even with guaranteed growth draws', t => {
  for (const type of [S.Kelp, S.Vine, S.Mycelium]) {
    const world = chamber(9, 9);
    world.set(4, 6, type);
    for (let y = 2; y < 6; y++) world.set(4, y, type === S.Kelp ? S.Water : type === S.Vine ? S.Empty : S.Soil, type === S.Mycelium ? 240 : 0);
    t.mock.method(world, 'random', () => 0);
    world.step();
    assert.equal(count(world, type), 2);
    assert.equal(world.get(4, 5), type);
    assert.equal(world.updated[world.index(4, 5)], 1);
    world.step();
    assert.equal(count(world, type), 3);
    assert.equal(world.get(4, 4), type);
    assert.equal(world.updated[world.index(4, 4)], 2);
  }
});

test('a mature cap retains its marker on extinction and cannot sprout again while wet', () => {
  const world = new World(25, 25, SEED);
  world.set(12, 18, S.BubbleCap);
  world.aux[world.index(12, 18)] = S.BubbleCap;
  world.set(12, 19, S.Wood);
  world.set(13, 18, S.Moisture);
  world.ignite(12, 18);
  world.tick = 29;
  world.updated[world.index(13, 18)] = 30;
  world.step();
  assert.equal(world.get(12, 18), S.BubbleCap);
  assert.equal(world.life[world.index(12, 18)], 0);
  assert.equal(world.aux[world.index(12, 18)], S.BubbleCap);
  assert.equal(count(world, S.BubbleCap), 1);
  assert.equal(count(world, S.Wood), 1);
});

test('vines accept only the specified supports, not their own floating growth', t => {
  for (const support of [S.Wall, S.Wood, S.Stone, S.Obsidian, S.Soil, S.Vine, S.Gas, S.Water]) {
    const world = new World(11, 11, SEED);
    world.set(5, 5, S.Vine);
    world.set(6, 4, support);
    t.mock.method(world, 'random', () => 0);
    world.growEcology(5, 5, world.index(5, 5), S.Vine);
    const allowed = [S.Wall, S.Wood, S.Stone, S.Obsidian, S.Soil].includes(support);
    assert.equal(world.get(5, 4), allowed ? S.Vine : S.Empty);
    assert.equal(world.get(6, 4), support);
  }
});

test('soil sinks through water without confusing wetness or stored nutrients with fire', () => {
  const world = chamber();
  world.set(2, 1, S.Soil, 100);
  world.aux[world.index(2, 1)] = S.Sugar;
  world.set(2, 2, S.Water, 77);
  world.aux[world.index(2, 2)] = S.Flower;
  world.step();
  assert.equal(world.get(2, 2), S.Soil);
  assert.equal(world.life[world.index(2, 2)], 240);
  assert.equal(world.aux[world.index(2, 2)], S.Sugar);
  assert.equal(world.get(2, 1), S.Water);
  assert.equal(world.life[world.index(2, 1)], 77);
  assert.equal(world.aux[world.index(2, 1)], S.Flower);
  assert.equal(world.count(), 25);
  assert.equal(count(world, S.Fire), 0);
});

for (const [name, gravity] of GRAVITIES) {
  test(`ecology gravity ${name}: boundary cells stay in bounds with valid persistent state`, () => {
    for (const type of ECOLOGY_TYPES) {
      const world = new World(7, 7, SEED);
      world.gravity = gravity;
      for (const [x, y] of [[0, 0], [6, 0], [0, 6], [6, 6]]) world.set(x, y, type);
      const before = world.snapshot();
      advance(world, type === S.Shrimp ? 89 : 150);
      assert.equal(world.cells.length, 49);
      assert.equal(world.life.length, 49);
      assert.equal(world.aux.length, 49);
      assert.ok(world.cells.every(value => validSpecies.has(value)));
      assert.ok(world.aux.every(value => validSpecies.has(value)));
      assert.equal(world.count(), 4);
      if (ECOLOGY_PLANTS.includes(type) || type === S.Coral) assert.deepEqual(world.cells, before.cells);
      const restored = new World(7, 7, 1);
      restored.deserialize(world.serialize());
      assert.deepEqual(restored.snapshot(), world.snapshot());
    }
  });
}

test('v1 ecology imports retain strict aux species validation and accept original saves', () => {
  const old = new World(300, 300, SEED);
  for (const id of [...validSpecies].filter(id => id < 26)) {
    old.set(id, 0, id, 19);
    old.aux[id] = S.Fire;
  }
  const imported = World.fromSerialized(old.serialize());
  assert.deepEqual(imported.snapshot(), old.snapshot());
  const world = new World(8, 5, SEED);
  ECOLOGY_TYPES.forEach((type, i) => { world.cells[i] = type; world.aux[i] = type; });
  const text = world.serialize(), before = world.snapshot();
  for (const invalid of [10, 39, 255, 256, -1, 27.5, '33']) {
    for (const key of ['cells', 'aux']) {
      const payload = JSON.parse(text);
      payload[key][0] = invalid;
      assert.throws(() => world.deserialize(JSON.stringify(payload)), /不是有效的/);
      assert.deepEqual(world.snapshot(), before);
    }
  }
});

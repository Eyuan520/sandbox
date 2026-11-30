export const S = Object.freeze({
  Empty: 0, Wall: 1, Sand: 2, Water: 3, Gas: 4, Cloner: 5, Fire: 6,
  Wood: 7, Lava: 8, Ice: 9, Plant: 11, Acid: 12, Stone: 13,
  Dust: 14, Mite: 15, Oil: 16, Rocket: 17, Fungus: 18, Seed: 19, Steam: 20,
  Obsidian: 21, GrassSeed: 22, FlowerSeed: 23, Grass: 24, Flower: 25,
  Moisture: 26, Sugar: 27, Nitrogen: 28, Soil: 29, Kelp: 30, Vine: 31,
  Mycelium: 32, BubbleCap: 33, Worm: 34, Ant: 35, Snail: 36, Shrimp: 37,
  Coral: 38,
});

export const materials = [
  { id: S.Sand, name: '沙子', en: 'Sand', color: '#e4b85b', group: 'solid', description: '细小的沙粒向下坠落，堆成沙丘，也会沉入水底。', hint: '试着在水中撒一把沙。' },
  { id: S.Water, name: '水', en: 'Water', color: '#609be4', group: 'liquid', description: '向低处流动，托起油层。遇到熔岩会产生黑曜石与蒸汽。', hint: '给种子一点水，等待一片森林。' },
  { id: S.Wall, name: '墙', en: 'Wall', color: '#7b7c8d', group: 'solid', description: '不受重力和酸液影响的边界，用来建造容器与地形。', hint: '用直线工具画一个盛水的容器。' },
  { id: S.Stone, name: '石头', en: 'Stone', color: '#a5a4ab', group: 'solid', description: '沉重的颗粒垂直下落，不像沙子那样向两侧散开。', hint: '堆起一座会垂直沉降的石山。' },
  { id: S.Wood, name: '木头', en: 'Wood', color: '#aa7959', group: 'solid', description: '静止的木质结构，为植物与真菌提供生长空间。可以燃烧。', hint: '画一根树枝，再添一些植物。' },
  { id: S.Ice, name: '冰', en: 'Ice', color: '#9bd4df', group: 'solid', description: '冻结附近的水；遇到火焰和熔岩会融化。', hint: '试着用冰在池塘里架一座桥。' },
  { id: S.Oil, name: '油', en: 'Oil', color: '#938462', group: 'liquid', description: '比水轻，会浮在水面；碰到火焰便会燃烧。', hint: '水、油、火，可以组成一个小实验。' },
  { id: S.Acid, name: '酸液', en: 'Acid', color: '#b0c85c', group: 'liquid', description: '慢慢腐蚀接触的材料，自身也会被消耗。墙不会被腐蚀。', hint: '请用墙而不是木头来装酸液。' },
  { id: S.Lava, name: '熔岩', en: 'Lava', color: '#ec7752', group: 'liquid', description: '缓慢流动，点燃可燃物。遇水冷却成静止的黑曜石。', hint: '试着创造一座正在造陆的火山。' },
  { id: S.Fire, name: '火', en: 'Fire', color: '#efa642', group: 'energy', description: '向上跳动，点燃木头、植物、油与气体，遇水熄灭。', hint: '一点火花就能引发连锁反应。' },
  { id: S.Gas, name: '气体', en: 'Gas', color: '#b6a1c9', group: 'energy', description: '轻盈地向上漂浮，碰到火焰会引发爆燃。', hint: '用墙围住它，再放进一颗火星。' },
  { id: S.Dust, name: '粉尘', en: 'Dust', color: '#d494b2', group: 'energy', description: '五彩的可燃颗粒，遇火会迅速引发连锁爆燃。', hint: '拉远一点，准备欣赏一场小烟火。' },
  { id: S.Seed, name: '树种子', en: 'Tree seed', color: '#9b9e55', group: 'life', description: '落在沙、植物、真菌、木头或草上，长成枝叶繁茂的大树。水会加快萌发。', hint: '留出足够空间，让枝干逆着重力伸展。' },
  { id: S.GrassSeed, name: '草种子', en: 'Grass seed', color: '#b0bd6b', group: 'life', description: '落在适合的土壤上，长成低矮的多叶草丛。水会加快萌发。', hint: '在树下撒一层，长出柔软的草地。', added: true },
  { id: S.FlowerSeed, name: '花种子', en: 'Flower seed', color: '#bd8eaa', group: 'life', description: '萌发出绿色茎叶与彩色花瓣，花心呈金黄色。水会加快萌发。', hint: '试着在草地上种出不同颜色的花。', added: true },
  { id: S.Grass, name: '草', en: 'Grass', color: '#609447', group: 'life', description: '静止的绿色草叶，也是花朵的茎叶。可供种子扎根，会被火点燃或被螨虫吃掉。', hint: '用水保护草丛，远离火焰。', added: true },
  { id: S.Flower, name: '花', en: 'Flower', color: '#dc80a1', group: 'life', description: '静止的花瓣与花心，和草叶一样会燃烧，也会被螨虫吃掉。', hint: '播下花种子，观察一整朵花的色彩。', added: true },
  { id: S.Plant, name: '植物', en: 'Plant', color: '#75a578', group: 'life', description: '依着木头生长，吸收邻近的水，慢慢蔓延成绿色。', hint: '别忘了，森林也怕火。' },
  { id: S.Fungus, name: '真菌', en: 'Fungus', color: '#c495bf', group: 'life', description: '沿着木头与有机表面扩散，形成柔软的紫色菌落。', hint: '在木头表面画一点，观察它的蔓延。' },
  { id: S.Mite, name: '螨虫', en: 'Mite', color: '#bd8149', group: 'life', description: '四处跳动，吃掉植物、种子和木头，遇水或火会死亡。', hint: '看看小小的食客会怎样改变森林。' },
  { id: S.Cloner, name: '复制器', en: 'Cloner', color: '#b795de', group: 'special', description: '记住第一个接触的材料，持续向空白处复制它。', hint: '靠近水，就可以造一个不停流淌的泉眼。' },
  { id: S.Rocket, name: '火箭', en: 'Rocket', color: '#dd8c87', group: 'special', description: '接触其他材料后启动，逆着重力发射并留下该材料的尾迹。', hint: '用不同材料给火箭“装填”。' },
  { id: S.Obsidian, name: '黑曜石', en: 'Obsidian', color: '#494354', group: 'solid', description: '熔岩遇水形成的深色岩石，静止且不会燃烧，但可被酸液腐蚀。', hint: '让水与熔岩接触，筑起黑曜石屏障。', added: true },
  { id: S.Steam, name: '蒸汽', en: 'Steam', color: '#bdc9da', group: 'energy', description: '本作新增的水相态。受热升起，冷却后重新凝结为水。', hint: '观察熔岩与水之间的小小水循环。', added: true },
  { id: S.Moisture, name: '湿度', en: 'Moisture', color: '#8cbfc6', group: 'energy', description: '可绘制的水雾，为泥土补水、帮助萌发和真菌生长；未被吸收时逐渐凝成水。', added: true },
  { id: S.Sugar, name: '糖', en: 'Sugar', color: '#c8b6a0', group: 'solid', description: '下落的糖粒，可被泥土储存、被种子和植物消耗，也会吸引蚂蚁取食。可以燃烧。', added: true },
  { id: S.Nitrogen, name: '氮', en: 'Nitrogen', color: '#9aaac4', group: 'solid', description: '以可撒落的养分颗粒表示，进入泥土或被邻近植物消耗，促进生长。', added: true },
  { id: S.Soil, name: '泥土', en: 'Soil', color: '#8f674b', group: 'solid', description: '下落堆积的基质，可供种子扎根，吸收水分和糖、氮养分；湿润时颜色变深。', added: true },
  { id: S.Kelp, name: '海带', en: 'Kelp', color: '#457d63', group: 'life', description: '可直接种在水中，逆着重力长成条带；离水不再扩展，可被虾取食。', added: true },
  { id: S.Vine, name: '藤蔓', en: 'Vine', color: '#59804e', group: 'life', description: '沿墙、木头、石头等支撑物攀生，向空白处延伸；水分和养分促进生长。', added: true },
  { id: S.Mycelium, name: '菌丝', en: 'Mycelium', color: '#c1afcd', group: 'life', description: '在潮湿环境中侵占泥土或木头，扩展菌丝网络；干燥时停止蔓延。', added: true },
  { id: S.BubbleCap, name: '泡泡帽', en: 'Bubble cap', color: '#c57567', group: 'life', description: '接触潮湿的泥土、木头或菌丝时长出菌柄和圆润菌盖；成熟后不重复长高。', added: true },
  { id: S.Worm, name: '蠕虫', en: 'Worm', color: '#b77686', group: 'life', description: '在泥土中钻行，偏好湿土；掘进会推移土粒，不会穿过石头或墙。', added: true },
  { id: S.Ant, name: '蚂蚁', en: 'Ant', color: '#624738', group: 'life', description: '沿固体表面爬行，寻找附近的糖并取食；失去支撑时下落。', added: true },
  { id: S.Snail, name: '蜗牛', en: 'Snail', color: '#ad925d', group: 'life', description: '沿表面缓慢爬行，啃食邻近的草、花和其他植物，移动比蚂蚁慢。', added: true },
  { id: S.Shrimp, name: '虾', en: 'Shrimp', color: '#dd927b', group: 'life', description: '在水中游动并啃食海带；离水后逐渐干燥，长时间缺水会死亡。', added: true },
  { id: S.Coral, name: '珊瑚', en: 'Coral', color: '#d97b8a', group: 'life', description: '可直接种在水中，缓慢向相邻水域分枝生长；离开水停止扩张，可被酸液腐蚀。', added: true },
];

const ecologyGroups = {
  nutrient: [S.Moisture, S.Sugar, S.Nitrogen],
  substrate: [S.Soil, S.Stone, S.Water],
  plant: [S.Seed, S.GrassSeed, S.FlowerSeed, S.Grass, S.Flower, S.Plant, S.Kelp, S.Vine, S.Coral],
  fungus: [S.Fungus, S.Mycelium, S.BubbleCap],
  animal: [S.Mite, S.Worm, S.Ant, S.Snail, S.Shrimp],
};
for (const [group, ids] of Object.entries(ecologyGroups)) {
  for (const material of materials) if (ids.includes(material.id)) material.ecology = group;
}

export const materialById = new Map(materials.map(material => [material.id, material]));
materialById.set(S.Empty, { id: 0, name: '空白', en: 'Empty', color: '#f5eeeb', description: '这里还没有粒子。' });
export const validSpecies = new Set(Object.values(S));
export const gravityVectors = [[0, 1], [-1, 0], [0, -1], [1, 0]];
export const gravityNames = ['向下', '向左', '向上', '向右'];

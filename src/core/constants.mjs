/**
 * Canonical constants for Full-Fidelity Deep Space Pawnshop (深空当铺：可能是偷的).
 * Covers 1.0 + Junker Update + Xmas Update mechanics derived in rea/EVIDENCE_LEDGER.md & GAME.md.
 */

export const DEFAULT_RULES = Object.freeze({
  RENT_CYCLE_DAYS: 7,
  RENT_BASE: 200,
  RENT_GROWTH: {
    cozy: 0.02,
    normal: 0.05,
    hard: 0.10,
    redInk: 0.10,
  },
  DEED_BASE: {
    cozy: 9000,
    normal: 12000,
    hard: 14000,
    redInk: 16000,
  },
  DEED_RISE_START_DAY: 50,
  DEED_DAILY_RISE: 50,
  DEED_CAP_NORMAL: 17000,
  MORTGAGE_MULTIPLIER: 1.25,
  MORTGAGE_INSTALLMENTS: 5,
  HEAT_COOLING_PER_NIGHT: 18,
  HEAT_TIERS: [30, 55, 80, 100],
  CONTRABAND_MARKUP_MIN: 1.35,
  CONTRABAND_MARKUP_MAX: 2.50,
  LUCK_BASE: 0.0,
  LUCK_PERK: 0.15,
  FRIDGE_DRINK_BONUS: 1.20,
  AUG_SCANNER_ENERGY_COST: 25,
  CRIME_ARREST_THRESHOLD: 100,
  CRIME_EXECUTION_THRESHOLD: 160,
  PERMIT_ENFORCEMENT_DAY: 5,
  PERMIT_COST: 220,
  FIREARMS_PERMIT_COST: 350,
  WATER_LICENSE_COST: 260,
  INSURANCE_DAILY_COST: 45,
  NIGHTLY_POWER_BASE_BILL: 5,
  POWER_TEN_DAY_STEP: 1,
  RECHARGER_CHARGE_PER_NIGHT: 24,
  POWERBLOC_CHARGE_PER_NIGHT: 16,
  BATTERY_CELL_CAPACITY: 100,
  BATTERY_CELL_MK2_CAPACITY: 250,
  BATTERY_CELL_COST: 80,
  REACTOR_START_INTEGRITY: 100,
  REACTOR_NIGHTLY_DECAY: 18,
  MODULE_EFFICIENCY_STEP_PCT: 16,
  PHANTA_TOXIC_PURITY: 75,
  NIGHTMARE_MAX_TEMP_C: 50,
  WATER_PURITY_THRESHOLDS: [0, 90, 96, 98, 99, 99.9],
  SCAVENGE_TRAFFIC_PENALTY: -2,
  FACTION_MIN: -100,
  FACTION_MAX: 100,
  DISPLAY_BASE_SLOTS: 4,
  SMUGGLER_BAY_SLOTS: 6,
  INVENTORY_MAX_SLOTS: 36,
  ECONOMY_PROFIT_MULT: 1.0,
  CUSTOMER_COUNT_BONUS: 0,
});

export function buildRules(overrides = {}) {
  return {
    ...DEFAULT_RULES,
    ...overrides,
    RENT_GROWTH: { ...DEFAULT_RULES.RENT_GROWTH, ...(overrides.RENT_GROWTH || {}) },
    DEED_BASE: { ...DEFAULT_RULES.DEED_BASE, ...(overrides.DEED_BASE || {}) },
    HEAT_TIERS: overrides.HEAT_TIERS ? [...overrides.HEAT_TIERS] : [...DEFAULT_RULES.HEAT_TIERS],
    WATER_PURITY_THRESHOLDS: overrides.WATER_PURITY_THRESHOLDS
      ? [...overrides.WATER_PURITY_THRESHOLDS]
      : [...DEFAULT_RULES.WATER_PURITY_THRESHOLDS],
  };
}

export const DIFFICULTIES = {
  cozy: { id: 'cozy', name: '宽松经营 (Price Gouge)', rentGrowth: 0.02, powerMult: 1, hijackCost: 300, startBonus: 150, desc: '每周期房租仅涨 2%，买断价 9,000 Cr，适合体验全部 8 大流派。' },
  normal: { id: 'normal', name: '标准加价 (Mark Up)', rentGrowth: 0.05, powerMult: 1, hijackCost: 300, startBonus: 0, desc: '原版标准体验：初始房租 200 (+5%/周)，买断价 12,000 Cr。' },
  hard: { id: 'hard', name: '微薄利润 (Thin Margins)', rentGrowth: 0.10, powerMult: 2, hijackCost: 450, startBonus: -100, desc: '每周期房租暴涨 10%，电费翻倍，安保执法严苛。' },
  redInk: { id: 'redInk', name: '赤字求生 (Red Ink)', rentGrowth: 0.10, powerMult: 2, hijackCost: 600, startBonus: -200, desc: '地狱难度：买断价 16,000 Cr + 双倍电费 + 高压治安盘查。' },
};

export const SCENARIOS = {
  apprentice: {
    id: 'apprentice',
    name: '当铺学徒 (Apprentice)',
    credits: 550,
    batteryCells: 1,
    batteryEnergy: 80,
    machines: [],
    hasPermit: false,
    perk: 'mentor_guide',
    perkLabel: '导师指南：稳定起步与基础日用存货',
    desc: '经典开局：550 Cr 资金、常规存货与 1 块标准电池，适合探索各流派。',
    startingItems: ['hemingway_pack', 'food_stamp', 'water_base', 'immunivax'],
    factionMods: { lowerLevels: 10 },
  },
  water_merchant: {
    id: 'water_merchant',
    name: '空间站水商 (Water Merchant)',
    credits: 420,
    batteryCells: 2,
    batteryEnergy: 150,
    machines: ['water_purifier', 'recharger'],
    hasPermit: false,
    hasWaterLicense: true,
    perk: 'hydro_eye',
    perkLabel: '纯度直觉：水类与水培/水产溢价 +12%',
    desc: '自带净水器、充能器与售水执照，可无缝延伸水培农场与养鱼缸。',
    startingItems: ['water_gutter', 'water_rust', 'water_ghost', 'water_base', 'mineral_tab'],
    factionMods: { lowerLevels: 5, upperLevels: 10 },
  },
  rat_wrangler: {
    id: 'rat_wrangler',
    name: '养鼠牧场主 (Rat Wrangler)',
    credits: 390,
    batteryCells: 1,
    batteryEnergy: 100,
    machines: ['rat_cage'],
    hasPermit: false,
    perk: 'rodent_whisperer',
    perkLabel: '鼠群饲育：赛博鼠繁殖加速且生病率减半',
    desc: '开局自带赛博鼠笼与种鼠，低成本靠喂食与清理繁殖高价值实验鼠。',
    startingItems: ['ration_tin', 'ration_tin', 'scrap_metal', 'hemingway_pack'],
    factionMods: { lowerLevels: 15, blackMarket: 5 },
  },
  chemist: {
    id: 'chemist',
    name: '13区炼金客 (Chemist)',
    credits: 450,
    batteryCells: 2,
    batteryEnergy: 140,
    machines: ['smuggler_bay', 'chem_lab'],
    hasPermit: false,
    cartelContract: true,
    perk: 'lucky',
    perkLabel: '走私嗅觉：自带暗格 + 化学台 + 15% 幸运躲检 + 卡特尔周配额',
    desc: '为 13 区卡特尔供货的化学师，享卡特尔防盗保护，每周需交付达标纯度梦境粉尘（可攒满声望申请「合法退出」）。',
    startingItems: ['dream_cap', 'dream_cap', 'chem_solvent', 'stim_dream_dust'],
    factionMods: { cartel: 35, blackMarket: 20, security: -10 },
  },
  junker: {
    id: 'junker',
    name: '废料拆解王 (Junker)',
    credits: 380,
    batteryCells: 2,
    batteryEnergy: 140,
    machines: ['furnace', 'recycler', 'makeshift_reactor'],
    hasPermit: false,
    perk: 'scrap_luck',
    perkLabel: '拾荒老手：自带熔炉/回收机/简易反应堆，夜间拾荒多 1 抽',
    desc: 'Junker 更新全新身份：拆解破损机器、自产电子元件与弹药，靠简易反应堆免电费（注意维护完整度防熔毁！）。',
    startingItems: ['ruined_machine_s', 'scrap_metal', 'electronic_parts', 'broken_module'],
    factionMods: { lowerLevels: 18, blackMarket: 10 },
  },
  rock_bottom: {
    id: 'rock_bottom',
    name: '绝境零起步 (Rock Bottom)',
    credits: 120,
    batteryCells: 1,
    batteryEnergy: 40,
    machines: [],
    hasPermit: false,
    perk: 'grit',
    perkLabel: '绝境韧性：首周交租宽限不扣上层声望',
    desc: '身无长物，仅剩 120 Cr 与一间空荡荡的破当铺，极限硬核求生。',
    startingItems: ['scrap_metal'],
    factionMods: {},
  },
};

export const FACTIONS = {
  lowerLevels: { id: 'lowerLevels', name: '下层居民', color: '#c48f45', fatalAtNeg100: true, perk60: '下层客流量 +1，收货议价容忍度 +1' },
  upperLevels: { id: 'upperLevels', name: '上层权贵', color: '#4db8a3', fatalAtNeg100: true, perk60: '高预算买家提升，纯净水/陈酿/锦鲤溢价 +15%' },
  security: { id: 'security', name: '空间站安保部', color: '#5c94d1', fatalAtNeg100: true, perk60: '盘查频率 -30%，通缉赏金 +20%，军火执照有效' },
  blackMarket: { id: 'blackMarket', name: '地下黑市', color: '#d46a4e', fatalAtNeg100: true, perk60: '黑市买家出价 +15%，销赃案值减半' },
  revolution: { id: 'revolution', name: '反抗军同盟', color: '#d94b38', fatalAtNeg100: false, perk60: '反抗军渠道收购违禁品与军火几乎不留案底' },
  cartel: { id: 'cartel', name: '13区卡特尔', color: '#9f834a', fatalAtNeg100: false, perk60: '化学制品收购 +25%，签约期间提供夜间防盗保护' },
};

export const WATER_GRADES = [
  { id: 'gutterflow', name: '阴沟水 (Gutterflow)', minPurity: 0, maxPurity: 90, priceMult: 0.45, color: '#6b5b3e' },
  { id: 'rustwater', name: '锈水 (Rustwater)', minPurity: 90, maxPurity: 96, priceMult: 0.72, color: '#a85a32' },
  { id: 'ghostwater', name: '幽灵水 (Ghostwater)', minPurity: 96, maxPurity: 98, priceMult: 0.90, color: '#7a8a99' },
  { id: 'basewater', name: '基础水 (Basewater)', minPurity: 98, maxPurity: 99, priceMult: 1.0, color: '#4d98b0' },
  { id: 'high_quality', name: '优质水 (High-Quality)', minPurity: 99, maxPurity: 99.9, priceMult: 1.65, color: '#38b29a' },
  { id: 'pure_water', name: '纯净水 (Pure Water)', minPurity: 99.9, maxPurity: 100.01, priceMult: 2.65, color: '#7de6d5' },
];

export const MACHINE_MODULES = {
  quality: { id: 'quality', name: '品质模块 (Quality)', cost: 160, desc: '提升机器产出纯度/品阶，化学台安装后可稳定产出 Lab Pure 级制品。' },
  performance: { id: 'performance', name: '性能模块 (Performance)', cost: 150, desc: '加快夜间产能与批量产出（如熔炉/净水器/制弹机翻倍产出）。' },
  efficiency: { id: 'efficiency', name: '节能模块 (Efficiency -16%)', cost: 140, desc: '按原版公式 floor(base - base * 16% * 层数) 降低每晚耗电，最低 1。' },
};

export const MACHINES = {
  // Power & Infrastructure
  recharger: { id: 'recharger', name: '电池充能器 (Recharger)', vendor: 'dr_jackson', cost: 150, energyPerNight: 0, requiresPowerBill: true, category: 'power', desc: '勾选夜间电力服务后每晚为电池组充能 +24（商用电源可翻倍至 +48）。' },
  powerbloc: { id: 'powerbloc', name: '邻接供能块 (PowerBloc)', vendor: 'dr_jackson', cost: 200, energyPerNight: 0, requiresPowerBill: true, category: 'power', desc: '紧邻设备持续补电 +16/晚（商用电源翻倍至 +32），无需手动换电池。' },
  commercial_psu: { id: 'commercial_psu', name: '商用级电源 (Commercial PSU)', vendor: 'joe_wild', cost: 350, energyPerNight: 0, category: 'power', desc: '乔·怀尔德网络升级：将充能器与 PowerBloc 的夜间充能效率永久翻倍！' },
  power_hijack: { id: 'power_hijack', name: '偷电旁路 (Power Line Hijack)', vendor: 'joe_wild', cost: 300, energyPerNight: 0, category: 'power', desc: '接入空间站外部太阳能线路：每晚电费归 0 且免疫全站停电（无额外案值惩罚）。' },
  makeshift_reactor: { id: 'makeshift_reactor', name: '简易核反应堆 (Makeshift Reactor)', vendor: 'dr_jackson', cost: 420, energyPerNight: 0, category: 'power', desc: '免费全店供电并每晚充能 +20！但完整度每晚降 18（需用废铁或电子元件维修，归 0 将熔毁结局！）。' },

  // Security & Shop QoL
  alarm: { id: 'alarm', name: '防盗警报器 (Alarm System)', vendor: 'dr_jackson', cost: 150, energyPerNight: 2, category: 'security', desc: '通电时阻断夜间入室盗窃，替代每日保险。' },
  aug_scanner: { id: 'aug_scanner', name: '义体扫描仪 (Aug Scanner)', vendor: 'dr_jackson', cost: 200, energyPerNight: 0, energyPerUse: 25, category: 'security', desc: '每次扫描耗电 25 点，精准识破失控改造人 (Aug)。' },
  smuggler_bay: { id: 'smuggler_bay', name: '走私者暗格 (Smuggler Bay)', vendor: 'joe_wild', cost: 280, energyPerNight: 0, category: 'black_market', desc: '6 格隐蔽仓位：放入其中的违禁品与高热赃物完全免疫安保搜查。' },
  auto_scanner: { id: 'auto_scanner', name: '自动全检仪 (Auto-Scanner)', vendor: 'joe_wild', cost: 420, energyPerNight: 4, category: 'qol', desc: '快捷键 9：一键完成 1~4 项全检并触发 3D 激光扫描，彻底告别中后期手检疲劳。' },
  mirage_projector: { id: 'mirage_projector', name: '幻象投影仪 (Mirage Projector)', vendor: 'dr_jackson', cost: 320, energyPerNight: 6, category: 'shop', desc: '耗电 6/晚：次日客流 +2、顾客预算 +15%，橱窗上限 +2 格。' },
  vending_machine: { id: 'vending_machine', name: '自动售货机 (Vending Machine)', vendor: 'joe_wild', cost: 520, energyPerNight: 3, category: 'shop', desc: '怀尔德网络重磅升级：每天自动以溢价被动售出库存中的 1~2 件饮品/日用杂货！' },

  // 8 Trade & Production Machines
  fridge: { id: 'fridge', name: '工业冷藏柜 (Fridge)', vendor: 'dr_jackson', cost: 100, energyPerNight: 2, category: 'water', desc: '耗电 2/晚：冰镇所有饮品与净水，售价永久 +20%。' },
  water_purifier: { id: 'water_purifier', name: '多级净水器 (Water Purifier)', vendor: 'dr_jackson', cost: 250, energyPerNight: 6, category: 'water', desc: '耗电 6/晚：每晚将 2 瓶低纯度水提升 1 级（性能模块翻倍；品质模块直冲 99.9% 纯净水）。' },
  moisture_farm: { id: 'moisture_farm', name: '空间站集湿机 (Moisture Farm)', vendor: 'dr_jackson', cost: 350, energyPerNight: 8, category: 'water', desc: '耗电 8/晚：每晚冷凝产出 1 瓶幽灵水/基础水（品质模块直出优质水）。' },
  rat_cage: { id: 'rat_cage', name: '赛博鼠笼 (Rat Ranch Cage)', vendor: 'dr_jackson', cost: 240, energyPerNight: 2, category: 'bio', desc: '养鼠核心设备：需投喂并清理粪便防生病，每晚繁殖高价值实验鼠与鼠肉！' },
  hydroponics: { id: 'hydroponics', name: '水培农场 (Hydroponic System)', vendor: 'dr_jackson', cost: 320, energyPerNight: 6, category: 'bio', desc: '种植营养果、敏感棉花 (Kotton)、梦境菇与咖啡豆；需高纯水+矿物片维持 100% 生长分。' },
  fish_tank: { id: 'fish_tank', name: '水产鱼缸 (Aquaculture Tank)', vendor: 'dr_jackson', cost: 380, energyPerNight: 5, category: 'bio', desc: '需售水执照：养殖罗非鱼、霓虹锦鲤与发电鳗鱼（电鳗每晚额外产电 +8！）。' },
  chem_lab: { id: 'chem_lab', name: '地下化学实验台 (Chemistry Lab)', vendor: 'joe_wild', cost: 440, energyPerNight: 6, category: 'chem', desc: '精炼梦境粉尘、噩梦毒粉 (50°C上限)、合法纯咖啡因、高危芬塔 (>75%致毒需稀释) 与火药！' },
  dna_manipulator: { id: 'dna_manipulator', name: '基因改造仪 (DNA Manipulator)', vendor: 'joe_wild', cost: 500, energyPerNight: 8, category: 'bio', desc: '对水培作物、实验鼠或鱼类进行基因编辑（去除抗性弱点或注入荧光/高产基因，价值 +45%）！' },
  agewell: { id: 'agewell', name: '加速陈酿机 (AgeWell)', vendor: 'dr_jackson', cost: 300, energyPerNight: 5, category: 'luxury', desc: '耗电 5/晚：酿造并陈化深空红酒（Lv.1→Lv.3，每级 +25% 价值）。' },
  furnace: { id: 'furnace', name: '拆解熔炉 (Furnace)', vendor: 'dr_jackson', cost: 180, energyPerNight: 8, category: 'junker', desc: '耗电 8/晚：将废金属/破损模块熔炼为精炼芯片或金属锭（首周特价 180，之后 400）。' },
  recycler: { id: 'recycler', name: '废料回收机 (Recycler)', vendor: 'dr_jackson', cost: 260, energyPerNight: 5, category: 'junker', desc: 'Junker 机械：将杂物/空瓶/破损件分解为电子元件与基础废金属。' },
  deconstructor: { id: 'deconstructor', name: '精密拆解台 (Deconstructor)', vendor: 'dr_jackson', cost: 320, energyPerNight: 6, category: 'junker', desc: 'Junker 机械：安全拆解垃圾场捡到的破损机器，剥离防篡改锁并提取高价值升级模块！' },
  ammo_press: { id: 'ammo_press', name: '弹药冲压机 (Ammo Press)', vendor: 'joe_wild', cost: 280, energyPerNight: 5, category: 'junker', desc: 'Junker 机械：用废金属与火药批量冲压 12号霰弹、10mm 与 25mm 榴弹！' },
};

export const ITEM_CATEGORIES = {
  everyday: { id: 'everyday', name: '日用配给', neonLabel: '日用/烟草' },
  water: { id: 'water', name: '饮用净水', neonLabel: '净水/饮品' },
  medical: { id: 'medical', name: '医疗药剂', neonLabel: '医疗/针剂' },
  bio: { id: 'bio', name: '生鲜农产', neonLabel: '鼠/鱼/水培' },
  tech: { id: 'tech', name: '义体芯片', neonLabel: '科技/废料' },
  luxury: { id: 'luxury', name: '酒类古董', neonLabel: '陈酿/奢侈' },
  contraband: { id: 'contraband', name: '黑市军火', neonLabel: '黑市/化学' },
};

export const ITEM_TEMPLATES = {
  // Everyday
  hemingway_pack: { id: 'hemingway_pack', name: '海明威合成烟', category: 'everyday', baseValue: 55, fakeProne: true, sprite: 'cig', model3d: 'energy_cell' },
  food_stamp: { id: 'food_stamp', name: '空间站粮票', category: 'everyday', baseValue: 48, fakeProne: true, sprite: 'stamp', model3d: 'supply_crate' },
  ration_tin: { id: 'ration_tin', name: '蛋白合成罐头', category: 'everyday', baseValue: 38, sprite: 'tin', model3d: 'supply_crate' },
  mineral_tab: { id: 'mineral_tab', name: '水培矿物营养片', category: 'everyday', baseValue: 32, sprite: 'med', model3d: 'chem_flask' },

  // Water & Drinks
  synth_soda: { id: 'synth_soda', name: '霓虹碳酸饮料', category: 'water', baseValue: 45, isDrink: true, sprite: 'soda', model3d: 'station_water' },
  water_gutter: { id: 'water_gutter', name: '管道收集水', category: 'water', baseValue: 75, isWater: true, isDrink: true, defaultPurity: 84.5, sprite: 'water', model3d: 'station_water' },
  water_rust: { id: 'water_rust', name: '锈蚀桶装水', category: 'water', baseValue: 75, isWater: true, isDrink: true, defaultPurity: 93.2, sprite: 'water', model3d: 'station_water' },
  water_ghost: { id: 'water_ghost', name: '幽灵滤芯水', category: 'water', baseValue: 75, isWater: true, isDrink: true, defaultPurity: 97.1, sprite: 'water', model3d: 'station_water' },
  water_base: { id: 'water_base', name: '空间站标准水', category: 'water', baseValue: 75, isWater: true, isDrink: true, defaultPurity: 98.4, sprite: 'water', model3d: 'station_water' },
  water_high: { id: 'water_high', name: '上层优质水', category: 'water', baseValue: 75, isWater: true, isDrink: true, defaultPurity: 99.4, sprite: 'water', model3d: 'station_water' },
  water_pure: { id: 'water_pure', name: '医用纯净水', category: 'water', baseValue: 75, isWater: true, isDrink: true, defaultPurity: 99.95, sprite: 'water', model3d: 'station_water' },

  // Medical & Legal Chemistry
  immunivax: { id: 'immunivax', name: '免疫疫苗针剂 (Immunivax)', category: 'medical', baseValue: 135, fakeProne: true, sprite: 'syringe', model3d: 'immunivax' },
  med_gel: { id: 'med_gel', name: '纳米修复凝胶', category: 'medical', baseValue: 110, sprite: 'med', model3d: 'immunivax' },
  lab_caffeine: { id: 'lab_caffeine', name: '实验纯咖啡因 (Lab Pure)', category: 'medical', baseValue: 190, sprite: 'med', model3d: 'chem_flask' },
  nomore_injector: { id: 'nomore_injector', name: '戒断针剂 (Nomore)', category: 'medical', baseValue: 165, sprite: 'syringe', model3d: 'immunivax' },

  // Bio: Rats, Hydroponics, Fish, DNA-spliced goods
  cyber_rat: { id: 'cyber_rat', name: '赛博实验鼠', category: 'bio', baseValue: 140, isBio: true, sprite: 'rat', model3d: 'rat_cage' },
  nutrifruit: { id: 'nutrifruit', name: '巨型营养果', category: 'bio', baseValue: 85, isBio: true, sprite: 'fruit', model3d: 'dna_splicer' },
  kotton_bale: { id: 'kotton_bale', name: '高纯水培棉 (Kotton)', category: 'bio', baseValue: 210, isBio: true, sprite: 'fruit', model3d: 'dna_splicer' },
  dream_cap: { id: 'dream_cap', name: '梦境菇原材 (Dream Cap)', category: 'bio', baseValue: 65, isBio: true, sprite: 'fruit', model3d: 'chem_flask' },
  coffee_bean: { id: 'coffee_bean', name: '太空咖啡豆', category: 'bio', baseValue: 55, isBio: true, sprite: 'fruit', model3d: 'chem_flask' },
  station_tilapia: { id: 'station_tilapia', name: '空间站罗非鱼', category: 'bio', baseValue: 155, isBio: true, sprite: 'fish', model3d: 'water_purifier' },
  neon_koi: { id: 'neon_koi', name: '上层霓虹锦鲤', category: 'bio', baseValue: 340, isBio: true, sprite: 'fish', model3d: 'water_purifier' },
  electric_eel: { id: 'electric_eel', name: '深空发电鳗', category: 'bio', baseValue: 280, isBio: true, sprite: 'fish', model3d: 'energy_cell' },

  // Tech, Junker, Crates & Keycards
  energy_cell_empty: { id: 'energy_cell_empty', name: '废弃能量电池', category: 'tech', baseValue: 40, isScrap: true, sprite: 'battery', model3d: 'energy_cell' },
  scrap_metal: { id: 'scrap_metal', name: '舱壁废金属', category: 'tech', baseValue: 35, isScrap: true, sprite: 'scrap', model3d: 'supply_crate' },
  electronic_parts: { id: 'electronic_parts', name: '精密电子元件', category: 'tech', baseValue: 65, sprite: 'chip', model3d: 'energy_cell' },
  broken_module: { id: 'broken_module', name: '破损义体模块', category: 'tech', baseValue: 85, isScrap: true, sprite: 'chip_broken', model3d: 'dna_splicer' },
  ruined_machine_s: { id: 'ruined_machine_s', name: '报废小型机械', category: 'tech', baseValue: 165, isRuinedMachine: true, sprite: 'scrap', model3d: 'water_purifier' },
  ruined_machine_m: { id: 'ruined_machine_m', name: '报废中型机械', category: 'tech', baseValue: 330, isRuinedMachine: true, sprite: 'scrap', model3d: 'water_purifier' },
  refined_chip: { id: 'refined_chip', name: '精炼神经芯片', category: 'tech', baseValue: 220, fakeProne: true, sprite: 'chip', model3d: 'energy_cell' },
  optic_implant: { id: 'optic_implant', name: '军用义眼模组', category: 'tech', baseValue: 310, fakeProne: true, sprite: 'optic', model3d: 'dna_splicer' },
  supply_crate: { id: 'supply_crate', name: '加密补给箱 (Supply Crate)', category: 'tech', baseValue: 240, isCrate: true, sprite: 'crate', model3d: 'supply_crate' },
  access_keycard: { id: 'access_keycard', name: '空间站密钥卡 (Keycard)', category: 'tech', baseValue: 130, isKeycard: true, sprite: 'key', model3d: 'supply_crate' },
  hacked_keycard: { id: 'hacked_keycard', name: '破解空白密钥卡', category: 'contraband', baseValue: 195, isKeycard: true, isHackedKeycard: true, isContraband: true, sprite: 'key', model3d: 'smuggler_bay' },
  chem_solvent: { id: 'chem_solvent', name: '工业化学溶剂包', category: 'tech', baseValue: 50, sprite: 'med', model3d: 'chem_flask' },
  gunpowder: { id: 'gunpowder', name: '精制无烟火药', category: 'tech', baseValue: 75, sprite: 'drug', model3d: 'chem_flask' },

  // Luxury & Wine
  station_wine: { id: 'station_wine', name: '深空合成红酒', category: 'luxury', baseValue: 165, isDrink: true, isWine: true, fakeProne: true, sprite: 'wine', model3d: 'station_water' },
  antique_watch: { id: 'antique_watch', name: '旧地球机械表', category: 'luxury', baseValue: 360, fakeProne: true, sprite: 'watch', model3d: 'smuggler_bay' },

  // Contraband, Chemistry & Firearms
  stim_dream_dust: { id: 'stim_dream_dust', name: '梦境粉尘 (Dream Dust)', category: 'contraband', baseValue: 260, isContraband: true, isChem: true, defaultChemPurity: 74, sprite: 'drug', model3d: 'chem_flask' },
  nightmare_dust: { id: 'nightmare_dust', name: '噩梦毒粉 (Nightmare)', category: 'contraband', baseValue: 310, isContraband: true, isChem: true, defaultChemPurity: 88, sprite: 'drug', model3d: 'chem_flask' },
  phanta_pill: { id: 'phanta_pill', name: '高危芬塔胶囊 (Phanta)', category: 'contraband', baseValue: 480, isContraband: true, isChem: true, defaultChemPurity: 62, sprite: 'drug', model3d: 'chem_flask' },
  decker_smg: { id: 'decker_smg', name: '德克 10mm 冲锋枪', category: 'contraband', baseValue: 420, isContraband: true, isWeapon: true, sprite: 'gun', model3d: 'decker_smg' },
  double_shotgun: { id: 'double_shotgun', name: '双管防卫霰弹枪', category: 'contraband', baseValue: 490, isContraband: true, isWeapon: true, sprite: 'gun', model3d: 'decker_smg' },
  ammo_12g: { id: 'ammo_12g', name: '12号霰弹弹药箱', category: 'contraband', baseValue: 175, isContraband: true, isWeapon: true, sprite: 'gun', model3d: 'decker_smg' },
  ammo_25mm: { id: 'ammo_25mm', name: '25mm 榴弹匣', category: 'contraband', baseValue: 290, isContraband: true, isWeapon: true, sprite: 'gun', model3d: 'decker_smg' },
  stolen_sec_rig: { id: 'stolen_sec_rig', name: '安保部加密终端', category: 'contraband', baseValue: 380, isContraband: true, sprite: 'terminal', model3d: 'smuggler_bay' },
  crypto_key: { id: 'crypto_key', name: '密码解序器 (Desequencer)', category: 'contraband', baseValue: 540, isContraband: true, sprite: 'key', model3d: 'smuggler_bay' },
};

// Complete 9-Bounty Wanted Roster (EV-008)
export const WANTED_LIST = [
  { id: 'odin', name: '奥丁 (Odin)', alias: '码头搬运工', bounty: 300, faction: 'revolution', visualCue: '左眼红色义眼疤痕', desc: '潜入下层反应堆的通缉犯，官方最新补丁确认赏金 300 Cr。' },
  { id: 'fake_cop', name: '冒牌巡查官「灰衣」', alias: '治安巡查官', bounty: 350, faction: 'blackMarket', visualCue: '制服领口沾满油污', isFakeCop: true, desc: '穿脏制服假装盘查，专抢黑货不开罚单！直接按 6 呼叫真安保！' },
  { id: 'mira_v', name: '米拉·V', alias: '诊所实习生', bounty: 240, faction: 'revolution', visualCue: '银色短发与颈部条码', desc: '偷运免疫疫苗给下层贫民窟的反抗军联络人。' },
  { id: 'jax_knuckles', name: '铁指杰克斯', alias: '废料商人', bounty: 280, faction: 'blackMarket', visualCue: '双机械指虎与黄墨镜', desc: '连环抢劫三家垃圾场回收站的黑市打手。' },
  { id: 'dr_sable', name: '萨布博士', alias: '净水技师', bounty: 400, faction: 'cartel', visualCue: '暗绿防毒面罩', desc: '掌握秘密配方但被悬赏 400 Cr 的地下化学师。' },
  { id: 'kestrel', name: '红隼', alias: '上层收藏家', bounty: 400, faction: 'revolution', visualCue: '高领暗金风衣', desc: '盗取空间站核心配电蓝图的高危逃犯。' },
  { id: 'butcher_kane', name: '屠夫凯恩', alias: '冷链肉贩', bounty: 260, faction: 'blackMarket', visualCue: '沾血工业围裙与钢钩', desc: '放他一马可私下低价供货肉类，举报则得 260 Cr 赏金。' },
  { id: 'echo_9', name: '回声九号', alias: '数据快递员', bounty: 320, faction: 'revolution', visualCue: '太阳穴蓝色数据接口闪光', desc: '窃取安保部通缉数据库的黑客逃犯。' },
  { id: 'viper_chen', name: '毒蛇陈', alias: '军火走私客', bounty: 450, faction: 'blackMarket', visualCue: '左臂全黑碳纤义肢', desc: '向空间站走私重型 25mm 榴弹的头号军火通缉犯。' },
];

export const MARKET_EVENTS = [
  { id: 'water_crisis', name: '空间站缺水危机', duration: 3, desc: '净水主管道爆裂！所有水类商品价值暴涨 +65%，买家疯狂抢水。', categoryBoost: { water: 1.65 } },
  { id: 'security_crackdown', name: '安保部严打行动', duration: 2, desc: '治安巡检概率翻倍，但举报通缉犯赏金 +30%。', inspectionBoost: 2.0, bountyMult: 1.3 },
  { id: 'black_market_surge', name: '地下黑市狂欢夜', duration: 2, desc: '黑市买家大举涌入，违禁品、化学制品与芯片售价 +35%。', categoryBoost: { contraband: 1.35, tech: 1.25 } },
  { id: 'upper_gala', name: '上层甲板拍卖周', duration: 2, desc: '上层权贵光临下层淘宝，酒类古董、霓虹锦鲤与高纯水售价 +40%。', categoryBoost: { luxury: 1.4, bio: 1.3, water: 1.2 } },
  { id: 'blackout', name: '全站大停电 (Blackout)', duration: 1, desc: '主电网宕机！今晚电费归 0，但无「偷电旁路」或「自充电池」时充能器停摆！', isBlackout: true, categoryBoost: { tech: 1.35 } },
  { id: 'bio_shortage', name: '下层生鲜蛋白荒', duration: 2, desc: '合成食品工厂停产，赛博鼠、水培果蔬与水产鲜鱼价格暴涨 +50%！', categoryBoost: { bio: 1.50 } },
];

// Underground Exchange Live Commodities (EV-004 / EV-016)
export const EXCHANGE_TICKERS = [
  { id: 'ex_water', symbol: 'H2O-99', name: '医用纯净水期货', basePrice: 210, min: 130, max: 390, itemTemplateId: 'water_pure' },
  { id: 'ex_dust', symbol: 'DRM-LP', name: 'Lab Pure 梦境粉尘', basePrice: 420, min: 260, max: 720, itemTemplateId: 'stim_dream_dust' },
  { id: 'ex_chip', symbol: 'NRN-X', name: '精炼神经芯片', basePrice: 230, min: 140, max: 410, itemTemplateId: 'refined_chip' },
  { id: 'ex_koi', symbol: 'KOI-UP', name: '基因霓虹锦鲤', basePrice: 360, min: 220, max: 620, itemTemplateId: 'neon_koi' },
  { id: 'ex_ammo', symbol: '12G-HV', name: '军工 12G 弹药批货', basePrice: 185, min: 110, max: 340, itemTemplateId: 'ammo_12g' },
];

// Certified Appraisal Board Contract Templates (EV-016 / 4nub guide)
export const APPRAISAL_CONTRACTS = [
  { id: 'cyber_hand', name: '军用义体机械手', traits: ['钛合金指节 (+120)', '神经接口无氧化 (+85)', '批次微划痕 (-40)'], trueValue: 345, fee: 120 },
  { id: 'ribwich', name: '古董封装肋排汉堡 (Ribwich)', traits: ['真空封装完好 (+90)', '2077 纪念钢印 (+110)', '冷链轻微失温 (-30)'], trueValue: 260, fee: 100 },
  { id: 'plasma_cartridge', name: '高能等离子弹匣', traits: ['满能核心 98% (+180)', '军规密封环 (+95)', '外壳防伪编码正常 (+60)'], trueValue: 485, fee: 155 },
  { id: 'hyper_core', name: '超科技运算核心', traits: ['量子封装无拆痕 (+260)', '低噪冷却鳍片 (+140)', '缺原厂认证卡 (-60)'], trueValue: 640, fee: 200 },
];

export const TOOLS = [
  { key: '1', id: 'magnifier', name: '放大镜', desc: '检查封条破损与 3D 裂纹' },
  { key: '2', id: 'serial', name: '序列号仪', desc: '核验真伪与 3D 激光扫描' },
  { key: '3', id: 'purity', name: '纯度计', desc: '检测水纯度/化学纯度/酒龄' },
  { key: '4', id: 'contraband', name: '热度扫描', desc: '红外检测赃物热度与违禁' },
  { key: '5', id: 'aug_scanner', name: '义体扫描', desc: '耗电 25 识别失控改造人' },
  { key: '6', id: 'call_security', name: '呼叫安保', desc: '举报 9 名通缉犯 / 假警察' },
  { key: '7', id: 'defense_gun', name: '柜台防卫枪', desc: '击毙确认的敌对改造人' },
  { key: '8', id: 'smuggler_hide', name: '暗格快藏', desc: '将高危货品一键转入暗格' },
  { key: '9', id: 'auto_scanner', name: '自动全检', desc: '需解锁：一键完成 1~4 全检' },
];

// Complete 17 Endings Roster (2 Buyouts + 3 Phase-2 Grand Victories + 12 Loss Endings)
export const ENDINGS = {
  // 2 Primary Buyouts
  buyout_cash: { id: 'buyout_cash', type: 'buyout', title: '产权买断：现金业主 (#1/17)', desc: '你向房东一次性付清地契全款！永久免除房租，并解锁二阶段「地下交易所控盘」！' },
  buyout_mortgage: { id: 'buyout_mortgage', type: 'buyout', title: '产权买断：按揭还清 (#2/17)', desc: '你咬牙还清了高利贷的全部 5 期按揭，夺回了深空当铺的永久产权！' },
  // 3 Phase-2 Grand Victories
  phase2_syndicate: { id: 'phase2_syndicate', type: 'victory', title: '真结局：地下暗网之王 (#3/17)', desc: '你买断当铺并掌控地下交易所 100% 股权，成为下层甲板真正的无冕之王。' },
  phase2_security: { id: 'phase2_security', type: 'victory', title: '真结局：秩序特许巨头 (#4/17)', desc: '凭借与安保部的铁血合作与雄厚资本，你的当铺升格为空间站官方特许贸易枢纽。' },
  phase2_revolution: { id: 'phase2_revolution', type: 'victory', title: '真结局：星环黎明金主 (#5/17)', desc: '你暗中为反抗军输送纯净水、军火与芯片，彻底推翻了空间站旧秩序。' },
  // 12 Distinct Loss Endings
  eviction_rent: { id: 'eviction_rent', type: 'loss', title: '结局：欠租驱逐 (#6/17)', desc: '宽限期耗尽仍无法缴清本周房租。房东带着安保焊死了卷闸门。' },
  mortgage_default: { id: 'mortgage_default', type: 'loss', title: '结局：按揭违约 (#7/17)', desc: '未能按期支付高利贷分期。次日清晨，整间店铺连同设备被抵押清算。' },
  arrest_display_contraband: { id: 'arrest_display_contraband', type: 'loss', title: '结局：橱窗暴雷逮捕 (#8/17)', desc: '你把违禁品公然摆进了透明展示柜！巡逻无人机三秒内锁定店铺将你当场拷走。' },
  arrest_crime: { id: 'arrest_crime', type: 'loss', title: '结局：案底收网入狱 (#9/17)', desc: '安保部对你的犯罪调查案值达到 100，搜查令下达，全店查封入狱。' },
  execution_crime: { id: 'execution_crime', type: 'loss', title: '结局：轨道舱极刑 (#10/17)', desc: '累累重罪加上暴力抗法（案值 ≥ 160），空间站法庭直接执行了真空处决。' },
  aug_killed_player: { id: 'aug_killed_player', type: 'loss', title: '结局：改造人暴走 (#11/17)', desc: '未能识破潜伏的失控改造人，柜台前的螳螂刃瞬间终结了你的经营生涯。' },
  meltdown_reactor: { id: 'meltdown_reactor', type: 'loss', title: '结局：反应堆熔毁 (#12/17)', desc: '简易核反应堆完整度跌至 0%！次日清晨一声闷响，整间当铺化作辐射禁区。' },
  cartel_hit: { id: 'cartel_hit', type: 'loss', title: '结局：卡特尔清算 (#13/17)', desc: '连续违约 13 区卡特尔周配额，深夜清道夫破门而入结束了你的账单。' },
  toxic_phanta_shutdown: { id: 'toxic_phanta_shutdown', type: 'loss', title: '结局：剧毒批次封店 (#14/17)', desc: '你售出了纯度超过 75% 未经稀释的剧毒芬塔胶囊，导致顾客休克，安保部永久查封了当铺！' },
  faction_collapse_lowerLevels: { id: 'faction_collapse_lowerLevels', type: 'loss', title: '结局：下层暴动砸店 (#15/17)', desc: '下层居民声望跌至 -100，愤怒的工人冲垮了你的当铺卷闸门。' },
  faction_collapse_upperLevels: { id: 'faction_collapse_upperLevels', type: 'loss', title: '结局：上层资产冻结 (#16/17)', desc: '上层权贵声望跌至 -100，你的信用账户被空间站银行永久清零查封。' },
  faction_collapse_security: { id: 'faction_collapse_security', type: 'loss', title: '结局：安保部清剿 (#17/17)', desc: '安保部声望跌至 -100，特警小队直接将你的当铺定性为恐怖窝点强行清空。' },
  faction_collapse_blackMarket: { id: 'faction_collapse_blackMarket', type: 'loss', title: '结局：黑市暗杀封口 (#17b/17)', desc: '地下黑市声望跌至 -100，你在打烊回舱途中彻底消失在了通风管道里。' },
};

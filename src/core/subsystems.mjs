/**
 * Complete Subsystems Module for Deep Space Pawnshop (纯确定性逻辑，零 DOM / 零 Math.random):
 *  - Machine Energy Draw with Efficiency Modules (floor(base - base * effPct / 100), min 1)
 *  - Rat Ranching (feed, clean feces, disease risk, breeding & harvest)
 *  - Hydroponics (water purity + mineral tabs -> growthScore 0..100 -> harvest crops)
 *  - Aquaculture / Fish Tank (Tilapia, Neon Koi, Electric Eels -> +8 energy/night!)
 *  - Underground Chemistry Lab (Dream Dust, Nightmare 50°C cap, Caffeine, Phanta >75% toxic dilution, Gunpowder)
 *  - DNA Manipulator (gene-edit bio stock: Mutant-Resist / Bioluminescent +45% value)
 *  - Supply Crates & Keycards (crack crates for high-tier loot)
 *  - Appraisal Board Jobs (Cybernetic Hands, Ribwiches, Plasma Cartridges)
 *  - Underground Exchange (live fluctuating commodity market + bulk trade)
 *  - Vending Machine passive daily sales + Ammo Press + Recycler + Deconstructor + Makeshift Reactor
 */
import {
  APPRAISAL_CONTRACTS,
  EXCHANGE_TICKERS,
  MACHINES,
} from './constants.mjs';
import { createItem } from './catalog.mjs';

export function getMachineEnergyDraw(state, machineId, rules) {
  const m = MACHINES[machineId];
  if (!m || !m.energyPerNight) return 0;
  const mods = state.machineModules?.[machineId] || { quality: 0, performance: 0, efficiency: 0 };
  const effPct = mods.efficiency * rules.MODULE_EFFICIENCY_STEP_PCT;
  if (machineId === 'agewell') {
    // Exact EV quirk: AgeWell counts Efficiency at half, and Performance also reduces draw
    const combinedPct = effPct * 0.5 + mods.performance * 8;
    return Math.max(1, Math.floor(m.energyPerNight - (m.energyPerNight * combinedPct) / 100));
  }
  return Math.max(1, Math.floor(m.energyPerNight - (m.energyPerNight * effPct) / 100));
}

export function getMachineModLevel(state, machineId, modType) {
  return state.machineModules?.[machineId]?.[modType] || 0;
}

export function createInitialSubsystemsState(scenarioId, rules) {
  const exchangePrices = {};
  for (const t of EXCHANGE_TICKERS) {
    exchangePrices[t.id] = t.basePrice;
  }
  return {
    machineModules: {}, // { [machineId]: { quality: 0, performance: 0, efficiency: 0 } }
    wildFavor: 0,
    hasWaterLicense: scenarioId === 'water_merchant',
    hasFirearmsPermit: false,
    powerServiceEnabled: true,
    outOfStockNeon: null, // Blocks unwanted seller category!
    reactorIntegrity: rules.REACTOR_START_INTEGRITY,
    reactorElectronicParts: 0, // Each reduces nightly decay by 1 (up to 18)
    reactorWasteCount: 0,
    cartelContractActive: scenarioId === 'chemist',
    cartelExitProgress: 0, // Needs 5 weekly approvals / 200 rep equivalent
    cartelMissedQuotas: 0,
    cartelTargetPurity: 65,
    ratFarm: {
      rats: scenarioId === 'rat_wrangler' ? 3 : 0,
      fed: true,
      feces: 0,
      health: 100,
      geneSpliced: false,
    },
    hydroponics: {
      cropId: null, // 'nutrifruit' | 'kotton_bale' | 'dream_cap' | 'coffee_bean'
      daysGrown: 0,
      daysNeeded: 3,
      growthScore: 100,
      waterPurity: 98.5,
      mineralFed: false,
      geneSpliced: false,
    },
    fishTank: {
      species: null, // 'station_tilapia' | 'neon_koi' | 'electric_eel'
      count: 0,
      daysGrown: 0,
      waterPurity: 98.5,
      fed: false,
      geneSpliced: false,
    },
    exchangePrices,
    exchangeHoldings: {}, // { [tickerId]: qty }
    dailyAppraisal: null, // { contractId, name, traits, trueValue, fee, completed }
  };
}

/**
 * Roll new daily Underground Exchange prices & daily Appraisal Board job deterministically.
 */
export function refreshDailyMarkets(state, rng) {
  for (const t of EXCHANGE_TICKERS) {
    const prev = state.exchangePrices[t.id] ?? t.basePrice;
    const pct = rng.floatRange(-0.18, 0.20);
    let next = Math.round(prev * (1 + pct));
    // Mean-revert gently toward basePrice
    next = Math.round(next * 0.85 + t.basePrice * 0.15);
    if (state.activeEvent?.id === 'water_crisis' && t.id === 'ex_water') next = Math.round(next * 1.22);
    if (state.activeEvent?.id === 'black_market_surge' && t.id === 'ex_dust') next = Math.round(next * 1.18);
    state.exchangePrices[t.id] = Math.max(t.min, Math.min(t.max, next));
  }

  const tpl = rng.pick(APPRAISAL_CONTRACTS);
  const jitter = rng.int(-25, 30);
  state.dailyAppraisal = {
    contractId: tpl.id,
    name: tpl.name,
    traits: tpl.traits,
    trueValue: Math.max(80, tpl.trueValue + jitter),
    fee: tpl.fee,
    completed: false,
  };
}

/**
 * Craft Chemistry recipe (Dream Dust, Nightmare Dust, Lab Caffeine, Phanta, Gunpowder, Wine).
 */
export function executeChemistryCraft(state, recipeId, tempC, diluteToSafe, nextId, rules, log) {
  const qualMod = getMachineModLevel(state, 'chem_lab', 'quality');
  const perfMod = getMachineModLevel(state, 'chem_lab', 'performance');
  const qty = 1 + Math.min(1, perfMod);

  const consumeTemplate = (tplId) => {
    const idx = state.inventory.findIndex(it => it.templateId === tplId);
    if (idx === -1) return null;
    return state.inventory.splice(idx, 1)[0];
  };

  if (recipeId === 'dream_dust') {
    if (!state.inventory.some(it => it.templateId === 'dream_cap')) {
      return { ok: false, error: '缺少原料：梦境菇原材 (Dream Cap)' };
    }
    consumeTemplate('dream_cap');
    const purity = Math.min(99, 72 + qualMod * 9 + (tempC >= 55 && tempC <= 75 ? 10 : -8));
    for (let i = 0; i < qty; i++) {
      const item = createItem('stim_dream_dust', nextId, { preInspected: true, chemPurity: purity }, rules);
      state.inventory.push(item);
    }
    state.stats.chemCrafted = (state.stats.chemCrafted || 0) + qty;
    log(`🧪 化学精炼完成：产出 ${qty} 份「梦境粉尘」（纯度 ${purity}%${purity >= 90 ? ' · Lab Pure' : ''}）。`);
    return { ok: true, purity, qty };
  }

  if (recipeId === 'nightmare_dust') {
    if (!state.inventory.some(it => it.templateId === 'dream_cap')) {
      return { ok: false, error: '缺少原料：梦境菇原材 (Dream Cap)' };
    }
    consumeTemplate('dream_cap');
    // Exact EV quirk: Nightmare Cap ruins if heated above 50°C!
    if (tempC > rules.NIGHTMARE_MAX_TEMP_C) {
      log(`💥 化学事故！噩梦毒粉温度 (${tempC}°C) 超过 ${rules.NIGHTMARE_MAX_TEMP_C}°C 上限，整批焦糊报废！`);
      return { ok: true, ruined: true };
    }
    const purity = Math.min(99, 80 + qualMod * 8);
    const item = createItem('nightmare_dust', nextId, { preInspected: true, chemPurity: purity }, rules);
    state.inventory.push(item);
    state.stats.chemCrafted = (state.stats.chemCrafted || 0) + 1;
    log(`🧪 低温精炼成功 (${tempC}°C)：产出「噩梦毒粉」（纯度 ${purity}%）。`);
    return { ok: true, purity };
  }

  if (recipeId === 'lab_caffeine') {
    if (!state.inventory.some(it => it.templateId === 'coffee_bean')) {
      return { ok: false, error: '缺少原料：太空咖啡豆' };
    }
    consumeTemplate('coffee_bean');
    const purity = Math.min(99, 86 + qualMod * 6);
    const item = createItem('lab_caffeine', nextId, { preInspected: true, chemPurity: purity }, rules);
    state.inventory.push(item);
    log(`☕ 合法精炼完成：产出「实验纯咖啡因」（零违禁风险，纯度 ${purity}%）。`);
    return { ok: true, purity };
  }

  if (recipeId === 'phanta_pill') {
    if (!state.inventory.some(it => it.templateId === 'chem_solvent')) {
      return { ok: false, error: '缺少原料：工业化学溶剂包' };
    }
    consumeTemplate('chem_solvent');
    // Exact EV quirk: Undiluted Phanta (~86%) is >75% toxic! Diluting brings it to safe ~62%
    const purity = diluteToSafe ? 62 : Math.min(95, 84 + qualMod * 4);
    const item = createItem('phanta_pill', nextId, { preInspected: true, chemPurity: purity }, rules);
    state.inventory.push(item);
    log(`☢️ 合成高危芬塔胶囊（纯度 ${purity}%${purity > rules.PHANTA_TOXIC_PURITY ? ' · ⚠️ 超过75%有剧毒致死风险！' : ' · 已稀释至安全街售级'}）。`);
    return { ok: true, purity };
  }

  if (recipeId === 'gunpowder') {
    if (!state.inventory.some(it => it.templateId === 'chem_solvent')) {
      return { ok: false, error: '缺少原料：工业化学溶剂包' };
    }
    consumeTemplate('chem_solvent');
    const item = createItem('gunpowder', nextId, { preInspected: true }, rules);
    state.inventory.push(item);
    log('💥 化学合成完成：产出「精制无烟火药」（可供弹药冲压机造弹）。');
    return { ok: true };
  }

  if (recipeId === 'brew_wine') {
    if (!state.inventory.some(it => it.templateId === 'nutrifruit')) {
      return { ok: false, error: '缺少原料：巨型营养果' };
    }
    consumeTemplate('nutrifruit');
    const wine = createItem('station_wine', nextId, { preInspected: true, agedLevel: 1 }, rules);
    state.inventory.push(wine);
    log('🍷 发酵酿造完成：产出「深空合成红酒 (Lv.1)」，可放陈酿机继续升值！');
    return { ok: true };
  }

  return { ok: false, error: `未知配方：${recipeId}` };
}

/**
 * Run overnight processing for all extended production subsystems:
 * Reactor, Rat Ranch, Hydroponics, Fish Tank, Recycler, Deconstructor, Ammo Press, Vending Machine, Cartel Quota.
 */
export function runOvernightSubsystems(state, rng, spendEnergy, nextId, rules, report) {
  const maxEnergy = state.batteryCells * rules.BATTERY_CELL_CAPACITY;

  // A. Makeshift Reactor (EV power guide: decays 18 - electronicParts per night; <=0 triggers MELTDOWN!)
  if (state.ownedMachines.includes('makeshift_reactor')) {
    const decay = Math.max(0, rules.REACTOR_NIGHTLY_DECAY - state.reactorElectronicParts);
    state.reactorIntegrity = Math.max(0, state.reactorIntegrity - decay);
    if (state.reactorIntegrity <= 0) {
      report.push('☢️ 致命警告：简易核反应堆完整度归零，堆芯熔毁！');
      return { meltdown: true };
    }
    if (state.reactorIntegrity > 25) {
      state.powerPaid = true;
      state.batteryEnergy = Math.min(maxEnergy, state.batteryEnergy + 20);
      report.push(`☢️ 简易反应堆供电中：电池 +20，完整度剩余 ${state.reactorIntegrity}%（每晚损耗 ${decay}）。`);
    } else {
      report.push(`⚠️ 简易反应堆完整度过低 (${state.reactorIntegrity}%)，已停止供电，请立刻用废金属维修！`);
    }
  }

  // B. PowerBloc adjacency charging (requires powerPaid)
  if (state.ownedMachines.includes('powerbloc') && state.powerPaid) {
    const psuMult = state.ownedMachines.includes('commercial_psu') ? 2 : 1;
    const gain = rules.POWERBLOC_CHARGE_PER_NIGHT * psuMult;
    state.batteryEnergy = Math.min(maxEnergy, state.batteryEnergy + gain);
    report.push(`🔌 PowerBloc 邻接补电 +${gain}（当前 ${state.batteryEnergy}/${maxEnergy}）。`);
  }

  // C. Rat Ranching overnight tick (EV: feed, clean feces, disease, breed)
  if (state.ownedMachines.includes('rat_cage') && state.ratFarm.rats > 0) {
    const draw = getMachineEnergyDraw(state, 'rat_cage', rules);
    if (spendEnergy(draw)) {
      state.ratFarm.feces += state.ratFarm.rats;
      if (!state.ratFarm.fed) {
        state.ratFarm.health = Math.max(0, state.ratFarm.health - 22);
      } else if (state.ratFarm.feces >= 6) {
        const penalty = state.perk === 'rodent_whisperer' ? 8 : 18;
        state.ratFarm.health = Math.max(0, state.ratFarm.health - penalty);
        report.push('🐀 鼠笼粪便过多！赛博鼠健康度下降，请及时清理！');
      } else {
        state.ratFarm.health = Math.min(100, state.ratFarm.health + 10);
        if (state.ratFarm.rats >= 2 && state.ratFarm.rats < 10) {
          const born = state.perk === 'rodent_whisperer' ? 2 : 1;
          state.ratFarm.rats = Math.min(10, state.ratFarm.rats + born);
          report.push(`🐀 赛博鼠群健康繁殖 +${born} 只（当前 ${state.ratFarm.rats} 只，可出栏变现）。`);
        }
      }
      state.ratFarm.fed = false;
    }
  }

  // D. Hydroponic Farming overnight tick (EV: Kotton sensitive to <99% purity; mineral tabs protect growthScore)
  if (state.ownedMachines.includes('hydroponics') && state.hydroponics.cropId) {
    const draw = getMachineEnergyDraw(state, 'hydroponics', rules);
    if (spendEnergy(draw)) {
      const h = state.hydroponics;
      const purityReq = h.cropId === 'kotton_bale' ? 99.0 : 97.5;
      if (h.waterPurity < purityReq && !h.geneSpliced) {
        h.growthScore = Math.max(20, h.growthScore - 20);
        report.push(`🌱 水培水质不达标 (${h.waterPurity.toFixed(1)}%)，作物生长分降至 ${h.growthScore}%！`);
      }
      if (!h.mineralFed && !h.geneSpliced) {
        h.growthScore = Math.max(30, h.growthScore - 10);
      }
      h.daysGrown += 1 + (getMachineModLevel(state, 'hydroponics', 'performance') > 0 ? 1 : 0);
      if (h.daysGrown >= h.daysNeeded) {
        const yieldCount = (h.growthScore >= 85 ? 2 : 1) + (h.geneSpliced ? 1 : 0);
        for (let i = 0; i < yieldCount; i++) {
          if (state.inventory.length < rules.INVENTORY_MAX_SLOTS) {
            const crop = createItem(h.cropId, nextId, {
              preInspected: true,
              geneBoost: h.geneSpliced,
            }, rules);
            state.inventory.push(crop);
          }
        }
        report.push(`🌿 水培收获：产出 ${yieldCount} 份作物（生长分 ${h.growthScore}%${h.geneSpliced ? ' · 基因强化' : ''}）！`);
        h.cropId = null;
        h.daysGrown = 0;
        h.growthScore = 100;
        h.mineralFed = false;
        h.geneSpliced = false;
      }
    }
  }

  // E. Aquaculture / Fish Tank overnight tick (Electric Eels generate +8 battery energy!)
  if (state.ownedMachines.includes('fish_tank') && state.fishTank.species && state.fishTank.count > 0) {
    const draw = getMachineEnergyDraw(state, 'fish_tank', rules);
    if (spendEnergy(draw)) {
      const f = state.fishTank;
      if (f.species === 'electric_eel') {
        const eelEnergy = 8 * f.count;
        state.batteryEnergy = Math.min(maxEnergy, state.batteryEnergy + eelEnergy);
        report.push(`⚡ 发电鳗鱼群生物放电 +${eelEnergy} 电量！`);
      }
      f.daysGrown += 1;
      if (f.daysGrown >= 2 && f.fed) {
        if (state.inventory.length < rules.INVENTORY_MAX_SLOTS) {
          const fish = createItem(f.species, nextId, {
            preInspected: true,
            geneBoost: f.geneSpliced,
          }, rules);
          state.inventory.push(fish);
          report.push(`🐟 水产鱼缸收获 1 条「${fish.name}」${f.geneSpliced ? '（基因荧光 +45%）' : ''}！`);
        }
        f.daysGrown = 0;
        f.fed = false;
      }
    }
  }

  // F. Recycler (breaks scrap/empty battery into electronic_parts)
  if (state.ownedMachines.includes('recycler')) {
    const idx = state.inventory.findIndex(it => it.templateId === 'energy_cell_empty' || it.templateId === 'scrap_metal');
    if (idx !== -1 && spendEnergy(getMachineEnergyDraw(state, 'recycler', rules))) {
      const [old] = state.inventory.splice(idx, 1);
      state.inventory.push(createItem('electronic_parts', nextId, { preInspected: true }, rules));
      report.push(`♻️ 回收机运行：将「${old.name}」分解为「精密电子元件」。`);
    }
  }

  // G. Deconstructor (safely disassembles ruined_machine into refined_chip + electronic_parts)
  if (state.ownedMachines.includes('deconstructor')) {
    const idx = state.inventory.findIndex(it => it.isRuinedMachine);
    if (idx !== -1 && spendEnergy(getMachineEnergyDraw(state, 'deconstructor', rules))) {
      const [ruined] = state.inventory.splice(idx, 1);
      state.inventory.push(createItem('refined_chip', nextId, { preInspected: true }, rules));
      state.inventory.push(createItem('electronic_parts', nextId, { preInspected: true }, rules));
      report.push(`🔧 精密拆解台完成：无损拆解「${ruined.name}」并提取芯片与电子元件！`);
    }
  }

  // H. Ammo Press (Scrap Metal + Gunpowder -> 12G or 25mm Ammo)
  if (state.ownedMachines.includes('ammo_press')) {
    const scrapIdx = state.inventory.findIndex(it => it.templateId === 'scrap_metal');
    const gpIdx = state.inventory.findIndex(it => it.templateId === 'gunpowder');
    if (scrapIdx !== -1 && gpIdx !== -1 && spendEnergy(getMachineEnergyDraw(state, 'ammo_press', rules))) {
      const highIdx = Math.max(scrapIdx, gpIdx);
      const lowIdx = Math.min(scrapIdx, gpIdx);
      state.inventory.splice(highIdx, 1);
      state.inventory.splice(lowIdx, 1);
      const qual = getMachineModLevel(state, 'ammo_press', 'quality');
      const tpl = qual > 0 ? 'ammo_25mm' : 'ammo_12g';
      const ammo = createItem(tpl, nextId, { preInspected: true }, rules);
      state.inventory.push(ammo);
      report.push(`🔫 弹药冲压机运行：产出 1 箱「${ammo.name}」！`);
    }
  }

  // I. Vending Machine (passive daily sales of everyday/drink stock at +15% markup!)
  if (state.ownedMachines.includes('vending_machine')) {
    const idx = state.inventory.findIndex(it => (it.category === 'everyday' || it.isDrink) && !it.isContraband && !it.isFake);
    if (idx !== -1 && spendEnergy(getMachineEnergyDraw(state, 'vending_machine', rules))) {
      const [sold] = state.inventory.splice(idx, 1);
      const gain = Math.round(sold.baseValue * 1.15);
      state.credits += gain;
      state.stats.totalDeals += 1;
      state.stats.totalRevenue += gain;
      report.push(`🥤 自动售货机被动成交：售出「${sold.name}」收入 +${gain} Cr！`);
    }
  }

  // J. Weekly Sector 13 Cartel Quota Check (Chemist start)
  if (state.cartelContractActive && state.day % rules.RENT_CYCLE_DAYS === 0) {
    const dustIdx = state.inventory.findIndex(it => it.templateId === 'stim_dream_dust');
    if (dustIdx !== -1) {
      const [dust] = state.inventory.splice(dustIdx, 1);
      const purity = dust.chemPurity ?? 70;
      const repGain = purity >= state.cartelTargetPurity ? 15 : 6;
      const stipend = 150 + Math.max(0, state.factions.cartel) * 3;
      state.credits += stipend;
      state.factions.cartel = Math.min(rules.FACTION_MAX, state.factions.cartel + repGain);
      state.cartelExitProgress += 1;
      state.cartelMissedQuotas = 0;
      report.push(`💼 13区卡特尔周配额已交付（纯度 ${purity}%），发放津贴 +${stipend} Cr，卡特尔声望 +${repGain}！`);
    } else {
      state.cartelMissedQuotas += 1;
      state.factions.cartel = Math.max(rules.FACTION_MIN, state.factions.cartel - 25);
      report.push(`⚠️ 警告：本周未交付 13 区卡特尔梦境粉尘配额（违约 ${state.cartelMissedQuotas}/2）！`);
      if (state.cartelMissedQuotas >= 2) {
        return { cartelHit: true };
      }
    }
  }

  return { meltdown: false, cartelHit: false };
}

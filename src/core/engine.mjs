import {
  buildRules,
  DIFFICULTIES,
  ENDINGS,
  EXCHANGE_TICKERS,
  FACTIONS,
  MACHINE_MODULES,
  MACHINES,
  MARKET_EVENTS,
  SCENARIOS,
  WANTED_LIST,
} from './constants.mjs';
import {
  computeItemValue,
  createItem,
  generateDailyQueue,
  getWaterGrade,
  upgradeWaterPurity,
} from './catalog.mjs';
import {
  createInitialSubsystemsState,
  executeChemistryCraft,
  getMachineEnergyDraw,
  getMachineModLevel,
  refreshDailyMarkets,
  runOvernightSubsystems,
} from './subsystems.mjs';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function cloneState(state) {
  return structuredClone(state);
}

function getAllOwnedItems(state) {
  return [...state.inventory, ...state.displayCase, ...state.smugglerBay];
}

function findAndRemoveItem(state, uid) {
  for (const listName of ['inventory', 'displayCase', 'smugglerBay']) {
    const idx = state[listName].findIndex(it => it.uid === uid);
    if (idx !== -1) {
      const [item] = state[listName].splice(idx, 1);
      return { item, from: listName };
    }
  }
  return null;
}

function addFactionRep(state, factionId, delta, rules) {
  if (!factionId || typeof state.factions[factionId] !== 'number') return;
  state.factions[factionId] = clamp(
    state.factions[factionId] + delta,
    rules.FACTION_MIN,
    rules.FACTION_MAX
  );
  // Revoke Firearms Permit if Security reputation falls below -30 (EV patch note)
  if (factionId === 'security' && state.factions.security < -30 && state.hasFirearmsPermit) {
    state.hasFirearmsPermit = false;
  }
}

function computeDeedPrice(day, difficulty, rules) {
  const base = rules.DEED_BASE[difficulty] ?? rules.DEED_BASE.normal;
  if (day <= rules.DEED_RISE_START_DAY) return base;
  const extra = (day - rules.DEED_RISE_START_DAY) * rules.DEED_DAILY_RISE;
  const cap = base + (rules.DEED_CAP_NORMAL - rules.DEED_BASE.normal);
  return Math.min(cap, base + extra);
}

function computePowerServiceBill(state, rules) {
  if (state.ownedMachines.includes('power_hijack')) return 0;
  if (state.ownedMachines.includes('makeshift_reactor') && state.reactorIntegrity > 25) return 0;
  if (state.activeEvent?.isBlackout) return 0;
  const diffMult = DIFFICULTIES[state.difficulty]?.powerMult ?? 1;
  const tenDaySteps = Math.floor((state.day - 1) / 10) * rules.POWER_TEN_DAY_STEP;
  return (rules.NIGHTLY_POWER_BASE_BILL + tenDaySteps) * diffMult;
}

function checkTerminalConditions(state, events, rules) {
  if (state.phase === 'GAME_OVER') return;

  if (state.crimeValue >= rules.CRIME_EXECUTION_THRESHOLD) {
    state.phase = 'GAME_OVER';
    state.endingId = 'execution_crime';
    events.push({ type: 'GAME_OVER', endingId: state.endingId, message: ENDINGS.execution_crime.desc });
    return;
  }
  if (state.crimeValue >= rules.CRIME_ARREST_THRESHOLD) {
    state.phase = 'GAME_OVER';
    state.endingId = 'arrest_crime';
    events.push({ type: 'GAME_OVER', endingId: state.endingId, message: ENDINGS.arrest_crime.desc });
    return;
  }

  for (const [fid, def] of Object.entries(FACTIONS)) {
    if (def.fatalAtNeg100 && state.factions[fid] <= rules.FACTION_MIN) {
      state.phase = 'GAME_OVER';
      state.endingId = `faction_collapse_${fid}`;
      events.push({
        type: 'GAME_OVER',
        endingId: state.endingId,
        message: `${def.name}声望跌至 -100！${ENDINGS[state.endingId]?.desc || ''}`,
      });
      return;
    }
  }
}

function advanceCustomerQueue(state, events) {
  state.queue.shift();
  state.currentOfferStatus = null;
  if (state.queue.length === 0) {
    state.phase = 'CLOSE';
    events.push({ type: 'PHASE_CHANGE', phase: 'CLOSE', message: '今日客流已清完，请整理柜台并隐藏违禁品后打烊。' });
  }
}

/**
 * Create a brand-new deterministic GameState covering all 8 specializations & subsystems.
 */
export function createInitialState(config = {}) {
  const scenarioId = config.scenarioId && SCENARIOS[config.scenarioId] ? config.scenarioId : 'apprentice';
  const difficulty = config.difficulty && DIFFICULTIES[config.difficulty] ? config.difficulty : 'normal';
  const rules = buildRules(config.ruleOverrides || {});
  const scenario = SCENARIOS[scenarioId];
  const diffDef = DIFFICULTIES[difficulty];

  let idSeq = 1;
  const nextId = () => idSeq++;

  const factions = {
    lowerLevels: 0,
    upperLevels: 0,
    security: 0,
    blackMarket: 0,
    revolution: 0,
    cartel: 0,
  };
  for (const [k, v] of Object.entries(scenario.factionMods || {})) {
    factions[k] = clamp(v, rules.FACTION_MIN, rules.FACTION_MAX);
  }

  const inventory = scenario.startingItems.map(tplId =>
    createItem(tplId, nextId, { preInspected: true }, rules)
  );

  const sub = createInitialSubsystemsState(scenarioId, rules);

  return {
    version: 2,
    scenarioId,
    difficulty,
    perk: scenario.perk,
    ruleOverrides: config.ruleOverrides || {},
    idSeq,
    day: 1,
    phase: 'SETUP',
    credits: Math.max(50, scenario.credits + diffDef.startBonus),
    rentAmount: rules.RENT_BASE,
    rentGraceUsed: false,
    boughtOut: false,
    deedPrice: computeDeedPrice(1, difficulty, rules),
    mortgageRemaining: 0,
    mortgageWeekly: 0,
    powerPaid: true,
    batteryCells: scenario.batteryCells,
    batteryEnergy: scenario.batteryEnergy,
    crimeValue: 0,
    securityRecordCount: 0,
    insuranceDays: 0,
    uninsuredStreak: 0,
    hasBusinessPermit: Boolean(scenario.hasPermit),
    scavengedLastNight: false,
    activeNeonSign: null,
    activeEvent: null,
    activeEventDaysLeft: 0,
    factions,
    inventory,
    displayCase: [],
    smugglerBay: [],
    ownedMachines: [...scenario.machines].sort(),
    capturedWantedIds: [],
    queue: [],
    currentOfferStatus: null,
    lastNightPowerSummary: null,
    nightlyReport: [],
    ...sub,
    stats: {
      totalDeals: 0,
      totalRevenue: 0,
      fakesSpotted: 0,
      wantedReported: 0,
      augsNeutralized: 0,
      itemsPurified: 0,
      chemCrafted: 0,
      cratesOpened: 0,
      appraisalsDone: 0,
      dnaSpliced: 0,
    },
    phase2Control: 0,
    endingId: null,
    logs: [
      `[Day 1] 欢迎来到深空当铺全功能复刻版（${scenario.name} / ${diffDef.name}）。第 7 天需缴 ${rules.RENT_BASE} Cr 房租，终极目标：买断店铺并称霸空间站！`,
    ],
  };
}

/**
 * Pure deterministic reducer: step(state, action, rng, extraRuleOverrides) -> { state, events }
 */
export function step(prevState, action, rng, extraRuleOverrides = null) {
  const state = cloneState(prevState);
  const rules = buildRules({ ...(state.ruleOverrides || {}), ...(extraRuleOverrides || {}) });
  const events = [];

  const nextId = () => {
    const id = state.idSeq;
    state.idSeq += 1;
    return id;
  };
  const log = (msg) => {
    state.logs.unshift(`[D${state.day}] ${msg}`);
    if (state.logs.length > 80) state.logs.length = 80;
  };

  if (state.phase === 'GAME_OVER') {
    events.push({ type: 'RUN_ENDED', endingId: state.endingId });
    return { state, events };
  }

  switch (action.type) {
    case 'UPDATE_RULES': {
      state.ruleOverrides = { ...(state.ruleOverrides || {}), ...(action.overrides || {}) };
      log('已更新经济/难度调优参数。');
      events.push({ type: 'RULES_UPDATED' });
      break;
    }

    case 'TOGGLE_POWER_SERVICE': {
      state.powerServiceEnabled = !state.powerServiceEnabled;
      log(state.powerServiceEnabled ? '已勾选夜间电力服务（充能器/PowerBloc 夜间生效）。' : '已取消勾选夜间电力服务（省下基础电费，但充能器停工）。');
      events.push({ type: 'POWER_TOGGLED', enabled: state.powerServiceEnabled });
      break;
    }

    case 'STOCK_DISPLAY': {
      if (state.phase !== 'SETUP' && state.phase !== 'CLOSE') break;
      const maxSlots = rules.DISPLAY_BASE_SLOTS + (state.ownedMachines.includes('mirage_projector') ? 2 : 0);
      if (state.displayCase.length >= maxSlots) {
        events.push({ type: 'ERROR', message: '橱窗展示柜已满！' });
        break;
      }
      const found = findAndRemoveItem(state, action.itemUid);
      if (!found) break;
      state.displayCase.push(found.item);
      const illegalDisplay = found.item.isContraband && !(found.item.isWeapon && state.hasFirearmsPermit);
      if (illegalDisplay) {
        state.phase = 'GAME_OVER';
        state.endingId = 'arrest_display_contraband';
        log(`警报！你将违禁品「${found.item.name}」摆进了透明展示柜，安保部当场破门逮捕！`);
        events.push({ type: 'INSTANT_ARREST', endingId: state.endingId });
        return { state, events };
      }
      log(`已将「${found.item.name}」上架橱窗，吸引更多对应买家。`);
      events.push({ type: 'DISPLAY_UPDATED' });
      break;
    }

    case 'UNSTOCK_DISPLAY': {
      const idx = state.displayCase.findIndex(it => it.uid === action.itemUid);
      if (idx === -1) break;
      const [item] = state.displayCase.splice(idx, 1);
      state.inventory.push(item);
      log(`已将「${item.name}」从橱窗撤回库存。`);
      events.push({ type: 'DISPLAY_UPDATED' });
      break;
    }

    case 'MOVE_TO_SMUGGLER_BAY': {
      if (!state.ownedMachines.includes('smuggler_bay')) {
        events.push({ type: 'ERROR', message: '尚未购买「走私者暗格」。' });
        break;
      }
      if (state.smugglerBay.length >= rules.SMUGGLER_BAY_SLOTS) {
        events.push({ type: 'ERROR', message: '走私者暗格已满（6/6）。' });
        break;
      }
      const found = findAndRemoveItem(state, action.itemUid);
      if (!found) break;
      state.smugglerBay.push(found.item);
      log(`已将「${found.item.name}」藏入走私者暗格（免疫搜查）。`);
      events.push({ type: 'SMUGGLER_UPDATED' });
      break;
    }

    case 'REMOVE_FROM_SMUGGLER_BAY': {
      const idx = state.smugglerBay.findIndex(it => it.uid === action.itemUid);
      if (idx === -1) break;
      const [item] = state.smugglerBay.splice(idx, 1);
      state.inventory.push(item);
      log(`已将「${item.name}」从暗格取出至主库存。`);
      events.push({ type: 'SMUGGLER_UPDATED' });
      break;
    }

    case 'TOGGLE_NEON_SIGN': {
      if (state.phase !== 'SETUP') break;
      state.activeNeonSign = state.activeNeonSign === action.category ? null : action.category;
      log(state.activeNeonSign ? `招客霓虹已设为【${state.activeNeonSign}】类卖家。` : '已关闭招客霓虹。');
      events.push({ type: 'NEON_UPDATED', category: state.activeNeonSign });
      break;
    }

    case 'TOGGLE_OUT_OF_STOCK_NEON': {
      if (state.phase !== 'SETUP') break;
      state.outOfStockNeon = state.outOfStockNeon === action.category ? null : action.category;
      log(state.outOfStockNeon ? `缺货霓虹已屏蔽【${state.outOfStockNeon}】类卖家上门。` : '已取消缺货屏蔽招牌。');
      events.push({ type: 'NEON_UPDATED', blocked: state.outOfStockNeon });
      break;
    }

    case 'BUY_MACHINE': {
      const m = MACHINES[action.machineId];
      if (!m) break;
      if (state.ownedMachines.includes(m.id)) {
        events.push({ type: 'ERROR', message: `已拥有设备：${m.name}` });
        break;
      }
      if (m.id === 'fish_tank' && !state.hasWaterLicense) {
        events.push({ type: 'ERROR', message: '开启水产养鱼缸需先办理「售水执照 (260 Cr)」！' });
        break;
      }
      let price = m.id === 'furnace' && state.day > 6 ? 400 : m.cost;
      if (m.id === 'power_hijack') {
        price = DIFFICULTIES[state.difficulty]?.hijackCost ?? m.cost;
      }
      // Wild's Favor gives 2% discount per favor (max 20%) on Joe Wild network upgrades
      if (m.vendor === 'joe_wild' && state.wildFavor > 0) {
        price = Math.round(price * (1 - Math.min(0.20, state.wildFavor * 0.02)));
      }
      if (state.credits < price) {
        events.push({ type: 'ERROR', message: `信用点不足（需要 ${price} Cr）。` });
        break;
      }
      state.credits -= price;
      state.ownedMachines.push(m.id);
      state.ownedMachines.sort();
      if (m.vendor === 'joe_wild') state.wildFavor += 1;
      if (m.id === 'rat_cage' && state.ratFarm.rats === 0) state.ratFarm.rats = 2;
      if (m.id === 'makeshift_reactor') state.reactorIntegrity = rules.REACTOR_START_INTEGRITY;
      log(`购入设备「${m.name}」(-${price} Cr)${m.vendor === 'joe_wild' ? `，怀尔德人情 +1 (当前 ${state.wildFavor})` : ''}。`);
      events.push({ type: 'MACHINE_BOUGHT', machineId: m.id, price });
      break;
    }

    case 'INSTALL_MODULE': {
      const { machineId, modType } = action;
      const modDef = MACHINE_MODULES[modType];
      if (!modDef || !state.ownedMachines.includes(machineId)) {
        events.push({ type: 'ERROR', message: '请先安装目标设备再加装升级模块。' });
        break;
      }
      if (!state.machineModules[machineId]) {
        state.machineModules[machineId] = { quality: 0, performance: 0, efficiency: 0 };
      }
      if (state.machineModules[machineId][modType] >= 3) {
        events.push({ type: 'ERROR', message: '该类模块已达上限（3/3）。' });
        break;
      }
      if (state.credits < modDef.cost) {
        events.push({ type: 'ERROR', message: `信用点不足（需 ${modDef.cost} Cr）。` });
        break;
      }
      state.credits -= modDef.cost;
      state.machineModules[machineId][modType] += 1;
      const newDraw = getMachineEnergyDraw(state, machineId, rules);
      log(`已为「${MACHINES[machineId].name}」加装 ${modDef.name} Lv.${state.machineModules[machineId][modType]}（当前夜间耗电 ${newDraw}）。`);
      events.push({ type: 'MODULE_INSTALLED', machineId, modType });
      break;
    }

    case 'BUY_ENERGY_CELL': {
      const mk2 = Boolean(action.mk2);
      const cost = mk2 ? 210 : rules.BATTERY_CELL_COST;
      if (state.credits < cost) {
        events.push({ type: 'ERROR', message: `信用点不足（需要 ${cost} Cr）。` });
        break;
      }
      state.credits -= cost;
      state.batteryCells += mk2 ? 2.5 : 1;
      const addCharge = mk2 ? 200 : 60;
      state.batteryEnergy = Math.min(Math.round(state.batteryCells * rules.BATTERY_CELL_CAPACITY), state.batteryEnergy + addCharge);
      log(`购入${mk2 ? 'Mk.II 大容量能量电池' : '标准能量电池'} (-${cost} Cr，当前电量 ${state.batteryEnergy})。`);
      events.push({ type: 'BATTERY_BOUGHT' });
      break;
    }

    case 'BUY_PERMIT': {
      const kind = action.kind || 'business';
      if (kind === 'business') {
        if (state.hasBusinessPermit) break;
        if (state.credits < rules.PERMIT_COST) { events.push({ type: 'ERROR', message: `信用点不足（营业执照 ${rules.PERMIT_COST} Cr）。` }); break; }
        state.credits -= rules.PERMIT_COST;
        state.hasBusinessPermit = true;
        addFactionRep(state, 'security', 6, rules);
        log(`已办理空间站营业执照 (-${rules.PERMIT_COST} Cr)，安保部声望 +6。`);
      } else if (kind === 'water') {
        if (state.hasWaterLicense) break;
        if (state.credits < rules.WATER_LICENSE_COST) { events.push({ type: 'ERROR', message: `信用点不足（售水执照 ${rules.WATER_LICENSE_COST} Cr）。` }); break; }
        state.credits -= rules.WATER_LICENSE_COST;
        state.hasWaterLicense = true;
        log(`已办理空间站售水执照 (-${rules.WATER_LICENSE_COST} Cr)，现可解锁水产养鱼缸！`);
      } else if (kind === 'firearms') {
        if (state.hasFirearmsPermit) break;
        if (state.factions.security < 0) { events.push({ type: 'ERROR', message: '安保部声望低于 0，拒绝签发持枪与军火经营执照！' }); break; }
        if (state.credits < rules.FIREARMS_PERMIT_COST) { events.push({ type: 'ERROR', message: `信用点不足（持枪执照 ${rules.FIREARMS_PERMIT_COST} Cr）。` }); break; }
        state.credits -= rules.FIREARMS_PERMIT_COST;
        state.hasFirearmsPermit = true;
        addFactionRep(state, 'security', 5, rules);
        log(`已取得空间站持枪/军火经营执照 (-${rules.FIREARMS_PERMIT_COST} Cr)，现可合法售卖枪械弹药并摆入橱窗！`);
      }
      events.push({ type: 'PERMIT_BOUGHT', kind });
      break;
    }

    case 'BUY_INSURANCE': {
      const days = action.days ?? 3;
      const cost = days * rules.INSURANCE_DAILY_COST;
      if (state.credits < cost) {
        events.push({ type: 'ERROR', message: `信用点不足（需要 ${cost} Cr）。` });
        break;
      }
      state.credits -= cost;
      state.insuranceDays += days;
      state.wildFavor += 1;
      log(`向乔·怀尔德购买 ${days} 天防盗保险 (-${cost} Cr)，怀尔德人情 +1。`);
      events.push({ type: 'INSURANCE_BOUGHT', days });
      break;
    }

    // === NEW SUBSYSTEM ACTIONS ===
    case 'REPAIR_REACTOR': {
      if (!state.ownedMachines.includes('makeshift_reactor')) break;
      const mode = action.mode || 'scrap'; // 'scrap' (+60) | 'parts' (-1 nightly decay)
      if (mode === 'parts') {
        const idx = state.inventory.findIndex(it => it.templateId === 'electronic_parts');
        if (idx === -1) { events.push({ type: 'ERROR', message: '库存缺少「精密电子元件」。' }); break; }
        state.inventory.splice(idx, 1);
        state.reactorElectronicParts = Math.min(rules.REACTOR_NIGHTLY_DECAY, state.reactorElectronicParts + 3);
        log(`⚛️ 装入电子元件：反应堆每晚衰减降至 ${Math.max(0, rules.REACTOR_NIGHTLY_DECAY - state.reactorElectronicParts)} 点！`);
      } else {
        const idx = state.inventory.findIndex(it => it.templateId === 'scrap_metal');
        if (idx === -1) { events.push({ type: 'ERROR', message: '库存缺少「舱壁废金属」用于维修反应堆。' }); break; }
        state.inventory.splice(idx, 1);
        state.reactorIntegrity = Math.min(100, state.reactorIntegrity + 60);
        log(`🔧 使用废金属维修简易反应堆：完整度恢复至 ${state.reactorIntegrity}%！`);
      }
      events.push({ type: 'REACTOR_UPDATED' });
      break;
    }

    case 'RAT_ACTION': {
      if (!state.ownedMachines.includes('rat_cage')) {
        events.push({ type: 'ERROR', message: '尚未购买「赛博鼠笼」。' });
        break;
      }
      const subAct = action.subAction; // 'feed' | 'clean' | 'harvest' | 'buy_pair'
      if (subAct === 'buy_pair') {
        if (state.credits < 90) { events.push({ type: 'ERROR', message: '需要 90 Cr 购买 2 只种鼠。' }); break; }
        state.credits -= 90;
        state.ratFarm.rats = Math.min(10, state.ratFarm.rats + 2);
        log(`🐀 购入 2 只赛博种鼠（当前鼠群 ${state.ratFarm.rats} 只）。`);
      } else if (subAct === 'feed') {
        const idx = state.inventory.findIndex(it => it.templateId === 'ration_tin' || it.templateId === 'nutrifruit');
        if (idx !== -1) {
          state.inventory.splice(idx, 1);
          state.ratFarm.fed = true;
          log('🐀 已用库存食物投喂鼠群！');
        } else if (state.credits >= 25) {
          state.credits -= 25;
          state.ratFarm.fed = true;
          log('🐀 购买鼠粮投喂 (-25 Cr)。');
        } else {
          events.push({ type: 'ERROR', message: '缺少罐头/营养果，且不足 25 Cr 买鼠粮。' });
          break;
        }
      } else if (subAct === 'clean') {
        state.ratFarm.feces = 0;
        state.ratFarm.health = Math.min(100, state.ratFarm.health + 15);
        log('🧹 已清理鼠笼粪便，鼠群健康度回升！');
      } else if (subAct === 'harvest') {
        if (state.ratFarm.rats <= 1) { events.push({ type: 'ERROR', message: '至少保留 1 只种鼠才能继续繁殖！' }); break; }
        state.ratFarm.rats -= 1;
        const rat = createItem('cyber_rat', nextId, { preInspected: true, geneBoost: state.ratFarm.geneSpliced }, rules);
        state.inventory.push(rat);
        log(`🐀 出栏 1 只「${rat.name}」${rat.geneBoost ? '（基因强化 +45%）' : ''}进入主库存！`);
      }
      events.push({ type: 'RAT_UPDATED' });
      break;
    }

    case 'HYDRO_ACTION': {
      if (!state.ownedMachines.includes('hydroponics')) {
        events.push({ type: 'ERROR', message: '尚未购买「水培农场」。' });
        break;
      }
      const subAct = action.subAction; // 'plant' | 'add_mineral' | 'pour_best_water'
      if (subAct === 'plant') {
        if (state.hydroponics.cropId) { events.push({ type: 'ERROR', message: '水培槽已有作物生长中。' }); break; }
        const cropId = action.cropId || 'nutrifruit';
        const seedCost = cropId === 'kotton_bale' ? 70 : (cropId === 'dream_cap' ? 50 : 40);
        if (state.credits < seedCost) { events.push({ type: 'ERROR', message: `购种需要 ${seedCost} Cr。` }); break; }
        state.credits -= seedCost;
        state.hydroponics.cropId = cropId;
        state.hydroponics.daysGrown = 0;
        state.hydroponics.daysNeeded = cropId === 'kotton_bale' ? 3 : 2;
        state.hydroponics.growthScore = 100;
        log(`🌱 水培槽已播种【${cropId}】(-${seedCost} Cr)，需 ${state.hydroponics.daysNeeded} 晚成熟。`);
      } else if (subAct === 'add_mineral') {
        const idx = state.inventory.findIndex(it => it.templateId === 'mineral_tab');
        if (idx !== -1) state.inventory.splice(idx, 1);
        else if (state.credits >= 30) state.credits -= 30;
        else { events.push({ type: 'ERROR', message: '缺少矿物片或 30 Cr。' }); break; }
        state.hydroponics.mineralFed = true;
        log('🧪 已向水培液加入矿物营养片，锁住 100% 生长分！');
      } else if (subAct === 'pour_best_water') {
        const waterItems = state.inventory.filter(it => it.isWater).sort((a, b) => (b.purity || 0) - (a.purity || 0));
        if (waterItems.length === 0) { events.push({ type: 'ERROR', message: '库存没有瓶装水可注入水培槽。' }); break; }
        const best = waterItems[0];
        findAndRemoveItem(state, best.uid);
        state.hydroponics.waterPurity = best.purity;
        log(`💧 已将 ${best.purity.toFixed(2)}% 纯度「${best.name}」注入水培循环系统！`);
      }
      events.push({ type: 'HYDRO_UPDATED' });
      break;
    }

    case 'FISH_ACTION': {
      if (!state.ownedMachines.includes('fish_tank')) {
        events.push({ type: 'ERROR', message: '尚未购买「水产鱼缸」（需先办售水执照）。' });
        break;
      }
      const subAct = action.subAction; // 'stock' | 'feed'
      if (subAct === 'stock') {
        const sp = action.species || 'station_tilapia';
        const cost = sp === 'neon_koi' ? 180 : (sp === 'electric_eel' ? 150 : 90);
        if (state.credits < cost) { events.push({ type: 'ERROR', message: `购苗需要 ${cost} Cr。` }); break; }
        state.credits -= cost;
        state.fishTank.species = sp;
        state.fishTank.count = Math.min(4, state.fishTank.count + 1);
        state.fishTank.fed = true;
        log(`🐟 鱼缸投放鱼苗【${sp}】(-${cost} Cr，当前 ${state.fishTank.count} 条)。`);
      } else if (subAct === 'feed') {
        if (state.credits < 25) { events.push({ type: 'ERROR', message: '买鱼饲料需要 25 Cr。' }); break; }
        state.credits -= 25;
        state.fishTank.fed = true;
        log('🐟 已投喂水产鱼缸 (-25 Cr)。');
      }
      events.push({ type: 'FISH_UPDATED' });
      break;
    }

    case 'CHEM_CRAFT': {
      if (!state.ownedMachines.includes('chem_lab')) {
        events.push({ type: 'ERROR', message: '尚未购买「地下化学实验台」。' });
        break;
      }
      const draw = getMachineEnergyDraw(state, 'chem_lab', rules);
      if (state.batteryEnergy < draw) {
        events.push({ type: 'ERROR', message: `电量不足（化学实验台需 ${draw} 电量）。` });
        break;
      }
      const res = executeChemistryCraft(
        state,
        action.recipeId,
        Number(action.tempC ?? 60),
        Boolean(action.diluteToSafe),
        nextId,
        rules,
        log
      );
      if (!res.ok) {
        events.push({ type: 'ERROR', message: res.error });
      } else {
        state.batteryEnergy -= draw;
        events.push({ type: 'CHEM_CRAFTED', ...res });
      }
      break;
    }

    case 'DNA_SPLICE': {
      if (!state.ownedMachines.includes('dna_manipulator')) {
        events.push({ type: 'ERROR', message: '尚未购买「基因改造仪」。' });
        break;
      }
      const draw = getMachineEnergyDraw(state, 'dna_manipulator', rules);
      if (state.batteryEnergy < draw) {
        events.push({ type: 'ERROR', message: `电量不足（基因改造仪需 ${draw} 电量）。` });
        break;
      }
      const target = action.target || 'hydroponics'; // 'hydroponics' | 'ratFarm' | 'fishTank' | itemUid
      state.batteryEnergy -= draw;
      state.stats.dnaSpliced = (state.stats.dnaSpliced || 0) + 1;
      if (target === 'hydroponics') {
        state.hydroponics.geneSpliced = true;
        log('🧬 基因改造完成：水培作物已注入「抗污染+高产」基因，价值 +45%！');
      } else if (target === 'ratFarm') {
        state.ratFarm.geneSpliced = true;
        log('🧬 基因改造完成：赛博鼠群已注入「荧光实验体」基因，出栏价值 +45%！');
      } else if (target === 'fishTank') {
        state.fishTank.geneSpliced = true;
        log('🧬 基因改造完成：水产鱼缸已注入「霓虹发光」基因，收获价值 +45%！');
      } else {
        const it = state.inventory.find(x => x.uid === target && x.isBio);
        if (it) {
          it.geneBoost = true;
          log(`🧬 已直接对「${it.name}」完成基因强化，价值 +45%！`);
        }
      }
      events.push({ type: 'DNA_SPLICED', target });
      break;
    }

    case 'OPEN_SUPPLY_CRATE': {
      const crateIdx = state.inventory.findIndex(it => it.isCrate);
      const keyIdx = state.inventory.findIndex(it => it.isKeycard);
      if (crateIdx === -1 || keyIdx === -1) {
        events.push({ type: 'ERROR', message: '需要同时拥有「加密补给箱」与「密钥卡」才能开箱！' });
        break;
      }
      const high = Math.max(crateIdx, keyIdx);
      const low = Math.min(crateIdx, keyIdx);
      state.inventory.splice(high, 1);
      state.inventory.splice(low, 1);
      const lootPool = ['refined_chip', 'optic_implant', 'water_pure', 'antique_watch', 'decker_smg', 'crypto_key'];
      const picked1 = rng.pick(lootPool);
      const picked2 = rng.pick(['electronic_parts', 'immunivax', 'station_wine', 'gunpowder']);
      const it1 = createItem(picked1, nextId, { preInspected: true }, rules);
      const it2 = createItem(picked2, nextId, { preInspected: true }, rules);
      state.inventory.push(it1, it2);
      state.stats.cratesOpened = (state.stats.cratesOpened || 0) + 1;
      log(`📦 补给箱已用密钥卡解封！开出稀有货品：「${it1.name}」与「${it2.name}」！`);
      events.push({ type: 'CRATE_OPENED', items: [it1.name, it2.name] });
      break;
    }

    case 'SUBMIT_APPRAISAL': {
      const job = state.dailyAppraisal;
      if (!job || job.completed) {
        events.push({ type: 'ERROR', message: '今日鉴定委托已完成或尚未刷新。' });
        break;
      }
      const guess = Math.round(Number(action.estimate));
      const errRatio = Math.abs(guess - job.trueValue) / job.trueValue;
      job.completed = true;
      state.stats.appraisalsDone = (state.stats.appraisalsDone || 0) + 1;
      if (errRatio <= 0.12) {
        state.credits += job.fee;
        addFactionRep(state, 'upperLevels', 6, rules);
        log(`📋 鉴定精准！估价 ${guess} Cr（真实 ${job.trueValue} Cr），获得鉴定佣金 +${job.fee} Cr，上层声望 +6！`);
        events.push({ type: 'APPRAISAL_SUCCESS', fee: job.fee });
      } else {
        addFactionRep(state, 'upperLevels', -4, rules);
        log(`📋 鉴定偏差过大（估价 ${guess} vs 真实 ${job.trueValue} Cr），未获佣金，上层声望 -4。`);
        events.push({ type: 'APPRAISAL_FAILED' });
      }
      break;
    }

    case 'EXCHANGE_TRADE': {
      const { tickerId, side } = action; // side: 'buy' | 'sell'
      const ticker = EXCHANGE_TICKERS.find(t => t.id === tickerId);
      if (!ticker) break;
      const price = state.exchangePrices[tickerId] ?? ticker.basePrice;
      const held = state.exchangeHoldings[tickerId] || 0;
      if (side === 'buy') {
        if (state.credits < price) { events.push({ type: 'ERROR', message: `地下交易所买入需 ${price} Cr。` }); break; }
        state.credits -= price;
        state.exchangeHoldings[tickerId] = held + 1;
        log(`📈 地下交易所买入 1 手【${ticker.symbol}】@ ${price} Cr（持仓 ${held + 1}）。`);
      } else {
        if (held <= 0) { events.push({ type: 'ERROR', message: `当前未持有【${ticker.symbol}】。` }); break; }
        state.credits += price;
        state.exchangeHoldings[tickerId] = held - 1;
        log(`📉 地下交易所平仓 1 手【${ticker.symbol}】@ ${price} Cr（剩余持仓 ${held - 1}）。`);
      }
      events.push({ type: 'EXCHANGE_TRADED', tickerId, side, price });
      break;
    }

    case 'CARTEL_REQUEST_EXIT': {
      if (!state.cartelContractActive) break;
      if (state.cartelExitProgress < 3 && state.factions.cartel < 85) {
        events.push({ type: 'ERROR', message: '需完成至少 3 次周配额或卡特尔声望 ≥ 85 才可申请合法退出！' });
        break;
      }
      state.cartelContractActive = false;
      log('📜 13区卡特尔批准「合法退出」！周配额解除，但夜间需自行购买保险或警报器防盗！');
      events.push({ type: 'CARTEL_EXITED' });
      break;
    }

    case 'TAKE_MORTGAGE': {
      if (state.boughtOut || state.mortgageRemaining > 0) break;
      const total = Math.round(state.deedPrice * rules.MORTGAGE_MULTIPLIER);
      state.mortgageRemaining = total;
      state.mortgageWeekly = Math.ceil(total / rules.MORTGAGE_INSTALLMENTS);
      log(`已签订高利贷买断按揭：总额 ${total} Cr，每 7 天分期还款 ${state.mortgageWeekly} Cr。`);
      events.push({ type: 'MORTGAGE_STARTED', total, weekly: state.mortgageWeekly });
      break;
    }

    case 'PAY_BUYOUT': {
      if (state.boughtOut) break;
      const cost = state.mortgageRemaining > 0 ? state.mortgageRemaining : state.deedPrice;
      if (state.credits < cost) {
        events.push({ type: 'ERROR', message: `信用点不足（需要 ${cost} Cr）。` });
        break;
      }
      state.credits -= cost;
      const wasMortgage = state.mortgageRemaining > 0;
      state.mortgageRemaining = 0;
      state.mortgageWeekly = 0;
      state.boughtOut = true;
      state.endingId = wasMortgage ? 'buyout_mortgage' : 'buyout_cash';
      log(`🎉 恭喜！付清 ${cost} Cr 买断深空当铺永久产权！已解锁二阶段「地下交易所控盘」！`);
      events.push({ type: 'SHOP_BOUGHT_OUT', endingId: state.endingId });
      break;
    }

    case 'INVEST_PHASE2': {
      if (!state.boughtOut) break;
      const cost = 800;
      if (state.credits < cost) {
        events.push({ type: 'ERROR', message: `需要 ${cost} Cr 收购地下交易所份额。` });
        break;
      }
      state.credits -= cost;
      state.phase2Control = clamp(state.phase2Control + 25, 0, 100);
      addFactionRep(state, action.factionId || 'blackMarket', 12, rules);
      log(`注入 ${cost} Cr 扩大地下交易所控制权（当前控盘度 ${state.phase2Control}%）。`);
      if (state.phase2Control >= 100) {
        state.phase = 'VICTORY_PHASE2';
        if (state.factions.security >= state.factions.blackMarket && state.factions.security >= state.factions.revolution) {
          state.endingId = 'phase2_security';
        } else if (state.factions.revolution >= state.factions.blackMarket) {
          state.endingId = 'phase2_revolution';
        } else {
          state.endingId = 'phase2_syndicate';
        }
        log(`🏆 达成二阶段真结局：${ENDINGS[state.endingId].title}！`);
        events.push({ type: 'VICTORY_PHASE2', endingId: state.endingId });
      } else {
        events.push({ type: 'PHASE2_PROGRESS', control: state.phase2Control });
      }
      break;
    }

    case 'OPEN_SHUTTER': {
      if (state.phase !== 'SETUP') break;
      if (state.activeEventDaysLeft <= 0) {
        state.activeEvent = null;
        if (state.day >= 2 && rng.chance(0.45)) {
          const ev = rng.pick(MARKET_EVENTS);
          state.activeEvent = ev;
          state.activeEventDaysLeft = ev.duration;
          log(`📢 空间站事件：【${ev.name}】${ev.desc}`);
          events.push({ type: 'MARKET_EVENT', event: ev });
        }
      }
      refreshDailyMarkets(state, rng);
      state.queue = generateDailyQueue(state, rng, nextId, rules);
      state.phase = 'OPEN';
      state.currentOfferStatus = null;
      log(`卷闸门升起！今日共有 ${state.queue.length} 位访客排队，地下交易所与鉴定委托已刷新。`);
      events.push({ type: 'SHUTTER_OPENED', queueCount: state.queue.length });
      break;
    }

    case 'INJECT_CUSTOMER': {
      if (state.phase !== 'OPEN') state.phase = 'OPEN';
      state.queue.unshift(action.customer);
      events.push({ type: 'CUSTOMER_INJECTED', role: action.customer.role });
      break;
    }

    case 'USE_TOOL': {
      if (state.phase !== 'OPEN' || state.queue.length === 0) break;
      const cust = state.queue[0];
      const toolId = action.toolId;

      if (toolId === 'aug_scanner') {
        if (!state.ownedMachines.includes('aug_scanner')) {
          events.push({ type: 'ERROR', message: '尚未购买「义体扫描仪」。' });
          break;
        }
        if (state.batteryEnergy < rules.AUG_SCANNER_ENERGY_COST) {
          events.push({ type: 'ERROR', message: `电量不足（义体扫描仪需 ${rules.AUG_SCANNER_ENERGY_COST} 电量）。` });
          break;
        }
        state.batteryEnergy -= rules.AUG_SCANNER_ENERGY_COST;
        cust.augScanned = true;
        const msg = cust.isAug
          ? '⚠️ 义体扫描警报：高危失控改造人 (AUG)！请立即使用防卫枪(7)击毙！'
          : '义体扫描完成：目标为正常人类生物特征。';
        log(msg);
        events.push({ type: 'TOOL_RESULT', toolId, isAug: cust.isAug, message: msg });
        break;
      }

      const item = cust.intent === 'sell_to_player'
        ? cust.offeredItem
        : getAllOwnedItems(state).find(it => it.uid === cust.targetItemUid);
      if (!item) {
        events.push({ type: 'TOOL_RESULT', toolId, message: '当前访客无货品可检。' });
        break;
      }

      const runOne = (id) => {
        if (id === 'magnifier') {
          item.inspected.magnifier = true;
          if (item.isDamaged && cust.intent === 'sell_to_player') {
            cust.currentOffer = Math.max(8, Math.round(cust.currentOffer * 0.78));
          }
          return item.isDamaged ? '发现封条撕裂/表面破损 (-35% 价值，已获得压价筹码)' : '封条与外壳完好';
        }
        if (id === 'serial') {
          item.inspected.serial = true;
          if (item.isFake) {
            state.stats.fakesSpotted += 1;
            if (cust.intent === 'sell_to_player') {
              cust.currentOffer = Math.max(8, Math.round(cust.currentOffer * 0.45));
              cust.reservationPrice = Math.max(5, Math.round(cust.reservationPrice * 0.40));
            }
            return '⚠️ 序列号伪造：确认是假货！已狠压对方底价！';
          }
          return '序列号校验通过（正品）';
        }
        if (id === 'purity') {
          item.inspected.purity = true;
          if (item.isWater) {
            const g = getWaterGrade(item.purity, rules);
            return `水纯度 ${item.purity.toFixed(2)}% -> 【${g.name}】`;
          }
          if (item.isChem) return `化学纯度 ${item.chemPurity}%${item.templateId === 'phanta_pill' && item.chemPurity > rules.PHANTA_TOXIC_PURITY ? ' (⚠️ 剧毒超标!)' : ''}`;
          if (item.isWine) return `酒龄陈化等级 Lv.${item.agedLevel}`;
          return '非液体/化学物品';
        }
        if (id === 'contraband') {
          item.inspected.contraband = true;
          if (item.isContraband) return item.isWeapon && state.hasFirearmsPermit ? '🔫 持枪执照合法枪械' : '☢️ 违禁品！严禁入橱窗，必须藏暗格！';
          if (item.isStolen && item.heat > 0) return `🔥 赃物！当前热度 ${item.heat}%（每晚降温 ${rules.HEAT_COOLING_PER_NIGHT}）`;
          return '来源干净，无赃物热度';
        }
        return '';
      };

      if (toolId === 'auto_scanner') {
        if (!state.ownedMachines.includes('auto_scanner')) {
          events.push({ type: 'ERROR', message: '需在乔·怀尔德黑市网络解锁「自动全检仪」。' });
          break;
        }
        const summary = ['magnifier', 'serial', 'purity', 'contraband'].map(runOne).join(' | ');
        log(`[自动全检] ${item.name}：${summary}`);
        events.push({ type: 'TOOL_RESULT', toolId, message: summary });
      } else {
        const res = runOne(toolId);
        log(`[工具:${toolId}] ${item.name}：${res}`);
        events.push({ type: 'TOOL_RESULT', toolId, message: res });
      }
      break;
    }

    case 'HAGGLE_OFFER': {
      if (state.phase !== 'OPEN' || state.queue.length === 0) break;
      const cust = state.queue[0];
      if (cust.role === 'inspector' || cust.role === 'fake_cop') break;

      const offerPrice = Math.max(1, Math.round(Number(action.price)));
      cust.rounds += 1;

      if (cust.intent === 'buy_from_player' && cust.isDrJackson) {
        const owned = getAllOwnedItems(state).find(it => it.uid === cust.targetItemUid);
        if (owned && owned.originNpc === 'dr_jackson' && offerPrice > owned.boughtPrice) {
          cust.patience = 0;
          state.currentOfferStatus = 'blocked_dr_jackson';
          log('杰克逊博士冷笑：「你想把我刚卖给你的货加价卖回给我？没门！」');
          events.push({ type: 'DEAL_REJECTED', reason: 'dr_jackson_anti_arbitrage' });
          advanceCustomerQueue(state, events);
          break;
        }
      }

      if (cust.intent === 'sell_to_player') {
        if (offerPrice > state.credits) {
          events.push({ type: 'ERROR', message: '现金不足，无法出此收购价。' });
          break;
        }
        const harshLowball = offerPrice < cust.reservationPrice * 0.78;
        if (offerPrice >= cust.reservationPrice) {
          state.credits -= offerPrice;
          cust.offeredItem.boughtPrice = offerPrice;
          state.inventory.push(cust.offeredItem);
          state.stats.totalDeals += 1;
          addFactionRep(state, cust.faction, 2, rules);
          state.currentOfferStatus = 'accepted';
          log(`以 ${offerPrice} Cr 收购「${cust.offeredItem.name}」。`);
          events.push({ type: 'DEAL_ACCEPTED', direction: 'buy', price: offerPrice, item: cust.offeredItem });
          advanceCustomerQueue(state, events);
        } else {
          cust.patience -= harshLowball ? 2 : 1;
          if (harshLowball) addFactionRep(state, cust.faction, -2, rules);
          if (cust.patience <= 0) {
            state.currentOfferStatus = 'walked_out';
            log(`${cust.name} 嫌你压价太狠，拂袖而去。`);
            events.push({ type: 'CUSTOMER_WALKED_OUT' });
            advanceCustomerQueue(state, events);
          } else {
            cust.currentOffer = Math.max(cust.reservationPrice, Math.round((cust.currentOffer + cust.reservationPrice) / 2));
            state.currentOfferStatus = 'countered';
            cust.dialogue = harshLowball
              ? `你这是抢劫！最低 ${cust.currentOffer} Cr，再砍价我直接走人！`
              : `太低了老板，折中一下 ${cust.currentOffer} Cr 怎么样？`;
            events.push({ type: 'COUNTER_OFFER', price: cust.currentOffer, patience: cust.patience });
          }
        }
      } else if (cust.intent === 'buy_from_player') {
        const harshGouge = offerPrice > cust.reservationPrice * 1.25;
        if (offerPrice <= cust.reservationPrice) {
          const found = findAndRemoveItem(state, cust.targetItemUid);
          if (!found) {
            advanceCustomerQueue(state, events);
            break;
          }
          // Exact Chemist Quirk: Selling undiluted Phanta (>75% purity) poisons customer -> Shutdown Ending!
          if (found.item.templateId === 'phanta_pill' && (found.item.chemPurity ?? 0) > rules.PHANTA_TOXIC_PURITY) {
            state.phase = 'GAME_OVER';
            state.endingId = 'toxic_phanta_shutdown';
            log('☠️ 灾难！你卖出了未经稀释的剧毒芬塔胶囊 (>75%)，顾客当场休克，安保部永久封店！');
            events.push({ type: 'GAME_OVER', endingId: state.endingId });
            return { state, events };
          }

          state.credits += offerPrice;
          state.stats.totalDeals += 1;
          state.stats.totalRevenue += offerPrice;
          addFactionRep(state, cust.faction, 2, rules);

          const illegalSale = found.item.isContraband && !(found.item.isWeapon && state.hasFirearmsPermit);
          if (illegalSale) {
            const crimeAdd = (cust.faction === 'blackMarket' || cust.faction === 'revolution') ? 8 : 22;
            state.crimeValue += crimeAdd;
            state.securityRecordCount += 1;
            log(`高危出货！以 ${offerPrice} Cr 售出违禁品「${found.item.name}」，安保案值 +${crimeAdd}。`);
          } else if (found.item.isStolen && found.item.heat > 0) {
            const crimeAdd = Math.max(4, Math.round(found.item.heat * 0.2));
            state.crimeValue += crimeAdd;
            state.securityRecordCount += 1;
            log(`销赃出货：以 ${offerPrice} Cr 售出带热度赃物「${found.item.name}」（热度 ${found.item.heat}），案值 +${crimeAdd}。`);
          } else {
            log(`以 ${offerPrice} Cr 售出「${found.item.name}」。`);
          }

          state.currentOfferStatus = 'accepted';
          events.push({ type: 'DEAL_ACCEPTED', direction: 'sell', price: offerPrice, item: found.item });
          checkTerminalConditions(state, events, rules);
          if (state.phase !== 'GAME_OVER') advanceCustomerQueue(state, events);
        } else {
          cust.patience -= harshGouge ? 2 : 1;
          if (harshGouge) addFactionRep(state, cust.faction, -2, rules);
          if (cust.patience <= 0) {
            state.currentOfferStatus = 'walked_out';
            log(`${cust.name} 觉得你漫天要价，转身离开了。`);
            events.push({ type: 'CUSTOMER_WALKED_OUT' });
            advanceCustomerQueue(state, events);
          } else {
            cust.currentOffer = Math.min(cust.reservationPrice, Math.round((cust.currentOffer + cust.reservationPrice) / 2));
            state.currentOfferStatus = 'countered';
            cust.dialogue = harshGouge
              ? `疯了吧这个价格！我最多加到 ${cust.currentOffer} Cr！`
              : `有点贵了，我再加一点，${cust.currentOffer} Cr 成交吧？`;
            events.push({ type: 'COUNTER_OFFER', price: cust.currentOffer, patience: cust.patience });
          }
        }
      }
      break;
    }

    case 'ACCEPT_CURRENT_OFFER': {
      if (state.phase !== 'OPEN' || state.queue.length === 0) break;
      const cust = state.queue[0];
      return step(prevState, { type: 'HAGGLE_OFFER', price: cust.currentOffer }, rng, extraRuleOverrides);
    }

    case 'REJECT_CUSTOMER': {
      if (state.phase !== 'OPEN' || state.queue.length === 0) break;
      const cust = state.queue[0];
      if (cust.role === 'inspector' || cust.role === 'fake_cop') {
        events.push({ type: 'ERROR', message: '无法直接打发巡查官，请选择配合搜查、贿赂或呼叫安保！' });
        break;
      }
      if (cust.isAug && !cust.augScanned && rng.chance(0.4)) {
        state.phase = 'GAME_OVER';
        state.endingId = 'aug_killed_player';
        log('致命失误！未识别的失控改造人在离店瞬间突然发难！');
        events.push({ type: 'GAME_OVER', endingId: state.endingId });
        return { state, events };
      }
      log(`婉拒了 ${cust.name}。`);
      events.push({ type: 'CUSTOMER_REJECTED' });
      advanceCustomerQueue(state, events);
      break;
    }

    case 'CALL_SECURITY': {
      if (state.phase !== 'OPEN' || state.queue.length === 0) break;
      const cust = state.queue[0];
      if (cust.wantedId) {
        const w = WANTED_LIST.find(x => x.id === cust.wantedId);
        const bountyMult = (state.activeEvent?.bountyMult ?? 1) * (state.factions.security >= 60 ? 1.2 : 1);
        const bounty = Math.round((w?.bounty ?? 250) * bountyMult);
        state.credits += bounty;
        state.capturedWantedIds.push(cust.wantedId);
        state.stats.wantedReported += 1;
        addFactionRep(state, 'security', 12, rules);
        if (w?.faction === 'revolution') {
          addFactionRep(state, 'revolution', -15, rules);
          addFactionRep(state, 'blackMarket', -8, rules);
        } else if (w?.faction === 'blackMarket') {
          addFactionRep(state, 'blackMarket', -10, rules);
        }
        log(`🚨 举报成功！安保部当场抓获通缉犯「${w?.name}」，奖励赏金 +${bounty} Cr！`);
        events.push({ type: 'WANTED_CAPTURED', wantedId: cust.wantedId, bounty });
        checkTerminalConditions(state, events, rules);
        if (state.phase !== 'GAME_OVER') advanceCustomerQueue(state, events);
      } else {
        const fine = 50;
        state.credits = Math.max(0, state.credits - fine);
        addFactionRep(state, 'security', -12, rules);
        log(`谎报警情！${cust.name} 并非通缉犯，安保部罚款 -${fine} Cr，声望 -12。`);
        events.push({ type: 'FALSE_ALARM', fine });
        checkTerminalConditions(state, events, rules);
        if (state.phase !== 'GAME_OVER') advanceCustomerQueue(state, events);
      }
      break;
    }

    case 'SHOOT_AUG': {
      if (state.phase !== 'OPEN' || state.queue.length === 0) break;
      const cust = state.queue[0];
      if (cust.isAug) {
        const reward = 150;
        state.credits += reward;
        state.stats.augsNeutralized += 1;
        addFactionRep(state, 'security', 8, rules);
        log(`💥 精准击毙失控改造人 (AUG)！安保部发放危险清除赏金 +${reward} Cr。`);
        events.push({ type: 'AUG_NEUTRALIZED', reward });
        advanceCustomerQueue(state, events);
      } else {
        const fine = 400;
        state.credits = Math.max(0, state.credits - fine);
        addFactionRep(state, 'security', -40, rules);
        addFactionRep(state, 'lowerLevels', -20, rules);
        state.crimeValue += 45;
        state.securityRecordCount += 1;
        log(`☠️ 严重误杀！${cust.name} 是普通人类！罚款 -${fine} Cr，安保声望 -40，案值 +45！`);
        events.push({ type: 'WRONG_SHOT', fine });
        checkTerminalConditions(state, events, rules);
        if (state.phase !== 'GAME_OVER') advanceCustomerQueue(state, events);
      }
      break;
    }

    case 'RESOLVE_INSPECTION': {
      if (state.phase !== 'OPEN' || state.queue.length === 0) break;
      const cust = state.queue[0];
      if (cust.role !== 'inspector' && cust.role !== 'fake_cop') break;

      const mode = action.mode;
      if (mode === 'bribe') {
        if (cust.inspectorVariant === 'shady') {
          if (state.credits < cust.bribeCost) {
            events.push({ type: 'ERROR', message: `贿赂金不足（需 ${cust.bribeCost} Cr）。` });
            break;
          }
          state.credits -= cust.bribeCost;
          log(`向贪腐治安官塞了 ${cust.bribeCost} Cr 贿赂，对方满意离去，跳过盘查。`);
          events.push({ type: 'INSPECTION_BRIBED', cost: cust.bribeCost });
          advanceCustomerQueue(state, events);
          break;
        } else if (cust.role === 'fake_cop') {
          const take = Math.min(state.credits, cust.bribeCost);
          state.credits -= take;
          log(`假警察收走了你的 ${take} Cr 扬长而去（提示：他就在通缉令上，可直接按 6 举报！）。`);
          events.push({ type: 'INSPECTION_BRIBED', cost: take });
          advanceCustomerQueue(state, events);
          break;
        } else {
          state.crimeValue += 25;
          state.securityRecordCount += 1;
          addFactionRep(state, 'security', -15, rules);
          log('贿赂正直巡查官失败！涉嫌行贿，案值 +25，声望 -15，强制搜查开始！');
        }
      }

      if (!state.hasBusinessPermit && state.day >= rules.PERMIT_ENFORCEMENT_DAY && cust.role !== 'fake_cop') {
        state.crimeValue += 15;
        state.securityRecordCount += 1;
        log('无照经营警告！未购买营业执照，案值 +15。');
      }

      const exposedItems = [...state.inventory, ...state.displayCase];
      const luckProb = state.perk === 'lucky' ? rules.LUCK_PERK : rules.LUCK_BASE;
      const luckSaved = rng.chance(luckProb);
      const lazyMiss = cust.inspectorVariant === 'lazy' && rng.chance(0.45);

      let confiscatedCount = 0;
      if (!luckSaved && !lazyMiss) {
        const toRemove = [];
        for (const it of exposedItems) {
          const isIllegal = it.isContraband && !(it.isWeapon && state.hasFirearmsPermit);
          if (isIllegal) {
            toRemove.push({ uid: it.uid, reason: 'contraband', item: it });
          } else if (it.isStolen && it.heat > 0) {
            if (rng.chance(it.heat / 100)) {
              toRemove.push({ uid: it.uid, reason: 'stolen', item: it });
            }
          }
        }
        for (const rem of toRemove) {
          findAndRemoveItem(state, rem.uid);
          confiscatedCount += 1;
          if (cust.role === 'fake_cop') {
            log(`冒牌巡查官顺走了「${rem.item.name}」却没开罚单！（可疑：这是假警察！）`);
          } else {
            const fine = rem.reason === 'contraband' ? 180 : 90;
            const crimeAdd = rem.reason === 'contraband' ? 30 : 18;
            state.credits = Math.max(0, state.credits - fine);
            state.crimeValue += crimeAdd;
            state.securityRecordCount += 1;
            addFactionRep(state, 'security', -10, rules);
            log(`搜查查获「${rem.item.name}」！没收货品，罚款 -${fine} Cr，案值 +${crimeAdd}。`);
          }
        }
      } else {
        log(luckSaved ? '🍀 幸运女神眷顾！巡查官草草看了一眼居然什么都没查出来！' : '懒散治安员敷衍了事，直接结束了盘查。');
      }

      if (confiscatedCount === 0 && !luckSaved && !lazyMiss) {
        log('安保盘查完毕：所有明面货品合规，未查出违禁或高热赃物。');
        if (cust.role !== 'fake_cop') addFactionRep(state, 'security', 3, rules);
      }

      events.push({ type: 'INSPECTION_RESOLVED', confiscatedCount });
      checkTerminalConditions(state, events, rules);
      if (state.phase !== 'GAME_OVER') advanceCustomerQueue(state, events);
      break;
    }

    case 'START_NIGHT': {
      if (state.phase !== 'CLOSE' && state.phase !== 'SETUP') break;
      state.phase = 'NIGHT';
      events.push({ type: 'PHASE_CHANGE', phase: 'NIGHT' });
      break;
    }

    case 'END_NIGHT': {
      if (state.phase !== 'NIGHT') break;
      const choice = action.choice === 'scavenge' ? 'scavenge' : 'sleep';
      const report = [];

      // 1. Dumping Ground Scavenging (with Junker ruined_machine + supply_crate drops!)
      if (choice === 'scavenge') {
        state.scavengedLastNight = true;
        const lootTable = [
          { value: 'scrap_metal', weight: 28 },
          { value: 'energy_cell_empty', weight: 20 },
          { value: 'water_gutter', weight: 16 },
          { value: 'broken_module', weight: 12 },
          { value: 'ruined_machine_s', weight: 9 },
          { value: 'supply_crate', weight: 6 },
          { value: 'access_keycard', weight: 5 },
          { value: 'stim_dream_dust', weight: 4 },
        ];
        const rolls = state.perk === 'scrap_luck' ? 4 : 3;
        const foundNames = [];
        for (let r = 0; r < rolls; r++) {
          const tplId = rng.weightedPick(lootTable);
          if (state.inventory.length < rules.INVENTORY_MAX_SLOTS) {
            const loot = createItem(tplId, nextId, { isDamaged: tplId === 'broken_module' }, rules);
            state.inventory.push(loot);
            foundNames.push(loot.name);
          }
        }
        report.push(`🌙 垃圾场拾荒收获：${foundNames.join('、') || '库存已满'}（副作用：明日客流 -2）`);
      } else {
        state.scavengedLastNight = false;
      }

      // 2. Exact Power Service Bill Settlement (checkbox + blackout + hijack!)
      const hijacked = state.ownedMachines.includes('power_hijack');
      const isBlackout = Boolean(state.activeEvent?.isBlackout);
      const powerBill = computePowerServiceBill(state, rules);

      if (hijacked) {
        state.powerPaid = true;
        report.push('⚡ 偷电旁路生效：夜间电费 0 Cr，免疫全站停电（无案值惩罚）。');
      } else if (isBlackout) {
        state.powerPaid = false;
        report.push('🌑 全站大停电：今晚电费 0 Cr，但无偷电旁路导致充能器停摆！');
      } else if (!state.powerServiceEnabled) {
        state.powerPaid = false;
        report.push('💡 已关闭夜间电力服务：省下电费，充能器今晚不工作（设备照常消耗自身电池）。');
      } else if (state.credits >= powerBill) {
        state.credits -= powerBill;
        state.powerPaid = true;
        report.push(`⚡ 已缴夜间电力服务费 -${powerBill} Cr。`);
      } else {
        state.powerPaid = false;
        report.push(`⚠️ 现金不足以支付电力服务费 (${powerBill} Cr)，充能器今晚停工！`);
      }

      // 3. Recharger (requires powerPaid; doubled by Commercial PSU!)
      const maxEnergy = Math.round(state.batteryCells * rules.BATTERY_CELL_CAPACITY);
      if (state.ownedMachines.includes('recharger') && state.powerPaid) {
        const psuMult = state.ownedMachines.includes('commercial_psu') ? 2 : 1;
        const charge = rules.RECHARGER_CHARGE_PER_NIGHT * psuMult;
        const before = state.batteryEnergy;
        state.batteryEnergy = Math.min(maxEnergy, state.batteryEnergy + charge);
        report.push(`🔋 充能器运行：电池电量 ${before} -> ${state.batteryEnergy}/${maxEnergy}。`);
      }

      // 4. Overnight Production Machines using Module-adjusted energy draw
      const powerSummary = { mirageRan: false, alarmRan: false };
      const spendEnergy = (cost) => {
        if (state.batteryEnergy >= cost) {
          state.batteryEnergy -= cost;
          return true;
        }
        return false;
      };

      if (state.ownedMachines.includes('fridge') && spendEnergy(getMachineEnergyDraw(state, 'fridge', rules))) {
        let chilledCount = 0;
        for (const it of [...state.inventory, ...state.displayCase]) {
          if (it.isDrink && !it.chilled) {
            it.chilled = true;
            chilledCount += 1;
          }
        }
        if (chilledCount > 0) report.push(`❄️ 冷藏柜运行：${chilledCount} 瓶饮品已冰镇（价值 +20%）。`);
      }

      if (state.ownedMachines.includes('moisture_farm') && spendEnergy(getMachineEnergyDraw(state, 'moisture_farm', rules))) {
        if (state.inventory.length < rules.INVENTORY_MAX_SLOTS) {
          const qMod = getMachineModLevel(state, 'moisture_farm', 'quality');
          const purity = qMod >= 2 ? 99.4 : (qMod === 1 ? 98.5 : 97.4);
          const water = createItem(qMod >= 2 ? 'water_high' : 'water_ghost', nextId, { purity, preInspected: true }, rules);
          state.inventory.push(water);
          report.push(`💧 集湿机运行：冷凝产出 1 瓶 ${purity.toFixed(1)}% 水。`);
        }
      }

      if (state.ownedMachines.includes('water_purifier') && spendEnergy(getMachineEnergyDraw(state, 'water_purifier', rules))) {
        const cap = 2 + getMachineModLevel(state, 'water_purifier', 'performance') * 2;
        const qMod = getMachineModLevel(state, 'water_purifier', 'quality');
        let upgraded = 0;
        for (const it of state.inventory) {
          if (upgraded >= cap) break;
          if (it.isWater && it.purity < rules.WATER_PURITY_THRESHOLDS[5]) {
            if (upgradeWaterPurity(it, rules, qMod)) {
              upgraded += 1;
              state.stats.itemsPurified += 1;
            }
          }
        }
        if (upgraded > 0) report.push(`🧪 净水器运行：${upgraded} 瓶水纯度晋升！`);
      }

      if (state.ownedMachines.includes('furnace') && spendEnergy(getMachineEnergyDraw(state, 'furnace', rules))) {
        const scrapIdx = state.inventory.findIndex(it => it.isScrap);
        if (scrapIdx !== -1) {
          const [oldItem] = state.inventory.splice(scrapIdx, 1);
          const outCount = 1 + (getMachineModLevel(state, 'furnace', 'performance') > 0 ? 1 : 0);
          for (let k = 0; k < outCount; k++) {
            state.inventory.push(createItem('refined_chip', nextId, { preInspected: true }, rules));
          }
          report.push(`🔥 拆解熔炉运行：将「${oldItem.name}」熔炼为 ${outCount} 枚精炼神经芯片！`);
        }
      }

      if (state.ownedMachines.includes('agewell') && spendEnergy(getMachineEnergyDraw(state, 'agewell', rules))) {
        let aged = 0;
        for (const it of state.inventory) {
          if (it.isWine && it.agedLevel < 3) {
            it.agedLevel += 1;
            aged += 1;
            break;
          }
        }
        if (aged > 0) report.push('🍷 陈酿机运行：1 瓶红酒完成陈化（价值 +25%）。');
      }

      if (state.ownedMachines.includes('mirage_projector') && spendEnergy(getMachineEnergyDraw(state, 'mirage_projector', rules))) {
        powerSummary.mirageRan = true;
        report.push('✨ 幻象投影仪蓄能完成：明日客流 +2、预算 +15%。');
      }

      if (state.ownedMachines.includes('alarm') && spendEnergy(getMachineEnergyDraw(state, 'alarm', rules))) {
        powerSummary.alarmRan = true;
      }
      state.lastNightPowerSummary = powerSummary;

      // 4b. Run ALL Extended Subsystems (Reactor, PowerBloc, Rats, Hydroponics, Fish Tank, Recycler, Deconstructor, Ammo Press, Vending Machine, Cartel Quota)
      const subOutcome = runOvernightSubsystems(state, rng, spendEnergy, nextId, rules, report);
      if (subOutcome.meltdown) {
        state.phase = 'GAME_OVER';
        state.endingId = 'meltdown_reactor';
        state.nightlyReport = report;
        events.push({ type: 'GAME_OVER', endingId: state.endingId });
        return { state, events };
      }
      if (subOutcome.cartelHit) {
        state.phase = 'GAME_OVER';
        state.endingId = 'cartel_hit';
        state.nightlyReport = report;
        events.push({ type: 'GAME_OVER', endingId: state.endingId });
        return { state, events };
      }

      // 5. Heat Cooling (-18/night across ALL owned items, EV-005)
      let cooledItems = 0;
      for (const it of getAllOwnedItems(state)) {
        if (it.heat > 0) {
          it.heat = Math.max(0, it.heat - rules.HEAT_COOLING_PER_NIGHT);
          cooledItems += 1;
        }
      }
      if (cooledItems > 0) {
        report.push(`🧊 赃物降温：${cooledItems} 件赃物热度下降 ${rules.HEAT_COOLING_PER_NIGHT} 点。`);
      }

      // 6. Nightly Burglary Check (EV-013; Cartel contract protects while active, loses protection on Authorized Exit!)
      const isProtected = powerSummary.alarmRan || state.insuranceDays > 0 || state.cartelContractActive;
      if (state.insuranceDays > 0) state.insuranceDays -= 1;
      if (isProtected) {
        state.uninsuredStreak = 0;
      } else {
        state.uninsuredStreak += 1;
        const burglaryProb = Math.min(0.45, 0.08 + 0.06 * state.uninsuredStreak);
        if (rng.chance(burglaryProb) && state.inventory.length > 0) {
          const victimIdx = Math.floor(rng.next() * state.inventory.length);
          const [stolen] = state.inventory.splice(victimIdx, 1);
          report.push(`🚨 夜间失窃！无警报且无保险，窃贼偷走了「${stolen.name}」！`);
        }
      }

      // 7. Weekly Rent & Mortgage Settlement
      if (state.day % rules.RENT_CYCLE_DAYS === 0) {
        if (!state.boughtOut) {
          if (state.credits >= state.rentAmount) {
            state.credits -= state.rentAmount;
            const growth = rules.RENT_GROWTH[state.difficulty] ?? rules.RENT_GROWTH.normal;
            const oldRent = state.rentAmount;
            state.rentAmount = Math.round(state.rentAmount * (1 + growth));
            report.push(`🏠 第 ${state.day} 天房租已缴清 (-${oldRent} Cr)，下周房租涨至 ${state.rentAmount} Cr。`);
          } else if (!state.rentGraceUsed) {
            state.rentGraceUsed = true;
            if (state.perk !== 'grit') addFactionRep(state, 'upperLevels', -10, rules);
            report.push(`⚠️ 警告：无法缴清 ${state.rentAmount} Cr 房租！已消耗唯一一次宽限机会！`);
          } else {
            state.phase = 'GAME_OVER';
            state.endingId = 'eviction_rent';
            report.push(`☠️ 宽限期已用完仍无力缴租 (${state.rentAmount} Cr)，店铺被收回！`);
            state.nightlyReport = report;
            events.push({ type: 'GAME_OVER', endingId: state.endingId });
            return { state, events };
          }
        }

        if (state.mortgageRemaining > 0) {
          const due = Math.min(state.mortgageRemaining, state.mortgageWeekly);
          if (state.credits >= due) {
            state.credits -= due;
            state.mortgageRemaining -= due;
            report.push(`🏦 已还按揭分期 -${due} Cr（剩余 ${state.mortgageRemaining} Cr）。`);
            if (state.mortgageRemaining === 0) {
              state.boughtOut = true;
              state.endingId = 'buyout_mortgage';
              report.push('🎉 按揭全部还清！你正式买断了深空当铺产权！');
            }
          } else {
            state.phase = 'GAME_OVER';
            state.endingId = 'mortgage_default';
            report.push(`☠️ 按揭分期 (${due} Cr) 违约！高利贷接管店铺！`);
            state.nightlyReport = report;
            events.push({ type: 'GAME_OVER', endingId: state.endingId });
            return { state, events };
          }
        }
      }

      if (state.activeEventDaysLeft > 0) {
        state.activeEventDaysLeft -= 1;
        if (state.activeEventDaysLeft === 0) state.activeEvent = null;
      }

      state.nightlyReport = report;
      checkTerminalConditions(state, events, rules);
      if (state.phase === 'GAME_OVER') return { state, events };

      state.day += 1;
      state.deedPrice = computeDeedPrice(state.day, state.difficulty, rules);
      state.phase = 'SETUP';
      log(`第 ${state.day} 天破晓。${report.join(' ')}`);
      events.push({ type: 'NIGHT_ENDED', day: state.day, report });
      break;
    }

    default:
      events.push({ type: 'UNKNOWN_ACTION', actionType: action.type });
  }

  return { state, events };
}

/**
 * Extract canonical REA trace snapshot covering ALL core + full-replication subsystems.
 */
export function extractTraceState(state) {
  const allItems = getAllOwnedItems(state);
  let maxItemHeat = 0;
  for (const it of allItems) {
    if (it.heat > maxItemHeat) maxItemHeat = it.heat;
  }
  let machineModuleCount = 0;
  for (const mods of Object.values(state.machineModules || {})) {
    machineModuleCount += (mods.quality || 0) + (mods.performance || 0) + (mods.efficiency || 0);
  }
  let exchangeSharesTotal = 0;
  for (const q of Object.values(state.exchangeHoldings || {})) {
    exchangeSharesTotal += q;
  }
  const current = state.queue[0] || null;
  return {
    day: state.day,
    phase: state.phase,
    credits: state.credits,
    rentAmount: state.rentAmount,
    rentGraceUsed: state.rentGraceUsed,
    deedPrice: state.deedPrice,
    mortgageRemaining: state.mortgageRemaining,
    powerPaid: state.powerPaid,
    powerServiceEnabled: state.powerServiceEnabled,
    batteryEnergy: state.batteryEnergy,
    reactorIntegrity: state.reactorIntegrity,
    crimeValue: state.crimeValue,
    securityRecordCount: state.securityRecordCount,
    uninsuredStreak: state.uninsuredStreak,
    hasBusinessPermit: state.hasBusinessPermit,
    hasFirearmsPermit: state.hasFirearmsPermit,
    scavengedLastNight: state.scavengedLastNight,
    activeEventId: state.activeEvent ? state.activeEvent.id : null,
    factions: {
      lowerLevels: state.factions.lowerLevels,
      upperLevels: state.factions.upperLevels,
      security: state.factions.security,
      blackMarket: state.factions.blackMarket,
      revolution: state.factions.revolution,
      cartel: state.factions.cartel,
    },
    inventoryCount: state.inventory.length,
    displayCount: state.displayCase.length,
    smugglerBayCount: state.smugglerBay.length,
    maxItemHeat,
    ownedMachines: [...state.ownedMachines].sort(),
    machineModuleCount,
    wildFavor: state.wildFavor,
    ratCount: state.ratFarm?.rats ?? 0,
    hydroGrowthScore: state.hydroponics?.growthScore ?? 100,
    fishCount: state.fishTank?.count ?? 0,
    exchangeSharesTotal,
    appraisalCompleted: Boolean(state.dailyAppraisal?.completed),
    queueRemaining: state.queue.length,
    currentCustomerRole: current ? current.role : null,
    currentOfferStatus: state.currentOfferStatus,
    phase2Control: state.phase2Control,
    endingId: state.endingId,
  };
}

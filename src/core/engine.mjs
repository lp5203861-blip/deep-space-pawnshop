import {
  buildRules,
  DIFFICULTIES,
  ENDINGS,
  FACTIONS,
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
}

function computeDeedPrice(day, difficulty, rules) {
  const base = rules.DEED_BASE[difficulty] ?? rules.DEED_BASE.normal;
  if (day <= rules.DEED_RISE_START_DAY) return base;
  const extra = (day - rules.DEED_RISE_START_DAY) * rules.DEED_DAILY_RISE;
  const cap = base + (rules.DEED_CAP_NORMAL - rules.DEED_BASE.normal);
  return Math.min(cap, base + extra);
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
        message: `${def.name}声望跌至 -100！${ENDINGS.faction_collapse.desc}`,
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
 * Create a brand-new deterministic GameState.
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

  const state = {
    version: 1,
    scenarioId,
    difficulty,
    perk: scenario.perk,
    ruleOverrides: config.ruleOverrides || {},
    idSeq,
    day: 1,
    phase: 'SETUP', // SETUP | OPEN | CLOSE | NIGHT | VICTORY_PHASE2 | GAME_OVER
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
    stats: {
      totalDeals: 0,
      totalRevenue: 0,
      fakesSpotted: 0,
      wantedReported: 0,
      augsNeutralized: 0,
      itemsPurified: 0,
    },
    phase2Control: 0,
    endingId: null,
    logs: [
      `[Day 1] 欢迎来到深空当铺（${scenario.name} / ${diffDef.name}）。第 7 天需缴纳 ${rules.RENT_BASE} Cr 房租，终极目标：攒够 ${computeDeedPrice(1, difficulty, rules)} Cr 买断店铺！`,
    ],
  };

  return state;
}

/**
 * Pure deterministic reducer: step(state, action, rng, ruleOverrides) -> { state, events }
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
    if (state.logs.length > 60) state.logs.length = 60;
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
      // EV-006 Quirk: Contraband in Display Case = Instant Arrest!
      if (found.item.isContraband) {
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
        events.push({ type: 'ERROR', message: '尚未购买「走私者暗格」（在乔·怀尔德黑市网络解锁）。' });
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
      log(state.activeNeonSign ? `霓虹招牌已切换为吸引【${state.activeNeonSign}】类卖家。` : '已关闭霓虹招牌。');
      events.push({ type: 'NEON_UPDATED', category: state.activeNeonSign });
      break;
    }

    case 'BUY_MACHINE': {
      const m = MACHINES[action.machineId];
      if (!m) break;
      if (state.ownedMachines.includes(m.id)) {
        events.push({ type: 'ERROR', message: `已拥有设备：${m.name}` });
        break;
      }
      const price = m.id === 'furnace' && state.day > 6 ? 400 : m.cost;
      if (state.credits < price) {
        events.push({ type: 'ERROR', message: `信用点不足（需要 ${price} Cr）。` });
        break;
      }
      state.credits -= price;
      state.ownedMachines.push(m.id);
      state.ownedMachines.sort();
      log(`购入设备「${m.name}」(-${price} Cr)。`);
      events.push({ type: 'MACHINE_BOUGHT', machineId: m.id, price });
      break;
    }

    case 'BUY_ENERGY_CELL': {
      if (state.credits < rules.BATTERY_CELL_COST) {
        events.push({ type: 'ERROR', message: `信用点不足（需要 ${rules.BATTERY_CELL_COST} Cr）。` });
        break;
      }
      state.credits -= rules.BATTERY_CELL_COST;
      state.batteryCells += 1;
      state.batteryEnergy = Math.min(state.batteryCells * rules.BATTERY_CELL_CAPACITY, state.batteryEnergy + 60);
      log(`购入新能量电池组（电池总数 ${state.batteryCells}，当前电量 ${state.batteryEnergy}）。`);
      events.push({ type: 'BATTERY_BOUGHT' });
      break;
    }

    case 'BUY_PERMIT': {
      if (state.hasBusinessPermit) break;
      if (state.credits < rules.PERMIT_COST) {
        events.push({ type: 'ERROR', message: `信用点不足（营业执照 ${rules.PERMIT_COST} Cr）。` });
        break;
      }
      state.credits -= rules.PERMIT_COST;
      state.hasBusinessPermit = true;
      addFactionRep(state, 'security', 6, rules);
      log(`已办理空间站营业执照 (-${rules.PERMIT_COST} Cr)，安保部声望 +6。`);
      events.push({ type: 'PERMIT_BOUGHT' });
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
      log(`向乔·怀尔德购买 ${days} 天防盗保险 (-${cost} Cr)。`);
      events.push({ type: 'INSURANCE_BOUGHT', days });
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
      log(`🎉 恭喜！你付清 ${cost} Cr 买断了深空当铺永久产权！已解锁二阶段「地下交易所控盘」！`);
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
      // Roll market event if none active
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
      state.queue = generateDailyQueue(state, rng, nextId, rules);
      state.phase = 'OPEN';
      state.currentOfferStatus = null;
      log(`卷闸门升起！今日共有 ${state.queue.length} 位访客排队。`);
      events.push({ type: 'SHUTTER_OPENED', queueCount: state.queue.length });
      break;
    }

    case 'INJECT_CUSTOMER': {
      // Used by deterministic REA test scenarios to verify rare scripted NPC encounters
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
          return item.isDamaged ? '发现封条撕裂/外壳破损 (-35% 价值)' : '封条与外观完好';
        }
        if (id === 'serial') {
          item.inspected.serial = true;
          if (item.isFake) {
            state.stats.fakesSpotted += 1;
            // Exposing a fake slashes seller's asking price and reservation price!
            if (cust.intent === 'sell_to_player') {
              cust.currentOffer = Math.max(8, Math.round(cust.currentOffer * 0.45));
              cust.reservationPrice = Math.max(5, Math.round(cust.reservationPrice * 0.40));
            }
            return '⚠️ 序列号伪造：确认是假货！已获得压价筹码！';
          }
          return '序列号校验通过（正品）';
        }
        if (id === 'purity') {
          item.inspected.purity = true;
          if (item.isWater) {
            const g = getWaterGrade(item.purity, rules);
            return `纯度 ${item.purity.toFixed(2)}% -> 【${g.name}】`;
          }
          if (item.isWine) return `酒龄陈化等级 Lv.${item.agedLevel}`;
          return '非液体/酒类物品';
        }
        if (id === 'contraband') {
          item.inspected.contraband = true;
          if (item.isContraband) return '☢️ 违禁品！高溢价但严禁入橱窗，必须藏暗格！';
          if (item.isStolen && item.heat > 0) return `🔥 赃物！当前热度 ${item.heat}%（每晚降温 18）`;
          return '来源干净，无赃物热度';
        }
        return '';
      };

      if (toolId === 'auto_scanner') {
        if (!state.ownedMachines.includes('auto_scanner')) {
          events.push({ type: 'ERROR', message: '需在乔·怀尔德黑市网络解锁「自动扫描仪」。' });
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

      // EV-015: Anti-arbitrage against Dr. Jackson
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
        // Hard lowball costs extra patience and reputation (EV-016)
        const harshLowball = offerPrice < cust.reservationPrice * 0.78;
        if (offerPrice >= cust.reservationPrice) {
          // Deal accepted!
          state.credits -= offerPrice;
          cust.offeredItem.boughtPrice = offerPrice;
          state.inventory.push(cust.offeredItem);
          state.stats.totalDeals += 1;
          addFactionRep(state, cust.faction, 2, rules);
          state.currentOfferStatus = 'accepted';
          log(`以 ${offerPrice} Cr 收购「${cust.offeredItem.name}」（市场参考价 ${computeItemValue(cust.offeredItem, state, rules)} Cr）。`);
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
          state.credits += offerPrice;
          state.stats.totalDeals += 1;
          state.stats.totalRevenue += offerPrice;
          addFactionRep(state, cust.faction, 2, rules);

          // Contraband / hot stolen sale adds Security Crime Value (less for Black Market / Revolution)
          if (found.item.isContraband) {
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
      // If player ignores an unneutralized Aug after Day 4 and didn't scan/shoot, 40% chance Aug attacks!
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

      const mode = action.mode; // 'comply' | 'bribe'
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
          log(`假警察收走了你的 ${take} Cr 扬长而去（提示：其实他就在通缉令上！）。`);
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

      // Check Business Permit enforcement (EV-015)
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
          if (it.isContraband) {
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
            // EV-007 Quirk: Fake Cop steals contraband without fine or crime record!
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

      // 1. Scavenging at Dumping Ground (EV-013)
      if (choice === 'scavenge') {
        state.scavengedLastNight = true;
        const lootTable = [
          { value: 'scrap_metal', weight: 35 },
          { value: 'energy_cell_empty', weight: 25 },
          { value: 'water_gutter', weight: 20 },
          { value: 'broken_module', weight: 15 },
          { value: 'stim_dream_dust', weight: 5 },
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

      // 2. Power Bill Settlement (EV-012)
      const activeMachineCount = state.ownedMachines.filter(id => MACHINES[id]?.energyPerNight > 0 || id === 'recharger').length;
      const hijacked = state.ownedMachines.includes('power_hijack');
      const powerBill = hijacked
        ? 0
        : rules.NIGHTLY_POWER_BASE_BILL + activeMachineCount * rules.POWER_PER_MACHINE_SURCHARGE + (state.activeEvent?.extraPowerBill ?? 0);

      if (hijacked) {
        state.powerPaid = true;
        state.crimeValue += 4;
        report.push('⚡ 偷电旁路生效：免除电费，但安保案值 +4。');
      } else if (state.credits >= powerBill) {
        state.credits -= powerBill;
        state.powerPaid = true;
        report.push(`⚡ 已扣缴夜间基础电费 -${powerBill} Cr。`);
      } else {
        state.powerPaid = false;
        report.push(`⚠️ 现金不足以支付电费 (${powerBill} Cr)！充能器今晚停止工作！`);
      }

      // 3. Recharger (EV-012 Quirk: only runs if powerPaid === true)
      const maxEnergy = state.batteryCells * rules.BATTERY_CELL_CAPACITY;
      if (state.ownedMachines.includes('recharger') && state.powerPaid) {
        const before = state.batteryEnergy;
        state.batteryEnergy = Math.min(maxEnergy, state.batteryEnergy + rules.RECHARGER_CHARGE_PER_NIGHT);
        report.push(`🔋 充能器运行：电池电量 ${before} -> ${state.batteryEnergy}/${maxEnergy}。`);
      }

      // 4. Overnight Production Machines (in strict deterministic order)
      const powerSummary = { mirageRan: false, alarmRan: false };
      const spendEnergy = (cost) => {
        if (state.batteryEnergy >= cost) {
          state.batteryEnergy -= cost;
          return true;
        }
        return false;
      };

      if (state.ownedMachines.includes('fridge') && spendEnergy(MACHINES.fridge.energyPerNight)) {
        let chilledCount = 0;
        for (const it of [...state.inventory, ...state.displayCase]) {
          if (it.isDrink && !it.chilled) {
            it.chilled = true;
            chilledCount += 1;
          }
        }
        if (chilledCount > 0) report.push(`❄️ 冷藏柜运行：${chilledCount} 瓶饮品已冰镇（价值 +20%）。`);
      }

      if (state.ownedMachines.includes('moisture_farm') && spendEnergy(MACHINES.moisture_farm.energyPerNight)) {
        if (state.inventory.length < rules.INVENTORY_MAX_SLOTS) {
          const water = createItem('water_ghost', nextId, { purity: 97.4, preInspected: true }, rules);
          state.inventory.push(water);
          report.push('💧 集湿机运行：冷凝产出 1 瓶幽灵滤芯水 (97.4%)。');
        }
      }

      if (state.ownedMachines.includes('water_purifier') && spendEnergy(MACHINES.water_purifier.energyPerNight)) {
        let upgraded = 0;
        for (const it of state.inventory) {
          if (upgraded >= 2) break;
          if (it.isWater && it.purity < rules.WATER_PURITY_THRESHOLDS[5]) {
            if (upgradeWaterPurity(it, rules)) {
              upgraded += 1;
              state.stats.itemsPurified += 1;
            }
          }
        }
        if (upgraded > 0) report.push(`🧪 净水器运行：${upgraded} 瓶水纯度晋升 1 级！`);
      }

      if (state.ownedMachines.includes('furnace') && spendEnergy(MACHINES.furnace.energyPerNight)) {
        const scrapIdx = state.inventory.findIndex(it => it.isScrap);
        if (scrapIdx !== -1) {
          const [oldItem] = state.inventory.splice(scrapIdx, 1);
          const chip = createItem('refined_chip', nextId, { preInspected: true }, rules);
          state.inventory.push(chip);
          report.push(`🔥 拆解熔炉运行：将「${oldItem.name}」精炼为「${chip.name}」！`);
        }
      }

      if (state.ownedMachines.includes('agewell') && spendEnergy(MACHINES.agewell.energyPerNight)) {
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

      if (state.ownedMachines.includes('mirage_projector') && spendEnergy(MACHINES.mirage_projector.energyPerNight)) {
        powerSummary.mirageRan = true;
        report.push('✨ 幻象投影仪蓄能完成：明日客流量 +2、客单预算 +15%。');
      }

      if (state.ownedMachines.includes('alarm') && spendEnergy(MACHINES.alarm.energyPerNight)) {
        powerSummary.alarmRan = true;
      }
      state.lastNightPowerSummary = powerSummary;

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

      // 6. Nightly Burglary Check (EV-013)
      const isProtected = powerSummary.alarmRan || state.insuranceDays > 0 || state.factions.cartel >= 60;
      if (state.insuranceDays > 0) state.insuranceDays -= 1;
      if (isProtected) {
        state.uninsuredStreak = 0;
      } else {
        state.uninsuredStreak += 1;
        const burglaryProb = Math.min(0.45, 0.08 + 0.06 * state.uninsuredStreak);
        if (rng.chance(burglaryProb) && state.inventory.length > 0) {
          const victimIdx = Math.floor(rng.next() * state.inventory.length);
          const [stolen] = state.inventory.splice(victimIdx, 1);
          report.push(`🚨 夜间失窃！因未装警报且无保险，窃贼偷走了「${stolen.name}」！`);
        }
      }

      // 7. Weekly Rent & Mortgage Settlement (EV-003, EV-004)
      if (state.day % rules.RENT_CYCLE_DAYS === 0) {
        if (!state.boughtOut) {
          if (state.credits >= state.rentAmount) {
            state.credits -= state.rentAmount;
            const growth = rules.RENT_GROWTH[state.difficulty] ?? rules.RENT_GROWTH.normal;
            const oldRent = state.rentAmount;
            state.rentAmount = Math.round(state.rentAmount * (1 + growth));
            report.push(`🏠 第 ${state.day} 天房租已缴清 (-${oldRent} Cr)，下周房租上涨至 ${state.rentAmount} Cr。`);
          } else if (!state.rentGraceUsed) {
            state.rentGraceUsed = true;
            if (state.perk !== 'grit') addFactionRep(state, 'upperLevels', -10, rules);
            report.push(`⚠️ 警告：无法缴清 ${state.rentAmount} Cr 房租！已消耗唯一一次宽限机会，下周必缴！`);
          } else {
            state.phase = 'GAME_OVER';
            state.endingId = 'eviction_rent';
            report.push(`☠️ 宽限期已用完仍无力缴租 (${state.rentAmount} Cr)，店铺被强制收回！`);
            state.nightlyReport = report;
            log(report[report.length - 1]);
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
            report.push(`☠️ 按揭分期 (${due} Cr) 违约！高利贷强行接管店铺！`);
            state.nightlyReport = report;
            events.push({ type: 'GAME_OVER', endingId: state.endingId });
            return { state, events };
          }
        }
      }

      // Tick event duration
      if (state.activeEventDaysLeft > 0) {
        state.activeEventDaysLeft -= 1;
        if (state.activeEventDaysLeft === 0) state.activeEvent = null;
      }

      // 8. Check terminal crime/faction before advancing day
      state.nightlyReport = report;
      checkTerminalConditions(state, events, rules);
      if (state.phase === 'GAME_OVER') return { state, events };

      // 9. Advance to next morning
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
 * Extract canonical REA trace snapshot matching GAME.md "State that is compared".
 */
export function extractTraceState(state) {
  const allItems = getAllOwnedItems(state);
  let maxItemHeat = 0;
  for (const it of allItems) {
    if (it.heat > maxItemHeat) maxItemHeat = it.heat;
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
    batteryEnergy: state.batteryEnergy,
    crimeValue: state.crimeValue,
    securityRecordCount: state.securityRecordCount,
    uninsuredStreak: state.uninsuredStreak,
    hasBusinessPermit: state.hasBusinessPermit,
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
    queueRemaining: state.queue.length,
    currentCustomerRole: current ? current.role : null,
    currentOfferStatus: state.currentOfferStatus,
    phase2Control: state.phase2Control,
    endingId: state.endingId,
  };
}

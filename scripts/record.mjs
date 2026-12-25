#!/usr/bin/env node
/**
 * REA Golden Trace Recorder (scripts/record.mjs) — Full 12-Case Suite.
 * Covers every core & expanded subsystem in Deep Space Pawnshop (1.0 + Junker + Xmas Update).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTapeRng } from '../src/core/rng.mjs';
import { createInitialState, step, extractTraceState } from '../src/core/engine.mjs';
import { createItem } from '../src/core/catalog.mjs';
import { buildRules } from '../src/core/constants.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CASES_DIR = path.resolve(__dirname, '../games/deep-space-pawnshop/cases');
fs.mkdirSync(CASES_DIR, { recursive: true });

function recordScenario(name, seed, config, driverFn) {
  const rng = createTapeRng({ seed });
  let state = createInitialState(config);
  const inputs = [];
  const trace = [extractTraceState(state)];

  const dispatch = (action) => {
    inputs.push(action);
    const res = step(state, action, rng);
    state = res.state;
    trace.push(extractTraceState(state));
    return res;
  };

  driverFn({
    getState: () => state,
    dispatch,
    rules: buildRules(config.ruleOverrides || {}),
  });

  const out = { name, seed, config, tape: rng.getTape(), inputs, trace };
  const filePath = path.join(CASES_DIR, `${name}.json`);
  fs.writeFileSync(filePath, JSON.stringify(out, null, 2));
  console.log(`Recorded ${name}: ${inputs.length} steps, ${out.tape.length} tape draws -> end day=${state.day}, phase=${state.phase}, credits=${state.credits}, ending=${state.endingId}`);
  return out;
}

// Case 1: Apprentice Week 1 survival, inspection, counterfeit check, haggling, Day 7 rent payment & +5% escalation (200 -> 210)
recordScenario('case_01_week1_rent_survival', 1001, { scenarioId: 'apprentice', difficulty: 'normal' }, ({ getState, dispatch }) => {
  const s0 = getState();
  dispatch({ type: 'STOCK_DISPLAY', itemUid: s0.inventory[0].uid });
  dispatch({ type: 'TOGGLE_NEON_SIGN', category: 'water' });
  dispatch({ type: 'OPEN_SHUTTER' });

  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') {
      dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    } else {
      dispatch({ type: 'USE_TOOL', toolId: 'magnifier' });
      dispatch({ type: 'USE_TOOL', toolId: 'serial' });
      dispatch({ type: 'USE_TOOL', toolId: 'contraband' });
      if (c.intent === 'sell_to_player') {
        const offer = Math.max(8, Math.round(getState().queue[0].currentOffer * 0.82));
        if (getState().credits >= offer + 300 && !getState().queue[0].offeredItem.isFake) {
          dispatch({ type: 'HAGGLE_OFFER', price: offer });
          if (getState().phase === 'OPEN' && getState().queue[0]?.uid === c.uid) {
            dispatch({ type: 'ACCEPT_CURRENT_OFFER' });
          }
        } else {
          dispatch({ type: 'REJECT_CUSTOMER' });
        }
      } else {
        dispatch({ type: 'HAGGLE_OFFER', price: Math.round(c.currentOffer * 1.1) });
        if (getState().phase === 'OPEN' && getState().queue[0]?.uid === c.uid) {
          dispatch({ type: 'ACCEPT_CURRENT_OFFER' });
        }
      }
    }
  }
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'sleep' });

  for (let d = 2; d <= 7; d++) {
    dispatch({ type: 'START_NIGHT' });
    dispatch({ type: 'END_NIGHT', choice: 'sleep' });
  }
});

// Case 2: Contraband & Stolen Heat Cooling (-18/night), Smuggler's Bay protection, Display Case Instant Arrest
recordScenario('case_02_contraband_heat_cooling', 2002, { scenarioId: 'chemist', difficulty: 'normal' }, ({ getState, dispatch, rules }) => {
  const contrabandItem = getState().inventory.find(it => it.isContraband);
  dispatch({ type: 'MOVE_TO_SMUGGLER_BAY', itemUid: contrabandItem.uid });
  dispatch({ type: 'OPEN_SHUTTER' });

  let fakeId = 900;
  const hotItem = createItem('optic_implant', () => fakeId++, { isStolen: true, heat: 80 }, rules);
  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: {
      uid: 'cust_hot_seller', role: 'seller', intent: 'sell_to_player', name: '深夜销赃客',
      faction: 'blackMarket', palette: 'crimson', offeredItem: hotItem,
      currentOffer: 140, reservationPrice: 120, patience: 3, maxPatience: 3, rounds: 0,
    },
  });
  dispatch({ type: 'USE_TOOL', toolId: 'contraband' });
  dispatch({ type: 'HAGGLE_OFFER', price: 130 });

  const boughtHot = getState().inventory.find(it => it.heat > 0);
  dispatch({ type: 'MOVE_TO_SMUGGLER_BAY', itemUid: boughtHot.uid });

  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: {
      uid: 'cust_sec_check', role: 'inspector', inspectorVariant: 'normal',
      name: '空间站安保巡查官', faction: 'security', palette: 'security', bribeCost: 120, patience: 3, maxPatience: 3,
    },
  });
  dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });

  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else dispatch({ type: 'REJECT_CUSTOMER' });
  }
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'sleep' });
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'sleep' });

  const bayContraband = getState().smugglerBay.find(it => it.isContraband);
  dispatch({ type: 'REMOVE_FROM_SMUGGLER_BAY', itemUid: bayContraband.uid });
  dispatch({ type: 'STOCK_DISPLAY', itemUid: bayContraband.uid });
});

// Case 3: Water Merchant Purity Upgrades, Fridge +20%, Moisture Farm
recordScenario('case_03_water_merchant_crisis', 3003, { scenarioId: 'water_merchant', difficulty: 'normal' }, ({ getState, dispatch }) => {
  dispatch({ type: 'BUY_MACHINE', machineId: 'fridge' });
  for (let i = 0; i < 3; i++) {
    dispatch({ type: 'START_NIGHT' });
    dispatch({ type: 'END_NIGHT', choice: 'sleep' });
  }
  dispatch({ type: 'STOCK_DISPLAY', itemUid: getState().inventory[0].uid });
  dispatch({ type: 'OPEN_SHUTTER' });
  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else {
      dispatch({ type: 'USE_TOOL', toolId: 'purity' });
      if (c.intent === 'buy_from_player') dispatch({ type: 'ACCEPT_CURRENT_OFFER' });
      else dispatch({ type: 'REJECT_CUSTOMER' });
    }
  }
});

// Case 4: Wanted List Bounty (Odin = 300), Fake Cop Exposure, Shady Officer Bribe, Aug Scanner (25e) & Shooting Aug
recordScenario('case_04_security_wanted_augs', 4004, { scenarioId: 'apprentice', difficulty: 'normal' }, ({ dispatch }) => {
  dispatch({ type: 'BUY_MACHINE', machineId: 'aug_scanner' });
  dispatch({ type: 'OPEN_SHUTTER' });

  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: { uid: 'cust_odin', role: 'wanted', intent: 'sell_to_player', name: '码头搬运工 (奥丁?)', faction: 'revolution', palette: 'olive', wantedId: 'odin', isAug: false, patience: 3, maxPatience: 3 },
  });
  dispatch({ type: 'CALL_SECURITY' });

  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: { uid: 'cust_fake_cop', role: 'fake_cop', inspectorVariant: 'fake_cop', name: '巡查官「灰衣」', faction: 'security', palette: 'fake_cop', wantedId: 'fake_cop', bribeCost: 130, isAug: false, patience: 3, maxPatience: 3 },
  });
  dispatch({ type: 'CALL_SECURITY' });

  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: { uid: 'cust_shady', role: 'inspector', inspectorVariant: 'shady', name: '治安官伦 (贪腐)', faction: 'security', palette: 'security', bribeCost: 122, isAug: false, patience: 3, maxPatience: 3 },
  });
  dispatch({ type: 'RESOLVE_INSPECTION', mode: 'bribe' });

  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: { uid: 'cust_aug', role: 'aug', intent: 'buy_from_player', name: '失控改造人', faction: 'lowerLevels', palette: 'aug', isAug: true, augScanned: false, patience: 3, maxPatience: 3 },
  });
  dispatch({ type: 'USE_TOOL', toolId: 'aug_scanner' });
  dispatch({ type: 'SHOOT_AUG' });
});

// Case 5: Scavenging traffic penalty, Power Bill & Recharger, Cash Buyout + Phase 2 Victory
recordScenario('case_05_scavenge_power_buyout', 5005, {
  scenarioId: 'junker',
  difficulty: 'cozy',
  ruleOverrides: { DEED_BASE: { cozy: 1200, normal: 12000, hard: 14000, redInk: 16000 } },
}, ({ getState, dispatch }) => {
  dispatch({ type: 'BUY_MACHINE', machineId: 'recharger' });
  dispatch({ type: 'BUY_MACHINE', machineId: 'alarm' });
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'scavenge' });

  dispatch({ type: 'OPEN_SHUTTER' });
  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else dispatch({ type: 'REJECT_CUSTOMER' });
  }
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'sleep' });

  dispatch({ type: 'OPEN_SHUTTER' });
  for (let i = 0; i < 15; i++) {
    dispatch({
      type: 'INJECT_CUSTOMER',
      customer: { uid: `cust_bounty_${i}`, role: 'wanted', name: '13区通缉逃犯', faction: 'cartel', wantedId: 'dr_sable', isAug: false, patience: 3, maxPatience: 3 },
    });
    dispatch({ type: 'CALL_SECURITY' });
  }
  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else dispatch({ type: 'REJECT_CUSTOMER' });
  }
  dispatch({ type: 'PAY_BUYOUT' });
  for (let k = 0; k < 4; k++) {
    dispatch({ type: 'INVEST_PHASE2', factionId: 'security' });
  }
});

// Case 6: Loss Endings — Eviction after Grace Period on Rock Bottom
recordScenario('case_06_loss_endings', 6006, { scenarioId: 'rock_bottom', difficulty: 'hard' }, ({ getState, dispatch }) => {
  dispatch({ type: 'BUY_ENERGY_CELL' });
  for (let d = 1; d <= 14; d++) {
    if (getState().phase === 'GAME_OVER') break;
    dispatch({ type: 'START_NIGHT' });
    dispatch({ type: 'END_NIGHT', choice: 'sleep' });
  }
});

// Case 7: Rat Ranching + Hydroponics (Kotton) + Fish Tank (Electric Eels) + DNA Manipulator
recordScenario('case_07_rats_hydro_fish_dna', 7007, { scenarioId: 'rat_wrangler', difficulty: 'cozy' }, ({ getState, dispatch }) => {
  // Earn starter capital via wanted bounties so we can buy Hydroponics, Water License, Fish Tank, DNA Splicer
  dispatch({ type: 'OPEN_SHUTTER' });
  for (let i = 0; i < 6; i++) {
    dispatch({
      type: 'INJECT_CUSTOMER',
      customer: { uid: `cust_bio_fund_${i}`, role: 'wanted', name: '通缉逃犯', faction: 'cartel', wantedId: 'dr_sable', isAug: false, patience: 3, maxPatience: 3 },
    });
    dispatch({ type: 'CALL_SECURITY' });
  }
  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else dispatch({ type: 'REJECT_CUSTOMER' });
  }

  dispatch({ type: 'BUY_PERMIT', kind: 'water' });
  dispatch({ type: 'BUY_MACHINE', machineId: 'hydroponics' });
  dispatch({ type: 'BUY_MACHINE', machineId: 'fish_tank' });
  dispatch({ type: 'BUY_MACHINE', machineId: 'dna_manipulator' });
  dispatch({ type: 'BUY_ENERGY_CELL', mk2: true });

  // Operate Rats, Hydroponics (Kotton + mineral + DNA), Fish Tank (Electric Eels + DNA)
  dispatch({ type: 'RAT_ACTION', subAction: 'feed' });
  dispatch({ type: 'RAT_ACTION', subAction: 'clean' });
  dispatch({ type: 'HYDRO_ACTION', subAction: 'plant', cropId: 'kotton_bale' });
  dispatch({ type: 'HYDRO_ACTION', subAction: 'add_mineral' });
  dispatch({ type: 'DNA_SPLICE', target: 'hydroponics' });
  dispatch({ type: 'FISH_ACTION', subAction: 'stock', species: 'electric_eel' });
  dispatch({ type: 'DNA_SPLICE', target: 'fishTank' });

  for (let n = 0; n < 3; n++) {
    dispatch({ type: 'START_NIGHT' });
    dispatch({ type: 'END_NIGHT', choice: 'sleep' });
    if (getState().phase === 'SETUP') {
      dispatch({ type: 'RAT_ACTION', subAction: 'feed' });
      dispatch({ type: 'FISH_ACTION', subAction: 'feed' });
    }
  }
  dispatch({ type: 'RAT_ACTION', subAction: 'harvest' });
});

// Case 8: Underground Chemistry (Nightmare 50C cap, Dream Dust, Cartel Weekly Quota) + Toxic Phanta >75% Shutdown Ending
recordScenario('case_08_chemistry_cartel_phanta', 8008, { scenarioId: 'chemist', difficulty: 'normal' }, ({ getState, dispatch }) => {
  // 1. Overheat Nightmare Cap at 58°C (>50°C ruins batch!)
  dispatch({ type: 'CHEM_CRAFT', recipeId: 'nightmare_dust', tempC: 58 });
  // 2. Proper Dream Dust craft at 65°C
  dispatch({ type: 'CHEM_CRAFT', recipeId: 'dream_dust', tempC: 65 });
  // 3. Undiluted Toxic Phanta (>75% purity!)
  dispatch({ type: 'CHEM_CRAFT', recipeId: 'phanta_pill', tempC: 60, diluteToSafe: false });

  // Sleep through Day 7 so Sector 13 Cartel collects weekly Dream Dust quota & pays stipend!
  for (let d = 1; d <= 7; d++) {
    dispatch({ type: 'START_NIGHT' });
    dispatch({ type: 'END_NIGHT', choice: 'sleep' });
  }

  // Now open shutter and sell the undiluted Toxic Phanta (>75%) to a buyer -> triggers toxic_phanta_shutdown!
  const toxicPill = getState().inventory.find(it => it.templateId === 'phanta_pill');
  dispatch({ type: 'OPEN_SHUTTER' });
  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: {
      uid: 'cust_phanta_buyer', role: 'buyer', intent: 'buy_from_player', name: '下层瘾君子',
      faction: 'blackMarket', palette: 'crimson', targetItemUid: toxicPill.uid,
      currentOffer: 450, reservationPrice: 520, patience: 3, maxPatience: 3, rounds: 0,
    },
  });
  dispatch({ type: 'ACCEPT_CURRENT_OFFER' });
});

// Case 9: Junker Machines (Module Efficiency Formula, Recycler, Deconstructor, Ammo Press) + Reactor Meltdown Ending
recordScenario('case_09_junker_reactor_modules', 9009, { scenarioId: 'junker', difficulty: 'normal' }, ({ getState, dispatch }) => {
  // Install Efficiency Module (-16%) on Furnace (8 -> floor(8 - 8*0.16) = 6 energy!)
  dispatch({ type: 'INSTALL_MODULE', machineId: 'furnace', modType: 'efficiency' });
  dispatch({ type: 'BUY_MACHINE', machineId: 'deconstructor' });
  // Do NOT repair Makeshift Reactor: integrity 100 -> 82 -> 64 -> 46 -> 28 -> 10 -> 0 (MELTDOWN on night 6!)
  for (let d = 1; d <= 7; d++) {
    if (getState().phase === 'GAME_OVER') break;
    dispatch({ type: 'START_NIGHT' });
    dispatch({ type: 'END_NIGHT', choice: 'sleep' });
  }
});

// Case 10: Supply Crates + Keycard Opening + Appraisal Board Job + Underground Exchange + Vending Machine
recordScenario('case_10_crates_appraisal_exchange', 1010, { scenarioId: 'apprentice', difficulty: 'cozy' }, ({ getState, dispatch, rules }) => {
  dispatch({ type: 'OPEN_SHUTTER' });
  // Submit exact appraisal estimate for today's certified appraisal contract
  const job = getState().dailyAppraisal;
  dispatch({ type: 'SUBMIT_APPRAISAL', estimate: job.trueValue });

  // Trade on Underground Exchange (buy 1 share of H2O-99, earn funds, buy Vending Machine)
  dispatch({ type: 'EXCHANGE_TRADE', tickerId: 'ex_water', side: 'buy' });

  // Inject seller selling Supply Crate & Keycard
  let fakeId = 700;
  const crate = createItem('supply_crate', () => fakeId++, {}, rules);
  const keycard = createItem('access_keycard', () => fakeId++, {}, rules);
  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: { uid: 'cust_crate', role: 'seller', intent: 'sell_to_player', name: '黑市走私客', faction: 'blackMarket', palette: 'crimson', offeredItem: crate, currentOffer: 120, reservationPrice: 100, patience: 3, maxPatience: 3, rounds: 0 },
  });
  dispatch({ type: 'ACCEPT_CURRENT_OFFER' });
  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: { uid: 'cust_key', role: 'seller', intent: 'sell_to_player', name: '安保后勤', faction: 'lowerLevels', palette: 'amber', offeredItem: keycard, currentOffer: 70, reservationPrice: 60, patience: 3, maxPatience: 3, rounds: 0 },
  });
  dispatch({ type: 'ACCEPT_CURRENT_OFFER' });

  // Open Supply Crate with Keycard!
  dispatch({ type: 'OPEN_SUPPLY_CRATE' });

  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else dispatch({ type: 'REJECT_CUSTOMER' });
  }
  dispatch({ type: 'BUY_MACHINE', machineId: 'vending_machine' });
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'sleep' });
  dispatch({ type: 'EXCHANGE_TRADE', tickerId: 'ex_water', side: 'sell' });
});

// Case 11: Power Service Checkbox + Firearms Permit Legal Weapon Display + Out-of-Stock Neon Sign
recordScenario('case_11_power_service_firearms', 1111, { scenarioId: 'apprentice', difficulty: 'cozy' }, ({ getState, dispatch, rules }) => {
  dispatch({ type: 'TOGGLE_POWER_SERVICE' }); // Turn OFF power service -> saves bill, stops chargers
  dispatch({ type: 'TOGGLE_OUT_OF_STOCK_NEON', category: 'everyday' });
  dispatch({ type: 'BUY_PERMIT', kind: 'firearms' });

  // Acquire Decker SMG and place it in Display Case -> LEGAL with Firearms Permit (NO instant arrest!)
  dispatch({ type: 'OPEN_SHUTTER' });
  let fakeId = 800;
  const smg = createItem('decker_smg', () => fakeId++, {}, rules);
  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: { uid: 'cust_gun', role: 'seller', intent: 'sell_to_player', name: '军火商', faction: 'blackMarket', palette: 'crimson', offeredItem: smg, currentOffer: 250, reservationPrice: 220, patience: 3, maxPatience: 3, rounds: 0 },
  });
  dispatch({ type: 'ACCEPT_CURRENT_OFFER' });

  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else dispatch({ type: 'REJECT_CUSTOMER' });
  }

  const ownedSmg = getState().inventory.find(it => it.templateId === 'decker_smg');
  dispatch({ type: 'STOCK_DISPLAY', itemUid: ownedSmg.uid });
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'sleep' });
});

// Case 12: Wild's Favor Discount + Commercial PSU Doubling Recharger + Power Line Hijack
recordScenario('case_12_wild_favor_commercial_psu', 1212, { scenarioId: 'water_merchant', difficulty: 'cozy' }, ({ getState, dispatch }) => {
  dispatch({ type: 'OPEN_SHUTTER' });
  for (let i = 0; i < 4; i++) {
    dispatch({
      type: 'INJECT_CUSTOMER',
      customer: { uid: `cust_w_${i}`, role: 'wanted', name: '通缉逃犯', faction: 'cartel', wantedId: 'dr_sable', isAug: false, patience: 3, maxPatience: 3 },
    });
    dispatch({ type: 'CALL_SECURITY' });
  }
  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else dispatch({ type: 'REJECT_CUSTOMER' });
  }
  dispatch({ type: 'BUY_INSURANCE', days: 3 }); // +1 Wild Favor
  dispatch({ type: 'BUY_MACHINE', machineId: 'power_hijack' }); // +1 Wild Favor, free power
  dispatch({ type: 'BUY_MACHINE', machineId: 'commercial_psu' }); // +1 Wild Favor, doubles Recharger + PowerBloc
  dispatch({ type: 'BUY_MACHINE', machineId: 'powerbloc' });
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'sleep' });
});

#!/usr/bin/env node
/**
 * REA Golden Trace Recorder (scripts/record.mjs).
 * Executes 6 canonical test scenarios covering every major mechanic in GAME.md,
 * records the exact RNG tape + input stream + trace snapshots, and writes
 * games/deep-space-pawnshop/cases/*.json.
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

  const out = {
    name,
    seed,
    config,
    tape: rng.getTape(),
    inputs,
    trace,
  };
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

  // Sleep through Days 2..7 with sufficient cash (>200) so Day 7 rent is PAID and escalates 200 -> 210!
  for (let d = 2; d <= 7; d++) {
    dispatch({ type: 'START_NIGHT' });
    dispatch({ type: 'END_NIGHT', choice: 'sleep' });
  }
});

// Case 2: Contraband & Stolen Heat Cooling (-18/night), Smuggler's Bay protection, Display Case Instant Arrest
recordScenario('case_02_contraband_heat_cooling', 2002, { scenarioId: 'chemist', difficulty: 'normal' }, ({ getState, dispatch, rules }) => {
  // Chemist starts with stim_dream_dust (contraband) & smuggler_bay
  const contrabandItem = getState().inventory.find(it => it.isContraband);
  dispatch({ type: 'MOVE_TO_SMUGGLER_BAY', itemUid: contrabandItem.uid });

  // Inject a seller with a Tier-3 stolen item (80 heat)
  dispatch({ type: 'OPEN_SHUTTER' });
  let fakeId = 900;
  const hotItem = createItem('optic_implant', () => fakeId++, { isStolen: true, heat: 80 }, rules);
  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: {
      uid: 'cust_hot_seller',
      role: 'seller',
      intent: 'sell_to_player',
      name: '深夜销赃客',
      faction: 'blackMarket',
      palette: 'crimson',
      offeredItem: hotItem,
      currentOffer: 140,
      reservationPrice: 120,
      patience: 3,
      maxPatience: 3,
      rounds: 0,
    },
  });
  dispatch({ type: 'USE_TOOL', toolId: 'contraband' });
  dispatch({ type: 'HAGGLE_OFFER', price: 130 });

  // Hide the newly bought hot item in Smuggler's Bay BEFORE the inspector arrives!
  const boughtHot = getState().inventory.find(it => it.heat > 0);
  dispatch({ type: 'MOVE_TO_SMUGGLER_BAY', itemUid: boughtHot.uid });

  // Inject normal Security Officer: both contraband & hot item are safely hidden in smugglerBay!
  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: {
      uid: 'cust_sec_check',
      role: 'inspector',
      inspectorVariant: 'normal',
      name: '空间站安保巡查官',
      faction: 'security',
      palette: 'security',
      bribeCost: 120,
      patience: 3,
      maxPatience: 3,
    },
  });
  dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });

  // Reject remaining customers & sleep 2 nights to verify exact -18 heat cooling per night (80 -> 62 -> 44)
  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else dispatch({ type: 'REJECT_CUSTOMER' });
  }
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'sleep' });
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'sleep' });

  // Now test Display Case Contraband Trap -> Instant Arrest!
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
    customer: {
      uid: 'cust_odin',
      role: 'wanted',
      intent: 'sell_to_player',
      name: '码头搬运工 (奥丁?)',
      faction: 'revolution',
      palette: 'olive',
      wantedId: 'odin',
      isAug: false,
      patience: 3,
      maxPatience: 3,
    },
  });
  dispatch({ type: 'CALL_SECURITY' });

  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: {
      uid: 'cust_fake_cop',
      role: 'fake_cop',
      inspectorVariant: 'fake_cop',
      name: '巡查官「灰衣」',
      faction: 'security',
      palette: 'fake_cop',
      wantedId: 'fake_cop',
      bribeCost: 130,
      isAug: false,
      patience: 3,
      maxPatience: 3,
    },
  });
  dispatch({ type: 'CALL_SECURITY' });

  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: {
      uid: 'cust_shady',
      role: 'inspector',
      inspectorVariant: 'shady',
      name: '治安官伦 (贪腐)',
      faction: 'security',
      palette: 'security',
      bribeCost: 122,
      isAug: false,
      patience: 3,
      maxPatience: 3,
    },
  });
  dispatch({ type: 'RESOLVE_INSPECTION', mode: 'bribe' });

  dispatch({
    type: 'INJECT_CUSTOMER',
    customer: {
      uid: 'cust_aug',
      role: 'aug',
      intent: 'buy_from_player',
      name: '失控改造人',
      faction: 'lowerLevels',
      palette: 'aug',
      isAug: true,
      augScanned: false,
      patience: 3,
      maxPatience: 3,
    },
  });
  dispatch({ type: 'USE_TOOL', toolId: 'aug_scanner' });
  dispatch({ type: 'SHOOT_AUG' });
});

// Case 5: Scavenging traffic penalty, Power Bill & Recharger, Cash Buyout + Phase 2 Victory
recordScenario('case_05_scavenge_power_buyout', 5005, {
  scenarioId: 'scavenger',
  difficulty: 'cozy',
  ruleOverrides: { DEED_BASE: { cozy: 1200, normal: 12000, hard: 14000, redInk: 16000 } },
}, ({ getState, dispatch }) => {
  dispatch({ type: 'BUY_MACHINE', machineId: 'recharger' });
  dispatch({ type: 'BUY_MACHINE', machineId: 'alarm' });
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'scavenge' });

  // Open day 2 to verify scavengedLastNight traffic penalty (-2 customers)
  dispatch({ type: 'OPEN_SHUTTER' });
  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else dispatch({ type: 'REJECT_CUSTOMER' });
  }
  dispatch({ type: 'START_NIGHT' });
  dispatch({ type: 'END_NIGHT', choice: 'sleep' });

  // Earn buyout + Phase 2 funding via Aug neutralizations (+150 each) & cartel wanted bounties (no fatal blackMarket penalty!)
  dispatch({ type: 'OPEN_SHUTTER' });
  for (let i = 0; i < 15; i++) {
    dispatch({
      type: 'INJECT_CUSTOMER',
      customer: {
        uid: `cust_bounty_${i}`,
        role: 'wanted',
        name: '13区通缉逃犯',
        faction: 'cartel',
        wantedId: 'dr_sable',
        isAug: false,
        patience: 3,
        maxPatience: 3,
      },
    });
    dispatch({ type: 'CALL_SECURITY' });
  }
  while (getState().phase === 'OPEN' && getState().queue.length > 0) {
    const c = getState().queue[0];
    if (c.role === 'inspector' || c.role === 'fake_cop') dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
    else dispatch({ type: 'REJECT_CUSTOMER' });
  }
  dispatch({ type: 'PAY_BUYOUT' });
  // Advance Phase 2 Underground Exchange Control to 100% -> VICTORY_PHASE2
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

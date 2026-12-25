import {
  buildRules,
  DIFFICULTIES,
  ENDINGS,
  FACTIONS,
  ITEM_CATEGORIES,
  MACHINES,
  SCENARIOS,
  TOOLS,
  WANTED_LIST,
} from '../core/constants.mjs';
import { computeItemValue, getWaterGrade } from '../core/catalog.mjs';
import { createInitialState, extractTraceState, step } from '../core/engine.mjs';
import { createTapeRng } from '../core/rng.mjs';
import { drawCounterBackdrop, drawCustomerPortrait, drawItemSprite } from './pixelArt.mjs';
import { Pawnshop3DWorkbench, resolveModelForItem, SCULTA_SHOWCASE_MODELS } from './inspector3d.mjs';
import { sfx } from './sfx.mjs';

const SAVE_PREFIX = 'dsp_rea_save_v1_slot_';
const ACTIVE_SLOT_KEY = 'dsp_rea_active_slot_v1';

const workbench3d = new Pawnshop3DWorkbench();
window.addEventListener('resize', () => workbench3d.resize());

const ui = {
  slot: Number(localStorage.getItem(ACTIVE_SLOT_KEY) || 1),
  leftTab: 'inventory', // inventory | display | smuggler
  rightTab: 'machines', // machines | factions | buyout | logs
  modal: null, // null | 'start' | 'saves' | 'tuner'
  setupScenario: 'apprentice',
  setupDifficulty: 'normal',
  setupSeed: 20261225,
  offerDraft: null,
  lastCustomerUid: null,
  selected3dModelId: 'energy_cell', // Manual override when browsing 3D prop gallery or clicking inventory item
  pinned3dItemUid: null,
  manualShowcaseOverride: false,
  autoRotate3d: true,
  wireframe3d: false,
  toastText: '',
  toastTimer: null,
  animTick: 0,
};

let session = null; // { seed, config, rng, inputs, trace, state }

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  ui.toastText = msg;
  const existing = document.getElementById('toast-bar');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.id = 'toast-bar';
  el.className = 'toast-bar';
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => {
    el.remove();
  }, 2800);
}

function createContinuationRng(seed, usedDraws, existingTape = []) {
  const rng = createTapeRng({ seed });
  for (let i = 0; i < usedDraws; i++) {
    rng.next();
  }
  return rng;
}

function saveCurrentSlot() {
  if (!session) return;
  try {
    const payload = {
      savedAt: new Date().toISOString(),
      seed: session.seed,
      config: session.config,
      tapeUsed: session.rng.getUsedCount(),
      inputs: session.inputs,
      state: session.state,
    };
    localStorage.setItem(`${SAVE_PREFIX}${ui.slot}`, JSON.stringify(payload));
    localStorage.setItem(ACTIVE_SLOT_KEY, String(ui.slot));
  } catch {
    // Ignore storage quota issues in restricted environments
  }
}

function readSlotSummary(slotNum) {
  try {
    const raw = localStorage.getItem(`${SAVE_PREFIX}${slotNum}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      slot: slotNum,
      savedAt: parsed.savedAt,
      day: parsed.state?.day ?? 1,
      credits: parsed.state?.credits ?? 0,
      scenarioId: parsed.config?.scenarioId ?? 'apprentice',
      difficulty: parsed.config?.difficulty ?? 'normal',
      phase: parsed.state?.phase ?? 'SETUP',
      raw: parsed,
    };
  } catch {
    return null;
  }
}

function loadSlot(slotNum) {
  const summary = readSlotSummary(slotNum);
  if (!summary) return false;
  const p = summary.raw;
  ui.slot = slotNum;
  localStorage.setItem(ACTIVE_SLOT_KEY, String(slotNum));
  const rng = createContinuationRng(p.seed, p.tapeUsed || 0);
  session = {
    seed: p.seed,
    config: p.config,
    rng,
    inputs: p.inputs || [],
    state: p.state,
  };
  ui.modal = null;
  ui.lastCustomerUid = null;
  ui.offerDraft = null;
  render();
  showToast(`已读取存档槽 #${slotNum}（第 ${session.state.day} 天）`);
  return true;
}

function startNewRun(scenarioId, difficulty, seedNum) {
  const seed = Number.isFinite(Number(seedNum)) ? (Number(seedNum) >>> 0) : 20261225;
  const config = { scenarioId, difficulty };
  const rng = createTapeRng({ seed });
  const state = createInitialState(config);
  session = {
    seed,
    config,
    rng,
    inputs: [],
    state,
  };
  ui.modal = null;
  ui.lastCustomerUid = null;
  ui.offerDraft = null;
  saveCurrentSlot();
  sfx.shutter();
  render();
  showToast(`新局已开启：${SCENARIOS[scenarioId].name} · 自动存档已激活`);
}

function dispatch(action) {
  if (!session) return;
  const prevState = session.state;
  session.inputs.push(action);
  const { state, events } = step(prevState, action, session.rng);
  session.state = state;

  // Audio & 3D workbench feedback from engine events
  for (const ev of events) {
    if (ev.type === 'ERROR') {
      sfx.alert();
      showToast(ev.message);
    } else if (ev.type === 'SHUTTER_OPENED') {
      sfx.shutter();
      ui.pinned3dItemUid = null;
      ui.manualShowcaseOverride = false;
    } else if (ev.type === 'TOOL_RESULT') {
      sfx.scan();
      ui.manualShowcaseOverride = false;
      workbench3d.triggerScan(ev.toolId, getActiveItem(state));
      if (ev.message) showToast(ev.message);
    } else if (ev.type === 'DEAL_ACCEPTED' || ev.type === 'SHOP_BOUGHT_OUT') {
      sfx.coin();
    } else if (ev.type === 'WANTED_CAPTURED' || ev.type === 'INSTANT_ARREST') {
      sfx.siren();
    } else if (ev.type === 'AUG_NEUTRALIZED' || ev.type === 'WRONG_SHOT') {
      sfx.gunshot();
    } else if (ev.type === 'NIGHT_ENDED') {
      sfx.night();
    } else if (ev.type === 'COUNTER_OFFER') {
      sfx.click();
    }
  }

  // Sync haggle draft if customer changed or counter-offered
  const curr = state.queue[0] || null;
  if (!curr) {
    ui.lastCustomerUid = null;
    ui.offerDraft = null;
  } else if (curr.uid !== ui.lastCustomerUid) {
    ui.lastCustomerUid = curr.uid;
    ui.offerDraft = curr.currentOffer ?? null;
    ui.pinned3dItemUid = null;
    ui.manualShowcaseOverride = false;
  } else if (events.some(e => e.type === 'COUNTER_OFFER' || e.type === 'TOOL_RESULT')) {
    ui.offerDraft = curr.currentOffer ?? ui.offerDraft;
  }

  saveCurrentSlot();
  render();
}

function exportReaTraceJson() {
  if (!session) return;
  // Replay inputs from seed to produce a clean verifiable REA case JSON
  const verifyRng = createTapeRng({ seed: session.seed });
  let st = createInitialState(session.config);
  const trace = [extractTraceState(st)];
  for (const act of session.inputs) {
    st = step(st, act, verifyRng).state;
    trace.push(extractTraceState(st));
  }
  const caseObj = {
    name: `live_session_day${session.state.day}_seed${session.seed}`,
    seed: session.seed,
    config: session.config,
    tape: verifyRng.getTape(),
    inputs: session.inputs,
    trace,
  };
  const blob = new Blob([JSON.stringify(caseObj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${caseObj.name}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`已导出 REA 确定性回放轨迹 (${caseObj.inputs.length} 步，${caseObj.tape.length} 抽样)`);
}

function getActiveItem(state) {
  const cust = state.queue[0];
  if (!cust) return null;
  if (cust.intent === 'sell_to_player') return cust.offeredItem;
  if (cust.intent === 'buy_from_player') {
    return [...state.inventory, ...state.displayCase, ...state.smugglerBay].find(it => it.uid === cust.targetItemUid) || null;
  }
  return null;
}

function renderItemCard(item, location, state, rules) {
  const val = computeItemValue(item, state, rules);
  const grade = item.isWater ? getWaterGrade(item.purity, rules) : null;
  const classes = ['item-card'];
  if (item.isContraband) classes.push('contraband');
  else if (item.heat > 0) classes.push('hot');

  const tags = [];
  if (grade) tags.push(`<span class="tag teal">${esc(grade.name.split(' ')[0])} ${item.purity.toFixed(1)}%</span>`);
  if (item.chilled) tags.push(`<span class="tag teal">冰镇 +20%</span>`);
  if (item.agedLevel > 0) tags.push(`<span class="tag amber">陈酿 Lv.${item.agedLevel}</span>`);
  if (item.isFake && item.inspected?.serial) tags.push(`<span class="tag crimson">假货</span>`);
  if (item.isDamaged && item.inspected?.magnifier) tags.push(`<span class="tag crimson">破损</span>`);
  if (item.isContraband) tags.push(`<span class="tag crimson">违禁品</span>`);
  else if (item.heat > 0) tags.push(`<span class="tag crimson">赃物热度 ${item.heat}%</span>`);
  if (item.originNpc === 'dr_jackson') tags.push(`<span class="tag">杰克逊货源</span>`);

  const canStock = state.phase === 'SETUP' || state.phase === 'CLOSE';
  const hasSmugglerBay = state.ownedMachines.includes('smuggler_bay');

  const btns = [];
  if (location === 'inventory') {
    if (canStock) {
      const warn = item.isContraband ? 'btn-crimson' : '';
      const label = item.isContraband ? '⚠ 摆橱窗(必被捕)' : '摆入橱窗';
      btns.push(`<button class="btn-sm ${warn}" data-action="stock" data-uid="${esc(item.uid)}">${label}</button>`);
    }
    if (hasSmugglerBay) {
      btns.push(`<button class="btn-sm btn-amber" data-action="to-bay" data-uid="${esc(item.uid)}">藏入暗格</button>`);
    }
  } else if (location === 'display') {
    btns.push(`<button class="btn-sm" data-action="unstock" data-uid="${esc(item.uid)}">撤回库存</button>`);
  } else if (location === 'smuggler') {
    btns.push(`<button class="btn-sm" data-action="from-bay" data-uid="${esc(item.uid)}">取出暗格</button>`);
  }
  btns.push(`<button class="btn-sm btn-teal" data-action="inspect3d" data-uid="${esc(item.uid)}">3D检视</button>`);

  return `
    <div class="${classes.join(' ')}">
      <canvas class="pixel-canvas item-sprite-canvas" width="44" height="44" data-item-uid="${esc(item.uid)}"></canvas>
      <div>
        <div class="item-name-row">
          <span class="item-name">${esc(item.name)}</span>
          <span class="item-val">~${val} Cr</span>
        </div>
        <div class="tag-row">${tags.join('') || '<span class="tag">常规货品</span>'}</div>
        <div class="item-actions">${btns.join('')}</div>
      </div>
    </div>
  `;
}

function renderLeftBay(state, rules) {
  const maxDisplay = rules.DISPLAY_BASE_SLOTS + (state.ownedMachines.includes('mirage_projector') ? 2 : 0);
  const items = ui.leftTab === 'inventory'
    ? state.inventory
    : (ui.leftTab === 'display' ? state.displayCase : state.smugglerBay);

  const listHtml = items.length > 0
    ? items.map(it => renderItemCard(it, ui.leftTab, state, rules)).join('')
    : `<div class="muted-note" style="padding:18px 6px;text-align:center;">${
      ui.leftTab === 'smuggler' && !state.ownedMachines.includes('smuggler_bay')
        ? '尚未解锁走私者暗格（请在右侧「设备工坊」购入 280 Cr）'
        : '当前仓位空空如也'
    }</div>`;

  const neonHtml = Object.values(ITEM_CATEGORIES).map(cat => {
    const active = state.activeNeonSign === cat.id ? 'active' : '';
    const disabled = state.phase !== 'SETUP' ? 'disabled' : '';
    return `<button class="neon-btn ${active}" data-neon="${cat.id}" ${disabled}>${esc(cat.neonLabel)}</button>`;
  }).join('');

  return `
    <section class="chassis-panel">
      <div class="panel-header">
        <span class="panel-title">货仓 · 橱窗 · 走私暗格</span>
        <span class="brand-sub">${state.inventory.length}/${rules.INVENTORY_MAX_SLOTS}</span>
      </div>
      <div class="tab-bar">
        <button class="tab-btn ${ui.leftTab === 'inventory' ? 'active' : ''}" data-left-tab="inventory">主库存 (${state.inventory.length})</button>
        <button class="tab-btn ${ui.leftTab === 'display' ? 'active' : ''}" data-left-tab="display">橱窗 (${state.displayCase.length}/${maxDisplay})</button>
        <button class="tab-btn ${ui.leftTab === 'smuggler' ? 'active' : ''}" data-left-tab="smuggler">暗格 (${state.smugglerBay.length}/6)</button>
      </div>
      <div class="panel-body">
        <div>
          <div class="toolbox-title">
            <span>霓虹招牌（决定卖家品类权重）</span>
            <span>${state.phase === 'SETUP' ? '可切换' : '开店前调整'}</span>
          </div>
          <div class="neon-grid">${neonHtml}</div>
        </div>
        <div class="item-list">${listHtml}</div>
      </div>
    </section>
  `;
}

function renderCenterStage(state, rules) {
  let stageHtml = '';

  if (state.phase === 'GAME_OVER' || state.phase === 'VICTORY_PHASE2') {
    const endDef = ENDINGS[state.endingId] || (state.endingId?.startsWith('faction_collapse') ? ENDINGS.faction_collapse : ENDINGS.eviction_rent);
    const isWin = state.phase === 'VICTORY_PHASE2';
    stageHtml = `
      <div class="phase-cta-card" style="border-color:${isWin ? 'var(--teal)' : 'var(--crimson)'}">
        <h2 style="color:${isWin ? 'var(--teal)' : '#ff8475'};font-size:20px;">${esc(endDef.title)}</h2>
        <p>${esc(endDef.desc)}</p>
        <div class="nightly-slip">
          <div>存活天数：第 ${state.day} 天 · 最终资金：${state.credits} Cr</div>
          <div>总成交：${state.stats.totalDeals} 笔 · 识破假货：${state.stats.fakesSpotted} 次 · 举报通缉犯：${state.stats.wantedReported} 人 · 清除改造人：${state.stats.augsNeutralized} 次</div>
        </div>
        <div class="haggle-row">
          <button class="btn-amber" id="btn-end-new">开启新的一局</button>
          <button id="btn-end-export">导出本局 REA 回放轨迹 JSON</button>
        </div>
      </div>
    `;
  } else if (state.phase === 'SETUP') {
    const reportHtml = state.nightlyReport.length > 0
      ? `<div class="nightly-slip"><strong>昨夜结算简报：</strong>${state.nightlyReport.map(l => `<div>${esc(l)}</div>`).join('')}</div>`
      : '';
    stageHtml = `
      ${reportHtml}
      <div class="phase-cta-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div>
            <h2 style="font-size:17px;color:var(--amber);">第 ${state.day} 天 · 开店前准备</h2>
            <p class="muted-note">在左侧摆好「橱窗展示柜」（吸引高价买家）和「霓虹招牌」（吸引对应卖家），注意严禁将违禁品摆入橱窗！</p>
          </div>
          <button class="btn-amber" id="btn-open-shutter" style="padding:10px 18px;font-size:14px;">升起卷闸门开始营业 (Space)</button>
        </div>
        ${state.scavengedLastNight ? '<div class="tag crimson" style="align-self:flex-start;">昨夜外出拾荒：今日客流量 -2</div>' : ''}
        ${!state.hasBusinessPermit && state.day >= 4 ? '<div class="tag amber" style="align-self:flex-start;">提示：第 5 天起安保部严查营业执照（请在右侧工坊 220 Cr 办理）</div>' : ''}
      </div>
    `;
  } else if (state.phase === 'CLOSE') {
    stageHtml = `
      <div class="phase-cta-card" style="border-color:var(--teal);">
        <h2 style="font-size:17px;color:var(--teal);">今日营业结束 · 打烊整理</h2>
        <p class="muted-note">建议在入夜前把违禁品和高热赃物移入「走私者暗格」，并确认明晚电费与房租储备。</p>
        <div class="haggle-row">
          <button class="btn-teal" id="btn-start-night" style="padding:10px 18px;">落闸打烊 · 进入夜间环节 (Space)</button>
        </div>
      </div>
    `;
  } else if (state.phase === 'NIGHT') {
    const activeMachines = state.ownedMachines.filter(id => MACHINES[id]?.energyPerNight > 0 || id === 'recharger').length;
    const estPowerBill = state.ownedMachines.includes('power_hijack')
      ? 0
      : rules.NIGHTLY_POWER_BASE_BILL + activeMachines * rules.POWER_PER_MACHINE_SURCHARGE + (state.activeEvent?.extraPowerBill ?? 0);
    const daysToRent = rules.RENT_CYCLE_DAYS - ((state.day - 1) % rules.RENT_CYCLE_DAYS);
    const isRentNight = state.day % rules.RENT_CYCLE_DAYS === 0;
    const hasProtection = state.ownedMachines.includes('alarm') || state.insuranceDays > 0 || state.factions.cartel >= 60;

    stageHtml = `
      <div class="phase-cta-card" style="border-color:var(--teal);">
        <h2 style="font-size:17px;color:var(--teal);">第 ${state.day} 天 · 夜间抉择</h2>
        <div class="nightly-slip">
          <div>今晚预计电费：<strong>${estPowerBill} Cr</strong> ${state.ownedMachines.includes('power_hijack') ? '（偷电旁路免单，案值 +4）' : ''}</div>
          <div>赃物热度降温：所有持货每晚固定 <strong>-18 点</strong> · 电池电量：<strong>${state.batteryEnergy}/${state.batteryCells * 100}</strong></div>
          <div>防盗状态：${hasProtection ? '<span style="color:var(--teal)">已受警报/保险保护</span>' : `<span style="color:#ff8475">⚠ 无保护（连续第 ${state.uninsuredStreak + 1} 晚，有入室盗窃风险！）</span>`}</div>
          <div>${isRentNight ? `<strong style="color:#ff8475">🏠 今晚将扣除第 ${state.day} 天房租：${state.boughtOut ? '已买断 (0 Cr)' : `${state.rentAmount} Cr`}！</strong>` : `距离下次交租还剩 ${daysToRent - 1} 天（${state.rentAmount} Cr）`}</div>
        </div>
        <div class="haggle-row">
          <button class="btn-teal" id="btn-night-sleep" style="flex:1;padding:11px;">安心入睡（运行设备 + 赃物降温）</button>
          <button class="btn-amber" id="btn-night-scavenge" style="flex:1;padding:11px;">前往垃圾场拾荒（获 3 件废料/暗货，明日客流 -2）</button>
        </div>
      </div>
    `;
  } else if (state.phase === 'OPEN' && state.queue.length > 0) {
    const cust = state.queue[0];
    const activeItem = getActiveItem(state);
    const isInspection = cust.role === 'inspector' || cust.role === 'fake_cop';
    const pips = Array.from({ length: cust.maxPatience || 3 }, (_, i) => {
      const filled = i < (cust.patience ?? 3);
      const cls = filled ? ((cust.patience <= 1) ? 'low' : 'filled') : '';
      return `<span class="patience-pip ${cls}"></span>`;
    }).join('');

    let slipHtml = '';
    if (activeItem) {
      const ins = activeItem.inspected || {};
      const fairRef = computeItemValue(activeItem, state, rules, { ignoreFake: !ins.serial });
      const grade = activeItem.isWater ? getWaterGrade(activeItem.purity, rules) : null;
      slipHtml = `
        <div class="inspection-slip">
          <canvas class="pixel-canvas item-sprite-canvas" width="56" height="56" data-item-uid="${esc(activeItem.uid)}"></canvas>
          <div>
            <div class="slip-title">
              <span>${esc(activeItem.name)}</span>
              <span>参考估价: ~${fairRef} Cr</span>
            </div>
            <div class="slip-grid">
              <div>[1] 封条/品相：${ins.magnifier ? (activeItem.isDamaged ? '<span class="slip-bad">破损 (-35%)</span>' : '<span class="slip-ok">完好</span>') : '<span class="slip-unknown">未检</span>'}</div>
              <div>[2] 序列真伪：${ins.serial ? (activeItem.isFake ? '<span class="slip-bad">伪造假货!</span>' : '<span class="slip-ok">正品校验</span>') : '<span class="slip-unknown">未检</span>'}</div>
              <div>[3] 纯度/酒龄：${ins.purity ? (grade ? `<span class="slip-ok">${activeItem.purity.toFixed(1)}% ${esc(grade.name.split(' ')[0])}</span>` : (activeItem.isWine ? `<span class="slip-ok">陈酿 Lv.${activeItem.agedLevel}</span>` : '<span>非液体</span>')) : '<span class="slip-unknown">未检</span>'}</div>
              <div>[4] 赃物/违禁：${ins.contraband ? (activeItem.isContraband ? '<span class="slip-bad">☢ 违禁品!</span>' : (activeItem.heat > 0 ? `<span class="slip-bad">🔥 赃物 ${activeItem.heat}%</span>` : '<span class="slip-ok">干净来源</span>')) : '<span class="slip-unknown">未检</span>'}</div>
            </div>
          </div>
        </div>
      `;
    }

    let actionPanelHtml = '';
    if (isInspection) {
      actionPanelHtml = `
        <div class="haggle-console" style="border-color:var(--crimson);">
          <div style="font-weight:700;color:#ff8e80;">🚨 治安盘查事件（明面库存与橱窗将被搜查，暗格物品安全）</div>
          <div class="haggle-row">
            <button class="btn-teal" id="btn-inspect-comply">配合搜查</button>
            <button class="btn-amber" id="btn-inspect-bribe">塞钱贿赂 (${cust.bribeCost} Cr)</button>
            <button class="btn-crimson" id="btn-call-sec-inline">呼叫真安保 (6)</button>
          </div>
        </div>
      `;
    } else {
      const offer = ui.offerDraft ?? cust.currentOffer ?? 50;
      const minSlider = Math.max(5, Math.round((cust.currentOffer || 50) * 0.35));
      const maxSlider = Math.max(minSlider + 40, Math.round((cust.currentOffer || 50) * 1.9));
      const dirLabel = cust.intent === 'sell_to_player'
        ? `顾客卖货 · 对方开价 <strong style="color:var(--amber)">${cust.currentOffer} Cr</strong>（你出价压低收货）`
        : `顾客求购 · 对方出价 <strong style="color:var(--teal)">${cust.currentOffer} Cr</strong>（你加价高卖）`;
      const refVal = activeItem ? computeItemValue(activeItem, state, rules, { ignoreFake: !activeItem.inspected?.serial }) : cust.currentOffer;

      actionPanelHtml = `
        <div class="haggle-console">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
            <span style="font-size:13px;">${dirLabel}</span>
            <span class="brand-sub">双向议价 · 回合 ${cust.rounds || 0}</span>
          </div>
          <div class="haggle-row">
            <input type="number" class="price-input" id="offer-input" min="1" value="${offer}" />
            <input type="range" class="price-slider" id="offer-slider" min="${minSlider}" max="${maxSlider}" value="${Math.min(maxSlider, Math.max(minSlider, offer))}" />
            <button class="btn-amber" id="btn-submit-offer">提交报价 (Enter)</button>
          </div>
          <div class="haggle-row">
            <button class="btn-sm" data-quick-price="${Math.max(5, Math.round(refVal * 0.65))}">狠压 -35%</button>
            <button class="btn-sm" data-quick-price="${Math.max(5, Math.round(refVal * 0.85))}">小砍 -15%</button>
            <button class="btn-sm" data-quick-price="${refVal}">公允 ${refVal}</button>
            <button class="btn-sm" data-quick-price="${Math.round(refVal * 1.15)}">加价 +15%</button>
            <button class="btn-sm" data-quick-price="${Math.round(refVal * 1.32)}">溢价 +32%</button>
            <button class="btn-sm btn-teal" id="btn-accept-offer" style="margin-left:auto;">按 ${cust.currentOffer} Cr 直接成交</button>
            <button class="btn-sm" id="btn-reject-cust">婉拒离开</button>
          </div>
        </div>
      `;
    }

    stageHtml = `
      <div class="counter-stage">
        <div class="portrait-frame">
          <canvas id="portrait-canvas" class="pixel-canvas portrait-canvas" width="128" height="128"></canvas>
          <div style="font-weight:700;font-size:13px;text-align:center;">${esc(cust.name)}</div>
          <div class="tag-row" style="justify-content:center;">
            <span class="tag">${esc(FACTIONS[cust.faction]?.name || cust.faction)}</span>
            <span class="tag amber">队列余 ${state.queue.length}</span>
          </div>
          <div style="width:100%;">
            <div class="brand-sub" style="margin-bottom:3px;">耐心槽 (${cust.patience}/${cust.maxPatience})</div>
            <div class="patience-bar">${pips}</div>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:9px;">
          <div class="dialogue-box">
            <div>「${esc(cust.dialogue)}」</div>
            <div class="visual-cue">目视特征：${esc(cust.visualCue || '未见异常')} ${cust.augScanned ? (cust.isAug ? '【义体扫描确认：失控 AUG！】' : '【义体扫描确认：正常人类】') : ''}</div>
          </div>
          ${slipHtml}
          ${actionPanelHtml}
        </div>
      </div>
    `;
  }

  // 9-slot Toolbox Dock
  const isOpen = state.phase === 'OPEN' && state.queue.length > 0;
  const toolsHtml = TOOLS.map(t => {
    let disabled = !isOpen;
    let extraClass = '';
    if (t.id === 'aug_scanner' && !state.ownedMachines.includes('aug_scanner')) disabled = true;
    if (t.id === 'auto_scanner' && !state.ownedMachines.includes('auto_scanner')) disabled = true;
    if (t.id === 'smuggler_hide') disabled = !(state.ownedMachines.includes('smuggler_bay') && state.inventory.length > 0);
    if (t.id === 'call_security' || t.id === 'defense_gun') extraClass = 'btn-crimson';
    if (t.id === 'auto_scanner') extraClass = 'btn-teal';
    return `
      <button class="tool-btn ${extraClass}" data-tool="${t.id}" ${disabled ? 'disabled' : ''}>
        <div class="tool-btn-head">
          <span>${esc(t.name)}</span>
          <span class="tool-key">${t.key}</span>
        </div>
        <span class="tool-desc">${esc(t.desc)}</span>
      </button>
    `;
  }).join('');

  // Resolve currently displayed 3D model
  const activeTradeItem = state.phase === 'OPEN' ? getActiveItem(state) : null;
  const allOwned = [...state.inventory, ...state.displayCase, ...state.smugglerBay];
  const pinnedItem = ui.pinned3dItemUid ? allOwned.find(it => it.uid === ui.pinned3dItemUid) : null;
  const displayItem3d = ui.manualShowcaseOverride ? null : (pinnedItem || activeTradeItem || null);
  const current3dModel = displayItem3d
    ? resolveModelForItem(displayItem3d)
    : (SCULTA_SHOWCASE_MODELS.find(m => m.id === ui.selected3dModelId) || SCULTA_SHOWCASE_MODELS[0]);

  const showcaseChips = SCULTA_SHOWCASE_MODELS.map(m => {
    const isAct = current3dModel.id === m.id && !displayItem3d;
    return `<button class="btn-sm ${isAct ? 'btn-amber' : ''}" data-pick-3d="${m.id}">${esc(m.label)}</button>`;
  }).join('');

  const workbench3dHtml = `
    <div class="workbench-3d-shell">
      <div class="workbench-3d-bar">
        <span class="panel-title" style="font-size:12px;">3D 激光检视转盘 (Three.js + Sculta GLB)</span>
        <div class="workbench-3d-chips">${showcaseChips}</div>
      </div>
      <div class="workbench-3d-stage" id="workbench-3d-stage">
        <div id="workbench-3d-mount" style="width:100%;height:100%;"></div>
        <div class="workbench-3d-hud">
          <span class="workbench-3d-badge">${esc(displayItem3d ? `检视中：${displayItem3d.name} (${current3dModel.label})` : `Sculta GLB · ${current3dModel.label} (${current3dModel.tag})`)} · 拖拽360° / 滚轮缩放</span>
          <div class="workbench-3d-controls">
            <button id="btn-3d-rotate" class="${ui.autoRotate3d ? 'active' : ''}">旋转</button>
            <button id="btn-3d-wire" class="${ui.wireframe3d ? 'active' : ''}">X-Ray</button>
            <button id="btn-3d-scan">激光扫</button>
            <button id="btn-3d-reset">复位</button>
          </div>
        </div>
      </div>
    </div>
  `;

  return `
    <section class="chassis-panel">
      <div class="backdrop-wrap">
        <canvas id="backdrop-canvas" class="backdrop-canvas" width="640" height="62"></canvas>
      </div>
      <div class="panel-body">
        ${stageHtml}
        ${workbench3dHtml}
        <div class="toolbox-dock">
          <div class="toolbox-title">
            <span>柜台工具箱（支持键盘快捷键 1~9）</span>
            <span>电池电量：${state.batteryEnergy}/${state.batteryCells * 100}</span>
          </div>
          <div class="toolbox-grid">${toolsHtml}</div>
        </div>
      </div>
    </section>
  `;
}

function renderRightBay(state, rules) {
  let body = '';
  if (ui.rightTab === 'machines') {
    const machineCards = Object.values(MACHINES).map(m => {
      const owned = state.ownedMachines.includes(m.id);
      const price = m.id === 'furnace' && state.day > 6 ? 400 : m.cost;
      const vendorTag = m.vendor === 'dr_jackson' ? '<span class="tag teal">杰克逊博士</span>' : '<span class="tag crimson">乔·怀尔德暗网</span>';
      return `
        <div class="machine-card ${owned ? 'owned' : ''}">
          <div class="item-name-row">
            <span class="item-name">${esc(m.name)}</span>
            <span class="item-val">${owned ? '已安装' : `${price} Cr`}</span>
          </div>
          <div class="tag-row">
            ${vendorTag}
            <span class="tag">${m.energyPerNight > 0 ? `耗电 ${m.energyPerNight}/晚` : (m.energyPerUse ? `耗电 ${m.energyPerUse}/次` : '零电池消耗')}</span>
          </div>
          <div class="muted-note">${esc(m.desc)}</div>
          ${owned ? '' : `<button class="btn-sm btn-amber" style="align-self:flex-start;margin-top:4px;" data-buy-machine="${m.id}" ${state.credits < price ? 'disabled' : ''}>购买安装 (${price} Cr)</button>`}
        </div>
      `;
    }).join('');

    body = `
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        <button class="btn-sm btn-teal" id="btn-buy-permit" ${state.hasBusinessPermit || state.credits < rules.PERMIT_COST ? 'disabled' : ''}>${state.hasBusinessPermit ? '✓ 已有营业执照' : `办营业执照 (${rules.PERMIT_COST} Cr)`}</button>
        <button class="btn-sm btn-amber" id="btn-buy-cell" ${state.credits < rules.BATTERY_CELL_COST ? 'disabled' : ''}>+能量电池 (${rules.BATTERY_CELL_COST} Cr)</button>
        <button class="btn-sm" id="btn-buy-ins" ${state.credits < rules.INSURANCE_DAILY_COST * 3 ? 'disabled' : ''}>买3天保险 (${rules.INSURANCE_DAILY_COST * 3} Cr · 余${state.insuranceDays}天)</button>
      </div>
      <div class="item-list">${machineCards}</div>
    `;
  } else if (ui.rightTab === 'factions') {
    const fCards = Object.values(FACTIONS).map(f => {
      const val = state.factions[f.id] ?? 0;
      const pct = ((val + 100) / 200) * 100;
      return `
        <div class="faction-card">
          <div class="item-name-row">
            <span class="item-name" style="color:${f.color}">${esc(f.name)}</span>
            <span class="item-val" style="color:${val < -40 ? '#ff6e5c' : (val >= 60 ? 'var(--teal)' : 'var(--text-main)')}">${val > 0 ? `+${val}` : val} / 100</span>
          </div>
          <div class="faction-meter">
            <div class="faction-fill" style="left:0;width:${pct}%;background:${val < 0 ? 'var(--crimson)' : f.color};"></div>
          </div>
          <div class="muted-note" style="font-size:11px;">+60 特权：${esc(f.perk60)} ${f.fatalAtNeg100 ? '· (-100 必死)' : ''}</div>
        </div>
      `;
    }).join('');

    const wCards = WANTED_LIST.map(w => {
      const caught = state.capturedWantedIds.includes(w.id);
      return `
        <div class="wanted-card" style="opacity:${caught ? 0.5 : 1}">
          <div class="item-name-row">
            <span class="item-name">${esc(w.name)} ${caught ? '(已落网)' : ''}</span>
            <span class="item-val">${w.bounty} Cr</span>
          </div>
          <div class="tag-row">
            <span class="tag amber">化名：${esc(w.alias)}</span>
            <span class="tag crimson">特征：${esc(w.visualCue)}</span>
          </div>
          <div class="muted-note" style="font-size:11px;">${esc(w.desc)}</div>
        </div>
      `;
    }).join('');

    body = `
      <div class="item-list">
        ${fCards}
        <div class="panel-title" style="margin-top:8px;">安保部通缉令（对照柜台目视特征按 6 举报）</div>
        ${wCards}
      </div>
    `;
  } else if (ui.rightTab === 'buyout') {
    const targetCost = state.mortgageRemaining > 0 ? state.mortgageRemaining : state.deedPrice;
    const pct = Math.min(100, Math.round((state.credits / Math.max(1, targetCost)) * 100));
    body = `
      <div class="machine-card">
        <div class="panel-title">一阶段目标：店铺永久产权买断</div>
        <div class="muted-note">
          当前地契全款：<strong>${state.deedPrice} Cr</strong>（第 50 天后每日涨价 +50 Cr，上限 17,000 Cr）。
        </div>
        <div class="faction-meter" style="height:10px;margin:4px 0;">
          <div class="faction-fill" style="left:0;width:${state.boughtOut ? 100 : pct}%;background:var(--amber);"></div>
        </div>
        <div class="brand-sub">${state.boughtOut ? '✓ 已拥有永久产权！每周免房租！' : `当前现金进度：${state.credits} / ${targetCost} Cr (${pct}%)`}</div>
        ${!state.boughtOut ? `
          <div class="haggle-row" style="margin-top:6px;">
            <button class="btn-amber" id="btn-pay-buyout" ${state.credits < targetCost ? 'disabled' : ''}>${state.mortgageRemaining > 0 ? `一次还清按揭 (${targetCost} Cr)` : `全款买断地契 (${state.deedPrice} Cr)`}</button>
            ${state.mortgageRemaining === 0 ? `<button class="btn-sm" id="btn-take-mortgage">签高利贷按揭 (分5周还)</button>` : `<span class="tag crimson">每周按揭：${state.mortgageWeekly} Cr</span>`}
          </div>
        ` : ''}
      </div>
      <div class="machine-card" style="margin-top:8px;border-color:${state.boughtOut ? 'var(--teal)' : 'var(--border-steel)'};">
        <div class="panel-title" style="color:var(--teal);">二阶段终局：空间站地下交易所控盘</div>
        <div class="muted-note">买断店铺后解锁：向地下交易所注资争夺定价权，达到 100% 时根据最高派系声望触发 3 种空间站真结局！</div>
        <div class="faction-meter" style="height:10px;margin:4px 0;">
          <div class="faction-fill" style="left:0;width:${state.phase2Control}%;background:var(--teal);"></div>
        </div>
        <div class="brand-sub">当前控盘进度：${state.phase2Control}% / 100%</div>
        <div class="haggle-row" style="margin-top:6px;">
          <button class="btn-sm btn-teal" data-phase2="blackMarket" ${!state.boughtOut || state.credits < 800 ? 'disabled' : ''}>黑市注资 (+25% / 800 Cr)</button>
          <button class="btn-sm" data-phase2="security" ${!state.boughtOut || state.credits < 800 ? 'disabled' : ''}>安保特许 (+25% / 800 Cr)</button>
          <button class="btn-sm btn-crimson" data-phase2="revolution" ${!state.boughtOut || state.credits < 800 ? 'disabled' : ''}>反抗军资助 (+25% / 800 Cr)</button>
        </div>
      </div>
    `;
  } else {
    body = `
      <div class="log-feed">
        ${state.logs.map(line => `<div class="log-entry">${esc(line)}</div>`).join('')}
      </div>
    `;
  }

  return `
    <section class="chassis-panel">
      <div class="panel-header">
        <span class="panel-title">空间站运营终端</span>
        <span class="brand-sub">SEED #${session.seed}</span>
      </div>
      <div class="tab-bar">
        <button class="tab-btn ${ui.rightTab === 'machines' ? 'active' : ''}" data-right-tab="machines">工坊</button>
        <button class="tab-btn ${ui.rightTab === 'factions' ? 'active' : ''}" data-right-tab="factions">派系/通缉</button>
        <button class="tab-btn ${ui.rightTab === 'buyout' ? 'active' : ''}" data-right-tab="buyout">买断/终局</button>
        <button class="tab-btn ${ui.rightTab === 'logs' ? 'active' : ''}" data-right-tab="logs">日志</button>
      </div>
      <div class="panel-body">${body}</div>
    </section>
  `;
}

function renderModal() {
  if (!ui.modal) return '';

  if (ui.modal === 'start') {
    const slots = [1, 2, 3].map(readSlotSummary).filter(Boolean);
    const scenCards = Object.values(SCENARIOS).map(sc => `
      <button class="choice-card ${ui.setupScenario === sc.id ? 'selected' : ''}" data-pick-scenario="${sc.id}">
        <div class="item-name-row">
          <span class="item-name">${esc(sc.name)}</span>
          <span class="item-val">${sc.credits} Cr</span>
        </div>
        <div class="muted-note" style="font-size:11px;">${esc(sc.desc)}</div>
        <div class="tag teal" style="align-self:flex-start;">${esc(sc.perkLabel)}</div>
      </button>
    `).join('');

    const diffCards = Object.values(DIFFICULTIES).map(d => `
      <button class="choice-card ${ui.setupDifficulty === d.id ? 'selected' : ''}" data-pick-diff="${d.id}">
        <span class="item-name">${esc(d.name)}</span>
        <span class="muted-note" style="font-size:11px;">${esc(d.desc)}</span>
      </button>
    `).join('');

    return `
      <div class="overlay-backdrop">
        <div class="modal-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <h1 style="font-size:22px;color:var(--amber);letter-spacing:0.04em;">深空当铺：可能是偷的 · REA Edition</h1>
              <div class="muted-note">纯确定性 REA 引擎 + GAME.md 行为规约 + 实时自动存档 + 赛博工业像素风</div>
            </div>
            ${session ? '<button id="btn-close-modal">返回当前店铺</button>' : ''}
          </div>
          ${slots.length > 0 ? `
            <div class="nightly-slip">
              <strong>快速继续实时存档：</strong>
              <div class="haggle-row" style="margin-top:4px;">
                ${slots.map(s => `<button class="btn-teal btn-sm" data-load-slot="${s.slot}">继续槽位 #${s.slot} · 第${s.day}天 · ${s.credits} Cr (${esc(SCENARIOS[s.scenarioId]?.name.split(' ')[0] || s.scenarioId)})</button>`).join('')}
              </div>
            </div>
          ` : ''}
          <div>
            <div class="panel-title" style="margin-bottom:6px;">1. 选择开局身份（5 大流派）</div>
            <div class="scenario-grid">${scenCards}</div>
          </div>
          <div>
            <div class="panel-title" style="margin-bottom:6px;">2. 选择空间站经济难度</div>
            <div class="scenario-grid">${diffCards}</div>
          </div>
          <div class="haggle-row" style="justify-content:space-between;border-top:1px solid var(--border-steel);padding-top:12px;">
            <label class="muted-note">REA 确定性随机种子：
              <input id="seed-input" type="number" class="price-input" style="width:130px;font-size:13px;" value="${ui.setupSeed}" />
            </label>
            <button class="btn-amber" id="btn-launch-game" style="padding:10px 22px;font-size:14px;">启动空间站当铺 →</button>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.modal === 'saves') {
    const slotCards = [1, 2, 3].map(n => {
      const s = readSlotSummary(n);
      const isCur = ui.slot === n;
      return `
        <div class="machine-card ${isCur ? 'owned' : ''}">
          <div class="item-name-row">
            <span class="item-name">存档槽位 #${n} ${isCur ? '(当前自动存档槽)' : ''}</span>
            <span class="brand-sub">${s ? `第 ${s.day} 天 · ${s.credits} Cr` : '空槽位'}</span>
          </div>
          <div class="haggle-row">
            <button class="btn-sm btn-amber" data-switch-slot="${n}">切换至此槽位并保存</button>
            ${s ? `<button class="btn-sm btn-teal" data-load-slot="${n}">读取此存档</button>` : ''}
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="overlay-backdrop">
        <div class="modal-card" style="max-width:600px;">
          <div class="item-name-row">
            <h2 class="panel-title" style="font-size:16px;">实时存读档 & REA 回放轨迹导出</h2>
            <button id="btn-close-modal">关闭</button>
          </div>
          <p class="muted-note">告别「只能睡前存档」痛点：每笔交易、工具查验与物品移动均已实时自动写入本地存档。你还可以导出当前整局的确定性 REA Tape JSON 交给 <code>npm run rea:verify</code> 验证。</p>
          ${slotCards}
          <div class="haggle-row" style="margin-top:6px;">
            <button class="btn-teal" id="btn-export-rea">导出本局 REA 确定性回放 JSON</button>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.modal === 'tuner') {
    const r = buildRules(session?.state?.ruleOverrides || {});
    return `
      <div class="overlay-backdrop">
        <div class="modal-card" style="max-width:560px;">
          <div class="item-name-row">
            <h2 class="panel-title" style="font-size:16px;">制作组经济调优台 (Mod Console)</h2>
            <button id="btn-close-modal">关闭</button>
          </div>
          <p class="muted-note">实时热调核心规则常量，改动将自动记录进确定性 Action 序列中以便平衡性回测。</p>
          <div class="machine-card">
            <label class="item-name-row"><span>赃物每晚降温点数 (原版 18)</span><input id="tune-heat" type="number" class="price-input" value="${r.HEAT_COOLING_PER_NIGHT}" /></label>
            <label class="item-name-row"><span>经济利润倍率 (默认 1.0)</span><input id="tune-profit" type="number" step="0.1" class="price-input" value="${r.ECONOMY_PROFIT_MULT}" /></label>
            <label class="item-name-row"><span>每日客流额外增减 (默认 0)</span><input id="tune-cust" type="number" class="price-input" value="${r.CUSTOMER_COUNT_BONUS}" /></label>
            <label class="item-name-row"><span>冷藏柜饮品溢价 (原版 1.2)</span><input id="tune-fridge" type="number" step="0.05" class="price-input" value="${r.FRIDGE_DRINK_BONUS}" /></label>
          </div>
          <div class="haggle-row">
            <button class="btn-amber" id="btn-apply-tuner">应用参数至本局</button>
          </div>
        </div>
      </div>
    `;
  }

  return '';
}

function paintAllCanvases() {
  if (!session) return;
  const state = session.state;
  const rules = buildRules(state.ruleOverrides || {});

  drawCounterBackdrop(document.getElementById('backdrop-canvas'), state, ui.animTick);

  const portraitCanvas = document.getElementById('portrait-canvas');
  if (portraitCanvas && state.phase === 'OPEN' && state.queue.length > 0) {
    drawCustomerPortrait(portraitCanvas, state.queue[0], ui.animTick);
  }

  // Paint all visible item sprites
  const allItems = new Map();
  for (const it of [...state.inventory, ...state.displayCase, ...state.smugglerBay]) {
    allItems.set(it.uid, it);
  }
  const active = getActiveItem(state);
  if (active) allItems.set(active.uid, active);

  document.querySelectorAll('canvas.item-sprite-canvas').forEach(cv => {
    const uid = cv.getAttribute('data-item-uid');
    const item = allItems.get(uid);
    if (item) drawItemSprite(cv, item, rules);
  });

  // Mount persistent Three.js 3D workbench and sync current GLB model + diagnostic overlays
  const mount3d = document.getElementById('workbench-3d-mount');
  if (mount3d) {
    workbench3d.mount(mount3d);
    const activeTradeItem = state.phase === 'OPEN' ? getActiveItem(state) : null;
    const pinnedItem = ui.pinned3dItemUid ? allItems.get(ui.pinned3dItemUid) : null;
    const displayItem3d = ui.manualShowcaseOverride ? null : (pinnedItem || activeTradeItem || null);
    const targetModel = displayItem3d
      ? resolveModelForItem(displayItem3d)
      : (SCULTA_SHOWCASE_MODELS.find(m => m.id === ui.selected3dModelId) || SCULTA_SHOWCASE_MODELS[0]);
    workbench3d.setAutoRotate(ui.autoRotate3d);
    workbench3d.setWireframe(ui.wireframe3d);
    workbench3d.setModel(targetModel, displayItem3d);
  }
}

function bindEvents() {
  const root = document.getElementById('app');

  root.querySelectorAll('[data-left-tab]').forEach(btn => {
    btn.onclick = () => { ui.leftTab = btn.dataset.leftTab; sfx.click(); render(); };
  });
  root.querySelectorAll('[data-right-tab]').forEach(btn => {
    btn.onclick = () => { ui.rightTab = btn.dataset.rightTab; sfx.click(); render(); };
  });

  root.querySelectorAll('[data-action="stock"]').forEach(btn => {
    btn.onclick = () => dispatch({ type: 'STOCK_DISPLAY', itemUid: btn.dataset.uid });
  });
  root.querySelectorAll('[data-action="unstock"]').forEach(btn => {
    btn.onclick = () => dispatch({ type: 'UNSTOCK_DISPLAY', itemUid: btn.dataset.uid });
  });
  root.querySelectorAll('[data-action="to-bay"]').forEach(btn => {
    btn.onclick = () => dispatch({ type: 'MOVE_TO_SMUGGLER_BAY', itemUid: btn.dataset.uid });
  });
  root.querySelectorAll('[data-action="from-bay"]').forEach(btn => {
    btn.onclick = () => dispatch({ type: 'REMOVE_FROM_SMUGGLER_BAY', itemUid: btn.dataset.uid });
  });
  root.querySelectorAll('[data-action="inspect3d"]').forEach(btn => {
    btn.onclick = () => {
      ui.manualShowcaseOverride = false;
      ui.pinned3dItemUid = btn.dataset.uid;
      sfx.scan();
      render();
      const st = session.state;
      const found = [...st.inventory, ...st.displayCase, ...st.smugglerBay].find(it => it.uid === btn.dataset.uid);
      if (found) workbench3d.triggerScan('serial', found);
    };
  });

  // 3D Workbench HUD Controls
  root.querySelectorAll('[data-pick-3d]').forEach(btn => {
    btn.onclick = () => {
      ui.pinned3dItemUid = null;
      ui.manualShowcaseOverride = true;
      ui.selected3dModelId = btn.getAttribute('data-pick-3d');
      sfx.click();
      render();
      workbench3d.triggerScan('serial', null);
    };
  });
  const btn3dRot = document.getElementById('btn-3d-rotate');
  if (btn3dRot) btn3dRot.onclick = () => { ui.autoRotate3d = !ui.autoRotate3d; workbench3d.setAutoRotate(ui.autoRotate3d); sfx.click(); render(); };
  const btn3dWire = document.getElementById('btn-3d-wire');
  if (btn3dWire) btn3dWire.onclick = () => { ui.wireframe3d = !ui.wireframe3d; workbench3d.setWireframe(ui.wireframe3d); sfx.click(); render(); };
  const btn3dScan = document.getElementById('btn-3d-scan');
  if (btn3dScan) btn3dScan.onclick = () => { sfx.scan(); workbench3d.triggerScan('serial', getActiveItem(session.state)); };
  const btn3dReset = document.getElementById('btn-3d-reset');
  if (btn3dReset) btn3dReset.onclick = () => { sfx.click(); workbench3d.resetCamera(); };
  root.querySelectorAll('[data-neon]').forEach(btn => {
    btn.onclick = () => dispatch({ type: 'TOGGLE_NEON_SIGN', category: btn.dataset.neon });
  });

  // Phase buttons
  const openBtn = document.getElementById('btn-open-shutter');
  if (openBtn) openBtn.onclick = () => dispatch({ type: 'OPEN_SHUTTER' });
  const nightBtn = document.getElementById('btn-start-night');
  if (nightBtn) nightBtn.onclick = () => dispatch({ type: 'START_NIGHT' });
  const sleepBtn = document.getElementById('btn-night-sleep');
  if (sleepBtn) sleepBtn.onclick = () => dispatch({ type: 'END_NIGHT', choice: 'sleep' });
  const scavBtn = document.getElementById('btn-night-scavenge');
  if (scavBtn) scavBtn.onclick = () => dispatch({ type: 'END_NIGHT', choice: 'scavenge' });

  // Haggling
  const offerInput = document.getElementById('offer-input');
  const offerSlider = document.getElementById('offer-slider');
  if (offerInput && offerSlider) {
    offerInput.oninput = () => {
      ui.offerDraft = Number(offerInput.value);
      offerSlider.value = String(ui.offerDraft);
    };
    offerSlider.oninput = () => {
      ui.offerDraft = Number(offerSlider.value);
      offerInput.value = String(ui.offerDraft);
    };
  }
  root.querySelectorAll('[data-quick-price]').forEach(btn => {
    btn.onclick = () => {
      ui.offerDraft = Number(btn.dataset.quickPrice);
      if (offerInput) offerInput.value = String(ui.offerDraft);
      if (offerSlider) offerSlider.value = String(ui.offerDraft);
      sfx.click();
    };
  });
  const submitOffer = document.getElementById('btn-submit-offer');
  if (submitOffer) {
    submitOffer.onclick = () => {
      const val = Number(offerInput?.value ?? ui.offerDraft ?? 10);
      dispatch({ type: 'HAGGLE_OFFER', price: val });
    };
  }
  const acceptBtn = document.getElementById('btn-accept-offer');
  if (acceptBtn) acceptBtn.onclick = () => dispatch({ type: 'ACCEPT_CURRENT_OFFER' });
  const rejectBtn = document.getElementById('btn-reject-cust');
  if (rejectBtn) rejectBtn.onclick = () => dispatch({ type: 'REJECT_CUSTOMER' });

  // Inspection
  const complyBtn = document.getElementById('btn-inspect-comply');
  if (complyBtn) complyBtn.onclick = () => dispatch({ type: 'RESOLVE_INSPECTION', mode: 'comply' });
  const bribeBtn = document.getElementById('btn-inspect-bribe');
  if (bribeBtn) bribeBtn.onclick = () => dispatch({ type: 'RESOLVE_INSPECTION', mode: 'bribe' });
  const callSecInline = document.getElementById('btn-call-sec-inline');
  if (callSecInline) callSecInline.onclick = () => dispatch({ type: 'CALL_SECURITY' });

  // Toolbox 1-9
  root.querySelectorAll('[data-tool]').forEach(btn => {
    btn.onclick = () => triggerToolById(btn.dataset.tool);
  });

  // Right Bay Workshop & Buyout
  root.querySelectorAll('[data-buy-machine]').forEach(btn => {
    btn.onclick = () => dispatch({ type: 'BUY_MACHINE', machineId: btn.dataset.buyMachine });
  });
  const permitBtn = document.getElementById('btn-buy-permit');
  if (permitBtn) permitBtn.onclick = () => dispatch({ type: 'BUY_PERMIT' });
  const cellBtn = document.getElementById('btn-buy-cell');
  if (cellBtn) cellBtn.onclick = () => dispatch({ type: 'BUY_ENERGY_CELL' });
  const insBtn = document.getElementById('btn-buy-ins');
  if (insBtn) insBtn.onclick = () => dispatch({ type: 'BUY_INSURANCE', days: 3 });

  const buyoutBtn = document.getElementById('btn-pay-buyout');
  if (buyoutBtn) buyoutBtn.onclick = () => dispatch({ type: 'PAY_BUYOUT' });
  const mortBtn = document.getElementById('btn-take-mortgage');
  if (mortBtn) mortBtn.onclick = () => dispatch({ type: 'TAKE_MORTGAGE' });
  root.querySelectorAll('[data-phase2]').forEach(btn => {
    btn.onclick = () => dispatch({ type: 'INVEST_PHASE2', factionId: btn.dataset.phase2 });
  });

  // Header controls
  const muteBtn = document.getElementById('btn-mute');
  if (muteBtn) muteBtn.onclick = () => { sfx.toggleMute(); render(); };
  const savesBtn = document.getElementById('btn-saves');
  if (savesBtn) savesBtn.onclick = () => { ui.modal = 'saves'; render(); };
  const tunerBtn = document.getElementById('btn-tuner');
  if (tunerBtn) tunerBtn.onclick = () => { ui.modal = 'tuner'; render(); };
  const newBtn = document.getElementById('btn-new-run');
  if (newBtn) newBtn.onclick = () => { ui.modal = 'start'; render(); };

  // End screen buttons
  const endNew = document.getElementById('btn-end-new');
  if (endNew) endNew.onclick = () => { ui.modal = 'start'; render(); };
  const endExp = document.getElementById('btn-end-export');
  if (endExp) endExp.onclick = exportReaTraceJson;

  // Modal controls
  const closeModal = document.getElementById('btn-close-modal');
  if (closeModal) closeModal.onclick = () => { ui.modal = null; render(); };

  root.querySelectorAll('[data-pick-scenario]').forEach(btn => {
    btn.onclick = () => { ui.setupScenario = btn.dataset.pickScenario; sfx.click(); render(); };
  });
  root.querySelectorAll('[data-pick-diff]').forEach(btn => {
    btn.onclick = () => { ui.setupDifficulty = btn.dataset.pickDiff; sfx.click(); render(); };
  });
  const seedIn = document.getElementById('seed-input');
  if (seedIn) seedIn.oninput = () => { ui.setupSeed = Number(seedIn.value); };
  const launchBtn = document.getElementById('btn-launch-game');
  if (launchBtn) launchBtn.onclick = () => startNewRun(ui.setupScenario, ui.setupDifficulty, ui.setupSeed);

  root.querySelectorAll('[data-load-slot]').forEach(btn => {
    btn.onclick = () => loadSlot(Number(btn.dataset.loadSlot));
  });
  root.querySelectorAll('[data-switch-slot]').forEach(btn => {
    btn.onclick = () => {
      ui.slot = Number(btn.dataset.switchSlot);
      saveCurrentSlot();
      render();
      showToast(`已切换并保存至槽位 #${ui.slot}`);
    };
  });
  const expRea = document.getElementById('btn-export-rea');
  if (expRea) expRea.onclick = exportReaTraceJson;

  const applyTuner = document.getElementById('btn-apply-tuner');
  if (applyTuner) {
    applyTuner.onclick = () => {
      dispatch({
        type: 'UPDATE_RULES',
        overrides: {
          HEAT_COOLING_PER_NIGHT: Number(document.getElementById('tune-heat').value) || 18,
          ECONOMY_PROFIT_MULT: Number(document.getElementById('tune-profit').value) || 1.0,
          CUSTOMER_COUNT_BONUS: Number(document.getElementById('tune-cust').value) || 0,
          FRIDGE_DRINK_BONUS: Number(document.getElementById('tune-fridge').value) || 1.2,
        },
      });
      ui.modal = null;
      render();
      showToast('已热更新经济与规则参数！');
    };
  }
}

function triggerToolById(toolId) {
  if (!session) return;
  const state = session.state;
  if (toolId === 'call_security') return dispatch({ type: 'CALL_SECURITY' });
  if (toolId === 'defense_gun') return dispatch({ type: 'SHOOT_AUG' });
  if (toolId === 'smuggler_hide') {
    const target = state.inventory.find(it => it.isContraband || it.heat > 0) || state.inventory[0];
    if (target) return dispatch({ type: 'MOVE_TO_SMUGGLER_BAY', itemUid: target.uid });
    return;
  }
  dispatch({ type: 'USE_TOOL', toolId });
}

function render() {
  const root = document.getElementById('app');
  if (!session) {
    root.innerHTML = renderModal();
    bindEvents();
    return;
  }

  const state = session.state;
  const rules = buildRules(state.ruleOverrides || {});
  const daysUntilRent = rules.RENT_CYCLE_DAYS - ((state.day - 1) % rules.RENT_CYCLE_DAYS);
  const phaseMap = {
    SETUP: ['开店前准备', ''],
    OPEN: ['开门营业中', 'open'],
    CLOSE: ['打烊整理', ''],
    NIGHT: ['夜间结算', 'open'],
    VICTORY_PHASE2: ['二阶段称霸', 'open'],
    GAME_OVER: ['经营终结', 'danger'],
  };
  const [phaseLabel, phaseCls] = phaseMap[state.phase] || [state.phase, ''];

  const eventBanner = state.activeEvent
    ? `<div class="event-banner"><span>📢 <strong>${esc(state.activeEvent.name)}</strong>：${esc(state.activeEvent.desc)}</span><span class="tag amber">剩余 ${state.activeEventDaysLeft} 天</span></div>`
    : '';

  root.innerHTML = `
    <div class="app-shell">
      <header class="telemetry-bar">
        <div class="brand-block">
          <div>
            <div class="brand-title">深空当铺 · PROBABLY STOLEN</div>
            <div class="brand-sub">DAY ${state.day} · ${esc(SCENARIOS[state.scenarioId]?.name || '')} · 实时存档槽 #${ui.slot}</div>
          </div>
          <span class="phase-badge ${phaseCls}">${phaseLabel}</span>
        </div>

        <div class="stat-strip">
          <div class="stat-chip">
            <span class="stat-label">可用信用点</span>
            <span class="stat-value amber">${state.credits} Cr</span>
          </div>
          <div class="stat-chip">
            <span class="stat-label">${state.boughtOut ? '店铺产权' : `距交租 (${daysUntilRent}天)`}</span>
            <span class="stat-value ${!state.boughtOut && daysUntilRent <= 2 && state.credits < state.rentAmount ? 'crimson' : ''}">${state.boughtOut ? '永久买断' : `${state.rentAmount} Cr`}</span>
          </div>
          <div class="stat-chip">
            <span class="stat-label">电池电量</span>
            <span class="stat-value teal">${state.batteryEnergy}/${state.batteryCells * 100}</span>
          </div>
          <div class="stat-chip">
            <span class="stat-label">安保案值</span>
            <span class="stat-value ${state.crimeValue >= 60 ? 'crimson' : ''}">${state.crimeValue}/100</span>
          </div>
          <div class="stat-chip">
            <span class="stat-label">买断地契</span>
            <span class="stat-value">${state.boughtOut ? `控盘 ${state.phase2Control}%` : `${state.deedPrice} Cr`}</span>
          </div>
        </div>

        <div class="header-actions">
          <button class="btn-sm" id="btn-mute">${sfx.isMuted() ? '🔇 静音' : '🔊 音效'}</button>
          <button class="btn-sm" id="btn-saves">💾 存读档/REA</button>
          <button class="btn-sm" id="btn-tuner">⚙ 调优台</button>
          <button class="btn-sm btn-amber" id="btn-new-run">新开局</button>
        </div>
      </header>

      ${eventBanner}

      <main class="workspace-grid">
        ${renderLeftBay(state, rules)}
        ${renderCenterStage(state, rules)}
        ${renderRightBay(state, rules)}
      </main>
    </div>
    ${renderModal()}
  `;

  bindEvents();
  paintAllCanvases();
}

// Global keyboard shortcuts (1-9 tools, Space phase advance, Enter submit offer)
window.addEventListener('keydown', (e) => {
  if (!session || ui.modal) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') {
    if (e.key === 'Enter' && document.activeElement?.id === 'offer-input') {
      const val = Number(document.activeElement.value);
      dispatch({ type: 'HAGGLE_OFFER', price: val });
    }
    return;
  }

  const tool = TOOLS.find(t => t.key === e.key);
  if (tool && session.state.phase === 'OPEN' && session.state.queue.length > 0) {
    e.preventDefault();
    triggerToolById(tool.id);
    return;
  }

  if (e.code === 'Space') {
    if (session.state.phase === 'SETUP') {
      e.preventDefault();
      dispatch({ type: 'OPEN_SHUTTER' });
    } else if (session.state.phase === 'CLOSE') {
      e.preventDefault();
      dispatch({ type: 'START_NIGHT' });
    }
  } else if (e.key === 'Enter' && session.state.phase === 'OPEN' && session.state.queue.length > 0) {
    const cust = session.state.queue[0];
    if (cust.role !== 'inspector' && cust.role !== 'fake_cop') {
      e.preventDefault();
      dispatch({ type: 'HAGGLE_OFFER', price: ui.offerDraft ?? cust.currentOffer });
    }
  }
});

// Subtle canvas animation loop (visual-only breathing / Aug ocular glitch / corridor stars)
setInterval(() => {
  ui.animTick += 1;
  if (session && !ui.modal) {
    const portraitCanvas = document.getElementById('portrait-canvas');
    if (portraitCanvas && session.state.phase === 'OPEN' && session.state.queue.length > 0) {
      drawCustomerPortrait(portraitCanvas, session.state.queue[0], ui.animTick);
    }
    const backdropCanvas = document.getElementById('backdrop-canvas');
    if (backdropCanvas && session.state.phase === 'OPEN') {
      drawCounterBackdrop(backdropCanvas, session.state, ui.animTick);
    }
  }
}, 140);

// Boot: show scenario start screen (with one-click resume if auto-save exists)
ui.modal = 'start';
render();

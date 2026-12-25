import {
  ITEM_TEMPLATES,
  WATER_GRADES,
  WANTED_LIST,
} from './constants.mjs';

/**
 * Resolve water purity grade from percentage (0..100).
 */
export function getWaterGrade(purity, rules) {
  const t = rules.WATER_PURITY_THRESHOLDS;
  if (purity >= t[5]) return WATER_GRADES[5]; // Pure Water >= 99.9%
  if (purity >= t[4]) return WATER_GRADES[4]; // High-Quality 99..99.9%
  if (purity >= t[3]) return WATER_GRADES[3]; // Basewater 98..99%
  if (purity >= t[2]) return WATER_GRADES[2]; // Ghostwater 96..98%
  if (purity >= t[1]) return WATER_GRADES[1]; // Rustwater 90..96%
  return WATER_GRADES[0]; // Gutterflow < 90%
}

/**
 * Compute 4-tier heat value for a stolen item based on its base value (EV-005).
 */
export function computeHeatForValue(baseValue, rules) {
  const tiers = rules.HEAT_TIERS;
  if (baseValue >= 320) return tiers[3];
  if (baseValue >= 180) return tiers[2];
  if (baseValue >= 90) return tiers[1];
  return tiers[0];
}

/**
 * Create a concrete item instance deterministically.
 */
export function createItem(templateId, nextIdFn, opts = {}, rules) {
  const tpl = ITEM_TEMPLATES[templateId];
  if (!tpl) {
    throw new Error(`Unknown item template: ${templateId}`);
  }
  const purity = tpl.isWater ? (opts.purity ?? tpl.defaultPurity ?? 98.2) : null;
  const chemPurity = tpl.isChem ? (opts.chemPurity ?? tpl.defaultChemPurity ?? 72) : null;
  const isFake = Boolean(opts.isFake);
  const isDamaged = Boolean(opts.isDamaged);
  const isStolen = Boolean(opts.isStolen);
  const isContraband = opts.isContraband ?? Boolean(tpl.isContraband);
  const heat = opts.heat ?? (isStolen ? computeHeatForValue(tpl.baseValue, rules) : 0);

  return {
    uid: `item_${nextIdFn()}`,
    templateId: tpl.id,
    name: tpl.name,
    category: tpl.category,
    sprite: tpl.sprite,
    model3d: tpl.model3d || 'energy_cell',
    baseValue: tpl.baseValue,
    isWater: Boolean(tpl.isWater),
    isDrink: Boolean(tpl.isDrink),
    isWine: Boolean(tpl.isWine),
    isBio: Boolean(tpl.isBio),
    isChem: Boolean(tpl.isChem),
    isWeapon: Boolean(tpl.isWeapon),
    isScrap: Boolean(tpl.isScrap),
    isRuinedMachine: Boolean(tpl.isRuinedMachine),
    isCrate: Boolean(tpl.isCrate),
    isKeycard: Boolean(tpl.isKeycard),
    isHackedKeycard: Boolean(tpl.isHackedKeycard),
    purity,
    chemPurity,
    geneBoost: Boolean(opts.geneBoost),
    chilled: Boolean(opts.chilled),
    agedLevel: opts.agedLevel ?? 0,
    isFake,
    isDamaged,
    isStolen,
    isContraband,
    heat,
    originNpc: opts.originNpc ?? null,
    boughtPrice: opts.boughtPrice ?? 0,
    inspected: {
      magnifier: Boolean(opts.preInspected),
      serial: Boolean(opts.preInspected),
      purity: Boolean(opts.preInspected),
      contraband: Boolean(opts.preInspected),
    },
  };
}

/**
 * Compute fair market value of an item given current market event, player perks, and item properties.
 */
export function computeItemValue(item, state, rules, opts = {}) {
  const tpl = ITEM_TEMPLATES[item.templateId];
  let val = item.baseValue ?? tpl?.baseValue ?? 50;

  if (item.isWater && typeof item.purity === 'number') {
    const grade = getWaterGrade(item.purity, rules);
    val *= grade.priceMult;
    if (state.perk === 'hydro_eye') val *= 1.12;
  }

  if (item.isChem && typeof item.chemPurity === 'number') {
    // Lab Pure (>=90%) pays huge multiplier; diluted Phanta ~62% stays safe high-value
    if (item.templateId === 'phanta_pill') {
      val *= item.chemPurity <= rules.PHANTA_TOXIC_PURITY ? 1.35 : 0.9;
    } else if (item.chemPurity >= 90) {
      val *= 1.55;
    } else if (item.chemPurity >= 75) {
      val *= 1.20;
    }
  }

  if (item.geneBoost) {
    val *= 1.45;
  }

  if (item.chilled && item.isDrink) {
    val *= rules.FRIDGE_DRINK_BONUS;
  }

  if (item.isWine && item.agedLevel > 0) {
    val *= Math.pow(1.25, Math.min(3, item.agedLevel));
  }

  if (item.isDamaged) val *= 0.65;
  if (item.isFake && !opts.ignoreFake) val *= 0.25;

  // Firearms Permit allows legal weapon sales without contraband arrest, with legit market markup
  const treatedAsContraband = item.isContraband && !(item.isWeapon && state.hasFirearmsPermit);
  if (treatedAsContraband) {
    const tierBoost = item.baseValue >= 400 ? rules.CONTRABAND_MARKUP_MAX : (item.baseValue >= 300 ? 1.85 : rules.CONTRABAND_MARKUP_MIN);
    val *= tierBoost;
  } else if (item.isWeapon && state.hasFirearmsPermit) {
    val *= 1.35;
  }

  if (state.activeEvent && state.activeEvent.categoryBoost) {
    const mult = state.activeEvent.categoryBoost[item.category];
    if (mult) val *= mult;
  }

  if ((item.isWater || item.isWine || item.templateId === 'neon_koi') && state.factions.upperLevels >= 60) {
    val *= 1.15;
  }
  if (treatedAsContraband && state.factions.blackMarket >= 60) {
    val *= 1.15;
  }
  if (item.isChem && state.factions.cartel >= 60) {
    val *= 1.25;
  }

  val *= rules.ECONOMY_PROFIT_MULT;
  return Math.max(5, Math.round(val));
}

/**
 * Upgrade water purity by one tier overnight (Water Purifier).
 * With Quality module installed, jumps straight higher toward 99.95% Pure Water.
 */
export function upgradeWaterPurity(item, rules, qualityMod = 0) {
  if (!item.isWater || typeof item.purity !== 'number') return false;
  const t = rules.WATER_PURITY_THRESHOLDS;
  if (qualityMod >= 2 && item.purity >= t[2]) {
    item.purity = 99.95;
    return true;
  }
  if (item.purity < t[1]) { item.purity = 93.5; return true; }
  if (item.purity < t[2]) { item.purity = 97.2; return true; }
  if (item.purity < t[3]) { item.purity = 98.5; return true; }
  if (item.purity < t[4]) { item.purity = 99.4; return true; }
  if (item.purity < t[5]) { item.purity = 99.95; return true; }
  return false;
}

const CUSTOMER_ARCHETYPES = [
  { id: 'lower_worker', name: '下层管道工', faction: 'lowerLevels', palette: 'rust', baseBudget: 180, dailyGrowth: 3, traits: ['urgent', 'fair'], lines: ['刚领了微薄工钱，老板给个实在价吧。', '这玩意在通风管道里捡的，能换几个信用点？'] },
  { id: 'upper_collector', name: '上层收藏家', faction: 'upperLevels', palette: 'teal', baseBudget: 440, dailyGrowth: 5, traits: ['picky', 'wealthy'], lines: ['下层的空气真呛人，把你最好的货拿出来。', '如果是 99.9% 纯净水、霓虹锦鲤或真古董，钱不是问题。'] },
  { id: 'shady_merchant', name: '黑市掮客', faction: 'blackMarket', palette: 'crimson', baseBudget: 340, dailyGrowth: 4, traits: ['shrewd', 'shady'], lines: ['别问货从哪来的，问就是「可能是偷的」。', '手里有梦境粉尘、破解卡或枪械吗？我只收真家伙。'] },
  { id: 'station_engineer', name: '空间站工程师', faction: 'lowerLevels', palette: 'amber', baseBudget: 300, dailyGrowth: 4, traits: ['expert', 'fair'], lines: ['主甲板电压又不稳了，顺路来看看芯片、电池和元件。', '我对序列号很敏感，别想拿假货糊弄我。'] },
  { id: 'rebel_courier', name: '反抗军信使', faction: 'revolution', palette: 'olive', baseBudget: 290, dailyGrowth: 3, traits: ['urgent', 'shady'], lines: ['嘘……我们需要疫苗、弹药、纯净水，或者能防身的家伙。', '安保部最近查得紧，快点成交。'] },
  { id: 'foodie_tourist', name: '轨道观光客', faction: 'upperLevels', palette: 'gold', baseBudget: 540, dailyGrowth: 2, traits: ['generous', 'naive'], lines: ['哇，这就是传说中的下层复古当铺吗！', '冰镇饮料、巨型营养果或陈酿红酒，品相好我就买单！'] },
  { id: 'dr_jackson', name: '杰克逊博士 (Dr. Jackson)', faction: 'lowerLevels', palette: 'doctor', baseBudget: 480, dailyGrowth: 4, traits: ['expert'], isDrJackson: true, lines: ['需要新零件还是补给箱？顺便一提，别想把刚从我这买的东西加价卖回给我。'] },
];

const SELLER_POOL_BY_CATEGORY = {
  everyday: ['hemingway_pack', 'food_stamp', 'ration_tin', 'mineral_tab'],
  water: ['water_gutter', 'water_rust', 'water_ghost', 'water_base', 'synth_soda'],
  medical: ['immunivax', 'med_gel', 'coffee_bean', 'dream_cap'],
  bio: ['cyber_rat', 'nutrifruit', 'dream_cap', 'coffee_bean', 'station_tilapia'],
  tech: ['energy_cell_empty', 'scrap_metal', 'electronic_parts', 'broken_module', 'ruined_machine_s', 'refined_chip', 'optic_implant', 'supply_crate', 'access_keycard', 'chem_solvent'],
  luxury: ['station_wine', 'antique_watch'],
  contraband: ['stim_dream_dust', 'decker_smg', 'double_shotgun', 'stolen_sec_rig', 'crypto_key', 'hacked_keycard'],
};

/**
 * Generate the daily customer queue deterministically from tape RNG.
 */
export function generateDailyQueue(state, rng, nextIdFn, rules) {
  const displayBonus = Math.min(3, Math.ceil(state.displayCase.length / 2));
  const mirageBonus = state.ownedMachines.includes('mirage_projector') && state.lastNightPowerSummary?.mirageRan ? 2 : 0;
  const repBonus = state.factions.lowerLevels >= 60 ? 1 : 0;
  const scavengePenalty = state.scavengedLastNight ? rules.SCAVENGE_TRAFFIC_PENALTY : 0;
  const totalSlots = Math.max(
    2,
    Math.min(10, 4 + displayBonus + mirageBonus + repBonus + scavengePenalty + (rules.CUSTOMER_COUNT_BONUS || 0))
  );

  const queue = [];

  const baseInspectChance = state.day >= 3
    ? Math.min(0.65, (0.18 + state.crimeValue * 0.004) * (state.activeEvent?.inspectionBoost ?? 1) * (state.factions.security >= 60 ? 0.7 : 1))
    : 0;
  const hasInspection = rng.chance(baseInspectChance);
  let inspectionVariant = null;
  if (hasInspection) {
    const roll = rng.next();
    if (roll < 0.22 && !state.capturedWantedIds.includes('fake_cop')) {
      inspectionVariant = 'fake_cop';
    } else if (roll < 0.52) {
      inspectionVariant = 'shady';
    } else if (roll < 0.72) {
      inspectionVariant = 'lazy';
    } else {
      inspectionVariant = 'normal';
    }
  }

  const remainingWanted = WANTED_LIST.filter(w => !w.isFakeCop && !state.capturedWantedIds.includes(w.id));
  const hasWanted = state.day >= 2 && remainingWanted.length > 0 && rng.chance(0.32);
  const chosenWanted = hasWanted ? rng.pick(remainingWanted) : null;
  const hasAug = state.day >= 4 && rng.chance(0.24);

  for (let i = 0; i < totalSlots; i++) {
    if (hasInspection && i === Math.floor(totalSlots / 2)) {
      const isFake = inspectionVariant === 'fake_cop';
      queue.push({
        uid: `cust_${nextIdFn()}`,
        role: isFake ? 'fake_cop' : 'inspector',
        inspectorVariant: inspectionVariant,
        name: isFake
          ? '巡查官「灰衣」'
          : (inspectionVariant === 'shady' ? '治安官伦 (贪腐)' : (inspectionVariant === 'lazy' ? '治安员巴克 (懒散)' : '空间站安保巡查官')),
        faction: 'security',
        palette: isFake ? 'fake_cop' : 'security',
        wantedId: isFake ? 'fake_cop' : null,
        visualCue: isFake ? '制服领口沾满可疑油污，徽章编号模糊' : (inspectionVariant === 'shady' ? '手指不停摩挲口袋，眼神暗示给好处' : '制式安保装备齐全'),
        dialogue: isFake
          ? '例行安全搜查！把柜台和后仓所有违禁品交出来，今天就不开罚单了。'
          : (inspectionVariant === 'shady'
            ? '安保部突击检查。不过……如果你懂规矩给点「茶水费」，我可以睁一只眼闭一只眼。'
            : '空间站安保部例行盘查。请出示营业执照并配合清点库存。'),
        bribeCost: 110 + state.day * 12,
        isAug: false,
        augScanned: false,
        patience: 3,
        maxPatience: 3,
      });
      continue;
    }

    const sellablePool = [...state.displayCase, ...state.inventory];
    const buyProbability = sellablePool.length > 0 ? Math.min(0.62, 0.30 + state.displayCase.length * 0.08) : 0;
    const isBuyer = rng.chance(buyProbability);

    const archetype = rng.pick(CUSTOMER_ARCHETYPES);
    const isWantedHere = Boolean(chosenWanted && i === 1);
    const isAugHere = Boolean(hasAug && !isWantedHere && i === totalSlots - 1);

    const budgetGrowth = archetype.dailyGrowth * (state.day - 1);
    const mirageMult = state.ownedMachines.includes('mirage_projector') ? 1.15 : 1.0;
    const budget = Math.round((archetype.baseBudget + budgetGrowth + rng.int(-30, 70)) * mirageMult);

    if (isBuyer && sellablePool.length > 0) {
      const weightedItems = sellablePool.map(it => ({
        value: it,
        weight: state.displayCase.some(d => d.uid === it.uid) ? 3 : 1,
      }));
      const targetItem = rng.weightedPick(weightedItems);
      const fair = computeItemValue(targetItem, state, rules, { ignoreFake: true });
      const initialOffer = Math.max(10, Math.round(fair * rng.floatRange(0.76, 0.96)));
      const maxWilling = Math.min(
        Math.max(budget, Math.round(fair * 1.15)),
        Math.round(fair * rng.floatRange(1.12, 1.38))
      );

      queue.push({
        uid: `cust_${nextIdFn()}`,
        role: isWantedHere ? 'wanted' : (isAugHere ? 'aug' : 'buyer'),
        intent: 'buy_from_player',
        archetypeId: archetype.id,
        name: isWantedHere ? `${chosenWanted.alias} (${chosenWanted.name.split(' ')[0]}?)` : archetype.name,
        faction: isWantedHere ? chosenWanted.faction : archetype.faction,
        palette: isAugHere ? 'aug' : archetype.palette,
        isDrJackson: Boolean(archetype.isDrJackson && !isWantedHere && !isAugHere),
        wantedId: isWantedHere ? chosenWanted.id : null,
        isAug: isAugHere,
        augScanned: false,
        visualCue: isWantedHere
          ? chosenWanted.visualCue
          : (isAugHere ? '瞳孔偶尔闪过高频机械噪点，说话带有金属延迟' : '普通空间站访客'),
        dialogue: isAugHere
          ? '我……需要这件物品。立刻。不要触发任何……警报协议。'
          : `我看中了你店里的「${targetItem.name}」，我出 ${initialOffer} Cr，卖不卖？`,
        targetItemUid: targetItem.uid,
        budget,
        initialOffer,
        currentOffer: initialOffer,
        reservationPrice: maxWilling,
        fairReference: fair,
        patience: state.factions.lowerLevels >= 60 ? 4 : 3,
        maxPatience: state.factions.lowerLevels >= 60 ? 4 : 3,
        traits: archetype.traits,
        rounds: 0,
      });
    } else {
      // Exact Junker Update feature: Out-of-Stock Neon Sign blocks unwanted seller category!
      const categories = Object.keys(SELLER_POOL_BY_CATEGORY).filter(cat => cat !== state.outOfStockNeon);
      const weightedCats = categories.map(cat => ({
        value: cat,
        weight: (state.activeNeonSign === cat ? 4.5 : 1) * (cat === 'contraband' ? (state.day >= 2 ? 1.1 : 0.25) : 1),
      }));
      const cat = rng.weightedPick(weightedCats);
      const tplId = rng.pick(SELLER_POOL_BY_CATEGORY[cat]);
      const tpl = ITEM_TEMPLATES[tplId];

      const isFake = Boolean(tpl.fakeProne && rng.chance(state.day >= 2 ? 0.28 : 0.12));
      const isDamaged = rng.chance(0.18);
      const isStolen = !tpl.isContraband && rng.chance(state.day >= 2 ? 0.28 : 0.10);
      let purity = tpl.defaultPurity;
      if (tpl.isWater) {
        const pRoll = rng.next();
        if (pRoll < 0.22) purity = Number(rng.floatRange(82, 89.5).toFixed(1));
        else if (pRoll < 0.48) purity = Number(rng.floatRange(90.5, 95.8).toFixed(1));
        else if (pRoll < 0.72) purity = Number(rng.floatRange(96.1, 97.9).toFixed(1));
        else if (pRoll < 0.90) purity = Number(rng.floatRange(98.0, 98.9).toFixed(1));
        else purity = Number(rng.floatRange(99.1, 99.8).toFixed(1));
      }

      const item = createItem(tplId, nextIdFn, {
        isFake,
        isDamaged,
        isStolen,
        purity,
        originNpc: archetype.isDrJackson ? 'dr_jackson' : null,
      }, rules);

      const apparentFair = computeItemValue(item, state, rules, { ignoreFake: true });
      const trueFair = computeItemValue(item, state, rules, { ignoreFake: false });
      const askPrice = Math.max(12, Math.round(apparentFair * rng.floatRange(0.88, 1.18)));
      const minWilling = Math.max(8, Math.round(apparentFair * (isStolen ? 0.52 : 0.62)));

      queue.push({
        uid: `cust_${nextIdFn()}`,
        role: isWantedHere ? 'wanted' : (isAugHere ? 'aug' : 'seller'),
        intent: 'sell_to_player',
        archetypeId: archetype.id,
        name: isWantedHere ? `${chosenWanted.alias} (${chosenWanted.name.split(' ')[0]}?)` : archetype.name,
        faction: isWantedHere ? chosenWanted.faction : archetype.faction,
        palette: isAugHere ? 'aug' : archetype.palette,
        isDrJackson: Boolean(archetype.isDrJackson && !isWantedHere && !isAugHere),
        wantedId: isWantedHere ? chosenWanted.id : null,
        isAug: isAugHere,
        augScanned: false,
        visualCue: isWantedHere
          ? chosenWanted.visualCue
          : (isAugHere ? '瞳孔偶尔闪过高频机械噪点，指关节有液压漏油痕迹' : '普通空间站访客'),
        dialogue: isAugHere
          ? '评估这件物品。我的……内存单元急需信用点。'
          : (rng.pick(archetype.lines) + ` 这件「${item.name}」开价 ${askPrice} Cr。`),
        offeredItem: item,
        budget,
        initialOffer: askPrice,
        currentOffer: askPrice,
        reservationPrice: minWilling,
        apparentFair,
        trueFair,
        patience: state.factions.lowerLevels >= 60 ? 4 : 3,
        maxPatience: state.factions.lowerLevels >= 60 ? 4 : 3,
        traits: archetype.traits,
        rounds: 0,
      });
    }
  }

  return queue;
}

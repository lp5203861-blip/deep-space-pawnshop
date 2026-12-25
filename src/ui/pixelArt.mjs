/**
 * Crisp 2D Pixel-Art Canvas Renderer for Deep Space Pawnshop.
 * Draws the live counter backdrop, rolling steel shutter, neon sign,
 * customer portraits (with visual clues for Wanted fugitives, Fake Cop, and disguised Augs),
 * and item inspection workbench sprites.
 * Strictly visual-only (zero gameplay RNG impact).
 */
import { getWaterGrade } from '../core/catalog.mjs';
import { buildRules, ITEM_CATEGORIES } from '../core/constants.mjs';

const PALETTES = {
  rust: { bg: '#221b17', coat: '#6e4532', trim: '#c48f45', skin: '#d8b08c', hair: '#2e241f', accent: '#e8a838' },
  teal: { bg: '#152224', coat: '#244b52', trim: '#4db8a3', skin: '#e4c7b0', hair: '#524b45', accent: '#7de6d5' },
  crimson: { bg: '#241616', coat: '#452020', trim: '#b84638', skin: '#c9a388', hair: '#1d1919', accent: '#e0604c' },
  amber: { bg: '#231e15', coat: '#544326', trim: '#d99a32', skin: '#d4ac87', hair: '#382e23', accent: '#f0bc5e' },
  olive: { bg: '#192118', coat: '#384a32', trim: '#8aa365', skin: '#cfa684', hair: '#29241e', accent: '#d94b38' },
  gold: { bg: '#242016', coat: '#63532d', trim: '#e8c166', skin: '#e8cab2', hair: '#5e4326', accent: '#f5d782' },
  doctor: { bg: '#182120', coat: '#b5b8ae', trim: '#38b29a', skin: '#d9b595', hair: '#8d918b', accent: '#52d1ba' },
  security: { bg: '#141c26', coat: '#243a54', trim: '#6ea3db', skin: '#d6b090', hair: '#1b222c', accent: '#62a4eb' },
  fake_cop: { bg: '#1a1e22', coat: '#2c3d4d', trim: '#758a99', skin: '#cfa586', hair: '#2c2520', accent: '#6b4c28' },
  aug: { bg: '#1e1918', coat: '#3c3b3d', trim: '#96938c', skin: '#cbb5a3', hair: '#242326', accent: '#ff3d33' },
};

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
}

/**
 * Draw pixel-art customer portrait onto a 64x64 logical canvas.
 */
export function drawCustomerPortrait(canvas, customer, animTick = 0) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const W = canvas.width;
  const H = canvas.height;
  const s = W / 64; // pixel unit scale
  const P = (x, y, w, h, c) => px(ctx, x * s, y * s, w * s, h * s, c);

  if (!customer) {
    // Empty counter silhouette
    P(0, 0, 64, 64, '#151311');
    for (let y = 4; y < 60; y += 6) {
      P(4, y, 56, 2, '#201d19');
    }
    P(18, 26, 28, 10, '#2a2620');
    P(20, 28, 24, 6, '#181613');
    return;
  }

  const pal = PALETTES[customer.palette] || PALETTES.rust;
  // Background room behind window
  P(0, 0, 64, 64, pal.bg);
  // Metal window grates
  for (let x = 6; x < 60; x += 12) {
    P(x, 0, 2, 64, 'rgba(0,0,0,0.22)');
  }
  P(0, 52, 64, 12, '#161412');

  // Subtle breathing bob
  const bob = Math.sin(animTick * 0.08) > 0.4 ? 1 : 0;

  // Shoulders & Coat
  P(12, 42 + bob, 40, 22, pal.coat);
  P(16, 40 + bob, 32, 6, pal.coat);
  P(26, 42 + bob, 12, 20, pal.trim);
  P(29, 44 + bob, 6, 18, '#1a1816');

  // Fake Cop visual tell: prominent oil stains on dirty uniform collar!
  if (customer.role === 'fake_cop' || customer.wantedId === 'fake_cop') {
    P(21, 43 + bob, 5, 4, '#3d2a16');
    P(37, 46 + bob, 6, 5, '#2e1e0f');
    P(27, 50 + bob, 4, 3, '#4a3319');
  }

  // Security badge on chest
  if (customer.role === 'inspector' || customer.role === 'fake_cop') {
    P(17, 47 + bob, 5, 5, customer.role === 'fake_cop' ? '#7a6f4c' : '#e8c15a');
    P(18, 48 + bob, 3, 3, customer.role === 'fake_cop' ? '#3a3425' : '#fff0a8');
  }

  // Neck & Head
  P(27, 35 + bob, 10, 7, pal.skin);
  P(20, 14 + bob, 24, 23, pal.skin);
  P(18, 19 + bob, 2, 10, pal.skin); // ears
  P(44, 19 + bob, 2, 10, pal.skin);

  // Hair / Helmet
  if (customer.role === 'inspector' || customer.role === 'fake_cop') {
    P(18, 10 + bob, 28, 8, '#1d2d42');
    P(16, 16 + bob, 32, 3, '#111a26');
    P(29, 12 + bob, 6, 3, customer.role === 'fake_cop' ? '#635c45' : '#62a4eb');
  } else if (customer.wantedId === 'dr_sable') {
    // Gas mask & hood
    P(18, 10 + bob, 28, 10, '#2a3d2f');
    P(22, 26 + bob, 20, 11, '#304736');
    P(26, 29 + bob, 12, 6, '#18241b');
  } else if (customer.wantedId === 'mira_v') {
    // Silver short hair + neck barcode
    P(18, 11 + bob, 28, 8, '#c5cfd6');
    P(18, 16 + bob, 4, 10, '#aeb9c2');
    P(42, 16 + bob, 4, 10, '#aeb9c2');
    P(29, 37 + bob, 1, 3, '#111');
    P(31, 37 + bob, 1, 3, '#111');
    P(33, 37 + bob, 1, 3, '#111');
  } else {
    P(19, 10 + bob, 26, 8, pal.hair);
    P(18, 14 + bob, 3, 7, pal.hair);
    P(43, 14 + bob, 3, 7, pal.hair);
  }

  // Eyes & Expressions
  const blink = (animTick % 90) > 86;
  const eyeY = 23 + bob;
  if (customer.wantedId === 'jax_knuckles') {
    // Yellow visor glasses
    P(22, eyeY - 1, 9, 4, '#f0bc38');
    P(33, eyeY - 1, 9, 4, '#f0bc38');
    P(31, eyeY, 2, 2, '#222');
  } else if (!blink) {
    P(24, eyeY, 4, 3, '#141210');
    P(36, eyeY, 4, 3, '#141210');
    P(25, eyeY, 1, 1, '#fff');
    P(37, eyeY, 1, 1, '#fff');
  } else {
    P(24, eyeY + 1, 4, 1, '#2a221c');
    P(36, eyeY + 1, 4, 1, '#2a221c');
  }

  // Wanted Odin tell: Red cyber-eye + scar
  if (customer.wantedId === 'odin') {
    P(23, eyeY - 1, 6, 5, '#471515');
    P(25, eyeY, 3, 3, '#ff3c2e');
    P(25, eyeY - 4, 1, 11, '#8c2b23');
  }

  // Wanted Kestrel tell: High gold collar
  if (customer.wantedId === 'kestrel') {
    P(15, 36 + bob, 6, 12, '#b8943e');
    P(43, 36 + bob, 6, 12, '#b8943e');
  }

  // Wanted Butcher Kane tell: Bloodied industrial apron + steel hook
  if (customer.wantedId === 'butcher_kane') {
    P(18, 44 + bob, 28, 18, '#cfc7b8');
    P(21, 47 + bob, 6, 5, '#8c1d18');
    P(35, 51 + bob, 7, 4, '#731713');
    P(45, 48 + bob, 4, 9, '#9ba3a8');
  }

  // Wanted Echo-9 tell: Pulsing cyan data jack on right temple
  if (customer.wantedId === 'echo_9') {
    const pulse = (animTick % 16) < 8 ? '#38e8ff' : '#1b7a8a';
    P(42, 20 + bob, 4, 4, '#23323b');
    P(43, 21 + bob, 2, 2, pulse);
  }

  // Wanted Viper Chen tell: Pitch-black carbon fiber left cyber-arm with red trim
  if (customer.wantedId === 'viper_chen') {
    P(10, 42 + bob, 11, 20, '#141517');
    P(12, 46 + bob, 7, 2, '#d94b38');
    P(12, 52 + bob, 7, 2, '#d94b38');
  }

  // Dr. Jackson spectacles
  if (customer.isDrJackson) {
    P(23, eyeY - 1, 6, 5, 'rgba(82, 209, 186, 0.35)');
    P(35, eyeY - 1, 6, 5, 'rgba(82, 209, 186, 0.35)');
    P(29, eyeY + 1, 6, 1, '#38b29a');
  }

  // Mouth
  if (customer.wantedId !== 'dr_sable') {
    const mouthW = customer.patience <= 1 ? 6 : 8;
    P(32 - mouthW / 2, 31 + bob, mouthW, 2, '#6e3d32');
  }

  // Disguised Hostile AUG visual tell: subtle periodic ocular red glitch & scanline jitter!
  if (customer.isAug) {
    const glitchFrame = (animTick % 45) < 4 || customer.augScanned;
    if (glitchFrame) {
      P(24, eyeY, 4, 3, '#ff2e24');
      P(36, eyeY, 4, 3, '#ff2e24');
      P(16, 22 + bob, 32, 1, 'rgba(255, 50, 40, 0.65)');
      P(20, 34 + bob, 24, 1, 'rgba(56, 178, 154, 0.55)');
    }
    if (customer.augScanned) {
      // Confirmed Aug red reticle
      ctx.strokeStyle = '#ff382e';
      ctx.lineWidth = Math.max(2, s);
      ctx.strokeRect(14 * s, 8 * s, 36 * s, 34 * s);
    }
  }
}

/**
 * Draw pixel-art item sprite onto a 32x32 logical canvas.
 */
export function drawItemSprite(canvas, item, rulesObj = null) {
  if (!canvas) return;
  const rules = rulesObj || buildRules();
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const W = canvas.width;
  const s = W / 32;
  const P = (x, y, w, h, c) => px(ctx, x * s, y * s, w * s, h * s, c);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!item) return;

  // Background plate
  P(1, 1, 30, 30, '#171512');
  P(2, 2, 28, 28, '#1f1c18');

  const sp = item.sprite || 'tin';
  switch (sp) {
    case 'water': {
      const grade = getWaterGrade(item.purity ?? 98, rules);
      P(11, 5, 10, 3, '#8a9196'); // cap
      P(9, 8, 14, 19, '#334047'); // bottle glass
      P(10, 11, 12, 15, grade.color); // water fill
      P(12, 12, 2, 11, 'rgba(255,255,255,0.35)');
      break;
    }
    case 'cig': {
      P(8, 7, 16, 19, '#c44536');
      P(8, 12, 16, 6, '#e6dcc5');
      P(10, 14, 12, 2, '#1f1c18');
      P(10, 5, 3, 3, '#e8a838');
      P(14, 5, 3, 3, '#e8a838');
      break;
    }
    case 'stamp': {
      P(5, 9, 22, 14, '#d8c8a2');
      P(7, 11, 18, 10, '#b09a6b');
      P(9, 13, 10, 2, '#2d261d');
      P(9, 17, 14, 2, '#2d261d');
      break;
    }
    case 'soda': {
      P(10, 7, 12, 18, '#38b29a');
      P(11, 6, 10, 2, '#a9b3b8');
      P(10, 13, 12, 5, '#e8a838');
      break;
    }
    case 'syringe': {
      P(6, 15, 5, 2, '#aeb8bd'); // needle
      P(11, 12, 12, 8, '#46545c');
      P(12, 13, 8, 6, '#48d6a8'); // serum
      P(23, 14, 4, 4, '#c7ccd1');
      break;
    }
    case 'med': {
      P(7, 8, 18, 16, '#d9d4c7');
      P(14, 11, 4, 10, '#d94b38');
      P(11, 14, 10, 4, '#d94b38');
      break;
    }
    case 'battery': {
      P(9, 8, 14, 18, '#3a4247');
      P(12, 5, 8, 3, '#c48f45');
      P(11, 11, 10, 4, '#e8a838');
      P(11, 17, 10, 4, '#38b29a');
      break;
    }
    case 'scrap': {
      P(6, 13, 14, 10, '#6e655c');
      P(13, 9, 13, 9, '#8a7e72');
      P(9, 18, 16, 6, '#524b44');
      break;
    }
    case 'chip_broken':
    case 'chip': {
      P(8, 8, 16, 16, sp === 'chip' ? '#245247' : '#4a332a');
      P(11, 11, 10, 10, sp === 'chip' ? '#e8a838' : '#7a6354');
      for (let i = 10; i <= 20; i += 3) {
        P(i, 6, 2, 2, '#c7b07b');
        P(i, 24, 2, 2, '#c7b07b');
      }
      if (sp === 'chip_broken') {
        P(12, 10, 2, 12, '#141210');
      }
      break;
    }
    case 'optic': {
      P(8, 8, 16, 16, '#4d5459');
      P(11, 11, 10, 10, '#22272b');
      P(13, 13, 6, 6, '#d94b38');
      P(14, 14, 2, 2, '#ffada3');
      break;
    }
    case 'wine': {
      P(13, 5, 6, 7, '#2d4a36');
      P(10, 12, 12, 15, '#3b5c43');
      P(11, 16, 10, 6, '#d9c7a0');
      P(13, 4, 6, 2, '#a33229');
      break;
    }
    case 'watch': {
      P(13, 4, 6, 6, '#6e4a2e');
      P(13, 22, 6, 6, '#6e4a2e');
      P(9, 9, 14, 14, '#d9a848');
      P(11, 11, 10, 10, '#f0e7d5');
      P(15, 12, 2, 5, '#1f1c18');
      P(15, 15, 4, 2, '#1f1c18');
      break;
    }
    case 'drug': {
      P(9, 7, 14, 18, '#38302e');
      P(11, 10, 10, 12, '#e6783c');
      P(13, 12, 6, 8, '#ffba52');
      break;
    }
    case 'gun': {
      P(5, 11, 20, 6, '#5c6166');
      P(7, 17, 5, 8, '#3b3d40');
      P(14, 17, 4, 5, '#2b2d30');
      P(23, 12, 4, 3, '#8f969c');
      break;
    }
    case 'terminal':
    case 'key': {
      P(6, 7, 20, 18, '#2b3842');
      P(8, 9, 16, 8, '#38b29a');
      P(8, 19, 4, 3, '#e8a838');
      P(14, 19, 4, 3, '#d94b38');
      P(20, 19, 4, 3, '#8a9196');
      break;
    }
    case 'rat': {
      P(6, 15, 16, 9, '#a39c90');
      P(20, 14, 6, 6, '#b8b0a3');
      P(23, 15, 3, 2, '#d94b38'); // cyber visor
      P(3, 19, 4, 2, '#786e64'); // tail
      break;
    }
    case 'fruit': {
      P(9, 10, 14, 14, '#56a85c');
      P(11, 12, 10, 10, '#7ed17b');
      P(14, 6, 4, 4, '#c48f45');
      break;
    }
    case 'fish': {
      P(8, 12, 14, 8, '#38b29a');
      P(5, 10, 4, 12, '#e8a838'); // tail fin
      P(19, 14, 2, 2, '#141210');
      break;
    }
    case 'crate': {
      P(5, 8, 22, 16, '#3c423b');
      P(5, 8, 22, 3, '#e8a838');
      P(13, 13, 6, 6, '#38b29a');
      break;
    }
    default: {
      P(8, 9, 16, 14, '#8c8070');
      P(10, 13, 12, 6, '#c48f45');
    }
  }

  // Visual overlays for inspected flaws / properties
  if (item.chilled) {
    P(24, 3, 5, 5, '#7de6d5');
  }
  if (item.inspected?.magnifier && item.isDamaged) {
    P(4, 24, 24, 2, '#d94b38');
  }
  if (item.inspected?.contraband && (item.isContraband || item.heat > 0)) {
    P(3, 3, 6, 6, '#d94b38');
  }
}

/**
 * Draw the main Pawnshop Counter Header Scene (shutter, neon sign, lamp glow).
 */
export function drawCounterBackdrop(canvas, state, animTick = 0) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const W = canvas.width;
  const H = canvas.height;

  // Industrial wall
  px(ctx, 0, 0, W, H, '#171512');
  for (let y = 0; y < H; y += 16) {
    px(ctx, 0, y, W, 1, '#211e1a');
  }

  // Neon sign glow on left wall
  const neon = state.activeNeonSign;
  const blocked = state.outOfStockNeon;
  px(ctx, 10, 8, 142, 22, '#11100e');
  ctx.strokeStyle = neon ? '#e8a838' : '#3a342a';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(10, 8, 142, 22);
  ctx.fillStyle = neon ? '#f5c056' : '#5e564a';
  ctx.font = 'bold 11px monospace';
  const neonText = neon ? `招客: ${ITEM_CATEGORIES[neon]?.neonLabel || neon}` : '招客霓虹: OFF';
  ctx.fillText(neonText, 16, 23);

  px(ctx, 10, 34, 142, 20, '#11100e');
  ctx.strokeStyle = blocked ? '#d94b38' : '#2e2922';
  ctx.strokeRect(10, 34, 142, 20);
  ctx.fillStyle = blocked ? '#ff8e80' : '#524b41';
  ctx.font = 'bold 10px monospace';
  const blkText = blocked ? `缺货屏蔽: ${ITEM_CATEGORIES[blocked]?.neonLabel || blocked}` : '缺货霓虹: OFF';
  ctx.fillText(blkText, 16, 48);

  // Rolling steel shutter window in center-right
  const winX = 164;
  const winW = W - 180;
  const winY = 10;
  const winH = H - 20;
  px(ctx, winX, winY, winW, winH, '#0e0d0c');

  if (state.phase === 'OPEN') {
    // Open shutter -> space station corridor & stars
    px(ctx, winX + 2, winY + 2, winW - 4, winH - 4, state.activeEvent?.isBlackout ? '#0d0e11' : '#191d22');
    for (let i = 0; i < 16; i++) {
      const sx = winX + 10 + ((i * 47 + Math.floor(animTick / 4)) % (winW - 20));
      const sy = winY + 6 + ((i * 23) % (winH - 14));
      px(ctx, sx, sy, 2, 2, i % 3 === 0 ? '#e8a838' : '#7a94a8');
    }
    // Raised shutter valance at top
    px(ctx, winX, winY, winW, 10, '#36322b');
    px(ctx, winX, winY + 10, winW, 2, '#575044');
  } else {
    // Closed corrugated steel shutter
    for (let sy = winY; sy < winY + winH; sy += 8) {
      px(ctx, winX, sy, winW, 5, '#2b2722');
      px(ctx, winX, sy + 5, winW, 3, '#1f1c18');
    }
    ctx.fillStyle = state.phase === 'NIGHT' ? '#38b29a' : '#e8a838';
    ctx.font = 'bold 13px monospace';
    const label = state.phase === 'SETUP'
      ? '[ SHUTTER CLOSED · 准备开店 ]'
      : (state.phase === 'CLOSE' ? '[ SHUTTER DOWN · 打烊整理 ]' : '[ NIGHT CYCLE · 夜间结算中 ]');
    ctx.fillText(label, winX + 18, winY + winH / 2 + 5);
  }
}

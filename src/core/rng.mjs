/**
 * Deterministic PRNG + REA Tape Recorder / Replayer.
 * Zero Math.random() usage anywhere in src/core/.
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextFloat() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Create a tape-backed RNG.
 * - Recording mode: pass `{ seed: number }` -> generates via mulberry32 and appends to `tape`.
 * - Replay mode: pass `{ tape: number[] }` -> consumes recorded values verbatim.
 */
export function createTapeRng(options = {}) {
  const isReplay = Array.isArray(options.tape);
  const seed = (options.seed ?? 1337) >>> 0;
  const gen = isReplay ? null : mulberry32(seed);
  const recordedTape = isReplay ? options.tape : [];
  let cursor = 0;

  function next() {
    if (isReplay) {
      if (cursor >= recordedTape.length) {
        throw new Error(`REA Tape underflow: requested draw #${cursor}, tape length is ${recordedTape.length}`);
      }
      const val = recordedTape[cursor];
      cursor += 1;
      return val;
    }
    const val = gen();
    recordedTape.push(val);
    cursor += 1;
    return val;
  }

  function int(min, max) {
    if (max <= min) return min;
    return min + Math.floor(next() * (max - min + 1));
  }

  function floatRange(min, max) {
    return min + next() * (max - min);
  }

  function chance(probability) {
    return next() < probability;
  }

  function pick(list) {
    if (!list || list.length === 0) return null;
    return list[Math.floor(next() * list.length)];
  }

  function weightedPick(entries) {
    let total = 0;
    for (const e of entries) total += Math.max(0, e.weight);
    if (total <= 0) return entries[0]?.value ?? null;
    let roll = next() * total;
    for (const e of entries) {
      roll -= Math.max(0, e.weight);
      if (roll <= 0) return e.value;
    }
    return entries[entries.length - 1].value;
  }

  return {
    isReplay,
    seed,
    next,
    int,
    floatRange,
    chance,
    pick,
    weightedPick,
    getTape() {
      return recordedTape.slice();
    },
    getUsedCount() {
      return cursor;
    },
  };
}

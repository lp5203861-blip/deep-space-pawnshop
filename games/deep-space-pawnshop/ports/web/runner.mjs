#!/usr/bin/env node
/**
 * REA / rea-games Standard Pure-Logic Port Runner.
 * Reads `{ config, tape, inputs, ruleOverrides? }` from stdin,
 * replays every input deterministically against `src/core/engine.mjs`,
 * and writes `{ trace, tapeUsed }` to stdout.
 */
import { createTapeRng } from '../../../../src/core/rng.mjs';
import { createInitialState, step, extractTraceState } from '../../../../src/core/engine.mjs';

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { raw += chunk; });
process.stdin.on('end', () => {
  const payload = JSON.parse(raw);
  const rng = createTapeRng({ tape: payload.tape || [] });
  const extraOverrides = payload.mutationOverrides || null;

  let state = createInitialState({
    ...(payload.config || {}),
    ruleOverrides: {
      ...((payload.config && payload.config.ruleOverrides) || {}),
      ...(extraOverrides || {}),
    },
  });

  const trace = [extractTraceState(state)];
  for (const action of payload.inputs || []) {
    const res = step(state, action, rng, extraOverrides);
    state = res.state;
    trace.push(extractTraceState(state));
  }

  process.stdout.write(JSON.stringify({
    trace,
    tapeUsed: rng.getUsedCount(),
  }));
});

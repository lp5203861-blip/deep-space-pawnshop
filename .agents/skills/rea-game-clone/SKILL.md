---
name: rea-game-clone
description: REA (Reverse Engineer Anything) + rea-games behavioral reverse-deduction and deterministic port verification workflow for Deep Space Pawnshop and future game remakes.
---
# REA Game Reverse-Deduction & Verified Rebuild Workflow

This project skill embeds the combined `morluto/rea` (Evidence Ledger) and `erkamyaman/rea-games` (`GAME.md` + deterministic `tape` + `verify` + intentional breakage proof) workflow directly in this repository.

## Loop
1. **Evidence Deduction (`rea/EVIDENCE_LEDGER.md`)**: Document every constant, formula, state transition, quirk, and search boundary with Evidence IDs (`EV-xxx`) and confidence ratings. Never invent undocumented numbers silently.
2. **Directives (`rea/DIRECTIVES.md`)**: Translate the ledger into strict module boundaries: pure deterministic `src/core/` (zero DOM, zero `Math.random`), UI in `src/ui/`, and stdin/stdout verification runner.
3. **Behavioral Spec (`games/<game>/GAME.md`)**: Maintain all required `rea-games` headings in order.
4. **Record (`npm run rea:record`)**: Execute deterministic input scripts with `createTapeRng(seed)` to record `{ tape, inputs, trace }` golden cases under `games/<game>/cases/`.
5. **Verify (`npm run rea:verify`)**: Replay every case through `ports/web/runner.mjs` with `tape` injected; assert 100% exact field-by-field trace equality and exact `tapeUsed` match.
6. **Break-Test (`npm run rea:break-test`)**: Mutate at least 3 constants/rules and confirm `verify` fails with an explicit diff path on every single mutation. Never trust a verification harness that cannot fail.

# deep-space-pawnshop: behavior spec

Original: Clean-room behavioral specification derived from public gameplay documentation, wikis, and patch notes of *Probably Stolen: Cyberpunk Shopkeeper Sim* (《深空当铺：可能是偷的》, Steam AppID 4348910, Questing Goose Studio / tinyBuild). No proprietary binary or assets are vendored; this repository is licensed under MIT (`NOTICE`).

## What was recorded

Because this cloud environment does not host the commercial Steam binary, the canonical harness (`scripts/record.mjs`) drives the reference pure-logic engine (`src/core/engine.mjs`) through 6 end-to-end deterministic scenarios using a seeded PRNG whose every draw is captured in `tape`. Each case in `games/deep-space-pawnshop/cases/*.json` stores `{ name, seed, config, tape, inputs, trace }`. A trace entry is the canonical state snapshot extracted by `extractTraceState(state)` after initial setup and after each input action.

The 12 recorded cases cover the full 1.0 + Junker Update + Xmas Update feature surface:
1. `case_01_week1_rent_survival` — Apprentice start, tool inspection, counterfeit detection, bidirectional haggling, display case stocking, and Day 7 rent payment + 5% escalation.
2. `case_02_contraband_heat_cooling` — Stolen goods Heat cooling (`-18/night`), Smuggler's Bay hiding during Security Inspection, and instant arrest when placing contraband in the Display Case.
3. `case_03_water_merchant_crisis` — Water Merchant start, 6-tier water purity classification, overnight Water Purifier + Moisture Farm + Fridge (`+20%` chilled drinks), and Aug hazard encounter.
4. `case_04_security_wanted_augs` — Wanted List bounty reporting (Odin = `300` cr), Fake Cop (dirty uniform) exposure via Call Security, Shady Officer bribery, and Aug Scanner (`25` energy) + hostile Aug defense.
5. `case_05_scavenge_power_buyout` — Junker scavenging traffic penalty, Recharger/Alarm overnight cycle, Cash Buyout victory, and Phase 2 Underground Exchange ending.
6. `case_06_loss_endings` — Rent eviction after grace period on Rock Bottom / Hard difficulty.
7. `case_07_rats_hydro_fish_dna` — Rat Ranching (feed/clean/breed/harvest), Hydroponic Kotton (water purity + mineral tabs), Aquaculture Electric Eels (`+8` energy/night), and DNA Manipulator (`+45%` gene boost).
8. `case_08_chemistry_cartel_phanta` — Chemist start, Nightmare Cap `>50°C` overheat ruin, Dream Dust Lab Pure craft, Day 7 Sector 13 Cartel weekly quota stipend, and undiluted Toxic Phanta (`>75%`) shutdown ending.
9. `case_09_junker_reactor_modules` — Efficiency Module (`floor(base - base * 16% / 100)`), Recycler & Deconstructor on Ruined Machines, and Makeshift Reactor `18/night` decay leading to `meltdown_reactor` ending.
10. `case_10_crates_appraisal_exchange` — Supply Crate + Keycard opening, Certified Appraisal Board contract valuation, Underground Exchange live ticker buy/sell, and Vending Machine passive sales.
11. `case_11_power_service_firearms` — End-of-day Power Service toggle OFF, Out-of-Stock Neon Sign seller filter, and Firearms Permit enabling legal Display Case gun display without arrest.
12. `case_12_wild_favor_commercial_psu` — Joe Wild's Favor discount stacking, Power Line Hijack blackout immunity, PowerBloc adjacency charging, and Commercial PSU doubling charger output.

## State that is compared

Every trace entry compared by `scripts/verify.mjs` contains the following fields in exact order:
- `day` (integer, starting at `1`)
- `phase` (`"SETUP" | "OPEN" | "CLOSE" | "NIGHT" | "VICTORY_PHASE2" | "GAME_OVER"`)
- `credits` (integer, currency units)
- `rentAmount` (integer, credits due on next `day % 7 === 0`)
- `rentGraceUsed` (boolean)
- `deedPrice` (integer, credits to buy out shop)
- `mortgageRemaining` (integer, credits remaining on Loan Shark mortgage, `0` if inactive)
- `powerPaid` (boolean, whether nightly power service was paid)
- `batteryEnergy` (integer, total stored Energy Cell charge)
- `crimeValue` (integer, Security investigation score; `>= 100` triggers arrest)
- `securityRecordCount` (integer, number of logged offenses)
- `uninsuredStreak` (integer, consecutive nights slept without alarm or insurance)
- `hasBusinessPermit` (boolean)
- `scavengedLastNight` (boolean)
- `activeEventId` (string or `null`)
- `factions` (object with integer reputations `-100..100` for `lowerLevels`, `upperLevels`, `security`, `blackMarket`, `revolution`, `cartel`)
- `inventoryCount` (integer)
- `displayCount` (integer)
- `smugglerBayCount` (integer)
- `maxItemHeat` (integer, highest Heat among all owned items)
- `ownedMachines` (sorted array of machine IDs)
- `queueRemaining` (integer, customers left today)
- `currentCustomerRole` (string or `null`)
- `currentOfferStatus` (string or `null`)
- `phase2Control` (integer, `0..100` Underground Exchange dominance after Buyout)
- `endingId` (string or `null`)

## Constants

| Constant | Value | Units | Evidence Source |
| :--- | :--- | :--- | :--- |
| `RENT_CYCLE_DAYS` | `7` | days | `EV-003` |
| `RENT_BASE` | `200` | credits | `EV-003` |
| `RENT_GROWTH.cozy` | `0.02` | ratio/cycle | `EV-003` |
| `RENT_GROWTH.normal` | `0.05` | ratio/cycle | `EV-003` |
| `RENT_GROWTH.hard` | `0.10` | ratio/cycle | `EV-003` |
| `RENT_GROWTH.redInk` | `0.10` | ratio/cycle | `EV-003` |
| `DEED_BASE_NORMAL` | `12000` | credits | `EV-004` |
| `DEED_RISE_START_DAY` | `50` | day | `EV-004` |
| `DEED_DAILY_RISE` | `50` | credits/day | `EV-004` |
| `DEED_CAP_NORMAL` | `17000` | credits | `EV-004` |
| `APPRENTICE_START_CREDITS` | `550` | credits | `EV-002` |
| `HEAT_COOLING_PER_NIGHT` | `18` | heat/night | `EV-005` |
| `HEAT_TIERS` | `[30, 55, 80, 100]` | heat | `EV-005` |
| `CONTRABAND_MARKUP_MIN` | `1.35` | multiplier | `EV-006` |
| `CONTRABAND_MARKUP_MAX` | `2.50` | multiplier | `EV-006` |
| `LUCK_BASE` | `0.00` | probability | `EV-006` |
| `LUCK_PERK` | `0.15` | probability | `EV-006` |
| `FRIDGE_DRINK_BONUS` | `1.20` | multiplier | `EV-012` |
| `AUG_SCANNER_ENERGY_COST` | `25` | energy/use | `EV-012` |
| `CRIME_ARREST_THRESHOLD` | `100` | crime points | `EV-006` |
| `CRIME_EXECUTION_THRESHOLD` | `160` | crime points | `EV-006` |
| `PERMIT_ENFORCEMENT_DAY` | `5` | day | `EV-015` |
| `PERMIT_COST` | `220` | credits | `EV-015` |
| `NIGHTLY_POWER_BASE_BILL` | `25` | credits/night | `EV-012` |
| `WATER_PURITY_THRESHOLDS` | `[0, 90, 96, 98, 99, 99.9]` | percent | `EV-011` |
| `SCAVENGE_TRAFFIC_PENALTY` | `-2` | customers next day | `EV-013` |
| `FACTION_MIN / FACTION_MAX` | `-100 / +100` | reputation | `EV-010` |

## Randomness (the tape order)

All gameplay randomness uses Mulberry32 seeded by an unsigned 32-bit integer (`seed`). Every call `rng.next()` returns a float in `[0, 1)` and appends that exact number to `tape`. In replay/verify mode (`createTapeRng({ tape })`), each `rng.next()` shifts the next recorded float; exhausting the tape or leaving unread values fails verification.

Draw order inside a day:
1. `OPEN_SHUTTER`:
   - Market event roll (if no active event or event expired): `1` draw for trigger, `1` draw for event selection.
   - Customer queue generation (`N` customers, where `N = clamp(4 + displayBonus + mirageBonus + (scavengedLastNight ? -2 : 0), 2, 10)`): for each slot, draws archetype, buyer/seller intent, item generation (category, purity/condition, fake roll, stolen/heat roll, contraband roll), and personality/budget jitter.
2. `OPEN` phase actions:
   - `INSPECT_SECURITY` (when a Security Officer arrives): `1` draw for Luck bypass, then `1` draw per unhidden stolen item against `heat / 100`.
   - `HAGGLE_OFFER`: deterministic acceptance check against customer's hidden reservation price and patience (zero extra RNG draws during haggling for crisp predictability!).
3. `NIGHT` phase (`SLEEP` or `SCAVENGE`):
   - `SCAVENGE`: `3` loot rolls from the Dumping Ground table (scrap, energy cell, broken machine, rare contraband).
   - `SLEEP`: `1` burglary roll if neither `alarm` nor `insurance` is active (`chance = min(0.45, 0.08 + 0.06 * uninsuredStreak)`), plus `1` draw for stolen item index if burglary hits.

Visual effects (CRT flicker, pixel portrait micro-blink, audio pitch jitter) NEVER read from the gameplay RNG tape.

## Order of operations in one step

`step(state, action, rng)` processes one discrete action in strict order:
1. **Terminal Guard**: If `state.phase === "GAME_OVER"`, reject mutating actions and return unchanged state with event `RUN_ENDED`.
2. **Phase Dispatch**:
   - `SETUP`:
     - `STOCK_DISPLAY` / `UNSTOCK_DISPLAY`: Move item between `inventory` and `displayCase`. **Rule (`EV-006`)**: if an item with `isContraband === true` is placed into `displayCase`, immediately trigger `INSTANT_ARREST` (`endingId = "arrest_display_contraband"`, `phase = "GAME_OVER"`).
     - `TOGGLE_NEON_SIGN`: Set active neon category sign (weights next-day seller spawns).
     - `MOVE_TO_SMUGGLER_BAY` / `REMOVE_FROM_SMUGGLER_BAY`: Requires owned `smuggler_bay` machine; hides item from Security inspections.
     - `BUY_MACHINE` / `BUY_PERMIT` / `BUY_INSURANCE` / `TAKE_MORTGAGE` / `PAY_BUYOUT` / `BUY_ENERGY_CELL` / `UPGRADE_MODULE`.
     - `OPEN_SHUTTER`: Advance `phase` from `SETUP` to `OPEN`, roll daily event, generate customer queue, load first customer.
   - `OPEN`:
     - `USE_TOOL`: Run tool `1–5` or `9` (`magnifier`, `serial`, `purity`, `contraband`, `aug_scanner`, `auto_scanner`) on current customer/item. `aug_scanner` deducts `25` `batteryEnergy` and reveals `isAug`.
     - `HAGGLE_OFFER`: Evaluate player price offer (for buying from seller OR selling to buyer). Hard lowballing/gouging (`>25%` off fair value) reduces customer patience by `2` and costs `-2` faction rep (`EV-016` / `EV-010`). Acceptance transfers item & credits; `patience <= 0` ends encounter.
     - `ACCEPT_DEAL` / `REJECT_CUSTOMER`: Close encounter and advance queue. Selling Dr. Jackson his own bought item at markup is blocked (`EV-015`).
     - `CALL_SECURITY`: If customer is on `wantedList` (including Fake Cop!), arrest succeeds -> award bounty, `+10` Security rep, `-10` Black Market/Revolution rep (if resistance-affiliated). False alarm -> `-12` Security rep & `50` credit fine.
     - `SHOOT_AUG`: If `customer.isAug === true` -> neutralize threat, `+150` hazard bounty, `+8` Security rep. If human -> `-400` fine, `-40` Security rep, `+45` `crimeValue`!
     - `RESOLVE_INSPECTION`: Handles Security Officer inspection (`accept_search` or `bribe`). Checks `hasBusinessPermit` after `PERMIT_ENFORCEMENT_DAY`. Evaluates unhidden contraband & stolen Heat rolls; updates `crimeValue` & `securityRecordCount`.
     - When `queue.length === 0`, automatically transition `phase` to `CLOSE`.
   - `CLOSE`:
     - Player may still hide items in `smugglerBay`, pay off bills, or buy buyout/mortgage.
     - `START_NIGHT`: Transition `phase` to `NIGHT`.
   - `NIGHT`:
     - `SLEEP` or `SCAVENGE`:
       1. If `SCAVENGE`, roll 3 Dumping Ground finds and set `scavengedLastNight = true`; else `scavengedLastNight = false`.
       2. **Power Bill**: Calculate `powerBill = ownedMachines.includes('power_hijack') ? 0 : NIGHTLY_POWER_BASE_BILL + 5 * activePoweredMachines`. If `credits >= powerBill`, deduct and set `powerPaid = true`; else `powerPaid = false`. (If `power_hijack`, `+4` `crimeValue` per night.)
       3. **Recharger**: Only runs if `powerPaid === true` (exact `EV-012` rule); adds `+50` `batteryEnergy` (up to max cell capacity `100 * batteryCells`).
       4. **Overnight Machines**: Run in deterministic order (`fridge`, `moisture_farm`, `water_purifier`, `furnace`, `agewell`, `mirage_projector`). Each deducts its energy cost from `batteryEnergy` if sufficient; skips if battery empty.
       5. **Heat Cooling**: Every owned item (inventory + display + smuggler bay) reduces `heat = Math.max(0, heat - 18)`.
       6. **Burglary Check**: If sleeping without `alarm` and without active `insurance`, increment `uninsuredStreak` and roll burglary; else reset `uninsuredStreak = 0`. Insurance consumes 1 day.
       7. **Weekly Rent & Mortgage**: If `day % 7 === 0`:
          - Deduct `rentAmount` (unless shop already bought out!). If insufficient credits: if `!rentGraceUsed`, set `rentGraceUsed = true`; else trigger `GAME_OVER` (`eviction_rent`). When paid, escalate `rentAmount = Math.round(rentAmount * (1 + rentGrowth))`.
          - If `mortgageRemaining > 0`, deduct weekly mortgage installment (`min(mortgageRemaining, mortgageWeekly)`). Failing installment triggers `GAME_OVER` (`mortgage_default`). Reaching `0` completes Buyout!
       8. **Advance Day**: `day += 1`. Update `deedPrice` if `day > DEED_RISE_START_DAY` (`min(cap, base + (day - 50) * 50)`). Reset `phase` to `SETUP` (unless terminal).
3. **End-State Check**:
   - `crimeValue >= 160` -> `GAME_OVER` (`execution_crime`).
   - `crimeValue >= 100` -> `GAME_OVER` (`arrest_crime`).
   - Any of `lowerLevels`, `upperLevels`, `security`, `blackMarket` `<= -100` -> `GAME_OVER` (`faction_collapse_<id>`).
   - If Buyout completed and `phase2Control >= 100` -> `VICTORY_PHASE2` with faction-aligned station ending!

## Quirks

1. **Display Case Contraband Trap (`EV-006`)**: Putting ANY contraband item into the Display Case causes immediate arrest without waiting for an officer visit — preserved verbatim.
2. **Unpaid Power Halts Recharger (`EV-012`)**: Even if the player owns Energy Cells, if nightly power service cannot be paid, the Recharger delivers `0` charge that night.
3. **Dr. Jackson Anti-Arbitrage (`EV-015`)**: Items purchased from Dr. Jackson carry `originNpc: "dr_jackson"` and cannot be resold back to him at markup (matches Steam Xmas patch fix).
4. **Fake Cop Exposure (`EV-007`)**: The dirty-uniform inspector is actually a Wanted fugitive; submitting to search lets him steal contraband without issuing a fine, while pressing Call Security exposes and arrests him for a bounty!
5. **Exact Heat Cooling (`EV-005`)**: Stolen Heat drops by exactly `18` per night regardless of tier; a Tier-4 (`100` heat) item takes `6` full nights to reach `0` heat (`100 -> 82 -> 64 -> 46 -> 28 -> 10 -> 0`).

## Not modelled, and why that is safe

- **Mouse cursor drag-and-drop coordinates & physics**: Replaced by explicit slot actions (`STOCK_DISPLAY`, `MOVE_TO_SMUGGLER_BAY`). Cannot change economy, heat, rent, or ending traces.
- **Audio synthesis & CRT visual shader state**: Purely cosmetic presentation in `src/ui/`; reads zero draws from gameplay RNG.
- **Steam Achievements & Holiday Cosmetic Posters**: Out of core simulation scope; tracked separately in UI metadata if needed.

## Coverage

Verified across the 6 golden cases in `games/deep-space-pawnshop/cases/`:
- All 4 daily phases (`SETUP`, `OPEN`, `CLOSE`, `NIGHT`)
- Counterfeit detection, water purity upgrades (6 tiers), Fridge `+20%` drink bonus, Water Crisis multiplier
- Bidirectional buy & sell haggling + patience exhaustion + reputation impact
- Stolen item Heat cooling (`-18/night`) across multiple nights + Smuggler's Bay protection + Display Case instant arrest
- Security inspection (normal, shady bribe, fake cop exposure), Business Permit enforcement, Wanted List bounty
- Aug Scanner (`25` energy) + hostile Aug neutralization
- Nightly Dumping Ground scavenging traffic penalty + Recharger power-bill halt + Alarm burglary prevention
- Day 7 rent escalation (`+5%`), Loan Shark Mortgage, Cash Buyout, Phase 2 Underground Exchange victory, and 3 distinct loss endings (`eviction_rent`, `faction_collapse`, `arrest_crime`).

## Not covered

- Real binary-captured recordings from Steam AppID 4348910 (replace `scripts/record.mjs` input generator with a local REA capture adapter when running on a machine with the original Windows build).
- Full 17-ending branching narrative scripts (5 core win/loss endings + 4 faction collapse variants = 9 distinct endings implemented and verified).
- Multiplayer / cloud leaderboard sync.

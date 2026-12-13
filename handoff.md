# Handoff: AI Rival Overhaul (fairness, personalities, alliances, smarter fronts)

Result of a design grilling session (2026-12-13). Every decision below was confirmed by the owner. Exact numbers are listed as starting points and should be tuned in the headless simulation, not by feel.

## 1. Goal

**The main problem: the AI feels unfair or too punishing (dogpiles, sudden betrayals).**
The aim is to make the AI *smarter, not stronger*. Rivals should be coherent, readable and distinct. Every hostile act against the player must be telegraphed in advance. Overall pressure on the player should stay the same or drop, and the headless sim must confirm this.

## 2. Current state (facts from the code, Dec 2026)

E = `src/game/engine.ts`, T = `src/game/types.ts`

- **AI loop.** All AI logic is inline in `updateAi` (E:4469-4652). It runs every frame with a per-realm think timer: `aiThinkInterval` × era pace × random jitter, and ×1.35 for minor realms.
- **Personalities are shallow.** `AIPersonality = Expansionist | Fortifier | Corsair | Diplomat` (T:349), assigned round-robin (E:517, 545). Each one only nudges a few caps and thresholds (E:4519, 4527, 4535, 4550, 4589, 4621; acceptance E:3242-3246; relation equilibrium E:5883).
- **Targeting.** An AI picks the neighbour with the best raw troop ratio (E:4608-4650). It ignores forts, terrain, regiments and relations, and has no memory of its target.
- **The AI never:**
  - defends
  - entrenches
  - uses corridors
  - upgrades towns
  - sets tax
  - spends influence
  - chooses tech
- **AIs fight each other** (findNeighborRealms, E:4654), but there is **no AI-AI diplomacy**.
- **Bugs and exploits:**
  - The dogpile count (`activeAttacksOnPlayer`) is computed once per frame and never incremented, and it counts offensives rather than realms (E:4470).
  - The neutral-expansion `continue` skips war *and* betrayal (E:4561-4574). The owner wants to keep the calmer early game, see §3.6.
  - `FORMAL_PACT` via Influence only checks relation ≥ −20: no strength check and no 3-pact cap (E:6150-6226).
  - `relationToPlayer` is never read by the AI.
  - Minor realms always accept pacts.
- **Pacts:**
  - Expiry is followed by only a gold "expired peacefully" alert (E:4436-4449), and the AI may attack about 2s later. This is the likely source of the "sudden betrayal" feeling.
  - Real betrayals: last 80s of the pact only, AI needs 2.5× troops, 4% × aggression roll per think, then a 12s warning (E:4582-4606).
- **Campaign stages.** `expandIntoContinentalTheater` resets the world and spawns fresh AIs (E:6279, 6306, 6483). No AI survives a stage change.
- **Saves.** `exportSaveData`/`importSaveData` deep-copy realms, pacts, offensives, regiments and structures (E:6511-6626). There is no save version field.
- **Tooling.** No tests and no test script. All randomness uses `Math.random`.
- **Performance hot spot.** `processOffensives` does a full-grid `findBorderCells` per offensive per step (E:3642-3700). The AI think cost itself is modest.
- **AI intents debug.** `debug.showAiIntents` (renderer.ts:2560-2594) only draws existing offensives; no intents are computed.

## 3. Decisions

### 3.1 Phasing (in this order)
0. **Cleanup and foundations:**
   - Extract the AI into `src/game/ai/`.
   - Add seeded RNG.
   - Build the headless AI-vs-AI sim harness.
   - Add Vitest.
   - Fix the dogpile counting bug.
   - Fix the Formal Pact cap.
1. **Fairness layer:**
   - War and peace states, declarations and countdowns.
   - Warnings before every hostile move.
   - Pact and betrayal rework.
   - Relations drive AI behaviour.
   - Soft dogpile cap.
2. **Smarter fronts:** target commitment, target scoring, defence, frontline placement.
3. **Deep personalities:** full weight profiles.
4. **Alliances and coalitions:** player-AI and AI-AI alliances, N×N relations, threat-based coalitions.

Ship one PR per phase (or smaller). Each phase must pass the sim metrics in §4 before the next one starts.

### 3.2 Architecture
- The AI lives in `src/game/ai/` as a **utility/scoring module**. It reads a read-only snapshot of the game state and returns *intended actions*. `engine.ts` validates and applies them.
- Personality = a **weight vector** consumed by the scoring functions. There are no per-personality code branches beyond the hard rules (e.g. a Diplomat never betrays).
- Seeded RNG is injected (no `Math.random` in AI code) so sim runs are reproducible.

### 3.3 War and peace (new)
- **New state:** every pair of realms is in exactly one of Peace, Declared (countdown), War or Truce.
- **Declarations:**
  - Attacking a realm you are at peace with requires a **declaration** followed by a countdown: **30 / 20 / 12s** (Squire / Lord / Sovereign).
  - The rules are **symmetric**: the player must declare too.
  - Neutral land needs no declaration.
- **Exceptions to the countdown:**
  - A realm already at war with you can be attacked immediately.
  - You can counter-attack an aggressor instantly.
  - Allies joining a *defensive* war skip the countdown. Allies joining an *offensive* must declare.
- **Player UX:**
  - An attack order on a realm at peace opens a confirmation: "Declare war on X? Attack begins in 20s".
  - If confirmed, the order is queued and launches automatically when the countdown ends.
  - There is also a **Declare War** button in the Council and the hover panel.
- **Claims:**
  - Declaring war without a Fabricated Claim costs relation with every realm that knows you.
  - A claim removes that penalty. It keeps its current +10% assault bonus.
  - Expansionist AIs fabricate claims before their wars, which gives the player an extra early warning.
- **Breaking agreements:** breaking a pact, or attacking during a truce, costs a big relation penalty with every realm.
- **Ending wars:**
  - **War exhaustion** builds up from losses and time.
  - Once exhaustion is high enough, the AI offers or accepts a **white peace**. Territory stays where the fighting left it; there is no land ceding and no payments.
  - Peace is followed by a **120s truce**.
- **Player peace:**
  - A **Sue for Peace** action in the Council. It is free, and acceptance depends on the AI's exhaustion and personality.
  - The AI can also offer peace via a **Royal Dispatch**, which the player can accept or refuse.

### 3.4 Pacts and betrayal
- **A betrayal needs a reason:** low relation or a grudge. **A Diplomat never betrays.** An Expansionist betrays if relation < 0.
- **Betrayal warning:** 12s → **30s**.
- **Pact expiry:** a **20s notice before expiry**, with an offer to renew.
- **After a pact ends:** the former partner can't attack for **30s**.
- **Formal Pact via Influence:** stays a guaranteed paid pact, but now enforces the **3-pact cap** and the relation gate.

### 3.5 Dogpile (attacks on the player)
- Count **distinct realms** at war with or attacking the player, not offensives. Update the count **immediately** within a frame.
- **Soft cap.** The base limit stays at **1 / 2 / 2**. Each attacker beyond the limit needs a much larger advantage: **×1.6** per extra attacker, or **×1.3** for coalition members. A dogpile is therefore rare but possible.

### 3.6 Neutral land phase (kept)
- While an AI borders neutral land, **offence and betrayal wait**, which keeps the calmer early game.
- **Always active regardless:**
  - defence
  - regiment entrenchment
  - joining wars for allies
  - pact renewals
- The existing early grace period (`earlyGraceSec`) stays.

### 3.7 Relations
- Relations become a **full N×N table** across all realms. Every realm tracks its opinion of every other realm, using the existing modifiers plus attacks, pacts, claims, shared enemies and declarations.
- Relations **drive AI behaviour**: who an AI targets, whether it betrays, alliance eligibility, and coalition membership. Diplomacy genuinely buys safety.

### 3.8 Smarter fronts (in scope)
- **Target commitment:** an AI keeps its target for a minimum time instead of re-picking randomly.
- **Target scoring:** weighs land value, defences (forts, garrisons, terrain), troops, relations, distance and personality weights.
- **Defence:** sends regiments to threatened borders and uses `ENTRENCH`.
- **Frontline placement:** forts, garrisons and outposts go on real frontlines and chokepoints, not random spots.
- **Out of scope for now:** supply-aware retreat, AI corridors, smarter fleet targeting.

### 3.9 Personality profiles (design target; numbers come from the sim)
| Personality | Behaviour |
|---|---|
| **Expansionist** | Starts wars often, targets valuable weak land, betrays if relation < 0, tolerates long wars, fabricates claims before wars. |
| **Fortifier** | Rarely starts wars, builds heavy forts, eagerly joins defensive alliances, makes peace quickly. |
| **Corsair** | Short raiding wars against coastal or caravan-rich realms, prefers cavalry RAID, makes peace quickly after looting. |
| **Diplomat** | Never betrays, organises alliances and coalitions, mostly fights as an ally or coalition member. |

The four archetypes stay; there are no new ones. The tutorial keeps all-Diplomat AIs.

### 3.10 Alliances
- **Formation:** a new **Alliance** diplomatic action, separate from the timed Pact.
  - Costs **70 Influence** and needs relation **≥ +40**.
  - The player can have **at most 2** alliances. Minor realms can be allies and count toward that limit.
  - Includes non-aggression.
  - Lasts until relation drops **below +10** or someone breaks it (with a warning).
- **Defensive by default:** an ally joins automatically when its partner is attacked.
- **Offensive help:** asking an ally to join an attack costs **40 Influence**. An AI ally joins only if it serves its own interest (shared enemy, good odds).
- **Control and land:** the player cannot command allied units. Conquered land goes to whoever takes it.
- **AI-AI alliances** follow the same rules.
- **Minor realms** still accept pacts readily.

### 3.11 Coalitions
- **Trigger: threat-based.** A realm becomes a threat through its land share, recent conquests and aggression toward neighbours. A coalition forms when 2 or more realms that fear the threat band together.
- **The player can be targeted with no special restrictions**, but coalitions are **announced publicly**, so they obey the warning rule.
- **Members:**
  - agree on one target
  - won't attack each other
  - get a targeting bonus against that target
  - **each declare war separately** (normal countdown)
  - remain subject to the soft dogpile cap, with the reduced ×1.3 multiplier
- **Break-up:** when the target's threat falls below a threshold, or when a member makes a separate peace.

### 3.12 Visibility
- **Royal Dispatches and the hover tooltip** surface AI intent and grudges, e.g. "Castile masses troops on your border" or "Aragon resents your claim".
- **Notifications** cover wars, alliances and coalitions that involve **you, your allies or your neighbours**. Everything else goes to a **diplomacy log** in the Council.
- `debug.showAiIntents` should show the real computed intents from the new AI module.

### 3.13 Campaign stages and saves
- **Between stages:**
  - Fresh AIs are spawned each stage, as now.
  - A new **Realm Reputation** score carries over: pacts honoured or broken, wars started, and so on. It sets starting relations with all new realms in the next stage.
- **Saves:**
  - Add a **save version** number.
  - Migrate old saves: peace everywhere, relations from personality defaults, no alliances or coalitions, neutral reputation.
  - New save state: war/peace state per pair, countdowns, truces, war exhaustion, the N×N relations table, alliances, coalitions, target commitments and reputation.

### 3.14 Tutorial
- AIs **never declare war on the player** in the tutorial.
- Add one step that teaches declaring war (and shows the countdown), and one that shows **Sue for Peace**.
- Everything else goes in the Codex (`src/data/guideData.ts`).

## 4. Done criteria (checked by the headless sim)
- **100%** of attacks on the player are preceded by a warning: a declaration countdown, a betrayal notice, or the pact-expiry notice and grace period.
- The **average and maximum number of realms at war with the player at once** are reported against today's AI baseline, and are **equal or lower**.
- **Personalities differ clearly** in wars started, betrayals, forts built and alliances formed.
- **AI-vs-AI wars, peaces and alliances** happen at least once per typical game.
- **Performance:** AI work stays **≤ ~2ms per frame** on the Stage IV map (360×210, 17 realms). Threat, relations and border data are cached and recomputed on a schedule. Measured in the harness.
- Vitest unit tests cover the scoring functions, the state transitions (peace → declared → war → truce) and save migration.

## 5. Open items and tuning backlog (not blocking)
- Exact numbers: personality weight vectors, war-exhaustion rates, white-peace thresholds, the coalition threat threshold, target commitment duration, and the "claimless declaration" relation penalty.
- Whether `forceAcceptPacts` and `freezeAi` should cover the new actions. Recommendation: yes. `forceAcceptPacts` should also apply to Alliance and Sue for Peace.
- The title-screen demo uses the same AI. Check that it still looks lively with the declaration countdowns.
- Optimising `processOffensives` (full-grid scan per offensive) is **not** in scope, unless the 2ms budget can't be met without it.

## 6. Key files
- `src/game/engine.ts`: `updateAi` (4469), `updatePacts` (4436), `interactDiplomacy` (3187), `performDiplomacyAction` (6150), `processOffensives` (3642), relation drift (5883), stage transition (6279), save import/export (6511).
- `src/game/types.ts`: Realm (448), DifficultyConfig (426, values 1394), pacts (615), personality (349), debug flags (287).
- `src/data/simulationData.ts`: diplomacy costs (~500).
- `src/components/StatecraftCouncil.tsx`, `TacticalHud.tsx`, `SovereignVaultDrawer.tsx`: diplomacy UI, pact status, dispatches.
- `src/game/renderer.ts`: AI intents overlay (2560), pact borders (603).

## 7. Bug-hunt fix pass (status as of 2026-12-13)
- The audit's Critical and High bugs and the critical performance fixes (P1–P4) are in the working tree. These include the fort aura, the war-confirm modal and alerts moved to the top level of `App.tsx`, the map rasterizer and Caspian Sea fixes, alliance stability, Influence refunds, treaty/war mutual exclusion, cache and save fixes, and caching the static map layer. Most medium/low items are also done.
- Regression tests: `src/game/ai/__tests__/regressions.test.ts`.
- Verified: `bun run lint` passes, `bun run test` passes (26/26), `bun run build` passes. `bun run sim:ai` shows 0 unwarned attacks on the player in all 4 scenarios, and AI p95 is ≤ 0.26ms on `world_atlas`.
- Not individually re-verified after the session break: the long tail of low-priority UI items from the audit (tutorial step counting, mobile drawer overlap, Codex copy counts). Check these in the browser.

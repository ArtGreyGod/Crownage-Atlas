export interface RuleCard {
  id: string;
  index: string;
  title: string;
  summary: string;
  keyFormula: string;
  proTip: string;
}

export interface UpgradeComparison {
  id: string;
  category: 'Quality of Life' | 'Game Mechanic';
  title: string;
  crownageFriction: string;
  atlasSolution: string;
  impact: string;
}

export const HOW_TO_PLAY_RULES: RuleCard[] = [
  {
    id: 'growth',
    index: '01',
    title: '30-Minute Grand Campaign Growth Curve',
    summary:
      'Matches are tuned for deliberate 30–40 minute grand campaigns (with 1x / 2x / 3x speed control). Phase I Slow Opening (0:00–4:00) builds calmly at 0.22x–0.30x; Phase II Steady War (4:00–22:00) holds flat and measured at 0.30x–0.37x with zero runaway spikes; Phase III Endgame Surge (22:00+ or 52% land) ramps smoothly up to 0.96x so major empires can finish decisively.',
    keyFormula: 'P1 Slow 0.22–0.30x (0–4m) · P2 Steady 0.30–0.37x (4–22m) · P3 Endgame 0.38–0.96x',
    proTip:
      'Because reserve pools refill over minutes rather than seconds, preserving troops with Entrenched Regiments, Garrisons, and Supply Lines beats mindless attrition.',
  },
  {
    id: 'regiments',
    index: '02',
    title: 'Field Regiments & Wargame Multi-Select',
    summary:
      'Press Muster (2) to deploy up to 6 physical Field Regiments onto the map with NATO counters, Morale bars, and Supply Lines. Hold Shift+Drag to marquee-box select multiple Regiments or Garrisons, Shift+Click to toggle units, double-click a Regiment to grab all of its class, or press Shift+A to select your entire army for coordinated formation marches.',
    keyFormula: 'Shift+Drag Box Select · Shift+Click Toggle · Shift+A All · Double-Click Class',
    proTip:
      'Selected Regiment groups fan out cleanly into formation when marching and can switch stances (Assault / Entrench / Raid) or Reinforce together in one click.',
  },
  {
    id: 'supply',
    index: '03',
    title: 'Supply Lines, Encirclement & Outposts',
    summary:
      'Every Field Regiment draws Supply from your nearest Capital, Town, or Temporary Outpost. Supplied units recover Morale and trickle-reinforce; Stretched units suffer -10% power; Cut-Off units encircled behind enemy lines (or raided by enemy Cavalry) lose -35% power and suffer steady morale drain and attrition.',
    keyFormula: 'Outpost: 60g · 2-Min Forward Supply Depot · +25% Attack · Cut Off: -35% Power',
    proTip:
      'Drop a 2-minute Temporary Outpost (5) right behind a deep invasion or naval beachhead to keep your advancing Regiments fully supplied.',
  },
  {
    id: 'corridors-garrisons',
    index: '04',
    title: 'Assault Corridors & Forward Garrisons',
    summary:
      'Drag free Assault Corridors (3, up to 3 lanes) to channel border attacks along a tight axis with +18% offensive punch. Place Forward Garrisons (4, 80g + troops) to station entrenched local detachments (+35% def) that absorb enemy pushes and can Reinforce, Sortie [E], or Recall.',
    keyFormula: 'Corridor: Free (+18% Punch) · Garrison: 80g + Troops (+35% Def, Radius 8)',
    proTip:
      'Combine an Assault Corridor with a Siege Corps Regiment and a forward Outpost to crack stubborn Border Forts on Highland Ridges.',
  },
  {
    id: 'caravans',
    index: '05',
    title: 'Royal Treasury, Town Upgrades, Sea Convoys & Landmarks',
    summary:
      'Click your Treasury readout to open the Royal Economy ledger: switch Tax Policy (Low / Balanced / War Tax), issue War Bonds (+220g emergency cash), or raise Mercenary Levies. Click any Town or Capital on the map to specialize it into a Market Hub (+45% caravans), Royal Granary (+15% growth & +8 supply), or Guild Mint (+5.5g/s & +20% def). Capture map Resource Landmarks and link Coastal Ports for Maritime Trade Convoys.',
    keyFormula: 'Market 120g · Granary 110g · Mint 150g · War Bond +220g · Levy 120g -> +360',
    proTip:
      'Hostile fleets can raid Sea Convoys mid-voyage and Cavalry Raiders can ambush land caravans—protect your richest trade corridors and contest high-yield Resource Landmarks early.',
  },
  {
    id: 'forts-ports-pacts',
    index: '06',
    title: 'Border Forts, Coastal Ports, Alliances & War Declarations',
    summary:
      'Border Forts (7, 145g) project a +65% defense ring; Coastal Ports (8, 135g) launch fleets [F] and sea convoys. Attacking a realm at peace requires a symmetric War Declaration (30 / 20 / 12s countdown on Squire / Lord / Sovereign) unless counter-attacking; neutral land needs none. Open Statecraft Council (C) → Diplomacy for Pacts (max 3, 20s expiry notice, 30s betrayal warning + 30s grace), Military Alliances (70 Inf, Relations ≥ +40, max 2, automatic defensive entry, 40 Inf offensive Call to Arms), Casus Belli Claims, or White Peace (120s truce).',
    keyFormula: 'Declare 30/20/12s · Pact Cap 3 · Alliance 70 Inf (Cap 2) · Call Ally 40 Inf · Truce 120s',
    proTip:
      'Fabricate a Claim (30 Inf) before declaring war to waive the -10 global Relations and Realm Reputation penalty and gain +10% assault force.',
  },
  {
    id: 'seasons-stability',
    index: '07',
    title: 'Seasons, Realm Stability & Settlement Limit',
    summary:
      'Campaigns unfold across historical years and 4 Seasons: Spring (+14% growth), Summer (+14% march speed), Autumn (+25% harvest tax & trade), and Winter (-22% march speed, +24% highland/forest defense, harsh attrition on cut-off Regiments). Your Capital, Towns, and Ports count against your Settlement Limit (starts at 4); exceeding it or fighting prolonged unprovoked wars drains Stability (Golden 80%+ grants +12% all yields; Unrest <45% & Crisis <25% slash output).',
    keyFormula: 'Golden ≥80% (+12%) · Unrest <45% (-16%) · Crisis <25% (-35% & Desertion)',
    proTip:
      'Expand Settlement Limit via Civics (Feudal Charters, Provincial Estates) and the Crown Administration policy, and avoid launching deep winter pushes without a forward Outpost.',
  },
  {
    id: 'statecraft-legacies',
    index: '08',
    title: 'War Exhaustion, Coalitions, Statecraft & Stage Reputation',
    summary:
      'Press C to open the Imperial Statecraft Council for Techs, Civics, Policies, Diplomacy, and Legacy Paths. Prolonged wars build War Exhaustion until rivals offer or accept status-quo White Peace (120s truce). Rapid conquest and aggressive wars generate threat, prompting rival neighbors to form announced Coalitions that coordinate separately declared wars. Honoring pacts and alliances raises your Realm Reputation, shaping initial relations in subsequent campaign stages.',
    keyFormula: 'Victory: 75% Land OR 3/4 Legacy Paths + 45% Land · White Peace keeps current borders',
    proTip:
      'Keep your Realm Reputation positive and maintain at least one defensive Alliance so ambitious Expansionist or Coalition rivals think twice before declaring war.',
  },
];

export const CROWNAGE_UPGRADES: UpgradeComparison[] = [
  {
    id: 'field-regiments',
    category: 'Game Mechanic',
    title: 'Controllable Field Regiments with Morale, Stances & Supply Lines',
    crownageFriction:
      'Abstract territory-only border pushes lack unit identity, logistics, flanking, and real tactical maneuvering between battles.',
    atlasSolution:
      'Introduces deployable Infantry Vanguards, Cavalry Raiders, and Siege Corps with visible NATO counters, Assault/Entrench/Raid stances, flanking morale routs, and Town/Outpost Supply Lines that can be encircled or raided.',
    impact: 'Elevates every front into a detailed, combined-arms operational war.',
  },
  {
    id: 'grand-30min-pacing',
    category: 'Game Mechanic',
    title: '30-Minute Grand Campaign Pacing (Slow Opening → Flat Mid-War → Endgame)',
    crownageFriction:
      'Fast mid-game army refills turn matches into frantic 5–10 minute snowballs where strategic preparation barely matters.',
    atlasSolution:
      'Holds Phase I (0–4m) slow (0.22–0.30x), locks Phase II (4–22m) on a steady, non-spiking plateau (0.30–0.37x), and reserves the Endgame Surge for 22m+ or 52% land control—paired with 1x / 2x / 3x speed controls.',
    impact: 'Delivers authentic 30+ minute campaigns where sieges, supply cuts, and diplomacy truly pay off.',
  },
  {
    id: 'micro-warfare',
    category: 'Game Mechanic',
    title: 'Assault Corridors, Forward Garrisons & 2-Minute Supply Outposts',
    crownageFriction:
      'Pure global-pool border pushing limits players from shaping directional breakthroughs or fortifying forward staging zones.',
    atlasSolution:
      'Pairs free draggable Assault Corridors (+18% focused blitz lanes), clickable Forward Garrisons (+35% local defense + Sorties), and 2-minute Temporary Outposts acting as forward Siege & Supply Depots.',
    impact: 'Gives commanders full spatial control over both offense and defense.',
  },
  {
    id: 'vector-real-maps',
    category: 'Quality of Life',
    title: 'True Vector Cartography on 6 Real-World Theaters',
    crownageFriction:
      'Blocky pixel-raster maps blur when zoomed into tight straits and islands, reducing readability during precise coastal landings.',
    atlasSolution:
      'Projects fast Natural Earth 1:50m real-world vector coastlines across 6 theaters (Iberian Strait, Japan, Korean Peninsula, Italian Peninsula, Great Britain, Aegean Basin) scaled for 14-realm grand campaigns with real rivers, mountain ranges, and strategic Economic Landmarks.',
    impact: 'Razor-sharp map legibility at any zoom level on authentic geographic chokepoints.',
  },
  {
    id: 'battle-odds',
    category: 'Quality of Life',
    title: 'Live Battle Odds Including Regiments, Garrisons & Terrain',
    crownageFriction:
      'Hidden combat attrition math punishes beginners who attack uphill or into fortified zones without knowing the modifiers.',
    atlasSolution:
      'Hovering any border computes honest local combat odds factoring terrain (+25%/+50%), Forts (+65%), Enemy Field Regiments, stationed Garrisons, Corridors (+18%), and Outposts (+25%).',
    impact: 'Makes every tactical modifier immediately learnable right on the battlefield.',
  },
  {
    id: 'pact-timers',
    category: 'Quality of Life',
    title: 'Telegraphed Declarations, Alliances, Coalitions & N×N Diplomacy',
    crownageFriction:
      'Unannounced surprise dogpiles, opaque AI decisions, and sudden post-pact backstabs feel arbitrary without diplomacy telemetry.',
    atlasSolution:
      'Tracks an N×N relations & war/truce ledger across every realm: symmetric War Declarations with 30/20/12s countdowns, 30s betrayal & 20s pact-expiry notices with 30s grace, defensive Military Alliances, War Exhaustion White Peace, threat Coalitions, and Royal Dispatches revealing AI intents.',
    impact: 'Every hostile move is telegraphed cleanly while diplomacy genuinely buys deterrence and allies.',
  },
  {
    id: 'civ-grand-simulation',
    category: 'Game Mechanic',
    title: 'Seasons, Stability, Tech/Civic Trees, Social Policies & Legacy Paths',
    crownageFriction:
      'Arcadey territory painters lack long-term empire building, seasonal campaign rhythms, domestic stability tradeoffs, and multi-track victory paths.',
    atlasSolution:
      'Layers a Civilization-inspired grand simulation over real-time warfare: 4 distinct Seasons with winter attrition, Settlement Limit & Realm Stability, dual Science/Culture trees, slottable Social Policy Cards, periodic Royal Dispatches, and 4 Legacy Paths leading to Grand Imperial Legacy Victory.',
    impact: 'Turns every match into a deep, emergent historical chronicle rather than an arcadey rush.',
  },
];

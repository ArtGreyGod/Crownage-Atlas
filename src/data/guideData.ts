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
    title: 'Border Forts, Coastal Ports & Influence Diplomacy',
    summary:
      'Border Forts (7, 145g) project a permanent +65% garrison ring stacking with Timberland (+25%) and Highlands (+50%). Coastal Ports (8, 135g) launch amphibious fleets [F] and sea convoys. Open Statecraft Council (C) → Diplomacy to spend Diplomatic Influence on Cultural Exchanges, Trade Charters, Formal Pacts, Casus Belli Claims (+10% assault, -50% War Weariness), or Incite Unrest (-24 rival Stability).',
    keyFormula: 'Exchange 35 Inf · Charter 45 Inf · Pact 55 Inf · Claim 30 Inf · Unrest 65 Inf',
    proTip:
      'Signing a Trade Charter lets your Towns and Ports run profitable cross-border caravans and sea convoys without committing to a full non-aggression Pact.',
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
    title: 'Tech Tree, Civic Tree, Policies & Grand Legacy Victory',
    summary:
      'Press C to open the Imperial Statecraft Council. Science unlocks 6 military/logistics Technologies (Star Fortifications, Siege Engineering, Quartermaster Logistics, Standing Armies); Culture unlocks 6 Civics, up to 4 slottable Social Policy Cards, and higher Settlement Limits. Respond to periodic Royal Dispatches and complete 3 of 4 Legacy Paths + 45% land for a Grand Imperial Legacy Victory (alternative to 75% Military Domination).',
    keyFormula: 'Victory: 75% Land Domination OR 3/4 Legacy Paths + 45% Theater Land',
    proTip:
      'Each completed Legacy Path also grants a permanent Golden Age empire bonus for the rest of the campaign.',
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
    title: 'Influence Diplomacy, Trade Charters & Casus Belli',
    crownageFriction:
      'Binary war-or-truce diplomacy leaves little room for soft power, covert disruption, or trade partnerships.',
    atlasSolution:
      'Introduces a live Diplomatic Ledger with dynamic relations (-100..+100) and Diplomatic Influence actions: Cultural Exchange, Trade Charters, Formal Pacts, Fabricated Claims, and Inciting Unrest.',
    impact: 'Transforms diplomacy into an active grand-strategy lever alongside military operations.',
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

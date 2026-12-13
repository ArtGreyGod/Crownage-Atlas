import {
  CivicDef,
  CivicId,
  LegacyPathId,
  NarrativeEventTemplate,
  PolicyDef,
  PolicyId,
  SeasonConfig,
  SeasonId,
  TechDef,
  TechId,
} from '../game/types';

export const SEASON_ORDER: SeasonId[] = ['SPRING', 'SUMMER', 'AUTUMN', 'WINTER'];
export const SEASON_DURATION_SEC = 28; // 4 seasons = 112s per historical year
export const START_YEAR = 1440;

export const SEASONS: Record<SeasonId, SeasonConfig> = {
  SPRING: {
    id: 'SPRING',
    label: 'Spring',
    shortLabel: 'SPR',
    accent: '#34D399',
    growthMult: 1.14,
    taxMult: 1.0,
    moveMult: 1.0,
    winterDefenseBonus: 0,
    winterAttrition: 0,
    summary: 'Thaw & Renewal · +14% troop growth across settled provinces',
  },
  SUMMER: {
    id: 'SUMMER',
    label: 'Summer',
    shortLabel: 'SUM',
    accent: '#FBBF24',
    growthMult: 1.0,
    taxMult: 1.0,
    moveMult: 1.14,
    winterDefenseBonus: 0,
    winterAttrition: 0,
    summary: 'Campaign Season · +14% Regiment march speed & crisp offensive tempo',
  },
  AUTUMN: {
    id: 'AUTUMN',
    label: 'Autumn',
    shortLabel: 'AUT',
    accent: '#F97316',
    growthMult: 1.04,
    taxMult: 1.25,
    moveMult: 1.0,
    winterDefenseBonus: 0,
    winterAttrition: 0,
    summary: 'Harvest & Tithes · +25% tax gold, caravan revenue, and sea trade',
  },
  WINTER: {
    id: 'WINTER',
    label: 'Winter',
    shortLabel: 'WIN',
    accent: '#7DD3FC',
    growthMult: 0.86,
    taxMult: 0.92,
    moveMult: 0.78,
    winterDefenseBonus: 0.24,
    winterAttrition: 1.0,
    summary: 'Deep Winter · -22% march speed, +24% highland/forest defense, harsh attrition on cut-off Regiments',
  },
};

export const TECH_TREE: TechDef[] = [
  {
    id: 'iron_stirrups',
    name: 'Iron Stirrups & Shock Saddle',
    age: 1,
    cost: 65,
    prereq: null,
    effectSummary: '+20% Cavalry speed & +15% Cavalry plains shock attack',
    icon: 'cavalry',
  },
  {
    id: 'masonry_bastions',
    name: 'Star Fortifications',
    age: 1,
    cost: 75,
    prereq: null,
    effectSummary: '+22% Fort & Garrison defense, +1 Settlement Limit',
    icon: 'fort',
  },
  {
    id: 'cartography_carracks',
    name: 'Oceanic Cartography',
    age: 2,
    cost: 115,
    prereq: 'masonry_bastions',
    effectSummary: '+30% Fleet & Sea Convoy speed, +35% maritime trade value',
    icon: 'naval',
  },
  {
    id: 'siege_engineering',
    name: 'Field Siege Engineering',
    age: 2,
    cost: 120,
    prereq: 'iron_stirrups',
    effectSummary: '+22% Fort piercing on Siege Corps, +45% Outpost field duration',
    icon: 'siege',
  },
  {
    id: 'logistics_corps',
    name: 'Quartermaster Logistics',
    age: 3,
    cost: 175,
    prereq: 'siege_engineering',
    effectSummary: '+28% Regiment supply range & -60% Winter field attrition',
    icon: 'supply',
  },
  {
    id: 'standing_armies',
    name: 'Standing Field Armies',
    age: 3,
    cost: 195,
    prereq: 'cartography_carracks',
    effectSummary: '+2 Max Regiments, -25% Regiment gold upkeep, +12% all Regiment attack',
    icon: 'army',
  },
];

export const TECH_MAP: Record<TechId, TechDef> = TECH_TREE.reduce(
  (acc, t) => {
    acc[t.id] = t;
    return acc;
  },
  {} as Record<TechId, TechDef>
);

export const CIVIC_TREE: CivicDef[] = [
  {
    id: 'feudal_charters',
    name: 'Feudal Town Charters',
    age: 1,
    cost: 60,
    prereq: null,
    effectSummary: '+2 Settlement Limit & unlocks Merchant Charters policy',
    unlocksPolicy: 'merchant_charters',
    settlementLimitBonus: 2,
    policySlotBonus: 0,
  },
  {
    id: 'royal_chancery',
    name: 'Royal Chancery',
    age: 1,
    cost: 75,
    prereq: null,
    effectSummary: '+35% Diplomatic Influence/s & unlocks Diplomatic Corps policy',
    unlocksPolicy: 'diplomatic_corps',
    settlementLimitBonus: 0,
    policySlotBonus: 0,
  },
  {
    id: 'provincial_estates',
    name: 'Provincial Estates',
    age: 2,
    cost: 115,
    prereq: 'feudal_charters',
    effectSummary: '+1 Policy Slot (+3 total), +1 Settlement Limit & unlocks Crown Administration',
    unlocksPolicy: 'crown_administration',
    settlementLimitBonus: 1,
    policySlotBonus: 1,
  },
  {
    id: 'military_ordinances',
    name: 'Ordinances of War',
    age: 2,
    cost: 125,
    prereq: 'royal_chancery',
    effectSummary: '-30% War Weariness drain & unlocks Professional Drill policy',
    unlocksPolicy: 'professional_drill',
    settlementLimitBonus: 0,
    policySlotBonus: 0,
  },
  {
    id: 'winter_commissariat',
    name: 'Imperial Commissariat',
    age: 3,
    cost: 170,
    prereq: 'provincial_estates',
    effectSummary: '+2 Settlement Limit & unlocks Winter Quarters policy',
    unlocksPolicy: 'winter_quarters',
    settlementLimitBonus: 2,
    policySlotBonus: 0,
  },
  {
    id: 'sovereign_code',
    name: 'Code of Sovereignty',
    age: 3,
    cost: 195,
    prereq: 'military_ordinances',
    effectSummary: '+1 Policy Slot (+4 total), +0.4/s passive Stability & unlocks Imperial Surveyors',
    unlocksPolicy: 'imperial_surveyors',
    settlementLimitBonus: 1,
    policySlotBonus: 1,
  },
];

export const CIVIC_MAP: Record<CivicId, CivicDef> = CIVIC_TREE.reduce(
  (acc, c) => {
    acc[c.id] = c;
    return acc;
  },
  {} as Record<CivicId, CivicDef>
);

export const SOCIAL_POLICIES: PolicyDef[] = [
  {
    id: 'feudal_levies',
    name: 'Feudal Levies',
    category: 'MILITARY',
    unlockedByDefault: true,
    summary: '+18% troop recruitment growth · -10% realm tax gold',
  },
  {
    id: 'march_wardens',
    name: 'March Wardens',
    category: 'MILITARY',
    unlockedByDefault: true,
    summary: '+20% Fort & Garrison defense · -20% Fort/Garrison build cost',
  },
  {
    id: 'merchant_charters',
    name: 'Merchant Charters',
    category: 'ECONOMIC',
    unlockedByDefault: false,
    summary: '+30% caravan & sea convoy payouts · +15% town gold revenue',
  },
  {
    id: 'diplomatic_corps',
    name: 'Diplomatic Corps',
    category: 'DIPLOMATIC',
    unlockedByDefault: false,
    summary: '+35% Influence generation · +25% trade revenue with Pact/Charter partners',
  },
  {
    id: 'crown_administration',
    name: 'Crown Administration',
    category: 'ECONOMIC',
    unlockedByDefault: false,
    summary: '+2 Settlement Limit · +0.45/s realm Stability recovery',
  },
  {
    id: 'professional_drill',
    name: 'Professional Drill',
    category: 'MILITARY',
    unlockedByDefault: false,
    summary: '+16% Regiment attack & morale recovery · +15% Regiment upkeep',
  },
  {
    id: 'winter_quarters',
    name: 'Winter Quarters',
    category: 'MILITARY',
    unlockedByDefault: false,
    summary: '-65% Winter field attrition · +18% entrenched Regiment defense',
  },
  {
    id: 'imperial_surveyors',
    name: 'Imperial Surveyors',
    category: 'DIPLOMATIC',
    unlockedByDefault: false,
    summary: '+30% Science & Culture yields from Towns and Economic Landmarks',
  },
];

export const POLICY_MAP: Record<PolicyId, PolicyDef> = SOCIAL_POLICIES.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<PolicyId, PolicyDef>
);

export const LEGACY_PATH_META: Record<
  LegacyPathId,
  { title: string; subtitle: string; bonusLabel: string; accent: string }
> = {
  MILITARY: {
    title: 'Military Domination',
    subtitle: 'Hold 35% of theater land & maintain 3+ Field Regiments',
    bonusLabel: '+12% offensive force across all fronts',
    accent: '#F87171',
  },
  ECONOMIC: {
    title: 'Silk & Silver Hegemony',
    subtitle: 'Control 3+ Landmarks & specialize 3+ Towns (or reach +24g/s net)',
    bonusLabel: '+20% global gold tax & trade revenue',
    accent: '#FBBF24',
  },
  SCIENTIFIC: {
    title: 'Enlightened Arsenal',
    subtitle: 'Complete 4+ Technologies in the Royal Science Tree',
    bonusLabel: '+20% Science/Culture & +15% Siege/Fort effectiveness',
    accent: '#38BDF8',
  },
  DIPLOMATIC: {
    title: 'Sovereign Accord',
    subtitle: 'Complete 4+ Civics & maintain 70%+ Stability with 1+ Charter/Pact',
    bonusLabel: '+2 Settlement Limit & +0.5/s Stability & Influence',
    accent: '#C084FC',
  },
};

export const NARRATIVE_EVENTS: NarrativeEventTemplate[] = [
  {
    id: 'guild_charter_petition',
    title: 'Merchant Guilds Petition the Crown',
    subtitle: 'Economic Charter · Domestic Assembly',
    body: 'Burghers across your market towns offer a generous silver subsidy in exchange for autonomous toll privileges along your royal roads.',
    choices: [
      {
        id: 'grant_charter',
        label: 'Grant Free Charters',
        effectText: '+180g Treasury · +20 Culture · -6 Stability',
        goldDelta: 180,
        cultureDelta: 20,
        stabilityDelta: -6,
      },
      {
        id: 'uphold_crown_tolls',
        label: 'Uphold Crown Law',
        effectText: '+10 Stability · +25 Influence · +45g',
        stabilityDelta: 10,
        influenceDelta: 25,
        goldDelta: 45,
      },
    ],
  },
  {
    id: 'foreign_cartographer',
    title: 'Renowned Cartographer Arrives at Court',
    subtitle: 'Scientific Patronage · Royal Court',
    body: 'A master navigator bearing detailed portolan charts and siege blueprints seeks royal funding to establish an academy in your capital.',
    choices: [
      {
        id: 'fund_academy',
        label: 'Fund the Royal Academy',
        effectText: '-95g · +42 Science · +18 Culture',
        goldDelta: -95,
        scienceDelta: 42,
        cultureDelta: 18,
      },
      {
        id: 'commission_war_maps',
        label: 'Commission War Maps Only',
        effectText: '+22 Science · +20 Influence',
        scienceDelta: 22,
        influenceDelta: 20,
      },
    ],
  },
  {
    id: 'border_barons_levy',
    title: 'Marcher Lords Offer Retinues',
    subtitle: 'Military Fealty · Frontier Estates',
    body: 'Frontier nobility volunteer seasoned men-at-arms to bolster your field reserve, though they demand tax concessions on their estates.',
    choices: [
      {
        id: 'accept_retinues',
        label: 'Summon Their Banners',
        effectText: '+340 Reserve Troops · -70g · +5 Stability',
        troopsDelta: 340,
        goldDelta: -70,
        stabilityDelta: 5,
      },
      {
        id: 'collect_scutage',
        label: 'Demand Scutage Tax Instead',
        effectText: '+140g · -5 Stability · +15 Influence',
        goldDelta: 140,
        stabilityDelta: -5,
        influenceDelta: 15,
      },
    ],
  },
  {
    id: 'winter_grain_shortage',
    title: 'Granary Shortage on the Frontier',
    subtitle: 'Civic Crisis · Provincial Supply',
    body: 'Early frosts have thinned provincial grain reserves. Opening the royal treasury will steady the populace, while rationing preserves gold for war.',
    choices: [
      {
        id: 'open_royal_granaries',
        label: 'Subsidize Provincial Relief',
        effectText: '-85g · +14 Stability · +180 Troops',
        goldDelta: -85,
        stabilityDelta: 14,
        troopsDelta: 180,
      },
      {
        id: 'enforce_war_rations',
        label: 'Enforce Military Rationing',
        effectText: '+60g · -10 Stability · +15 Science',
        goldDelta: 60,
        stabilityDelta: -10,
        scienceDelta: 15,
      },
    ],
  },
  {
    id: 'chroniclers_epic',
    title: 'Royal Chroniclers Compose an Imperial Epic',
    subtitle: 'Cultural Flourishing · Capital Scriptorium',
    body: 'Poets and jurists celebrate your dynasty’s campaigns, offering to frame the work either as a treaty of law or a martial rallying hymn.',
    choices: [
      {
        id: 'codify_jurisprudence',
        label: 'Publish as Code of Law',
        effectText: '+38 Culture · +8 Stability · +22 Influence',
        cultureDelta: 38,
        stabilityDelta: 8,
        influenceDelta: 22,
      },
      {
        id: 'martial_hymn',
        label: 'Proclaim Martial Anthem',
        effectText: '+260 Troops · +18 Culture · +12 Morale all Regiments',
        troopsDelta: 260,
        cultureDelta: 18,
        moraleDelta: 12,
      },
    ],
  },
  {
    id: 'diplomatic_envoy_gift',
    title: 'Envoys Request an Imperial Summit',
    subtitle: 'Foreign Chancery · Diplomatic Envoy',
    body: 'Ambassadors from neighboring courts seek formal trade guarantees and border arbitration at your capital.',
    choices: [
      {
        id: 'host_grand_summit',
        label: 'Host Grand Diplomatic Summit',
        effectText: '-65g · +50 Influence · +12 Relations with all rivals',
        goldDelta: -65,
        influenceDelta: 50,
        allRelationsDelta: 12,
      },
      {
        id: 'assert_sovereignty',
        label: 'Assert Imperial Supremacy',
        effectText: '+22 Culture · +220 Troops · -6 Relations with rivals',
        cultureDelta: 22,
        troopsDelta: 220,
        allRelationsDelta: -6,
      },
    ],
  },
  {
    id: 'master_gunsmiths',
    title: 'Master Siege Foundry Breakthrough',
    subtitle: 'Engineering Guild · Arsenal',
    body: 'Artificers have cast stronger bronze fittings for field trebuchets and defensive bastions. Choose where to direct their workshops.',
    choices: [
      {
        id: 'fund_arsenal_research',
        label: 'Expand Siege Research',
        effectText: '-80g · +48 Science · +10 Morale all Regiments',
        goldDelta: -80,
        scienceDelta: 48,
        moraleDelta: 10,
      },
      {
        id: 'sell_surplus_arms',
        label: 'Export Surplus Castings',
        effectText: '+165g · +16 Science',
        goldDelta: 165,
        scienceDelta: 16,
      },
    ],
  },
  {
    id: 'harvest_festival',
    title: 'Bountiful Autumn Tithe',
    subtitle: 'Civic Prosperity · Heartland Valleys',
    body: 'Record harvests across your fertile valleys have filled provincial cellars. How shall the surplus be directed?',
    choices: [
      {
        id: 'declare_festival',
        label: 'Sponsor Realm-Wide Festival',
        effectText: '+15 Stability · +30 Culture · +150 Troops',
        stabilityDelta: 15,
        cultureDelta: 30,
        troopsDelta: 150,
      },
      {
        id: 'collect_crown_surplus',
        label: 'Deposit Surplus in Treasury',
        effectText: '+175g · +20 Science',
        goldDelta: 175,
        scienceDelta: 20,
      },
    ],
  },
];

export const DIPLOMACY_ACTION_COSTS = {
  CULTURAL_EXCHANGE: 35,
  TRADE_CHARTER: 45,
  FORMAL_PACT: 55,
  FABRICATE_CLAIM: 30,
  INCITE_UNREST: 65,
  DECLARE_WAR: 0,
  SUE_FOR_PEACE: 0,
  RENEW_PACT: 0,
  FORM_ALLIANCE: 70,
  BREAK_ALLIANCE: 0,
  CALL_ALLY_OFFENSIVE: 40,
} as const;

'use strict';
// Eras (ROADMAP "The 1836 start", step 1): what a new world is at its first month. A game starts in one
// era (createGame, opts.era) and reads its starting content from that era's record: the year, how likely
// each form of government is, the technologies its nations already hold, the goods not yet made, the laws
// each regime starts from, how developed and how settled its societies are, the railways and ports
// already laid, and the year prices are counted from. The 1950 record is the game as it was before eras
// existed, value for value. A second start (1836) is a second record.
//
// Only what differs between starts belongs here. What changes during play (births and deaths, prices,
// research) stays with the system that moves it.

const ERAS = {
  '1950': {
    key: '1950', name: 'The mid-century', startYear: 1950,
    desc: 'The world after the great wars: republics, communist and military states beside the last crowns, welfare states, central banks and the industries of the mid-century.',
    // The year the game ends, about a century on: the history book's final chapter (the player may keep playing).
    endYear: 2050,
    // The year the price level is counted from, as the economy pages show it.
    priceLabel: '1950 = 100',

    // How likely each form of government is for a nation at the start, and for a nation that breaks away
    // later (federal.js).
    govWeights: {
      democracy: 2.8, constMonarchy: 1.8, oligarchy: 1.1, councilRepublic: 1.0, technocracy: 1.0,
      absMonarchy: 1.7, junta: 1.3, communist: 1.3, corporateState: 0.9, fascist: 0.9, theocracy: 0.9,
    },

    tech: {
      // Technologies every nation holds from the first month (none: today's 19 are all still to discover).
      known: [],
      // Developed nations start with a few more, drawn from those open to them: above a technology
      // level (the first that applies), that many.
      lead: [[1.6, 3], [1, 2], [0.6, 1]],
    },

    // Goods nobody makes or buys yet at the start, until their technology opens them (none in 1950).
    // Nothing reads this before step 3 of the 1836 start, which ties goods to technologies.
    goods: { locked: [] },

    // The laws each regime starts from, and counts as its own constitution afterwards (laws.js).
    lawPresets: {
      democracy: { head: 'elected', suffrage: 'universal', press: 'free', assembly: 'protected', church: 'secular', labor: 'unions', minWage: 'low', economy: 'interventionist', policing: 'civilian', conscription: 'volunteer', electoral: 'proportional', monetary: 'centralBank', banking: 'regulated', citizenship: 'equal', migration: 'limited', pensions: 'state', unemployment: 'generous', prices: 'free', healthcare: 'public', schooling: 'secondary', hours: 'eight', childLabor: 'banned', competition: 'antitrust' },
      constMonarchy: { head: 'monarch', suffrage: 'universal', press: 'free', assembly: 'protected', church: 'tolerant', labor: 'unions', minWage: 'none', economy: 'laissezFaire', policing: 'civilian', conscription: 'selective', electoral: 'constituencies', monetary: 'gold', banking: 'unregulated', citizenship: 'equal', migration: 'limited', pensions: 'contributory', unemployment: 'basic', prices: 'free', healthcare: 'insurance', schooling: 'primary', hours: 'ten', childLabor: 'restricted', competition: 'free' },
      absMonarchy: { head: 'autocrat', suffrage: 'property', press: 'licensed', assembly: 'restricted', church: 'state', labor: 'none', minWage: 'none', economy: 'agrarian', policing: 'gendarmerie', conscription: 'selective', electoral: 'proportional', monetary: 'gold', banking: 'unregulated', citizenship: 'restricted', migration: 'closed', pensions: 'none', unemployment: 'none', prices: 'free', healthcare: 'private', schooling: 'church', hours: 'unlimited', childLabor: 'allowed', competition: 'free' },
      junta: { head: 'autocrat', suffrage: 'none', press: 'licensed', assembly: 'banned', church: 'tolerant', labor: 'none', minWage: 'none', economy: 'stateCapitalism', policing: 'gendarmerie', conscription: 'universal', electoral: 'proportional', monetary: 'state', banking: 'regulated', citizenship: 'restricted', migration: 'closed', pensions: 'none', unemployment: 'none', prices: 'free', healthcare: 'private', schooling: 'primary', hours: 'ten', childLabor: 'restricted', competition: 'free' },
      communist: { head: 'autocrat', suffrage: 'none', press: 'state', assembly: 'banned', church: 'secular', labor: 'stateUnions', minWage: 'high', economy: 'planned', policing: 'secret', conscription: 'universal', electoral: 'proportional', monetary: 'state', banking: 'state', citizenship: 'equal', migration: 'closed', pensions: 'state', unemployment: 'basic', prices: 'all', healthcare: 'public', schooling: 'secondary', hours: 'eight', childLabor: 'banned', competition: 'cartels' },
      fascist: { head: 'autocrat', suffrage: 'none', press: 'state', assembly: 'banned', church: 'tolerant', labor: 'stateUnions', minWage: 'low', economy: 'corporatist', policing: 'secret', conscription: 'universal', electoral: 'proportional', monetary: 'state', banking: 'state', citizenship: 'persecution', migration: 'closed', pensions: 'contributory', unemployment: 'basic', prices: 'staples', healthcare: 'insurance', schooling: 'primary', hours: 'ten', childLabor: 'banned', competition: 'cartels' },
      theocracy: { head: 'autocrat', suffrage: 'property', press: 'licensed', assembly: 'restricted', church: 'state', labor: 'none', minWage: 'none', economy: 'agrarian', policing: 'gendarmerie', conscription: 'selective', electoral: 'proportional', monetary: 'gold', banking: 'unregulated', citizenship: 'restricted', migration: 'closed', pensions: 'none', unemployment: 'none', prices: 'free', healthcare: 'private', schooling: 'church', hours: 'unlimited', childLabor: 'allowed', competition: 'free' },
      technocracy: { head: 'autocrat', suffrage: 'none', press: 'licensed', assembly: 'restricted', church: 'secular', labor: 'stateUnions', minWage: 'low', economy: 'stateCapitalism', policing: 'civilian', conscription: 'volunteer', electoral: 'proportional', monetary: 'centralBank', banking: 'regulated', citizenship: 'equal', migration: 'open', pensions: 'contributory', unemployment: 'basic', prices: 'free', healthcare: 'insurance', schooling: 'secondary', hours: 'eight', childLabor: 'banned', competition: 'antitrust' },
      oligarchy: { head: 'elected', suffrage: 'property', press: 'free', assembly: 'restricted', church: 'tolerant', labor: 'none', minWage: 'none', economy: 'laissezFaire', policing: 'civilian', conscription: 'volunteer', electoral: 'constituencies', monetary: 'gold', banking: 'unregulated', citizenship: 'restricted', migration: 'open', pensions: 'none', unemployment: 'none', prices: 'free', healthcare: 'private', schooling: 'primary', hours: 'unlimited', childLabor: 'restricted', competition: 'free' },
      councilRepublic: { head: 'elected', suffrage: 'universal', press: 'free', assembly: 'protected', church: 'secular', labor: 'unions', minWage: 'high', economy: 'cooperative', policing: 'civilian', conscription: 'volunteer', electoral: 'proportional', monetary: 'state', banking: 'state', citizenship: 'equal', migration: 'limited', pensions: 'state', unemployment: 'generous', prices: 'free', healthcare: 'public', schooling: 'secondary', hours: 'eight', childLabor: 'banned', competition: 'antitrust' },
      corporateState: { head: 'autocrat', suffrage: 'none', press: 'licensed', assembly: 'banned', church: 'tolerant', labor: 'none', minWage: 'none', economy: 'corporatist', policing: 'gendarmerie', conscription: 'selective', electoral: 'proportional', monetary: 'centralBank', banking: 'unregulated', citizenship: 'restricted', migration: 'open', pensions: 'contributory', unemployment: 'none', prices: 'free', healthcare: 'insurance', schooling: 'primary', hours: 'ten', childLabor: 'restricted', competition: 'cartels' },
    },

    // The societies the world starts with. A nation's technology level (drawn evenly on a log scale between
    // the two bounds) decides the rest: how many of its people live off the land when its economy is laid
    // out, and how many can read.
    society: {
      techLevel: [0.35, 2.2],
      // Share of people in the countryside: `poorest` at technology level 0, less by `perTech` for each level.
      rural: { poorest: 0.8, perTech: 0.18, min: 0.35, max: 0.8 },
      // Literacy of a province: `base` plus `perTech` for each level, give or take `spread`.
      literacy: { base: 0.05, perTech: 0.22, spread: 0.05, min: 0.03, max: 0.9 },
      // How long the regime has stood (months), and the country's mood, each drawn between two bounds.
      regimeAge: [24, 240],
      approval: [42, 62], stability: [48, 70], unrest: [5, 20],
      // The treasury, as a share of a year's output.
      treasury: [0.0, 0.15],
    },

    // The railways and ports already laid (infra.js seedLines). Railways reach the leading share of a
    // nation's provinces: `base` plus `perTech` for each technology level and `perInfra` for each point of
    // infrastructure spending; a main line into `main` times that share squared; a third level in the
    // capital above `capitalTech`. Ports: that share of the coastal provinces, the first a great port
    // above `greatTech`.
    lines: {
      rail: { base: 0.1, perTech: 0.25, perInfra: 0.03, min: 0.1, max: 0.9, main: 0.6, capitalTech: 1.2 },
      port: { base: 0.2, perTech: 0.15, min: 0.2, max: 0.6, greatTech: 1.3 },
    },
  },
};

// The 1900 start (ROADMAP "The 1900 start, first"): a world of crowns, property franchises, gold and very little
// welfare, a century before 2000. Its industrial cores hold electric power, deep pits and a trained civil service;
// most people still live on the land. The 20th century's new regimes (the communist, council, fascist, corporate
// and technocratic states) are not yet thought of: each waits until its idea is born somewhere in the world and
// has reached a nation (ideas.js, regimesLater).
const LAWS_1900 = {
  democracy: { head: 'elected', suffrage: 'universal', press: 'free', assembly: 'protected', church: 'tolerant', labor: 'none', minWage: 'none', economy: 'laissezFaire', policing: 'civilian', conscription: 'selective', electoral: 'constituencies', monetary: 'gold', banking: 'unregulated', citizenship: 'equal', migration: 'open', pensions: 'none', unemployment: 'none', prices: 'free', healthcare: 'private', schooling: 'primary', hours: 'unlimited', childLabor: 'restricted', competition: 'free' },
  constMonarchy: { head: 'monarch', suffrage: 'property', press: 'free', assembly: 'protected', church: 'state', labor: 'none', minWage: 'none', economy: 'laissezFaire', policing: 'civilian', conscription: 'selective', electoral: 'constituencies', monetary: 'gold', banking: 'unregulated', citizenship: 'equal', migration: 'limited', pensions: 'none', unemployment: 'none', prices: 'free', healthcare: 'private', schooling: 'primary', hours: 'unlimited', childLabor: 'restricted', competition: 'free' },
  absMonarchy: { head: 'autocrat', suffrage: 'none', press: 'licensed', assembly: 'restricted', church: 'state', labor: 'none', minWage: 'none', economy: 'agrarian', policing: 'gendarmerie', conscription: 'selective', electoral: 'constituencies', monetary: 'gold', banking: 'unregulated', citizenship: 'restricted', migration: 'limited', pensions: 'none', unemployment: 'none', prices: 'free', healthcare: 'private', schooling: 'church', hours: 'unlimited', childLabor: 'allowed', competition: 'free' },
  oligarchy: { head: 'elected', suffrage: 'property', press: 'free', assembly: 'restricted', church: 'state', labor: 'none', minWage: 'none', economy: 'laissezFaire', policing: 'civilian', conscription: 'selective', electoral: 'constituencies', monetary: 'gold', banking: 'unregulated', citizenship: 'restricted', migration: 'open', pensions: 'none', unemployment: 'none', prices: 'free', healthcare: 'private', schooling: 'church', hours: 'unlimited', childLabor: 'allowed', competition: 'free' },
  junta: { head: 'autocrat', suffrage: 'none', press: 'licensed', assembly: 'banned', church: 'tolerant', labor: 'none', minWage: 'none', economy: 'laissezFaire', policing: 'gendarmerie', conscription: 'selective', electoral: 'constituencies', monetary: 'gold', banking: 'unregulated', citizenship: 'restricted', migration: 'limited', pensions: 'none', unemployment: 'none', prices: 'free', healthcare: 'private', schooling: 'church', hours: 'unlimited', childLabor: 'allowed', competition: 'free' },
  theocracy: { head: 'autocrat', suffrage: 'none', press: 'licensed', assembly: 'restricted', church: 'state', labor: 'none', minWage: 'none', economy: 'agrarian', policing: 'gendarmerie', conscription: 'selective', electoral: 'constituencies', monetary: 'gold', banking: 'unregulated', citizenship: 'restricted', migration: 'closed', pensions: 'none', unemployment: 'none', prices: 'free', healthcare: 'private', schooling: 'church', hours: 'unlimited', childLabor: 'allowed', competition: 'free' },
};
// The new regimes keep their own programmes as constitutions, when they come.
for (const gv of ['communist', 'fascist', 'technocracy', 'councilRepublic', 'corporateState']) LAWS_1900[gv] = Object.assign({}, ERAS['1950'].lawPresets[gv]);

ERAS['1900'] = {
  key: '1900', name: 'The turn of the century', startYear: 1900, endYear: 2000,
  desc: 'A world of crowns and empires, property franchises, gold and little welfare. Communism, fascism and rule by experts are not yet thought of: they come only when their ideas are born somewhere. Being balanced: an early start.',
  priceLabel: '1900 = 100',
  // Mostly crowns: absolute monarchies and empires, and constitutional monarchies with a property franchise; a few
  // republics (some with manhood suffrage, more with property franchises run by the landed and the merchants), a
  // few strongmen and a few clerical states. The new regimes cannot be drawn.
  govWeights: {
    democracy: 1.0, constMonarchy: 3.2, oligarchy: 1.4, councilRepublic: 0, technocracy: 0,
    absMonarchy: 3.0, junta: 0.6, communist: 0, corporateState: 0, fascist: 0, theocracy: 0.3,
  },
  // Regimes whose idea does not exist yet, and the idea each waits for (ideas.js, REGIME_IDEAS).
  regimesLater: { communist: 'communism', councilRepublic: 'communism', fascist: 'fascism', corporateState: 'fascism', technocracy: 'technocracy' },
  // Party templates (governments.js) that do not exist yet.
  partiesLater: ['green'],
  tech: {
    known: [],
    // The industrial cores lead with what 1900 had: power stations and motors, deep pits, a trained civil service,
    // graded schools, sewers and clean water. Nothing later (assembly lines, tractors, radio) is held by anyone.
    lead: [[0.9, 3], [0.65, 2], [0.45, 1]],
    leadFrom: ['electrification', 'deepMining', 'civilService', 'massLiteracy', 'publicHealth'],
  },
  goods: { locked: [] },
  lawPresets: LAWS_1900,
  // Poorer and more rural than 1950: the cores at about half of mid-century output per head, most people on the
  // land, and fewer who read.
  society: {
    techLevel: [0.3, 1.2],
    rural: { poorest: 0.9, perTech: 0.38, min: 0.38, max: 0.9 },
    literacy: { base: 0.03, perTech: 0.25, spread: 0.05, min: 0.02, max: 0.8 },
    // Crowns that have stood for generations.
    regimeAge: [60, 720],
    approval: [42, 62], stability: [50, 72], unrest: [4, 18],
    treasury: [0.0, 0.12],
  },
  // The railway age is at its height: lines reach most provinces of the cores, a main line the leading ones.
  lines: {
    rail: { base: 0.05, perTech: 0.4, perInfra: 0.03, min: 0.05, max: 0.85, main: 0.6, capitalTech: 0.85 },
    port: { base: 0.2, perTech: 0.2, min: 0.15, max: 0.6, greatTech: 0.95 },
  },
  // On Earth with its real countries, the states as they stood in 1900: their form of government and the laws
  // that set them apart from it (by ISO code; a country not named here draws its form from govWeights).
  nations: {
    GB: ['constMonarchy', { church: 'state' }],
    IE: ['constMonarchy'],
    FR: ['democracy', { conscription: 'universal', church: 'tolerant', hours: 'ten' }],
    US: ['democracy', { citizenship: 'restricted', competition: 'antitrust', conscription: 'volunteer', church: 'secular' }],
    DE: ['constMonarchy', { suffrage: 'universal', conscription: 'universal', pensions: 'contributory', healthcare: 'insurance', policing: 'gendarmerie' }],
    AT: ['constMonarchy', { conscription: 'universal', church: 'state' }],
    HU: ['constMonarchy', { conscription: 'universal' }],
    CZ: ['constMonarchy', { conscription: 'universal' }],
    IT: ['constMonarchy', { conscription: 'universal', church: 'tolerant' }],
    ES: ['constMonarchy', { suffrage: 'universal' }],
    PT: ['constMonarchy'],
    NL: ['constMonarchy', { church: 'tolerant' }],
    BE: ['constMonarchy', { church: 'tolerant' }],
    LU: ['constMonarchy'],
    DK: ['constMonarchy'],
    SE: ['constMonarchy'],
    NO: ['constMonarchy', { suffrage: 'universal' }],
    CH: ['democracy', { conscription: 'universal' }],
    GR: ['constMonarchy', { suffrage: 'universal' }],
    RO: ['constMonarchy'],
    BG: ['constMonarchy', { suffrage: 'universal' }],
    RS: ['constMonarchy'],
    ME: ['absMonarchy'],
    RU: ['absMonarchy', { conscription: 'universal', policing: 'secret', citizenship: 'persecution' }],
    PL: ['absMonarchy'], UA: ['absMonarchy'], BY: ['absMonarchy'], FI: ['constMonarchy'],
    TR: ['absMonarchy', { policing: 'secret' }],
    EG: ['absMonarchy'], MA: ['absMonarchy'], TN: ['absMonarchy'], LY: ['absMonarchy'], DZ: ['absMonarchy'],
    ET: ['absMonarchy'], LR: ['oligarchy'], ZA: ['constMonarchy', { citizenship: 'restricted' }],
    IR: ['absMonarchy'], AF: ['absMonarchy'], SA: ['absMonarchy'], OM: ['absMonarchy'], YE: ['absMonarchy'], IQ: ['absMonarchy'], SY: ['absMonarchy'],
    IN: ['absMonarchy'], PK: ['absMonarchy'], BD: ['absMonarchy'], NP: ['absMonarchy'], BT: ['absMonarchy'], LK: ['absMonarchy'], MM: ['absMonarchy'],
    CN: ['absMonarchy'], JP: ['constMonarchy', { conscription: 'universal', church: 'state', policing: 'gendarmerie' }],
    KR: ['absMonarchy'], KP: ['absMonarchy'], TH: ['absMonarchy'], VN: ['absMonarchy'], KH: ['absMonarchy'], LA: ['absMonarchy'], MN: ['theocracy'],
    ID: ['absMonarchy'], MY: ['absMonarchy'], PH: ['junta'],
    CA: ['constMonarchy', { church: 'tolerant', migration: 'open' }],
    AU: ['constMonarchy', { church: 'tolerant', migration: 'open', citizenship: 'restricted' }],
    NZ: ['constMonarchy', { suffrage: 'universal', church: 'tolerant', migration: 'open' }],
    MX: ['junta', { economy: 'laissezFaire' }],
    GT: ['junta'], HT: ['junta'], DO: ['junta'], VE: ['junta'], CU: ['junta'],
    AR: ['oligarchy'], BR: ['oligarchy', { church: 'tolerant' }], CL: ['oligarchy'], UY: ['oligarchy'], PY: ['oligarchy'], CO: ['oligarchy'], PE: ['oligarchy'],
    BO: ['oligarchy'], EC: ['oligarchy', { church: 'tolerant' }], HN: ['oligarchy'], SV: ['oligarchy'], NI: ['oligarchy'], CR: ['oligarchy'], PA: ['oligarchy'],
  },
};

// The starts offered in the new-world panel, in order.
const ERA_ORDER = ['1900', '1950'];

// The era a new game starts in when none is chosen.
const DEFAULT_ERA = '1950';
// The era of a game, a save or a nation that names none: everything from before eras existed is a 1950 world.
// This stays '1950' when the default start changes.
const LEGACY_ERA = '1950';

// The record of a chosen era (createGame). An unknown era is a mistake, not a 1950 world.
function eraByKey(key) {
  const era = ERAS[key == null ? DEFAULT_ERA : key];
  if (!era) throw new Error('Unknown era: ' + key);
  return era;
}

// The era of a game, of a save's data or of a nation. A nation carries its era's key only outside the
// 1950 era (initCountry and spawnSplitNation mark it), so 1950 nations and saves stay as they were.
function eraOf(x) { return ERAS[(x && x.era) || LEGACY_ERA] || ERAS[LEGACY_ERA]; }

// The year a game (or a save's data) started in.
function startYearOf(game) { return game && Number.isFinite(game.startYear) ? game.startYear : eraOf(game).startYear; }

// The laws a nation's regime starts from in its era: the constitution its laws are measured against.
function lawPresetOf(c) { return eraOf(c).lawPresets[c.gov]; }

// The form of government and the laws a real country (Earth with its real countries) had at an era's start, or
// null where the era names none.
function eraNationOf(era, iso) {
  const e = iso && era.nations && era.nations[iso];
  return e ? { gov: e[0], laws: e[1] || null } : null;
}

// Whether a good is made and bought from the start of an era.
function eraHasGood(era, g) { return !era.goods.locked.includes(g); }

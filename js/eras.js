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

// Whether a good is made and bought from the start of an era.
function eraHasGood(era, g) { return !era.goods.locked.includes(g); }

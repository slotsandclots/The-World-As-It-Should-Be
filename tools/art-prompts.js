// The prompts for every art slot the game has (events, scenes, goods, buildings, big moments), for an
// image generator. Art is generated, never commissioned, in the style of the existing event plates.
//   node tools/art-prompts.js [out.md]   writes the list (default assets/ART_PROMPTS.md)
// The slots themselves and how a picture goes in are in assets/ART_BRIEF_SCENES.md.
const fs = require('fs');
const path = require('path');
const { loadGame } = require('./load');

const STYLE = 'Oil painting in a rich 19th-century academic style, painterly brushwork, warm dramatic light with deep shadows, '
  + 'muted earth tones lit by gold and ember, crowded with period detail, cinematic wide composition. '
  + 'No text, no lettering, no logos, no modern objects, no frame. Same style as the reference plates.';
const ICON_STYLE = 'A single object painted in the same oil style, three-quarter view, centred, warm side light, '
  + 'on a plain dark warm-brown background (#2a2016), filling about 80% of the square, crisp silhouette, no text.';

// One line per event: what the picture shows. An event not listed here gets its title and its scene.
const EVENT_SUBJECTS = {
  strike: 'dockworkers and factory hands walking out through mill gates, union banners, idle cranes behind',
  scandal: 'a crowd at a newsstand snatching papers, a minister\'s carriage hurrying past',
  generals: 'generals in full dress standing over a ministry table, maps and budgets spread out',
  students: 'students with banners on the steps of a university, police lines in the street below',
  boom: 'new factories rising, scaffolding, smoke, carts of goods, prosperous merchants in the street',
  disaster: 'a flooded town after a great storm, rescuers in boats among wrecked houses',
  revival: 'packed open-air religious gathering, a preacher on a cart, lanterns and candles',
  opposition: 'a young orator speaking to a cheering hall, a rival politician watching from a box',
  assassination: 'the moment after a shot at a parade: a carriage, a struck guard, the crowd scattering',
  border: 'soldiers facing each other across a striped border post in the hills, a fallen barrier',
  spy: 'police arresting a man in a lamp-lit alley, papers and a cipher book on the cobbles',
  inflation: 'shoppers carrying baskets of banknotes past a baker\'s chalkboard of soaring prices',
  royalWedding: 'a royal wedding procession of gilded carriages through cheering streets',
  plot: 'officers conspiring by candlelight in a back room, a map of the capital pinned to the wall',
  agitation: 'a socialist speaker on a crate before workers at a factory gate, red flags',
  march: 'a nationalist torchlit march with flags through a city square at night',
  ministerScandal: 'a minister cornered by reporters on ministry steps, flashbulbs and notebooks',
  scandalBreaks: 'printing presses running the night edition, the headline sheet drying on lines',
  generalUltimatum: 'a general handing a sealed letter to the head of government in a palace corridor',
  generalReturns: 'a general returning from exile on a train platform, soldiers saluting, a waiting crowd',
  ministerResigns: 'a minister standing up from the cabinet table, chair pushed back, colleagues aghast',
  debate: 'a packed parliament chamber in uproar during a great debate, a speaker at the rostrum',
  manifesto: 'a dissident writer at a cluttered desk by a window, pamphlets stacked, a candle',
  dialogue: 'a round table of government, unions and opposition in a panelled hall',
  petition: 'citizens delivering bundles of signed petitions at the gates of the parliament',
  termLimit: 'a ruler alone in a great office before a window, the constitution open on the desk',
  impeachment: 'a solemn impeachment hearing, the accused standing before rows of legislators',
  succession: 'rival claimants and courtiers around an empty throne in a great hall',
  exception: 'troops posting decrees on walls, a curfew street emptied, armoured cars',
  summit: 'heads of state arriving at a grand palace for a summit, flags of many nations',
  heirTrouble: 'a young heir carousing in a gambling salon, a disapproving courtier at the door',
  tenementFire: 'wooden tenements ablaze at night, families in nightclothes in the square, fire pumps',
  choleraOutbreak: 'a fever ward in a crowded tenement district, doctors, lime-washed walls',
  ruralExodus: 'families with carts leaving an emptying village, abandoned fields, a road to the city',
  housingSpeculation: 'a rent collector at a tenement door, a family\'s belongings on the pavement',
  publicHospital: 'the opening of a new public hospital, nurses on the steps, a crowd of the poor',
  mineDisaster: 'a pithead after a collapse, rescuers and waiting wives in the smoke, lamps',
  wildcatStrike: 'miners sitting down at the pithead, picks laid down, a foreman arguing',
  resourceDiscovery: 'prospectors at a freshly struck seam in a hillside, men cheering, ore in hand',
  concessionDispute: 'an angry crowd outside a foreign company\'s harbour office, its flag on the roof',
  breadShortage: 'long bread lines outside a shuttered bakery in the capital, women and children',
  steelTrust: 'top-hatted industrialists signing a pact over a table, a steel works through the window',
  railwayMania: 'speculators crowding a share office, railway prospectuses waved in the air',
  viaductCollapse: 'a collapsed railway viaduct over a gorge, a fallen locomotive, rescuers below',
  bondRevolt: 'bankers in a stock exchange hall shouting over falling bond prices on the board',
  goldDrain: 'a run on the gold vaults: depositors at a bank\'s iron grille, clerks counting coin',
  smugglingRing: 'smugglers unloading crates from a rowing boat into a sea cave at night, lanterns',
  dockCongestion: 'a harbour choked with ships at anchor, mountains of crates on the quays',
  armsProfiteers: 'soldiers at the front examining burst rifles, a crate stamped by a contractor',
  languageSchools: 'a village schoolroom, a teacher at the blackboard, children of two peoples',
  provocativeBook: 'readers crowding a bookshop for a scandalous novel, a censor taking notes',
  immigrantQuarter: 'a busy harbour ward of newcomers: market stalls, bundles, many costumes',
  worldFair: 'a vast glass-and-iron exposition hall full of machines and visitors in finery',
  brainDrain: 'scholars with trunks boarding a steamer, colleagues seeing them off on the quay',
  breakthrough: 'scientists gathered around an apparatus in an academy laboratory, a lamp glowing',
  pressWar: 'rival newsboys shouting rival headlines on a busy street corner',
  radioBroadcast: 'a family gathered round a wireless set in a modest parlour, a speaker on air',
  antiWarRally: 'mothers holding a candlelit vigil for peace before the war ministry',
  warHero: 'a decorated soldier carried on shoulders through a cheering station crowd',
  veteransMarch: 'ragged veterans marching on the capital with old regimental flags',
  contrabandShip: 'customs officers boarding a freighter at night, searchlights on its hold',
  diplomaticAsylum: 'a political exile at a snowy border post, guards inspecting papers',
  courtBlocksDecree: 'robed judges in a high court reading a ruling, officials stiff in the gallery',
  backbencherRevolt: 'backbench members on their feet shouting at their own front bench',
  quotaFalsified: 'a clerk altering figures in a plan ledger, a portrait of the leader above',
  partyCongressSplit: 'a party congress hall in uproar, delegates brawling under banners',
  paramilitaryClash: 'a street brawl between uniformed militiamen and regular soldiers',
  hereticalSect: 'a breakaway sect worshipping in a barn in the provinces, a priest watching',
  nobleTaxPrivilege: 'nobles in a gilded salon refusing a tax collector with a ledger',
  whistleblower: 'a nervous clerk handing a ledger to a journalist under a railway bridge',
  droughtHarvest: 'scorched cracked fields, withered wheat, a farmer and an empty well',
  borderSmugglersKin: 'villagers on both sides of a frontier stream passing goods across',
  factoryFireSafety: 'a textile mill on fire, workers at barred windows, crowds below',
  merchantFleetBoom: 'shipyards at full capacity, hulls on the slipways, cranes and rivetters',
  regionalFair: 'a harvest festival: carts of produce, dancers, a prize bull, ribbons',
  monumentProject: 'a grand civic monument under construction, scaffolding, a crowd watching',
  armsRaceProposal: 'officers inspecting new field artillery lined up on a parade ground',
  figurePatronage: 'a famous writer in a salon reading to patrons, candlelight and velvet',
  inventorPatent: 'an inventor demonstrating a machine to investors in a workshop',
  branchLine: 'townspeople of a boom town petitioning railway surveyors on a dirt main street',
  neighborWarArms: 'two foreign officers waiting in a ministry antechamber, crates of rifles in a yard',
  exportWindfall: 'ships being loaded with goods for export, merchants counting gold on the quay',
  foreignInvestors: 'foreign financiers in top hats stepping off a steamer, a minister greeting them',
  loanPlea: 'a foreign envoy pleading before the treasury minister, ledgers on the desk',
  loanTerms: 'a foreign banker sliding a bound contract across the treasury desk, the minister reading the conditions',
  loanDefault: 'foreign agents with ledgers taking over a customs house on the quay, a gunboat in the harbour',
  armsPlea: 'a foreign envoy shown rifles and field guns in an arsenal',
  mediation: 'two hostile envoys seated across a table, our minister standing between them',
  borderClaim: 'a foreign surveyor planting a flag on a hill above our border village',
  commonThreat: 'envoys of several nations studying a map in a war room',
  famineAid: 'hungry refugees at a border post, carts of grain waiting',
  tradeTreaty: 'merchants and diplomats signing a trade treaty in a customs house',
  knowHow: 'foreign engineers touring our works, notebooks out, our foreman explaining',
  tributeDemand: 'a haughty envoy with armed escort delivering a demand in a throne room',
  goalProposed: 'a leader addressing the nation from a balcony, plans unrolled beside',
  goalSlipping: 'ministers poring over discouraging reports late at night',
  goalMet: 'a celebration in the capital, bunting, a ribbon cut on a great work',
  goalMissed: 'a jeering crowd with a newspaper of broken promises',
  techMastered: 'engineers in a laboratory celebrating around a working prototype',
  researchRace: 'two rival laboratories, scientists working feverishly through the night',
  figureControversy: 'a famous voice speaking against the government to a packed theatre',
  asylumPlea: 'a banned writer with a suitcase at our consulate door in the rain',
  exileReturn: 'an exile stepping off a ship, older now, a small crowd waiting',
  inventorCourted: 'a foreign agent offering a purse to our inventor in a café',
  ideasAbroad: 'young people reading foreign pamphlets in a café, smoke and debate',
  refugeeWave: 'columns of refugees with carts and bundles at our border crossing',
  emigration: 'emigrant families on a crowded quay boarding a steamship',
  newcomers: 'newcomers arriving at a busy city railway station with bundles',
  stabInBack: 'defeated soldiers trudging home past posters blaming traitors',
  enablingAct: 'a parliament voting under the eyes of armed men lining the aisles',
};

// The twenty-three scenes events share (EVENT_SCENES). A scene's own plate replaces the one it borrows today.
const SCENE_SUBJECTS = {
  crowd: 'a great crowd in a city square at dusk, banners and flags', revolution: 'a revolutionary crowd storming a palace gate, smoke and flags',
  city: 'a capital city street at night, gas lamps, carriages and townhouses', parliament: 'a grand parliament chamber in session',
  election: 'voters queueing at a polling station, ballot boxes, party posters', courtroom: 'a high court in session, judges in robes',
  university: 'a university quadrangle and domed library, students with books', army: 'an army on the march with field guns and flags',
  war: 'a battlefield at dusk, smoke, infantry advancing, artillery', factory: 'a steel works at night, furnaces and chimneys',
  mine: 'a colliery pithead with winding gear and coal tips', rail: 'a steam train crossing a stone viaduct, a station beyond',
  bank: 'a classical bank with anxious depositors on its steps', harvest: 'a golden harvest, reapers and a windmill',
  storm: 'a storm over a coastal town, lightning and breaking waves', slums: 'crowded tenement alleys, washing lines and gas lamps',
  temple: 'a great domed temple with light pouring through the windows', palace: 'a royal palace with guards and a courtyard',
  diplomacy: 'a gilded hall where diplomats sign a treaty at a long table', peace: 'soldiers and civilians embracing as peace is declared',
  harbor: 'a busy harbour with sailing ships and steamers at the quays', press: 'a newspaper printing house at night, presses running',
  spy: 'two figures meeting under a lamp in a foggy alley',
};

// The big moments (js/vignettes.js): a backdrop the game lays its flags, ruler and numbers over, so the
// lower third must stay calm and dark for the words.
const VIGNETTE_SUBJECTS = {
  war: 'troops marching out to war along a road at dawn, flags and field guns, crowds cheering them off',
  worldWar: 'a vast front stretching to the horizon, many armies and flags, smoke over the plain',
  warEnd: 'soldiers coming home to a station, families embracing, torn flags lowered',
  regime: 'a revolutionary crowd pouring into a palace courtyard, the old standard torn down',
  succession: 'a coronation in a cathedral, a crown raised over a kneeling figure seen from behind',
  civilWar: 'a city divided by barricades, two flags facing each other across a burning street',
  famine: 'a starving village in a failed harvest, empty granaries, thin families at the door',
  firstRailway: 'the first steam train arriving at a new station draped in bunting, a crowd in awe',
  colonized: 'colonial troops burning a native village, its people fleeing into the hills, shown frankly',
};

const GOOD_SUBJECTS = {
  grain: 'a sheaf of wheat bound with twine', fish: 'a fresh silver cod on wet boards', meat: 'a haunch of salted ham on a hook',
  fiber: 'a bundle of raw flax fibre', timber: 'three stacked felled logs', coal: 'a heap of glossy black coal lumps',
  iron: 'a chunk of rust-red iron ore', oil: 'a wooden barrel of crude oil, black drips', cotton: 'an open cotton boll on its stem',
  wool: 'a skein of undyed wool', salt: 'a heap of coarse white salt with a wooden scoop', sulfur: 'yellow sulfur crystals',
  stone: 'cut blocks of pale quarry stone', lumber: 'a stack of sawn planks', cloth: 'a bolt of woven cloth',
  paper: 'a ream of paper tied with string', cement: 'a burlap sack of cement', chemicals: 'a glass flask of green liquid with a stopper',
  fertilizer: 'a sack of fertiliser with a green sprout', explosives: 'a bundle of dynamite sticks with a fuse', steel: 'a steel I-beam',
  tools: 'a hammer and a wrench crossed', fuel: 'a metal fuel can', clothes: 'a folded work shirt and trousers',
  furniture: 'a wooden chair', consumer: 'a household appliance of the period (sewing machine or radio set)', luxuries: 'a jewelled pocket watch and a ring',
  cannedFood: 'a tin can of preserved food with a paper label (no words)', fineClothes: 'a tailored frock coat on a stand', smallArms: 'a bolt-action rifle',
  ammunition: 'an open wooden crate of brass rifle cartridges beside one artillery shell', artillery: 'a field gun on its two spoked wheels',
  retail: 'a shop counter with brass scales and wrapped parcels', transport: 'a carter\'s loaded wagon with a draught horse',
  finance: 'a banker\'s ledger with stacked coins and a cash box', medicine: 'a doctor\'s leather bag with a brown medicine bottle',
  domestic: 'a servant\'s brass call bell beside a folded apron',
  power: 'a glass electric light bulb with a glowing carbon filament, a coil of copper wire beside it',
};

function buildingSubject(def, goods) {
  const out = goods[Object.keys(def.out)[0]].name.toLowerCase();
  return { Agriculture: `a ${def.name.toLowerCase()} seen as a small vignette: fields, a farmhouse and barn, making ${out}`,
    Extraction: `a ${def.name.toLowerCase()} seen as a small vignette: the works at the ${def.res || 'site'}, making ${out}`,
    Industry: `a ${def.name.toLowerCase()} seen as a small vignette: a brick works with a chimney, making ${out}`,
    Services: `${def.name.toLowerCase()} seen as a small vignette: a town street front with its people at work` }[def.kind];
}

function build() {
  const { run } = loadGame();
  const events = run('EVENTS.map(e => ({ id: e.id, title: e.title }))');
  const goods = run('GOODS'), buildings = run('BUILDINGS');
  const fsrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'art.js'), 'utf8');
  const scenes = {}; const m = fsrc.match(/const EVENT_SCENES = \{([\s\S]*?)\n\};/);
  for (const [, id, sc] of m[1].matchAll(/(\w+): '(\w+)'/g)) scenes[id] = sc;
  const L = [];
  L.push('# Art prompts: every slot the game has', '', 'Generated by `node tools/art-prompts.js`. How a picture goes into the game: `assets/ART_BRIEF_SCENES.md`.', '');
  L.push('Attach `assets/events/crowd.webp`, `factory.webp` and `palace.webp` to the generator as style references.', '');
  L.push('**Style, scenes and events (800 x 450, 16:9, save as .webp):** ' + STYLE, '');
  L.push('**Style, goods and building icons (256 x 256, save as .webp):** ' + ICON_STYLE, '');
  L.push('## Big moments (assets/vignettes/<kind>.webp, 1600 x 900)', '', 'Keep the lower third and the right edge calm and dark: the game writes the title, the numbers and the ruler\'s portrait there.', '');
  for (const k in VIGNETTE_SUBJECTS) L.push(`- \`${k}\`: ${VIGNETTE_SUBJECTS[k]}.`);
  L.push('', '## Scenes (assets/events/<scene>.webp)', '', 'Eleven exist today; the rest borrow one of them. A scene plate covers every event of that scene that has no picture of its own.', '');
  for (const k in SCENE_SUBJECTS) L.push(`- \`${k}\`: ${SCENE_SUBJECTS[k]}.`);
  L.push('', `## Events (assets/events/by-event/<id>.webp), ${events.length} of them`, '');
  for (const e of events) L.push(`- \`${e.id}\` (${e.title}; scene ${scenes[e.id] || 'city'}): ${EVENT_SUBJECTS[e.id] || `${e.title.toLowerCase()}, shown as ${SCENE_SUBJECTS[scenes[e.id] || 'city']}`}.`);
  L.push('', '## Goods (assets/goods/<good>.webp)', '');
  for (const k in goods) L.push(`- \`${k}\` (${goods[k].name}): ${GOOD_SUBJECTS[k] || goods[k].name.toLowerCase()}.`);
  L.push('', '## Buildings (assets/buildings/<building>.webp)', '');
  for (const k in buildings) L.push(`- \`${k}\` (${buildings[k].name}): ${buildingSubject(buildings[k], goods)}.`);
  L.push('');
  return L.join('\n');
}

if (require.main === module) {
  const out = process.argv[2] || path.join(__dirname, '..', 'assets', 'ART_PROMPTS.md');
  fs.writeFileSync(out, build());
  console.log('wrote ' + out);
}
module.exports = { build, EVENT_SUBJECTS, GOOD_SUBJECTS, SCENE_SUBJECTS, VIGNETTE_SUBJECTS };

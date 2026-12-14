'use strict';
// The economy: pops, goods, production buildings, national markets and world trade.
//
// Units: money is in k$ (thousands of dollars), goods are in abstract units,
// pops are counted in people. One building level employs about 1000 people.
//
// Monthly loop (tickEconomy):
//   1. Buildings produce, limited by staffing, productivity and last month's
//      input availability. Peasants produce subsistence grain.
//   2. Pops decide what to buy with last month's income: basic needs first,
//      then everyday goods, then luxuries. The rest is saved.
//   3. The state buys small arms, ammunition and artillery for its arsenal (arsenal.js), fuel and
//      construction materials with its budget.
//   4. Each national market trades its surplus/shortage with the world market;
//      prices move toward demand/supply, and scarce goods are rationed.
//   5. Buildings pay wages and profits; the state pays its employees and welfare;
//      pops pay taxes, spend and save. Standard of living follows from what
//      they actually managed to buy.
//   6. Pops take or leave jobs, buildings expand or idle with profitability,
//      investors fund new buildings, and pops grow or starve.

const GOODS = {
  grain: { name: 'Grain', base: 20, cat: 'Raw' },
  fish: { name: 'Fish', base: 25, cat: 'Raw' },
  meat: { name: 'Meat', base: 30, cat: 'Raw' },
  fiber: { name: 'Fiber', base: 20, cat: 'Raw' },
  timber: { name: 'Timber', base: 20, cat: 'Raw' },
  coal: { name: 'Coal', base: 25, cat: 'Raw' },
  iron: { name: 'Iron Ore', base: 30, cat: 'Raw' },
  oil: { name: 'Oil', base: 35, cat: 'Raw' },
  // The first batch of new goods (ROADMAP 14l step 2): chains the economy lacked.
  cotton: { name: 'Cotton', base: 22, cat: 'Raw' },
  wool: { name: 'Wool', base: 24, cat: 'Raw' },
  salt: { name: 'Salt', base: 18, cat: 'Raw' },
  sulfur: { name: 'Sulfur', base: 30, cat: 'Raw' },
  stone: { name: 'Stone', base: 15, cat: 'Raw' },
  lumber: { name: 'Lumber', base: 32, cat: 'Processed' },
  cloth: { name: 'Cloth', base: 45, cat: 'Processed' },
  paper: { name: 'Paper', base: 45, cat: 'Processed' },
  cement: { name: 'Cement', base: 35, cat: 'Processed' },
  chemicals: { name: 'Chemicals', base: 60, cat: 'Industrial' },
  fertilizer: { name: 'Fertilizer', base: 40, cat: 'Industrial' },
  explosives: { name: 'Explosives', base: 70, cat: 'Industrial' },
  steel: { name: 'Steel', base: 50, cat: 'Industrial' },
  tools: { name: 'Tools', base: 50, cat: 'Industrial' },
  fuel: { name: 'Fuel', base: 40, cat: 'Industrial' },
  clothes: { name: 'Clothes', base: 40, cat: 'Consumer' },
  furniture: { name: 'Furniture', base: 45, cat: 'Consumer' },
  consumer: { name: 'Appliances', base: 70, cat: 'Consumer' },
  luxuries: { name: 'Luxuries', base: 90, cat: 'Consumer' },
  cannedFood: { name: 'Canned Food', base: 45, cat: 'Consumer' },
  fineClothes: { name: 'Fine Clothes', base: 80, cat: 'Consumer' },
  // Arms in stages (ROADMAP 14l step 3): the one "arms" good is three. The state buys them into the army's
  // arsenal (arsenal.js), where they are held, worn out, fired off and lost, and the army's strength reads them.
  smallArms: { name: 'Small Arms', base: 60, cat: 'Military' },
  ammunition: { name: 'Ammunition', base: 50, cat: 'Military' },
  artillery: { name: 'Artillery', base: 130, cat: 'Military' },
  // Services (ROADMAP 14m step 1): work done for people where they are. They cannot be shipped abroad, so each
  // nation's market for them clears at home (local), and they cannot be stocked: an hour a shop stands empty is lost.
  retail: { name: 'Shops', base: 35, cat: 'Services', local: true },
  transport: { name: 'Carriage', base: 30, cat: 'Services', local: true },
  finance: { name: 'Banking', base: 70, cat: 'Services', local: true },
  medicine: { name: 'Doctors', base: 70, cat: 'Services', local: true },
  domestic: { name: 'Domestic Service', base: 25, cat: 'Services', local: true },
  // Electric power (ROADMAP 14j step 3): made in power stations and at dams, used the instant it is made. It
  // cannot be shipped abroad or kept in stock, so each nation's market for it clears at home, as the services do.
  // One unit is the work a unit of fuel does in a works' own engines.
  power: { name: 'Electric Power', base: 30, cat: 'Industrial', local: true },
};
const GOOD_KEYS = Object.keys(GOODS);
// Goods that are never traded abroad nor held in stock: the services.
const LOCAL_GOODS = {};
for (const g of GOOD_KEYS) if (GOODS[g].local) LOCAL_GOODS[g] = true;
const SERVICE_GOODS = GOOD_KEYS.filter(g => GOODS[g].cat === 'Services');

// lean = political position of the class; strata sets political weight.
const POP_TYPES = {
  peasants: { name: 'Peasants', econ: -0.1, auth: 0.3, strata: 'lower', desc: 'Subsistence farmers. The labor reserve every other class is recruited from.' },
  laborers: { name: 'Laborers', econ: -0.5, auth: 0.1, strata: 'lower', desc: 'Work farms, mines, forests and construction sites.' },
  workers: { name: 'Workers', econ: -0.6, auth: 0.0, strata: 'lower', desc: 'Staff the factories.' },
  soldiers: { name: 'Soldiers', econ: 0.2, auth: 0.6, strata: 'lower', desc: 'Paid from the military budget. Their number follows army size.' },
  clerks: { name: 'Clerks', econ: 0.1, auth: -0.4, strata: 'middle', literate: true, desc: 'Managers, teachers and white-collar staff. Need literacy.' },
  officials: { name: 'Officials', econ: 0.2, auth: 0.3, strata: 'middle', literate: true, desc: 'Run the state. Paid from administration and police budgets.' },
  clergy: { name: 'Clergy', econ: 0.3, auth: 0.7, strata: 'middle', literate: true, desc: 'Priests and religious teachers.' },
  capitalists: { name: 'Capitalists', econ: 0.8, auth: 0.0, strata: 'upper', literate: true, desc: 'Own mines and factories, and invest their profits in new ones.' },
  landowners: { name: 'Landowners', econ: 0.6, auth: 0.5, strata: 'upper', desc: 'Own farms, ranches and plantations.' },
};
const POP_KEYS = Object.keys(POP_TYPES);
const JOB_KEYS = POP_KEYS.filter(k => k !== 'peasants');
const STRATA_WEIGHT = { lower: 1, middle: 2.5, upper: 8 };
const SOL_EXPECT = { lower: 30, middle: 50, upper: 70 };
const WAGE_WEIGHT = { laborers: 1, workers: 1.1, clerks: 2.5 };
// The labor market (economy.js, wages): a building whose own takings would pay (value added times labor's share)
// more than its province's going wage for its trades pays that wage plus this share of the difference; the rest
// is its owners' rent. One that takes in less pays what it takes in, as before (its hands have nowhere to go).
const LABOR_MARKET = { RENT_SHARE: 0.2 };
// Weighted heads (WAGE_WEIGHT) a working level of a building employs, at the province's fill of each trade.
// Who is paid a province's site wages (p.siteK): its laborers; where it has none yet, the peasants about to be
// taken on; failing those, its largest class.
function siteClassOf(p) {
  const P = p.pops || {};
  return (P.laborers || 0) >= 1 ? 'laborers' : (P.peasants || 0) >= 1 ? 'peasants' : POP_KEYS.reduce((a, t) => (P[t] || 0) > (P[a] || 0) ? t : a, 'laborers');
}
// hh: the hands a place needs under the nation's working hours (hoursHands; 1 on the standard day).
function wageHeadsPerLevel(def, fill, staff, hh) {
  const k = hh || 1;
  if (!fill && def._wageHeads != null) {
    const st = staff == null ? 1 : staff;
    return (st > 0.01 ? def._wageHeads / st : def._wageHeads) * k;
  }
  let w = 0;
  const wj = def._wageJobs;
  if (wj) {
    for (let i = 0; i < wj.length; i++) {
      const t = wj[i][0];
      w += wj[i][1] * wj[i][2] * (fill && fill[t] != null ? fill[t] : 1);
    }
  } else {
    for (const t in def.jobs) if (WAGE_WEIGHT[t]) w += def.jobs[t] * WAGE_WEIGHT[t] * (fill && fill[t] != null ? fill[t] : 1);
  }
  w *= k;
  const st = staff == null ? 1 : staff;
  return st > 0.01 ? w / st : w;
}

const RES_INFO = {
  arable: 'Arable land', pasture: 'Pasture', forest: 'Forest', coal: 'Coal', iron: 'Iron', oil: 'Oil', fish: 'Fishing grounds',
  salt: 'Salt deposits', sulfur: 'Sulfur deposits', stone: 'Quarry stone', water: 'Falling water',
};
const RES_KEYS = Object.keys(RES_INFO);

// Per-person monthly needs. Goods listed together substitute for each other.
// Salt is a basic need (to eat and to keep food); canned food (meat and fish kept in tins), newspapers and
// books (paper) are everyday goods; tailored clothes are worn by those who can afford them (14l step 2).
// Services (14m step 1): the everyday basket is bought in shops (the shopkeeper's margin, about a fifth of
// what the goods cost), with a fare or two and a doctor's visit now and then; the well-off buy more of all of
// them, and keep servants and bank accounts. The poor's basic needs come from the market stall and the farm gate.
const NEEDS = {
  basic: [{ goods: ['grain'], q: 0.003 }, { goods: ['fish', 'meat'], q: 0.0006 }, { goods: ['clothes'], q: 0.0007 }, { goods: ['coal', 'fuel'], q: 0.0006 }, { goods: ['salt'], q: 0.0002 }],
  everyday: [{ goods: ['fish', 'meat'], q: 0.0005 }, { goods: ['clothes'], q: 0.0005 }, { goods: ['furniture'], q: 0.0005 }, { goods: ['consumer'], q: 0.0005 }, { goods: ['fuel', 'coal'], q: 0.0005 },
    { goods: ['cannedFood'], q: 0.0003 }, { goods: ['paper'], q: 0.0002 }, { goods: ['fineClothes'], q: 0.0001 },
    { goods: ['retail'], q: 0.001 }, { goods: ['transport'], q: 0.0004 }, { goods: ['medicine'], q: 0.0002 }],
  // Comforts: what a household buys first once everyday needs are met (a radio, a better chair, a good suit,
  // books, a watch). Bought up to COMFORTS.BASKETS times over before any finery. With them come more shopping,
  // a doctor when needed, fares, a bank account and a maid of all work (14m step 1).
  luxury: [{ goods: ['consumer'], q: 0.0015 }, { goods: ['furniture'], q: 0.001 }, { goods: ['fineClothes'], q: 0.0008 }, { goods: ['paper'], q: 0.0003 }, { goods: ['luxuries'], q: 0.0003 },
    { goods: ['retail'], q: 0.0012 }, { goods: ['domestic'], q: 0.001 }, { goods: ['finance'], q: 0.0003 }, { goods: ['medicine'], q: 0.0005 }, { goods: ['transport'], q: 0.0004 },
    // Electric light, and later the wireless, the refrigerator and the washing machine (power in the home, wave 2
    // brief 12): bought only in the homes on the mains (`grid`: scaled by homePower, the share of homes wired).
    { goods: ['power'], q: 0.0003, grid: true }],
  // Finery: what only the well-off buy, with what is left beyond a comfortable home (jewels, silver, fine
  // wines and tailoring, the motor car and the grand piano; a household of servants and a banker).
  finery: [{ goods: ['luxuries'], q: 0.002 }, { goods: ['fineClothes'], q: 0.0006 }, { goods: ['consumer'], q: 0.0008 }, { goods: ['furniture'], q: 0.0006 },
    { goods: ['domestic'], q: 0.0015 }, { goods: ['finance'], q: 0.0003 }],
};
// Power in the home (wave 2 brief 12). A home burns power only once it is wired to the mains, and homes are
// wired street by street, as the stations have power to spare for them: at most WIRE of a nation's homes a
// year (wireHomes). Until then they light their rooms with lamp oil and coal as before (the everyday basket's
// fuel). With Electronics known, wired homes buy appliances (the wireless, the refrigerator, the washing
// machine) and draw up to APPLIANCES times what light alone takes: they too come into homes over years, as the
// stations have power to spare (E.homeAppl, the share of wired homes running them, at most WIRE a year).
// The homes waiting for the wires or the power are customers a new station would find (E.powWant, prospectOf).
const HOME_POWER = { WIRE: 0.05, APPLIANCES: 2.5, DARK: 0.9, LIT: 0.97 };
// The share of a full home's power a nation's homes draw: the share wired, times what they run.
function homePower(c) {
  const w = (c.econ && c.econ.homeWired) || 0;
  return w > 0 ? w * homeAppliances(c) : 0;
}
// What a wired home runs: light alone, or appliances too once Electronics is known.
function homeAppliances(c) { return 1 + (HOME_POWER.APPLIANCES - 1) * ((c.econ && c.econ.homeAppl) || 0); }
// The luxury basket as it was before comforts and finery were told apart: only to read old saves' markets.
const OLD_LUXURY_NEEDS = [{ goods: ['luxuries'], q: 0.002 }, { goods: ['consumer'], q: 0.0015 }, { goods: ['furniture'], q: 0.001 }, { goods: ['fineClothes'], q: 0.0008 }, { goods: ['paper'], q: 0.0003 }];
// What people spend beyond everyday needs (65% of what is left; the rest is saved) goes first on comforts, up
// to this many baskets of them, and only then on finery: a clerk buys a radio before a diamond.
const COMFORTS = { SPEND: 0.65, BASKETS: 2 };
// When private or cooperative savings sit idle beyond a working buffer (BUFFER of a year's GDP), owners spend
// more of their surplus on luxuries and services, draw a dividend from the excess pool, and cut reinvestment;
// cooperatives pay a higher dividend to their workers instead of hoarding into the pool.
const IDLE_POOL = { BUFFER: 0.08, SPAN: 0.16, MAX_SPEND: 0.90, MIN_REINV: 0.25, DIV_RATE: 0.025 };
function idlePoolFactor(E) {
  const y = yearlyOf(E.gdpM || 0);
  if (!(y > 0) || !(E.investPool > 0)) return 0;
  return clamp((E.investPool / y - IDLE_POOL.BUFFER) / IDLE_POOL.SPAN, 0, 1);
}
// Baskets of comforts (luxM) and of finery (finM) a person buys with `rem` left after everyday needs.
function topTiers(rem, Cl, Cf, sp = COMFORTS.SPEND) {
  const spend = Math.max(0, rem) * sp, comf = Math.min(spend, COMFORTS.BASKETS * Cl);
  return { luxM: comf / Math.max(1e-9, Cl), finM: (spend - comf) / Math.max(1e-9, Cf) };
}
// The standard of living the top tiers give (0-1): comforts in full make most of it, a basket of finery the rest.
function topTierSol(lGot, fGot, Cl, Cf) {
  return Math.min(1, 0.8 * Math.min(1, lGot / Math.max(1e-9, COMFORTS.BASKETS * Cl)) + 0.2 * Math.min(1, fGot / Math.max(1e-9, Cf)));
}

const FARM_JOBS = { laborers: 900, clerks: 50, landowners: 50 };
const MINE_JOBS = { laborers: 900, clerks: 70, capitalists: 30 };
const FACTORY_JOBS = { workers: 800, clerks: 170, capitalists: 30 };
// Services (14m step 1): shop assistants, bank clerks and doctors are clerks; porters, carters, nurses, guards and
// servants are laborers (a jobless factory hand takes a laborer's job first, JOBLESS.FILL).
const SHOP_JOBS = { clerks: 300, laborers: 650, capitalists: 50 };
const HAULAGE_JOBS = { laborers: 850, clerks: 120, capitalists: 30 };
const BANK_JOBS = { clerks: 700, laborers: 200, capitalists: 100 };
const PRACTICE_JOBS = { clerks: 500, laborers: 450, capitalists: 50 };
// Servants are placed by registry offices, whose keepers own the business and take the small margin left after pay.
const SERVANT_JOBS = { laborers: 940, clerks: 40, capitalists: 20 };
// Power stations and dams (14j step 3) are small in hands and large in plant: stokers, fitters and linesmen,
// engineers and the office. A coal station handles coal and ash; an oil station pumps its fuel; a dam is tended.
const STATION_JOBS = { workers: 90, clerks: 40, capitalists: 10 };
const OIL_STATION_JOBS = { workers: 60, clerks: 35, capitalists: 10 };
const DAM_JOBS = { workers: 40, clerks: 30, capitalists: 10 };

const METHOD_HAND_NAME = { Agriculture: 'Hand and horse', Extraction: 'Pick and shovel', Industry: 'Hand work', Services: 'Counter and ledger' };

// Inputs listed in `support` only boost output (missing them slows a building
// down); all other inputs are materials, and output stops without them.
const BUILDINGS = {
  farm: { name: 'Grain Farm', kind: 'Agriculture', res: 'arable', out: { grain: 45 }, in: { tools: 1.5, fertilizer: 1.5 }, jobs: FARM_JOBS, cost: 18000 },
  ranch: { name: 'Ranch', kind: 'Agriculture', res: 'pasture', out: { meat: 30 }, in: { grain: 5 }, jobs: FARM_JOBS, cost: 18000 },
  plantation: { name: 'Fiber Plantation', kind: 'Agriculture', res: 'arable', out: { fiber: 45 }, in: { tools: 1.5, fertilizer: 1.5 }, jobs: FARM_JOBS, cost: 18000 },
  fishery: { name: 'Fishing Fleet', kind: 'Extraction', res: 'fish', out: { fish: 36 }, in: { fuel: 1 }, jobs: MINE_JOBS, cost: 21000 },
  logging: { name: 'Logging Camp', kind: 'Extraction', res: 'forest', out: { timber: 45 }, in: { tools: 1.5 }, jobs: MINE_JOBS, cost: 18000 },
  coalMine: { name: 'Coal Mine', kind: 'Extraction', res: 'coal', out: { coal: 36 }, in: { tools: 2, explosives: 0.8 }, jobs: MINE_JOBS, cost: 27000 },
  ironMine: { name: 'Iron Mine', kind: 'Extraction', res: 'iron', out: { iron: 30 }, in: { tools: 2, explosives: 0.8 }, jobs: MINE_JOBS, cost: 27000 },
  oilWell: { name: 'Oil Well', kind: 'Extraction', res: 'oil', out: { oil: 26 }, in: { tools: 2 }, jobs: MINE_JOBS, cost: 30000 },
  steelMill: { name: 'Steel Mill', kind: 'Industry', out: { steel: 36 }, in: { iron: 20, coal: 12 }, jobs: FACTORY_JOBS, cost: 45000 },
  toolWorks: { name: 'Tool Works', kind: 'Industry', out: { tools: 34 }, in: { steel: 12, timber: 8 }, jobs: FACTORY_JOBS, cost: 42000 },
  refinery: { name: 'Refinery', kind: 'Industry', out: { fuel: 42 }, in: { oil: 22 }, jobs: FACTORY_JOBS, cost: 45000 },
  textileMill: { name: 'Textile Mill', kind: 'Industry', out: { clothes: 35 }, in: { fiber: 25 }, jobs: FACTORY_JOBS, cost: 36000 },
  furnitureWorks: { name: 'Furniture Works', kind: 'Industry', out: { furniture: 31 }, in: { lumber: 18 }, jobs: FACTORY_JOBS, cost: 36000 },
  applianceFactory: { name: 'Appliance Factory', kind: 'Industry', out: { consumer: 24 }, in: { steel: 8, fuel: 6 }, jobs: FACTORY_JOBS, cost: 48000 },
  luxuryWorkshop: { name: 'Luxury Workshop', kind: 'Industry', out: { luxuries: 14 }, in: { fiber: 6, timber: 6 }, jobs: FACTORY_JOBS, cost: 36000 },
  // Arms in stages (14l step 3): rifles, pistols and machine guns from steel and seasoned wood; cartridges and
  // shells from explosives and steel; guns from a heavy works that casts and bores steel over coal fires.
  armsFactory: { name: 'Small Arms Works', kind: 'Industry', out: { smallArms: 27 }, in: { steel: 12, lumber: 3 }, jobs: FACTORY_JOBS, cost: 45000 },
  munitionsWorks: { name: 'Munitions Works', kind: 'Industry', out: { ammunition: 32 }, in: { explosives: 8, steel: 6 }, jobs: FACTORY_JOBS, cost: 45000 },
  gunFoundry: { name: 'Gun Foundry', kind: 'Industry', out: { artillery: 15 }, in: { steel: 18, coal: 6 }, jobs: FACTORY_JOBS, cost: 60000 },
  // The first batch of new goods (ROADMAP 14l step 2).
  cottonPlantation: { name: 'Cotton Plantation', kind: 'Agriculture', res: 'arable', out: { cotton: 42 }, in: { tools: 1.5, fertilizer: 1.5 }, jobs: FARM_JOBS, cost: 18000 },
  sheepFarm: { name: 'Sheep Farm', kind: 'Agriculture', res: 'pasture', out: { wool: 34 }, in: { grain: 3 }, jobs: FARM_JOBS, cost: 16000 },
  saltWorks: { name: 'Salt Works', kind: 'Extraction', res: 'salt', out: { salt: 45 }, in: { tools: 1.5 }, jobs: MINE_JOBS, cost: 20000 },
  sulfurMine: { name: 'Sulfur Mine', kind: 'Extraction', res: 'sulfur', out: { sulfur: 30 }, in: { tools: 2, explosives: 0.8 }, jobs: MINE_JOBS, cost: 27000 },
  quarry: { name: 'Quarry', kind: 'Extraction', res: 'stone', out: { stone: 55 }, in: { tools: 1.5, explosives: 0.8 }, jobs: MINE_JOBS, cost: 18000 },
  sawmill: { name: 'Sawmill', kind: 'Industry', out: { lumber: 36 }, in: { timber: 26 }, jobs: FACTORY_JOBS, cost: 30000 },
  cottonMill: { name: 'Cotton Mill', kind: 'Industry', out: { cloth: 30 }, in: { cotton: 22 }, jobs: FACTORY_JOBS, cost: 36000 },
  tailor: { name: 'Clothing Works', kind: 'Industry', out: { fineClothes: 20 }, in: { cloth: 12, wool: 8 }, jobs: FACTORY_JOBS, cost: 36000 },
  cannery: { name: 'Cannery', kind: 'Industry', out: { cannedFood: 26 }, in: { meat: 10, salt: 4, steel: 2 }, jobs: FACTORY_JOBS, cost: 38000 },
  paperMill: { name: 'Paper Mill', kind: 'Industry', out: { paper: 28 }, in: { timber: 18, chemicals: 2 }, jobs: FACTORY_JOBS, cost: 40000 },
  cementWorks: { name: 'Cement Works', kind: 'Industry', out: { cement: 34 }, in: { stone: 24, coal: 10 }, jobs: FACTORY_JOBS, cost: 40000 },
  chemicalWorks: { name: 'Chemical Works', kind: 'Industry', out: { chemicals: 30 }, in: { salt: 12, sulfur: 8, coal: 8 }, jobs: FACTORY_JOBS, cost: 50000 },
  fertilizerPlant: { name: 'Fertilizer Plant', kind: 'Industry', out: { fertilizer: 34 }, in: { chemicals: 10 }, jobs: FACTORY_JOBS, cost: 42000 },
  explosivesWorks: { name: 'Explosives Works', kind: 'Industry', out: { explosives: 22 }, in: { chemicals: 14 }, jobs: FACTORY_JOBS, cost: 45000 },
  // Services (ROADMAP 14m step 1): premises in the towns (no land or deposit), real hands and real inputs.
  // Shops are lit and heated and wrap what they sell; carters feed their horses and wear out wagons; banks and
  // doctors keep books, and doctors dispense medicines; servants are boarded by the households they serve,
  // which keep almost nothing of what they are paid (labShare).
  shops: { name: 'Shops', kind: 'Services', out: { retail: 22 }, in: { paper: 0.5, fuel: 0.7 }, jobs: SHOP_JOBS, cost: 28000 },
  haulage: { name: 'Carters and Hauliers', kind: 'Services', out: { transport: 26 }, in: { grain: 3.5, tools: 0.8, fuel: 1.2 }, jobs: HAULAGE_JOBS, cost: 24000, how: 'Carts and horses' },
  bank: { name: 'Banks', kind: 'Services', out: { finance: 20 }, in: { paper: 1.4 }, jobs: BANK_JOBS, cost: 50000 },
  practice: { name: 'Doctors\' Practices', kind: 'Services', out: { medicine: 16 }, in: { chemicals: 2, paper: 0.4 }, jobs: PRACTICE_JOBS, cost: 36000 },
  servants: { name: 'Domestic Service', kind: 'Services', out: { domestic: 22 }, in: { grain: 2.2, fuel: 0.7 }, jobs: SERVANT_JOBS, cost: 4000, labShare: 0.95 },
  // Power (ROADMAP 14j step 3). A station's boilers and turbines turn coal or fuel oil into electric power for
  // the works that have fitted motors; a dam turns falling water into it and burns nothing, where the land has
  // the water (res). A central station gets about twice the work out of a tonne of coal that a works' own
  // steam engine does (large boilers and turbines against small engines, belts and shafts): POWER.COAL and
  // POWER.FUEL per unit of power, against FUEL_SUB.RATIO of coal or 1 of fuel in a works' own engines.
  // They run to the load: a station burns only for the power that is drawn (tickProduction).
  powerStation: { name: 'Coal Power Station', kind: 'Industry', out: { power: 12 }, in: { coal: 7.8 }, jobs: STATION_JOBS, cost: 10000, power: true, how: 'Boilers and turbines' },
  oilStation: { name: 'Oil Power Station', kind: 'Industry', out: { power: 12 }, in: { fuel: 6 }, jobs: OIL_STATION_JOBS, cost: 8000, power: true, how: 'Oil-fired boilers and turbines' },
  hydroDam: { name: 'Hydroelectric Dam', kind: 'Industry', res: 'water', out: { power: 12 }, in: {}, jobs: DAM_JOBS, cost: 30000, power: true, how: 'Water turbines' },
};
// Coal and fuel a power station burns per unit of power (the recipes above, per level).
const POWER = { COAL: 0.65, FUEL: 0.5 };
const POWER_BUILDINGS = Object.keys(BUILDINGS).filter(k => BUILDINGS[k].power);
// Every farm, mine and factory sends its goods by carrier (14m step 1): bought as a service, and without enough
// carriers a business moves its goods itself, slowly (SOFT_GOODS). Bulk raw goods need the most carrying.
const CARRIAGE = { Agriculture: 0.8, Extraction: 1.2, Industry: 1 };
// Power goes by wire, not by cart, and a station's coal is carried to it by those who sell it.
for (const k in BUILDINGS) { const def = BUILDINGS[k]; if (CARRIAGE[def.kind] && !def.power) def.in.transport = CARRIAGE[def.kind]; }
const BUILDING_KEYS = Object.keys(BUILDINGS);
const SUPPORT_GOODS = { tools: true, fuel: true };
// Inputs a building can partly do without (what share of its output hangs on them): without carriers it moves
// its own goods, and loses this share of its output.
const SOFT_GOODS = { transport: 0.15 };
// Inputs that raise a building's yield without being needed (14l step 2): fertilizer on fields, explosives in
// mines and quarries. At full supply output is this much higher; without them the building works as before.
// Paid for only as delivered, like any input.
const BOOST_GOODS = { fertilizer: 0.2, explosives: 0.15 };
// Boosts work on the land and in the ground only: in a factory the same goods are materials (a munitions works
// cannot fill a shell without explosives, 14l step 3). The boost a good gives a building of this kind, or 0.
const BOOST_KINDS = { Agriculture: true, Extraction: true };
function boostAt(kind, g) { return BOOST_KINDS[kind] ? BOOST_GOODS[g] || 0 : 0; }
// What a building's boosts add to its output at the supply shares given (f: good -> share of demand met).
function boostOf(ins, f, kind) {
  let k = 1;
  for (const g in ins) { const b = boostAt(kind, g); if (b) k += b * (f ? f[g] : 1); }
  return k;
}
// Substitutes (4d; the owner's decision: the concrete way). Buildings that burn fuel can burn coal instead,
// RATIO tonnes of coal for a unit of fuel: each nation's industry shifts its mix toward the cheaper and the
// more available of the two (`econ.fuelMix`, smoothed at SPEED), so a nation short of oil burns more coal. Households
// heat with either (the needs above).
const FUEL_SUB = { RATIO: 1.3, MIN_F: 0.05, SPEED: 0.3 };
// Production methods (ROADMAP 14j). Each building type has one or more methods, each its own recipe (inputs,
// outputs, jobs by class); a building works by one of them (`b.m`, an index, 0 when unset). Method 0 is the
// building's own recipe above (hand work). Owners switch to the method that pays best (adoptMethods). Each
// method has a key: the building type for method 0, "type:id" for the others (the fuel mix `E._inMap` and the
// accounts' value added are kept by key). labF scales the labour share of value added, so that pay per head
// stays about what hand work pays when a method needs fewer hands and makes more; what the machines add goes
// to the owners, who paid for them.
// A recipe's own fuel can be burnt as coal instead (FUEL_SUB, the nation's fuel mix) where the recipe burns
// no coal of its own: lamps, stoves and kilns take either. `flex` is that quantity; what a fixed drive burns
// (below) is not part of it.
for (const t of BUILDING_KEYS) {
  const d = BUILDINGS[t];
  d.methods = [{ id: 'hand', key: t, t, i: 0, name: d.how || METHOD_HAND_NAME[d.kind], in: d.in, out: d.out, jobs: d.jobs, labF: 1, tech: null,
    flex: d.in.fuel && !d.in.coal && !d.power ? d.in.fuel : 0 }];
}
// The second choice (14j step 2): hand or machine. Factories, farms and mines can work with machines once a
// technology opens them, in place of the flat output bonuses those technologies used to give: fewer hands,
// more output, and tools and energy bought to run the machines (out: output multiplied; mat: the coal and fuel a
// factory burns per unit of output, below 1 because machine works waste less heat: the hot blast cut the coal
// per ton of iron by two thirds, and better boilers and kilns followed; other materials go into the product
// tonne for tonne, so they scale with output; jobs per level; extra: tools per level, and fuel where the
// machines are tractors).
// The third choice (14j step 3): what drives the machines. `energy` is the work a level's machines need a
// month, in units of fuel burnt in an engine, and `drives` the ways it can be had (DRIVES): the works' own
// steam engines burn coal, its own oil engines burn fuel, electric motors draw power from the stations. Each
// drive is its own method, so a works is tied to what its engines burn until its owners pay to change them
// (RETOOL.DRIVE), and a nation cut off from coal or oil has works standing. No drive makes more than another:
// they differ only in what they buy. The automated plant is electric by nature (its controls and motors).
// Tractors burn fuel, or coal in steam traction engines (the fuel mix), as before.
const DRIVES = {
  steam: { label: 'steam', good: 'coal', per: FUEL_SUB.RATIO, runs: 'coal' },
  oil: { label: 'oil engines', good: 'fuel', per: 1, runs: 'fuel' },
  electric: { label: 'electric', good: 'power', per: 1, tech: 'electrification', runs: 'electric power' },
};
const METHOD_SPECS = {
  Industry: [
    { id: 'line', name: 'Mechanized line', tech: 'assembly', out: 1.4, mat: 0.8, jobs: { workers: 700, clerks: 170, capitalists: 30 }, extra: { tools: 1 }, energy: 1, drives: ['steam', 'oil', 'electric'] },
    { id: 'auto', name: 'Automated plant', tech: 'automation', out: 1.9, mat: 0.65, jobs: { workers: 260, clerks: 200, capitalists: 30 }, extra: { tools: 3 }, energy: 3, drives: ['electric'] },
  ],
  Agriculture: [
    { id: 'machine', name: 'Tractors and reapers', tech: 'mechFarming', out: 1.3, jobs: { laborers: 420, clerks: 60, landowners: 50 }, extra: { tools: 0.75, fuel: 1 } },
  ],
  Extraction: [
    { id: 'machine', name: 'Machine working', tech: 'deepMining', out: 1.4, jobs: null, extra: { tools: 1 }, energy: 1, drives: ['steam', 'oil', 'electric'] },
  ],
};
// A building's own machines in place of its kind's (METHOD_SPECS shape). Electric trams (wave 2 brief 12): the
// carriers' second method where the towns have power, open with Electrification. A tram carries half as much
// again as the carts and horses it replaces, with fewer hands per fare; it eats no oats (inF: the hand
// recipe's inputs it keeps, by share: the lorries for goods stay) and draws power from the stations for its motors.
// Trams run only in towns (`town`: the least share of a province's people living in its towns, urbanPop): in the
// countryside the carriers keep their carts.
const METHOD_OWN = {
  haulage: [{ id: 'tram', name: 'Electric trams', tech: 'electrification', town: 0.33, out: 1.5, inF: { grain: 0, fuel: 0.5 }, jobs: { laborers: 480, clerks: 150, capitalists: 30 }, extra: { tools: 0.6 }, energy: 1, drives: ['electric'] }],
};
// Boats at sea and camps in the woods are not on the wires.
const NO_ELECTRIC = { fishery: true, logging: true };
const METHOD_NAMES = { fishery: { machine: 'Steam trawlers', 'machine:oil': 'Motor trawlers' }, logging: { machine: 'Steam logging', 'machine:oil': 'Mechanized logging' },
  oilWell: { machine: 'Rotary drilling (steam)', 'machine:oil': 'Rotary drilling (oil engines)', 'machine:electric': 'Rotary drilling (electric)' } };
function wageHeads(jobs) { let w = 0; for (const t in jobs) if (WAGE_WEIGHT[t]) w += jobs[t] * WAGE_WEIGHT[t]; return w; }
// A machine method of a building, with one drive (or none: tractors). The first drive of each machine keeps
// the machine's key ("type:id", as saves made before the drives know it); the others are "type:id:drive".
function makeMethod(t, sp, drive, first) {
  const d = BUILDINGS[t], h = d.methods[0], ins = {}, out = {}, D = drive && DRIVES[drive];
  for (const g in d.out) out[g] = d.out[g] * sp.out;
  // Materials scale with output; tools and fuel run the machines (support goods are not materials), and
  // fertilizer and explosives (BOOST_GOODS, 14l) go by the field and the seam, not by the tonne, so machines
  // use as much of them as hand work and their boost multiplies the machines' larger output.
  for (const g in d.in) ins[g] = ((SUPPORT_GOODS[g] && d.kind !== 'Industry') || boostAt(d.kind, g) ? d.in[g] : d.in[g] * sp.out * (sp.mat && (g === 'coal' || g === 'fuel') ? sp.mat : 1)) * (sp.inF && sp.inF[g] != null ? sp.inF[g] : 1);
  for (const g in ins) if (!(ins[g] > 0)) delete ins[g];
  let flex = ins.fuel && !d.in.coal ? ins.fuel : 0;
  for (const g in sp.extra) {
    ins[g] = (ins[g] || 0) + sp.extra[g];
    if (g === 'fuel' && !d.in.coal) flex += sp.extra[g];
  }
  if (D) ins[D.good] = (ins[D.good] || 0) + sp.energy * D.per;
  // jobs: null keeps the hand work's hands (machine working in mines: pumps and winding engines let as many
  // miners as before cut more from deeper seams).
  const jobs = {};
  if (sp.jobs) for (const j in sp.jobs) jobs[mapJobKind(d, j)] = sp.jobs[j];
  else Object.assign(jobs, d.jobs);
  const id = first || !drive ? sp.id : sp.id + ':' + drive, named = METHOD_NAMES[t] && METHOD_NAMES[t][id];
  d.methods.push({ id, key: t + ':' + id, t, i: d.methods.length, mach: sp.id, drive: drive || null, in: ins, out, jobs, tech: sp.tech, tech2: (D && D.tech) || null, flex, town: sp.town || 0,
    name: named || (!D || sp.drives.length < 2 ? sp.name : sp.name + ' (' + D.label + ')'),
    labF: wageHeads(jobs) / wageHeads(h.jobs) / sp.out });
}
const drivesOf = (t, sp) => (sp.drives || [null]).filter(dr => !(dr === 'electric' && NO_ELECTRIC[t]));
for (const t of BUILDING_KEYS) {
  const d = BUILDINGS[t], specs = d.power ? [] : METHOD_OWN[t] || METHOD_SPECS[d.kind] || [];
  // Each machine's first drive first (the places saves know: 1 the line or the machine, 2 the automated plant),
  // then the other drives.
  for (const sp of specs) makeMethod(t, sp, drivesOf(t, sp)[0], true);
  for (const sp of specs) for (const dr of drivesOf(t, sp).slice(1)) makeMethod(t, sp, dr, false);
}
// A spec's owner class follows the building's own (capitalists in mines and works, landowners on farms).
function mapJobKind(d, j) { return (j === 'capitalists' || j === 'landowners') ? (d.jobs.landowners ? 'landowners' : 'capitalists') : j; }
const METHOD_BY_KEY = {};
const FUEL_USERS = [];
let MIN_BUILD_COST = Infinity;
for (const t of BUILDING_KEYS) {
  const bd = BUILDINGS[t];
  bd._g0 = Object.keys(bd.out)[0];
  if (bd.cost < MIN_BUILD_COST) MIN_BUILD_COST = bd.cost;
  for (const m of bd.methods) {
    METHOD_BY_KEY[m.key] = m;
    m._outList = Object.entries(m.out);
    m._inList = Object.entries(m.in);
    m._jobsList = Object.entries(m.jobs);
    m._wageJobs = m._jobsList.filter(e => WAGE_WEIGHT[e[0]]).map(e => [e[0], e[1], WAGE_WEIGHT[e[0]]]);
    m._wageHeads = wageHeads(m.jobs);
  }
}
listFuelUsers();
// The goods a nation's works of a type buy, over the methods they run by (o: nationalIndustry's entry).
function industryInputs(E, t, o) {
  const ms = BUILDINGS[t].methods.filter(m => o && o.byMethod && o.byMethod[m.name]), set = {};
  for (const m of ms.length ? ms : [BUILDINGS[t].methods[0]]) for (const g in inputsOf(E, m.key)) set[g] = 1;
  return set;
}
// The recipe a building works by, and its jobs per level.
function recipeOf(b) { const ms = BUILDINGS[b.t].methods; return ms[b.m] || ms[0]; }
function jobsOf(b) { return recipeOf(b).jobs; }
// Method keys whose recipe has fuel that can be burnt as coal instead (FUEL_USERS, filled in once the methods are known).
function listFuelUsers() { FUEL_USERS.length = 0; for (const k in METHOD_BY_KEY) if (METHOD_BY_KEY[k].flex > 0) FUEL_USERS.push(k); }
// The share of a fuel-burning building's energy that comes from fuel (the rest from coal), from prices and
// how much of each the market can supply (effF: the share of demand met).
function fuelMixTarget(P, effF) {
  const wf = Math.max(FUEL_SUB.MIN_F, effF.fuel) / (P.fuel * P.fuel);
  const pc = FUEL_SUB.RATIO * P.coal, wc = Math.max(FUEL_SUB.MIN_F, effF.coal) / (pc * pc);
  return wf / (wf + wc);
}
// A method's inputs at a share s of its flexible fuel burnt as fuel (the rest as coal, FUEL_SUB.RATIO each).
function mixedInputs(m, s) {
  const rin = m.in, ins = Object.assign({}, rin);
  if (m.flex === rin.fuel && !rin.coal) { ins.fuel = rin.fuel * s; ins.coal = rin.fuel * (1 - s) * FUEL_SUB.RATIO; }
  else { ins.fuel = rin.fuel - m.flex * (1 - s); ins.coal = (rin.coal || 0) + m.flex * (1 - s) * FUEL_SUB.RATIO; }
  return ins;
}
// The share of a method's fuel that is had as fuel (the rest of its flexible part as coal) at a nation's mix.
function fuelShare(E, m) {
  if (!(m.flex > 0) || E.fuelMix == null) return 1;
  return m.flex === m.in.fuel ? E.fuelMix : 1 - m.flex / m.in.fuel * (1 - E.fuelMix);
}
// A nation's inputs for each fuel-burning building, with its fuel split between fuel and coal.
function fuelInputs(E) {
  const s = E.fuelMix == null ? 1 : E.fuelMix, m = {};
  for (const k of FUEL_USERS) m[k] = mixedInputs(METHOD_BY_KEY[k], s);
  return m;
}
// A building's inputs in a nation (with the fuel mix), for the cost and investment sums: by type (its hand
// method) or by a method's key.
function inputsOf(E, t) {
  if (E && E._inMap && E._inMap[t]) return E._inMap[t];
  const M = METHOD_BY_KEY[t];
  // The fuel mix map is transient (not saved); rebuild a fuel burner's split from the saved mix.
  if (!E || E.fuelMix == null || !(M.flex > 0)) return M.in;
  return mixedInputs(M, E.fuelMix);
}
const PRODUCER_OF = {};
for (const k of BUILDING_KEYS) { const g = Object.keys(BUILDINGS[k].out)[0]; if (!PRODUCER_OF[g]) PRODUCER_OF[g] = k; }
// A good's place in its chain, for the Market screen: what it is made from, and who uses it (14l).
function goodChain(gk) {
  const b = PRODUCER_OF[gk], def = b && BUILDINGS[b];
  const from = def ? Object.keys(def.in).filter(g => !SUPPORT_GOODS[g] && !boostAt(def.kind, g) && !SOFT_GOODS[g]).map(g => GOODS[g].name) : [];
  const usedBy = BUILDING_KEYS.filter(k => BUILDINGS[k].in[gk]).map(k => BUILDINGS[k].name);
  const tiers = Object.keys(NEEDS).filter(t => NEEDS[t].some(gr => gr.goods.includes(gk)));
  const state = (typeof STATE_WORKS !== 'undefined' && STATE_WORKS[gk]) || (typeof BUILD_MATERIALS !== 'undefined' && BUILD_MATERIALS[gk]);
  return { from, res: def && def.res ? RES_INFO[def.res] : null, usedBy, tiers, state: !!state, boost: BOOST_GOODS[gk] || 0, local: !!LOCAL_GOODS[gk] };
}
const RES_USERS = {};
for (const k of BUILDING_KEYS) { const r = BUILDINGS[k].res; if (r) (RES_USERS[r] = RES_USERS[r] || []).push(k); }

const ECON = {
  SUBSIST: 0.005, // grain per peasant per month
  LABOR_SHARE: 0.65,
  BUILD_MONTHS: 6,
  PRICE_MIN: 0.25, PRICE_MAX: 4, ELASTICITY: 0.6, PRICE_SPEED: 0.25,
  EXPORT_PRICE: 2, // how strongly buyers abroad favour the cheaper seller: sales go by goods to spare x (weakness of its currency)^this
};

const zeroGoods = () => { const o = {}; for (const g of GOOD_KEYS) o[g] = 0; return o; };
const zeroPops = () => { const o = {}; for (const t of POP_KEYS) o[t] = 0; return o; };

// ------------------------------------------------------------------ setup

function initProvinceResources(game) {
  const rng = makeRng(game.seed + '|res');
  const { height, provOf, provinces } = game.world;
  const hsum = new Float32Array(provinces.length), cnt = new Float32Array(provinces.length);
  for (let t = 0; t < provOf.length; t++) { const p = provOf[t]; if (p >= 0) { hsum[p] += height[t]; cnt[p]++; } }
  for (const P of provinces) {
    const h = hsum[P.id] / Math.max(1, cnt[P.id]);
    const tiles = P.tiles;
    const lowland = clamp(1.15 - h * 1.5, 0.05, 1);
    P.res = {
      arable: Math.round(tiles * lowland * 0.35 * rng.range(0.5, 1.5)),
      pasture: Math.round(tiles * 0.1 * rng.range(0.2, 1.6)),
      forest: Math.round(tiles * clamp(h * 1.4, 0.15, 1) * 0.25 * rng.range(0.3, 1.6)),
      coal: rng.chance(0.35 + h * 0.4) ? rng.int(4, Math.ceil(tiles / 2)) : 0,
      iron: rng.chance(0.3 + h * 0.4) ? rng.int(4, Math.ceil(tiles / 2.5)) : 0,
      oil: rng.chance(0.2) ? rng.int(6, Math.ceil(tiles / 1.2)) : 0,
      fish: P.coastal ? rng.int(2, Math.ceil(tiles / 5) + 2) : 0,
    };
  }
  for (const P of provinces) { const h = hsum[P.id] / Math.max(1, cnt[P.id]); addNewResources(game, P, h); addWaterPower(game, P, h); }
}

// Resources added with the first batch of new goods (14l step 2), drawn from their own stream so the older
// resources stay where they were; also fills them in for saves made before they existed.
function addNewResources(game, P, h) {
  if (!P.res || P.res.stone != null) return;
  const rng = makeRng(game.seed + '|res2|' + P.id), tiles = P.tiles;
  P.res.salt = rng.chance(P.coastal ? 0.5 : 0.2) ? rng.int(3, Math.ceil(tiles / 3) + 3) : 0; // sea salt on coasts, rock salt inland
  P.res.sulfur = rng.chance(0.1 + h * 0.25) ? rng.int(3, Math.ceil(tiles / 3) + 2) : 0;
  P.res.stone = Math.round(tiles * (0.06 + 0.14 * clamp(h, 0, 1)) * rng.range(0.5, 1.5));
}

// Falling water a dam can be built on (14j step 3): rivers dropping out of high ground. Likelier and larger
// the higher a province lies; drawn from its own stream, so the older resources stay where they were, and
// filled in for saves made before it existed. Each unit is a site for one level of dam.
function addWaterPower(game, P, h) {
  if (!P.res || P.res.water != null || P._waterDrawn) return;
  P._waterDrawn = true;
  const rng = makeRng(game.seed + '|res3|' + P.id);
  const w = rng.chance(clamp(0.05 + h * 0.9, 0.05, 0.75)) ? rng.int(1, Math.ceil(P.tiles / 6) + 1) : 0;
  // Kept only where there is some, so saves stay small: a province without the key has none (and a save
  // made before falling water is drawn again from the same stream, to the same answer).
  if (w > 0) P.res.water = w;
}

// Saves made before a good existed: its prices, stocks and flows start at their defaults.
function migrateGoods(game) {
  // The one arms good split in three (arsenal.js), before the goods a save lacks are filled in.
  migrateArms(game);
  const { height, provOf, provinces } = game.world;
  if (provinces.some(p => p.res && (p.res.stone == null || (p.res.water == null && !p._waterDrawn)))) {
    const hsum = new Float32Array(provinces.length), cnt = new Float32Array(provinces.length);
    for (let t = 0; t < provOf.length; t++) { const p = provOf[t]; if (p >= 0) { hsum[p] += height[t]; cnt[p]++; } }
    for (const P of provinces) { const h = hsum[P.id] / Math.max(1, cnt[P.id]); addNewResources(game, P, h); addWaterPower(game, P, h); }
  }
  const PRICE = { prices: 1, pprod: 1, pFree: 1, fulfill: 2, fulfillS: 2 };
  // Only goods the save did not know (none in its world prices) are filled in. Other maps are filled one good at a
  // time, the first time it is needed (goods in transit start with their lanes full, the usual unsold share starts
  // at the first month's, goods landed and the state's pending purchases as they come): a good missing there is not
  // yet begun, and a 0 put in for it would change what its first use does, so a loaded game would not go on as the
  // one played through.
  const known = new Set(Object.keys((game.worldMarket && game.worldMarket.prices) || {}));
  const fill = (o, key) => {
    if (!o || typeof o !== 'object' || Array.isArray(o) || !('grain' in o) || !('steel' in o)) return;
    for (const g of GOOD_KEYS) if (!(g in o) && !known.has(g)) o[g] = PRICE[key] === 1 ? GOODS[g].base : PRICE[key] === 2 ? 1 : 0;
  };
  const seed = game.countries.filter(c => c.alive && c.econ && c.econ.prices && !(NEW_GOODS[0] in c.econ.prices));
  const seedSvc = game.countries.filter(c => c.alive && c.econ && c.econ.prices && !(SERVICE_GOODS[0] in c.econ.prices));
  const seedPow = game.countries.filter(c => c.alive && c.econ && c.econ.prices && !('power' in c.econ.prices));
  for (const c of game.countries) if (c.econ) for (const k in c.econ) fill(c.econ[k], k);
  if (game.worldMarket) for (const k in game.worldMarket) fill(game.worldMarket[k], k);
  for (const c of seed) seedNewIndustries(game, c);
  // A save older than the new goods too has no canned food or fine clothes in its markets to read the tiers from.
  for (const c of seedSvc) seedServices(game, c, seed.includes(c));
  for (const c of seedPow) seedPower(game, c);
  // Saves made before the health budget hired the practices' doctors (14m step 2, stateservices.js).
  if (typeof seedPublicCare === 'function') for (const c of game.countries) if (c.alive && c.econ && c.econ.gov && c.econ.offPay == null) seedPublicCare(game, c);
}

// A save made before electric power (14j step 3): its automated plants ran on fuel and now run on motors, so
// coal stations are laid down for the power they draw, in the province that draws the most, with hands from its
// peasants (as seedServices does). Without them the plants would stand idle until investors had built some.
function seedPower(game, c) {
  const E = c.econ, prod = E.prod || 1;
  let draw = 0, best = null, bd = 0;
  for (const p of provincesOf(game, c.id)) {
    if (!p.pops || !p.buildings) continue;
    let d = 0;
    for (const b of p.buildings) d += (recipeOf(b).in.power || 0) * b.level * prod;
    draw += d;
    if (d > bd) { bd = d; best = p; }
  }
  if (!best) return;
  const def = BUILDINGS.powerStation, n = Math.ceil(draw / (def.out.power * prod));
  addBuilding(best, 'powerStation', n);
  for (const k in def.jobs) { const m = Math.min(best.pops.peasants, def.jobs[k] * n); best.pops[k] = (best.pops[k] || 0) + m; best.pops.peasants -= m; }
}

// A save made before the services (14m step 1): its people start to want them at once, so the shops, carriers,
// banks, practices and servants are laid down where the townspeople are, as many as last month's demand would
// keep busy, with hands from the province's jobless and its peasants (as seedNewIndustries does for goods).
function seedServices(game, c, beforeNewGoods) {
  const E = c.econ, D = E.D || {};
  const provs = provincesOf(game, c.id).filter(p => p.pops && p.buildings);
  if (!provs.length) return;
  // People buying at each tier, from goods only people buy: canned food (everyday), luxuries and fine clothes
  // (comforts and finery, two goods for two tiers).
  const q = (tier, g) => NEEDS[tier].reduce((s, gr) => s + (gr.goods.length === 1 && gr.goods[0] === g ? gr.q : 0), 0);
  let Ne = Math.max(0, (D.cannedFood || 0) / q('everyday', 'cannedFood'));
  const x = D.luxuries || 0, y = Math.max(0, (D.fineClothes || 0) - q('everyday', 'fineClothes') * Ne);
  const a1 = q('luxury', 'luxuries'), b1 = q('finery', 'luxuries'), a2 = q('luxury', 'fineClothes'), b2 = q('finery', 'fineClothes'), det = a1 * b2 - b1 * a2;
  let Lc = Math.max(0, (x * b2 - b1 * y) / det), Lf = Math.max(0, (a1 * y - a2 * x) / det);
  // A save from before the new goods (issue 318) bought neither, so the tiers are read as seedNewIndustries reads
  // them: luxuries and appliances in the old single luxury basket, which is the comforts' place today.
  if (beforeNewGoods) {
    Lc = Math.max(0, (D.luxuries || 0) / OLD_LUXURY_NEEDS[0].q); Lf = 0;
    Ne = Math.max(0, ((D.consumer || 0) - OLD_LUXURY_NEEDS[1].q * Lc) / q('everyday', 'consumer'));
  }
  const want = {};
  for (const g of SERVICE_GOODS) want[g] = 0;
  for (const [tier, n] of [['everyday', Ne], ['luxury', Lc], ['finery', Lf]]) for (const gr of NEEDS[tier]) for (const g of gr.goods) if (g in want) want[g] += gr.q * n / gr.goods.length;
  for (const p of provs) for (const b of p.buildings) { const tr = BUILDINGS[b.t].in.transport; if (tr) want.transport += tr * b.level * (E.prod || 1) * (typeof haulFactor === 'function' ? haulFactor(p) : 1); }
  const rng = makeRng(game.seed + '|seed14m|' + c.id);
  for (const g of SERVICE_GOODS) {
    const t = PRODUCER_OF[g], def = BUILDINGS[t];
    let n = Math.floor(want[g] / (def.out[g] * (E.prod || 1)) + rng());
    while (n-- > 0) {
      const pool = provs.filter(p => (p.pops.peasants || 0) > 2000);
      if (!pool.length) break;
      const p = rng.weighted(pool, q => Math.max(1, q.pop - q.pops.peasants));
      const J = p.jobs || (p.jobs = provinceJobs(c, p));
      addBuilding(p, t, 1);
      for (const k in def.jobs) {
        let m = def.jobs[k] * 0.97;
        // The jobless of the trade take the work first.
        const idle = Math.max(0, (p.pops[k] || 0) - (J[k] || 0));
        const fromIdle = Math.min(idle, m);
        J[k] = (J[k] || 0) + m;
        m -= fromIdle;
        p.pops[k] = (p.pops[k] || 0) + m; p.pops.peasants -= m;
      }
    }
  }
}

// The goods of the first batch (14l step 2), and the buildings that make them.
const NEW_GOODS = ['cotton', 'wool', 'salt', 'sulfur', 'stone', 'lumber', 'cloth', 'paper', 'cement', 'chemicals', 'fertilizer', 'explosives', 'cannedFood', 'fineClothes'];
// A save made before the new goods: its people start to want them at once, so the industries that make them
// are laid down as the world generator would have (issue 318: without them the new goods sit at the price
// ceiling and the money spent chasing them drags the old industries into a slump). The demand is read from
// the save's own markets: luxuries, appliances and clothes are bought only by pops, which gives how many
// people buy at each tier; the state's works and the old buildings' new inputs (lumber, fertilizer,
// explosives) are added; the chain is then followed back to the raw goods. Hands come from the peasantry.
function seedNewIndustries(game, c) {
  const E = c.econ, D = E.D || {}, S = E.S || {};
  const provs = provincesOf(game, c.id).filter(p => p.pops && p.buildings);
  if (!provs.length) return;
  // People buying at each tier (from the single-good needs: luxuries, appliances, clothes).
  const L = Math.max(0, (D.luxuries || 0) / 0.002);
  const Ne = Math.max(0, ((D.consumer || 0) - 0.0015 * L) / 0.0005);
  const Nb = Math.max(c.pop || 0, ((D.clothes || 0) - 0.0005 * Ne) / 0.0007);
  const want = {};
  for (const g of NEW_GOODS) want[g] = 0;
  for (const [groups, n] of [[NEEDS.basic, Nb], [NEEDS.everyday, Ne], [OLD_LUXURY_NEEDS, L]]) for (const gr of groups) for (const g of gr.goods) if (g in want) want[g] += gr.q * n / gr.goods.length;
  const G = E.gov || {};
  for (const g in STATE_WORKS) if (g in want) want[g] += ((G.infrastructure || 0) * STATE_WORKS[g] + (E.construction || 0) * (BUILD_MATERIALS[g] || 0)) / GOODS[g].base;
  // Output per level as the save's own industries achieve it, by kind.
  const lv = {};
  for (const p of provs) for (const b of p.buildings) lv[b.t] = (lv[b.t] || 0) + b.level;
  const kindProd = {};
  for (const kind of ['Agriculture', 'Extraction', 'Industry', 'Services']) {
    let made = 0, cap = 0;
    for (const t of BUILDING_KEYS) {
      const def = BUILDINGS[t], g = Object.keys(def.out)[0];
      if (def.kind !== kind || NEW_GOODS.includes(g) || g === 'grain' || !lv[t]) continue;
      made += S[g] || 0; cap += lv[t] * def.out[g];
    }
    kindProd[kind] = cap > 0 ? clamp(made / cap, 0.3, 3) : 1;
  }
  const perLevel = t => { const def = BUILDINGS[t], g = Object.keys(def.out)[0]; return def.out[g] * kindProd[def.kind]; };
  // The old buildings' new inputs.
  for (const t in lv) { const def = BUILDINGS[t]; for (const g in def.in) if (g in want) want[g] += lv[t] * def.in[g] * kindProd[def.kind]; }
  // Follow the chain back: the new buildings' own inputs among the new goods.
  let levels = {};
  for (let iter = 0; iter < 6; iter++) {
    const tot = Object.assign({}, want), next = {};
    for (const t in levels) { const def = BUILDINGS[t]; for (const g in def.in) if (g in tot) tot[g] += levels[t] * def.in[g] * kindProd[def.kind]; }
    for (const g of NEW_GOODS) next[PRODUCER_OF[g]] = tot[g] / perLevel(PRODUCER_OF[g]);
    levels = next;
  }
  // Lay them down where there is room and hands, staffed from the peasants. Where the land is all taken, some
  // fiber plantations turn to cotton and some ranches to sheep (up to a third of each), with their hands.
  const rng = makeRng(game.seed + '|seed14l|' + c.id);
  const CONVERT = { cottonPlantation: 'plantation', sheepFarm: 'ranch' };
  for (const g of NEW_GOODS) {
    const t = PRODUCER_OF[g], def = BUILDINGS[t];
    let n = Math.floor(levels[t] + rng());
    const from = CONVERT[t];
    if (from) {
      let room = provs.reduce((s, p) => s + Math.max(0, resourceFree(p, def.res)), 0);
      let conv = Math.min(Math.max(0, n - room), Math.floor((lv[from] || 0) / 3));
      for (const p of provs) {
        if (conv <= 0) break;
        const b = p.buildings.find(x => x.t === from);
        if (!b || b.level < 2) continue;
        const k = Math.min(conv, Math.floor(b.level / 3) || 1);
        b.level -= k; if (b.stateLvl) b.stateLvl = Math.min(b.stateLvl, b.level);
        shedWear(b, k);
        addBuilding(p, t, k); conv -= k; n -= k;
      }
    }
    const hands = JOB_KEYS.reduce((s, k) => s + (def.jobs[k] || 0), 0);
    while (n-- > 0) {
      const pool = provs.filter(p => (p.pops.peasants || 0) > hands * 2 && (!def.res || resourceFree(p, def.res) > 0));
      if (!pool.length) break;
      const p = rng.weighted(pool, q => def.res ? resourceFree(q, def.res) * q.pops.peasants : q.pops.peasants);
      addBuilding(p, t, 1);
      for (const k in def.jobs) { const m = def.jobs[k] * 0.97; p.pops[k] = (p.pops[k] || 0) + m; p.pops.peasants -= m; }
    }
  }
}

// Arms are not held here: the army's own stocks are its arsenal (arsenal.js).
const STOCKPILE_GOODS = ['grain', 'coal', 'iron', 'oil', 'steel', 'fuel'];
// What building costs in materials (14l step 2: cement and sawn lumber where timber and steel were all).
// Shares of the money: the infrastructure line spends 60% on materials (the rest is wages), construction 50%.
const STATE_WORKS = { steel: 0.2, cement: 0.12, lumber: 0.08, timber: 0.08, tools: 0.08, explosives: 0.04 };
// The share of the infrastructure budget that buys materials (the rest is pay).
const STATE_WORKS_SHARE = Object.values(STATE_WORKS).reduce((a, b) => a + b, 0);
const BUILD_MATERIALS = { steel: 0.18, cement: 0.1, lumber: 0.1, timber: 0.04, tools: 0.08 };
const MAX_SUBSIDIES = 3;
const MAX_EXPORT_BANS = 3;
// The export-ban slots a set of bans takes: bans on the arms goods (rifles, cartridges, guns; arsenal.js) count as
// one, as the one arms good did, so a ban on arms exports (strict neutrality) leaves room for a famine's grain ban.
function banSlots(bans) {
  let n = 0, arms = false;
  for (const k in bans || {}) {
    if (!bans[k]) continue;
    if (typeof ARMS_GOODS !== 'undefined' && ARMS_GOODS.includes(k)) arms = true;
    else n++;
  }
  return n + (arms ? 1 : 0);
}

// Seven economic & ownership models tied to LAW_CATS.economy.
// Every field acts directly on real jobs, wages, profits, investment, hiring or trade openness.
const ECON_MODELS = {
  agrarian: {
    id: 'agrarian', name: 'Agrarian Estates', privateOwners: true,
    agriLaborShare: 0.50, indHireMult: 0.50, indBuildMult: 1.18, stateBuildMult: 1.0,
    reinvShare: 0.55, stateStake: 0, workerProfitShare: 0, layoffSq: 1.0, wageFallMult: 1.0,
    openness: -0.04, canNationalize: false, canPrivatize: true, canSubsidize: false,
    summary: 'Landowners take a larger farm share (50% labor share); peasant factory hiring is halved and industrial construction costs +18%.',
  },
  laissezFaire: {
    id: 'laissezFaire', name: 'Laissez-Faire', privateOwners: true,
    agriLaborShare: 0.65, indHireMult: 1.0, indBuildMult: 1.0, stateBuildMult: 1.0,
    reinvShare: 0.68, stateStake: 0, workerProfitShare: 0, layoffSq: 1.0, wageFallMult: 1.1,
    openness: 0.04, canNationalize: false, canPrivatize: true, canSubsidize: false,
    summary: 'Private capital reinvests 68% of owner savings and trade is more open (+4%), with no state nationalization or industrial subsidies.',
  },
  interventionist: {
    id: 'interventionist', name: 'Interventionist', privateOwners: true,
    agriLaborShare: 0.65, indHireMult: 1.0, indBuildMult: 1.0, stateBuildMult: 1.0,
    reinvShare: 0.60, stateStake: 0, workerProfitShare: 0, layoffSq: 1.0, wageFallMult: 1.0,
    openness: 0, canNationalize: true, canPrivatize: true, canSubsidize: true,
    summary: 'Mixed market economy: state-built and nationalized plants remit profits to the treasury, and the state can subsidize, nationalize or privatize sectors.',
  },
  corporatist: {
    id: 'corporatist', name: 'Corporatism', privateOwners: true,
    agriLaborShare: 0.65, indHireMult: 1.0, indBuildMult: 1.0, stateBuildMult: 0.96,
    reinvShare: 0.62, stateStake: 0.15, workerProfitShare: 0.15, layoffSq: 1.08, wageFallMult: 0.75,
    openness: 0, canNationalize: true, canPrivatize: true, canSubsidize: true,
    summary: 'Tripartite profit sharing (70% owners, 15% labor, 15% state) with stickier wages and moderated slump layoffs.',
  },
  stateCapitalism: {
    id: 'stateCapitalism', name: 'State Capitalism', privateOwners: true,
    agriLaborShare: 0.65, indHireMult: 1.0, indBuildMult: 1.0, stateBuildMult: 0.88,
    reinvShare: 0.56, stateStake: 0.40, workerProfitShare: 0, layoffSq: 1.05, wageFallMult: 0.9,
    openness: 0, canNationalize: true, canPrivatize: true, canSubsidize: true,
    summary: 'Private firms invest alongside a 40% state stake in industry and extraction profits, with 12% cheaper state construction.',
  },
  cooperative: {
    id: 'cooperative', name: 'Worker Cooperatives', privateOwners: false,
    agriLaborShare: 0.65, indHireMult: 1.0, indBuildMult: 1.0, stateBuildMult: 1.0,
    reinvShare: 0.60, stateStake: 0, workerProfitShare: 0.70, layoffSq: 1.15, wageFallMult: 0.8,
    openness: 0, canNationalize: false, canPrivatize: false, canSubsidize: true,
    summary: 'Workforces own enterprises collectively: 70% of surplus is paid as worker/clerk dividends and 30% reinvests into cooperative capital.',
  },
  planned: {
    id: 'planned', name: 'Planned Economy', privateOwners: false,
    agriLaborShare: 0.65, indHireMult: 1.0, indBuildMult: 1.0, stateBuildMult: 0.95,
    reinvShare: 0, stateStake: 1.0, workerProfitShare: 0, layoffSq: 99, wageFallMult: 0.7,
    openness: -0.08, canNationalize: false, canPrivatize: false, canSubsidize: true,
    summary: '100% state enterprise ownership: all profits and losses go to the treasury, officials manage plants, and plants avoid wage-squeeze layoffs.',
  },
};

function econModelOf(c) {
  const law = c && c.laws && c.laws.economy
    ? c.laws.economy
    : (c && lawPresetOf(c) ? lawPresetOf(c).economy : (c && c.gov === 'communist' ? 'planned' : 'interventionist'));
  return ECON_MODELS[law] || ECON_MODELS.interventionist;
}

function econOpennessParts(c) {
  const m = econModelOf(c);
  if (!m || !m.openness) return [];
  return [[m.name, m.openness]];
}

function computeTradeOpenness(game, c, exports) {
  const regOpen = typeof regimeTradeOpenness === 'function' ? regimeTradeOpenness(game, c).reduce((s, [, v]) => s + v, 0) : 0;
  const econOpen = econOpennessParts(c).reduce((s, [, v]) => s + v, 0);
  const ww = typeof worldWarTradeDrag === 'function' ? worldWarTradeDrag(game, c) : 0;
  // Asymmetric tariffs (4d): our own tariff keeps imports out; our exporters face the world's tariffs instead,
  // as our partners have answered ours (tariffAnswer: up against a protector, down for an open market).
  const tariff = exports ? clamp(worldTariffFaced(game, c) + ((c.econ && c.econ.tariffAnswer) || 0), 0, 1) : effectiveTariff(game, c);
  return clamp(0.2 + 0.07 * c.trade.length - tariff * 0.6 - (isAtWar(game, c.id) ? 0.1 : 0) + regOpen + econOpen - ww, 0.03, 0.75);
}

// The tariffs our exporters face abroad: every other nation's effective tariff, weighted by its output
// (the markets that matter most). Totals are kept once per step and our own share taken out.
// The world's output-weighted tariffs, cached per week outside the game state (the interface calls this too,
// and must not write into the game); resetWorldTariff drops the cache when tariffs change mid-week.
const _WORLD_TARIFF = new WeakMap();
function resetWorldTariff(game) { _WORLD_TARIFF.delete(game); }
function worldTariffFaced(game, c) {
  const key = game.month * 10 + (game.week || 0);
  let T = _WORLD_TARIFF.get(game);
  if (!T || T.key !== key) {
    T = { key, sum: 0, w: 0, own: {} }; _WORLD_TARIFF.set(game, T);
    for (const o of game.countries) {
      if (!o.alive || !(o.gdp > 0)) continue;
      const t = effectiveTariff(game, o);
      T.sum += o.gdp * t; T.w += o.gdp; T.own[o.id] = o.gdp * t;
    }
  }
  const own = T.own[c.id] || 0, w = T.w - (T.own[c.id] != null && c.gdp > 0 ? c.gdp : 0);
  return w > 0 ? (T.sum - own) / w : effectiveTariff(game, c);
}

// Partners answer our tariff (4d): they lean the tariffs they charge on our goods toward the one we charge
// on theirs, over about a year, so protection costs exports again and an open market is met halfway.
// The answer is the gap between our tariff and the world's, times TARIFF_ANSWER.SHARE; it builds and fades slowly.
const TARIFF_ANSWER = { SHARE: 0.5, LAG_MONTHS: 12, NEWS_AT: 0.05 };
function tariffAnswerTarget(game, c, tariff) {
  return TARIFF_ANSWER.SHARE * ((tariff == null ? effectiveTariff(game, c) : tariff) - worldTariffFaced(game, c));
}
function updateTariffAnswer(game, c) {
  const E = c.econ, before = E.tariffAnswer || 0;
  E.tariffAnswer = before + (tariffAnswerTarget(game, c) - before) * smooth(1 / TARIFF_ANSWER.LAG_MONTHS);
  // The player's news says so when the answer first passes a threshold (either way), and again only after it fell back.
  if (!isPlayer(game, c)) return;
  const now = E.tariffAnswer, at = TARIFF_ANSWER.NEWS_AT;
  if (now > at && !(before > at)) logNews(game, `Trading partners raise their tariffs on ${c.adj} goods in answer to ${c.name}'s protection.`, 'econ', [c.id]);
  else if (now < -at && !(before < -at)) logNews(game, `Trading partners lower their tariffs on ${c.adj} goods, answering ${c.name}'s open market.`, 'econ', [c.id]);
}

function newCountryEcon(c) {
  const prices = {};
  for (const g of GOOD_KEYS) prices[g] = GOODS[g].base;
  return {
    tech: c.tech, prices, pprod: Object.assign({}, prices), fulfill: Object.fromEntries(GOOD_KEYS.map(g => [g, 1])),
    S: zeroGoods(), D: zeroGoods(), imports: zeroGoods(), exports: zeroGoods(),
    investPool: 0, statePool: 0, projects: [], autoInvest: true,
    gdpM: 0, prevGdpM: 0, gdpAnnual: 0, taxBase: 0, tariffRev: 0, stateProfit: 0, subsidyCost: 0, tau: 0.25,
    stockpile: {}, stockBuy: {}, stockRelease: {}, stockPending: {}, exportBans: {}, subsidies: {},
    popType: zeroPops(), solType: zeroPops(), incType: zeroPops(), unempType: zeroPops(),
    avgSol: 50, strataSol: { lower: 50, middle: 50, upper: 50 }, unemployment: 0, literacy: 0.3,
    popIdeo: { econ: 0, auth: 0 }, contentment: 0, tradeBalance: 0, built: 0,
  };
}

function productivity(game, c) {
  const p = c.policy;
  const E = c.econ;
  // Stocks, not sliders: infrastructure is built up (and decays) over years,
  // and disorder builds and fades with instability instead of tracking its
  // month-to-month noise.
  if (E.infraStock == null) E.infraStock = p.infrastructure;
  E.infraStock += (p.infrastructure + (p.publicWorks || 0) * PUBLIC_WORKS.BUILD * (E.pwFill || 0) - E.infraStock) * smooth(0.03);
  E.disorder = (E.disorder || 0) + (Math.max(0, 35 - c.stability) - (E.disorder || 0)) * smooth(0.08);
  let prod = E.tech * (0.85 + E.infraStock * 0.05) * (c.id === game.player ? 1 : 1 + difficulty(game).aiProd);
  prod *= 1 - E.disorder * 0.006;
  if (isAtWar(game, c.id)) prod *= 0.96;
  if (c.mobilized) prod *= 0.9; // reservists leave the factories
  return Math.max(0.05, prod);
}

function buildMatIndex(c) {
  const P = c.econ.prices;
  return 0.3 * P.steel / GOODS.steel.base + 0.2 * P.cement / GOODS.cement.base + 0.2 * P.lumber / GOODS.lumber.base + 0.1 * P.timber / GOODS.timber.base + 0.2 * P.tools / GOODS.tools.base;
}

function constructionCost(c, t, isState, knownMat) {
  const def = BUILDINGS[t], m = econModelOf(c);
  const base = def.cost * (knownMat != null ? knownMat : buildMatIndex(c));
  const indM = def.kind === 'Industry' ? m.indBuildMult : 1;
  const stM = isState ? m.stateBuildMult : 1;
  return base * indM * stM;
}

// Whether non-state capital (private owners or worker cooperatives) invests via investPool.
function ownersAllowed(c) { return econModelOf(c).id !== 'planned'; }
// Whether private capitalists and landowners hold ownership positions.
function privateOwnersAllowed(c) { return econModelOf(c).privateOwners; }

// How fast wages can fall each month (4c). Free unions and corporatism defend pay hardest.
function wageFall(c) {
  const l = c.laws && c.laws.labor;
  const base = l === 'unions' ? 0.03 : l === 'stateUnions' ? 0.045 : 0.09;
  return base * econModelOf(c).wageFallMult;
}

// Wage bargaining (4c, labor relations): the labor law changes how buildings outside
// farming split value added between wages and profits, through bargaining that reads
// the labor market and the labor movement, not a flat bonus. E.bargain multiplies the
// standard labor share; it moves toward its target over about a year (contract rounds).
// Free unions win a bigger share, more when workers are scarce and the labor movement
// is large, and give little back in a slump; with no protections employers set the
// terms and cut the share when workers are plentiful; state unions hold pay where
// the state sets it. Unemployment is read against its usual level in this world (U_USUAL).
// This world's usual unemployment: 2.7% since the jobless stay jobless (4c, step 1); it was 1.5% before.
// Wage bargaining and the AI's protests read unemployment against it.
const U_USUAL = 0.027;
const BARGAIN = { U_NORMAL: U_USUAL,
  RANGE: [0.85, 1.15],
  unions: { base: 0.01, org: 0.0005, orgMax: 0.01, tight: 0.02, slack: 0.01 },
  none: { base: -0.01, org: 0, orgMax: 0, tight: 0.01, slack: 0.015 },
  stateUnions: { base: 0, org: 0, orgMax: 0, tight: 0.008, slack: 0.008 } };
// The target and its named parts (read-only; the Economy tab shows them). lawOpt: a labor
// law to judge instead of the nation's own (the reform card's preview).
function bargainParts(c, lawOpt) {
  const E = c.econ, law = lawOpt || (c.laws && c.laws.labor) || 'none', B = BARGAIN[law] || BARGAIN.none;
  const u = E.unemployment || 0, x = clamp((u - BARGAIN.U_NORMAL) / BARGAIN.U_NORMAL, -1, 2);
  const mem = unionMembers(c);
  const parts = [];
  if (B.base) parts.push({ key: 'law', label: law === 'unions' ? 'Free unions bargain' : 'Employers set the terms', v: B.base });
  // Members beyond the core that free unions always have give the unions their strength.
  const org = Math.min(B.orgMax, Math.max(0, mem - UNION_MEMBERS.unions[0]) / UNION_MEMBERS.unions[1] * B.org);
  if (org > 0.0005) parts.push({ key: 'movement', label: `${Math.round(mem * 100)}% of wage earners belong to a union`, v: org });
  if (x < 0 && B.tight) parts.push({ key: 'tight', label: `Workers are scarce (${(u * 100).toFixed(1)}% out of work)`, v: -x * B.tight });
  if (x > 0 && B.slack) parts.push({ key: 'slack', label: `Workers are plentiful (${(u * 100).toFixed(1)}% out of work)`, v: -x * B.slack });
  let t = 1;
  for (const q of parts) t += q.v;
  return { target: clamp(t, BARGAIN.RANGE[0], BARGAIN.RANGE[1]), parts, law };
}
// What free unions could win and the contracts do not yet pay (target above the bargained
// share): when it is large, they strike (the General Strike, events.js).
function unionClaim(c) {
  if (!c.econ || !c.laws || c.laws.labor !== 'unions') return 0;
  return Math.max(0, bargainParts(c).target - (c.econ.bargain || 1));
}
// A strike settled: the contracts move part of the way to the claim at once. Returns the gain.
function settleUnionClaim(c, frac) {
  const d = unionClaim(c) * frac;
  if (d > 0) c.econ.bargain = (c.econ.bargain || 1) + d;
  return d;
}
// Union membership (share of wage earners): built up over years where unions are free and
// the labor movement is large, kept by compulsory membership under state unions (which
// does not bargain), and driven underground where unions are not protected. It follows
// its target over about three years, so a union movement outlasts a quiet spell and a ban
// takes years to break it.
const UNION_MEMBERS = { unions: [0.08, 0.016, 0.6], stateUnions: [0.5, 0, 0.5], none: [0, 0.004, 0.12] };
function unionMembersTarget(c) {
  const law = (c.laws && c.laws.labor) || 'none', U = UNION_MEMBERS[law] || UNION_MEMBERS.none;
  const lm = c.movements && c.movements.labor ? c.movements.labor.support || 0 : 0;
  return clamp(U[0] + lm * U[1], 0, U[2]);
}
function unionMembers(c) {
  const E = c.econ;
  return E && E.unionMembers != null ? E.unionMembers : unionMembersTarget(c);
}
// Monthly, with production: the bargained share moves toward its target over about a year.
function updateBargain(c) {
  const E = c.econ;
  const mt = unionMembersTarget(c);
  if (E.unionMembers == null) E.unionMembers = mt;
  E.unionMembers += (mt - E.unionMembers) * smooth(1 / 36);
  const t = bargainParts(c).target;
  if (!(E.bargain > 0)) E.bargain = t;
  E.bargain += (t - E.bargain) * smooth(1 / 12);
  return E.bargain;
}

// Unemployment insurance (4c): the replacement rate of lost income. Set by the
// unemployment insurance law (social-reform laws, step 1); paid on top of the welfare
// budget out of its own contributions, so it rises in a slump on its own (an automatic stabilizer).
const UI_PAID = { laborers: 1, workers: 1, clerks: 1 };
function uiRate(c) {
  const l = c.laws && c.laws.unemployment;
  return SOCIAL.UI[l] != null ? SOCIAL.UI[l] : 0;
}

// Social-reform laws, step 1 (ROADMAP, "Social-reform laws"): a law sets what people are owed, the
// welfare slider pays for it. Pensions are owed to the elderly: under a contributory pension, to the
// elderly of the classes that drew a wage or salary (and paid in), a share of their own class's income;
// under a state pension, to every elderly person, a share of the average income. The pensions owed are
// a floor under welfare spending: below it they are paid only in part, those owed them live worse, and
// the workers count it as a promise broken. Above it the rest of the welfare budget is relief for the poor.
const SOCIAL = {
  UI: { none: 0, basic: 0.3, generous: 0.6 },   // unemployment insurance: share of lost income replaced
  PENSION: { none: 0, contributory: 0.4, state: 0.6 }, // pension: share of income (own class's, or the average's)
  CONTRIB: { laborers: 1, workers: 1, clerks: 1, officials: 1, soldiers: 1 }, // who pays in under a contributory pension
  SHORT_LOYALTY: 15,  // workers' loyalty target lost when pensions owed go wholly unpaid (in proportion below)
  SHORT_APPROVAL: 5,  // approval lost the same way
  RELIEF_NORM: 0.18,  // the share of a regime's usual welfare that went to pensions before they were law
  INC_GDP: 0.8,       // income per head as a share of output per head, roughly (for estimates on the cards)
};
// The pension owed per head of each class this month (elderly share × rate × income), and the total.
function pensionOwed(c, lawIf) {
  const E = c.econ, law = lawIf || (c.laws && c.laws.pensions) || 'none', r = SOCIAL.PENSION[law] || 0;
  const out = { law, perHead: {}, total: 0 };
  if (!E || !E.N || !r) return out;
  const N = E.N, inc = E.incType || {}, old = c.elderly != null ? c.elderly : 0.06;
  let avg = 0, n = 0;
  for (const t of POP_KEYS) { avg += (N[t] || 0) * Math.max(0, inc[t] || 0); n += N[t] || 0; }
  avg = n > 0 ? avg / n : 0;
  for (const t of POP_KEYS) {
    const each = law === 'state' ? old * r * avg : SOCIAL.CONTRIB[t] ? old * r * Math.max(0, inc[t] || 0) : 0;
    out.perHead[t] = each; out.total += each * (N[t] || 0);
  }
  return out;
}
// What a social-reform law would cost and pay at today's numbers, for its card (null for other laws).
function socialLawOutlook(c, cat, opt) {
  const E = c.econ;
  if (!E || !(E.gdpNew > 0)) return null;
  if (cat === 'pensions') {
    const now = pensionOwed(c).total / E.gdpNew * 100, then = pensionOwed(c, opt).total / E.gdpNew * 100, w = c.policy.welfare || 0;
    if (!(then > 0)) return `No pensions would be owed (now ${now.toFixed(1)}% of GDP): the floor under welfare goes, and all of welfare (${w.toFixed(1)}% of GDP) would go to relief of the poor. The old would live on their savings and their families.`;
    let t = `At today's numbers the pensions owed would cost <b>${then.toFixed(1)}% of GDP</b> (now ${now.toFixed(1)}%), a floor under welfare spending (now ${w.toFixed(1)}%).`;
    if (then > w + 0.05) t += ` <span class="bad">Welfare would pay only ${Math.round(w / then * 100)}% of them, and nothing would be left for relief, until it rises.</span>`;
    else t += ` ${Math.round(Math.max(0, w - then) / Math.max(1e-6, w) * 100)}% of welfare would be left for relief of the poor (now ${Math.round(Math.max(0, w - Math.min(w, now)) / Math.max(1e-6, w) * 100)}%).`;
    return t;
  }
  if (cat === 'unemployment') {
    const r0 = uiRate(c), r1 = SOCIAL.UI[opt] || 0, u = E.unemployment || 0;
    const cost = r0 > 0 ? (E.uiShare || 0) * 100 * r1 / r0 : r1 * u * SOCIAL.INC_GDP * 100;
    return r1 > 0 ? `The jobless would draw <b>${Math.round(r1 * 100)}%</b> of what their class earns (now ${Math.round(r0 * 100)}%). At today's unemployment (${(u * 100).toFixed(1)}%) that is about <b>${cost.toFixed(2)}% of GDP</b>, paid from contributions that match its cost over the years: more in a slump, less in a boom.`
      : `The jobless would draw nothing (now ${Math.round(r0 * 100)}% of what their class earns) and live on relief and their savings.`;
  }
  if (cat === 'healthcare') {
    const fl = SCHOOLS_HEALTH.HEALTH_FLOOR[opt] || 0, h = c.policy.health || 0, C = SCHOOLS_HEALTH.HEALTH_COVER[opt];
    const who = opt === 'private' ? `The care the budget buys would go mostly to those who can pay: the rich would get ${(C.upper / C.lower).toFixed(0)} times the care of the poor.`
      : opt === 'insurance' ? `Those who pay in (wage and salary earners) and the better-off would be covered; peasants and the other poor would get less of the care.`
      : 'Everyone would be cared for alike.';
    return `${who} ${fl > 0 ? `A floor of <b>${fl.toFixed(1)}% of GDP</b> under health spending (now ${h.toFixed(1)}%)${h < fl - 0.05 ? `: <span class="bad">until it rises the service has less to give and the workers count it a promise broken</span>` : ''}.` : 'No floor under health spending.'}`;
  }
  if (cat === 'hours') {
    const O = workLawOutlook(c, cat, opt), n = v => fmtPop(Math.abs(v)), free = hoursFree(c, opt) - hoursFree(c);
    if (Math.abs(O.ratio - 1) < 1e-9) return null;
    let t = `A hand would work <b>${O.day} hours</b> a day (now ${O.dayNow}). `;
    if (O.extra > 0) {
      t += `The tired hours make the least, so a day's work would make ${Math.round((1 - O.yield) * 100)}% less, and the works would need <b>${n(O.extra)} more hands</b> (+${Math.round((O.ratio - 1) * 100)}%) for the same output. ${n(O.idle)} are out of work today`;
      t += O.short > 0 ? `, and with every peasant drawn in <span class="bad">${n(O.short)} could not be found: the works would run short-handed and make about ${(O.lost * 100).toFixed(1)}% less of the nation's output</span>.` : O.extra > O.idle ? '; the rest would come from the land, as fast as peasants can be hired.' : ': enough to fill them.';
      t += ` The day's pay holds at first, so the works pay more for the same goods; then the same pay is shared among more hands. Each hand at work would have <b>${free} more hours</b> of the day.`;
    } else {
      t += `A longer day would make ${Math.round((O.yield - 1) * 100)}% more a hand, though the last hours make little, and the works would need <span class="bad">${n(O.extra)} fewer hands</span> (${Math.round((O.ratio - 1) * 100)}%): they would be out of work until other work is found. Each hand at work would lose <b>${-free} hours</b> of the day.`;
    }
    return t;
  }
  if (cat === 'childLabor') {
    const O = workLawOutlook(c, cat, opt), n = v => fmtPop(Math.abs(v));
    const from = { allowed: 'from the age of nine', restricted: 'from the age of twelve', banned: 'only from fourteen' };
    if (!O.kids) return null;
    let t = `Children would work ${from[opt]} (now ${from[lawNow(c, 'childLabor')] || from.restricted}). `;
    if (O.kids > 0) {
      t += `About <b>${n(O.kids)} children</b> of laborers and workers would leave the mines, works and estates, and the works would need ${n(O.extra)} more grown hands (a child does half a grown hand's work; ${n(O.idle)} are out of work today)`;
      t += O.short > 0 ? `, <span class="bad">${n(O.short)} of whom could not be found</span>. ` : '. ';
      t += `Their households would lose the children's wages, about <b>${(O.payLost * 100).toFixed(1)}%</b> of their pay. The children would lose ${Math.round(O.lostThen * 100)}% of their school years to work (now ${Math.round(O.lostNow * 100)}%): where the schools teach them, more will read as they grow up.`;
    } else {
      t += `About <b>${n(O.kids)} more children</b> of laborers and workers would go to work, for half a grown hand's pay: their households would earn about ${(-O.payLost * 100).toFixed(1)}% more, and the works would need <span class="bad">${n(O.extra)} fewer grown hands</span>. The children would lose ${Math.round(O.lostThen * 100)}% of their school years to work (now ${Math.round(O.lostNow * 100)}%), and fewer will learn to read.`;
    }
    return t;
  }
  if (cat === 'schooling') {
    const S = SCHOOLS_HEALTH, fl = S.EDU_FLOOR[opt] || 0, e = c.policy.education || 0, lit = E.literacy || 0;
    return `Literacy could reach at most <b>${Math.round(S.LIT_CAP[opt] * 100)}%</b> (now ${Math.round(lit * 100)}%), as far as the education budget carries it. ${fl > 0 ? `A floor of <b>${fl.toFixed(1)}% of GDP</b> under education (now ${e.toFixed(1)}%)${e < fl - 0.05 ? `: <span class="bad">until it rises fewer children are taught and the intelligentsia counts it a promise broken</span>` : ''}.` : 'No floor under education: the church teaches whom it chooses.'}`;
  }
  return null;
}

// The share of the pensions owed that a welfare budget leaves unpaid (0 when it covers them).
function pensionShortOf(c, policy) {
  const f = spendFloor(c, 'welfare'), w = ((policy || c.policy).welfare) || 0;
  return f > 0 ? clamp(1 - w / f, 0, 1) : 0;
}
// The least a spending line must be, in % of GDP, for what the laws promise to be paid in full:
// the pensions owed under welfare, the health service under health, the schools under education.
function spendFloor(c, key) {
  if (key === 'welfare') { const E = c.econ; return E && E.pensionFloor != null ? E.pensionFloor : 0; }
  const L = c.laws || {};
  if (key === 'health') return SCHOOLS_HEALTH.HEALTH_FLOOR[L.healthcare] || 0;
  if (key === 'education') return SCHOOLS_HEALTH.EDU_FLOOR[L.schooling] || 0;
  return 0;
}

// Social-reform laws, step 2 (ROADMAP, "Social-reform laws"): health care and schooling. The law says
// who is cared for and taught, and sets a floor (in % of GDP) under the health or education slider; the
// slider pays for it. Below the floor the service is underfunded: under a health service there is
// less care to go round, under compulsory schools fewer children learn to read, and those who won the law (the
// workers for health care, the intelligentsia for the schools) count it a promise broken.
const SCHOOLS_HEALTH = {
  HEALTH_FLOOR: { private: 0, insurance: 1.2, public: 2.5 },
  // How the care the health budget buys is shared among the strata (weights; the care is not created,
  // only shared: the weights are scaled so that the people as a whole get what the budget buys). Under
  // private care the poor go without and the rich buy more; insurance favours those who pay in (wage and
  // salary earners, SOCIAL.CONTRIB) and the middle and upper classes; a public service shares it alike.
  HEALTH_COVER: {
    private: { lower: 0.5, middle: 1.3, upper: 2 },
    insurance: { lower: 0.7, middle: 1.1, upper: 1.3, insured: 1.1 },
    public: { lower: 1, middle: 1, upper: 1 },
  },
  EDU_FLOOR: { church: 0, primary: 2.5, secondary: 4 },
  // The literacy the schools can reach (a ceiling on each province's target). The schools themselves are
  // the education budget: it pays the teachers (clerks' wages) and lifts literacy (literacyTarget); the
  // law sets how far schooling goes and a floor under what the budget must pay.
  LIT_CAP: { church: 0.6, primary: 0.9, secondary: 0.98 },
  SHORT: { health: { faction: 'workers', loyalty: 8, approval: 3 }, education: { faction: 'intelligentsia', loyalty: 10, approval: 2 } },
};
// The share of what a law promises that a spending line leaves unpaid (0 when it covers it).
function socialShortOf(c, key, policy) {
  if (key === 'welfare') return pensionShortOf(c, policy);
  const f = spendFloor(c, key), v = ((policy || c.policy)[key]) || 0;
  return f > 0 ? clamp(1 - v / f, 0, 1) : 0;
}
// How well a class is cared for: the health budget (healthCare) shared among the classes as the
// health-care law shares it (below the law's floor there is simply less care to share).
function healthWeight(L, t) {
  const C = SCHOOLS_HEALTH.HEALTH_COVER[L] || SCHOOLS_HEALTH.HEALTH_COVER.insurance, st = POP_TYPES[t] ? POP_TYPES[t].strata : 'lower';
  return L === 'insurance' && SOCIAL.CONTRIB[t] ? C.insured : C[st] != null ? C[st] : 1;
}
function healthCareOf(c, t) {
  const L = (c.laws && c.laws.healthcare) || 'insurance', N = c.econ && c.econ.N;
  let wn = 0, n = 0;
  if (N) for (const k of POP_KEYS) { wn += (N[k] || 0) * healthWeight(L, k); n += N[k] || 0; }
  const norm = n > 0 && wn > 0 ? n / wn : 1;
  // The care actually given (14m step 2): the doctors the state hired, shared by the law, and the class's own.
  const given = typeof careOfClass === 'function' ? careOfClass(c, t, healthWeight(L, t) * norm) : null;
  if (given != null) return given;
  return clamp(healthCare(c) * healthWeight(L, t) * norm, 0, 1.5);
}
// The care a class buys from doctors' practices (14m step 1), on the health budget's scale: what it pays them as
// a share of the nation's output per head, in % of GDP over 6 (healthCare reads the health slider the same way).
// What the services employ and sell in a nation (14m step 1), for the Economy screen: each service's hands at
// work, the share of its customers served, its price against the usual, and the share of all at work in services.
function servicesSummary(game, c) {
  const E = c.econ, rows = {};
  for (const g of SERVICE_GOODS) rows[g] = { g, name: GOODS[g].name, building: BUILDINGS[PRODUCER_OF[g]].name, hands: 0, levels: 0, met: E.fulfill[g] == null ? 1 : E.fulfill[g], price: (E.prices[g] || GOODS[g].base) / GOODS[g].base, sold: E._invCf && E._invCf[g] != null ? E._invCf[g] : 1 };
  for (const p of provincesOf(game, c.id)) for (const b of p.buildings || []) {
    const def = BUILDINGS[b.t];
    if (def.kind !== 'Services') continue;
    const r = rows[Object.keys(def.out)[0]];
    r.levels += b.level; r.hands += b.level * b.active * (b.staff == null ? 1 : b.staff) * levelHeads(recipeOf(b).jobs, hoursHands(c));
  }
  return { share: E.serviceShare || 0, hands: E.serviceJobs || 0, rows: SERVICE_GOODS.map(g => rows[g]) };
}
// The literacy target the schooling law allows: what the schools teach (faith.js, schoolLiteracy), under
// the law's ceiling.
// p: the province, whose children at work are not at school (the child labor law, childSchooling).
function literacyTarget(c, base, p) {
  const L = (c.laws && c.laws.schooling) || 'primary', S = SCHOOLS_HEALTH;
  return clamp(base * (p ? childSchooling(c, p) : 1), 0, Math.min(0.98, S.LIT_CAP[L] != null ? S.LIT_CAP[L] : 0.98));
}

// Social-reform laws, step 3 (ROADMAP, "Social-reform laws"): working hours and child labor. Nothing here is
// a bonus: both laws only change how many hours a hand works and which hands may work, and everything else
// follows from the places in the works (BUILDINGS' jobs), the people there are to fill them and the pay the
// works take in.
//
// Working hours (the hours law): the length of the day in the mines, works, shops and estates. The tired
// hours of a long day make less than the fresh ones (WORK_HOURS.YIELD), so a hand makes less in a shorter day,
// but not in proportion. The places in the buildings are counted on the ten-hour day (STANDARD); on a shorter
// day the same works need more hands to make the same goods (hoursHands), on a longer one fewer. Those hands
// are hired from the jobless and the peasants like any others (4c step 1): where they are found, the work is
// spread over more people; where they are not, the works run short-handed and make less. The same wage bill
// is shared among more hands, so pay per hand falls, except that the day's pay holds when the law changes and
// falls back only as fast as wages can (wageFall). The hands at work gain the hours themselves: each free
// hour of the day counts in their living standard (SOL).
const WORK_HOURS = {
  DAY: { unlimited: 12, ten: 10, eight: 8 }, // hours a hand works a day under each option of the law
  STANDARD: 'ten',                            // BUILDINGS' jobs are counted on this day
  // What a hand makes in each hour of the day, against a fresh hour: the first eight in full, the ninth and
  // tenth two thirds, the eleventh and twelfth a third (output hardly grows past sixty hours a week).
  YIELD: [[8, 1], [10, 0.65], [12, 0.35]],
  SOL: 2,                                     // living-standard points per free hour of the day a hand at work gains
};
// The law in force (a nation not yet given its laws at world generation has its regime's; a save from before
// the law has the standard the works were counted on, laws.js LAW_OLD_SAVE).
function lawNow(c, cat) {
  const L = c && c.laws;
  if (L) return L[cat] || (typeof LAW_OLD_SAVE !== 'undefined' && LAW_OLD_SAVE[cat]) || null;
  return c && c.gov && typeof lawPresetOf === 'function' && lawPresetOf(c) ? lawPresetOf(c)[cat] : null;
}
// What a hand makes in a day of h hours, in fresh hours.
function dayYield(h) {
  let out = 0, from = 0;
  for (const [to, y] of WORK_HOURS.YIELD) { if (h <= from) break; out += (Math.min(h, to) - from) * y; from = to; }
  return out;
}
function hoursDay(c, opt) { return WORK_HOURS.DAY[opt || lawNow(c, 'hours')] || WORK_HOURS.DAY[WORK_HOURS.STANDARD]; }
// Hands needed per place in the works (the wage trades: laborers, workers, clerks), against the standard day.
function hoursHands(c, opt) { return dayYield(WORK_HOURS.DAY[WORK_HOURS.STANDARD]) / dayYield(hoursDay(c, opt)); }
// Free hours of the day a hand at work has more (or fewer) than on the standard day.
function hoursFree(c, opt) { return WORK_HOURS.DAY[WORK_HOURS.STANDARD] - hoursDay(c, opt); }

// Child labor (the childLabor law): which children of the laborers and workers may work. The children are
// counted from the births: one year-group of children is a province's births in a year (yearGroupOf, from
// naturalGrowth), and the law says how many year-groups under fourteen are at work (from nine where it is
// allowed, from twelve where it is restricted, none where it is banned). A child does half a grown hand's
// work and earns half its pay (HAND). The places in the works are counted with the under-twelves at school
// (STANDARD); where younger children work, every head of the wage classes brings a little more than one
// hand, and where none may, a little less (childHands): the works need more grown hands, hired from the
// jobless and the peasants, and the same pay is shared among households whose children no longer earn. A
// child at work is not at school: the school years lost to work (of SCHOOL_YEARS) are lost to the literacy
// the education budget's schools would have taught the children of those classes (childSchooling), so a ban
// raises literacy only as fast as children grow up (the province's literacy follows over years).
const CHILD_LABOR = {
  YEARS: { allowed: 5, restricted: 2, banned: 0 }, // year-groups under fourteen at work
  STANDARD: 'restricted',                          // BUILDINGS' jobs are counted with these at work
  HAND: 0.5,                                       // a child's work and pay, against a grown hand's
  TRADES: { laborers: 1, workers: 1 },             // whose children work for wages
  SCHOOL_YEARS: 8,                                 // from six to thirteen
};
function childYears(c, opt) { const y = CHILD_LABOR.YEARS[opt || lawNow(c, 'childLabor')]; return y != null ? y : CHILD_LABOR.YEARS[CHILD_LABOR.STANDARD]; }
// One year-group of children as a share of a province's people: its births in a year.
function yearGroupOf(p, c) { return typeof naturalGrowth === 'function' ? yearlyOf(naturalGrowth(p, 1, c).birth) : 0; }
// The hands a head of the laboring classes brings to the works, against the standard (yg: yearGroupOf).
function childHands(c, yg, opt) { return 1 + yg * CHILD_LABOR.HAND * (childYears(c, opt) - CHILD_LABOR.YEARS[CHILD_LABOR.STANDARD]); }
// The share of a province's children whose school years are not lost to work (1 where none works).
function childSchooling(c, p, opt) {
  const lost = childYears(c, opt) / CHILD_LABOR.SCHOOL_YEARS;
  if (!(lost > 0) || !p.pops || !(p.pop > 0)) return 1;
  let w = 0;
  for (const t in CHILD_LABOR.TRADES) w += p.pops[t] || 0;
  return 1 - lost * Math.min(1, w / p.pop);
}
// Heads of each trade a place in a province's works needs (set each month with production, p._hn): the
// length of the day for every wage trade, and for laborers and workers the hands their children bring.
function workRules(c, p) {
  const hh = hoursHands(c), yg = yearGroupOf(p, c), ch = childHands(c, yg);
  return { hh, yg, laborers: hh / ch, workers: hh / ch, clerks: hh };
}
// What a working-hours or child-labor law would do at today's numbers (read-only; the law's card, the labor
// movement's demand and the AI read it): the grown hands the works would need more (or fewer), those out of
// work today, the peasants who could be drawn in, the hands that could not be found and the share of the
// nation's output they make, the children who would leave (or enter) the works, and what the households of
// laborers and workers would lose of their pay.
function workLawOutlook(c, cat, opt) {
  const E = c.econ;
  if (!E || !E.popType || (cat !== 'hours' && cat !== 'childLabor')) return null;
  const heads = E.workHeads || 0, N = E.popType, U = E.unempType || {};
  let idle = 0, wageN = 0;
  for (const t in WAGE_WEIGHT) idle += U[t] || 0;
  for (const t in CHILD_LABOR.TRADES) wageN += N[t] || 0;
  const out = { cat, opt, heads, idle, peasants: N.peasants || 0, extra: 0, kids: 0, payLost: 0, ratio: 1 };
  if (cat === 'hours') {
    out.ratio = hoursHands(c, opt) / hoursHands(c);
    out.extra = heads * (out.ratio - 1);
    out.day = hoursDay(c, opt); out.dayNow = hoursDay(c);
    out.yield = dayYield(out.day) / dayYield(out.dayNow);
  } else {
    const dy = childYears(c) - childYears(c, opt);
    out.kids = (E.kidsYear || 0) * dy;            // children leaving the works (negative: entering them)
    out.extra = out.kids * CHILD_LABOR.HAND;      // the grown hands that must take their places
    out.payLost = wageN > 0 ? out.extra / wageN : 0;
    out.lostNow = childYears(c) / CHILD_LABOR.SCHOOL_YEARS; out.lostThen = childYears(c, opt) / CHILD_LABOR.SCHOOL_YEARS;
  }
  out.short = Math.max(0, out.extra - idle - out.peasants);
  // The works' share of the nation's output, from the pay they give (wages are about LABOR_SHARE of what they make).
  const works = E.gdpM > 0 ? clamp((E.wageBillM || 0) / ECON.LABOR_SHARE / E.gdpM, 0, 1) : 0.5;
  out.lost = heads + out.extra > 0 ? out.short / (heads + out.extra) * works : 0;
  return out;
}
// Heads at work in a level of a building at full staffing, under a nation's hours (for counts on screen).
function levelHeads(jobs, hh) { let n = 0; for (const t in jobs) n += jobs[t] * (WAGE_WEIGHT[t] ? hh : 1); return n; }

// 4c, step 1: the jobless stay jobless (ROADMAP, Milestone 4c). Laid-off laborers, workers and clerks are
// not sent back to the land at once: they stay unemployed in their class and province.
const JOBLESS = {
  LAND_MONTHS: 72,    // where peasants have ample room, the jobless go back to farming over about six years
  ROOM_FULL: 0.45,    // peasants at or below this share of what the land can carry leave full room
  DESPAIR: [0.1, 0.3, 4], // from 10% to 30% of a trade out of work, they go back to the land up to 4 times as fast, room or not
  SKILL_MONTHS: 48,   // jobless workers and clerks lose their trade and become laborers over about four years
  FILL: { laborers: ['workers', 'clerks'], workers: ['laborers'], soldiers: ['laborers', 'workers'] }, // who among the jobless takes these jobs first
  RECRUIT: 0.06,      // share of the soldiers still wanted who enlist in a month (the pace the army used to grow at; Order item 15)
  CALLUP: 0.1,        // under mobilization, share of the soldiers still wanted called up from the workforce in a month,
  DRAFT: 0.03,        // ... at most this share of the province's working laborers and workers
  FILL_RATE: 0.25,    // share of the vacancies they fill in a month
  MOVE: 0.12,         // share of a province's jobless who set out each quarter for jobs elsewhere in the country (peoples.js)
};

// How much room the land leaves for the jobless to go back to farming (0 = none, 1 = ample).
function landRoom(p, c) {
  const cap = typeof peasantLandCap === 'function' ? peasantLandCap(p, c) : Infinity;
  if (!Number.isFinite(cap) || cap <= 0) return 1;
  return clamp((1 - p.pops.peasants / cap) / (1 - JOBLESS.ROOM_FULL), 0, 1);
}

// The jobless of a class in a province: those beyond its jobs.
// Those on public works (step 2, p._pw) are not counted among them.
function joblessOf(p, t) { return p.jobs && UI_PAID[t] ? Math.max(0, (p.pops[t] || 0) - (p.jobs[t] || 0) - ((p._pw && p._pw[t]) || 0)) : 0; }

// 4c, step 4: the minimum wage (ROADMAP, Milestone 4c; the minWage law, laws.js). No job in a building may pay
// less than a share of the nation's average wage in its buildings (E.wageAvg, over the last months). Where a
// building's sticky wage bill would pay its lowest-paid job less, the bill is lifted until that job earns the
// floor. The lift comes out of profits; where value added cannot cover it, the margin is squeezed and private
// owners lay off (tickAccounts, section 6), and a building squeezed by the floor lets its hands go to the last
// rather than keeping a skeleton crew, so it closes a level at a time. State-owned and planned plants pay what
// they can out of the state's share and keep running; a subsidy covers it like any wage shortfall.
const MIN_WAGE = {
  low: 0.4, high: 0.6, // the floor as a share of the average wage
  AVG_MONTHS: 6,       // the average the floor is set from follows pay over about half a year
};
function minWageShare(c, opt) { return MIN_WAGE[opt || (c.laws && c.laws.minWage)] || 0; }
// The floor per head a month in currency (0 with no minimum wage, or before an average is known).
function minWageFloor(c, opt) { const E = c.econ; return E && E.wageAvg > 0 ? minWageShare(c, opt) * E.wageAvg : 0; }
// The wage bill per working level a building must pay for its lowest-paid job to earn the floor F. Each job's
// pay per head is the bill × staff × its weight / the building's weighted heads (tickAccounts).
// hh: the hands a place needs under the nation's working hours (hoursHands).
function minWageBill(F, def, fill, staff, hh) {
  if (!(F > 0) || !(staff > 0.01)) return 0;
  let w = 0, lo = Infinity;
  for (const t in def.jobs) if (WAGE_WEIGHT[t]) { w += def.jobs[t] * WAGE_WEIGHT[t] * fill[t]; lo = Math.min(lo, WAGE_WEIGHT[t]); }
  return w > 0 ? F * w * (hh || 1) / (staff * lo) : 0;
}
// What a minimum wage would do today (read-only; the reform card and the Economy tab show it). opt: the option
// to judge (default: the nation's own). Returns the floor, the lowest-paid hands (low), those it lifts, those in
// businesses that cannot pay it in full (short), the extra pay a month as a share of output, and the hands in
// private businesses it would squeeze into laying off.
function minWageOutlook(game, c, opt) {
  const E = c.econ, F = minWageFloor(c, opt), out = { floor: F, share: minWageShare(c, opt), avg: E ? E.wageAvg || 0 : 0, low: 0, lifted: 0, short: 0, extra: 0, squeezed: 0 };
  if (!E || !(F > 0)) return out;
  const ownersOk = ownersAllowed(c), M = econModelOf(c), hh = hoursHands(c);
  for (const p of game.world.provinces) {
    if (p.owner !== c.id || !p.fill) continue;
    for (const b of p.buildings) {
      const def = recipeOf(b), st = b.staff == null ? 1 : b.staff;
      let lo = Infinity, lt = null;
      for (const t in def.jobs) if (WAGE_WEIGHT[t] && WAGE_WEIGHT[t] < lo) { lo = WAGE_WEIGHT[t]; lt = t; }
      if (!lt) continue;
      const heads = def.jobs[lt] * hh * b.level * b.active * (p.fill[lt] == null ? 1 : p.fill[lt]);
      out.low += heads;
      const need = minWageBill(F, def, p.fill, st, hh), wb = b.wb || 0;
      if (!(need > wb)) continue;
      const act = b.level * b.active * st, vaA = act > 0.01 && b.vaS > 0 ? b.vaS : 0;
      const gain = vaA > 0 ? Math.max(0, Math.min(vaA, need) - Math.min(vaA, wb)) : 0;
      if (gain > 0) out.lifted += heads;
      if (need > vaA) out.short += heads;
      out.extra += gain * act;
      const allState = !ownersOk || (b.stateLvl || 0) >= b.level, subOn = !!(E.subsidies && E.subsidies[b.t] && M.canSubsidize);
      if (!allState && !subOn && M.layoffSq < 90 && (vaA <= 0 || need / vaA > M.layoffSq)) out.squeezed += heads;
    }
  }
  out.extra = E.gdpM > 0 ? out.extra / E.gdpM : 0;
  return out;
}

// 4c, step 2: public works (ROADMAP, Milestone 4c). A spending line (policy.publicWorks, % of GDP) that hires
// the jobless where they are, laborers, workers and clerks alike, at a share of a laborer's pay. Each province
// gets hands in proportion to its own jobless. What the line cannot spend on hands (nobody is out of work)
// still goes to laborers' pay, bidding wages up, and adds no output: the multiplier is high in a slump
// and near nothing in a boom (tools/multiplier.js measures it).
const PUBLIC_WORKS = {
  WAGE: 0.7,                                    // share of the line paid as wages
  GOODS: { timber: 0.05, lumber: 0.05, cement: 0.08, steel: 0.08, tools: 0.04 }, // the rest buys materials
  PAY: 0.9,                                     // a hand is paid this share of a laborer's income
  FRICTION: 0.02,                               // the jobless between jobs anyway (2% of a trade): the works do not hire them
  BUILD: 0.4,                                   // a point of GDP of works with hands adds this to the infrastructure built up
  AI_SCALE: 30,                                 // AI: points of GDP per unit of unemployment above usual (6% → about 1 point)
  AI_MAX: 3,
  // The multiplier shown to the player, by how much of the line would find hands (measured, tools/multiplier.js).
  M_FULL: 1.3, M_NONE: 0,
};

// 4c, step 5: inventories (ROADMAP, Milestone 4c). Output that goes unsold beyond the usual share is no longer
// paid for: it goes into the producers' stock (E.inv, goods by country). Firms aim to hold INV.TARGET months of
// their sales; above it they offer the excess on the market (on top of what they make, pushing prices down) and
// cut production and hours (invCutOf, read by tickProduction and by investors); below it they hold part of their
// output back to restock. Firms are paid for what they sell (E._invCf, above 1 while they sell from stock); GDP
// still counts what is made, the change in stock included. Peasants' subsistence grain stays imputed. The usual
// unsold share (E.invNorm) is still paid for: under today's trade rules an exporter sells abroad only a share of
// its surplus, so the rest is structural, and cutting it cut exports and growth (ROADMAP, 4c step 5).
const INV = {
  TARGET: 1.5,        // months of sales firms like to keep in stock
  OFFER: 0.5,         // share of the gap to that target closed in a month (selling the excess, or restocking)
  OFFER_MAX: 0.15,    // at most this share of a month's sales is sold from stock on top of what is made
  WITHHOLD: 0.08,     // restocking holds back at most this share of a month's output
  CUT: 0.25,          // production cut per unit of stock above target (stock at twice the target: -25%)
  CUT_MIN: 0.7,       // firms never cut production below this share for stock alone
  SPOIL: 0.01,        // share of the stock lost each month (spoilage, theft, obsolescence)
  NORM_MONTHS: 120,   // the usual unsold share is learned over about ten years
  SALES_MONTHS: 4,    // sales are judged on about a third of a year
  CF_MAX: 2,          // a producer is never paid more than twice its month's output (selling off stock)
};

// Monthly, after production: what firms take from or put into their stock this month (E._invNet, a monthly
// rate added to supply: positive sells stock, negative holds output back).
function planInventories(c, subQ, relQ) {
  const E = c.econ;
  E._invMkt = {}; E._invNet = {};
  const fresh = !E.inv;
  if (fresh) { E.inv = {}; E.invSales = {}; }
  for (let gi = 0; gi < GOOD_KEYS.length; gi++) {
    const g = GOOD_KEYS[gi];
    const mkt = Math.max(0, E.S[g] - (relQ[g] || 0) - (g === 'grain' ? subQ : 0));
    E._invMkt[g] = mkt;
    // A service cannot be kept for later (14m step 1).
    if (LOCAL_GOODS[g]) { if (E.invSales[g] == null) E.invSales[g] = mkt; E.inv[g] = 0; E._invNet[g] = 0; continue; }
    if (fresh || E.invSales[g] == null) { E.invSales[g] = mkt; E.inv[g] = mkt * INV.TARGET; }
    const T = INV.TARGET * E.invSales[g], inv = E.inv[g] || 0;
    let net = (inv - T) * smooth(INV.OFFER);
    // Stock is sold off a little at a time (firms discount gradually rather than dump it all at once).
    net = Math.min(inv, E.invSales[g] * INV.OFFER_MAX, Math.max(net, -mkt * INV.WITHHOLD));
    E._invNet[g] = net;
    E.S[g] += net;
  }
}

// Monthly, after the market: what was sold, what went into stock, what firms are paid for, and next month's cuts.
function settleInventories(c, subQ) {
  const E = c.econ;
  if (!E._invNet) return;
  E._invCf = E._invCf || {}; E.invNorm = E.invNorm || {};
  let stockV = 0, salesV = 0;
  for (let gi = 0; gi < GOOD_KEYS.length; gi++) {
    const g = GOOD_KEYS[gi];
    const mkt = E._invMkt[g] || 0, net = E._invNet[g] || 0;
    const avail = E.S[g] - (E.exports[g] || 0) + (E.imports[g] || 0);
    let uns = Math.max(0, avail - E.D[g]);
    if (g === 'grain') uns = Math.max(0, uns - subQ);
    const offered = Math.max(0, mkt + net), sold = Math.max(0, offered - uns), left = offered - sold;
    // A service not bought is lost: the shop is paid only for the customers it served (14m step 1).
    if (LOCAL_GOODS[g]) { E.inv[g] = 0; E._invCf[g] = mkt > 0 ? clamp(sold / mkt, 0, 1) : 1; E.invSales[g] += (sold - E.invSales[g]) * smooth(1 / INV.SALES_MONTHS); continue; }
    // Only what goes unsold beyond the usual share (E.invNorm, learned over years) goes into stock; the usual
    // remainder is the surplus the trade rules leave in every exporter's market (exports are a share of it),
    // still paid for as before (ROADMAP, the closed-loop audit: a gap that waits for 4d's trade rules).
    const share = offered > 0 ? left / offered : 0;
    if (E.invNorm[g] == null) E.invNorm[g] = share;
    const toStock = Math.max(0, left - E.invNorm[g] * offered);
    E.invNorm[g] += (share - E.invNorm[g]) / lagMonths(INV.NORM_MONTHS);
    E.inv[g] = Math.max(0, ((E.inv[g] || 0) + perStep(toStock - net)) * decay(1 - INV.SPOIL));
    E._invCf[g] = mkt > 0 ? clamp((offered - toStock) / mkt, 0, INV.CF_MAX) : 1;
    E.invSales[g] += (sold - E.invSales[g]) * smooth(1 / INV.SALES_MONTHS);
    const P = E.prices[g] || GOODS[g].base;
    stockV += E.inv[g] * P; salesV += E.invSales[g] * P;
  }
  // Stock held, in months of sales (the Economy tab and the balance report read it).
  E.invMonths = salesV > 0 ? stockV / salesV : 0;
  E.invValue = stockV / 1e6;
}

// The share of capacity an industry runs at for its stock: 1 at or below the target, less above it.
function invCutOf(E, g) {
  if (LOCAL_GOODS[g] || !E.inv || !E.invSales || E.invSales[g] == null) return 1;
  const T = INV.TARGET * E.invSales[g], inv = E.inv[g] || 0;
  return T > 0 ? (inv > T ? clamp(1 - INV.CUT * (inv / T - 1), INV.CUT_MIN, 1) : 1) : (inv > 1 ? INV.CUT_MIN : 1);
}

// What the Economy tab shows of the stockrooms: months of sales held, and the goods with output cut for stock.
function inventorySummary(c) {
  const E = c.econ;
  if (!E.inv || !E.invSales) return null;
  const cuts = [];
  for (const g of GOOD_KEYS) {
    const s = E.invSales[g] || 0, cut = invCutOf(E, g);
    if (s > 0 && cut < 0.98) cuts.push({ g, name: GOODS[g].name, months: E.inv[g] / s, cut: 1 - cut });
  }
  cuts.sort((a, b) => b.cut - a.cut);
  return { months: E.invMonths || 0, value: E.invValue || 0, target: INV.TARGET, cuts };
}

// 4c, step 7: price controls (ROADMAP, Milestone 4c; the 'prices' law, laws.js). A controlled good may not sell
// above its usual price. Where the market would set it higher, demand at the fixed price outruns supply: the
// rest goes unserved (queues, through the market's rationing), and a black market sells a share of the goods at
// the free price plus a premium for the risk, a share that grows with the gap and with corruption and shrinks
// with a police state. Producers get the fixed price for what goes through the shops, so they have less reason
// to make more. The free price is still followed underneath (E.pFree), so lifting the controls restores it.
const PRICE_CTRL = {
  STAPLES: { grain: 1, clothes: 1, fuel: 1 }, // fixed under 'staples' (bread, clothing, fuel); 'all' fixes every good
  CAP: 1.0,          // the fixed price, as a multiple of the good's usual (base) price
  BM_BASE: 0.12,     // share of the trade the black market takes when the free price is double the fixed one ...
  BM_CORR: 0.4,      // ... plus this much per unit of corruption (0-1) ...
  BM_MAX: 0.5,       // ... at most this share
  BM_PREMIUM: 0.25,  // the black market sells at the free price plus this premium
};
function priceCapOf(c, g) {
  const L = c.laws && c.laws.prices;
  if (!L || L === 'free' || (L === 'staples' && !PRICE_CTRL.STAPLES[g])) return 0;
  return GOODS[g].base * PRICE_CTRL.CAP;
}
// Share of a controlled good's trade that goes through the black market, at a gap (free price / fixed price - 1).
function blackShare(c, gap) {
  if (!(gap > 0)) return 0;
  const corr = clamp((c.corruption || 0) / 100, 0, 1), rep = typeof repressionOf === 'function' ? repressionOf(c) : 1;
  return clamp((PRICE_CTRL.BM_BASE + corr * PRICE_CTRL.BM_CORR) * Math.min(1, gap) / Math.max(0.5, rep), 0, PRICE_CTRL.BM_MAX);
}
// What the Economy tab shows of the controls: each controlled good above its fixed price, its queue and black market.
function priceControlSummary(c) {
  const E = c.econ, L = c.laws && c.laws.prices;
  if (!L || L === 'free') return null;
  const goods = [];
  for (const g of GOOD_KEYS) {
    const cap = priceCapOf(c, g);
    if (!cap) continue;
    const B = E.black && E.black[g];
    goods.push({ g, name: GOODS[g].name, cap, free: (E.pFree && E.pFree[g]) || E.prices[g], black: B ? B.price : 0, share: B ? B.share : 0, queue: 1 - (E.fulfill[g] ?? 1), bound: !!B });
  }
  goods.sort((a, b) => b.queue - a.queue);
  return { law: L, goods, bound: goods.filter(x => x.bound) };
}

// 4c, step 3: who pays the tax (ROADMAP, Milestone 4c). The one rate becomes three lines: the income tax on
// wages and profits (policy.tax, with policy.taxProgression from flat to progressive by stratum), the land
// and property tax on landowners' income and every owner's rents (policy.landTax), and the excise on what
// people buy (policy.excise), hardest on the poor, who spend all they earn.
const TAX_MIX = {
  PROG: { lower: -0.5, middle: 0, upper: 0.6 }, // at full progression, a stratum's income tax is the rate times 1 + this
  MAX_RATE: 0.9,                                 // no stratum pays more than this of its income in income tax
  // How heavy the taxes feel to each stratum, as an income tax rate would (loyalty and approval, sim.js).
  FELT: { lower: { excise: 0.9, land: 0 }, middle: { excise: 0.6, land: 0.1 }, upper: { excise: 0.3, land: 0.6 } },
  // AI governments' mix by their economic lean (-1 left .. 1 right): progression, land tax, excise targets.
  AI: { prog: [0.7, 0.1], land: [0.06, 0.01], excise: [0.02, 0.08], RATE: 0.08 },
};
function incomeTaxMult(strata, prog) { return 1 + (TAX_MIX.PROG[strata] || 0) * (prog || 0); }
// The multiplier actually paid: a stratum's rate is capped at MAX_RATE, so the revenue booked is too.
function paidTaxMult(strata, p) { const m = incomeTaxMult(strata, p.taxProgression); return p.tax > 0 ? Math.min(m, TAX_MIX.MAX_RATE / p.tax) : m; }
function classTaxRate(t, p) { return Math.min(TAX_MIX.MAX_RATE, p.tax * incomeTaxMult(POP_TYPES[t].strata, p.taxProgression)); }
function taxFelt(p, strata) {
  const F = TAX_MIX.FELT[strata] || TAX_MIX.FELT.middle;
  return p.tax * paidTaxMult(strata, p) + (p.excise || 0) * F.excise + (p.landTax || 0) * F.land;
}

// The jobless public works can hire, before they hire any: beyond the province's jobs, less those who are
// only between jobs (FRICTION of the trade), who would find work soon anyway.
function idleRaw(p, t) { return p.jobs && UI_PAID[t] ? Math.max(0, (p.pops[t] || 0) - (p.jobs[t] || 0) - (p.pops[t] || 0) * PUBLIC_WORKS.FRICTION) : 0; }

// What a public works line of `pct` % of GDP would do in this nation now (read-only): the hands it would hire,
// of the jobless there are, the share of its wage money that finds hands, and the multiplier to expect.
function publicWorksOutlook(game, c, pct) {
  const E = c.econ;
  if (!E) return null;
  let idle = 0;
  for (const p of game.world.provinces) if (p.owner === c.id && p.pops && p.jobs) for (const t in UI_PAID) idle += idleRaw(p, t);
  const gm = (E.budgetBase || E.gdpM || 0) * (c.debt && c.debt.payFrac != null ? c.debt.payFrac : 1);
  const pay = publicWorksPay(E), wage = gm * (pct || 0) / 100 * PUBLIC_WORKS.WAGE;
  const hands = pay > 0 ? wage / pay : 0, hired = Math.min(hands, idle), fill = hands > 0 ? hired / hands : idle > 0 ? 1 : 0;
  return { hands, hired, idle, fill, pay, multiplier: PUBLIC_WORKS.M_NONE + (PUBLIC_WORKS.M_FULL - PUBLIC_WORKS.M_NONE) * fill };
}

// A hand's monthly pay on the works: a share of what laborers earn per head (last month).
function publicWorksPay(E) {
  const lab = (E.incType && E.incType.laborers) || 0;
  return Math.max(1e-6, lab * PUBLIC_WORKS.PAY);
}

// The jobless of a nation for the interface (read-only): by class, where most are, and how many a year
// go back to the land or lose their trade at today's numbers.
function joblessSummary(game, c) {
  const by = { laborers: 0, workers: 0, clerks: 0 }, N = { laborers: 0, workers: 0, clerks: 0 };
  let worst = null, back = 0, slide = 0, total = 0;
  for (const p of game.world.provinces) {
    if (p.owner !== c.id || !p.pops || !p.jobs) continue;
    const room = landRoom(p, c);
    let idle = 0;
    for (const t in by) {
      const j = joblessOf(p, t);
      by[t] += j; N[t] += p.pops[t] || 0; idle += j;
      const despair = p.pops[t] > 0 ? clamp((j / p.pops[t] - JOBLESS.DESPAIR[0]) / (JOBLESS.DESPAIR[1] - JOBLESS.DESPAIR[0]), 0, 1) : 0;
      back += j * (room + despair * JOBLESS.DESPAIR[2]) / JOBLESS.LAND_MONTHS;
      if (t !== 'laborers') slide += j / JOBLESS.SKILL_MONTHS;
    }
    total += idle;
    if (idle > 0 && (!worst || idle > worst.n)) worst = { id: p.id, name: p.name, n: idle };
  }
  const E = c.econ || {};
  return { by, N, total, worst, backYear: yearlyOf(back), slideYear: yearlyOf(slide), works: E.pwHired || 0, worksHands: E.pwHands || 0 };
}

function mapOwnerJob(c, t) {
  if (t !== 'capitalists' && t !== 'landowners') return t;
  const m = econModelOf(c);
  if (m.id === 'planned') return 'officials';
  if (m.id === 'cooperative') return t === 'capitalists' ? 'clerks' : 'laborers';
  return t;
}

// Officials a province needs to be run at all, per head (the police budget adds more posts on top).
// Control reads how many of these are filled (control.js), so police money adding posts does not count against it.
const OFFICIAL_POSTS = 0.012;
function provinceJobs(c, p) {
  const J = zeroPops();
  // The heads each place needs under the working-hours and child-labor laws (workRules).
  const R = p._hn = workRules(c, p);
  for (const b of p.buildings) {
    const jobs = jobsOf(b);
    for (const t in jobs) {
      const tt = mapOwnerJob(c, t);
      J[tt] += jobs[t] * b.level * b.active * (R[t] || 1);
    }
  }
  const pop = p.pop;
  // The administration's posts: as many as its pay hires, spread as the provinces need them (14m step 2,
  // stateservices.js); before the first budget (world generation), as many as a province needs and the police add.
  const posts = typeof adminPostsAt === 'function' ? adminPostsAt(c, p) : null;
  J.officials += posts != null ? posts : pop * OFFICIAL_POSTS * (1 + c.policy.police / 8);
  J.clergy += pop * (c.gov === 'theocracy' ? 0.03 : c.gov === 'communist' ? 0.003 : 0.01);
  // Teachers and school staff: the posts the state's, the church's and private schools pay for (faith.js).
  const sj = typeof schoolPosts === 'function' ? schoolPosts(c, p) : { clerks: pop * c.policy.education * 0.0012, clergy: 0 };
  J.clerks += sj.clerks; J.clergy += sj.clergy;
  // The soldiers the state wants (Order item 15): recruited here by the province's share of the men the
  // state can call up (its people, as far as the state holds the registers there: control, step 2).
  const callable = c._draftShare != null && typeof provDraft === 'function' ? c.pop * c._draftShare : c.pop;
  // A province not yet weighed this month (gained mid-month, or just after a load) counts at the nation's average.
  const here = c._draftShare != null && typeof provDraft === 'function' ? pop * (ctlCurrent(p) ? p._draft : c._draftShare) : pop;
  J.soldiers += callable > 0 ? (c.armyWant != null ? c.armyWant : c.army) * here / callable : 0;
  // The hands on building sites here (laborers): set each month from what is being built and paid (economy.js, step 4).
  J.laborers += p.siteJ || 0;
  return J;
}

// Lay down a starting economy roughly matched to what each nation's people would buy.
function initEconomy(game) {
  initProvinceResources(game);
  const rng = makeRng(game.seed + '|econ');
  for (const p of game.world.provinces) {
    p.pops = zeroPops(); p.pops.peasants = p.pop;
    p.inc = zeroPops(); p.sol = zeroPops(); p.wealth = zeroPops();
    p.buildings = []; p.lit = 0.1;
  }
  // Railways and ports the nations start with (infra.js).
  if (typeof seedLines === 'function') seedLines(game);
  for (const c of game.countries) {
    c.econ = newCountryEcon(c);
    planCountryEconomy(game, c, rng);
  }
  // Warm up the markets so prices, staffing and incomes settle before play starts.
  for (const c of game.countries) {
    c.gdp = yearlyOf(c.pop * 0.33 * c.econ.tech) / 1e6;
    c.econ.gdpM = c.econ.prevGdpM = c.pop * 0.33 * c.econ.tech;
    c.econ.taxBase = c.econ.gdpM / 1e6;
    c.budget = projectBudget(c);
  }
  for (let i = 0; i < 30; i++) {
    tickEconomy(game, true);
    for (const c of game.countries) { recomputeCountry(game, c); c.budget = projectBudget(c); }
    // The planner guesses how much the well-off spend on services; once the warm-up shows what they really buy,
    // the shops, banks and servants' places nobody would use are not laid down after all (14m step 1).
    if (i === 19) for (const c of game.countries) if (c.alive) trimServices(game, c);
  }
  for (const c of game.countries) if (c.alive && c.econ) seedConstructionPipeline(game, c);
  // One more settling month with those works under way, so the starting output counts their building.
  tickEconomy(game, true);
  for (const c of game.countries) { recomputeCountry(game, c); c.budget = projectBudget(c); }
}

// Take away the service levels beyond what a nation's market buys (world generation only), their hands back to the land.
function trimServices(game, c) {
  const E = c.econ, provs = provincesOf(game, c.id);
  for (const g of SERVICE_GOODS) {
    const t = PRODUCER_OF[g], def = BUILDINGS[t];
    if (!(E.S[g] > E.D[g] * 1.15)) continue;
    const bs = [];
    let lv = 0;
    for (const p of provs) for (const b of p.buildings) if (b.t === t) { bs.push([p, b]); lv += b.level; }
    let cut = Math.floor(lv * (1 - E.D[g] * 1.05 / E.S[g]));
    for (let i = 0; cut > 0 && bs.length; i = (i + 1) % bs.length) {
      const [p, b] = bs[i];
      if (b.level <= 0) { bs.splice(i, 1); i--; if (i < -1) i = -1; continue; }
      b.level--; cut--;
      if (b.stateLvl) b.stateLvl = Math.min(b.stateLvl, b.level);
      shedWear(b, 1);
      for (const k in def.jobs) { const m = Math.min(p.pops[k] || 0, def.jobs[k] * (b.staff == null ? 1 : b.staff)); p.pops[k] -= m; p.pops.peasants += m; }
    }
    for (const p of provs) p.buildings = p.buildings.filter(b => b.level > 0);
  }
}

// The building sites a nation has at the start (issue 312). The warm-up runs no investment, so its owners
// and its state end it holding some thirty months of savings, which in the first month all went into new
// works at once: a wave of building sites that drove output up for six months and fell away as they
// finished, a boom and a slump in every new world's first year. Instead the works under way at the start are
// those the last six months' savings paid for, begun a month apart, so they finish a month apart and the
// building trade starts at its usual pace. What the warm-up saved beyond that belongs to its pre-history.
function seedConstructionPipeline(game, c) {
  const E = c.econ;
  const realRate = (E.rate == null ? 0.04 : E.rate) - (E.piE ? moneyAnnual(E, E.piE) : 0);
  // A month's savings (the monthly flows that fill the two pools in play).
  const privIn = ownersAllowed(c) ? (E.privateSavings + (E.coopSavings || 0)) * clamp(1 - (realRate - 0.02) * 4, 0.6, 1.3) : 0;
  const stateIn = (E.gov && E.gov.investment) || 0;
  let priv = 0, state = 0;
  E.investPool = 0; E.statePool = 0;
  for (let k = 1; k <= ECON.BUILD_MONTHS; k++) {
    const n0 = E.projects.length;
    E.investPool = priv + privIn; E.statePool = state + stateIn;
    invest(game, c, 'private');
    invest(game, c, 'state');
    priv = E.investPool; state = E.statePool;
    // The works of each month's savings are begun a month apart, so they are finished a month apart.
    for (let j = n0; j < E.projects.length; j++) E.projects[j].done = game.month + k;
  }
}

function planCountryEconomy(game, c, rng) {
  const E = c.econ, T = E.tech;
  const provs = provincesOf(game, c.id);
  const pop = c.pop;
  const prod = T * (0.85 + c.policy.infrastructure * 0.05);
  // Estimate demand from a poor countryside and a better-paid urban share (how rural: the era's, eras.js).
  const SOC = eraOf(game).society;
  const rural = clamp(SOC.rural.poorest - SOC.rural.perTech * T, SOC.rural.min, SOC.rural.max);
  const Cb = 0.123, Ce = 0.111;
  const baseCost = groups => groups.reduce((s, gr) => s + gr.q * gr.goods.reduce((a, g) => a + GOODS[g].base, 0) / gr.goods.length, 0);
  // The goods are planned as before the services (14m step 1); the services as people buy them with the goods,
  // so the dearer baskets with them in are reached later and bought less of.
  // No home is on the mains at the start (power in the home, wave 2 brief 12): its group is left out.
  const svcOnly = groups => groups.filter(gr => LOCAL_GOODS[gr.goods[0]] && !gr.grid), goodsOnly = groups => groups.filter(gr => !LOCAL_GOODS[gr.goods[0]]);
  const Cl = baseCost(goodsOnly(NEEDS.luxury)), Cf = baseCost(goodsOnly(NEEDS.finery));
  const CeS = Ce + baseCost(svcOnly(NEEDS.everyday)), ClS = baseCost(NEEDS.luxury.filter(gr => !gr.grid)), CfS = baseCost(NEEDS.finery);
  const D = zeroGoods();
  const addTier = (groups, mult) => { for (const gr of groups) for (const g of gr.goods) D[g] += gr.q * mult / gr.goods.length; };
  const addGroup = (n, inc) => {
    const fb = Math.min(1, inc / Cb);
    const ev = clamp((inc - Cb) / Ce, 0, 1);
    const top = topTiers(inc - Cb - Ce, Cl, Cf), topS = topTiers(inc - Cb - CeS, ClS, CfS);
    addTier(NEEDS.basic, n * fb); addTier(goodsOnly(NEEDS.everyday), n * ev); addTier(goodsOnly(NEEDS.luxury), n * top.luxM); addTier(goodsOnly(NEEDS.finery), n * top.finM);
    addTier(svcOnly(NEEDS.everyday), n * clamp((inc - Cb) / CeS, 0, 1)); addTier(svcOnly(NEEDS.luxury), n * topS.luxM); addTier(svcOnly(NEEDS.finery), n * topS.finM);
  };
  addGroup(pop * rural, 0.11);
  addGroup(pop * (1 - rural), 0.5 * T);
  const gdpM = pop * (rural * 0.11 + (1 - rural) * 0.6 * T);
  // The arsenal's upkeep, as the budget can keep it (arsenal.js), and the police's carbines and cartridges.
  const armsPlan = arsenalPlan(c.army || armyTarget(c), gdpM * c.policy.military / 100 * ARSENAL.BUDGET, null);
  for (const g of ARMS_GOODS) D[g] += armsPlan.use[g];
  for (const g in ARSENAL.POLICE) D[g] += gdpM * c.policy.police / 100 * ARSENAL.POLICE_SHARE * ARSENAL.POLICE[g] / GOODS[g].base;
  D.fuel += gdpM * c.policy.military / 100 * 0.15 / GOODS.fuel.base;
  for (const g in STATE_WORKS) D[g] += gdpM * c.policy.infrastructure / 100 * STATE_WORKS[g] / GOODS[g].base;
  // The doctors the health budget hires (14m step 2, stateservices.js).
  D.medicine += gdpM * (c.policy.health || 0) / 100 / GOODS.medicine.base;
  D.grain -= pop * rural * ECON.SUBSIST * Math.pow(T, 0.3);

  const cap = {};
  for (const r of RES_KEYS) cap[r] = provs.reduce((s, p) => s + (p.res[r] || 0), 0);
  // Far from the capital and off the railways, goods need more carriage (13f step 2): the carriers a nation
  // starts with are sized for its provinces' ways to the market, weighed by where its people live.
  let haul = 1;
  if (typeof reachPaths === 'function' && typeof haulAt === 'function' && provs.length > 1) {
    const d = reachPaths(game, c, provs);
    let w = 0, h = 0;
    for (const p of provs) { w += p.pop || 0; h += (p.pop || 0) * haulAt(d.get(p.id)); }
    if (w > 0) haul = h / w;
  }
  let levels = {};
  for (let iter = 0; iter < 5; iter++) {
    const tot = Object.assign({}, D);
    for (const b in levels) for (const g in BUILDINGS[b].in) tot[g] += levels[b] * BUILDINGS[b].in[g] * prod * (g === 'transport' ? haul : 1);
    const next = {};
    for (const g of GOOD_KEYS) {
      const b = PRODUCER_OF[g];
      if (BUILDINGS[b].power) continue;
      next[b] = Math.max(0, tot[g]) / (BUILDINGS[b].out[g] * prod);
    }
    levels = next;
  }
  // Raw producers are limited by land; farms and plantations share arable land.
  const arableNeed = levels.farm + levels.plantation + levels.cottonPlantation;
  if (arableNeed > cap.arable * 0.85) { const k = cap.arable * 0.85 / arableNeed; levels.farm *= k; levels.plantation *= k; levels.cottonPlantation *= k; }
  const pastureNeed = levels.ranch + levels.sheepFarm;
  if (pastureNeed > cap.pasture * 0.85) { const k = cap.pasture * 0.85 / pastureNeed; levels.ranch *= k; levels.sheepFarm *= k; }
  for (const b of BUILDING_KEYS) {
    const def = BUILDINGS[b];
    // No works starts on motors, so no station stands at the start: they are built when works want the power.
    if (def.power) continue;
    let n = levels[b] * rng.range(0.75, 1.15);
    if (def.res && def.res !== 'arable') n = Math.min(n, cap[def.res] * 0.85);
    let total = Math.floor(n + rng());
    if (total <= 0) continue;
    const pool = def.res ? provs.filter(p => p.res[def.res] > 0) : provs;
    if (!pool.length) continue;
    const used = {};
    while (total-- > 0) {
      const p = rng.weighted(pool, q => def.res ? Math.max(0, q.res[def.res] - (q.buildings.filter(x => BUILDINGS[x.t].res === def.res).reduce((s, x) => s + x.level, 0))) : q.pop);
      if (def.res && resourceFree(p, def.res) <= 0) break;
      addBuilding(p, b, 1);
      used[p.id] = true;
    }
  }
  // Staff the buildings from the peasantry.
  for (const p of provs) {
    p.lit = clamp(SOC.literacy.base + SOC.literacy.perTech * T + rng.range(-SOC.literacy.spread, SOC.literacy.spread), SOC.literacy.min, SOC.literacy.max);
    const J = provinceJobs(c, p);
    let need = JOB_KEYS.reduce((s, t) => s + J[t], 0);
    const scale = need > p.pop * 0.85 ? p.pop * 0.85 / need : 1;
    for (const t of JOB_KEYS) { p.pops[t] = J[t] * scale * 0.97; }
    p.pops.peasants = Math.max(0, p.pop - JOB_KEYS.reduce((s, t) => s + p.pops[t], 0));
    const est = { peasants: 0.08, laborers: 0.5, workers: 0.5, soldiers: 0.4, clerks: 1.2, officials: 0.8, clergy: 0.6, capitalists: 6, landowners: 5 };
    for (const t of POP_KEYS) { p.inc[t] = est[t] * (t === 'peasants' ? 1 : T); p.wealth[t] = p.inc[t] * 2; }
  }
}

// Deep Mining reaches seams that hand pits cannot: when a nation learns it, the mineral deposits of its
// provinces grow by half (DEEP.FACTOR, rounded down), once per province (p.deep, saved), and new pits and
// wells can be sunk there. The seams stay found when a province changes hands.
const DEEP = { FACTOR: 1.5, RES: ['coal', 'iron', 'oil', 'sulfur', 'salt', 'stone'] };
function deepenSeams(p) {
  for (const r of DEEP.RES) if (p.res[r] > 0) p.res[r] = Math.floor(p.res[r] * DEEP.FACTOR);
  p.deep = 1;
}
function resourceFree(p, r) {
  let used = 0;
  for (const b of p.buildings) if (BUILDINGS[b.t].res === r) used += b.level;
  return (p.res[r] || 0) - used;
}

function addBuilding(p, t, n, isState) {
  const b = p.buildings.find(x => x.t === t);
  if (b) {
    b.level += n;
    if (isState) b.stateLvl = Math.min(b.level, (b.stateLvl || 0) + n);
  } else {
    p.buildings.push({ t, level: n, stateLvl: isState ? n : 0, active: 1, idle: 0, va: 0 });
  }
}

// ------------------------------------------------------------------ monthly tick

// The economy in one pass: the month's production and demand, the market, then the
// month's accounts. The game itself runs the three as separate systems (sim.js,
// SYSTEMS): production and the accounts monthly, the market every week.
function tickEconomy(game, warmup) {
  tickProduction(game, warmup);
  clearMarkets(game, game.countries.filter(c => c.alive));
  tickAccounts(game, warmup);
}

// The provinces some nation owns. Unclaimed land (owner -1, ROADMAP 14f) lives outside the national economies:
// its people farm for themselves and trade with no market until a nation claims it. The same array when every
// province has an owner.
function ownedProvinces(game) {
  const P = game.world.provinces;
  for (let i = 0; i < P.length; i++) if (P[i].owner < 0) return P.filter(p => p.owner >= 0);
  return P;
}

// Unclaimed land's people (ROADMAP 14f) live off their own land, outside any market. What they eat is what
// the land yields: food per head is the land's subsistence capacity (peasantLandCap: its arable land, pasture
// and size, farmed without a state's techniques) against the people on it. Births and deaths follow as
// anywhere (naturalGrowth) with no state's healthcare, and the living standard is a subsistence one that
// falls as food per head does (UNCLAIMED_LIFE.SOL is a peasant's living with enough to eat, near what poor
// peasants under a state have). Nothing is bought, sold or taxed there until a nation claims it.
const UNCLAIMED_LIFE = { SOL: 9, NO_STATE: { policy: { health: 0 } } };
function tickUnclaimed(game) {
  for (const p of game.world.provinces) {
    if (p.owner >= 0 || !p.pops) continue;
    const load = typeof carryingLoadOf === 'function' ? carryingLoadOf(p, null) : 0;
    const fb = clamp(peasantLandCap(p, null) / Math.max(1, p.pop), 0.4, 1);
    const g = naturalGrowth(p, fb, UNCLAIMED_LIFE.NO_STATE, load).net;
    for (const t of POP_KEYS) p.pops[t] *= 1 + g;
    p.pop = POP_KEYS.reduce((a, t) => a + p.pops[t], 0);
    if (p.sol) p.sol.peasants = UNCLAIMED_LIFE.SOL * fb;
  }
}

// Monthly: what is produced, and what pops and the state want to buy (rates per month).
function tickProduction(game, warmup) {
  const provs = ownedProvinces(game);
  const alive = game.countries.filter(c => c.alive);

  // Per-country setup: weights for substitutable needs, tier costs, government spending.
  const effFs = new Array(game.countries.length);
  for (const c of alive) {
    const E = c.econ;
    E.S = zeroGoods(); E.D = zeroGoods(); E.govQ = zeroGoods();
    E._subQ = 0; E._relQ = {}; E._powCap = 0; E._powCap0 = 0; E._tramPow = 0;
    if (warmup) E._invNet = null;
    const fSrc = E.fulfillS;
    const effF = effFs[c.id] = {};
    for (let gi = 0; gi < GOOD_KEYS.length; gi++) { const g = GOOD_KEYS[gi]; effF[g] = fSrc ? (fSrc[g] ?? E.fulfill[g]) : E.fulfill[g]; }
    E.prod = productivity(game, c);
    // The reach of the state over its provinces (infra.js): how much of the taxes owed is collected where.
    if (typeof updateReach === 'function') updateReach(game, c);
    const mix = fuelMixTarget(E.prices, effF);
    E.fuelMix = E.fuelMix == null ? mix : E.fuelMix + (mix - E.fuelMix) * smooth(FUEL_SUB.SPEED);
    E._inMap = fuelInputs(E);
    if (E.inMap) delete E.inMap; // kept by saves before production methods
    E.N = zeroPops();
    E.discharged = 0; // soldiers sent home this month (tickAccounts), who leave the army at once (sim.js)
    E.kidsYear = 0; // one year-group of the laborers' and workers' children (the child labor law)
    E.tau = computeTradeOpenness(game, c);
    if (!warmup) updateTariffAnswer(game, c);
    E.tauX = computeTradeOpenness(game, c, true);
    E.vec = {}; E.cost = {};
    // Power in the home is bought only in the homes on the mains (wave 2 brief 12, homePower).
    const hp = homePower(c);
    for (const tier in NEEDS) {
      const v = zeroGoods();
      let cost = 0;
      for (const gr of NEEDS[tier]) {
        const gq = gr.grid ? gr.q * hp : gr.q;
        if (!(gq > 0)) continue;
        const ws = gr.goods.map(g => 1 / (E.prices[g] * E.prices[g]));
        const wt = ws.reduce((a, b) => a + b, 0);
        gr.goods.forEach((g, i) => { const q = gq * ws[i] / wt; v[g] += q; cost += q * E.prices[g]; });
      }
      E.vec[tier] = v; E.cost[tier] = cost;
    }
    // Budgets are set on a year's average economy, not last month's.
    E.budgetBase = E.budgetBase == null ? E.gdpM : E.budgetBase + (E.gdpM - E.budgetBase) / lagMonths(12);
    const gm = E.budgetBase * (c.debt && c.debt.payFrac != null ? c.debt.payFrac : 1), pol = c.policy;
    E.gov = {
      military: gm * pol.military / 100, welfare: gm * pol.welfare / 100, education: gm * pol.education / 100,
      police: gm * pol.police / 100, infrastructure: gm * pol.infrastructure / 100, admin: gm * ADMIN_COST / 100, health: gm * (pol.health || 0) / 100,
      investment: gm * pol.investment / 100, publicWorks: gm * (pol.publicWorks || 0) / 100,
    };
    E.construction = 0;
    for (const pr of E.projects) E.construction += pr.cost / ECON.BUILD_MONTHS;
    // Machines being installed (production methods, 14j) are construction too.
    // r.paid is kept as a monthly rate (adoptMethods), so a save read on another step length counts it the same.
    if (E.retools) for (const r of E.retools) E.construction += r.paid || 0;
    // Railways and ports under way are construction too (infra.js).
    if (E.lines && E.lines.length) E.construction += lineSpend(E);
    // Last month's mending of worn buildings is construction too (WEAR): kept as a monthly rate, as r.paid is.
    E.construction += E.repairPaid || 0;
    // Housing construction (society.js) is real construction too: a monthly rate, set
    // by society each time it runs.
    E.construction += E.housingSpend || 0;
    // Inject any released strategic stockpile directly into domestic supply.
    if (E.stockRelease) {
      for (let si = 0; si < STOCKPILE_GOODS.length; si++) {
        const gk = STOCKPILE_GOODS[si];
        if (E.stockRelease[gk] > 0) { E.S[gk] += E.stockRelease[gk]; E._relQ[gk] = E.stockRelease[gk]; E.stockRelease[gk] = 0; }
      }
    }
    // Goods given from abroad (refugee aid in kind, refugees.js) come onto the market like a released stockpile:
    // the refugees' rations, which they eat or trade. No works here made them, so no firm is paid for them.
    if (E.aidIn) {
      for (const gk in E.aidIn) if (E.aidIn[gk] > 0 && !LOCAL_GOODS[gk]) { E.S[gk] += E.aidIn[gk]; E._relQ[gk] = (E._relQ[gk] || 0) + E.aidIn[gk]; }
      E.aidIn = null;
    }
  }
  for (const p of provs) {
    const c = game.countries[p.owner], E = c.econ;
    for (const t of POP_KEYS) E.N[t] += p.pops[t];
    if (!p.deep && typeof hasTech === 'function' && hasTech(c, 'deepMining')) deepenSeams(p);
  }
  // The officials the administration's pay hires, and where they are posted (14m step 2, stateservices.js).
  if (typeof planOfficials === 'function') planOfficials(game, alive, provs);

  // 1. Production
  // Power stations and dams run to the load (14j step 3): they are worked out after every other works has
  // said what power it draws (stations: [nation's economy, works, recipe, scale, output at full load]).
  const stations = [];
  for (const p of provs) {
    const c = game.countries[p.owner], E = c.econ;
    const effF = effFs[p.owner];
    const J = provinceJobs(c, p);
    p.jobs = J;
    for (const t in CHILD_LABOR.TRADES) E.kidsYear += (p.pops[t] || 0) * p._hn.yg;
    const fill = {};
    // Retirees don't work: an aging society has fewer hands (society.js).
    const working = 1 - Math.max(0, (c.elderly || 0.06) - 0.06);
    for (const t of POP_KEYS) fill[t] = J[t] > 0 ? Math.min(1, p.pops[t] * working * ((t === 'clerks' || t === 'officials') && p.excl ? 1 - p.excl : 1) / J[t]) : 1;
    p.fill = fill;
    // The officials at the administration's posts here (14m step 2, stateservices.js).
    if (typeof officialsServingAt === 'function') { p._offPosts = adminPostsAt(c, p) || 0; p._offOwner = p.owner; p._offServing = officialsServingAt(p); E._offServing = (E._offServing || 0) + p._offServing; }
    const occFac = 1 - 0.5 * occupationFactor(game, p);
    const harvFac = typeof harvestFactor === 'function' ? harvestFactor(p) : 1;
    const famWork = typeof famineFactor === 'function' ? famineFactor(p, false) : 1, famFarm = typeof famineFactor === 'function' ? famineFactor(p, true) : 1;
    // A colony's terms this month (colonize.js, 14f step 4): its goods shipped home across the sea.
    const colT = c.colonies && typeof colonyTerms === 'function' ? colonyTerms(game, c, p) : null;
    // Far from the market at the capital and off the railways, goods need more carriage (13f step 2, haulFactor).
    const haul = typeof haulFactor === 'function' ? haulFactor(p) : 1;
    let carry = 0;
    for (const b of p.buildings) {
      const bdef = BUILDINGS[b.t], def = recipeOf(b);
      let jw = 0, jf = 0;
      for (const t in def.jobs) { const tt = mapOwnerJob(c, t), n = def.jobs[t] * (p._hn[t] || 1); jw += n; jf += n * fill[tt]; }
      b.staff = jw ? jf / jw : 1;
      // A clerks' strike (middleclass.js, 14m step 3): the struck share of a service's counters stand shut this month.
      if (bdef.kind === 'Services' && c.clerkUnion && c.clerkUnion.strike) b.staff *= 1 - clerkStrikeCut(c, b);
      // Firms sitting on too much stock cut production and hours (4c step 5, settleInventories).
      let cut = 1;
      if (!warmup && E.inv) for (const g in def.out) cut = invCutOf(E, g);
      b.cut = cut;
      const scale = cut * b.level * b.active * b.staff * E.prod * techProd(c, b.t) * occFac * provProdFactor(p, bdef) * (typeof infraFactor === 'function' ? infraFactor(p, bdef) : 1) * (bdef.kind === 'Agriculture' ? harvFac * famFarm : famWork);
      let inF = 1, boost = 1;
      const fs = fuelShare(E, def);
      for (const g in def.in) {
        // A fuel-burning building's energy comes from its mix of fuel and coal.
        // A works never wants for what it makes itself: a coal mine fires its engines with its own coal.
        const own = gg => def.out[gg] ? 1 : effF[gg];
        const f = g === 'fuel' ? fs * own('fuel') + (1 - fs) * own('coal') : own(g);
        if (boostAt(bdef.kind, g)) boost += boostAt(bdef.kind, g) * f;
        else if (SOFT_GOODS[g]) inF *= 1 - SOFT_GOODS[g] * (1 - f);
        // A machine works' tools are its spare parts: the parts it cannot get leave machines broken, the parts
        // it gets mend them (MACHINE_WEAR), and broken machines make nothing.
        else if (def.i > 0 && g === 'tools') {
          const w = b.wear || 0;
          inF *= 1 - w;
          if (!warmup) { const nw = clamp(w + perStep(MACHINE_WEAR.BREAK * (1 - f)) - perStep(MACHINE_WEAR.REPAIR * f * w), 0, 1); b.wear = nw > 1e-4 ? nw : undefined; }
        }
        // Tools and fuel only help hand work on farms and in mines; machines stop without their fuel (14j).
        // A service keeps going on what it has: a shop without wrapping paper still sells, a doctor out of medicines still sees patients.
        else if ((SUPPORT_GOODS[g] && bdef.kind !== 'Industry' && !(def.i > 0 && g === 'fuel')) || bdef.kind === 'Services') inF *= 0.6 + 0.4 * f;
        else inF = Math.min(inF, f);
      }
      b.inF = inF;
      if (bdef.power) { const full = def.out.power * scale * inF * boost; E._powCap += full; E._powCap0 += def.out.power * scale * boost; stations.push([E, b, def, scale, full]); continue; }
      // The trams' draw, for the power good's buyers (wave 2 brief 12).
      if (def.in.power && bdef.kind === 'Services') E._tramPow += def.in.power * scale;
      b.outQ = {};
      for (const g in def.out) { const q = def.out[g] * scale * inF * boost; b.outQ[g] = q; E.S[g] += q; }
      b.inQ = {};
      const ins = E._inMap[def.key] || def.in;
      for (const g in ins) {
        let q = ins[g] * scale;
        if (g === 'transport') { carry += q; q *= haul; }
        // What a works burns of its own make comes out of its own output, not out of the market.
        if (def.out[g]) { const u = Math.min(q, b.outQ[g]); b.outQ[g] -= u; E.S[g] -= u; continue; }
        b.inQ[g] = q; E.D[g] += q;
      }
      // Colonial goods shipped home (colonize.js, 14f step 4): the ships' coal and stores for every unit, bought by the works.
      if (colT && colT.ship) {
        let u = 0;
        for (const g in b.outQ) u += b.outQ[g];
        for (const g in colT.ship) { const q = u * colT.ship[g]; if (q > 0) { b.inQ[g] = (b.inQ[g] || 0) + q; E.D[g] += q; colT.shipQ[g] = (colT.shipQ[g] || 0) + q; } }
      }
    }
    // The carriage its works buy a month at the recipe's rate: what a line nearer the market would save on.
    p._carry = carry;
    const peasants = p.pops.peasants;
    const pCap = typeof peasantLandCap === 'function' ? peasantLandCap(p, c) : 1e12;
    const effPeasants = Number.isFinite(pCap) ? peasants / Math.hypot(1, peasants / pCap) : peasants;
    p.subsist = effPeasants * ECON.SUBSIST * Math.pow(E.tech, 0.3) * (c.stability < 35 ? 0.9 : 1) * (1 + techSum(c, 'subsist')) * harvFac * famFarm;
    E.S.grain += p.subsist;
    E._subQ += p.subsist;
  }
  if (!warmup) for (const c of alive) planInventories(c, c.econ._subQ, c.econ._relQ);

  // 2. Pop demand
  for (const c of alive) { c.econ._dB = 0; c.econ._dE = 0; c.econ._dL = 0; c.econ._dF = 0; c.econ._idleF = !warmup && ownersAllowed(c) ? idlePoolFactor(c.econ) : 0; }
  for (const p of provs) {
    const c = game.countries[p.owner], E = c.econ, ownSp = privateOwnersAllowed(c) && E._idleF > 0 ? COMFORTS.SPEND + (IDLE_POOL.MAX_SPEND - COMFORTS.SPEND) * E._idleF : COMFORTS.SPEND;
    p.plan = {};
    for (const t of POP_KEYS) {
      const N = p.pops[t];
      if (N < 1) { p.plan[t] = null; continue; }
      const I = Math.max(0, p.inc[t]);
      const Cb = E.cost.basic, Ce = E.cost.everyday, Cl = E.cost.luxury, Cf = E.cost.finery;
      const B = I + Math.min(Math.max(0, p.wealth[t] || 0) * 0.3, Math.max(0, Cb + Ce - I));
      const fb = clamp(B / Cb, 0, 1);
      let rem = Math.max(0, B - fb * Cb);
      const fe = clamp(rem / Ce, 0, 1);
      rem = Math.max(0, rem - fe * Ce);
      const { luxM, finM } = topTiers(rem, Cl, Cf, t === 'capitalists' || t === 'landowners' ? ownSp : COMFORTS.SPEND);
      p.plan[t] = { fb, fe, luxM, finM };
      // Demand is linear in the four tiers: sum the people at each tier here, spread over the goods below
      // (one pass per nation instead of one per class and province: the cost of a good stays small).
      E._dB += N * fb; E._dE += N * fe; E._dL += N * luxM; E._dF += N * finM;
    }
  }
  for (const c of alive) {
    const E = c.econ, vb = E.vec.basic, ve = E.vec.everyday, vl = E.vec.luxury, vf = E.vec.finery, nb = E._dB, ne = E._dE, nl = E._dL, nf = E._dF;
    for (let gi = 0; gi < GOOD_KEYS.length; gi++) { const g = GOOD_KEYS[gi]; E.D[g] += nb * vb[g] + ne * ve[g] + nl * vl[g] + nf * vf[g]; }
  }

  // 3. Government purchases & strategic stockpile accumulation
  for (const c of alive) {
    const E = c.econ, P = E.prices, G = E.gov;
    // State contracts (contracts.js): each purchase is recorded by the budget line it comes out of, and a
    // bribed contract's premium is taken from the line's money before it reaches the market.
    const buy = (g, k, line) => { if (line && !warmup) k = contractBuy(E, g, k, line); const q = k / P[g]; E.govQ[g] += q; E.D[g] += q; };
    // Grain bought last month for the starving (famine.js: relief, and the poor's savings spent on bread).
    if (E.famineGrain > 0) { E.D.grain += E.famineGrain; E.famineGrain = 0; }
    // The army's orders for its arsenal (arsenal.js): what its men and guns lack and use up, as far as the arms
    // share of the military budget pays for; what is delivered is paid for after the market (settleArsenal).
    // The police buy carbines and cartridges with a share of their budget, as they always have.
    const orders = armsOrders(game, c, warmup); // recorded as the army's contracts (contracts.js) there
    for (const g of ARMS_GOODS) { E.govQ[g] += orders[g]; E.D[g] += orders[g]; }
    for (const g in ARSENAL.POLICE) buy(g, G.police * ARSENAL.POLICE_SHARE * ARSENAL.POLICE[g], 'police');
    buy('fuel', G.military * 0.15, 'military');
    // The health budget buys the doctors' work from the practices (14m step 2, stateservices.js).
    if (G.health > 0) buy('medicine', G.health);
    // The railways' locomotives burn coal, or draw power where the line is electrified, and the wiring of lines
    // buys steel, tools and cement (infra.js railBuys, wave 2 brief 12): paid out of the line fund, so out of the
    // infrastructure budget's purchases, which buy that much less of their usual materials.
    const rb = typeof railBuys === 'function' ? railBuys(E, G.infrastructure * STATE_WORKS_SHARE) : null;
    const infraK = G.infrastructure * (1 - (rb ? rb.k / Math.max(1e-9, G.infrastructure * STATE_WORKS_SHARE) : 0));
    if (rb) for (const g in rb.goods) buy(g, rb.goods[g], 'infrastructure');
    for (const g in STATE_WORKS) { buy(g, infraK * STATE_WORKS[g], 'infrastructure'); buy(g, E.construction * (BUILD_MATERIALS[g] || 0), 'construction'); }
    if (G.publicWorks > 0) for (const g in PUBLIC_WORKS.GOODS) buy(g, G.publicWorks * PUBLIC_WORKS.GOODS[g], 'publicWorks');
    // Supplies for expeditions and colonial garrisons, already paid for (colonize.js): provisions, cloth, arms, fuel and ships.
    if (E.colonyBuy) for (const g in E.colonyBuy) buy(g, E.colonyBuy[g], 'colony');
    // Goods for refugees abroad and their carriage, already paid for by the treasury (refugees.js: aid in kind).
    if (E.aidBuy) { for (const g in E.aidBuy) if (E.aidBuy[g] > 0) buy(g, E.aidBuy[g]); E.aidBuy = null; }
    // Goods for a tied loan abroad, ordered from our works and paid by the treasury (loanterms.js): state contracts.
    if (E.loanBuy) { for (const g in E.loanBuy) if (E.loanBuy[g] > 0) buy(g, E.loanBuy[g], 'loans'); E.loanBuy = null; }
    // [freight hook, 14o step 2] The carriers' purchases for last month's trade (freight.js): the crews' and dockers'
    // carriage, and the coal, oil and fodder their ships, trains and wagons burned, paid out of the carriage.
    if (E.freightD) for (const g in E.freightD) E.D[g] += E.freightD[g] || 0;
    // [fleet hook, 14o step 3] The shipyards' purchases for the ships on the stocks (fleets.js), paid from the owners' fund.
    if (E.yardBuy) for (const g in E.yardBuy) if (E.yardBuy[g] > 0) E.D[g] += E.yardBuy[g] / P[g];
    if (!warmup && E.stockBuy && E.statePool > 1000) {
      E.stockPending = E.stockPending || {};
      E.stockpile = E.stockpile || {};
      const want = [];
      for (let si = 0; si < STOCKPILE_GOODS.length; si++) {
        const gk = STOCKPILE_GOODS[si];
        E.stockPending[gk] = 0;
        if (!E.stockBuy[gk]) continue;
        const held = E.stockpile[gk] || 0;
        const cap = Math.max(20, (E.D[gk] || 20) * 6);
        if (held >= cap) continue;
        const maxBuy = Math.min(cap - held, Math.max(2, (E.D[gk] || 10) * 0.2));
        want.push({ gk, maxBuy, price: Math.max(1, P[gk]) });
      }
      let poolLeft = E.statePool * 0.18;
      for (let i = 0; i < want.length && poolLeft > 0; i++) {
        const share = poolLeft / (want.length - i);
        const w = want[i];
        const q = Math.min(w.maxBuy, share / w.price);
        if (q > 0.01) {
          E.D[w.gk] += q;
          E.stockPending[w.gk] = q;
          poolLeft -= q * w.price;
        }
      }
    }
  }

  // 4. Power. The stations meet the load as far as they can (b.load: the share of what each could make that is
  // drawn), once every buyer has said what it draws: works and trams, homes on the mains, electric railways
  // (wave 2 brief 12). They burn coal or fuel only for what they send out. A nation's stations share the load alike.
  for (const c of alive) {
    const E = c.econ;
    if (E._powCap > 0 || E.powCap) E.powCap = E._powCap;
    const homes = E._dL * E.vec.luxury.power + E._dF * E.vec.finery.power, rail = E.govQ.power;
    E._powBy = E.D.power > 0 ? { homes, trams: E._tramPow, rail, works: Math.max(0, E.D.power - homes - E._tramPow - rail) } : null;
  }
  for (let i = 0; i < stations.length; i++) {
    const [E, b, def, scale, full] = stations[i];
    const lf = E._powCap > 0 ? Math.min(1, E.D.power / E._powCap) : 0;
    b.load = lf;
    b.outQ = { power: full * lf }; E.S.power += full * lf;
    b.inQ = {};
    const ins = E._inMap[def.key] || def.in;
    for (const g in ins) { const q = ins[g] * scale * lf; b.inQ[g] = q; E.D[g] += q; }
  }
}

// Monthly, after the week's market: incomes, wages, savings, jobs and the national statistics.
function tickAccounts(game, warmup) {
  const provs = ownedProvinces(game);
  if (!warmup && provs !== game.world.provinces) tickUnclaimed(game);
  const alive = game.countries.filter(c => c.alive);
  // 4. Markets clear every week (clearMarkets, its own system).

  // 5. Accounting
  const effFs = new Array(game.countries.length);
  const cVals = new Array(game.countries.length);
  const s03 = smooth(0.3), oneM03 = 1 - s03, s01 = smooth(0.1), s015 = smooth(0.15);
  for (const c of alive) {
    if (!warmup) settleInventories(c, c.econ._subQ || 0);
    const E = c.econ, P = E.pprod, PC = E.prices, vb = E.vec.basic, ve = E.vec.everyday;
    E.prevGdpM = E.gdpM || 1;
    E.gdpNew = 0; E.gdpRealNew = 0; E.taxGross = 0; E.taxBy = { lower: 0, middle: 0, upper: 0 }; E.landGross = 0; E.exciseGross = 0; E.stateProfitK = 0; E.subsidyK = 0; E.coopSavings = 0; E.coopProfitK = 0;
    E.gross = {};
    const fSrc = E.fulfillS;
    const effF = effFs[c.id] = {};
    let bValC = 0, eValC = 0;
    for (let gi = 0; gi < GOOD_KEYS.length; gi++) {
      const g = GOOD_KEYS[gi];
      effF[g] = fSrc ? (fSrc[g] ?? E.fulfill[g]) : E.fulfill[g];
      bValC += vb[g] * PC[g];
      eValC += ve[g] * PC[g];
    }
    const pvaMap = {};
    for (const mk in METHOD_BY_KEY) {
      const def = METHOD_BY_KEY[mk];
      let pva = 0;
      const ins = inputsOf(E, mk), bk = boostOf(ins, null, BUILDINGS[def.t].kind);
      for (const g in def.out) pva += def.out[g] * P[g] * bk;
      for (const g in ins) pva -= ins[g] * PC[g];
      pvaMap[mk] = pva;
    }
    const model = econModelOf(c);
    if (!model.canSubsidize && E.subsidies && Object.keys(E.subsidies).length) E.subsidies = {};
    E._pva = pvaMap;
    // Working hours (social-reform laws, step 3): the hands a place needs. When the law changes the length of
    // the day, the day's pay holds: each building's wage bill moves with the hands it now needs, and falls
    // back (or catches up) only as fast as wages do.
    const hh = hoursHands(c), hhShift = E.hoursHands > 0 && Math.abs(hh - E.hoursHands) > 1e-9 ? hh / E.hoursHands : 0;
    E.hoursHands = hh;
    cVals[c.id] = { bVal: bValC, eVal: eValC, pva: pvaMap, ownersOk: ownersAllowed(c), model, sFall: smooth(wageFall(c)), barg: (E._barg = updateBargain(c)), hh, hhShift, free: hoursFree(c) * WORK_HOURS.SOL,
      mwF: minWageFloor(c), wageSum: 0, headSum: 0, labWage: 0, labHeads: 0, poolW: 0, poolH: 0, mwLow: 0, mwLifted: 0, mwShort: 0, mwExtra: 0 };
  }
  for (const p of provs) {
    const c = game.countries[p.owner], E = c.econ, P = E.pprod, PC = E.prices, effF = effFs[p.owner];
    const cv = cVals[p.owner], pvaMap = cv.pva, ownersOk = cv.ownersOk, M = cv.model, sFall = cv.sFall;
    const gross = p.gross || (p.gross = zeroPops());
    for (let i = 0; i < POP_KEYS.length; i++) gross[POP_KEYS[i]] = 0;
    // A colony's terms this month (colonize.js, 14f step 4): its labour regime and absentee owners.
    const colT = c.colonies && typeof colonyTerms === 'function' ? colonyTerms(game, c, p) : null;
    // The going wage here (per head weighted by skill): what this province's businesses would pay together,
    // as their takings last month stood. Hands move to better pay within reach, so each business pays near it.
    let poolW = 0, poolH = 0;
    const bs = p.buildings, wpls = new Float64Array(bs.length);
    for (let bi = 0; bi < bs.length; bi++) {
      const b = bs[bi], def = recipeOf(b), act = b.level * b.active * (b.staff == null ? 1 : b.staff);
      if (!(act > 0.01)) { wpls[bi] = -1; continue; }
      const labShare = (BUILDINGS[b.t].labShare || (BUILDINGS[b.t].kind === 'Agriculture' ? M.agriLaborShare : ECON.LABOR_SHARE * cv.barg)) * def.labF;
      const wpl0 = wageHeadsPerLevel(def, p.fill, b.staff, cv.hh);
      wpls[bi] = wpl0;
      b._gw = Math.max(0, b.vaS || 0) * labShare * act; b._gh = wpl0 * act;
      poolW += b._gw; poolH += b._gh;
    }
    for (let bi = 0; bi < bs.length; bi++) {
      const b = bs[bi], bdef = BUILDINGS[b.t], def = recipeOf(b);
      let rev = 0, cash = 0, inCost = 0, rva = 0;
      const outQ = b.outQ, inQ = b.inQ, inF = b.inF, cf = !warmup && E._invNet ? E._invCf : null;
      // Output counts in GDP whether sold or stocked; the firm is paid only for what it sells (inventories).
      // A service not bought was never done: only what was sold counts (14m step 1).
      for (const g in outQ) { const q = outQ[g], sv = cf && LOCAL_GOODS[g] ? cf[g] ?? 1 : 1; rev += q * P[g] * sv; cash += q * P[g] * (cf ? cf[g] ?? 1 : 1); rva += q * GOODS[g].base * sv; }
      const burns = E._inMap && E._inMap[def.key];
      for (const g in inQ) {
        const eff = Math.min(effF[g], SUPPORT_GOODS[g] || boostAt(bdef.kind, g) || SOFT_GOODS[g] || bdef.kind === 'Services' || (burns && g === 'coal') ? 1 : inF);
        const q = inQ[g];
        inCost += q * eff * PC[g];
        rva -= q * eff * GOODS[g].base;
      }
      const va = rev - inCost, vaC = cash - inCost;
      b.va = b.va * oneM03 + (b.level > 0 ? vaC / b.level : 0) * s03;
      // Potential value added at full staffing and inputs decides whether the owners keep it running.
      const pva = pvaMap[def.key];
      b.pva = (b.pva === undefined ? pva : b.pva * 0.7 + pva * 0.3);
      E.gdpNew += va;
      // Real output at base prices, so growth isn't confused with price swings.
      E.gdpRealNew += rva;
      // Nominal wages lag prices (money.js): the real wage factor moves value between wages and profits.
      // Sticky wages (4c): each building's wage bill per working level rises quickly
      // with value added (over months) but falls more slowly still, more slowly where unions bargain.
      const act = b.level * b.active * (b.staff == null ? 1 : b.staff);
      // The hands at work in services (14m step 1).
      if (bdef.kind === 'Services') E._svcHeads = (E._svcHeads || 0) + act * levelHeads(def.jobs, cv.hh);
      const vaA = act > 0.01 ? vaC / act : 0;
      if (act > 0.01) b.vaS = b.vaS == null ? vaA : b.vaS + (vaA - b.vaS) * s01;
      const labShare = (bdef.labShare || (bdef.kind === 'Agriculture' ? M.agriLaborShare : ECON.LABOR_SHARE * cv.barg)) * def.labF;
      // The labor market: where a business takes in more than the province's going wage for its trades (above),
      // others would gladly do the work for that wage, so its hands get only a share of the difference: what a
      // rich mine or a field of scarce land makes beyond it is its owner's rent, not its hands' pay. Where it
      // takes in less, its hands have no better job to go to (the jobs are taken) and take what it can pay.
      const own = Math.max(0, b.vaS || 0) * labShare * (E.realWage || 1);
      const wpl = wpls[bi] >= 0 ? wpls[bi] : wageHeadsPerLevel(def, p.fill, b.staff, cv.hh);
      cv.poolW += own * act; cv.poolH += wpl * act;
      // The going wage is what the province's other businesses pay (a rich mine alone in its province does not set
      // its own going rate); where there are none, the nation's.
      const oH = act > 0.01 && b._gh > 0 ? poolH - b._gh : poolH, oW = act > 0.01 && b._gh > 0 ? poolW - b._gw : poolW;
      const going = oH > 1e-6 ? oW / oH * (E.realWage || 1) : E.wageW || 0;
      // The hands' share of a rich business's rent rises and falls with what they can bargain (the labor law,
      // the labor market and the labor movement: bargainParts).
      const wT = going > 0 && own > going * wpl ? going * wpl + (own - going * wpl) * LABOR_MARKET.RENT_SHARE * cv.barg : own;
      if (!(b.wb >= 0)) b.wb = wT;
      else if (cv.hhShift) b.wb *= cv.hhShift;
      b.wb += (wT - b.wb) * (wT > b.wb ? s015 : sFall);
      // The minimum wage (4c, step 4): the bill is lifted until the lowest-paid job earns the floor.
      const wbMin = cv.mwF > 0 ? minWageBill(cv.mwF, def, p.fill, b.staff == null ? 1 : b.staff, cv.hh) : 0;
      const wbPaid = Math.max(b.wb, wbMin);
      b.mw = wbMin > b.wb;
      b.sq = vaA > 0 ? wbPaid / vaA : (wbPaid > 0 ? 2 : 0);
      const subOn = !!(E.subsidies && E.subsidies[b.t] && M.canSubsidize && c.treasury > -(c.gdpNom || c.gdp) * 1.2);
      const targetWages = wbPaid * act;
      // What the floor adds to this building's pay (none where what it makes is already all paid out).
      const mwGain = cv.mwF > 0 && b.mw ? Math.max(0, Math.min(Math.max(0, vaC), targetWages) - Math.min(Math.max(0, vaC), b.wb * act)) : 0;
      cv.mwExtra += mwGain;
      let wages = Math.min(Math.max(0, vaC), targetWages);
      let profit = vaC - wages;
      if (subOn && targetWages > wages) {
        const shortfall = targetWages - wages;
        wages = targetWages;
        E.subsidyK += shortfall;
        profit = Math.min(0, vaC);
      }
      // The month's pay, for the services' people in politics (middleclass.js).
      b._wg = wages;
      // What a working level earns beyond its wage bill, followed over months: what its owners weigh when they decide
      // whether mending its wear pays (WEAR).
      if (act > 0.01) b.pf = b.pf == null ? profit / act : b.pf + (profit / act - b.pf) * s01;
      let w = 0, heads = 0, lo = Infinity, loHeads = 0;
      const wj = def._wageJobs, fillP = p.fill;
      for (let wi = 0; wi < wj.length; wi++) {
        const t = wj[wi][0], ww = wj[wi][2], h = wj[wi][1] * fillP[t];
        w += h * ww; heads += h * cv.hh;
        if (ww < lo) { lo = ww; loHeads = h * cv.hh; }
      }
      if (w > 0) for (let wi = 0; wi < wj.length; wi++) {
        const t = wj[wi][0];
        gross[t] += wages * wj[wi][1] * wj[wi][2] * fillP[t] / w;
      }
      // Colonial labour (colonize.js, 14f step 4): the pay withheld from the colonized hands is their owners' profit.
      if (colT && colT.cut > 0 && w > 0 && wages > 0 && def.jobs.laborers) {
        const taken = wages * def.jobs.laborers * WAGE_WEIGHT.laborers * p.fill.laborers / w * colT.cut;
        gross.laborers -= taken; wages -= taken; profit += taken; colT.taken += taken;
      }
      // What a laborer earns in the nation's farms, mines and forests: the going rate on its building sites.
      if (w > 0 && def.jobs.laborers) { const lh = def.jobs.laborers * fillP.laborers; cv.labWage += wages * lh / w; cv.labHeads += lh * cv.hh * b.level * b.active; }
      // The average wage per head in buildings (the minimum wage is set from it) and the low-paid it lifts.
      const lvlA = b.level * b.active;
      cv.wageSum += wages; cv.headSum += heads * lvlA; cv.mwLow += loHeads * lvlA;
      if (mwGain > 0) cv.mwLifted += loHeads * lvlA;
      if (b.mw && wages < targetWages * 0.999) cv.mwShort += loHeads * lvlA;
      const owner = def.jobs.capitalists ? 'capitalists' : 'landowners';
      // The owners' profit, recorded on the building for the named firms' books (firms.js).
      b._op = 0;
      const stateFrac = !ownersOk ? 1 : clamp((b.stateLvl || 0) / Math.max(1, b.level), 0, 1);
      const nonStateFrac = 1 - stateFrac;
      if (stateFrac > 0) E.stateProfitK += profit * stateFrac;
      if (nonStateFrac > 0) {
        const remP = profit * nonStateFrac;
        if (M.id === 'cooperative') {
          if (remP > 0) {
            const divShare = M.workerProfitShare + (0.95 - M.workerProfitShare) * (E._idleF || 0);
            if (w > 0) for (let wi = 0; wi < wj.length; wi++) {
              const t = wj[wi][0];
              gross[t] += remP * divShare * wj[wi][1] * wj[wi][2] * fillP[t] / w;
            }
            E.coopSavings += remP * (1 - divShare);
            E.coopProfitK += remP;
          } else {
            E.stateProfitK += remP * 0.25;
          }
        } else {
          const stStake = remP > 0 && (bdef.kind === 'Industry' || bdef.kind === 'Extraction' || M.id === 'corporatist') ? M.stateStake : 0;
          const wkStake = remP > 0 ? M.workerProfitShare : 0;
          if (stStake > 0) E.stateProfitK += remP * stStake;
          if (wkStake > 0 && w > 0) for (let wi = 0; wi < wj.length; wi++) {
            const t = wj[wi][0];
            gross[t] += remP * wkStake * wj[wi][1] * wj[wi][2] * fillP[t] / w;
          }
          const ownP = remP * (1 - stStake - wkStake);
          gross[owner] += ownP;
          b._op = ownP;
        }
      }
    }
    gross.peasants += p.subsist * P.grain;
    E.gdpNew += p.subsist * P.grain;
    E.gdpRealNew += p.subsist * GOODS.grain.base;
    // Housing services count as output, as in national accounts (society.js).
    if (p.housing) { const hs = Math.min(urbanPop(p), p.housing) * (E.gdpRealM || 0) / Math.max(1, c.pop) * 0.08; E.gdpRealNew += hs; E.gdpNew += hs; }
    p.gross = gross;
    // A colony's profit goes to its owners at home (colonize.js, 14f step 4).
    if (colT) colonyRemit(game, c, p, gross, colT);
  }
  // ... paid to them where they live.
  if (typeof colonyRemitHome === 'function') colonyRemitHome(game, provs);
  // The average wage in buildings, and what the minimum wage did this month (4c, step 4).
  const sAvg = smooth(1 / MIN_WAGE.AVG_MONTHS);
  for (const c of alive) {
    const E = c.econ, cv = cVals[c.id];
    if (cv.headSum > 0) { const a = cv.wageSum / cv.headSum; E.wageAvg = E.wageAvg > 0 ? E.wageAvg + (a - E.wageAvg) * sAvg : a; }
    // Pay per weighted head (a laborer counts 1, a clerk 2.5) at the provinces' going wages: what owners weigh against machines (14j).
    if (cv.poolH > 0) { const a = cv.poolW / cv.poolH; E.wageW = E.wageW > 0 ? E.wageW + (a - E.wageW) * sAvg : a; }
    if (cv.labHeads > 0) { const a = cv.labWage / cv.labHeads; E.labPay = E.labPay > 0 ? E.labPay + (a - E.labPay) * sAvg : a; }
    // The hands at work in the buildings' wage trades and their pay (the working-hours and child-labor cards).
    E.workHeads = cv.headSum; E.wageBillM = cv.wageSum;
    E.minWage = cv.mwF > 0 ? { floor: cv.mwF, lifted: cv.mwLow > 0 ? cv.mwLifted / cv.mwLow : 0, short: cv.mwLow > 0 ? cv.mwShort / cv.mwLow : 0, extra: E.gdpNew > 0 ? cv.mwExtra / E.gdpNew : 0 } : null;
  }
  // Public works (4c, step 2) hire the jobless of each province, in proportion to how many there are.
  const pwIdle = {};
  for (const p of provs) {
    p._pw = null;
    const c = game.countries[p.owner];
    if (!(c.econ.gov.publicWorks > 0)) continue;
    for (const t in UI_PAID) pwIdle[p.owner] = (pwIdle[p.owner] || 0) + idleRaw(p, t);
  }
  for (const c of alive) {
    const E = c.econ, wage = (E.gov.publicWorks || 0) * PUBLIC_WORKS.WAGE;
    E.pwPay = publicWorksPay(E);
    const hands = wage / E.pwPay, idle = pwIdle[c.id] || 0, hired = Math.min(hands, idle);
    E.pwHands = hands; E.pwHired = hired; E.pwFill = hands > 0 ? hired / hands : 0;
    E.pwRate = idle > 0 ? hired / idle : 0;
    // What finds no hands still goes to laborers' pay (bidding wages up), with no output to show for it.
    E.pwSpare = Math.max(0, wage - hired * E.pwPay);
  }
  for (const p of provs) {
    const E = game.countries[p.owner].econ;
    if (!(E.pwRate > 0)) continue;
    p._pw = {};
    for (const t in UI_PAID) p._pw[t] = idleRaw(p, t) * E.pwRate;
  }
  // State wages and welfare, paid per head across the nation.
  for (const c of alive) {
    const E = c.econ, G = E.gov, N = E.N;
    const theo = c.gov === 'theocracy' ? 0.3 : 0;
    // State salaries are fixed in currency too: inflation erodes them until they catch up.
    const rw = E.realWage || 1;
    const SP = typeof schoolPay === 'function' ? schoolPay(c) : { budget: G.education * 0.7, clerks: 0, clergy: G.education * 0.3, site: 0, out: 0 };
    E.govWagePC = {
      officials: N.officials > 0 ? (G.admin * (1 - theo) + G.police * 0.7) / N.officials * rw : 0,
      soldiers: N.soldiers > 0 ? G.military * 0.5 / N.soldiers * rw : 0,
      // Schools (faith.js): the education budget's teachers and staff; the church's and private schools' teachers
      // and the church's priests are paid from their own money (not fixed in currency like state pay).
      // The health budget pays its doctors through the practices it buys from (14m step 2), not here.
      clerks: N.clerks > 0 ? (SP.budget * rw + SP.clerks) / N.clerks : 0,
      clergy: N.clergy > 0 ? (SP.clergy + G.admin * theo * rw) / N.clergy : 0,
      // Laborers' state pay is paid where the work is: on the building sites (below, p.siteK).
      laborers: 0,
    };
    // The wages of construction (half of what is built: works, railways, houses), of the roads and upkeep
    // the infrastructure budget pays for, and the public works money that found no jobless to hire. Each
    // province's share is paid to the laborers there and hires hands: as many as the money pays at a laborer's
    // going wage in the nation's farms, mines and forests. The hands are taken on next month, from the
    // province's jobless and peasants, like any job.
    E.sitePot = (G.infrastructure * 0.4 + E.construction * 0.5 + (E.pwSpare || 0) + (E.yardWage || 0)) * rw + (SP.site || 0); // schoolrooms built and kept (faith.js)
    // Where no laborer works a farm, mine or forest, the going wage per head of unskilled weight; failing that,
    // what a peasant's plot gives (what a hand would give up to come).
    E.sitePay = Math.max(1e-6, E.labPay > 0 ? E.labPay : E.wageW > 0 ? E.wageW : (E.incType && E.incType.peasants) || 0);
    E.siteHands = E.sitePot / E.sitePay;
    // The hands on public works: their work is output.
    const pwOut = (E.pwHired || 0) * (E.pwPay || 0);
    // (The care the health budget buys is counted where it is given: the practices' output, 14m step 2.)
    // (The shipwrights' wages, fleets.js, are building-site work like construction's.)
    E.gdpNew += G.admin + G.police * 0.7 + G.military * 0.5 + G.education + G.infrastructure * 0.4 + E.construction * 0.5 + (E.yardWage || 0) + pwOut;
    E.gdpRealNew += G.admin + G.police * 0.7 + G.military * 0.5 + G.education + G.infrastructure * 0.4 + E.construction * 0.5 + (E.yardWage || 0) + pwOut;
    // Pensions owed by law come first (social-reform laws, step 1); what is left is relief for the poor.
    // Welfare below what the pensions cost pays them only in part.
    const PO = pensionOwed(c);
    const paidF = PO.total > 0 ? Math.min(1, G.welfare / PO.total) : 1, pensions = PO.total * paidF;
    const relief = Math.max(0, G.welfare - pensions);
    E.pensionShare = G.welfare > 0 ? pensions / G.welfare : 0;
    E.pensionPaid = paidF;
    // The floor in % of GDP, followed over a few months so the slider's mark does not jitter.
    const floorNow = E.gdpNew > 0 ? PO.total / E.gdpNew * 100 : 0;
    E.pensionFloor = E.pensionFloor == null ? floorNow : E.pensionFloor + (floorNow - E.pensionFloor) * smooth(1 / 6);
    const ww = N.peasants * 1.5 + N.laborers + N.workers;
    E.welfarePC = {};
    for (const t of POP_KEYS) E.welfarePC[t] = (PO.perHead[t] || 0) * paidF + (ww > 0 ? relief * (t === 'peasants' ? 1.5 : t === 'laborers' || t === 'workers' ? 1 : 0) / ww : 0);
    // Unemployment benefits: last month's jobless times a share of what their class earns.
    const rr = uiRate(c);
    let ui = 0;
    for (const t of POP_KEYS) {
      const U = (E.unempType && E.unempType[t]) || 0;
      if (!UI_PAID[t] || U < 1 || !(N[t] > 0)) continue;
      const b = U * rr * Math.max(0, (E.incType && E.incType[t]) || 0);
      E.welfarePC[t] += b / N[t]; ui += b;
    }
    // Interest on state bonds held by savers goes to the owning classes (or cooperative capital pool when cooperatives hold bonds).
    const ownN = N.capitalists + N.landowners;
    if (ownN > 0 && privateOwnersAllowed(c)) {
      E.bondPC = (E.bondIncome || 0) / ownN;
    } else {
      E.bondPC = 0;
      if (ownersAllowed(c) && E.bondIncome > 0) E.coopSavings += E.bondIncome;
    }
    // Excess savings sitting idle in the investment pool are paid out as dividends to owners (or to cooperative
    // workers and clerks), so they are spent on luxuries and services instead of piling up forever.
    E._poolDivPC = 0; E._coopDivPC = 0;
    if (!warmup && ownersAllowed(c) && (E.investPool || 0) > 0) {
      const buf = yearlyOf(E.gdpM || 0) * IDLE_POOL.BUFFER;
      const excess = Math.max(0, E.investPool - buf);
      if (excess > 0) {
        const pay = excess * smooth(IDLE_POOL.DIV_RATE);
        if (ownN > 0 && privateOwnersAllowed(c)) {
          E.investPool -= pay;
          E._poolDivPC = rateOf(pay) / ownN;
        } else if (econModelOf(c).id === 'cooperative') {
          const wN = (N.workers || 0) + (N.clerks || 0) + (N.laborers || 0);
          if (wN > 0) { E.investPool -= pay; E._coopDivPC = rateOf(pay) / wN; }
        }
      }
    }
    E.uiShare = E.budgetBase > 0 ? Math.min(0.05, ui / E.budgetBase) : 0;
    E.uiRate = rr;
    // Contributions match the long-run cost: a deficit in slumps, a surplus in booms.
    E.uiAvg = E.uiAvg == null ? E.uiShare : E.uiAvg + (E.uiShare - E.uiAvg) / lagMonths(60);
    // The state's investment fund grows by this step's share of the monthly allocation.
    E.statePool += perStep(G.investment);
    // Settle strategic stockpile purchases from the state fund after market clearing.
    if (!warmup && E.stockPending) {
      E.stockpile = E.stockpile || {};
      for (let si = 0; si < STOCKPILE_GOODS.length; si++) {
        const gk = STOCKPILE_GOODS[si], pend = E.stockPending[gk] || 0;
        if (pend > 0) {
          const got = pend * (E.fulfill[gk] != null ? E.fulfill[gk] : 1);
          const cost = got * (E.prices[gk] || GOODS[gk].base);
          const pay = Math.min(Math.max(0, E.statePool), cost);
          const actual = cost > 0 ? got * (pay / cost) : 0;
          E.statePool -= pay;
          E.stockpile[gk] = (E.stockpile[gk] || 0) + actual;
          E.stockPending[gk] = 0;
        }
      }
    }
  }
  // The building sites: each province's share of the construction wages (above), from the works, railways and
  // houses going up there; roads, upkeep and unspent public works pay go where the laborers are (by population
  // in a nation without any). All of it is paid: in a province with no laborers yet, the peasants who will be
  // taken on are paid (siteClassOf). Sum of p.siteK over a nation = E.sitePot.
  const siteAt = {}, siteSum = {}, siteW = {}, siteWByPop = {};
  for (const c of alive) {
    const E = c.econ;
    let at = 0;
    for (const pr of E.projects || []) { const k = pr.cost / ECON.BUILD_MONTHS * 0.5; siteAt[pr.prov] = (siteAt[pr.prov] || 0) + k; at += k; }
    for (const l of E.lines || []) if (l.extra && l.spend > 0) { const k = l.spend * 0.5; siteAt[l.prov] = (siteAt[l.prov] || 0) + k; at += k; }
    siteSum[c.id] = at; siteW[c.id] = 0; siteWByPop[c.id] = 0;
  }
  for (const p of provs) {
    const k = ((p._houseK || 0) + (p._repK || 0)) * 0.5;
    if (k > 0) { siteAt[p.id] = (siteAt[p.id] || 0) + k; siteSum[p.owner] += k; }
    siteW[p.owner] += p.pops.laborers || 0; siteWByPop[p.owner] += p.pop;
  }
  const siteLeft = {}, siteScale = {};
  for (const c of alive) {
    const E = c.econ, pot = E.sitePot / (E.realWage || 1), at = siteSum[c.id];
    siteScale[c.id] = at > pot ? pot / at : 1;
    siteLeft[c.id] = Math.max(0, pot - at);
  }
  for (const p of provs) {
    const E = game.countries[p.owner].econ, rw = E.realWage || 1, byLab = siteW[p.owner] >= 1;
    const share = byLab ? (p.pops.laborers || 0) / siteW[p.owner] : p.pop / Math.max(1, siteWByPop[p.owner]);
    p.siteK = ((siteAt[p.id] || 0) * siteScale[p.owner] + siteLeft[p.owner] * share) * rw;
    p.siteJ = p.siteK / E.sitePay;
  }
  // Pops: taxes, spending, savings, standard of living.
  for (const c of alive) {
    const E = c.econ;
    E.popType = zeroPops(); E.solType = zeroPops(); E.incType = zeroPops(); E.unempType = zeroPops();
    E.privateSavings = 0;
  }
  for (const p of provs) {
    const c = game.countries[p.owner], E = c.econ, PC = E.prices, F = E.fulfill;
    const pol = c.policy, prog = pol.taxProgression || 0, landT = pol.landTax || 0, exc = pol.excise || 0;
    // Rents (society.js): tenants pay, owners receive last month's rents.
    let rentNew = 0;
    const ownersN = (p.pops.capitalists || 0) + (p.pops.landowners || 0);
    const ownersOk = privateOwnersAllowed(c), cv = cVals[p.owner];
    // The share of what is owed that the state collects here, from its control of the province (control.js:
    // distance, administration, belonging, mood, status; a federation's states and a zone's light taxes);
    // the people keep the rest.
    const reach = typeof provReach === 'function' ? provReach(p) : 1;
    let owed = 0; // the taxes owed here this month, collected or not (what a line to it would bring in, infra.js)
    if (p.rentIn && (!ownersOk || ownersN < 1)) E.stateProfitK += p.rentIn;
    for (let ti = 0; ti < POP_KEYS.length; ti++) {
      const t = POP_KEYS[ti];
      const N = p.pops[t];
      const plan = p.plan[t];
      // Officials are paid at their posts (14m step 2, stateservices.js); the other classes' state pay per head.
      const statePay = t === 'officials' && typeof officialsPayAt === 'function' ? officialsPayAt(E, p, N) : (E.govWagePC[t] || 0) * N;
      const grossT = p.gross[t] + statePay + (p._pw && p._pw[t] ? p._pw[t] * E.pwPay : 0) + (p.siteK > 0 && t === siteClassOf(p) ? p.siteK : 0);
      const st = POP_TYPES[t].strata, mult = incomeTaxMult(st, prog), tax = Math.min(TAX_MIX.MAX_RATE, pol.tax * mult) * reach;
      if (grossT > 0) { E.taxGross += grossT * reach * (pol.tax > 0 ? tax / reach / pol.tax : mult); E.taxBy[st] += grossT * reach; owed += grossT * tax / reach; }
      let net = (grossT > 0 ? grossT * (1 - tax) : grossT) + (E.welfarePC[t] || 0) * N;
      const rp = rentPaid(p, t, net); net -= rp; rentNew += rp;
      // Tithes to the church and private school fees (faith.js).
      if (!warmup && typeof faithDues === 'function') net -= faithDues(c, p, t, net, N);
      // The land and property tax: on landowners' income and every owner's rents.
      const rentsIn = (t === 'capitalists' || t === 'landowners') && p.rentIn && ownersN >= 1 && ownersOk ? p.rentIn * N / ownersN : 0;
      const landed = Math.max(0, (t === 'landowners' ? Math.max(0, grossT) : 0) + rentsIn);
      if (landed > 0) { E.landGross += landed * reach; if (landT > 0) { net -= landed * landT * reach; owed += landed * landT; } }
      net += rentsIn;
      if ((t === 'capitalists' || t === 'landowners') && (E.bondPC || E._poolDivPC)) net += ((E.bondPC || 0) + (E._poolDivPC || 0)) * N;
      if ((t === 'workers' || t === 'clerks' || t === 'laborers') && E._coopDivPC) net += E._coopDivPC * N;
      if (N < 1 || !plan) { p.inc[t] = 0; p.sol[t] = 0; continue; }
      if (cv.bHad == null) {
        const vb = E.vec.basic, ve = E.vec.everyday, vl = E.vec.luxury, vf = E.vec.finery;
        let bh = 0, eh = 0, lh = 0, fh = 0;
        for (let gi = 0; gi < GOOD_KEYS.length; gi++) { const g = GOOD_KEYS[gi], fp = F[g] * PC[g]; bh += vb[g] * fp; eh += ve[g] * fp; lh += vl[g] * fp; fh += vf[g] * fp; }
        cv.bHad = bh; cv.eHad = eh; cv.lHad = lh; cv.fHad = fh;
      }
      const fb = plan.fb, fe = plan.fe, luxM = plan.luxM, finM = plan.finM || 0;
      const bVal = cv.bVal, eVal = cv.eVal;
      // What each tier's basket costs as it was supplied (cv.bHad, eHad, lHad, summed once a nation).
      const bGot = fb * cv.bHad, eGot = fe * cv.eHad, lGot = luxM ? luxM * cv.lHad : 0, fGot = finM ? finM * cv.fHad : 0;
      const spend = bGot + eGot + lGot + fGot;
      // Incomes and spending are monthly rates; what is saved over this step is an amount.
      // The excise is paid on what is bought: what is left to save and to spend next month falls.
      E.exciseGross += spend * N * reach; owed += spend * N * exc;
      const incPC = exc > 0 ? net / N - spend * exc * reach : net / N;
      p.inc[t] = incPC;
      let saved = incPC - spend;
      if (saved > 0 && (t === 'capitalists' || t === 'landowners')) {
        const baseReinv = cv.model.reinvShare || 0.6;
        const modelReinv = c.gov === 'corporateState' ? Math.max(baseReinv, 0.7) : baseReinv;
        const reinv = modelReinv * (1 - (1 - IDLE_POOL.MIN_REINV) * (E._idleF || 0));
        E.privateSavings += saved * reinv * N;
        saved *= 1 - reinv;
      }
      p.wealth[t] = clamp(p.wealth[t] + perStep(saved), 0, Math.max(0, yearlyOf(incPC)) * 2 + 5);
      const fbA = bVal > 0 ? bGot / bVal : 1, feA = eVal > 0 ? eGot / eVal : 1;
      const lux = topTierSol(lGot, fGot, E.cost.luxury, E.cost.finery);
      p.fb = p.fb || {};
      p.fb[t] = fbA;
      // The hours of the day a hand at work has to itself (working hours, social-reform laws step 3): those
      // with work in the wage trades gain or lose the free hours the law's day leaves, against the standard day.
      const free = cv.free && WAGE_WEIGHT[t] && p.jobs ? cv.free * Math.min(1, (p.jobs[t] || 0) / N) : 0;
      p.sol[t] = clamp(45 * fbA + 30 * feA + 25 * lux + healthCareOf(c, t) * 6 - 2 + free, 0, 100);
    }
    p.rentIn = rentNew;
    p._taxOwed = owed;
  }

  // 6. Labor market, building activity, pop growth, literacy
  for (const p of provs) {
    const c = game.countries[p.owner], E = c.econ, cv = cVals[p.owner], M = cv.model;
    const J = p.jobs;
    for (const b of p.buildings) {
      // Private owners lay off when wages eat the margin; planned, state-owned and subsidized plants stay running.
      const subOn = !!(E.subsidies && E.subsidies[b.t] && M.canSubsidize);
      const allState = !cv.ownersOk || (b.stateLvl || 0) >= b.level;
      // Where nearly all of what is taken is wages by nature (servants, labShare), wages squeeze only beyond that usual share.
      const ls = BUILDINGS[b.t].labShare, sq = ls ? (b.sq || 0) * ECON.LABOR_SHARE / ls : (b.sq || 0);
      const squeezed = !allState && !subOn && M.layoffSq < 90 && sq > M.layoffSq;
      // A trust holds part of its works back to sell dearer (firms.js, trustCap): those levels stand idle, their
      // hands laid off over the months, and the works here run no fuller than what the trust leaves working.
      const holdCap = allState || typeof trustCap !== 'function' ? 1 : trustCap(c, b);
      if (b.pva <= 0 && !subOn) b.active = Math.max(0, b.active - perStep(0.1));
      // A building squeezed by the minimum wage lets its hands go to the last, and closes a level at a time.
      else if (squeezed) b.active = Math.max(b.mw ? 0 : 0.3, b.active - perStep(0.02));
      else if (b.staff > 0.85 && (subOn || sq < 0.96) && b.active < holdCap) b.active = Math.min(holdCap, b.active + perStep(0.05));
      if (b.active > holdCap) b.active = Math.max(holdCap, b.active - perStep(0.03));
      // A worn works runs only the part of it that still stands, and lays off the hands of the rest (WEAR).
      if (b.worn > 0) b.active = Math.min(b.active, wornCap(b));
      // Months spent idle; a building idle for two years is closed.
      b.idle = b.active < 0.15 ? b.idle + TIME.STEP_MONTHS : 0;
    }
    if (!warmup) {
      p.buildings = p.buildings.filter(b => {
        if (b.idle >= 24) { b.level--; b.stateLvl = Math.min(b.stateLvl || 0, b.level); b.idle = 0; b.active = 0.3; shedWear(b, 1); }
        return b.level > 0;
      });
    }
    const room = landRoom(p, c);
    for (const t of JOB_KEYS) {
      const N = p.pops[t], want = J[t];
      if (N < want) {
        // Officials need higher education; clerks need literacy; agrarian estates throttle factory hiring.
        const lit = (POP_TYPES[t].literate ? 0.15 + 0.85 * p.lit : 1) * (t === 'officials' ? clamp(0.4 + (p.uni || 0) * 4, 0.4, 1.2) : t === 'clerks' ? clamp(0.6 + (p.sec == null ? 0.22 : p.sec) * 2, 0.6, 1.25) : 1);
        const hireMult = t === 'workers' ? M.indHireMult : 1;
        // The province's own jobless are hired first (a jobless worker takes a laborer's job, a jobless laborer a factory job).
        let gap = want - N, idleLeft = 0;
        const from = JOBLESS.FILL[t];
        if (from) for (const s of from) {
          const idle = p.pops[s] - J[s];
          if (idle <= 0 || gap <= 0) continue;
          const h = Math.min(idle, gap) * smooth(t === 'soldiers' ? JOBLESS.RECRUIT : JOBLESS.FILL_RATE) * (t === 'workers' ? hireMult : 1);
          // Those on public works (p._pw) have work: they are not among the jobless who come before the peasants.
          p.pops[s] -= h; p.pops[t] += h; gap -= h; idleLeft += Math.max(0, idle - h - ((p._pw && p._pw[s]) || 0));
        }
        // Newcomers from the land take only the openings the town's own jobless cannot fill (14m step 1: the shops
        // and carriers hire the laid-off factory hands before the peasants' sons).
        if (t !== 'soldiers') gap = Math.max(0, gap - idleLeft);
        const hire = Math.min(p.pops.peasants * 0.05, gap * (t === 'soldiers' ? smooth(JOBLESS.RECRUIT) : 0.25)) * lit * hireMult;
        p.pops.peasants -= hire; p.pops[t] += hire; gap -= hire;
        // Mobilization calls up men from the factories and work sites too (Order item 15): fewer hands at home.
        if (t === 'soldiers' && c.mobilized && gap > 0) {
          const pool = p.pops.laborers + p.pops.workers;
          const draft = Math.min(gap * smooth(JOBLESS.CALLUP), pool * smooth(JOBLESS.DRAFT));
          if (draft > 0 && pool > 0) {
            const dl = draft * p.pops.laborers / pool, dw = draft - dl;
            p.pops.laborers -= dl; p.pops.workers -= dw; p.pops.soldiers += draft;
          }
        }
      } else if (N > want) {
        if (UI_PAID[t]) {
          // 4c, step 1: the jobless stay jobless. Laid-off laborers, workers and clerks stay in their class and
          // province, living on insurance, relief and savings. They drift back to farming only where peasants
          // have room, over years; the long-term jobless lose their trade and look for laborers' work.
          // Where most of a trade has no hope of work, the jobless crowd back onto their families' land even
          // when it is full (sharing a poorer harvest): mass unemployment does not last for decades.
          const idle = Math.max(0, N - want - ((p._pw && p._pw[t]) || 0)), despair = clamp((idle / N - JOBLESS.DESPAIR[0]) / (JOBLESS.DESPAIR[1] - JOBLESS.DESPAIR[0]), 0, 1);
          const back = idle * smooth((room + despair * JOBLESS.DESPAIR[2]) / JOBLESS.LAND_MONTHS);
          const slide = t !== 'laborers' ? idle * smooth(1 / JOBLESS.SKILL_MONTHS) : 0;
          p.pops[t] -= back + slide; p.pops.peasants += back; p.pops.laborers += slide;
        } else {
          const fire = (N - want) * (t === 'soldiers' ? 0.3 : 0.06);
          p.pops[t] -= fire; p.pops.peasants += fire;
          if (t === 'soldiers') c.econ.discharged = (c.econ.discharged || 0) + fire;
        }
      }
    }
    if (!warmup) {
      const war = isAtWar(game, c.id) ? 0.0005 : 0;
      const load = typeof carryingLoadOf === 'function' ? carryingLoadOf(p, c) : 0;
      const popTechBase = techSum(c, 'popGrowth') * clamp(1 - Math.max(0, load - 0.6) / 0.6, 0, 1);
      for (const t of POP_KEYS) {
        const fb = p.fb ? (p.fb[t] === undefined ? 1 : p.fb[t]) : 1;
        // The demographic transition: births fall with living standards, literacy, and land scarcity (society.js).
        p.pops[t] *= 1 + (naturalGrowth(p, fb, c, load, t).net - war + popTechBase * fb);
        // A class emptied by the moves above can end a rounding error below zero (a new colony's few workers).
        if (p.pops[t] < 0) p.pops[t] = 0;
      }
      // Literacy from the children the schools teach, as they grow up (faith.js); the old budget formula only
      // until a province's schools are counted.
      const schooled = p.sch && p.sch.q != null && typeof schoolLiteracy === 'function';
      const litT = literacyTarget(c, schooled ? schoolLiteracy(c, p) : 0.05 + c.policy.education * 0.08 + c.econ.tech * 0.08 + techSum(c, 'literacy'), p);
      p.lit += (litT - p.lit) * (schooled ? 1 / SCHOOLS.LIT_MONTHS : 0.008);
    }
    p.pop = POP_KEYS.reduce((s, t) => s + p.pops[t], 0);
  }

  // 7. Investment & construction
  for (const c of alive) {
    const E = c.econ;
    // High real interest rates make owners hold back; cheap money draws investment out.
    const realRate = (E.rate == null ? 0.04 : E.rate) - (E.piE ? moneyAnnual(E, E.piE) : 0);
    if (ownersAllowed(c)) {
      const inflow = perStep((E.privateSavings + (E.coopSavings || 0)) * clamp(1 - (realRate - 0.02) * 4, 0.6, 1.3));
      // The named firms keep part of their owners' savings as retained earnings (firms.js).
      E.investPool += inflow - (!warmup && typeof firmsRetain === 'function' ? firmsRetain(game, c, inflow) : 0);
    }
    if (!warmup) {
      runConstruction(game, c);
      runRetools(game, c);
      if (typeof runLines === 'function') runLines(game, c);
      // The player's queued orders come before the ministries' own choices.
      if (E.queue && E.queue.length) runQueue(game, c);
      // Buildings wear; owners mend what pays as well as a new works would, before they retool or build (WEAR).
      wearBuildings(game, c);
      // Owners retool to the method that pays best (14j) before they look at new works.
      adoptMethods(game, c);
      invest(game, c, 'private');
      // The ministries build a railway or a port when it pays as well as a factory (infra.js), then factories.
      if ((c.id !== game.player || E.autoInvest || E.linePoint != null) && typeof investLines === 'function') investLines(game, c);
      if (c.id !== game.player || E.autoInvest) invest(game, c, 'state');
      // What no new works wanted mends what still repays its cost with interest (WEAR).
      mendBuildings(game, c, false);
      if (c.id !== game.player) aiEconLevers(game, c);
    }
    // Capital that finds no use at home looks abroad; what is lent leaves (payments.js).
    E.capitalOffer = Math.max(0, E.investPool) * smooth(0.005);
    if (typeof tickPayments !== 'function') E.investPool *= decay(0.995);
  }

  // 8. National statistics
  // The care the people bought for themselves (14m step 2, stateservices.js).
  if (typeof careTallyStart === 'function') for (const c of alive) careTallyStart(c.econ);
  for (const p of provs) {
    const E = game.countries[p.owner].econ;
    if (E._careP) careTallyAt(E, p);
    for (const t of POP_KEYS) {
      const N = p.pops[t];
      E.popType[t] += N;
      E.solType[t] += p.sol[t] * N;
      E.incType[t] += p.inc[t] * N;
      if (t !== 'peasants') E.unempType[t] += Math.max(0, N - p.jobs[t] - ((p._pw && p._pw[t]) || 0));
    }
    E.litSum = (E.litSum || 0) + p.lit * p.pop;
  }
  for (const c of alive) {
    const E = c.econ;
    let tot = 0, solSum = 0, jobPop = 0, unemp = 0, ie = 0, ia = 0, iw = 0;
    const st = { lower: [0, 0], middle: [0, 0], upper: [0, 0] };
    for (const t of POP_KEYS) {
      const N = E.popType[t];
      tot += N;
      if (N > 0) { E.solType[t] /= N; E.incType[t] /= N; }
      solSum += E.solType[t] * N;
      const s = POP_TYPES[t].strata;
      st[s][0] += E.solType[t] * N; st[s][1] += N;
      if (t !== 'peasants') { jobPop += N; unemp += E.unempType[t]; }
      // Political weight: richer classes count for more; misery radicalizes.
      const sol = E.solType[t];
      const w = N * STRATA_WEIGHT[s];
      const misery = Math.max(0, 45 - sol) / 45;
      ie += w * (POP_TYPES[t].econ - misery * 0.4);
      ia += w * (POP_TYPES[t].auth + misery * 0.3);
      iw += w;
    }
    E.literacy = tot > 0 ? (E.litSum || 0) / tot : 0;
    E.litSum = 0;
    E.popIdeo = iw > 0 ? { econ: clamp(ie / iw - E.literacy * 0.1, -1, 1), auth: clamp(ia / iw - E.literacy * 0.35, -1, 1) } : { econ: 0, auth: 0 };
    E.avgSol = tot > 0 ? solSum / tot : 0;
    // Contentment: standard of living measured against what each class expects.
    let cs = 0;
    for (const t of POP_KEYS) cs += (E.solType[t] - SOL_EXPECT[POP_TYPES[t].strata]) * E.popType[t];
    E.contentment = tot > 0 ? cs / tot : 0;
    for (const s in st) E.strataSol[s] = st[s][1] > 0 ? st[s][0] / st[s][1] : 0;
    E.unemployment = jobPop > 0 ? unemp / jobPop : 0;
    // The share of those at work (peasants on their own land included) who work in services (14m step 1).
    E.serviceJobs = E._svcHeads || 0; E._svcHeads = 0;
    E.serviceShare = tot > 0 ? E.serviceJobs / Math.max(1, tot - unemp) : 0;
    E.gdpM = Math.max(1, E.gdpNew);
    E.prevGdpRealM = E.gdpRealM || E.gdpRealNew;
    E.gdpRealM = Math.max(1, E.gdpRealNew);
    E.gdpAnnual = yearlyOf(E.gdpM) / 1e6;
    E.taxBase = E.taxGross / 1e6;
    E.taxByM = { lower: E.taxBy.lower / 1e6, middle: E.taxBy.middle / 1e6, upper: E.taxBy.upper / 1e6 };
    E.taxProgUsed = c.policy.taxProgression || 0;
    E.landBase = E.landGross / 1e6; E.exciseBase = E.exciseGross / 1e6;
    E.stateProfit = E.stateProfitK / 1e6;
    E.subsidyCost = (E.subsidyK || 0) / 1e6;
    // The arms the market delivered go into the arsenal; the army's stocks wear and are fired off in practice.
    settleArsenal(game, c, warmup);
    if (E._careP) careTallyEnd(c);
  }
}

// Shares a market's sales among the sellers ([id, goods to spare, price advantage]): each sells in proportion to
// what it has to spare times its price advantage, never more than it has; what a seller cannot supply goes to the
// others. Returns { id: share of its goods to spare that it sells }.
function exportShares(sellers, traded) {
  const out = {};
  let left = traded, open = sellers.filter(s => s[1] > 0);
  for (let pass = 0; pass < 20 && open.length && left > 0; pass++) {
    let wsum = 0;
    for (const s of open) wsum += s[1] * s[2];
    const k = left / Math.max(1e-12, wsum), full = open.filter(s => k * s[2] >= 1);
    if (!full.length) { for (const s of open) out[s[0]] = k * s[2]; return out; }
    for (const s of full) { out[s[0]] = 1; left -= s[1]; }
    open = open.filter(s => k * s[2] < 1);
  }
  return out;
}

function clearMarkets(game, alive) {
  const W = game.worldMarket || (game.worldMarket = { prices: {}, S: {}, D: {}, traded: {} });
  // Economic blocs: each is a shared market that clears before the world market.
  const blocs = (game.blocs || []).filter(b => BLOC_TYPES[b.type].economic);
  const blocOf = {};
  const blocMembers = new Array(blocs.length);
  for (let bi = 0; bi < blocs.length; bi++) {
    const b = blocs[bi];
    b.prices = b.prices || {};
    for (const m of b.members) blocOf[m] = b;
    blocMembers[bi] = b.members.map(id => game.countries[id]).filter(c => c.alive);
  }
  for (const c of game.countries) {
    if (!c.alive && c.econ) {
      for (const k of ['exports', 'imports', 'blocEx', 'blocIm']) if (c.econ[k]) for (const g of GOOD_KEYS) c.econ[k][g] = 0;
      c.econ.tradeBalance = 0;
    }
  }
  const hasFxW = typeof fxWeights === 'function';
  const nc = game.countries.length;
  const fxWE = new Float64Array(nc), fxWI = new Float64Array(nc), fxExpPow = new Float64Array(nc);
  const tariffOf = new Float64Array(nc), fxPOf = new Float64Array(nc), sqKeep = new Float64Array(nc);
  const pSpeed = smooth(ECON.PRICE_SPEED), pKeep = 1 - pSpeed, s03 = smooth(0.3);
  for (const c of alive) {
    const E = c.econ, id = c.id;
    E.tariffK = 0; E.wantK = 0; E.blocEx = E.blocEx || zeroGoods(); E.blocIm = E.blocIm || zeroGoods(); E._cut = null;
    const fw = hasFxW ? fxWeights(c) : [1, 1];
    fxWE[id] = fw[0]; fxWI[id] = fw[1];
    fxExpPow[id] = Math.pow(fw[0], ECON.EXPORT_PRICE);
    tariffOf[id] = effectiveTariff(game, c);
    fxPOf[id] = Math.sqrt(E.fxRel || E.fx || 1);
    sqKeep[id] = 1 - (E.importSqueeze || 0);
  }
  // [embargo.js hook] Who may not (or would rather) trade with whom: wars, embargoes, blockades, trade agreements.
  const X = typeof tradeAccess === 'function' ? tradeAccess(game) : null;
  // [freight hook, 14o step 2] Carriage between every pair of markets this week, at the carriers' prices (freight.js).
  const FX = typeof freightBegin === 'function' ? freightBegin(game, alive) : null;
  const accRArr = new Float64Array(nc), dealShArr = new Float64Array(nc);
  for (let gi = 0; gi < GOOD_KEYS.length; gi++) {
    const g = GOOD_KEYS[gi];
    const base = GOODS[g].base;
    // Services clear at home (14m step 1): no trade, the price set by what is offered and wanted here.
    if (LOCAL_GOODS[g]) { clearLocalGood(game, alive, g, W, pSpeed, pKeep, s03); continue; }
    const res = new Array(nc); // remaining surplus/shortage after bloc trade
    for (const c of alive) res[c.id] = { S: c.econ.S[g], D: c.econ.D[g], exB: 0, imB: 0, imBWant: 0 };
    const blocPairs = X ? new Array(blocs.length).fill(null) : null;
    // Goods a nation cannot buy abroad at all, in a bloc or outside it (E.cutOff, the whole-good form: the
    // power-and-fuel probe uses it). Embargoes, wars and blockades between named nations go pair by pair (embargo.js).
    for (let bi = 0; bi < blocs.length; bi++) {
      const b = blocs[bi], ms = blocMembers[bi];
      const tb = BLOC_TYPES[b.type].openness;
      let ex = 0, need = 0, SS = 0, DD = 0;
      // The exchange rate shifts trade inside a bloc too (payments.js). Export bans keep supply home.
      for (const c of ms) {
        const id = c.id, r = res[id], wE = fxWE[id], wI = fxWI[id], banned = !!(c.econ.exportBans && c.econ.exportBans[g]);
        const op = c.econ.cutOff && c.econ.cutOff[g] ? 0 : 1;
        SS += r.S; DD += r.D;
        if (r.S > r.D) { if (!banned) ex += (r.S - r.D) * Math.min(1, tb * wE); }
        else need += (r.D - r.S) * Math.min(1, tb * wI) * sqKeep[id] * op;
      }
      const traded = Math.min(ex, need);
      const rE = ex > 0 ? traded / ex : 0, rI = need > 0 ? traded / need : 0;
      // [embargo.js hook] Wars, embargoes or blockades among the members: the bloc's goods shared out pair by pair.
      let A = null;
      if (X && accessTouches(X, g, b.members)) {
        const sel = [], buy = [];
        for (const c of ms) {
          const id = c.id, r = res[id], banned = !!(c.econ.exportBans && c.econ.exportBans[g]), op = c.econ.cutOff && c.econ.cutOff[g] ? 0 : 1;
          if (r.S > r.D) { if (!banned) sel.push([id, (r.S - r.D) * Math.min(1, tb * fxWE[id]), 1]); }
          else if (r.D > r.S) buy.push([id, (r.D - r.S) * Math.min(1, tb * fxWI[id]) * sqKeep[id] * op, 0]);
        }
        A = tradeAllocate(X, g, sel, buy, false, FX, gi, (b.prices && b.prices[g]) || base);
        notePairs(game, 'bloc', gi, A.pairs);
        blocPairs[bi] = A.pairs;
      }
      const bpT = base * clamp(Math.pow((DD + 1e-6) / (SS + 1e-6), ECON.ELASTICITY), ECON.PRICE_MIN, ECON.PRICE_MAX);
      b.prices[g] = (b.prices[g] || base) * pKeep + bpT * pSpeed;
      for (const c of ms) {
        const id = c.id, r = res[id], wE = fxWE[id], wI = fxWI[id], banned = !!(c.econ.exportBans && c.econ.exportBans[g]);
        const op = c.econ.cutOff && c.econ.cutOff[g] ? 0 : 1;
        if (A) {
          const nd = r.D > r.S ? (r.D - r.S) * Math.min(1, tb * wI) * op : 0, q = A.got.get(id) || 0, sq = sqKeep[id];
          r.exB = A.sold.get(id) || 0; r.imB = q; r.imBWant = nd * sq > 0 ? q / sq : 0;
          continue;
        }
        r.exB = !banned && r.S > r.D ? (r.S - r.D) * Math.min(1, tb * wE) * rE : 0;
        r.imB = r.D > r.S ? (r.D - r.S) * Math.min(1, tb * wI) * rI * sqKeep[id] * op : 0;
        // What it would have bought from the bloc had it the foreign currency (payments.js caps imports by it).
        r.imBWant = r.D > r.S ? (r.D - r.S) * Math.min(1, tb * wI) * rI * op : 0;
      }
    }
    let exportable = 0, need = 0, SS = 0, DD = 0;
    const sellers = [], buyers = [];
    for (const c of alive) {
      const E = c.econ, id = c.id, r = res[id], banned = !!(E.exportBans && E.exportBans[g]);
      const S = r.S - r.exB, D = r.D - r.imB;
      SS += E.S[g]; DD += E.D[g];
      // A nation out of foreign currency can only buy what it can pay for (payments.js).
      const wE = fxWE[id], wI = fxWI[id], op = E.cutOff && E.cutOff[g] ? 0 : 1;
      // A strong currency buys more abroad, but never more than the nation lacks.
      if (S > D) { if (!banned) { const cap = (S - D) * Math.min(1, (E.tauX ?? E.tau) * wE); exportable += cap; sellers.push([id, cap, fxExpPow[id]]); } }
      else { const w = (D - S) * Math.min(1, E.tau * wI) * sqKeep[id] * op; need += w; buyers.push([id, w]); }
    }
    // [freight hook, 14o step 2] Carriage on the price leaves less wanted abroad, and sellers far from every buyer
    // sell less; no way at all, no trade (freight.js, freightWeigh).
    if (FX) ({ need, exportable } = freightWeigh(FX, gi, sellers, buyers, W.prices[g] || base));
    let traded = Math.min(exportable, need);
    const rI = need > 0 ? traded / need : 0;
    // Who sells, when the world wants less than is offered: buyers go first to the cheaper seller, a nation whose
    // currency is weak, as far as it has goods to spare (the arrears trap, direction 1: exports answer prices).
    // [embargo.js hook] Where wars, embargoes, blockades or agreements touch the good, buyer by buyer instead.
    let A = null, sold;
    if (X && accessTouches(X, g)) {
      const buy = buyers.map(b => [b[0], b[1], tariffOf[b[0]]]);
      A = tradeAllocate(X, g, sellers, buy, true, FX, gi, W.prices[g] || base);
      notePairs(game, 'world', gi, A.pairs);
      sold = {};
      traded = 0;
      for (const s of sellers) sold[s[0]] = s[1] > 0 ? (A.sold.get(s[0]) || 0) / s[1] : 0;
      for (const q of A.got.values()) traded += q;
    } else sold = exportShares(sellers, traded);
    const wpT = base * clamp(Math.pow((DD + 1e-6) / (SS + 1e-6), ECON.ELASTICITY), ECON.PRICE_MIN, ECON.PRICE_MAX);
    const wp = W.prices[g] = (W.prices[g] || base) * pKeep + wpT * pSpeed;
    W.S[g] = SS; W.D[g] = DD; W.traded[g] = traded;
    for (const c of alive) {
      const E = c.econ, id = c.id, r = res[id], banned = !!(E.exportBans && E.exportBans[g]);
      const S2 = r.S - r.exB, D2 = r.D - r.imB;
      const wE = fxWE[id], wI = fxWI[id], op = E.cutOff && E.cutOff[g] ? 0 : 1;
      const ex = !banned && S2 > D2 ? (S2 - D2) * Math.min(1, (E.tauX ?? E.tau) * wE) * (sold[id] || 0) : 0;
      const kp = FX ? FX.keep[id] : 1;
      // [embargo.js hook] This buyer's own share of its want (rIb) when the pool was shared out pair by pair, and
      // how much of what the open world would have sold it the cuts leave (accR: its price leans on its own scarcity).
      let rIb = rI, accR = 1, dealSh = 0;
      if (A && D2 > S2) {
        const nd = (D2 - S2) * Math.min(1, E.tau * wI) * sqKeep[id] * op * kp, q = A.got.get(id) || 0;
        rIb = nd > 0 ? q / nd : rI * (A.reach.get(id) == null ? 1 : A.reach.get(id));
        accR = rI > 0 ? clamp(rIb / rI, 0, 1) : 1;
        dealSh = q > 0 ? (A.deal.get(id) || 0) / q : 0;
        if (accR < 0.995 && (X.all.has(id) || X.block.has(id) || (X.good[g] && X.good[g].has(id)))) (E._cut || (E._cut = {}))[g] = +(1 - accR).toFixed(4);
      }
      accRArr[id] = accR; dealShArr[id] = dealSh;
      const im = D2 > S2 ? (D2 - S2) * Math.min(1, E.tau * wI) * rIb * sqKeep[id] * op * kp : 0;
      // The imports it wants, before the foreign-currency cap (payments.js).
      E.wantK += ((D2 > S2 ? (D2 - S2) * Math.min(1, E.tau * wI) * rIb * op * kp : 0) + (r.imBWant || 0)) * wp;
      E.exports[g] = ex + r.exB; E.imports[g] = im + r.imB;
      E.blocEx[g] = r.exB; E.blocIm[g] = r.imB;
    }
    // [freight hook, 14o step 2] Who sells to whom, the carriage each buyer pays, the days its goods travel.
    if (FX) freightAllocate(FX, g, gi, alive, res, blocs, wp, A ? A.pairs : null, blocPairs);
    for (const c of alive) {
      const E = c.econ, id = c.id, r = res[id], S = E.S[g], D = E.D[g], op = E.cutOff && E.cutOff[g] ? 0 : 1;
      const ex = E.exports[g] - r.exB, im = E.imports[g] - r.imB;
      const accR = accRArr[id], dealSh = dealShArr[id];
      // Goods bought abroad arrive after their days on the way; until then they are in transit (freight.js).
      // Selling all it makes leaves nothing (S - exports can round to -1e-17; against a near-zero demand that was
      // a fulfillment of -6e13).
      const avail = Math.max(0, S - r.exB - ex + (FX ? freightArrive(FX, c, g, im + r.imB) : r.imB + im));
      E.fulfill[g] = D > 0 ? Math.min(1, avail / D) : 1;
      // Firms hold a few months of inputs in stock, so a short month dents output gradually.
      E.fulfillS = E.fulfillS || {};
      E.fulfillS[g] = E.fulfillS[g] == null ? E.fulfill[g] : E.fulfillS[g] + (E.fulfill[g] - E.fulfillS[g]) * s03;
      let localT;
      if (D <= 0 && S <= 0) localT = base;
      else if (avail <= 0) localT = base * ECON.PRICE_MAX;
      else localT = base * clamp(Math.pow((D + 1e-6) / avail, ECON.ELASTICITY), ECON.PRICE_MIN, ECON.PRICE_MAX);
      // A trade agreement halves the tariff on what comes from the partner, a treaty's open ports waive it (embargo.js:
      // dealSh is the share of this good's imports bought from such partners, weighed by the share of tariff waived).
      const tariff = dealSh > 0 ? tariffOf[id] * (1 - dealSh) : tariffOf[id];
      // Imports cost more at home when the currency is weak, though only part of the fall reaches prices (payments.js).
      const fxP = fxPOf[id];
      // [freight hook, 14o step 2] The buyer pays the world (or bloc) price plus the carriage on its lanes.
      const [Lw, Lb] = FX ? freightLanded(FX, c, g, wp) : [0, 0];
      const wpEff = (wp + Lw) * (im > 0 ? 1 + tariff : 1) / fxP;
      const b = blocOf[id];
      // A nation cut off from a good abroad pays what its own scarcity makes it worth, not the world's price.
      const tb = b && op ? BLOC_TYPES[b.type].openness * 0.6 : 0;
      const tw = op ? Math.min(E.tau, 0.9 - tb) * accR : 0;
      const target = Math.exp((1 - tw - tb) * Math.log(localT) + tw * Math.log(wpEff) + (b ? tb * Math.log(b.prices[g] + Lb) : 0));
      // Price controls (4c step 7): the free price is followed underneath; above the fixed price, the shops sell at
      // the fixed price and the black market at the free one plus its premium.
      const pf = ((E.pFree && E.pFree[g]) || E.prices[g]) * pKeep + target * pSpeed;
      const cap = priceCapOf(c, g);
      if (cap > 0 && pf > cap) {
        const bm = blackShare(c, pf / cap - 1), pb = pf * (1 + PRICE_CTRL.BM_PREMIUM);
        (E.pFree || (E.pFree = {}))[g] = pf;
        (E.black || (E.black = {}))[g] = { price: pb, share: bm };
        E.prices[g] = cap * (1 - bm) + pb * bm;
      } else {
        E.prices[g] = pf;
        if (E.pFree && E.pFree[g] != null) delete E.pFree[g];
        if (E.black && E.black[g]) delete E.black[g];
      }
      // Producers sell exports at the bloc or world price.
      const bp = b ? b.prices[g] : wp;
      E.pprod[g] = S > 0 ? ((S - ex - r.exB) * E.prices[g] + ex * wp / fxP + r.exB * bp) / S : E.prices[g];
      E.tariffK += im * wp * tariff;
    }
  }
  for (const c of alive) {
    const E = c.econ;
    E.tariffRev = E.tariffK / 1e6;
    // The trade balance at world prices, a monthly rate, as the market left it this week.
    let tb = 0;
    for (const g of GOOD_KEYS) tb += (E.exports[g] - E.imports[g]) * W.prices[g];
    E.tradeBalance = tb / 1e6;
    E.importWant = E.wantK / 1e6;
  }
  // [freight hook, 14o step 2] Carriage settles: paid abroad, earned, the carriers' purchases booked (freight.js).
  if (FX) freightClose(FX, game, alive);
}

// A good that is not traded abroad (the services, 14m step 1): each nation's market clears on its own.
function clearLocalGood(game, alive, g, W, pSpeed, pKeep, s03) {
  if (pSpeed == null) { pSpeed = smooth(ECON.PRICE_SPEED); pKeep = 1 - pSpeed; s03 = smooth(0.3); }
  const base = GOODS[g].base;
  let SS = 0, DD = 0, ps = 0, pw = 0;
  for (const c of alive) {
    const E = c.econ, S = E.S[g], D = E.D[g];
    SS += S; DD += D;
    E.exports[g] = 0; E.imports[g] = 0; E.blocEx[g] = 0; E.blocIm[g] = 0;
    E.fulfill[g] = D > 0 ? Math.min(1, S / D) : 1;
    E.fulfillS = E.fulfillS || {};
    E.fulfillS[g] = E.fulfillS[g] == null ? E.fulfill[g] : E.fulfillS[g] + (E.fulfill[g] - E.fulfillS[g]) * s03;
    // Power is made to the load, so what is offered is what the stations could send out (E.powCap): stations
    // standing part idle sell cheaper, and a load beyond them makes power dear.
    // Works that would fit motors if a station could supply them (E.powWant) bid for it too: where they wait
    // and no station stands, power is worth a great deal to whoever builds one.
    const Sp = g === 'power' && E.powCap > S ? E.powCap : S, Dp = g === 'power' ? D + (E.powWant || 0) : D;
    const target = Dp <= 0 && Sp <= 0 ? base : Sp <= 0 ? base * ECON.PRICE_MAX : base * clamp(Math.pow((Dp + 1e-6) / Sp, ECON.ELASTICITY), ECON.PRICE_MIN, ECON.PRICE_MAX);
    const pf = ((E.pFree && E.pFree[g]) || E.prices[g]) * pKeep + target * pSpeed;
    const cap = priceCapOf(c, g);
    if (cap > 0 && pf > cap) {
      const bm = blackShare(c, pf / cap - 1), pb = pf * (1 + PRICE_CTRL.BM_PREMIUM);
      (E.pFree || (E.pFree = {}))[g] = pf;
      (E.black || (E.black = {}))[g] = { price: pb, share: bm };
      E.prices[g] = cap * (1 - bm) + pb * bm;
    } else {
      E.prices[g] = pf;
      if (E.pFree && E.pFree[g] != null) delete E.pFree[g];
      if (E.black && E.black[g]) delete E.black[g];
    }
    E.pprod[g] = E.prices[g];
    ps += E.prices[g] * D; pw += D;
  }
  // The world's price of a service is only a yardstick: what it costs on average where it is bought.
  W.prices[g] = pw > 0 ? ps / pw : base; W.S[g] = SS; W.D[g] = DD; W.traded[g] = 0;
}

function absorbTradeAccounts(to, from) {
  if (!from || !from.econ) return;
  const FE = from.econ, TE = to && to.alive && to.econ ? to.econ : null;
  for (const k of ['exports', 'imports', 'blocEx', 'blocIm']) {
    if (!FE[k]) continue;
    if (TE && !TE[k]) TE[k] = zeroGoods();
    const isEx = k === 'exports' || k === 'blocEx';
    for (const g of GOOD_KEYS) {
      if (isEx && TE && TE.exportBans && TE.exportBans[g]) continue;
      const v = FE[k][g] || 0;
      if (v) { if (TE) TE[k][g] = (TE[k][g] || 0) + v; FE[k][g] = 0; }
    }
  }
  if (TE) {
    for (const [ek, ik] of [['exports', 'imports'], ['blocEx', 'blocIm']]) {
      if (!TE[ek] || !TE[ik]) continue;
      for (const g of GOOD_KEYS) {
        const d = Math.min(TE[ek][g] || 0, TE[ik][g] || 0);
        if (d > 0) { TE[ek][g] -= d; TE[ik][g] -= d; }
      }
    }
  }
  if (isFinite(FE.tradeBalance) && FE.tradeBalance) {
    if (TE) TE.tradeBalance = (TE.tradeBalance || 0) + FE.tradeBalance;
    FE.tradeBalance = 0;
  }
}

// ------------------------------------------------------------------ investment

function buildingProspects(game, c) {
  const E = c.econ;
  const provs = c._provs || provincesOf(game, c.id);
  let bestAny = null, bestAnyW = -1, bestTown = null, bestTownW = -1;
  const resBest = {}, resBestW = {};
  for (let i = 0; i < provs.length; i++) {
    const p = provs[i];
    // Investors prefer provinces a railway or a port connects (infra.js).
    const link = 1 + 0.3 * (p.rail || 0) + 0.15 * (p.port || 0);
    const w = p.pops.peasants * (p.designation === 'sez' ? 3 : 1) * link;
    if (w > bestAnyW) { bestAnyW = w; bestAny = p; }
    // Shops, banks and practices open where their customers live: in the towns, among those with an income to spend.
    const tw = (p.pop - p.pops.peasants) * link;
    if (tw > bestTownW && p.pops.peasants > 1500) { bestTownW = tw; bestTown = p; }
    if (p.res) {
      let used = null;
      for (const r in p.res) {
        if (resBestW[r] != null && w <= resBestW[r]) continue;
        if (!used) {
          used = {};
          const bs = p.buildings;
          for (let bi = 0; bi < bs.length; bi++) {
            const br = BUILDINGS[bs[bi].t].res;
            if (br) used[br] = (used[br] || 0) + bs[bi].level;
          }
        }
        if ((p.res[r] || 0) - (used[r] || 0) > 0) {
          resBestW[r] = w; resBest[r] = p;
        }
      }
    }
  }
  const out = new Array(BUILDING_KEYS.length);
  // Services under construction (14m step 1): a bank going up will take customers too.
  const building = {};
  for (const pr of E.projects) if (BUILDINGS[pr.t].kind === 'Services') building[pr.t] = (building[pr.t] || 0) + 1;
  const matIdx = buildMatIndex(c);
  for (let i = 0; i < BUILDING_KEYS.length; i++) {
    const t = BUILDING_KEYS[i], def = BUILDINGS[t];
    out[i] = prospectOf(c, t, def.res ? (resBest[def.res] || null) : def.kind === 'Services' ? (bestTown || bestAny) : bestAny, building[t] || 0, matIdx);
  }
  return out;
}

// What one more level of a building would earn its owners where investors would put it (buildingProspects; `going`:
// how many of its kind are already going up, which a service counts against its customers).
function prospectOf(c, t, prov, going, knownMat) {
  const E = c.econ, P = E.prices, PP = E.pprod, prod = E.prod, def = BUILDINGS[t];
  let rev = 0, cost = 0;
  // A new works is fitted with the best method its owners can use (14j); a new level of a works already
  // there takes that works' method. Machines cost RETOOL.COST more than a hand works.
  const rec = def.methods[levelMethod(c, prov, t)];
  // Orders that go unfilled draw investors (the price is expected to hold, and buyers queue), and inputs the
  // market cannot supply count as dearer than their price: a tool works where steel is short pays less (14j).
  // A boost (fertilizer, explosives, 14l) adds output as far as it can be had, and is bought only so far.
  const fm = E.fulfillS || E.fulfill, ful = E.fulfill;
  const ins = inputsOf(E, rec.key), bk = boostOf(ins, ful, def.kind);
  // A power station sells to the load there is and the load that waits for it (14j step 3): the power drawn
  // now and the power works would draw if they could fit motors (E.powWant), against what the stations
  // standing and going up can send out, and this one more. It burns only for what it would sell.
  // Investors reckon the price power will fetch once the stations going up are running (the market's own rule,
  // clearLocalGood), not today's: a shortage that a dozen stations under way will end does not draw a dozen more.
  let load = 1, powP = 0;
  if (def.power) {
    let cap = (E.powCap || 0) + ((going || 0) + 1) * rec.out.power * prod;
    for (const pr of E.projects) if (BUILDINGS[pr.t].power) cap += BUILDINGS[pr.t].out.power * prod;
    const want = (E.D.power || 0) + (E.powWant || 0), cp = priceCapOf(c, 'power');
    load = Math.min(1, want / Math.max(1e-9, cap));
    powP = GOODS.power.base * clamp(Math.pow((want + 1e-6) / Math.max(1e-9, cap), ECON.ELASTICITY), ECON.PRICE_MIN, ECON.PRICE_MAX);
    if (cp > 0) powP = Math.min(powP, cp);
  }
  const outList = rec._outList;
  for (let oi = 0; oi < outList.length; oi++) {
    const g = outList[oi][0], q = outList[oi][1];
    if (def.power) rev += q * powP * load;
    // A service sells only to the customers there are: where shops stand half empty, a new one would too; and it
    // counts the shops already going up and its own counter, so a town short of banks does not get ten at once.
    else if (LOCAL_GOODS[g]) {
      const more = (going + 1) * q * prod;
      rev += q * PP[g] * bk * Math.min(E._invCf && E._invCf[g] != null ? E._invCf[g] : 1, E.D[g] > 0 ? E.D[g] / Math.max(1e-9, E.S[g] + more) : 0);
    }
    // Investors read the stockrooms: where unsold goods pile up and output is cut, a new plant would sell less.
    else rev += q * PP[g] * invCutOf(E, g) * bk * Math.sqrt(1 / Math.max(0.4, Math.min(1, fm[g] ?? ful[g] ?? 1)));
  }
  // What a works can do without (carriage; a service's own inputs) is not counted dearer when short.
  // Far from the market, carriage costs more (13f step 2): investors see it in the province they weigh.
  const haul = prov && typeof haulFactor === 'function' ? haulFactor(prov) : 1;
  const isSvc = def.kind === 'Services';
  for (const g in ins) cost += ins[g] * P[g] * load * (g === 'transport' ? haul : 1) * (boostAt(def.kind, g) ? (ful[g] ?? 1) : SOFT_GOODS[g] || isSvc ? 1 : 1 / Math.max(0.25, Math.min(1, fm[g] ?? ful[g] ?? 1)));
  const va = (rev - cost) * prod * (prov && typeof infraFactor === 'function' ? infraFactor(prov, def) : 1);
  const price = constructionCost(c, t, false, knownMat) * (prov && prov.designation === 'sez' ? DESIGNATIONS.sez.buildCost : 1) * methodCostFactor(rec.i);
  const g0 = def._g0;
  // What the owners keep: value added less the going wage of the hands it would hire (the labor market).
  const wageBill = E.wageW > 0 ? E.wageW * rec._wageHeads * hoursHands(c) : va * (def.labShare || ECON.LABOR_SHARE);
  const own = va - wageBill;
  return { t, m: rec.i, prov, va, cost: price, roi: yearlyOf(va) / price, ownRoi: yearlyOf(own) / price, scarcity: P[g0] / GOODS[g0].base, going, reason: prov ? null : def.res ? `No free ${RES_INFO[def.res].toLowerCase()}` : 'No province' };
}

// ------------------------------------------------------------------ production methods (14j)

// Retooling a works to another method: owners pay COST of a new works per level (it is construction: steel,
// timber and tools), at least MONTHS long, and keep working the old way meanwhile. They pay as their savings
// allow: each month up to SHARE of the fund that pays (private capital or the state's) goes to the works being
// retooled, so a large works takes longer. They retool when the owners' return per level rises by at least
// GAIN of today's and the cost comes back within PAYBACK years; a nation starts at most PER_MONTH retoolings
// a month and has at most AT_ONCE under way, so methods spread over years.
// What the owners' savings cannot pay, they borrow: banks lend for retooling up to LOAN of a month's output a
// month (less in a banking crisis or when bank capital is thin), and the loan joins private debt (credit.js),
// repaid with interest out of owners' profits like any other.
// Machines wear (14j): the tools a machine works buys are its spare parts. Each month the share of them the
// market cannot supply leaves machines broken (BREAK at none supplied), and the parts it gets mend the broken
// (REPAIR of the broken a month at full supply). Broken machines make nothing; a works whose machines are
// past SCRAP broken goes back to hand work, and its owners must pay to retool again. Machines wear over
// years, not months: faster rates (5% and 10%) made a tools shortage a boom and bust in output.
const MACHINE_WEAR = { BREAK: 0.02, REPAIR: 0.04, SCRAP: 0.9 };
// The share of a works' machines broken in the long run at a share f of its spare parts supplied.
function wearAt(f) { const b = MACHINE_WEAR.BREAK * (1 - f), r = MACHINE_WEAR.REPAIR * f; return b + r > 0 ? b / (b + r) : 0; }
// Changing only what drives the same machines (steam engines for oil engines or for electric motors, 14j
// step 3) costs DRIVE of a new works per level: the engines and the wiring, not the line.
const RETOOL = { COST: 0.25, DRIVE: 0.1, MONTHS: 6, GAIN: 0.1, PAYBACK: 8, PER_MONTH: 6, AT_ONCE: 20, SHARE: 0.5, LOAN: 0.01 };
function retoolRate(from, to) { return from && to && from.mach && from.mach === to.mach ? RETOOL.DRIVE : RETOOL.COST; }
let _ALL_FILLED = null;
function methodOpen(c, m) { const has = id => !id || (typeof hasTech === 'function' && hasTech(c, id)); return has(m.tech) && has(m.tech2); }
// Power a nation's stations could still send out to new customers (14j step 3): what they can make and what
// the stations going up will, less what is drawn now and what works already fitting motors will draw.
function powerSpare(game, c) {
  const E = c.econ, prod = E.prod || 1;
  let s = (E.powCap || 0) - ((E.D && E.D.power) || 0);
  for (const pr of E.projects) if (BUILDINGS[pr.t].power) s += BUILDINGS[pr.t].out.power * prod;
  for (const r of E.retools || []) {
    const to = BUILDINGS[r.t].methods[r.m];
    if (!to || !to.in.power) continue;
    const p = game.world.provinces[r.prov], b = p && p.buildings.find(x => x.t === r.t);
    if (b && !recipeOf(b).in.power) s -= to.in.power * b.level * prod;
  }
  return s;
}
// Homes wired to the mains (wave 2 brief 12): once Electrification is known, the electricity companies wire a
// nation's homes street by street, at most HOME_POWER.WIRE of them a year, and only as far as the stations
// standing have power to spare for them after the works (spare: what powerSpare leaves once the works fitting
// motors this month are counted). E.homeWired is the share wired; a wired home stays wired, and when the
// stations cannot carry the load it goes dark with the rest (the market rations power, clearLocalGood).
// Returns the power the homes waiting to be wired within the year would draw beyond what the stations standing
// and going up could give them: customers for a new station (E.powWant). Also tells the player of blackouts.
function wireHomes(game, c, spare) {
  const E = c.econ;
  blackouts(game, c);
  if (!(typeof hasTech === 'function' && hasTech(c, 'electrification'))) return 0;
  const w = E.homeWired || 0, a = E.homeAppl || 0, gr = NEEDS.luxury.find(x => x.grid);
  // What every comfort-buying home would draw on the mains with light alone, and the power to spare now.
  const light = (E._dL || 0) * gr.q;
  if (!(light > 0)) return 0;
  let now = Math.max(0, Math.min(spare, (E.powCap || 0) - ((E.D && E.D.power) || 0)));
  // More homes wired, as far as the power allows: each draws light, and appliances where the wired homes have them.
  const per = light * homeAppliances(c), room = Math.min(1 - w, perYear(HOME_POWER.WIRE));
  const add = per > 0 ? Math.min(room, now / per) : 0;
  if (add > 0) { E.homeWired = Math.min(1, w + add); now -= add * per; }
  let wait = Math.max(0, Math.min(1 - w, HOME_POWER.WIRE) * per - Math.max(0, spare));
  // Appliances in the wired homes, once Electronics is known: each such home draws APPLIANCES - 1 times more.
  if (typeof hasTech === 'function' && hasTech(c, 'electronics') && a < 1 && E.homeWired > 0) {
    const more = light * E.homeWired * (HOME_POWER.APPLIANCES - 1), roomA = Math.min(1 - a, perYear(HOME_POWER.WIRE));
    const addA = more > 0 ? Math.min(roomA, now / more) : 0;
    if (addA > 0) E.homeAppl = Math.min(1, a + addA);
    wait += Math.max(0, Math.min(1 - a, HOME_POWER.WIRE) * more - Math.max(0, spare - add * per));
  }
  return wait;
}
// Blackouts: where the stations meet less than HOME_POWER.DARK of the load, homes, trams and works go dark by
// turns. The player hears of it when it begins and when the lights come back, with the reason: the load has
// outgrown the stations, or the stations lack the coal or oil to run (an embargo, a strike, a war).
function blackouts(game, c) {
  const E = c.econ, f = E.fulfill && E.fulfill.power != null ? E.fulfill.power : 1;
  // No load at all (the works shut, the homes unwired): nothing can be dark, so a blackout cannot linger.
  if (!(E.D && E.D.power > 0)) { E.dark = 0; return; }
  if (!(E.homeWired > 0 || E.dark)) return;
  if (!E.dark && f < HOME_POWER.DARK) {
    E.dark = 1;
    if (c.id === game.player) {
      const fuelShort = E._powCap0 > 0 && E._powCap < E._powCap0 * 0.95;
      const why = fuelShort ? `the stations lack the ${(E.fulfill.coal ?? 1) <= (E.fulfill.fuel ?? 1) ? 'coal' : 'fuel oil'} to run` : 'the load has outgrown the stations';
      logNews(game, `Blackouts: the power stations meet only ${Math.round(f * 100)}% of the load, and ${why}. Homes, trams and works go dark by turns.`, 'econ', [c.id]);
    }
  } else if (E.dark && f > HOME_POWER.LIT) {
    E.dark = 0;
    if (c.id === game.player) logNews(game, 'The lights are back on: the power stations meet the load again.', 'econ', [c.id]);
  }
}
// The owners' return a month per level of a works at full staff, working by method m: what it sells for, less
// what it buys (each input dearer the less of it the market can supply: owners do not fit machines that would
// stand idle for want of tools or fuel), less the hands it needs at the nation's pay per head (or the minimum
// wage where it is higher). Cheap hands keep hand work; dear hands, a minimum wage and cheap tools and fuel bring
// machines.
// Electric power is had only where a station stands (or is going up): with none, a works on motors would
// stand idle (`hope`: reckon as if a station would supply it, for the works that would fit motors if one were
// built; investors read those as the customers a new station would have, adoptMethods).
function methodReturn(c, m, hope) {
  const E = c.econ, PP = E.pprod, PC = E.prices;
  if (!PP || !PC || !E.fulfill) return null;
  const f = E.fulfillS || E.fulfill, ful = E.fulfill;
  let rev = 0, cost = 0, run = 1;
  const outList = m._outList;
  for (let oi = 0; oi < outList.length; oi++) rev += outList[oi][1] * PP[outList[oi][0]];
  const noPower = !(E.powCap > 0);
  const ins = inputsOf(E, m.key), kind = BUILDINGS[m.t].kind;
  const fOf = g => m.out[g] ? 1 : g === 'power' && noPower ? (hope ? 1 : 0.25) : Math.max(0.25, Math.min(1, f[g] ?? ful[g] ?? 1));
  for (const g in ins) cost += ins[g] * PC[g] / fOf(g);
  // How fully the works would run on what the market can supply, as tickProduction runs it: short of a
  // material, or of the fuel that drives machines, it stands part idle; short of spare parts, its machines
  // break down (as many as stay broken in the long run, wearAt).
  const fs = fuelShare(E, m);
  const inList = m._inList;
  for (let ii = 0; ii < inList.length; ii++) {
    const g = inList[ii][0];
    if (boostAt(kind, g)) continue;
    const fg = g === 'fuel' ? fs * fOf('fuel') + (1 - fs) * fOf('coal') : fOf(g);
    if (SOFT_GOODS[g]) run *= 1 - SOFT_GOODS[g] * (1 - fg);
    else if (m.i > 0 && g === 'tools') run *= 1 - wearAt(fg);
    else if (SUPPORT_GOODS[g] && kind !== 'Industry' && !(m.i > 0 && g === 'fuel')) run *= 0.6 + 0.4 * fg;
    else if (fg < run) run = fg;
  }
  const va = (rev - cost) * run * (E.prod || 1), F = minWageFloor(c);
  if (!_ALL_FILLED) { _ALL_FILLED = {}; for (const t of POP_KEYS) _ALL_FILLED[t] = 1; }
  let wages;
  if (E.wageW > 0) wages = E.wageW * m._wageHeads * hoursHands(c);
  else { const M = econModelOf(c); wages = Math.max(0, va) * (kind === 'Agriculture' ? M.agriLaborShare : ECON.LABOR_SHARE) * m.labF; }
  return va - Math.max(wages, F > 0 ? minWageBill(F, m, _ALL_FILLED, 1, hoursHands(c)) : 0);
}
// The method owners would choose for each building type today, and every method's return. E._bestM is the
// method a new works is fitted with; E._bestAny the best of all a works could retool to, electric drive
// included even where the stations have no power to spare (adoptMethods then looks to E._bestN, the best
// without the wires).
function bestMethods(game, c) {
  const E = c.econ, best = {}, any = {}, non = {}, rets = {};
  const spare = powerSpare(game, c) > 0;
  for (let bi0 = 0; bi0 < BUILDING_KEYS.length; bi0++) {
    const t = BUILDING_KEYS[bi0], ms = BUILDINGS[t].methods;
    if (ms.length < 2) continue;
    let bi = 0, br = -Infinity, ni = 0, nr = -Infinity;
    const r = rets[t] = new Array(ms.length);
    for (let i = 0; i < ms.length; i++) {
      if (i > 0 && !methodOpen(c, ms[i])) continue;
      const ri = methodReturn(c, ms[i], true);
      r[i] = ri;
      if (ri == null) continue;
      if (ri > br) { br = ri; bi = i; }
      if (!ms[i].in.power && ri > nr) { nr = ri; ni = i; }
    }
    any[t] = bi; non[t] = ni;
    best[t] = ms[bi].in.power && !spare ? ni : bi;
  }
  E._bestM = best; E._bestAny = any; E._bestN = non;
  return rets;
}
function adoptMethods(game, c) {
  const E = c.econ;
  if (!E._pva) return;
  const rets = bestMethods(game, c);
  const cands = [];
  const ownersOk = ownersAllowed(c);
  const busy = new Set((E.retools || []).map(r => r.prov + ':' + r.t));
  const prod = E.prod || 1;
  const matIdx = buildMatIndex(c);
  for (const p of c._provs || provincesOf(game, c.id)) {
    if (p.occ != null) continue;
    for (const b of p.buildings) {
      // Machines worn past repair: the works goes back to hand work (the hands it needs are hired again).
      if (b.m > 0 && (b.wear || 0) > MACHINE_WEAR.SCRAP) {
        const was = recipeOf(b).name;
        b.m = 0; b.wear = undefined;
        if (c.id === game.player) logNews(game, `The ${was.toLowerCase()} of the ${BUILDINGS[b.t].name} in ${p.name} lie broken for want of tools: the works is back to hand work.`, 'info', [c.id]);
        continue;
      }
      const ms = BUILDINGS[b.t].methods, cur = b.m || 0, from = ms[cur] || ms[0];
      if (E._bestAny[b.t] == null || b.level < 1 || busy.has(p.id + ':' + b.t)) continue;
      const r = rets[b.t];
      // A works on motors where no station stands earns what it earns standing idle, not what it hopes for.
      const rc = from.in.power && !(E.powCap > 0) ? methodReturn(c, from) : (r[cur] != null ? r[cur] : methodReturn(c, from, true));
      const state = !ownersOk || (b.stateLvl || 0) * 2 >= b.level;
      const mk = to => {
        if (to == null || to === cur) return null;
        const gain = r[to] - (rc == null ? 0 : rc);
        if (!(gain > 0) || gain < Math.abs(rc || 0) * RETOOL.GAIN) return null;
        const k = retoolRate(from, ms[to]), cost = k * constructionCost(c, b.t, state, matIdx) * b.level;
        if (cost > yearlyOf(gain * b.level) * RETOOL.PAYBACK) return null;
        return { p, b, to, k, cost, pool: state ? 'statePool' : 'investPool', score: gain * b.level / cost };
      };
      let o = mk(E._bestAny[b.t]);
      // Trams only in towns: in the countryside the best the carriers can do without them (wave 2 brief 12).
      if (o && !methodFits(ms[o.to], p)) o = methodFits(ms[E._bestN[b.t]], p) ? mk(E._bestN[b.t]) : null;
      if (!o) continue;
      // Fitting motors needs a station with the power to spare: where there is none the owners take the best
      // they can have without the wires (o.alt), and are counted among the customers a new station would find.
      if (ms[o.to].in.power && !from.in.power) { o.need = ms[o.to].in.power * b.level * prod; o.alt = mk(E._bestN[b.t]); }
      cands.push(o);
    }
  }
  cands.sort((a, b) => b.score - a.score);
  E.retools = E.retools || [];
  let started = 0, spare = powerSpare(game, c), want = 0;
  for (const o of cands) {
    // Only the works whose owners would start this month count as customers waiting for a station.
    if (started >= RETOOL.PER_MONTH || E.retools.length >= RETOOL.AT_ONCE) break;
    let pick = o;
    if (o.need > 0) {
      if (spare < o.need) { if (E[o.pool] > 0) want += o.need; pick = o.alt; }
      else if (E[o.pool] > 0) spare -= o.need;
    }
    if (!pick || !(E[pick.pool] > 0)) continue;
    const r = { prov: pick.p.id, t: pick.b.t, m: pick.to, lv: pick.b.level, cost: pick.cost, left: pick.cost, done: game.month + RETOOL.MONTHS, funder: pick.pool === 'statePool' ? 'state' : 'private' };
    if (pick.k !== RETOOL.COST) r.k = pick.k;
    E.retools.push(r);
    started++;
  }
  // Homes are wired to the mains as the stations have power to spare (wave 2 brief 12); the homes waiting for
  // the wires are customers a new station would find too.
  want += wireHomes(game, c, spare) + (E.elecWait || 0);
  // The power works would draw if a station could give it (investors read it, prospectOf).
  if (want > 0 || E.powWant) E.powWant = want;
  // This month's payments, shared among the works under way that each fund pays for.
  const n = { private: 0, state: 0 };
  for (const r of E.retools) if (r.left > 0) n[r.funder]++;
  const sh = smooth(RETOOL.SHARE), can = { private: Math.max(0, E.investPool) * sh, state: Math.max(0, E.statePool) * sh };
  for (const r of E.retools) {
    r.paid = 0;
    if (!(r.left > 0)) continue;
    const pay = Math.min(r.left, can[r.funder] / n[r.funder]);
    r.left -= pay; r.paid = rateOf(pay);
    E[r.funder === 'state' ? 'statePool' : 'investPool'] -= pay;
  }
  // Private owners borrow what their savings could not pay this month (credit.js carries the debt).
  E.retoolLoan = 0;
  if (n.private && E.credit != null) {
    const law = (c.laws && c.laws.banking) || 'regulated';
    const capOk = clamp((E.bankCap / Math.max(1, E.credit) - CREDIT.CAP_MIN) / ((law === 'unregulated' ? 0.06 : CREDIT.CAP_TARGET) - CREDIT.CAP_MIN), 0.1, 1);
    // Banks lend less to owners already deep in debt (the leverage limit of credit.js).
    const Y = Math.max(1, E.gdpRealM || E.gdpM || 1), capLev = law === 'regulated' ? 0.55 : law === 'state' ? 0.50 : 1.0;
    const levF = clamp(1 - (E.credit / yearlyOf(Y) - capLev * 0.5) / (capLev * 0.5), 0, 1);
    let room = perStep(Y * RETOOL.LOAN) * capOk * levF * (E.bankCrisis > 0 ? 0.1 : 1);
    const want = E.retools.filter(r => r.funder === 'private' && r.left > 0);
    for (let i = 0; i < want.length && room > 0; i++) {
      const r = want[i], loan = Math.min(r.left, room / (want.length - i));
      r.left -= loan; r.paid += rateOf(loan); room -= loan; E.retoolLoan += loan;
    }
    E.credit += E.retoolLoan;
    E.lending = (E.lending || 0) + E.retoolLoan;
  }
}
// Retooling done: the works runs by its new method (the player hears what it did to jobs).
function runRetools(game, c) {
  const E = c.econ;
  if (!E.retools || !E.retools.length) return;
  const told = [];
  E.retools = E.retools.filter(r => {
    const p = game.world.provinces[r.prov], b = p && p.owner === c.id ? p.buildings.find(x => x.t === r.t) : null;
    if (!b) return false; // the works or the province is lost, and what was spent with it
    // Levels built while the works was retooling are fitted too, and paid for.
    if (r.lv != null && b.level > r.lv) { const add = (r.k || RETOOL.COST) * constructionCost(c, b.t, r.funder === 'state') * (b.level - r.lv); r.left += add; r.cost += add; r.lv = b.level; }
    if (game.month < r.done || r.left > 1e-6) return true;
    const from = recipeOf(b);
    // Trams only in towns (wave 2 brief 12): a town that has shrunk below the mark while its works was being retooled
    // gets the best the owners can have there without the wires (the lines a town already has are kept, not torn up).
    const ms = BUILDINGS[b.t].methods || [];
    let m = r.m;
    if (!methodFits(ms[m], p)) { const alt = E._bestN && E._bestN[b.t]; m = alt != null && methodFits(ms[alt], p) ? alt : (b.m || 0); }
    if (m !== (b.m || 0)) { b.m = m; b.wear = undefined; } // new machines
    // The works' smoothed value added starts from what the new method makes, so pay per head does not dip.
    const pv = E._pva, to0 = recipeOf(b);
    if (pv && pv[from.key] > 0 && pv[to0.key] > 0 && b.vaS != null) b.vaS *= pv[to0.key] / pv[from.key];
    const to = recipeOf(b), hh = hoursHands(c), heads = j => levelHeads(j, hh);
    if (c.id === game.player && from !== to) told.push({ b, p, from, to, d: (heads(to.jobs) - heads(from.jobs)) * b.level * b.active });
    return false;
  });
  if (told.length) {
    const lost = told.reduce((s, x) => s + x.d, 0);
    const what = told.map(x => `the ${BUILDINGS[x.b.t].name} in ${x.p.name} (${x.to.name.toLowerCase()})`).join(', ');
    const text = `Owners retool ${what}${lost < -1 ? `: about ${fmtPop(-lost)} fewer jobs` : lost > 1 ? `: about ${fmtPop(lost)} more jobs` : ''}.`;
    // Routine business news: the paper ranks it below a crisis or a revolution abroad.
    logNews(game, text, 'info', [c.id]);
    toastPlayer(game, text, lost < -1 ? 'warn' : 'info');
  }
}

// ------------------------------------------------------------------ buildings wear out (QA issue #354)

// Buildings wear out (the owner's decision, December 12, 2026; QA issue #354: savings left idle late in long games,
// and overbuilt capacity that never closed). What wears in a level is its fabric: roofs and plant, wagons and boats,
// pit props and fences, FABRIC of what a new level costs (the site, the cleared fields, the foundations and the sunk
// shafts last). A building loses RATE of its levels' fabric a year: b.worn counts the levels' worth worn (b.wornS the
// state's part of it), a works runs only the part of it that still stands (wornCap: the hands of the rest are laid
// off), and a level worn through closes.
// Mending is construction, bought like a new level (constructionCost with the works' method: steel, cement, timber
// and tools, and laborers hired on the site): a level's worth of wear costs FABRIC of a new level. It is paid when it
// pays: what the mended part earns a year (b.pf, its profit per working level; for the state, b.vaS, the value it adds)
// must repay its cost with interest over the years the works has left if no one mends it (repayRate). The interest
// is what the money would earn otherwise. With new works to pay for (mendBuildings' first pass, before retooling and
// building), it is what a new works must earn (INVEST_BAR): owners mend first what pays as well as a new works would.
// With what no new works wanted (the second pass), it is only what savings earn lent out, the real rate of interest.
// So a works whose earnings cannot repay even that is left to wear out and close, overbuilt capacity shrinks until
// what is left pays, and the idle savings of a built-up economy keep it running.
// Private owners pay from their savings (E.investPool; a named firm its levels from its own cash, borrowing what it
// lacks), the state from its investment fund for its own levels and for every level of a sector it subsidizes.
// A month's mending takes at most SHARE of a fund; when that cannot pay for all of it, what pays best is mended first.
// RATE and FABRIC are tuning values (real buildings lose 2 to 3% of their worth a year, machines far more: here a
// machine works' tools are its spare parts already, MACHINE_WEAR).
const WEAR = { RATE: 0.02, FABRIC: 0.4, SHARE: 0.5 };
// The share of a works still standing.
function wornCap(b) { return b.worn > 0 && b.level > 0 ? clamp(1 - b.worn / b.level, 0, 1) : 1; }
// Levels that close for any reason (a bankruptcy, a flood, two years idle) are the most worn: they take up to a
// level's worth of wear each with them, so what is left of a works is no more worn than it was.
function shedWear(b, n) {
  if (!(b.worn > 0)) return;
  b.worn = Math.max(0, b.worn - n);
  if (b.wornS > 0) b.wornS = Math.min(b.wornS, b.worn, b.stateLvl || 0);
  if (!(b.worn > 1e-9)) b.worn = undefined;
  if (!(b.wornS > 1e-9)) b.wornS = undefined;
}
// The yearly return that repays a sum with interest r over the given years.
function repayRate(r, years) { return !(years > 0) ? Infinity : r > 1e-6 ? r / (1 - Math.exp(-r * years)) : 1 / years; }
// What mending a level's worth of a building's wear costs: its owners' price of a new level of it, fabric only.
// (memo: a map kept for one pass, since prices do not move within it.)
function mendCost(c, p, b, isState, memo) {
  const sez = p.designation === 'sez' && typeof DESIGNATIONS !== 'undefined' && DESIGNATIONS.sez ? DESIGNATIONS.sez.buildCost : 1;
  const key = memo && b.t + (isState ? '|s|' : '|p|') + (b.m || 0);
  let u = memo && memo.get(key);
  if (u == null) { u = WEAR.FABRIC * constructionCost(c, b.t, isState) * methodCostFactor(b.m || 0); if (memo) memo.set(key, u); }
  return u * sez;
}
// The private owners' and the state's parts of a building's wear (in levels' worth), and who pays for each.
// (ownersOk, canSub: the nation's, ownersAllowed(c) and its model's canSubsidize, passed in by a pass over all its buildings.)
function wornParts(c, b, ownersOk = ownersAllowed(c), canSub = econModelOf(c).canSubsidize) {
  const E = c.econ, worn = b.worn || 0;
  const sub = !!(canSub && E.subsidies && E.subsidies[b.t]);
  if (!ownersOk || sub) return { priv: 0, state: worn, sub };
  const s = Math.min(worn, b.wornS || 0);
  return { priv: worn - s, state: s, sub };
}

// Each month: the wear of a month, the levels worn through closed, then the first mending (with new works to pay for).
function wearBuildings(game, c) {
  const E = c.econ, wear = perYear(WEAR.RATE), ownersOk = ownersAllowed(c);
  const provs = c._provs || provincesOf(game, c.id);
  let closed = 0;
  const told = [];
  for (const p of provs) {
    p._repK = 0;
    // What an enemy holds, no one mends; and it is not run down by its owners either.
    if (p.occ != null) continue;
    let gone = false;
    for (const b of p.buildings) {
      if (!(b.level > 0)) continue;
      const sl = Math.min(b.stateLvl || 0, b.level);
      b.worn = Math.min(b.level, (b.worn || 0) + wear * b.level);
      if (sl > 0 && ownersOk) b.wornS = Math.min(sl, b.worn, (b.wornS || 0) + wear * sl);
      else if (b.wornS) b.wornS = undefined;
      // A level worn through closes: the state's when its part is worn through, else the private owners'.
      while (b.level > 0 && b.worn >= 1 - 1e-9) {
        const st = ownersOk ? (b.wornS || 0) >= 1 - 1e-9 || b.level - (b.stateLvl || 0) < 1 : (b.stateLvl || 0) >= b.level;
        b.worn = Math.max(0, b.worn - 1);
        if (st && b.wornS) b.wornS = Math.max(0, b.wornS - 1);
        b.level--;
        if (st) b.stateLvl = Math.max(0, (b.stateLvl || 0) - 1);
        b.stateLvl = Math.min(b.stateLvl || 0, b.level);
        if (b.wornS > b.worn) b.wornS = b.worn;
        closed++;
        if (c.id === game.player) told.push(`the ${BUILDINGS[b.t].name.toLowerCase()} in ${p.name}`);
      }
      if (!(b.level > 0)) gone = true;
      else b.active = Math.min(b.active, wornCap(b));
    }
    if (gone) p.buildings = p.buildings.filter(b => b.level > 0);
  }
  if (closed) {
    if (game.stats) game.stats.wornClosed = (game.stats.wornClosed || 0) + closed;
    E.wornClosed = (E.wornClosed || 0) + closed;
  }
  if (told.length) {
    const uniq = [...new Set(told)];
    logNews(game, `Worn out and no longer worth mending, ${told.length > 1 ? `${told.length} levels close` : 'a level closes'}: ${uniq.slice(0, 3).join(', ')}${uniq.length > 3 ? ` and ${uniq.length - 3} more` : ''}.`, 'info', [c.id]);
  }
  E.repairPaid = 0;
  mendBuildings(game, c, true);
}

// Mending what pays (first: against what a new works must earn; else against the real rate of interest).
function mendBuildings(game, c, first) {
  const E = c.econ;
  const real = Math.max(0, (E.rate == null ? 0.04 : E.rate) - (E.piE ? moneyAnnual(E, E.piE) : 0));
  // Before anything new is built, mending must earn what a new works must; after, what is left earns only interest,
  // but what is being saved up for a new works the fund could not pay for yet is kept for it.
  const rP = first ? privateInvestBar(c) : real, rS = first ? INVEST_BAR.state : real, wait = (!first && E.newWait) || {};
  const want = { private: [], state: [] };
  const ownersOk = ownersAllowed(c), canSub = econModelOf(c).canSubsidize, memo = new Map();
  for (const p of c._provs || provincesOf(game, c.id)) {
    if (p.occ != null) continue;
    for (const b of p.buildings) {
      if (!(b.worn > 1e-6) || !(b.level > 0)) continue;
      const W = wornParts(c, b, ownersOk, canSub), years = (1 - b.worn / b.level) / WEAR.RATE;
      if (W.priv > 1e-6 && b.pf > 0) {
        const u = mendCost(c, p, b, false, memo), x = yearlyOf(b.pf) / u, bar = repayRate(rP, years);
        if (x >= bar) want.private.push({ p, b, cost: W.priv * u, score: x / bar, x, years });
      }
      if (W.state > 1e-6 && (W.sub || b.vaS > 0)) {
        // A works the state subsidizes is kept open whatever it earns.
        const u = mendCost(c, p, b, true, memo), bar = repayRate(rS, years), x = W.sub ? bar * 100 : yearlyOf(b.vaS) / u;
        if (x >= bar) want.state.push({ p, b, cost: W.state * u, score: x / bar, all: W.sub || !ownersOk });
      }
    }
  }
  const firms = {};
  for (const f of c.firms || []) firms[f.id] = f;
  for (const side of ['private', 'state']) {
    const list = want[side];
    if (!list.length) continue;
    const pool = side === 'state' ? 'statePool' : 'investPool';
    let room = Math.max(0, (E[pool] || 0) - (wait[side] || 0)) * smooth(WEAR.SHARE);
    list.sort((x, y) => y.score - x.score);
    for (const x of list) {
      const { p, b, cost } = x;
      let paid = 0;
      // A named firm pays for its own levels from its cash, and borrows the rest from the nation's savings on the terms
      // it borrows on for a new works (firms.js): only a firm with the appetite for it, as far as its banks would lend
      // (FIRM_MONEY.DEBT_YEARS of its profit, nothing while it is short of cash or cut off), and only where the mended
      // part repays the loan at the firm's own rate. What it can neither pay nor borrow is left worn: a firm no longer
      // borrows itself into bankruptcy to mend.
      const owe = [], debtYears = typeof FIRM_MONEY !== 'undefined' ? FIRM_MONEY.DEBT_YEARS : 2.5;
      let unfunded = 0;
      if (side === 'private' && b.own) {
        // The firms' shares of the private levels. A level worn through this month has closed (wearBuildings) before
        // its firm's count is trimmed (firms.js), so the firms may hold more levels than stand: share by what they
        // hold, and never pay more between them than the mending costs.
        let held = 0;
        for (const k in b.own) held += Math.max(0, b.own[k] || 0);
        const pl = Math.max(1, b.level - (b.stateLvl || 0), held);
        for (const k in b.own) {
          const f = firms[k];
          if (!f) continue;
          const part = Math.min(cost * Math.max(0, b.own[k] || 0) / pl, Math.max(0, cost - paid)), cash = Math.min(Math.max(0, f.cash || 0), part);
          f.cash -= cash; paid += cash;
          if (part > cash) {
            const terms = !(f.noCredit > game.month) && (f.cash || 0) >= 0 && (typeof firmAppetite !== 'function' || firmAppetite(f) >= 1.2)
              && (typeof firmRate !== 'function' || x.x >= repayRate(firmRate(c), x.years));
            const credit = terms ? Math.max(0, debtYears * Math.max(0, f.profitY || 0) - (f.debt || 0)) : 0;
            const loan = Math.min(part - cash, credit);
            if (loan > 0) owe.push([f, loan]);
            unfunded += part - cash - loan;
          }
        }
      }
      const left = cost - unfunded - paid, rest = left > cost * 1e-9 ? left : 0, pay = Math.min(rest, room);
      room -= pay; E[pool] -= pay; paid += pay;
      if (owe.length && rest > 0) for (const [f, o] of owe) f.debt = (f.debt || 0) + o * pay / rest;
      if (!(paid > 0)) { if (room > 0) continue; break; }
      const frac = Math.min(1, paid / cost);
      if (side === 'private') b.worn -= (b.worn - Math.min(b.worn, b.wornS || 0)) * frac;
      else if (x.all) { b.worn *= 1 - frac; if (b.wornS) b.wornS *= 1 - frac; }
      else { const s = Math.min(b.worn, b.wornS || 0) * frac; b.worn -= s; b.wornS -= s; }
      if (!(b.worn > 1e-9)) { b.worn = undefined; b.wornS = undefined; }
      else if (!(b.wornS > 1e-9)) b.wornS = undefined;
      E.repairPaid += rateOf(paid); p._repK = (p._repK || 0) + rateOf(paid);
      if (!(room > 0)) break;
    }
  }
  if (!first) E.repairY = (E.repairY || 0) + (yearlyOf(E.repairPaid) - (E.repairY || 0)) * smooth(0.1);
}

function startProject(game, c, t, prov, cost, funder, m) {
  c.econ.projects.push(m ? { t, prov: prov.id, cost, done: game.month + ECON.BUILD_MONTHS, funder, m } : { t, prov: prov.id, cost, done: game.month + ECON.BUILD_MONTHS, funder });
}

// What a new works must earn a year on its cost: private owners on what is left to them after the going wage
// (prospectOf's ownRoi), the state on the value it adds (roi). Mending worn buildings is weighed against the same bars.
// The private bar follows the real cost of capital (real interest rate plus business risk), falling as idle savings pile up.
const INVEST_BAR = { private: 0.08, state: 0.06 };
function privateInvestBar(c) {
  const E = c.econ;
  const real = (E.rate == null ? 0.04 : E.rate) - (E.piE ? moneyAnnual(E, E.piE) : 0);
  const risk = 0.04 + 0.04 * Math.max(0, 1 - (E.conf == null ? 1 : E.conf)) + (E.bankCrisis > 0 ? 0.04 : 0);
  const y = yearlyOf(E.gdpM || 0);
  const poolRatio = y > 0 ? Math.max(0, E.investPool || 0) / y : 0;
  const glut = 0.08 * clamp((poolRatio - 0.03) / 0.15, 0, 1);
  return clamp(real + risk - glut, 0.005, 0.16);
}
function invest(game, c, kind) {
  const E = c.econ;
  const pool = kind === 'private' ? 'investPool' : 'statePool';
  // What is being saved up for a new works the fund cannot pay for yet: the savings left idle do not mend with it
  // (WEAR, mendBuildings).
  const wait = E.newWait || (E.newWait = { private: 0, state: 0 });
  wait[kind] = 0;
  if (!(E[pool] > 0)) return;
  const matIdx = buildMatIndex(c), m = econModelOf(c);
  const minCost = MIN_BUILD_COST * matIdx * Math.min(1, m.indBuildMult || 1) * DESIGNATIONS.sez.buildCost;
  if (E[pool] < minCost) return;
  const isPriv = kind === 'private';
  const privBar = isPriv ? privateInvestBar(c) : INVEST_BAR.state;
  // Monthly building throughput scales with the size of the economy instead of freezing at 12 levels/month as GDP grows 10x.
  const maxTries = clamp(Math.ceil(yearlyOf(E.gdpM || 0) / 3e6), 12, 80);
  const perType = Math.max(4, Math.ceil(maxTries / 5));
  const built = {};
  let opts = null;
  for (let tries = 0; tries < maxTries; tries++) {
    if (!opts) opts = buildingProspects(game, c);
    let best = null, bs = 0;
    for (let i = 0; i < opts.length; i++) {
      const o = opts[i];
      if (!o.prov || o.prov.pops.peasants <= 1500 || o.va <= 0 || pendingFor(c, o)) continue;
      if (!BUILDINGS[o.t].power && (built[o.t] || 0) >= perType) continue;
      // Private capital chases owner returns; the state builds what is scarce (and follows active plans).
      const rw = !isPriv && typeof regimeInvestWeight === 'function' ? regimeInvestWeight(game, c, o.t) : 1;
      const score = isPriv ? o.ownRoi : o.roi * Math.pow(o.scarcity, 1.5) * rw;
      if (score > bs) { bs = score; best = o; }
    }
    if (!best || (isPriv ? best.ownRoi < privBar : best.roi < INVEST_BAR.state)) return;
    if (E[pool] < best.cost) { wait[kind] = best.cost; return; }
    E[pool] -= best.cost;
    built[best.t] = (built[best.t] || 0) + 1;
    startProject(game, c, best.t, best.prov, best.cost, kind, best.m);
    if (E[pool] < minCost) return;
    // A station just ordered will carry part of the load the next one counted on: look at them all again.
    if ((BUILDINGS[best.t].res && pendingFor(c, best)) || BUILDINGS[best.t].power) opts = null;
    // A service just ordered changes what the next one would sell (14m step 1): look at that one again.
    else if (BUILDINGS[best.t].kind === 'Services') opts[opts.indexOf(best)] = prospectOf(c, best.t, best.prov, best.going + 1, matIdx);
  }
}

function pendingFor(c, o) {
  // Avoid queueing several identical resource buildings on the last free slot.
  const def = BUILDINGS[o.t];
  if (!def.res) return false;
  const projects = c.econ.projects, pid = o.prov.id, res = def.res;
  let pending = 0;
  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    if (p.prov === pid && BUILDINGS[p.t].res === res) pending++;
  }
  return pending >= resourceFree(o.prov, res);
}

function runConstruction(game, c) {
  const E = c.econ;
  const done = [];
  E.projects = E.projects.filter(pr => {
    if (game.month < pr.done) return true;
    const p = game.world.provinces[pr.prov];
    if (p.owner !== c.id) return false; // lost the province
    const def = BUILDINGS[pr.t];
    if (def.res && resourceFree(p, def.res) <= 0) return false;
    addBuilding(p, pr.t, 1, pr.funder === 'state' || pr.funder === 'you');
    // A new works is fitted with the method its owners paid for (pr.m); new levels of a works take its method.
    const nb = p.buildings.find(x => x.t === pr.t);
    if (nb && nb.level === 1 && pr.m) nb.m = pr.m;
    else if (nb && nb.level > 1 && (nb.m || 0) !== (pr.m || 0)) {
      // The works changed method while the level was building: a hand level joining a machine works is fitted
      // with machines and pays the difference (as a retooling of that level), a level paid for with machines
      // that joins a hand works gets the extra back.
      const st = pr.funder !== 'private', pool = st ? 'statePool' : 'investPool', under = (E.retools || []).some(r => r.prov === p.id && r.t === pr.t);
      if ((nb.m || 0) > 0 && !under) {
        const add = RETOOL.COST * constructionCost(c, pr.t, st);
        (E.retools = E.retools || []).push({ prov: p.id, t: pr.t, m: nb.m, lv: nb.level, cost: add, left: add, done: game.month, funder: st ? 'state' : 'private' });
      } else if (!(nb.m > 0) && pr.m > 0) E[pool] += pr.cost * (1 - 1 / methodCostFactor(pr.m));
    }
    // A level a named firm paid for is its own (firms.js).
    if (pr.firm != null && typeof firmBuilt === 'function') firmBuilt(game, c, p, pr);
    E.built++;
    if (pr.funder === 'you') done.push(def.name);
    return false;
  });
  if (done.length && c.id === game.player) {
    const counts = {};
    for (const n of done) counts[n] = (counts[n] || 0) + 1;
    toastPlayer(game, 'Construction complete: ' + Object.entries(counts).map(([n, k]) => (k > 1 ? k + '× ' : '') + n).join(', ') + '.', 'good');
  }
}

// Player-ordered construction. An order joins the construction queue (E.queue); each month the
// queue starts its projects in order, paid from the state investment fund first, then the treasury,
// as long as the treasury can still borrow (debt no deeper than a year's GDP). A project that cannot
// be paid for waits at the head of the queue, and the ones behind it wait too, so the order matters.
// The player can choose the province (any of ours with room for the building), move orders up and
// down, and cancel them: a queued order costs nothing yet; a project already under way returns half
// of its cost to the state fund (the rest is already spent on materials and wages).
function buildSites(game, c, t) {
  const def = BUILDINGS[t];
  return provincesOf(game, c.id).filter(p => p.pops && (!def.res || resourceFree(p, def.res) - c.econ.projects.filter(pr => pr.prov === p.id && BUILDINGS[pr.t].res === def.res).length > 0));
}

function projectCost(game, c, t, prov) {
  return constructionCost(c, t, true) * (prov && prov.designation === 'sez' ? DESIGNATIONS.sez.buildCost : 1) * methodCostFactor(levelMethod(c, prov, t));
}
// The method a new level in a province gets (14j): that of the works already there, else the best the owners
// can use today; machines cost RETOOL.COST more than hand work, on every path that builds.
function levelMethod(c, prov, t) {
  const there = prov && prov.buildings && prov.buildings.find(x => x.t === t);
  if (there) return there.m || 0;
  const m = (c.econ._bestM && c.econ._bestM[t]) || 0;
  // A method for towns only (trams) is not fitted in the countryside: the best without the wires there.
  return prov && !methodFits(BUILDINGS[t].methods[m], prov) ? (c.econ._bestN && c.econ._bestN[t]) || 0 : m;
}
// Whether a method can be worked in a province: trams need a town (wave 2 brief 12, METHOD_OWN).
function methodFits(m, p) { return !m || !m.town || !p || !p.pop || (typeof urbanPop === 'function' ? urbanPop(p) / p.pop : 1) >= m.town; }
function methodCostFactor(m) { return m > 0 ? 1 + RETOOL.COST : 1; }

// Where a queued order would be built now: the province the player chose, else the ministries' choice.
function queueSite(game, c, q) {
  const sites = buildSites(game, c, q.t);
  if (q.prov != null) return sites.find(p => p.id === q.prov) || null;
  const o = buildingProspects(game, c).find(x => x.t === q.t);
  return o && o.prov && sites.includes(o.prov) ? o.prov : sites[0] || null;
}

// Can the state pay for this project now? What it would take from the fund and the treasury.
function queueFunding(game, c, cost) {
  const E = c.econ;
  const fromPool = Math.min(E.statePool, cost);
  const fromTreasury = (cost - fromPool) / 1e6 * (E.pl || 1);
  const room = c.treasury + c.gdpNom; // borrowing room before the treasury's limit
  return { fromPool, fromTreasury, ok: c.treasury - fromTreasury >= -c.gdpNom, short: Math.max(0, fromTreasury - room) };
}

function ensureQueue(c) { if (!c.econ.queue) c.econ.queue = []; if (c.econ.queueSeq == null) c.econ.queueSeq = 1; return c.econ.queue; }

function orderBuilding(game, t, provId) {
  const c = game.countries[game.player], Q = ensureQueue(c);
  if (!BUILDINGS[t]) return { ok: false, msg: 'Unknown building.' };
  const q = { id: c.econ.queueSeq++, t, prov: provId == null ? null : +provId, month: game.month };
  const site = queueSite(game, c, q);
  if (!site) return { ok: false, msg: provId != null ? 'That province has no room for it.' : buildingProspects(game, c).find(x => x.t === t).reason || 'No province has room for it.' };
  Q.push(q);
  const started = runQueue(game, c);
  if (started.includes(q.id)) return { ok: true, msg: `Construction of a ${BUILDINGS[t].name} begins in ${site.name} (${fmtMoney(projectCost(game, c, t, site) / 1e6)}). Ready in ${ECON.BUILD_MONTHS} months.` };
  return { ok: true, msg: `${BUILDINGS[t].name} in ${site.name} joins the construction queue (place ${Q.indexOf(q) + 1}): it starts when the state can pay for it.` };
}

// Start what can be paid for, in order; stop at the first project that cannot.
function runQueue(game, c) {
  const Q = ensureQueue(c), E = c.econ, started = [];
  while (Q.length) {
    const q = Q[0], site = queueSite(game, c, q);
    if (!site) {
      Q.shift();
      if (c.id === game.player) toastPlayer(game, `The queued ${BUILDINGS[q.t].name} is dropped: no province has room for it any more.`, 'bad');
      continue;
    }
    const cost = projectCost(game, c, q.t, site), f = queueFunding(game, c, cost);
    if (!f.ok) { q.waiting = f.short; break; }
    E.statePool -= f.fromPool;
    if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -f.fromTreasury);
    else c.treasury -= f.fromTreasury;
    startProject(game, c, q.t, site, cost, 'you', levelMethod(c, site, q.t));
    Q.shift();
    started.push(q.id);
  }
  return started;
}

function moveQueued(game, id, dir) {
  const c = game.countries[game.player], Q = ensureQueue(c), i = Q.findIndex(q => q.id === +id), j = i + dir;
  if (i < 0 || j < 0 || j >= Q.length) return false;
  [Q[i], Q[j]] = [Q[j], Q[i]];
  return true;
}

function setQueuedProvince(game, id, provId) {
  const c = game.countries[game.player], q = ensureQueue(c).find(x => x.id === +id);
  if (!q) return false;
  q.prov = provId === '' || provId == null ? null : +provId;
  return true;
}

function setAutoInvest(game, on) {
  const c = game && game.countries[game.player];
  if (!c || !c.econ) return false;
  c.econ.autoInvest = on == null ? !c.econ.autoInvest : !!on;
  return c.econ.autoInvest;
}

function cancelQueued(game, id) {
  const c = game.countries[game.player], Q = ensureQueue(c), i = Q.findIndex(q => q.id === +id);
  if (i < 0) return { ok: false, msg: 'No such order.' };
  const q = Q.splice(i, 1)[0];
  return { ok: true, msg: `The order for a ${BUILDINGS[q.t].name} is cancelled. Nothing had been spent.` };
}

// Cancel a project of ours already under way: half its cost returns to the state fund.
function cancelProject(game, index) {
  const c = game.countries[game.player], E = c.econ, pr = E.projects[+index];
  if (!pr || pr.funder !== 'you') return { ok: false, msg: 'Only our own projects can be cancelled.' };
  E.projects.splice(+index, 1);
  E.statePool += pr.cost * 0.5;
  return { ok: true, msg: `Work on the ${BUILDINGS[pr.t].name} in ${game.world.provinces[pr.prov].name} stops. Half its cost (${fmtMoney(pr.cost * 0.5 / 1e6)}) returns to the state fund.` };
}

// Aggregate buildings across a nation for display.
function nationalIndustry(game, c) {
  const out = {};
  const planned = !ownersAllowed(c), hh = hoursHands(c);
  for (const t of BUILDING_KEYS) out[t] = { t, levels: 0, stateLevels: 0, employed: 0, jobs: 0, va: 0, output: 0, active: 0, machine: 0, worn: 0, byMethod: {} };
  for (const p of game.world.provinces) {
    if (p.owner !== c.id) continue;
    for (const b of p.buildings) {
      const o = out[b.t], def = recipeOf(b);
      o.levels += b.level;
      o.worn += b.worn || 0;
      if (b.m) o.machine += b.level;
      o.byMethod[def.name] = (o.byMethod[def.name] || 0) + b.level;
      o.stateLevels += planned ? b.level : Math.min(b.level, b.stateLvl || 0);
      const jobs = levelHeads(def.jobs, hh) * b.level;
      o.jobs += jobs;
      o.employed += jobs * b.active * (b.staff === undefined ? 1 : b.staff);
      o.va += b.va * b.level;
      o.active += b.active * b.level;
      for (const g in (b.outQ || {})) o.output += b.outQ[g];
    }
  }
  for (const t in out) { const o = out[t]; if (o.levels) { o.va /= o.levels; o.active /= o.levels; } }
  return out;
}

// How a nation's works of one type are run (14j), for the Economy screen: the share on each method, the
// method owners would choose today and why (the owners' return a level a month), and the works retooling.
function methodSummary(game, c, t, o) {
  const ms = BUILDINGS[t].methods;
  if (ms.length < 2) return null;
  const E = c.econ, lines = [];
  if (o && o.levels) lines.push('Run by: ' + Object.keys(o.byMethod).map(n => `${n} ${Math.round(o.byMethod[n] / o.levels * 100)}%`).join(', ') + '.');
  const rets = E._pva ? ms.map(m => methodReturn(c, m)) : null;
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i], open = methodOpen(c, m), heads = Math.round(levelHeads(m.jobs, hoursHands(c)));
    lines.push(`${m.name}: ${heads} hands a level${i ? `, ${Math.round((m.out[Object.keys(m.out)[0]] / ms[0].out[Object.keys(ms[0].out)[0]] - 1) * 100)}% more output` : ''}${open ? (rets && rets[i] != null ? `, owners earn ${fmtFlow(rets[i] / 1e6)} a level a month` : '') : ` (needs ${typeof TECHS !== 'undefined' && TECHS[m.tech] ? TECHS[m.tech].name : m.tech})`}.`);
  }
  const best = E._bestM && E._bestM[t];
  if (best) lines.push(`Owners retool to ${ms[best].name.toLowerCase()} where it pays back within ${RETOOL.PAYBACK} years.`);
  const busy = (E.retools || []).filter(r => r.t === t).length;
  if (busy) lines.push(`${busy} works retooling now.`);
  return { machine: o && o.levels ? o.machine / o.levels : 0, busy, text: lines.join(' ') };
}

// Read-only ownership summary for the Economy tab.
function ownershipSummary(game, c) {
  const m = econModelOf(c), ind = nationalIndustry(game, c);
  let total = 0, state = 0;
  for (const t of BUILDING_KEYS) { total += ind[t].levels; state += ind[t].stateLevels; }
  const nonState = Math.max(0, total - state);
  const coop = m.id === 'cooperative' ? nonState : 0;
  const priv = m.id === 'cooperative' ? 0 : nonState;
  const activeSubs = m.canSubsidize ? Object.keys((c.econ && c.econ.subsidies) || {}).filter(k => c.econ.subsidies[k]) : [];
  const activeBans = Object.keys((c.econ && c.econ.exportBans) || {}).filter(k => c.econ.exportBans[k]);
  const banSlotsUsed = banSlots(c.econ && c.econ.exportBans);
  return {
    model: m, total, state, priv, coop,
    stateShare: total > 0 ? state / total : (m.id === 'planned' ? 1 : 0),
    privShare: total > 0 ? priv / total : 0,
    coopShare: total > 0 ? coop / total : 0,
    activeSubs, activeBans, banSlotsUsed,
  };
}

// Nationalize one private level of buildingType (closed-loop buyout into investPool, or autocratic seizure).
function nationalizeSector(game, c, buildingType, seize) {
  if (!BUILDINGS[buildingType]) return { ok: false, msg: 'Unknown building.' };
  const m = econModelOf(c);
  if (!m.canNationalize) return { ok: false, msg: `${m.name} does not permit nationalizing private enterprises.` };
  if (seize && GOVS[c.gov].elections === 'free') return { ok: false, msg: 'Uncompensated seizure requires an authoritarian regime.' };
  const provs = provincesOf(game, c.id);
  let targetB = null, targetP = null;
  for (const p of provs) {
    const b = p.buildings.find(x => x.t === buildingType && x.level > (x.stateLvl || 0));
    if (b) { targetB = b; targetP = p; break; }
  }
  if (!targetB) return { ok: false, msg: `All ${BUILDINGS[buildingType].name} levels are already state-owned (or none exist).` };
  const E = c.econ, rawCost = constructionCost(c, buildingType, false) * 0.75;
  const costNom = seize ? 0 : rawCost / 1e6 * (E.pl || 1);
  if (!seize && c.treasury - costNom < -(c.gdpNom || c.gdp)) return { ok: false, msg: 'The treasury cannot borrow enough for the buyout.' };
  if (!seize) {
    c.treasury -= costNom;
    E.investPool = (E.investPool || 0) + rawCost;
    if (typeof reconcileDebtHolders === 'function') reconcileDebtHolders(game, c);
    adjust(c, { business: -3, workers: 2 });
  } else {
    if (E.conf != null) E.conf = Math.max(0.3, E.conf - 0.08);
    adjust(c, { business: -10, workers: 4, legitimacy: -3 });
  }
  targetB.stateLvl = Math.min(targetB.level, (targetB.stateLvl || 0) + 1);
  logNews(game, `${c.name} ${seize ? 'seizes' : 'nationalizes'} a ${BUILDINGS[buildingType].name} in ${targetP.name}.`, 'econ', [c.id]);
  return { ok: true, msg: `${seize ? 'Seized' : 'Nationalized'} 1 level of ${BUILDINGS[buildingType].name} in ${targetP.name}${seize ? ' (business confidence −8%).' : ` for ${fmtMoney(costNom)}.`}` };
}

// Privatize one state-owned level of buildingType (closed-loop sale from investPool to treasury).
function privatizeSector(game, c, buildingType) {
  if (!BUILDINGS[buildingType]) return { ok: false, msg: 'Unknown building.' };
  const m = econModelOf(c);
  if (!m.canPrivatize) return { ok: false, msg: `${m.name} does not permit privatizing state enterprises.` };
  const provs = provincesOf(game, c.id);
  let targetB = null, targetP = null;
  for (const p of provs) {
    const b = p.buildings.find(x => x.t === buildingType && (x.stateLvl || 0) > 0);
    if (b) { targetB = b; targetP = p; break; }
  }
  if (!targetB) return { ok: false, msg: `No state-owned ${BUILDINGS[buildingType].name} levels to privatize.` };
  const E = c.econ, rawVal = constructionCost(c, buildingType, false) * 0.65;
  const avail = Math.max(0, E.investPool || 0);
  if (avail < rawVal * 0.25) return { ok: false, msg: 'Private capital lacks the funds to buy this enterprise.' };
  const paidRaw = Math.min(avail, rawVal);
  const revNom = paidRaw / 1e6 * (E.pl || 1);
  E.investPool = Math.max(0, avail - paidRaw);
  c.treasury += revNom;
  if (typeof reconcileDebtHolders === 'function') reconcileDebtHolders(game, c);
  targetB.stateLvl = Math.max(0, (targetB.stateLvl || 0) - 1);
  if (E.conf != null) E.conf = Math.min(1.8, E.conf + 0.03);
  adjust(c, { business: 4, workers: -3 });
  logNews(game, `${c.name} privatizes a ${BUILDINGS[buildingType].name} in ${targetP.name} for ${fmtMoney(revNom)}.`, 'econ', [c.id]);
  return { ok: true, msg: `Privatized 1 level of ${BUILDINGS[buildingType].name} in ${targetP.name}, raising ${fmtMoney(revNom)}.` };
}

// Toggle operating wage-shortfall subsidy for a building type.
function toggleSectorSubsidy(game, c, buildingType) {
  if (!BUILDINGS[buildingType]) return { ok: false, msg: 'Unknown building.' };
  const m = econModelOf(c);
  if (!m.canSubsidize) return { ok: false, msg: `${m.name} forbids industrial subsidies.` };
  const E = c.econ;
  E.subsidies = E.subsidies || {};
  if (E.subsidies[buildingType]) {
    delete E.subsidies[buildingType];
    return { ok: true, msg: `Ended subsidies for ${BUILDINGS[buildingType].name}.` };
  }
  const active = Object.keys(E.subsidies).filter(k => E.subsidies[k]);
  if (active.length >= MAX_SUBSIDIES) return { ok: false, msg: `At most ${MAX_SUBSIDIES} sectors may be subsidized at once.` };
  E.subsidies[buildingType] = true;
  return { ok: true, msg: `Subsidizing ${BUILDINGS[buildingType].name}: the state covers wage shortfalls so plants stay open.` };
}

// Toggle strategic stockpile accumulation for a strategic good.
function toggleStockpile(game, c, goodKey) {
  if (!STOCKPILE_GOODS.includes(goodKey)) return { ok: false, msg: 'That good cannot be stockpiled.' };
  const E = c.econ;
  E.stockBuy = E.stockBuy || {};
  E.stockBuy[goodKey] = !E.stockBuy[goodKey];
  return { ok: true, msg: E.stockBuy[goodKey] ? `Stockpiling ${GOODS[goodKey].name} from the state fund (up to 6 months of demand).` : `Stopped stockpiling ${GOODS[goodKey].name}.` };
}

// Release 50% (or all if small) of a strategic stockpile directly into domestic supply.
function releaseStockpile(game, c, goodKey) {
  if (!STOCKPILE_GOODS.includes(goodKey)) return { ok: false, msg: 'Unknown strategic good.' };
  const E = c.econ;
  E.stockpile = E.stockpile || {};
  E.stockRelease = E.stockRelease || {};
  const held = E.stockpile[goodKey] || 0;
  if (held < 0.5) return { ok: false, msg: `No ${GOODS[goodKey].name.toLowerCase()} held in strategic reserve.` };
  const amt = held < 20 ? held : held * 0.5;
  E.stockpile[goodKey] = Math.max(0, held - amt);
  E.stockRelease[goodKey] = (E.stockRelease[goodKey] || 0) + amt;
  if (E.stockBuy && E.stockBuy[goodKey]) E.stockBuy[goodKey] = false;
  return { ok: true, msg: `Releasing ${amt.toFixed(0)} units of ${GOODS[goodKey].name.toLowerCase()} onto the domestic market next month.` };
}

// Toggle export ban on a good (keeps supply home at the cost of exporters' goodwill).
function toggleExportBan(game, c, goodKey) {
  if (!GOODS[goodKey]) return { ok: false, msg: 'Unknown good.' };
  if (LOCAL_GOODS[goodKey]) return { ok: false, msg: `${GOODS[goodKey].name} are not sold abroad.` };
  const E = c.econ;
  E.exportBans = E.exportBans || {};
  if (E.exportBans[goodKey]) {
    delete E.exportBans[goodKey];
    return { ok: true, msg: `Lifted export ban on ${GOODS[goodKey].name}.` };
  }
  if (banSlots(Object.assign({}, E.exportBans, { [goodKey]: true })) > MAX_EXPORT_BANS) return { ok: false, msg: `At most ${MAX_EXPORT_BANS} export bans may be active at once.` };
  E.exportBans[goodKey] = true;
  return { ok: true, msg: `Export ban placed on ${GOODS[goodKey].name}: domestic supply stays home, while exporters lose foreign sales.` };
}

// AI nations use stockpiles, export bans, and subsidies by the same rules.
function aiEconLevers(game, c) {
  const E = c.econ, m = econModelOf(c);
  E.stockBuy = E.stockBuy || {};
  E.stockpile = E.stockpile || {};
  E.exportBans = E.exportBans || {};
  E.subsidies = E.subsidies || {};
  // Grain export ban in severe food shortages; lift once food is plentiful.
  if (E.fulfill.grain < 0.78 && !E.exportBans.grain && banSlots(E.exportBans) < MAX_EXPORT_BANS) E.exportBans.grain = true;
  else if (E.exportBans.grain && E.fulfill.grain > 0.94) delete E.exportBans.grain;
  // Release the grain stockpile in a crisis; accumulate when flush.
  if ((E.stockpile.grain || 0) > 10 && E.fulfill.grain < 0.85) releaseStockpile(game, c, 'grain');
  E.stockBuy.grain = E.statePool > 25000 && E.fulfill.grain > 0.95 && (E.stockpile.grain || 0) < (E.D.grain || 20) * 3;
  // A wartime subsidy for the munitions works, where the economic model allows it: shells are what a war eats.
  if (m.canSubsidize && isAtWar(game, c.id) && !E.subsidies.munitionsWorks && Object.keys(E.subsidies).length < MAX_SUBSIDIES) E.subsidies.munitionsWorks = true;
  else if (E.subsidies.munitionsWorks && !isAtWar(game, c.id)) delete E.subsidies.munitionsWorks;
  if (!m.canSubsidize) E.subsidies = {};
}

function provinceSol(p) {
  let s = 0, n = 0;
  for (const t of POP_KEYS) { s += (p.sol ? p.sol[t] : 0) * p.pops[t]; n += p.pops[t]; }
  return n > 0 ? s / n : 0;
}

function provinceIndustry(p) {
  let ind = 0;
  for (const b of p.buildings) if (BUILDINGS[b.t].kind === 'Industry') ind += b.level * b.active * 1000;
  return p.pop > 0 ? ind / p.pop : 0;
}

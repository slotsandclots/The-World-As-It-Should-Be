'use strict';
// Laws and interest groups (Milestone 2). A state's constitution is a set of
// laws, one per category. Each government type comes with a preset; effects
// are measured against the preset of the current regime, so a state that keeps
// its traditional laws feels no extra push, while one that drifts gets the
// consequences. Changing a law takes months and needs support: seats in
// parliament where there are free elections, the power base elsewhere.
//
// c.laws = { category: option }, c.reform = { cat, opt, progress, months } | null

const LAW_CATS = {
  head: {
    name: 'Head of state', opts: {
      elected: { name: 'Elected president', desc: 'The head of state answers to voters.', fx: { legitimacy: 6, intelligentsia: 6, military: -4 }, pos: [0, -0.5] },
      monarch: { name: 'Constitutional crown', desc: 'A monarch reigns; ministers govern.', fx: { legitimacy: 8, clergy: 5, stability: 2 }, pos: [0.2, 0] },
      autocrat: { name: 'Sole ruler', desc: 'All power rests with one person or one council.', fx: { legitimacy: -6, intelligentsia: -6 }, pos: [0, 0.8] },
    },
  },
  suffrage: {
    name: 'Suffrage', opts: {
      universal: { name: 'Universal suffrage', desc: 'Every adult votes.', fx: { legitimacy: 6, workers: 6, approval: 2, business: -2 }, pos: [-0.2, -0.5] },
      property: { name: 'Property franchise', desc: 'Only those with property vote.', fx: { business: 6, workers: -8, unrest: 3 }, pos: [0.5, 0.2] },
      none: { name: 'No elections', desc: 'The people have no vote.', fx: { legitimacy: -6, unrest: 2 }, pos: [0, 0.8] },
    },
  },
  press: {
    name: 'Press', opts: {
      free: { name: 'Free press', desc: 'Newspapers print what they like.', fx: { freedom: 12, intelligentsia: 10, corruption: -6, unrest: 2 }, pos: [0, -0.6] },
      licensed: { name: 'Licensed press', desc: 'Papers need a license that can be revoked.', fx: { freedom: -4, intelligentsia: -3 }, pos: [0, 0.2] },
      state: { name: 'State media', desc: 'The state owns the news.', fx: { freedom: -18, intelligentsia: -12, unrest: -3, corruption: 5 }, pos: [0, 0.9] },
    },
  },
  assembly: {
    name: 'Assembly', opts: {
      protected: { name: 'Right to protest', desc: 'Strikes and marches are legal.', fx: { freedom: 8, workers: 5, intelligentsia: 4, unrest: 3 }, pos: [-0.2, -0.6] },
      restricted: { name: 'Permits required', desc: 'Gatherings need police approval.', fx: { freedom: -3, unrest: -1 }, pos: [0.1, 0.3] },
      banned: { name: 'Gatherings banned', desc: 'Public meetings are illegal.', fx: { freedom: -12, unrest: -5, stability: -2, workers: -5, intelligentsia: -6 }, pos: [0.1, 0.9] },
    },
  },
  church: {
    name: 'Church and state', opts: {
      secular: { name: 'Secular state', desc: 'Religion is a private matter.', fx: { clergy: -12, intelligentsia: 5, minorities: 4 }, pos: [-0.3, -0.3] },
      tolerant: { name: 'Freedom of worship', desc: 'All faiths are tolerated.', fx: {}, pos: [0, 0] },
      state: { name: 'State church', desc: 'One faith, funded and favored by the state. With restricted or persecuting citizenship, believers of other faiths are hounded, and some leave for a country of their own faith.', fx: { clergy: 12, intelligentsia: -6, legitimacy: 4, minorities: -8 }, pos: [0.3, 0.6] },
    },
  },
  labor: {
    name: 'Labor', opts: {
      unions: { name: 'Free unions', desc: 'Workers organize and bargain for a bigger share of what they make, most when workers are scarce.', fx: { workers: 10, business: -8, approval: 1 }, pos: [-0.6, -0.3] },
      none: { name: 'No protections', desc: 'Employers set the terms, and cut pay when workers are plentiful.', fx: { workers: -9, business: 9, unrest: 3 }, pos: [0.7, 0.2] },
      stateUnions: { name: 'State unions', desc: 'One official union, run by the state.', fx: { workers: 3, business: -3, freedom: -4 }, pos: [-0.2, 0.8] },
    },
  },
  // 4c, step 4 (economy.js, MIN_WAGE): a floor under the lowest-paid job in every building, as a share of the
  // average wage. It joins the social reforms when they come (ROADMAP, "Social-reform laws").
  minWage: {
    name: 'Minimum wage', opts: {
      none: { name: 'No minimum wage', desc: 'Pay is whatever employers and workers settle on.', fx: { business: 3, workers: -3 }, pos: [0.6, 0] },
      low: { name: 'Low minimum wage', desc: 'No job may pay less than 40% of the average wage. Only the worst-paid jobs are lifted, mostly out of their employers\' profits.', fx: { workers: 3, business: -2 }, pos: [-0.2, 0] },
      high: { name: 'High minimum wage', desc: 'No job may pay less than 60% of the average wage. Many low-paid jobs gain; businesses that cannot pay it lay their workers off and close.', fx: { workers: 7, business: -7, approval: 1 }, pos: [-0.6, 0.1] },
    },
  },
  economy: {
    name: 'Economic system', opts: {
      agrarian: { name: 'Agrarian estates', desc: 'Landed estates dominate farming, slowing peasant migration into factories and raising industrial build costs.', fx: { clergy: 6, business: 4, workers: -6, intelligentsia: -4 }, pos: [0.5, 0.5] },
      laissezFaire: { name: 'Laissez-faire', desc: 'Private capital rules unhindered: highest reinvestment and open trade, no state subsidies or nationalization.', fx: { business: 12, workers: -6 }, pos: [0.9, 0] },
      interventionist: { name: 'Interventionist', desc: 'A mixed market economy where the state may regulate, subsidize, nationalize or privatize industries.', fx: {}, pos: [0, 0] },
      corporatist: { name: 'Corporatism', desc: 'State, syndicates and unions share profits (70/15/15) and dampen wage cuts and layoffs.', fx: { business: 6, military: 3, workers: -2, freedom: -4 }, pos: [0.45, 0.65] },
      stateCapitalism: { name: 'State capitalism', desc: 'Private firms coexist with a 40% state stake in industry and extraction, funding cheaper state projects.', fx: { intelligentsia: 3, business: -4, workers: 2 }, pos: [-0.25, 0.35] },
      cooperative: { name: 'Worker cooperatives', desc: 'Workers and clerks own enterprises collectively: 70% of profits go to labor and 30% reinvest into cooperative capital.', fx: { workers: 14, intelligentsia: 4, business: -18 }, pos: [-0.75, -0.35] },
      planned: { name: 'Planned economy', desc: 'All enterprises belong to the state: ministries direct output, no private owners or wage-squeeze layoffs.', fx: { business: -20, workers: 8 }, pos: [-1, 0.6] },
    },
  },
  // 4c, step 7 (economy.js, PRICE_CTRL): price ceilings on the staples or on every good. Demand above what is
  // supplied at the fixed price goes unserved (queues), and a black market grows with the gap.
  prices: {
    name: 'Price controls', opts: {
      free: { name: 'Free prices', desc: 'The market sets every price.', fx: { business: 3 }, pos: [0.5, -0.1] },
      staples: { name: 'Fixed prices for staples', desc: 'Bread, clothing and fuel may not sell above their usual price. Cheap when there is enough, queues and a black market when there is not, and less reason to make more.', fx: { workers: 5, business: -5 }, pos: [-0.4, 0.3] },
      all: { name: 'All prices fixed', desc: 'The state fixes the price of every good at its usual level. Shortages show as queues rather than prices, and a black market sells what the queues cannot get.', fx: { workers: 3, business: -12, intelligentsia: -3 }, pos: [-0.9, 0.7] },
    },
  },
  policing: {
    name: 'Policing', opts: {
      civilian: { name: 'Civilian police', desc: 'Police answer to the courts.', fx: { freedom: 6, intelligentsia: 3, corruption: -3 }, pos: [0, -0.5] },
      gendarmerie: { name: 'Gendarmerie', desc: 'A militarized police force.', fx: { freedom: -4, unrest: -2, military: 3 }, pos: [0.1, 0.4] },
      secret: { name: 'Secret police', desc: 'Informers everywhere.', fx: { freedom: -14, unrest: -5, intelligentsia: -10, stability: 3, approval: -2 }, pos: [0, 1] },
    },
  },
  electoral: {
    name: 'Electoral system', opts: {
      proportional: { name: 'Proportional representation', desc: 'Seats follow the national vote: many parties, frequent coalitions.', fx: { intelligentsia: 3, legitimacy: 2 }, pos: [-0.1, -0.3] },
      constituencies: { name: 'Winner-takes-all constituencies', desc: 'Each province elects its own members: big parties win big, regions matter.', fx: { business: 3, stability: 2, intelligentsia: -2 }, pos: [0.2, 0.1] },
    },
  },
  monetary: {
    name: 'Monetary system', opts: {
      gold: { name: 'Gold standard', desc: 'Money is backed by gold: stable prices, but deflation in booms and no way to ease a slump.', fx: { business: 3, clergy: 2 }, pos: [0.5, 0.2] },
      centralBank: { name: 'Independent central bank', desc: 'A central bank keeps inflation near 2% and sets interest rates by a rule.', fx: { business: 4, intelligentsia: 2 }, pos: [0.2, -0.2] },
      state: { name: 'Government-controlled money', desc: 'The government sets money growth and can print to cover deficits.', fx: { workers: 2, business: -4 }, pos: [-0.4, 0.5] },
    },
  },
  banking: {
    name: 'Banking', opts: {
      unregulated: { name: 'Free banking', desc: 'Banks lend as they please: bigger booms, and depositors lose their savings when banks fail.', fx: { business: 5, workers: -2 }, pos: [0.8, -0.1] },
      regulated: { name: 'Regulated banks, insured deposits', desc: 'Leverage is capped and deposits insured: smaller booms; the state pays when banks fail.', fx: { intelligentsia: 2, business: -2 }, pos: [0, 0] },
      state: { name: 'State banks', desc: 'Lending is directed by the state: steadier, but less efficient.', fx: { business: -8, workers: 3 }, pos: [-0.8, 0.5] },
    },
  },
  citizenship: {
    name: 'Citizenship', opts: {
      equal: { name: 'Equal citizenship', desc: 'Minorities may vote and hold any job. They assimilate slowly, but have few grievances.', fx: { intelligentsia: 4, legitimacy: 2, minorities: 15 }, pos: [-0.2, -0.6] },
      restricted: { name: 'Restricted citizenship', desc: 'Minorities are kept out of state jobs and the vote. Grievances grow.', fx: { clergy: 2, intelligentsia: -3, minorities: -10 }, pos: [0.3, 0.4] },
      persecution: { name: 'Persecution', desc: 'Minorities are hounded and forced to assimilate. Fast assimilation, bitter grievance, flight abroad.', fx: { intelligentsia: -10, military: 3, legitimacy: -4, minorities: -30 }, pos: [0.5, 0.95] },
    },
  },
  migration: {
    name: 'Immigration', opts: {
      open: { name: 'Open borders', desc: 'Anyone may come to work. Labor grows; newcomers bring their culture.', fx: { business: 5, workers: -3, intelligentsia: 2 }, pos: [0.4, -0.6] },
      limited: { name: 'Limited immigration', desc: 'Some newcomers are let in.', fx: {}, pos: [0, 0] },
      closed: { name: 'Closed borders', desc: 'No one is let in. The desperate from poorer neighbours try the border anyway: some get through, some die there, and their country turns against us.', fx: { workers: 2, business: -3 }, pos: [-0.1, 0.6] },
    },
  },
  // Social reforms (ROADMAP, "Social-reform laws", step 1): a law sets what people are owed; the welfare
  // slider pays for it (economy.js, pensionOwed, spendFloor, uiRate).
  pensions: {
    name: 'Pensions', opts: {
      none: { name: 'No pensions', desc: 'The old live on their savings and their families. Welfare goes to relief for the poor.', fx: { workers: -4, business: 3 }, pos: [0.6, 0.1] },
      contributory: { name: 'Contributory pensions', desc: 'Those who drew a wage or salary paid in, and draw 40% of their class\'s income in old age. The pensions owed are a floor under welfare spending.', fx: {}, pos: [0.15, 0.1] },
      state: { name: 'State pension', desc: 'Every old person draws 60% of the average income. The pensions owed are a floor under welfare spending; below it they are paid only in part, and the workers count it a promise broken.', fx: { workers: 6, business: -4, approval: 1 }, pos: [-0.5, 0] },
    },
  },
  unemployment: {
    name: 'Unemployment insurance', opts: {
      none: { name: 'No insurance', desc: 'The jobless live on relief and their savings.', fx: { workers: -4, business: 3 }, pos: [0.6, 0.1] },
      basic: { name: 'Basic insurance', desc: 'The jobless draw 30% of what their class earns, paid from contributions that match its cost over the years.', fx: {}, pos: [0.1, 0] },
      generous: { name: 'Generous insurance', desc: 'The jobless draw 60% of what their class earns, paid from contributions that match its cost over the years.', fx: { workers: 5, business: -4 }, pos: [-0.5, -0.1] },
    },
  },
  // Social reforms, step 2: who is cared for and taught; the health and education sliders pay for it
  // (economy.js, SCHOOLS_HEALTH, healthCareOf, literacyTarget, spendFloor).
  healthcare: {
    name: 'Health care', opts: {
      private: { name: 'Private care', desc: 'The care the health budget buys goes mostly to those who can pay; the poor go without. No floor under health spending.', fx: { workers: -3, business: 2 }, pos: [0.6, 0.1] },
      insurance: { name: 'Health insurance', desc: 'Wage and salary earners pay in and get more of the care, as do the better-off; peasants and the other poor get less. A floor of 1.2% of GDP under health spending.', fx: {}, pos: [0.15, 0.05] },
      public: { name: 'Public health service', desc: 'The care the health budget buys is shared alike. A floor of 2.5% of GDP under health spending; below it the service has less to give and the workers count it a promise broken.', fx: { workers: 4, business: -3, approval: 1 }, pos: [-0.5, 0] },
    },
  },
  schooling: {
    name: 'Schooling', opts: {
      church: { name: 'Church and private schools', desc: 'The church and private schools teach whom they choose. Literacy can reach at most 60%, whatever the budget. No floor under education.', fx: { clergy: 4, intelligentsia: -4 }, pos: [0.3, 0.5] },
      primary: { name: 'Compulsory primary school', desc: 'Every child must be taught to read: literacy can reach 90%. A floor of 2.5% of GDP under education, which pays the teachers.', fx: {}, pos: [0, 0] },
      secondary: { name: 'Universal secondary school', desc: 'Every child goes on to secondary school. Literacy can reach 98%. A floor of 4% of GDP under education; below it the intelligentsia counts it a promise broken.', fx: { intelligentsia: 4, clergy: -3 }, pos: [-0.3, -0.3] },
    },
  },
  // Social reforms, step 3: the length of the working day and which children may work (economy.js,
  // WORK_HOURS, CHILD_LABOR, workRules). Neither law pays or costs anything by itself: they change the hours a
  // hand works and the hands there are, and output, jobs, pay and schooling follow from that.
  hours: {
    name: 'Working hours', opts: {
      unlimited: { name: 'No limit on the day', desc: 'Employers set the day: twelve hours in the mines, works, shops and estates. The tired last hours make little, but the works need the fewest hands, and those at work have little of the day to themselves.', fx: { business: 4, workers: -5 }, pos: [0.7, 0.1] },
      ten: { name: 'Ten-hour day', desc: 'No hand works more than ten hours a day. The works need about one hand in fourteen more than on a twelve-hour day for the same output.', fx: {}, pos: [0.1, 0] },
      eight: { name: 'Eight-hour day', desc: 'No hand works more than eight hours a day. The works need about a sixth more hands than on a ten-hour day: work for the jobless and the peasants where there are any, short-handed works where there are not. The same pay is shared among more hands, and each has two more hours of the day.', fx: { workers: 6, business: -5, approval: 1 }, pos: [-0.6, -0.1] },
    },
  },
  childLabor: {
    name: 'Child labor', opts: {
      allowed: { name: 'Child labor allowed', desc: 'The children of laborers and workers work from the age of nine, for half a grown hand\'s pay. Their wage feeds the household; the years at work are lost to school.', fx: { business: 3, intelligentsia: -3, workers: -2 }, pos: [0.6, 0.2] },
      restricted: { name: 'Child labor restricted', desc: 'No child under twelve may work for wages. The younger children of laborers and workers can go to school where there is one; from twelve they work.', fx: {}, pos: [0.1, 0.1] },
      banned: { name: 'Child labor banned', desc: 'No child under fourteen may work for wages. The works must find grown hands, the households lose the child\'s wage, and every child can stay at school where there is one.', fx: { intelligentsia: 4, workers: 2, business: -3 }, pos: [-0.4, -0.2] },
    },
  },
  conscription: {
    name: 'Conscription', opts: {
      volunteer: { name: 'Volunteer army', desc: 'A small professional force.', fx: { army: -0.2, military: -4, approval: 2 }, pos: [0.2, -0.4] },
      selective: { name: 'Selective service', desc: 'Some are called up.', fx: {}, pos: [0, 0.2] },
      universal: { name: 'Universal service', desc: 'Every young man serves.', fx: { army: 0.25, military: 6, approval: -2, workers: -2 }, pos: [0, 0.7] },
    },
  },
};
const LAW_KEYS = Object.keys(LAW_CATS);

const LAW_PRESETS = {
  democracy: { head: 'elected', suffrage: 'universal', press: 'free', assembly: 'protected', church: 'secular', labor: 'unions', minWage: 'low', economy: 'interventionist', policing: 'civilian', conscription: 'volunteer', electoral: 'proportional', monetary: 'centralBank', banking: 'regulated', citizenship: 'equal', migration: 'limited', pensions: 'state', unemployment: 'generous' },
  constMonarchy: { head: 'monarch', suffrage: 'universal', press: 'free', assembly: 'protected', church: 'tolerant', labor: 'unions', minWage: 'none', economy: 'laissezFaire', policing: 'civilian', conscription: 'selective', electoral: 'constituencies', monetary: 'gold', banking: 'unregulated', citizenship: 'equal', migration: 'limited', pensions: 'contributory', unemployment: 'basic' },
  absMonarchy: { head: 'autocrat', suffrage: 'property', press: 'licensed', assembly: 'restricted', church: 'state', labor: 'none', minWage: 'none', economy: 'agrarian', policing: 'gendarmerie', conscription: 'selective', electoral: 'proportional', monetary: 'gold', banking: 'unregulated', citizenship: 'restricted', migration: 'closed', pensions: 'none', unemployment: 'none' },
  junta: { head: 'autocrat', suffrage: 'none', press: 'licensed', assembly: 'banned', church: 'tolerant', labor: 'none', minWage: 'none', economy: 'stateCapitalism', policing: 'gendarmerie', conscription: 'universal', electoral: 'proportional', monetary: 'state', banking: 'regulated', citizenship: 'restricted', migration: 'closed', pensions: 'none', unemployment: 'none' },
  communist: { head: 'autocrat', suffrage: 'none', press: 'state', assembly: 'banned', church: 'secular', labor: 'stateUnions', minWage: 'high', economy: 'planned', policing: 'secret', conscription: 'universal', electoral: 'proportional', monetary: 'state', banking: 'state', citizenship: 'equal', migration: 'closed', pensions: 'state', unemployment: 'basic' },
  fascist: { head: 'autocrat', suffrage: 'none', press: 'state', assembly: 'banned', church: 'tolerant', labor: 'stateUnions', minWage: 'low', economy: 'corporatist', policing: 'secret', conscription: 'universal', electoral: 'proportional', monetary: 'state', banking: 'state', citizenship: 'persecution', migration: 'closed', pensions: 'contributory', unemployment: 'basic' },
  theocracy: { head: 'autocrat', suffrage: 'property', press: 'licensed', assembly: 'restricted', church: 'state', labor: 'none', minWage: 'none', economy: 'agrarian', policing: 'gendarmerie', conscription: 'selective', electoral: 'proportional', monetary: 'gold', banking: 'unregulated', citizenship: 'restricted', migration: 'closed', pensions: 'none', unemployment: 'none' },
  technocracy: { head: 'autocrat', suffrage: 'none', press: 'licensed', assembly: 'restricted', church: 'secular', labor: 'stateUnions', minWage: 'low', economy: 'stateCapitalism', policing: 'civilian', conscription: 'volunteer', electoral: 'proportional', monetary: 'centralBank', banking: 'regulated', citizenship: 'equal', migration: 'open', pensions: 'contributory', unemployment: 'basic' },
  oligarchy: { head: 'elected', suffrage: 'property', press: 'free', assembly: 'restricted', church: 'tolerant', labor: 'none', minWage: 'none', economy: 'laissezFaire', policing: 'civilian', conscription: 'volunteer', electoral: 'constituencies', monetary: 'gold', banking: 'unregulated', citizenship: 'restricted', migration: 'open', pensions: 'none', unemployment: 'none' },
  councilRepublic: { head: 'elected', suffrage: 'universal', press: 'free', assembly: 'protected', church: 'secular', labor: 'unions', minWage: 'high', economy: 'cooperative', policing: 'civilian', conscription: 'volunteer', electoral: 'proportional', monetary: 'state', banking: 'state', citizenship: 'equal', migration: 'limited', pensions: 'state', unemployment: 'generous' },
  corporateState: { head: 'autocrat', suffrage: 'none', press: 'licensed', assembly: 'banned', church: 'tolerant', labor: 'none', minWage: 'none', economy: 'corporatist', policing: 'gendarmerie', conscription: 'selective', electoral: 'proportional', monetary: 'centralBank', banking: 'unregulated', citizenship: 'restricted', migration: 'open', pensions: 'contributory', unemployment: 'none' },
};

// Price controls (4c step 7): planned economies fix every price, the war economies of the right the staples.
for (const gv in LAW_PRESETS) LAW_PRESETS[gv].prices = gv === 'communist' ? 'all' : gv === 'fascist' ? 'staples' : 'free';
// Social reforms, step 2: health care and schooling by regime (democracies and council republics: a
// public health service and secondary schools; communist states the same; absolute monarchies and
// theocracies: private care and church schools; the rest in between).
const SOCIAL_PRESETS2 = {
  democracy: ['public', 'secondary'], constMonarchy: ['insurance', 'primary'], absMonarchy: ['private', 'church'], junta: ['private', 'primary'],
  communist: ['public', 'secondary'], fascist: ['insurance', 'primary'], theocracy: ['private', 'church'], technocracy: ['insurance', 'secondary'],
  oligarchy: ['private', 'primary'], councilRepublic: ['public', 'secondary'], corporateState: ['insurance', 'primary'],
};
for (const gv in LAW_PRESETS) { const p = SOCIAL_PRESETS2[gv] || ['insurance', 'primary']; LAW_PRESETS[gv].healthcare = p[0]; LAW_PRESETS[gv].schooling = p[1]; }

// Social reforms, step 3: working hours and child labor by regime (democracies, council republics, communist
// states and technocracies: the eight-hour day and no child labor; absolute monarchies and theocracies: no
// limit and children at work; oligarchies no limit; the rest the ten-hour day, the under-twelves at school).
const SOCIAL_PRESETS3 = {
  democracy: ['eight', 'banned'], constMonarchy: ['ten', 'restricted'], absMonarchy: ['unlimited', 'allowed'], junta: ['ten', 'restricted'],
  communist: ['eight', 'banned'], fascist: ['ten', 'banned'], theocracy: ['unlimited', 'allowed'], technocracy: ['eight', 'banned'],
  oligarchy: ['unlimited', 'restricted'], councilRepublic: ['eight', 'banned'], corporateState: ['ten', 'restricted'],
};
for (const gv in LAW_PRESETS) { const p = SOCIAL_PRESETS3[gv] || ['ten', 'restricted']; LAW_PRESETS[gv].hours = p[0]; LAW_PRESETS[gv].childLabor = p[1]; }
// A save from before these laws keeps the day and the children its works were staffed for (the standard the
// places in the buildings are counted on), not its regime's preset: no nation wakes up short of hands.
const LAW_OLD_SAVE = { hours: 'ten', childLabor: 'restricted' };

const LAW_FX_KEYS = ['freedom', 'unrest', 'approval', 'stability', 'legitimacy', 'corruption', 'growth', 'army', ...FACTION_KEYS];

function ensureLaws(c) {
  if (!c.laws) c.laws = Object.assign({}, LAW_PRESETS[c.gov]);
  for (const k of LAW_KEYS) if (!c.laws[k]) c.laws[k] = LAW_OLD_SAVE[k] || LAW_PRESETS[c.gov][k];
  if (c.reform === undefined) c.reform = null;
  return c.laws;
}

function lawOpt(cat, key) { return LAW_CATS[cat].opts[key]; }

// Net effect of the laws compared with the regime's traditional constitution.
function lawFx(c) {
  ensureLaws(c);
  const preset = LAW_PRESETS[c.gov], out = {};
  for (const k of LAW_FX_KEYS) out[k] = 0;
  for (const cat of LAW_KEYS) {
    if (c.laws[cat] === preset[cat]) continue;
    const a = lawOpt(cat, c.laws[cat]).fx, b = lawOpt(cat, preset[cat]).fx;
    for (const k of LAW_FX_KEYS) out[k] += (a[k] || 0) - (b[k] || 0);
  }
  return out;
}

// How hard the state can repress (Governments that play differently, step 1): it comes from
// the policing law (who the police answer to) and the right to meet, not from the
// government type. It scales how far the police budget goes against unrest (sim.js) and
// decides whether a government reaches for crackdowns, bans and arrests.
const REPRESSION = { policing: { civilian: 0.55, gendarmerie: 0.95, secret: 1.3 }, assembly: { protected: 0, restricted: 0.1, banned: 0.25 } };
function repressionOf(c) {
  const L = c.laws || {};
  return (REPRESSION.policing[L.policing] ?? 0.95) + (REPRESSION.assembly[L.assembly] ?? 0.1);
}
// Its parts, for the unrest breakdown.
function repressionParts(c) {
  const L = c.laws || {};
  return [[lawOpt('policing', L.policing).name, REPRESSION.policing[L.policing] ?? 0.95], [lawOpt('assembly', L.assembly).name, REPRESSION.assembly[L.assembly] ?? 0.1]];
}

function presetLaws(gov) { return Object.assign({}, LAW_PRESETS[gov]); }

// Hybrid regimes get a descriptive label.
function constitutionLabel(c) {
  ensureLaws(c);
  const g = GOVS[c.gov], L = c.laws, P = LAW_PRESETS[c.gov];
  const pre = [];
  const free = g.elections === 'free';
  if (free && (L.press === 'state' || L.policing === 'secret' || L.assembly === 'banned')) pre.push('Competitive Authoritarian');
  if (free && L.suffrage === 'property' && c.gov !== 'oligarchy') pre.push('Plutocratic');
  if (!free && L.suffrage === 'universal') pre.push('Plebiscitary');
  if (L.economy === 'planned' && P.economy !== 'planned') pre.push('Socialist');
  if (L.economy === 'cooperative' && P.economy !== 'cooperative') pre.push('Cooperative');
  if (L.economy === 'stateCapitalism' && P.economy !== 'stateCapitalism') pre.push('State-Capitalist');
  if (L.economy === 'corporatist' && P.economy !== 'corporatist') pre.push('Corporatist');
  if (L.economy === 'agrarian' && P.economy !== 'agrarian') pre.push('Agrarian');
  if (L.economy === 'laissezFaire' && (P.economy === 'planned' || P.economy === 'cooperative')) pre.push('Market');
  if (L.church === 'state' && P.church !== 'state') pre.push('Confessional');
  if (L.church === 'secular' && P.church === 'state') pre.push('Secularized');
  if (!free && L.press === 'free') pre.push('Liberalized');
  if (c.gov === 'absMonarchy' && L.head === 'monarch') return [...pre, 'Limited Monarchy'].join(' ');
  if (c.gov === 'constMonarchy' && L.head === 'elected') return [...pre, 'Crowned Republic'].join(' ');
  if (c.gov === 'democracy' && L.head === 'autocrat') return [...pre, 'Presidential Autocracy'].join(' ');
  if (c.gov === 'oligarchy' && L.suffrage === 'universal') return [...pre, 'Commercial Democracy'].join(' ');
  if (c.gov === 'councilRepublic' && L.head === 'autocrat') return [...pre, 'Vanguard Council State'].join(' ');
  if (!pre.length) return g.name;
  return pre.join(' ') + ' ' + g.name;
}

// How much each faction likes moving a category to an option (>0 likes).
function lawPreference(c, cat, opt, f) {
  ensureLaws(c);
  let v = (lawOpt(cat, opt).fx[f] || 0) - (lawOpt(cat, c.laws[cat]).fx[f] || 0);
  // Economic pain moves what a group wants from the money (pain.js): savers hurt by inflation want sound money.
  if (cat === 'monetary' && typeof painPull === 'function' && opt !== c.laws[cat]) v += painPull(c, opt, f) - painPull(c, c.laws[cat], f);
  return v;
}

// Interest-group clout, from the classes that make them up.
function interestClout(c) {
  const t = { military: 0, workers: 0, business: 0, clergy: 0, intelligentsia: 0, minorities: 0 };
  for (const p of c._provs || []) {
    const P = p.pops || {};
    t.military += (P.soldiers || 0) * 3;
    t.workers += (P.workers || 0) + (P.laborers || 0) * 0.8;
    t.business += (P.capitalists || 0) * 40 + (P.landowners || 0) * 15;
    t.clergy += (P.clergy || 0) * 20 + (P.peasants || 0) * 0.15;
    t.intelligentsia += (P.clerks || 0) * 1.5 + (P.officials || 0) * 1.5 + (p.pop || 0) * (p.uni || 0) * 0.6;
    if (p.cult && game_cultureOf(c) != null) t.minorities += (p.pop || 0) * (1 - (p.cult[game_cultureOf(c)] || 0)) * 0.25;
  }
  // The named firms' works: the jobs they can give or take away (firms.js).
  if (typeof firmCloutJobs === 'function') t.business += firmCloutJobs(c);
  if (c.igLeaders) for (const k in t) if (c.igLeaders[k]) t[k] *= 0.8 + c.igLeaders[k].skills.cha / 25;
  if (typeof suppressedCloutFactor === 'function') for (const k in t) t[k] *= suppressedCloutFactor(c, k);
  const s = Object.values(t).reduce((a, b) => a + b, 0) || 1;
  for (const k in t) t[k] /= s;
  return t;
}

// Share of the decision-makers who back the change, 0..1.
function lawSupport(game, c, cat, opt) {
  ensureLaws(c);
  const g = GOVS[c.gov];
  const cur = lawOpt(cat, c.laws[cat]).pos, nxt = lawOpt(cat, opt).pos;
  const d = (pt, p) => Math.hypot(pt.econ - p[0], pt.auth - p[1]);
  if (g.elections === 'free' && c.lastElection && !c.lastElection.sham) {
    const V = lawVoters(game, c, cat, opt);
    let yes = 0, tot = 0;
    for (const v of V) { tot += v.seats; if (v.yes) yes += v.seats; }
    // Waverers bought by the firms' lobbying (firms.js, the bill before the house only).
    return tot ? clamp(yes / tot + firmSwayOf(game, c, cat, opt), 0, 1) : 0.5;
  }
  // Autocracies: the power base decides, weighted by how much it matters.
  let yes = 0, tot = 0;
  for (const f in g.base) {
    const w = g.base[f];
    tot += w;
    const pref = lawPreference(c, cat, opt, f);
    // Regimes resist loosening their grip, and the reverse in free states.
    const grip = (nxt[1] - cur[1]) * 0.3 * Math.sign(GOVS[c.gov].auth || 1);
    yes += w * clamp(0.5 + pref / 16 + (c.factions[f] - 50) / 200 + grip, 0, 1);
  }
  return tot ? clamp(yes / tot + firmSwayOf(game, c, cat, opt), 0, 1) : 0.5;
}

function firmSwayOf(game, c, cat, opt) { return typeof firmSway === 'function' ? firmSway(game, c, cat, opt) : 0; }

// The parties in parliament and how each votes on a law reform: for, if the law moves toward its own
// position (the governing parties back their government unless it goes clearly against them), or if
// the government won its votes with a promise for this bill (lawPromise). A free state only.
// [{ id, name, color, seats, gain, gov, yes, promised }]
function lawVoters(game, c, cat, opt) {
  if (!c.lastElection || !c.lastElection.results) return [];
  const cur = lawOpt(cat, c.laws[cat]).pos, nxt = lawOpt(cat, opt).pos;
  const d = (pt, p) => Math.hypot(pt.econ - p[0], pt.auth - p[1]);
  const gov = new Set([c.rulingParty, ...((c.coalition && c.coalition.partners) || []).map(p => p.id)]);
  const R = c.reform, P = R && R.cat === cat && R.opt === opt && R.promised ? R.promised : null;
  // A party won over with a promise votes for the bill only while that promise still waits for it.
  const bill = cat + ':' + opt;
  const waiting = id => (c.promises || []).some(x => x.pending && x.lawBill === bill && x.party === id);
  const out = [];
  for (const r of c.lastElection.results) {
    const party = c.parties.find(p => p.id === r.id);
    if (!party) continue;
    const gain = d(party, cur) - d(party, nxt) + (gov.has(r.id) ? 0.25 : 0);
    const promised = !!(P && P[r.id]) && waiting(r.id), dealt = !!(R && R.cat === cat && R.opt === opt && R.dealt && R.dealt[r.id]);
    out.push({ id: r.id, name: party.name, color: party.color, seats: r.seats, gain, gov: gov.has(r.id), yes: gain > 0 || promised || dealt, promised, dealt });
  }
  return out;
}

// Promises for a law reform (political economy, step 4; as for a budget, budgetbill.js): a party voting
// against a bill in parliament can be won over with a promise on the budget line it cares about most,
// held for two years at no worse than it stands today. It binds only once the law passes (enactLaw); if
// the bill fails or is withdrawn it lapses, no betrayal. Broken, the party will not take our word for five
// years and the public sees a pledge broken (breakPromise). Only a party not far against the law takes one.
const LAW_PROMISE = {
  REACH: -0.3,    // a party whose stake in the law is worse than this will not be bought with a promise
  AI_ROOM: 0.6,   // an AI government whose deficit is past this share of what lenders will fund makes no costly promise
  DEAL_REACH: -0.2, // money for its regions wins only a party less against the law than this (a promise reaches further)
};
// Money for a party's regions as a deal for a law (as for a budget, budgetbill.js budgetDeal): the same price
// per share of the seats, spent in the provinces the party won, in wages and contracts (moneyForRegions).
function lawDealCost(game, c, v) {
  const tot = (c.lastElection && c.lastElection.results || []).reduce((t, r) => t + r.seats, 0) || 1;
  return BUDGET_BILL.DEAL * (v.seats / tot) * (c.gdpNom || c.gdp);
}
function lawDealRefusal(game, c, v) {
  if (v.yes) return null;
  if (v.gain <= LAW_PROMISE.DEAL_REACH) return 'The law goes too far against them for money to win them over.';
  return null;
}
function lawDeal(game, c, id) {
  const R = c.reform;
  if (!R) return { ok: false, msg: 'No reform is before parliament.' };
  if (!(GOVS[c.gov].elections === 'free' && c.lastElection && !c.lastElection.sham)) return { ok: false, msg: 'Only a parliament votes party by party.' };
  const v = lawVoters(game, c, R.cat, R.opt).find(x => String(x.id) === String(id));
  if (!v) return { ok: false, msg: 'No such party in parliament.' };
  if (v.yes) return { ok: false, msg: `${v.name} already back the bill.` };
  const no = lawDealRefusal(game, c, v);
  if (no) return { ok: false, msg: `${v.name}: ${no}` };
  const cost0 = lawDealCost(game, c, v);
  if (c.treasury - cost0 < -(c.gdpNom || c.gdp)) return { ok: false, msg: 'The treasury cannot borrow any more.' };
  const landed = moneyForRegions(game, c, v.id, cost0);
  if (!(landed.amt > 0)) return { ok: false, msg: `${v.name}: there is no one in their regions for the money to reach.` };
  const cost = dealPaid(game, c, landed);   // only what reached people leaves the treasury (budgetbill.js)
  R.dealt = Object.assign({}, R.dealt, { [v.id]: true });
  R.support = lawSupport(game, c, R.cat, R.opt);
  if (game.stats) game.stats.lawDeals = (game.stats.lawDeals || 0) + 1;
  const law = LAW_CATS[R.cat].opts[R.opt].name;
  logNews(game, `${c.name}: the ${v.name} back "${law}" in return for money for their regions${landed.where ? `, ${landed.where}` : ''}.`, 'gov', [c.id]);
  return { ok: true, msg: `${v.name} will vote for "${law}": ${fmtMoney(cost)} for their regions${landed.where ? ` (${landed.where})` : ''}.` };
}
function lawPromiseRefusal(game, c, v) {
  if (v.yes) return null;
  if (typeof partyDistrustOf === 'function' && partyDistrustOf(game, c, v.id) > 0) return 'We broke a promise to them lately: they will not take our word.';
  if (v.gain <= LAW_PROMISE.REACH) return 'The law goes too far against them for a promise to win them over.';
  return null;
}
function lawPromiseTerm(game, c, v) {
  return typeof budgetPromiseTerm === 'function' ? budgetPromiseTerm(game, c, { id: v.id }, Object.assign({}, c.policy)) : null;
}
function lawPromise(game, c, id) {
  const R = c.reform;
  if (!R) return { ok: false, msg: 'No reform is before parliament.' };
  if (!(GOVS[c.gov].elections === 'free' && c.lastElection && !c.lastElection.sham)) return { ok: false, msg: 'Only a parliament votes party by party.' };
  const v = lawVoters(game, c, R.cat, R.opt).find(x => String(x.id) === String(id));
  if (!v) return { ok: false, msg: 'No such party in parliament.' };
  if (v.yes) return { ok: false, msg: `${v.name} already back the bill.` };
  const no = lawPromiseRefusal(game, c, v);
  if (no) return { ok: false, msg: `${v.name}: ${no}` };
  const T = lawPromiseTerm(game, c, v);
  if (!T) return { ok: false, msg: `${v.name} ask nothing we can promise.` };
  // Only a pending promise for this same bill to the same party is replaced; any other promise to it (one
  // already binding, or one waiting for a budget) stays beside it, so withdrawing the bill frees us of nothing.
  const bill = R.cat + ':' + R.opt;
  c.promises = (c.promises || []).filter(x => !(x.kind === 'policy' && x.pending && x.lawBill === bill && x.party === v.id));
  c.promises.push({ kind: 'policy', key: T.key, to: T.to, dir: T.dir, month: game.month, until: null, pending: true, lawBill: bill, party: v.id, who: v.name, leader: null });
  R.promised = Object.assign({}, R.promised, { [v.id]: true });
  R.support = lawSupport(game, c, R.cat, R.opt);
  if (game.stats) game.stats.lawPromises = (game.stats.lawPromises || 0) + 1;
  const what = `${T.label.toLowerCase()} ${T.dir > 0 ? 'at least' : 'at most'} ${policyLabel(T.key, T.to)} for two years`;
  const law = LAW_CATS[R.cat].opts[R.opt].name;
  logNews(game, isPlayer(game, c) ? `${c.name}: the ${v.name} back "${law}" on our promise: ${what}.` : `${c.name}: the ${v.name} back the government's bill, "${law}", on its promise: ${what}.`, 'gov', [c.id]);
  return { ok: true, msg: `${v.name} will vote for "${law}" on our promise: ${what}, once it passes.` };
}
// When the law passes, its promises start to bind (a bill that fails or is withdrawn lets them lapse: tickPromises).
function settleLawPromises(game, c, cat, opt) {
  const key = cat + ':' + opt;
  for (const pr of c.promises || []) if (pr.pending && pr.lawBill === key) {
    delete pr.pending; delete pr.lawBill; pr.until = game.month + PROMISE.MONTHS;
    // An AI government that let the line drift while the bill was debated sets it back as the law passes:
    // it keeps its word (aiHoldPromises does the same each budget round). The player is warned instead.
    if (!isPlayer(game, c) && promiseBrokenBy(pr, c.policy)) { c.policy[pr.key] = pr.to; clampPolicy(c.policy); }
  }
}
// An AI government whose bill has stalled in parliament wins the nearest parties over with promises, if
// together they make the majority (once per bill), as it does for a budget.
function aiLawPromises(game, c) {
  const R = c.reform;
  if (!R || R.aiPromised || R.months < 2 || (R.support != null ? R.support : 1) >= 0.5) return false;
  if (!(GOVS[c.gov].elections === 'free' && c.lastElection && !c.lastElection.sham)) return false;
  R.aiPromised = true;
  // A government near the limit of what lenders will fund (or in a debt crisis) does not promise to spend
  // more or tax less: it could not keep it (aiHoldPromises lets such promises break when the budget forces it).
  const gdp = c.gdpNom || c.gdp || 1, deficit = c.budget ? annualize(-c.budget.net) / gdp : 0;
  const strapped = (c.debt && c.debt.crisis > 0) || (typeof deficitRoom === 'function' && deficit > deficitRoom(c, c.fiscalStance || 'steady') * LAW_PROMISE.AI_ROOM);
  const keepable = T => !strapped || !((SPEND_KEYS.includes(T.key) && T.dir > 0) || (REVENUE_KEYS[T.key] && T.dir < 0));
  const V = lawVoters(game, c, R.cat, R.opt), tot = V.reduce((t, v) => t + v.seats, 0) || 1;
  let need = 0.5 - V.reduce((t, v) => t + (v.yes ? v.seats : 0), 0) / tot;
  const pick = [];
  // Money first, as for a budget: the nearest parties that would deal, if together they make the majority
  // and cost no more than an AI government spends on a budget's deals, and the treasury can borrow it.
  if (!strapped && typeof BUDGET_BILL !== 'undefined') {
    let need0 = need, cost = 0; const buy = [];
    for (const v of V.filter(v => !v.yes && !lawDealRefusal(game, c, v)).sort((a, b) => b.gain - a.gain)) { if (need0 <= 0) break; buy.push(v); need0 -= v.seats / tot; cost += lawDealCost(game, c, v); }
    if (need0 <= 0 && buy.length && cost <= BUDGET_BILL.AI_DEAL_MAX * gdp && c.treasury - cost >= -gdp * 0.6) { for (const v of buy) lawDeal(game, c, v.id); return true; }
  }
  for (const v of V.filter(v => { if (v.yes || lawPromiseRefusal(game, c, v)) return false; const T = lawPromiseTerm(game, c, v); return T && keepable(T); }).sort((a, b) => b.gain - a.gain)) {
    if (need <= 0) break;
    pick.push(v); need -= v.seats / tot;
  }
  if (need > 0 || !pick.length) return false;
  for (const v of pick) lawPromise(game, c, v.id);
  return true;
}

function proposeLaw(game, c, cat, opt) {
  ensureLaws(c);
  if (c.reform) return { ok: false, msg: 'Another reform is already under way.' };
  if (c.laws[cat] === opt) return { ok: false, msg: 'That is already the law.' };
  if (cat === 'monetary' && opt === 'gold' && typeof goldBlocked === 'function') { const why = goldBlocked(game, c); if (why) return { ok: false, msg: why }; }
  // Putting a bill forward costs no political capital (governing without political capital, stage 1):
  // support in parliament or the power base decides it, for the player as for AI governments.
  c.reform = { cat, opt, progress: 0, months: 0 };
  const L = LAW_CATS[cat];
  if (isPlayer(game, c)) logNews(game, `${c.name}: a bill to adopt "${L.opts[opt].name}" is put forward.`, 'gov', [c.id]);
  return { ok: true, msg: `The reform "${L.opts[opt].name}" begins. Watch its support in the Politics tab.` };
}

function enactLaw(game, c, cat, opt) {
  const old = c.laws[cat];
  // The firms that fought over the bill remember how it ended (firms.js).
  const R = c.reform;
  if (typeof firmsBillEnds === 'function') firmsBillEnds(game, c, R && R.cat === cat && R.opt === opt ? R : { cat, opt }, true);
  // Compute preferences before switching c.laws[cat] so economic pain (painPull) is included and matches lawWinners.
  const prefs = {};
  for (const f of FACTION_KEYS) prefs[f] = lawPreference(c, cat, opt, f);
  // The player's law, with a picture of the nation before it took effect (dilemmas.js), for "what actually happened".
  if (isPlayer(game, c) && typeof choiceSnapshot === 'function') c.lawChoice = { cat, opt, old, month: game.month, then: choiceSnapshot(game, c) };
  settleLawPromises(game, c, cat, opt);
  c.laws[cat] = opt;
  c.reform = null;
  // State schools take the schools out of the clergy's charge (the Religious Revival's demand, movements.js).
  if (cat === 'schooling' && opt !== 'church' && c.flags && c.flags.clericalSchools) c.flags.clericalSchools = false;
  // Interest groups react to the change itself, not just to the new law.
  for (const f of FACTION_KEYS) {
    c.factions[f] = clamp(c.factions[f] + prefs[f] * 0.6, 0, 100);
  }
  chronicle(game, 'law', [c.id], 0.3, { cat, opt, from: old });
  logNews(game, `${c.name} adopts a new law: ${LAW_CATS[cat].opts[opt].name}.`, 'gov', [c.id]);
}

function tickLaws(game, c) {
  ensureLaws(c);
  tickIGLeaders(game, c);
  // A budget bill before the house (budgetbill.js; only the player's, in this first pass).
  if (c.budgetBill && typeof tickBudgetBill === 'function') tickBudgetBill(game, c);
  const R = c.reform;
  if (R) {
    R.months++;
    const sup = lawSupport(game, c, R.cat, R.opt);
    R.support = sup;
    // A reformed civil service drafts and carries bills faster (Civil Service Reform, tech.js).
    R.progress += (sup >= 0.5 ? 10 + (sup - 0.5) * 50 : 2) * (1 + techSum(c, 'ministries'));
    // Opponents grow restless while the bill is debated.
    for (const f of FACTION_KEYS) if (lawPreference(c, R.cat, R.opt, f) < 0) c.factions[f] = clamp(c.factions[f] - 0.3, 0, 100);
    const name = LAW_CATS[R.cat].opts[R.opt].name;
    // Going on gold needs the reserves when the bill passes, not only when it was proposed (payments.js).
    const blocked = R.progress >= 100 && R.cat === 'monetary' && R.opt === 'gold' && typeof goldBlocked === 'function' ? goldBlocked(game, c) : null;
    if (blocked) {
      if (typeof firmsBillEnds === 'function') firmsBillEnds(game, c, R, false);
      c.reform = null;
      if (isPlayer(game, c)) notify(game, 'The Bill Lapses', `The gold standard bill cannot take effect. ${blocked}`);
    } else if (R.progress >= 100) {
      enactLaw(game, c, R.cat, R.opt);
      if (isPlayer(game, c)) toastPlayer(game, `A law is passed: "${name}" is now the law of the land.`, 'good');
    } else if (!isPlayer(game, c) && aiLawPromises(game, c)) {
      // parties won over with promises (aiLawPromises)
    } else if (!isPlayer(game, c) && aiForce(game, c)) {
      // forced through by an AI government (aiForce)
    } else if (sup < 0.5 && R.months > 3 && game.rng.chance(0.1)) {
      if (typeof firmsBillEnds === 'function') firmsBillEnds(game, c, R, false);
      c.reform = null;
      c.billFails = (c.billFails || []).filter(m => game.month - m < MANDATE.FAIL_MONTHS).concat([game.month]);
      adjust(c, { legitimacy: -3 });
      if (isPlayer(game, c)) notify(game, 'The Bill Fails', `The reform "${name}" has been voted down. Only ${pct0(sup)} supported it.`);
    }
    return;
  }
  if (!isPlayer(game, c) && aiKeepPledge(game, c)) return;
  if (!isPlayer(game, c) && game.rng.chance(0.025)) aiLaw(game, c);
}

// An AI government that promised a petitioning group to consider its bill (laws.js, PROMISE.CONSIDER)
// brings it forward once nothing else is before parliament, unless its power base is against it on
// balance: then it lets the promise lapse, and pays for it when the deadline passes, as the player would.
function aiKeepPledge(game, c) {
  const pr = (c.promises || []).find(x => x.kind === 'law' && x.until != null);
  if (!pr || c.laws[pr.cat] === pr.opt || !pledgeWelcome(c, pr.cat, pr.opt)) return false;
  return proposeLaw(game, c, pr.cat, pr.opt).ok;
}

// Does the power base, on balance, accept the bill (weighted by how much each group matters to the regime)?
function pledgeWelcome(c, cat, opt) {
  const base = GOVS[c.gov].base;
  let v = 0;
  for (const f in base) v += base[f] * lawPreference(c, cat, opt, f);
  return v >= 0;
}

// AI governments reform toward what their power base, or their public, wants.
function aiLaw(game, c) {
  const g = GOVS[c.gov];
  const cat = game.rng.pick(LAW_KEYS);
  let best = null, bv = 2;
  for (const opt in LAW_CATS[cat].opts) {
    if (opt === c.laws[cat]) continue;
    if (cat === 'monetary' && opt === 'gold' && typeof goldBlocked === 'function' && goldBlocked(game, c)) continue;
    let v = 0;
    for (const f in g.base) v += g.base[f] * lawPreference(c, cat, opt, f);
    if (g.elections === 'free') v += lawSupport(game, c, cat, opt) * 6 - 3;
    if (v > bv) { bv = v; best = opt; }
  }
  if (best) proposeLaw(game, c, cat, best);
}

// Forcing (governing without political capital, stage 3). A government can always force a bill
// through: by decree where the regime rules by decree, by forcing the vote (whips, emergency
// procedure) in a free state. It costs no political capital. What it costs scales with how far
// support fell short and who opposed it: each opposing group loses loyalty by its stake, its leader
// remembers being forced (a named rival, in the characters' memories), the state loses legitimacy
// (much more where parliament is supposed to decide), and if business opposed, owners hold back
// investment (business confidence). Dictatorships force more cheaply: fewer people decide.
const FORCE = {
  LEGIT_FREE: [6, 30],   // legitimacy lost in a free state: base + per unit of support shortfall
  LEGIT_DECREE: [2, 12], // ... where the regime rules by decree (no free elections, or an emergency)
  STAB: [1, 8],          // stability lost
  BACKLASH: [0.6, 2.5],  // each opponent's loyalty loss per point of its stake against the law: base + per shortfall
  BACKLASH_MAX: 25,
  CONF: 0.02,            // business confidence lost per point of business's stake against the law
};

// The mandate (governing without political capital, stage 4): not a currency but a modifier, from
// -1 to +1, on what forcing and broken promises cost. It is high after an election won or a new
// government's arrival (a honeymoon that fades), with growth and a war being won; low after failed
// bills, a war being lost, low legitimacy and long years in office.
const MANDATE = {
  HONEYMOON: 0.5, HONEYMOON_HALF: 12, // months
  GROWTH: 0.1,        // per point of annual growth per person, at most ±0.3
  WAR: 0.25,
  FAIL: 0.15, FAIL_MONTHS: 24,
  TENURE_FROM: 48, TENURE: 0.06, TENURE_MAX: 0.3, // per year in office beyond four
  LEGIT_FROM: 45,
  FORCE: 0.4,         // forcing costs × (1 − FORCE × mandate)
  PROMISE: 0.3,       // a broken promise costs × (1 − PROMISE × mandate)
};

// The mandate in one word, for the top bar and the Politics tab.
function mandateWord(m) { return m >= 0.4 ? 'strong' : m >= 0.1 ? 'fair' : m > -0.1 ? 'thin' : m > -0.4 ? 'weak' : 'exhausted'; }

function mandateParts(game, c) {
  const parts = [];
  const since = Math.max(c.mandateWin != null ? c.mandateWin : -1e9, c.leader && c.leader.since != null ? c.leader.since : -1e9);
  const age = game.month - since;
  if (since > -1e8) {
    const h = MANDATE.HONEYMOON * Math.pow(0.5, age / MANDATE.HONEYMOON_HALF);
    if (h >= 0.01) parts.push([c.mandateWin === since ? 'Fresh from an election victory' : 'A new government', h]);
  }
  const growthA = typeof yearlyOf === 'function' ? yearlyOf((c.growthAvg || 0) * 100) : (c.growthAvg || 0) * 1200;
  const gr = clamp(growthA * MANDATE.GROWTH, -0.3, 0.3);
  if (Math.abs(gr) >= 0.01) parts.push([gr > 0 ? 'The economy is growing' : 'The economy is shrinking', gr]);
  if (typeof isAtWar === 'function' && isAtWar(game, c.id) && c.warMomentum) parts.push([c.warMomentum > 0 ? 'Winning the war' : 'Losing the war', c.warMomentum > 0 ? MANDATE.WAR : -MANDATE.WAR]);
  const fails = (c.billFails || []).filter(m => game.month - m < MANDATE.FAIL_MONTHS).length;
  if (fails) parts.push([`${fails} bill${fails > 1 ? 's' : ''} voted down lately`, -MANDATE.FAIL * fails]);
  if (since > -1e8 && age > MANDATE.TENURE_FROM) parts.push([`${Math.floor(age / 12)} years in office`, -Math.min(MANDATE.TENURE_MAX, (age - MANDATE.TENURE_FROM) / 12 * MANDATE.TENURE)]);
  if (c.legitimacy < MANDATE.LEGIT_FROM) parts.push(['Low legitimacy', -(MANDATE.LEGIT_FROM - c.legitimacy) / 100]);
  // National goals pledged and met, or missed (journal.js), fading.
  const jm = typeof journalMandate === 'function' ? journalMandate(game, c) : 0;
  if (Math.abs(jm) >= 0.01) parts.push([jm > 0 ? 'A national goal met' : 'A national goal missed', jm]);
  return parts;
}

function mandateOf(game, c) { return clamp(mandateParts(game, c).reduce((s, p) => s + p[1], 0), -1, 1); }

function forceCosts(game, c, cat, opt) {
  const sup = lawSupport(game, c, cat, opt), short = Math.max(0, 0.5 - sup);
  const decree = GOVS[c.gov].elections !== 'free' || !!c.emergency;
  const L = decree ? FORCE.LEGIT_DECREE : FORCE.LEGIT_FREE;
  const mandate = mandateOf(game, c), mf = 1 - MANDATE.FORCE * mandate;
  const clout = interestClout(c), groups = [];
  for (const f of FACTION_KEYS) {
    const pref = lawPreference(c, cat, opt, f);
    if (pref >= 0) continue;
    const drop = Math.min(FORCE.BACKLASH_MAX, -pref * (FORCE.BACKLASH[0] + FORCE.BACKLASH[1] * short) * mf);
    if (drop < 0.5) continue;
    const ld = c.igLeaders && c.igLeaders[f];
    groups.push({ key: f, name: FACTIONS[f].name, icon: FACTIONS[f].icon, drop, clout: clout[f] || 0, base: !!GOVS[c.gov].base[f], leader: ld ? ld.name : null, pref });
  }
  groups.sort((a, b) => b.drop * b.clout - a.drop * a.clout);
  const biz = groups.find(x => x.key === 'business');
  return { support: sup, short, decree, mandate, legit: (L[0] + L[1] * short) * mf, stab: (FORCE.STAB[0] + FORCE.STAB[1] * short) * mf, groups, conf: biz ? Math.min(0.25, -biz.pref * FORCE.CONF * (1 + 2 * short)) : 0 };
}

function forceLaw(game, c) {
  const R = c.reform;
  if (!R) return { ok: false, msg: 'No reform is under way.' };
  if (R.cat === 'monetary' && R.opt === 'gold' && typeof goldBlocked === 'function') { const why = goldBlocked(game, c); if (why) return { ok: false, msg: why }; }
  const K = forceCosts(game, c, R.cat, R.opt);
  adjust(c, { legitimacy: -K.legit, stability: -K.stab });
  for (const x of K.groups) {
    c.factions[x.key] = clamp(c.factions[x.key] - x.drop, 0, 100);
    const ld = c.igLeaders && c.igLeaders[x.key];
    if (ld && c.leader && typeof rememberDeed === 'function') rememberDeed(game, ld, 'forced', c.leader, -2 * x.drop);
  }
  if (K.conf > 0 && c.econ && c.econ.conf != null) c.econ.conf = Math.max(0.3, c.econ.conf - K.conf);
  const name = LAW_CATS[R.cat].opts[R.opt].name;
  enactLaw(game, c, R.cat, R.opt);
  const rivals = K.groups.filter(x => x.leader).slice(0, 3).map(x => `${x.leader} of the ${x.name.toLowerCase()}`);
  logNews(game, `${c.name} ${K.decree ? 'decrees' : 'forces through'} "${name}" over the objections of ${K.groups.length ? K.groups.slice(0, 3).map(x => 'the ' + x.name.toLowerCase()).join(', ') : 'no one'}.`, 'gov', [c.id]);
  return { ok: true, msg: `"${name}" is ${K.decree ? 'decreed' : 'forced through'}.${rivals.length ? ` ${rivals.join(', ')} will not forget it.` : ''}` };
}

// AI governments force a bill their power base wants when it has stalled, if the backlash among
// their own backers is smaller than what the law gives them. Monthly, from tickLaws.
function aiForce(game, c) {
  const R = c.reform, g = GOVS[c.gov];
  if (!R || R.months < 6 || (R.support != null ? R.support : 1) >= 0.5) return false;
  if (!game.rng.chance(perStepChance(0.15))) return false;
  const K = forceCosts(game, c, R.cat, R.opt);
  let gain = 0, loss = 0;
  for (const f in g.base) gain += g.base[f] * Math.max(0, lawPreference(c, R.cat, R.opt, f));
  for (const x of K.groups) if (g.base[x.key]) loss += g.base[x.key] * x.drop;
  // Legitimacy weighs on a free state's government; decree regimes care less.
  loss += K.legit * (K.decree ? 0.2 : 0.6);
  if (gain <= loss) return false;
  return forceLaw(game, c).ok;
}

function lawAction(game, action, arg) {
  const c = game.countries[game.player], R = c.reform;
  if (!R) return { ok: false, msg: 'No reform is under way.' };
  if (action === 'abandon') {
    const pr = (c.promises || []).find(x => x.kind === 'law' && x.cat === R.cat && x.opt === R.opt);
    if (typeof firmsBillEnds === 'function') firmsBillEnds(game, c, R, false);
    c.reform = null;
    if (pr) { breakPromise(game, c, pr); return { ok: true, msg: `The bill is withdrawn, and with it our promise to the ${FACTIONS[pr.f].name}. They will not forget it.` }; }
    return { ok: true, msg: 'The bill is withdrawn.' };
  }
  if (action === 'decree') return forceLaw(game, c);
  if (action === 'promise') return lawPromise(game, c, arg);
  if (action === 'deal') return lawDeal(game, c, arg);
  return { ok: false, msg: 'No such action.' };
}

// What each interest group most wants changed.
function interestDemand(c, f) {
  ensureLaws(c);
  const laws = c.laws, hasPain = typeof painPull === 'function';
  let best = null, bv = 3;
  for (let ci = 0; ci < LAW_KEYS.length; ci++) {
    const cat = LAW_KEYS[ci], opts = LAW_CATS[cat].opts, curKey = laws[cat];
    const curBase = opts[curKey].fx[f] || 0;
    const isMon = cat === 'monetary' && hasPain;
    const curPain = isMon ? painPull(c, curKey, f) : 0;
    for (const opt in opts) {
      let v = (opts[opt].fx[f] || 0) - curBase;
      if (isMon && opt !== curKey) v += painPull(c, opt, f) - curPain;
      if (v > bv) { bv = v; best = { cat, opt }; }
    }
  }
  return best;
}

// The least loyal interest group that wants a law changed.
function petitionTarget(c) {
  let best = null;
  for (const f of FACTION_KEYS) {
    if (c.factions[f] > 45) continue;
    const d = interestDemand(c, f);
    if (d && (!best || c.factions[f] < c.factions[best.f])) best = { f, cat: d.cat, opt: d.opt };
  }
  return best;
}

// ------------------------------------------------------------------ interest-group leaders
// Each group is led by a character. Moderates keep their group close to the
// government; radicals agitate, and a radical leading an angry group can call
// its people into the streets. c.igLeaders = { faction: character }

function ensureIGLeaders(game, c) {
  c.igLeaders = c.igLeaders || {};
  for (const f of FACTION_KEYS) if (!c.igLeaders[f]) c.igLeaders[f] = makeIGLeader(game, c, f);
  return c.igLeaders;
}

function makeIGLeader(game, c, f) {
  const ch = makeCharacter(game, c, { role: 'igLeader', faction: f });
  ch.ig = f;
  ch.stance = game.rng.chance(c.factions[f] < 40 ? 0.5 : 0.25) ? 'radical' : 'moderate';
  return ch;
}

function tickIGLeaders(game, c) {
  const L = ensureIGLeaders(game, c), rng = game.rng;
  for (const f of FACTION_KEYS) {
    const ch = L[f];
    const loy = c.factions[f];
    if (ch.stance === 'radical') {
      if (loy < 50) c.factions[f] = clamp(loy - 0.12 * (ch.skills.cha / 5), 0, 100);
      if (loy < 25 && rng.chance(0.012)) {
        adjust(c, { unrest: 6, stability: -2 });
        logNews(game, `${ch.name} leads the ${f === 'business' ? 'businessmen' : FACTIONS[f].name.toLowerCase()} into the streets of ${c.name}.`, 'crisis', [c.id]);
        if (isPlayer(game, c)) notify(game, `${FACTIONS[f].name} Take to the Streets`, `${ch.name}, the radical leader of the ${FACTIONS[f].name.toLowerCase()}, has called mass demonstrations. Unrest +6.`, { charId: ch.id });
      }
      if (loy > 60 && rng.chance(0.02)) ch.stance = 'moderate';
    } else {
      c.factions[f] = clamp(loy + (50 - loy) * 0.004 * (ch.skills.cha / 5), 0, 100);
      if (loy < 30 && rng.chance(0.015)) ch.stance = 'radical';
    }
    // Leaders retire or are pushed aside now and then.
    if (rng.chance(1 / 200) || ch.age > 78) L[f] = makeIGLeader(game, c, f);
  }
}

// Acting on an interest group's leader costs what it really costs (governing without political
// capital, stage 5): co-opting buys a seat on a government council (a salary from the treasury) and
// angers the group's radical wing, who see their leader bought; a smear needs no capital but can be
// exposed where the press is free.
const IG_ACTIONS = registerActionTable('ig', {
  coopt: {
    name: 'Co-opt', money: 0.001,
    desc: 'Bring the leader into the fold with a seat on a government council: they turn moderate. It costs a salary (0.1% of GDP), −2 approval, and the group\'s radical wing grows angrier (+10 radicalism).',
    targetKey: f => f,
    check: (game, c, f) => (!(c.igLeaders && c.igLeaders[f]) ? 'Unknown leader.' : null),
    run(game, c, f) {
      const ch = ensureIGLeaders(game, c)[f];
      ch.stance = 'moderate'; adjust(c, { approval: -2 }); c.factions[f] = clamp(c.factions[f] + 3, 0, 100);
      const k = typeof MOVEMENT_KEYS !== 'undefined' ? MOVEMENT_KEYS.find(x => MOVEMENT_IG[x] === f) : null, m = k && c.movements && c.movements[k];
      if (m) m.radicalism = clamp((m.radicalism || 0) + 10, 0, 100);
      return `${ch.name} accepts a seat on a government council and tones it down.${m ? ` The ${MOVEMENTS[k].name} call it a betrayal.` : ''}`;
    },
  },
  discredit: {
    name: 'Discredit',
    desc: 'Smear the leader until the group replaces them: −6 loyalty, −2 legitimacy. With a free press, the smear is exposed one time in three: −8 more legitimacy and the group turns further against us.',
    targetKey: f => f,
    check: (game, c, f) => (!(c.igLeaders && c.igLeaders[f]) ? 'Unknown leader.' : null),
    run(game, c, f) {
      const ch = ensureIGLeaders(game, c)[f];
      for (const k in c.movements || {}) if (c.movements[k].leader === ch) c.movements[k].leader = null;
      c.igLeaders[f] = makeIGLeader(game, c, f);
      adjust(c, { legitimacy: -2 });
      c.factions[f] = clamp(c.factions[f] - 6, 0, 100);
      const exposed = c.laws.press === 'free' && game.rng.chance(SMEAR_EXPOSED);
      if (exposed) { adjust(c, { legitimacy: -8 }); c.factions[f] = clamp(c.factions[f] - 6, 0, 100); logNews(game, `The press exposes a government smear campaign in ${c.name}.`, 'gov', [c.id]); }
      return `${ch.name} is disgraced. The ${FACTIONS[f].name.toLowerCase()} choose ${c.igLeaders[f].name} (${c.igLeaders[f].stance}) instead.${exposed ? ' But the papers have the story of who was behind it.' : ''}`;
    },
  },
});
const SMEAR_EXPOSED = 1 / 3;

function igActionList(game, c, f) {
  if (!(c.igLeaders && c.igLeaders[f])) return [];
  return listActions(game, c, IG_ACTIONS, f, { scope: 'ig' });
}

function igAction(game, f, action) {
  const c = game.countries[game.player];
  const ch = ensureIGLeaders(game, c)[f];
  if (!ch || !IG_ACTIONS[action]) return { ok: false, msg: 'Unknown action.' };
  return performAction(game, c, IG_ACTIONS, action, f, { scope: 'ig' });
}

// Paying an interest group's price (winners.js, interestPrices): their bill goes before parliament or
// the power base, or the policy they asked for is set. Nothing is bought with political capital and no
// loyalty is handed out: the group warms as the bill passes or as its loyalty drifts to its new target.
// A radical leader whose price is paid may soften. The player and AI governments use the same path.
function payInterestPrice(game, c, f, kind) {
  const P = interestPrices(game, c, f).find(x => x.kind === kind);
  if (!P) return { ok: false, msg: 'They ask nothing of that kind.' };
  const ch = c.igLeaders && c.igLeaders[f], F = FACTIONS[f];
  if (kind === 'law') {
    if (P.blocked) return { ok: false, msg: P.blocked };
    const r = proposeLaw(game, c, P.cat, P.opt);
    if (!r.ok) return r;
  } else {
    c.policy[P.key] = P.to;
    clampPolicy(c.policy);
  }
  c.prices = c.prices || {};
  c.prices[f] = { kind, month: game.month };
  makePromise(game, c, f, P);
  const soft = ch && ch.stance === 'radical' && game.rng.chance(0.3);
  if (soft) ch.stance = 'moderate';
  const what = kind === 'law' ? `a bill for "${P.name}" goes forward` : `${P.label.toLowerCase()} ${P.to > P.from ? 'rises' : 'falls'} to ${policyLabel(P.key, P.to)}`;
  logNews(game, `${c.name} meets the price of the ${F.name.toLowerCase()}: ${what}.`, 'gov', [c.id]);
  return { ok: true, msg: `${what[0].toUpperCase() + what.slice(1)}. ${kind === 'law' ? `The ${F.name} warm to us as it passes.` : `The ${F.name}' loyalty drifts toward its new target over the months.`}${soft ? ` ${ch.name} softens: a moderate now.` : ''}` };
}

// Promises (governing without political capital, stage 2). A price paid is a promise: to see the
// group's bill through, or to keep the policy it asked for for two years. Keeping it ties the
// government's hands; moving the slider back, or withdrawing the bill, breaks it. A broken promise
// costs the group's loyalty at once, and its leader remembers it for years (agency.js memories):
// they distrust the government, may turn radical, and the group asks more next time.
// c.promises = [{ f, kind, key, to, dir, cat, opt, month, until, leader }]
const PROMISE = {
  MONTHS: 24,       // how long a policy promise binds
  BROKEN: 10,       // loyalty the group loses at once when a promise is broken
  RADICAL: 0.5,     // the chance a moderate leader turns radical over a broken promise
  TOL: 1e-6,
  DISTRUST: 1.5,    // a betrayed group asks this much more (its price must lift its target this much further)
  DISTRUST_MONTHS: 60,
  CONSIDER: 12,     // months a group waits for a bill the government promised to consider (a petition)
};

function makePromise(game, c, f, P) {
  c.promises = (c.promises || []).filter(x => !(x.f === f && x.kind === P.kind && (P.kind === 'law' || x.key === P.key)));
  const ld = c.igLeaders && c.igLeaders[f];
  const pr = { f, kind: P.kind, month: game.month, leader: ld ? ld.id : null };
  // A law promise with a deadline is a pledge to bring the bill forward (a petition considered):
  // it is broken if no bill comes by then, and becomes an ordinary law promise once one does.
  if (P.kind === 'law') Object.assign(pr, { cat: P.cat, opt: P.opt }, P.until != null ? { until: P.until } : {});
  else Object.assign(pr, { key: P.key, to: P.to, dir: P.to >= P.from ? 1 : -1, until: game.month + PROMISE.MONTHS });
  c.promises.push(pr);
  return pr;
}

// Is a policy promise broken by a policy (the sliders as they stand, or a policy being considered)?
function promiseBrokenBy(pr, policy) {
  return pr.kind === 'policy' && !pr.pending && pr.dir * ((policy[pr.key] || 0) - pr.to) < -PROMISE.TOL - (RATE_KEYS[pr.key] ? 0.0049 : 0.049);
}

// The promises a policy would break (for the sliders' card and the AI).
function promisesBrokenBy(c, policy) { return (c.promises || []).filter(pr => promiseBrokenBy(pr, policy)); }

// Who a promise was made to, for the interface: an interest group, or a party (a budget's promise, budgetbill.js).
function promiseHolder(c, pr) {
  if (pr.f && FACTIONS[pr.f]) return { name: FACTIONS[pr.f].name, icon: FACTIONS[pr.f].icon };
  const party = pr.party != null && (c.parties || []).find(p => p.id === pr.party);
  return { name: party ? party.name : pr.who || 'a party', icon: '🏛', party: true };
}

function breakPromise(game, c, pr) {
  c.promises = (c.promises || []).filter(x => x !== pr);
  if (pr.party != null && !pr.f) {
    // A promise to a party: they will not take our word for five years, and a free state's public
    // sees a pledge broken (budgetbill.js, promises for a budget).
    const H = promiseHolder(c, pr), free = GOVS[c.gov].elections === 'free';
    c.partyDistrust = c.partyDistrust || {};
    c.partyDistrust[pr.party] = game.month;
    if (free) adjust(c, { legitimacy: -BUDGET_BILL.PARTY_BROKEN });
    logNews(game, `${c.name} breaks its promise to the ${H.name} on ${POLICY_LIMITS[pr.key].label.toLowerCase()}.`, 'gov', [c.id]);
    if (isPlayer(game, c)) notify(game, 'A Broken Promise', `We have broken our promise to the ${H.name} on ${POLICY_LIMITS[pr.key].label.toLowerCase()}. They will not take our word again for five years${free ? `, and legitimacy falls by ${BUDGET_BILL.PARTY_BROKEN}` : ''}.`);
    return;
  }
  const F = FACTIONS[pr.f], ld = c.igLeaders && c.igLeaders[pr.f];
  const cost = brokenPromiseCost(game, c);
  c.factions[pr.f] = clamp((c.factions[pr.f] == null ? 50 : c.factions[pr.f]) - cost, 0, 100);
  if (ld && typeof rememberDeed === 'function' && c.leader) rememberDeed(game, ld, 'promiseBroken', c.leader, -30);
  if (ld && ld.stance !== 'radical' && game.rng.chance(PROMISE.RADICAL)) ld.stance = 'radical';
  c.distrust = c.distrust || {};
  c.distrust[pr.f] = game.month;
  const what = pr.kind === 'law' ? `to ${pr.until != null ? 'bring forward' : 'pass'} "${LAW_CATS[pr.cat].opts[pr.opt].name}"` : `on ${POLICY_LIMITS[pr.key].label.toLowerCase()}`;
  logNews(game, `${c.name} breaks its promise to the ${F.name.toLowerCase()} ${what}.`, 'gov', [c.id]);
  if (isPlayer(game, c)) notify(game, 'A Broken Promise', `We have broken our promise to the ${F.name} ${what}. Their loyalty falls by ${Math.round(cost)}${ld ? `, and ${ld.name} will remember it for years` : ''}. They will ask more of us next time.`);
}

// What a broken promise costs the group's loyalty: less with a strong mandate, more with a weak one.
function brokenPromiseCost(game, c) { return PROMISE.BROKEN * (1 - MANDATE.PROMISE * mandateOf(game, c)); }

function keepPromise(game, c, pr) {
  c.promises = (c.promises || []).filter(x => x !== pr);
  const ld = c.igLeaders && c.igLeaders[pr.f];
  if (ld && ld.id === pr.leader && typeof rememberDeed === 'function' && c.leader) rememberDeed(game, ld, 'promiseKept', c.leader, 15);
}

// Does a group distrust the government after a broken promise? (0..1, fading over five years)
function distrustOf(game, c, f) {
  const m = c.distrust && c.distrust[f];
  return m == null ? 0 : Math.max(0, 1 - (game.month - m) / PROMISE.DISTRUST_MONTHS);
}

// Monthly (politics): bills promised are kept when they pass and resolved when they fail; policy
// promises are kept when their time runs out and broken when the policy moved back.
function tickPromises(game, c) {
  if (!c.promises || !c.promises.length) return;
  for (const pr of c.promises.slice()) {
    if (pr.kind === 'law') {
      const debated = c.reform && c.reform.cat === pr.cat && c.reform.opt === pr.opt;
      if (c.laws[pr.cat] === pr.opt) keepPromise(game, c, pr);
      else if (debated) delete pr.until; // the pledged bill is before parliament: from now on a failed vote is no betrayal
      else if (pr.until != null) { if (game.month >= pr.until) breakPromise(game, c, pr); } // pledged, not yet brought forward
      else c.promises = c.promises.filter(x => x !== pr); // tried and failed: no betrayal
    } else if (pr.pending && pr.lawBill != null) {
      // A law's promise waits for its bill; one whose bill failed or was withdrawn lapses (settleLawPromises).
      if (!c.reform || c.reform.cat + ':' + c.reform.opt !== pr.lawBill) c.promises = c.promises.filter(x => x !== pr);
    } else if (pr.pending) {
      // A budget's promise waits for its bill; one whose bill is gone lapses (settleBudgetPromises, budgetbill.js).
      if (!c.budgetBill || c.budgetBill.month !== pr.budget) c.promises = c.promises.filter(x => x !== pr);
    } else if (promiseBrokenBy(pr, c.policy)) breakPromise(game, c, pr);
    else if (game.month >= pr.until) keepPromise(game, c, pr);
  }
}

// A policy value as the sliders show it.
function policyLabel(k, v) { return RATE_KEYS[k] ? Math.round(v * 100) + '%' : v.toFixed(1) + '% of GDP'; }

// Interest-group loyalty weighted by each group's clout.
function cloutLoyalty(c) {
  const cl = interestClout(c);
  let s = 0, w = 0;
  for (const f of FACTION_KEYS) { s += c.factions[f] * cl[f]; w += cl[f]; }
  return w ? s / w : avgLoyalty(c);
}

function game_cultureOf(c) { return c.culture == null ? null : c.culture; }

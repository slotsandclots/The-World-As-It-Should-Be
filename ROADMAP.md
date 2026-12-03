# Roadmap

Where the game is going. Sizes are rough: **S** = a session, **M** = a few, **L** = a major milestone.

**Priorities** (see the design philosophy below for how we build):
1. The economic and social simulation comes first.
2. Politics is just as central.
3. The military strategy layer is developed after those.

The order at the end of this file follows these priorities, with the economic foundation (money and credit) laid before the social layer that depends on it.

## Questions for the owner

Open questions about where the game should go, in plain language, each with the default in place until the owner answers. Code and balance decisions are not asked here.

- **Should the year in review open by itself every January?** On the first of January the newspaper now opens a special edition about the year just ended. *Default:* it opens by itself every January, and the player can turn it off with one click. The alternative is to keep it in the News tab only, so it never interrupts play.
- **Should the harder difficulty levels keep giving the AI flat bonuses?** Hard and Brutal make AI nations produce more (`aiProd`) and field bigger armies (`aiArmy`) by a fixed percentage (`balance.js`), which breaks design rule 6 (the AI plays the same game). *Default:* keep them for now, as an openly stated difficulty setting. The alternative is to make the AI stronger through things the player also has: better starting institutions and technology, steadier leaders, smarter budgets. That is more work and a truer test of the simulation.
- **Should a democracy be able to force a vote through parliament?** Any bill can now be forced through. Autocracies decree it. In a free state the government forces the vote, through whips and emergency procedure. It costs no political capital, but legitimacy falls steeply (6 + 30 × the shortfall, against 2 + 12 × the shortfall under decree), and every opponent loses loyalty and remembers. *Default:* yes, at that steep price, so a democracy can push through a bill it believes in and pay for it at the next election. The alternative is to let only decree regimes (and a democracy under emergency rule) force bills, so a democracy's only paths are deals, promises and the mandate.

- **Should the academy choose the next research project by itself?** When a project finishes and the player has queued nothing, the academy now picks the next one by the government's tastes and the inventors' fields, as AI nations do. *Default:* on in new games, and the player can turn it off on the Research tab, so research never sits idle. The alternative is off by default, as before, so the player always picks.
- **Should windows be scheduled now?** The owner asked again in the second play-test for small windows that open on a click, as in Victoria. *Default:* they stay unscheduled until "Political economy" has settled the screens, as decided in November. The alternative is to schedule a first step now: country, province and war panels opening as small movable windows over the map, while the tabs stay as they are.

- **Should shortages be the normal state of the world, or events with a cause?** Today most nations are short of most goods most of the time: oil, arms, steel, timber and coal are often only half covered, because the world as a whole makes too little of them and nations can buy only a small part of what they lack abroad. Bread and clothing are the exceptions. *Default:* left as it is for now; only bread and clothing shortages raise an alert. The alternative, for the deeper economy (4d): a world where goods are usually in supply and a shortage is news with a cause you can act on (a war, a blockade, a bad harvest, a weak currency), which is also what would make trade deals and export bans matter.

**Decided:**
- **People can die, flee and be driven out** (December 2026). Famine is modelled as mass death and flight, not a simple event; migration costs lives (and skills) on the way; refugees from war are a real flow the receiving nation must decide about; and expulsion, deportation and massacre are options for governments able to do them, with heavy visible consequences, used by the AI by the same rules. See "Populations in motion".
- **Cartographic paper atlas zoomed out, sculpted relief zoomed in** (November 2026). The map combines an antique parchment atlas view when zoomed out (pastel political interiors, rich watercolor inner border wash, crisp ink coastlines, graticules, engraved sea labels and compass rose, curved serif country names) with a sunlit 3D physical relief world when zoomed in (sculpted mountain ridges, procedural biomes and rivers, turquoise coastal shallows, translucent political glaze and crisp border ribbons). See "Visuals and presentation".
- **Superpowers come from competition** (November 2026). No hard limit of two: superpower status is earned, and a bipolar world should usually form because the two leaders pull a third contender into one camp or grind it down. It can still break (a third pole rising, a superpower collapsing). See "From the first play-test".
- **Trade gets real tools, not modifiers** (November 2026). Trade today is too hidden and feels half-baked, with little for the player to do. The overhaul makes it visible and gives the player concrete instruments that act on goods, prices, reserves and partners, never flat stat bonuses. See "From the first play-test".
- **Pie charts, then windows** (November 2026). Pie (donut) charts where shares matter come right after "Political economy" (Order item 13b); movable windows and other customization of the interface stay on the roadmap, unscheduled. See "Visuals and presentation".
- **Governing without political capital** (November 2026). Political capital as a currency goes: it makes politics a matter of waiting and clicking (measured: AI nations sit at the cap 81% of the time and never fall below 15; the owner sits at 100 too). What a government can do comes from the political systems themselves: forcing a decision makes named enemies, a deal makes promises that bind, and a mandate decides what each costs. The most emergent design was chosen. See "Political economy", step 5.
  - **Dictatorships are easier to govern,** because they hold the power: few people to satisfy (the army, the party, the court), decrees that take effect at once. Their danger comes from the same few, who can remove them, and from governing half-blind when the press is muzzled.
  - **About five big decisions a year,** of varying weight, arriving from crises, demands, partners' asks, opportunities and the government's own reforms; routine matters run without the player.
  - **Promises are possible and costly:** keeping one ties the government's hands, breaking one costs that group's trust for years.
  - **Finish the retirement with cooldowns, within reason** (December 2026): every remaining action that costs capital becomes a real cost plus a cooldown the player can see, long enough that it cannot be spammed and short enough to stay useful; the meter is removed last. The plan and its order are in step 5 ("The plan to finish it"), with a shared action system as its step 0 (see "Consolidating the systems").
- **It is a political simulator** (November 2026). The economy is modelled in depth, but it is the engine underneath: the player feels it through politics. Every economic choice has visible winners and losers, and every economic crisis becomes a political decision. War stays, as the extreme end of politics rather than a game of its own, and moves later in the order. See "Political economy" and design rule 9.
- **The gold standard stays as it is** (November 2026). Most nations on gold are forced off within 40 years when they cannot pay for their imports, as between the world wars; bank lending lets more parities hold. No change wanted.
- **Revenge wars stay rarer** (November 2026). Since bloc partners decide whether to join, fewer alliances of defeated nations form, and wars of revenge are less common. Keep it that way; a shared grievance does not need to count for more.
- **Substitutes, yes, the concrete way** (November 2026). Nations short of a good switch to close alternatives and can build costly synthetic industries, as described under 4d. No abstract "substitute" good.
- **Borrowing abroad should hurt** (November 2026). State bonds sold abroad drain foreign currency like any other foreign payment, even though the world gets somewhat more financial stress (banking crises, depressions, wars) from it. Crises are what make conflict in this world; a world that is too stable would be boring.
- **Playing tall must be possible** (November 2026). A prudent, peaceful nation should be able to stay stable and grow powerful through prosperity, finance and trade, while the world around it stays stormy. See "Playing tall".
- **The tick rework now, before more features** (November 2026). The simulation moves to systems on their own rhythms (weekly markets, money and payments; monthly production, pops and politics; yearly slow systems), as Victoria 3 does, so the world really moves within the month. It comes before the rest of Milestone 4, so new features are tuned for it from the start. The 3-hour work-mode runs carry it out. See "Time and pacing", stage 2.
- **Diplomacy and trade before national focuses** (November 2026). Deeper diplomacy and trade come first. Long-term national goals come as national programmes drawn from a nation's real situation, not scripted focus trees. See "Deeper diplomacy and trade" and "National programmes".

## From the first play-test (November 2026)

The owner's notes from a 15-minute play-test, checked against the code. Each item says what exists today, what to build and where it goes in the Order. Nothing here is built yet.

- ✅ **A construction queue** (S, first pass: `E.queue`, `runQueue`, economy.js). An order the state cannot pay for yet (fund empty, treasury at its borrowing limit of a year's GDP) joins a queue instead of being refused; each month the queue starts what it can, in order, before the ministries spend the fund, so a project that cannot be paid for holds up the ones behind it. The Industry card lists the queue with each project's cost and what is still short; orders can be moved, cancelled (nothing spent yet) and given a province; a project under way can be stopped for half its cost back. AI nations do not queue (fingerprints of AI-only worlds identical to main). *Still to do:* the full construction screen with every project (state, private, housing), and the pace of building limited by real construction capacity once 4c's labor market exists. *Was:* the Industry & construction card in the Economy tab lists projects under construction, but every project starts at once when it is paid for (`orderBuilding`, `economy.js`), so there is nothing to queue or reorder. *Plan:* a construction screen with every project, state, private and housing, its province, funder, cost and months left; the player's own projects in a queue that waits for money instead of refusing, reorderable and cancellable (with a partial refund). Later, with labor in 4c, the pace of building is limited by real construction capacity (steel, timber and laborers on hand), so the queue becomes a real constraint, as in rule 2. It also serves the Outliner (Quality of life).
- ✅ **Building in the province of our choice** (S, first pass: `buildSites`, `orderBuilding(game, t, province)`). The Industry card has a building and province picker showing each province's peasants, its room for a resource building and the cost there (a special economic zone builds cheaper), with "where the ministries advise" as the default; queued orders can change province too. *Still to do:* a "build here" list in the province panel, and the region's unemployment once labor is regional (4c). *Was:* the state always builds in the province with the most peasants, or the most free land for a resource building (`buildingProspects`). *Plan:* a "build here" list in the province panel and a province picker on the build button, showing each province's free resources, cost and the region's unemployment. The ministries' automatic choice stays the default. It matters more once infrastructure per province (4d) makes location change the return.
- **Revolutions you can fight, and civil wars** (M). *Today:* when a crisis roll fires, the regime falls at once (`checkCrisis`, `changeGovernment`, `sim.js`), and separatist regions leave without a war (`secede`, `federal.js`). *Plan:*
  - **An uprising first, not a fall:** a revolution starts as a rising led by the most aggrieved interest group (or a dissident, or a movement), and the government chooses: crush it, negotiate (concede its demanded law, bring its leader into government), or step down.
  - **Crushing it depends on real forces:** the army's and police's loyalty (the soldiers' interest group, the officer characters), how many of the rebels' pops are in arms, and whether a foreign patron arms them (the existing "fund rebels" action).
  - **If it is crushed,** the government stays and the group loses its leaders (arrested or exiled characters), its organization and its clout for years, through the existing interest-group and character systems, not a flat penalty. Its grievance lives on as radicalism and martyrs, so repression stores up the next crisis (rule 1, things that build up).
  - **If it fails to crush it,** civil war. The country splits by where the rebels hold sway: each province goes to the side whose supporting pops (the rebel group's classes, weighted by clout and local unrest) are stronger there, and the army splits by the loyalty of its commanders. The rebel side becomes a nation of its own through `releaseNation` and fights with the existing war layer; the winner reunites the country, a stalemate can end in a lasting split. Foreign powers may back either side.
  - **The AI faces the same** (rule 6): AI governments choose by their politics, and civil wars between AI nations are visible in the news and on the map.
  - **Measure:** regime changes per world near today's, civil wars a minority of revolutions, and no runaway fragmentation.
  - **Where:** after "Political economy" (Order item 13c), since it builds on interest groups' demands and the government's power base. Manpower from the pops (item 15) later makes the army split real.
- **Great powers: their own screen, map modes and actions** (M). *Today:* great powers are simply the strongest quarter of the world by army and economy (`greatPowers`, `worldwar.js`), shown as a badge. *Plan:* with spheres of influence (item 16), which already make great-power status earned and spheres a map mode: a great-power screen ranking the powers by economy, arms, sphere and prestige, a spheres map mode and a rivalries map mode, and actions only great powers can take (guarantees, mediating peace, lending with conditions, calling conferences), all through existing systems and used by the AI. The bloc system becomes their main tool: a power leads a bloc, its sphere is where its influence leads.
- **Superpowers and a cold war** (M, later). Past a threshold (a large share of world output and arms, and the biggest spheres), a great power becomes a superpower. When two face each other, a cold war mode switches on: an arms race (spending, technology), competition for clients (coups, loans, aid, proxy wars, arming rebels), and a high cost to war between the two directly. There is no hard limit (the owner's decision): two is the usual outcome of competition, because a third contender is drawn into one camp or ground down, but it is not guaranteed. **Measure:** across many worlds, a two-superpower world forms in most runs by mid-game, and in some it breaks. *Where:* with the eras (Milestone 6, which already lists "a cold war of blocs"), after spheres.
- ✅ **Unrest per province** (S, first pass: `tickProvinceUnrest`, `provinceUnrest`, balance.js). Each part of the national unrest target is spread over the provinces by where its cause lies: the poverty of the lower classes by each province's own poor, unemployment by where the wage earners are, occupied and unintegrated land, separatist regions, special economic zones, minority grievance, slums, and movements and dissidents in the towns; approval, the regime's ideology, war weariness, the cabinet and laws fall evenly. The provinces, weighted by their people, add up to the nation's unrest exactly, so the national meter and the balance are unchanged (it reads the simulation, no dice). Shown as an Unrest map mode, in the province panel (with its main causes) and in the map tooltip. *Next:* uprisings that start in the most restless provinces, and the civil-war split reading it.
- **Stability is national, not per province.** That follows rule 4 (fewer, clearer meters), and it should stay one national meter. But where it comes from should be local: an **unrest level per province**, from its own pops' living standards, jobs, peoples and separatism (occupied provinces already have one in `balance.js`), adding up to national unrest. Shown as a map mode, it tells the player where trouble is, and it is what the civil-war split above reads. *Where:* with the revolutions item; it can come first, as its own S–M step.
- **Trade, revamped** (M each; the owner's decision: real tools, not modifiers). *Today:* bilateral flows and a Trade map mode exist, but trade is too hidden and there is little to do with it; substitutes, asymmetric tariffs and routes are planned in 4d, and agreements and embargoes in "Deeper diplomacy and trade". *Plan, in two steps:*
  - **Make it visible first** (S–M) ✅ *first pass (Trade tab: shortages with named causes, imports and exports by good, main supplier, who leans on us, partner donuts, monthly `tradeBalance` history in `recordHistory` plotted over 20 years).* *Still to do:* there are no blockades or embargoes yet, so a shortage's causes are the real ones today (no producer, a world-wide shortage, a weak currency or empty reserves, closed trade from war or tariffs, leaning on one supplier); add "blockade" and "embargo" causes when those exist. ✅ *Alerts that name the cause of a shortage and link to the good* (`gatherAlerts`, alerts.js): a "Shortages" chip in the alert bar when grain or clothing falls under 85% of demand, each line naming the good, how much of demand is met and its main cause ("Grain: only 62% of demand met. No nation we can reach has any to sell us"); a click opens the Trade tab on the worst of them, with every cause, who sells it to us and who leans on us. Only the staples: measured on 3 worlds × 20 years, grain was never under 85% and clothes 15% of the time, while most other goods are under it half the time or more (arms 80%, steel 82%, tools 77%), so alerting on them would never go dark. *Next:* an alert when any good's shortage is new or deepening, which needs the game to keep each good's fulfillment over time (a small simulation step); and the persistent shortages themselves, for 4d. *Looked into* (2 worlds × 20 years, 12 nations, sampled twice a year; read-only): (1) **trade fills almost none of a gap**: averaged over nations, the share of demand met is within 1–3 points of what each nation makes itself, for every good, even where the world as a whole has more than it wants (luxuries: world demand 0.85 of supply, yet 73% met against 70% from home production; clothes 0.88, 88% against 86%), because only a share of a gap can be bought abroad (`tau`, openness: tariffs, war, few trade agreements) and that share is small; (2) **the world itself is short of several goods**, demand over supply by 10–100%: oil 2.0, timber 1.5, fish and fuel 1.3, coal and steel 1.2, arms 1.1, while world prices never reached their cap (the price rises 0.6 × the gap's log, which does not close it). Together these make "short" the normal state for most goods (oil 50% met, arms 56%, steel 56%). *For 4d:* decide whether demand should bend to price more (substitutes, less buying when dear), supply respond faster to high prices, and openness be larger by default, so that shortages become events with causes rather than the background; this is also what would make the player's trade tools matter. Original plan: a Trade screen of its own, not a card in the Market tab. Imports and exports by good and partner; for each good, where our supply comes from, who depends on us, and why it is short (no producer, a weak currency, a blockade, a partner's embargo). Alerts that name the cause of a shortage and link to the good. A trade-balance chart over time.
  - **Then the tools,** each acting on goods, prices, reserves or partners, never a flat bonus, and each with winners and losers shown before the choice (rule 9):
    - *tariffs per good and per partner* (asymmetric tariffs, 4d): protect an industry and its workers at the cost of consumers and the partner's goodwill;
    - *export bans and quotas:* keep grain at home in a famine, or deny a rival oil; the exporters lose their sales and say so politically;
    - *trade agreements with named partners,* clause by clause: lower tariffs on chosen goods, guaranteed supply, payment terms; the partner's AI weighs each clause;
    - *state purchase contracts and strategic stockpiles:* buy a good ahead of need (real goods held in a stock, paid from the treasury), release it in a shortage;
    - *export subsidies and credit for exporters:* real money from the budget, cheaper goods abroad, a fight with the partner whose industry loses;
    - *embargoes and sanctions,* alone or with a bloc, against a rival who lacks a good;
    - *ports, merchant fleets and trade routes* (with infrastructure per province and step 2 of the trade view): where trade can physically go and what it costs.
  - **The AI uses every tool** (rule 6), so the player faces other nations' tariffs, bans and embargoes.
  - **Where:** the Trade screen can come early, with the quick wins; the tools follow 4d and "Deeper diplomacy and trade" (Order items 14 and 17).
- ✅ **Automatic research** (S, first pass: `academyChoice`, `queueResearch`, tech.js). The player has a research queue of up to five projects (a queued project waits for its prerequisites) and a "let the academy choose" toggle, on by default in new games, which picks the next project as an AI government does (its tastes and its inventors' fields) when the queue is empty. The Research tab shows the queue and the toggle, and a notice says what the scientists turn to next and why. AI nations choose as before (balance reports identical). *Was:* the AI already picks its research by its government's tastes and its inventors' fields (`tickResearch`, `tech.js`), but the player's research sits idle when a project finishes. *Plan:* a "let the academy choose" toggle, like the one the state investment fund already has, using the AI's choice; plus a short research queue.
- **A much bigger technology tree** (M to L). *Today:* 19 technologies in 5 fields, most of them flat bonuses (+12% factory output, +2 approval), which goes against rule 2. *Plan:* a larger tree, roughly 80–120 technologies across eras, where technologies unlock real things: production methods (Milestone 4), new buildings and goods (electricity, synthetics), laws and institutions, and military doctrines (Milestone 5). Flat approval bonuses go. Technology also spreads: from trade partners, universities and émigrés, and later by espionage (Milestone 8), so backward nations can catch up. *Where:* with production methods in Milestone 4 (item 14), then each era's share with Milestone 6.
- **A fantasy conversion** (L, much later). Most of the world is data: goods, buildings, peoples, names, governments, technologies and the map generator. A fantasy setting would be a second data set (races as peoples, magic as a good and a technology field, new governments) on the same simulation, so the economy and politics still work. *Where:* under "Ways to play", after eras and scenarios, which first make the game able to load different sets of goods, technologies and governments.

## From the second play-test (30 November 2026)

The owner's notes from a Hard-difficulty game (36 nations, large Earth-regions map, save at 1958), checked against the code and the save. Each item says what exists today, what to build and where it goes.

- ✅ **A vassal became stronger than its overlord and broke free** (S, first pass: `subjectTreaty`, `independenceOdds`, empire.js). *Found in the save:* the player (Tirary, 8.6 M people) had made a near-equal neighbour (Navalara, 7.7 M people, 12 provinces against our 9) its vassal in a war. As a vassal, Navalara kept full control of its army. Its fascist government carried revanchism from that defeat, which pushed its military spending to 10.8% of GDP (the player's was 6.5%) while it ran deficits, and Hard difficulty adds 15% to every AI army. By 1958 it had 490,000 soldiers against our 310,000, 1.6× our strength, and its desire for independence was 76. Run on, it declares a war of independence within about a year, and the war grows into a world war. The overlord had no lever and no warning: the realm table showed only liberty and tribute. *Built:* vassals, puppets and colonies (the subjects that fight our wars) now sign disarmament clauses with their subjection, using the existing treaty mechanism (`c.treaty`, revanchism.js): military spending may not exceed 3% of GDP while they are subjects. A revanchist or bold subject can tear the clauses up, as defeated nations do after a world war. That costs it infamy and the overlord's goodwill, appears in the news, and the player is told when their own subject does it. The overlord now sees each subject's strength against its own in the realm table, its military spending and the limit in the subject panel, a warning when a subject could win a war of independence with the nations that hate us, and an alert when a subject's desire for independence passes 60. The same limits bind the player as a subject (rule 6). *Measured:* AI-only worlds are unchanged (the balance report, 6 worlds × 40 years, is identical to main: AI nations almost never take subjects, none in 8 worlds × 50 years). With a near-equal neighbour forced into vassalage on 10 Hard earth-regions worlds and run 15 years, 3 of 10 broke free (7 of 10 on main); no subject tore up its limit in those runs. *Side effects to watch:* a subject held at 3% of GDP has a weaker military interest group (more coup risk in juntas and fascist states), and contributes less to its overlord's wars; vassals much larger than their overlord still break free, as they should. *Still to do:* an overlord's action to demand disarmament again after the clauses are torn up, or to garrison troops in the subject; peace terms that warn when the nation being subjugated is nearly our equal. A save already past the point (like this one) still loses its vassal. Hard's flat AI army bonus also applies to subjects; it is part of the open question on difficulty bonuses.
- **No battles, no casualties on screen** (M). *Today:* battles are fought province by province (warfare.js) and every war counts its dead per nation (`war.dead`), but nothing shows either: a war card lists sides, occupied provinces, front sectors, strength, exhaustion and war score. *Plan, without waiting for the operational layer of Milestone 5:* a war screen with a battle log (where, who, the general, losses on each side, who held the province), casualties per nation and in total, a casualty chart over the war, and the dead counted in the news and the year in review. Later, the dead leave the pops (already a known gap). *Where:* a quick win, before Milestone 5; Milestone 5 then rebuilds it around armies you move.
- **Where are the wars?** (S). *Today:* the only sign of war on the map is the hatching of occupied provinces; a world war has no map view at all. *Plan:* a **Wars map mode**: every nation at war coloured by side (each war its own pair of colours, a world war's two camps in two colours), fronts drawn as lines, occupied land hatched in the occupier's colour, and a legend listing the wars with their sides, which can be clicked to open the war. The 3D map's front glows and plan arrows (Visuals) build on it. *Where:* with the quick wins.
- **Trade: "not sure how I'm supposed to interact with it"** (owner's note again). *Today:* the Trade tab shows shortages, partners and the balance, but the only thing the player can do is the national tariff slider. The tools are planned (see "Trade, revamped" above, the owner's decision). *Quick fix until the tools exist:* a line at the top of the Trade tab saying what the player can do today (the tariff, joining a trade bloc, building the producer of a short good, improving relations with a supplier) with a button to each, and what is coming. *Then:* the tools, in the order already planned; the first tool to build is the one this play-test calls for, per-good tariffs and export bans.
- **Separate small windows that open on a click, as in Victoria** (owner's request again). Already on the roadmap, unscheduled (Visuals and presentation, "Windows and customization"). It is now asked a second time; see "Questions for the owner".
- **Zooming the 3D map is not smooth** (S). *Today:* the wheel already eases the camera towards a goal (`zoomBy`, `frame`, map3d.js), so the likely causes are elsewhere: the wheel ignores `deltaMode` (mice that scroll by lines, and Firefox, give tiny steps, so zooming takes many turns of the wheel), the point under the cursor is found from the moving camera while the camera is still easing, so the map slides under it, and every wheel event marks the labels for a full redraw. *Plan:* scale by `deltaMode`, find the anchor from the goal camera, redraw labels after the zoom settles, and measure the frame time during a zoom in the browser test.
- **A world war disrupts shipping, and nothing tells the player** (S). *Today:* a popup when the war becomes a world war, and a line in the alert bar ("shipping is disrupted"). There is no sound, and the effect does not show where the player looks: the Trade tab's shortage causes do not name the world war, and the trade map does not show the cut routes. *Plan:* name the world war as a cause in the Trade tab ("shipping disrupted by the Great War: imports −N%"), a toast each month the disruption deepens, and the trade map's lines thinned while it lasts. Sound stays in "Visuals and presentation" (sound and music, optional); a short alarm for events that need attention would be its first use.

## Design philosophy

These rules apply to every milestone. A feature that breaks them should be redesigned before it's built.

1. **Emergence over scripting.** Stories should come out of the simulation, not out of events written in advance. That needs four ingredients:
   - *things that build up* (debt, money, grievances, clout, experience)
   - *delays* (construction, sticky wages, expectations, integration)
   - *tipping points* (defaults, bank runs, coups, secession, encirclement)
   - *coupling* between classes, politics and nations

   Every feature should add at least one of them.
2. **Real causes, not bonuses.** No "+5 approval" shortcuts. Every new quantity either *is* a pop or goods quantity (people, prices, wages, savings, jobs, goods, services) or changes one directly. Approval, stability and politics move because pops' living standards, jobs and beliefs change, through the existing pop → ideology → interest groups → politics chain.
3. **Everything goes through pops and goods.** Housing, healthcare and schooling are goods or services with workers and costs. Discrimination changes who gets which jobs. Armies are drawn from pops and fed by goods. War production competes for steel and workers.
4. **Fewer, clearer meters.** Each meter has one job: *legitimacy* (the right to rule), *support* (interest-group approval weighted by clout), *unrest* (pressure in the streets), and *stability* (derived from those three). New systems feed one of these instead of adding a parallel meter, and new features extend existing systems (separatism, movements, interest groups) instead of duplicating them.
5. **Emergent must also be interesting.** Avoid a dead steady state, constant noise and runaway collapse. Every layer is measured with balance runs across many seeds before the next layer goes on top, against stated targets (for example, business cycles every 7–10 years).
6. **The AI plays the same game.** Every system is used by AI nations as it is built (crises, laws, referendums, mobilization already work this way). AI mistakes should come from their politics, not from random noise.
7. **You have to be able to see why.** Every important number has a breakdown, every system has a chart or a map mode, and the news explains what happened. A crash the player can't explain feels random, not emergent.
8. **Build one layer at a time:** build, measure, play-test, then move on.
9. **Economics underneath, politics on top** (the owner's decision: this is a political simulator). Every economic decision the player makes shows, before it is made, who gains and who loses among classes and interest groups, and lands as politics afterwards (loyalty, movements, votes, coalitions, unrest). Every economic crisis reaches the player as a political choice in which every option costs someone. Sound economics can be bad politics, and the reverse.

## How the systems connect

New features should plug into these quantities rather than add their own meters (philosophy rules 2–4). Before building something, check which rows it reads and which it changes; a feature that touches none of them doesn't mesh.

| System | Fed by | Feeds |
|---|---|---|
| **Pops** (classes per province: size, income, savings, literacy, culture, faith) | Jobs and wages, prices, welfare and health spending, schooling, housing, migration | Living standards → approval and contentment; class mix → public opinion; interest-group clout; movements; notable people; votes |
| **Goods and markets** (`economy.js`; production and the accounts monthly, the market weekly) | Buildings and their inputs, pops' needs, state purchases, world and bloc trade; the weather (bad harvests cut farm output and the peasants' own grain, `society.js`) | Prices, profits and wages; shortages; arms for the army |
| **Money and credit** (`money.js`, `credit.js`; weekly) | Money growth, printing, bank lending, confidence; the government's answer to a banking crisis (`dilemmas.js`: bail out, nationalize, let fail) | Price level and inflation, interest rates, construction, defaults, unemployment; banking crises, which become a political choice that moves the treasury, the banking law, the owning classes' savings and the interest groups |
| **State budget and debt** (`fiscal.js`; monthly) | Taxes on pop incomes, tariffs, state enterprises; lenders (savers, banks, foreign nations) | State spending into the economy, crowding out, interest to bondholders, debt crises |
| **Payments** (`payments.js`; weekly) | Trade balances, reparations, owners' capital looking abroad, the monetary law (gold or floating), prices at home and abroad | Reserves, foreign debts and lenders, exchange rates, import prices and rationing; gold flows into the money supply; speculative attacks (capital flight, interest-rate premiums) and exits from gold that change the monetary law |
| **Trade flows** (`tradeflows.js`, accounting only; weekly) | Each week's bloc and world trade | Who trades with whom: the Trade map mode, trading partners per good, trade dependence between nations; read next by spheres of influence |
| **Society and peoples** (`society.js`, `peoples.js`) | Pops, laws (citizenship, immigration), wars and occupation | Housing and slums, births and aging, grievance, migration (with deaths on the way, savings spent on the road and workers arriving as laborers; the dead are counted for the nation they left), nationalist claims |
| **Ideas and notable people** (`ideas.js`, `figures.js`) | Neighbors, trade and bloc ties, revolutions, the press, literacy and universities | Idea currents → public opinion and movements; research |
| **Politics** (interest groups, movements, laws, parties, characters) | Pops' living standards and beliefs, demands met or not, leaders; prices paid and promises kept or broken (policy and bills), bills forced through, the mandate (elections won, growth, war, failed bills, years in office); the government's own actions at home (a crackdown breaks the radical movements, liberalizing reforms put the next freedom to a vote, propaganda works through the press barons' attitudes) | The four meters (legitimacy, support, unrest, stability) → elections, coups, revolutions, reforms; the price each group names (its bill, or a policy: spending, taxes, tariffs); promises that bind the budget; rivals in the characters' memories; business confidence when owners are forced |
| **Characters** (`characters.js`, `agency.js`; monthly, quarterly inside it) | Traits, role and faction; how the leader treats them (appoint, dismiss, honor, arrest, smear; an anti-corruption drive that catches the corrupt and skimming, a purge of the generals of doubtful loyalty); whether their goal is served (the economy, laws, the army, stability, freedom); scandals that cost a minister their post and intrigues that turn a general against the ruler | Opinion of the leader → loyalty → coups, resignations and sabotage; money skimmed from the treasury; schemers turning generals; successions; the leader's appetite for war. Not yet: opinions of foreign leaders (diplomacy) |
| **Diplomacy, blocs and subjects** | Ideological distance, claims, kinship, trade, infamy, leaders' skills | Alliances, pacts, markets, tribute, wars of aggression and independence |
| **War** (`warfare.js`, `revanchism.js`, `worldwar.js`) | Army size (military spending, population), arms, technology, generals, alliances | Occupation, peace terms (land, reparations, regime change), the memory of defeat → movements and AI aims; mobilization and war production; war weariness; the war dead out of the soldier pops (then the peasants and laborers) |
| **Technology** (`tech.js`) | Education, literacy, universities, inventors | Productivity, army strength, tax collection, corruption |

**Known gaps where systems don't mesh yet:** wars are financed only by printing and borrowing (no war bonds); armies are not drawn from the pops, though the war dead now leave them (see "Armies come from the economy and the pops" in Milestone 5, whose first step is scheduled early); tariffs cut trade both ways; great-power status is a fixed ranking; government types still differ mostly by flat numbers (see "Governments that play differently"); cabinet posts give a flat bonus per skill point (`CABINET_POSTS` in `characters.js`) instead of working through their department; many events apply flat faction, approval or treasury numbers instead of changing pops and goods (see "Events audit"); people are not hurt by war or hunger beyond a few hundredths of a percent a month, migration is free and deadly to no one, and a state cannot move or kill a people (see "Populations in motion"); and history is a text log (`game.log`: 600 lines, 300 kept in saves) that the News tab, the newspaper and the balance report read by matching its wording, so the simulation itself cannot ask "what happened between these two nations" (see "Structured history records").

## Done

- World generation: seven procedural models, Earth, and Earth with historical regions
- Seven government types, factions, public opinion, elections, coups and revolutions
- Pops, goods, buildings, national markets and world trade
- Characters: leaders, cabinets, generals, opposition, heirs
- Political movements, technology, peace terms
- Event engine with chains and story flags
- Tutorial campaign "The First Republic"
- Map zoom and pan, test suites, CI
- Checks on runaway conquest (infamy, coalitions, occupation, core land, arms races) and four difficulty levels
- **Milestone 1:** subjects and empires, releases, blocs (pacts, free-trade zones, customs unions, confederations), province designations, separatism, federations, parliamentary coalitions. Still open from it: joint war goals for ordinary wars (world wars now end at a joint peace conference), and bloc councils voting on shared policy.
- **History makers (first pass):** notable people (writers, thinkers, inventors, famous generals), the memory of defeat (revanchism, the stab-in-the-back myth, demagogues, disarmament treaties), and world wars that grow out of ordinary wars and end at a peace conference. See the section below.
- **Characters with goals, memories and opinions (first pass, `js/agency.js`, PR #30):** every member of the court has one goal (the top job, riches, their interest group's cause, glory, reform, order or prosperity), memories of how they were treated that fade at their own pace, an opinion of the leader built from those and from whether their goal is served (it feeds loyalty), and friends and rivals among the people around them. Goals act through real quantities and existing systems, not bonuses: skimming moves treasury money, a cause ignored for two years makes a minister resign (and lead an opposition party or turn dissident), schemers turn generals against a leader they despise, claims decide autocratic successions, and the leader's goal changes their appetite for war. It runs on the monthly politics rhythm (quarterly inside it), like the rest of `characters.js`. Serves rules 1, 2 and 6. Still to do: see Milestone 8 and AI ambitions.

---

## Next: foundations (M)

Before the next big milestone:

- ✅ **Consolidation (second pass):**
  - **Movements are the radical wings of interest groups.** Labor goes with the workers, liberal with the intelligentsia, nationalist with the military, clerical with the clergy, monarchist with business. Growing movements are led by their group's leader, an angry group radicalizes its wing, and a radical wing drags the group's loyalty down.
  - **Uprisings come with a warning.** A large, radical movement first takes to the streets, and the player gets a screen with its demand, where it stands and what each response costs. Only for two years after that, and only while stability is below 45, can it seize power. Nationalism grows from the memory of defeat rather than from war itself, war-weariness fades twice as fast after a war that wasn't lost, and in revolutions it pulls toward the left while revanchism pulls toward fascism. Over 40 AI worlds, movement takeovers fell by half, regime falls at stability 40 or more by half, and fascist takeovers after a world war by half. *Re-measured after porting onto today's main* (24 worlds × 40 years): regime changes 24.8 → 17.7 (−2.4 SE), demagogues in power 1.04 → 0.33 (−2.6 SE), revenge wars 1.46 → 0.75, world wars 0.63 → 0.29; growth 1.22 → 1.33, stability 46.9 → 47.5, speed unchanged. *Watch:* payment crises 6.3 → 7.3 (+1.9 SE), the one measure that moved the wrong way.
  - **Support is now a visible meter** (public approval, power-base loyalty and clout-weighted interest groups), and the stability breakdown is grouped under the four meters.
  - **Still to do:** a peasant interest group (the agrarian league has none yet), and retiring separate meters that only feed one of the four (for example coalition satisfaction, which could become support from partner parties).
- ✅ **Balance report:** `npm run report` (and `--compare tools/baseline.json`) runs AI-only worlds and summarizes regime changes, wars, crises, elections, laws, growth, recessions, prices, living standards, inequality, unemployment and stability. Philosophy rule 5 depends on it.
  - **Mind the luck of the draw in war numbers** (measured November 2026). Any change to the random sequence reshuffles every world, and the war chain swings far more than its standard error suggests. Main with one meaningless extra random draw per new character, over 24 worlds × 40 years: wars 6.2 → 4.2 per world, capitulations 6.8 → 4.0, demagogues 4.9 → 3.1, world wars 0.92 → 0.50 (15 → 9 worlds with one). Growth, stability, crises and the economy barely moved. So when a change shifts wars, world wars or revanchism, compare it with such a control (the same base with one extra draw where the change draws) before tuning. The court's goals (PR #30) looked like they had cut world wars from 0.92 to 0.21; against the control (0.50) the gap is within noise. A better report would run each world on several seeds of its random sequence.
- ✅ **Economy baseline and noise fix:** measured, then calmed (see Milestone 4).
- **Performance (deferred):** a month takes 14–36 ms today, so the UI doesn't stutter yet. Moving the simulation into a Web Worker means the interface can no longer read game state directly, a large refactor that pays off once weekly war turns (Milestone 5) or credit cycles (4b) make months more expensive. Revisit then; the balance report tracks ms/month.
- ✅ **Campaign:** chapter VIII, "The Constitution", teaches laws, bills and referendums, interest groups and their radical wings, and war on the map.
- **Events audit (M):** events come in two kinds, and only one belongs in a simulation. *Expressions* fire because the simulation got somewhere (a strike because real wages fell, a scandal because corruption is high); *substitutes* stand in for something the simulation already does (Economic Boom and Inflation Spiral duplicate what `credit.js` and `money.js` produce, and can fire against what they are doing). Serves rules 1 and 2.
  - **Sort every event** in `events.js` into the two kinds. Keep and extend expressions, give each one a condition read from real quantities, and retire or rebuild substitutes.
  - **Options change real things.** Today most options apply flat numbers (`fx: { workers: 15, business: -6, money: -0.004 }`), so "Raise wages" raises no wage and "Full relief effort" rebuilds nothing. An option should change a wage, a province's housing or buildings, the infrastructure stock, a law's pressure or a pop's grievance, and the factions and approval should follow through the usual chain. Where a choice needs a quick number (political capital, treasury), keep that, and nothing else flat.
  - **Chains remember.** A follow-up fires from what the player's earlier choice did to the simulation, not from a dice roll attached to the option.
  - **Measure:** the share of event options that touch a real quantity (a test can count them), and the balance report before and after, since fewer flat bonuses will move stability and approval. Needed before "Political economy", which puts crises to the player as political dilemmas.
  - ✅ **First step: sorted and measured** (`node tools/events-audit.js`, `npm run events-audit`). Every event declares its kind (`kind` on each event, `EVENT_KINDS` in events.js), adding a third kind next to the two above: *shocks* come from outside what the simulation models (a natural disaster, a spy ring, a royal wedding) and stay as they are. The tool plays every option of every event on a copy of a real game and records what it actually changes. *Real* means something in the simulation itself: a policy, a law, a person, a party, the government, relations, the economy, a story's state. *Chain* means it only schedules a follow-up or sets a flag. *Flat* means only interest-group loyalty, approval, legitimacy, unrest, stability, freedom, corruption, ideology, political capital, the treasury or a timed modifier. A test fails if an event has no kind, if an option throws, or if the share of real options falls below its starting point. No change to the game (fingerprints identical to main).
    - ✅ *AI nations face events too* (design rule 6, the AI plays the same game; `AI_EVENTS` in arena.js). Before, only the player's nation got events, apart from five constitutional crises. Now AI nations also get the everyday events whose options change real things, as often as the player does (about one a year): strikes, the generals' demands, plots and ultimatums, ministers' scandals and resignations, rising opposition stars, dissidents' manifestos (and the round table that can follow), election debates, border incidents, spy rings, summits, a misbehaving heir. They choose by their politics (an option's `ai` weight, or its effects weighed by the power base): a left-wing government with free unions mostly raises wages in a strike, an authoritarian right-wing one breaks it. Follow-ups chain for AI nations as for the player. Events whose options are still only flat numbers stay the player's until rebuilt, so AI nations get no flat bonuses; a test checks this. AI everyday events are ordinary news (the paper ranks them below crises), so they don't crowd revolutions and wars off the front page. The constitutional crises keep their own draw, so they are as frequent as before.
      - *Measured* (24 worlds × 40 years against the same game without AI events): growth, inflation, unemployment, living standards, stability, the crisis share, wars, banking and payments crises, and speed are within noise. Politics is livelier: laws adopted 31.5 → 37.3 per world (+3.2 SE), elections 71 → 82 (+2.0), referendums 4.8 → 6.3 (+2.1), regime changes 17.5 → 22.5 (+1.6): dissidents' manifestos lead to round tables and democratic transitions, ignored plots and dismissed generals to coups. Watch that regime changes do not climb further as more events are rebuilt and join `AI_EVENTS`.
      - *Next:* each rebuilt event joins `AI_EVENTS` (with `ai` weights where its effects alone don't say what a government of a given politics would choose).
    - *Starting point (November 2026):* 34 events: 22 expressions, 6 substitutes and 6 shocks (also a summit invitation and the heir misbehaving). Of their 91 options, 53 change something real (58%), 2 only start a chain and 36 are flat numbers only.
    - *Substitutes:* none left (all six were rebuilt or retired by November 2026; see below).
    - ✅ *General Strike rebuilt:* it fires when pay has fallen behind prices (real wages under 98) or the workers are bitterly hostile (loyalty under 35), and the text says which. "Press employers to raise wages 4%" raises the nominal wage index, so wage incomes rise and profits fall until inflation erodes it, and costs the treasury nothing (it used to pay out of the budget). "Break the strike" raises no pay and radicalizes the labour movement. "Wait it out" costs the strikers two weeks of pay from their savings and ends in a 2% raise. A small reaction on the day remains, as with law reforms. Real options: 56 of 91.
    - ✅ *Ministry Scandal, Natural Disaster and the Assassination Attempt rebuilt:*
      - *Ministry Scandal* goes through the minister the press catches (a corrupt one, else the least loyal), named in the text. Firing empties their post and their faction resents it. A cover-up keeps them in office and in your debt, and the story breaks later (the existing "The Story Breaks" follow-up) with a chance equal to press freedom, instead of a flat 40% roll on the spot.
      - *Natural Disaster:* the flood destroys 12% of the homes in one of the nation's more populous provinces, and each business there has a 15% chance of losing a level, before the government answers. The text says how many people lost their homes, how many businesses are under water and what rebuilding would cost. "Full relief" rebuilds the lost homes at once; the treasury pays society.js's price of a home, and the money reaches builders as housing construction. "Minimal relief" and "Blame foreign saboteurs" rebuild nothing, so crowding, rents and slums rise in that province until private builders catch up. AI nations choose relief by their politics and their debt.
      - *Assassination Attempt:* "Declare martial law" in a nation with free elections is the game's state of emergency: freedom and legitimacy fall while it lasts, elections wait, and in ten months "The State of Exception" asks whether to lift it. Elsewhere it raises police spending by 1% of GDP. "Call for national unity" stays a speech (flat).
      - The audit now also compares the nation's provinces (homes, business levels, classes' savings). Real options: 60 of 91. AI nations now also get the scandal and the flood.
    - ✅ *Student Protests rebuilt:* the students also come out when the liberal movement is large and angry (support over 12%, radicalism over 45), not only when the intelligentsia's loyalty or freedom is low, and they ask for the next step the laws allow: a licensed press instead of state media, a free press, the right to meet, the right to protest. "Allow the protests" grows the liberal movement by 3 points and cools it (radicalism −8). "Disperse them" shrinks it a little and radicalizes it (+12), which drags the intelligentsia's loyalty down through the existing movement chain. "Promise reforms" puts that bill before parliament (or the government), where it passes or fails like any reform. AI nations get the event too and choose by their politics. Real options: 64 of 91. No expression is left whose options are all flat.
    - ✅ *Socialist Agitation and the Nationalist March rebuilt* (no longer substitutes): they fire when the labour or nationalist movement is large and radical (labour: support at least 12% and radicalism at least 55; nationalists: 6% and 40; `movementStirring`, movements.js). Measured on 2 worlds × 25 years, each is possible in about a quarter of nation-months (agitation 26%, before 22%; marches 21%, before 32%), not when public opinion leans left or authoritarian, and the text names the movement's leader, its size, its radicalism and its demand. Every option acts on the movement or a real policy or law: *Agitation:* put forward a bill for free unions (the movement cools by 10 while it waits), meet the movement's demand (welfare to 12% of GDP, through `enactDemand`), or ban the agitators (`suppressMovement`: the movement shrinks, its anger builds, a radical one riots). *March:* tolerate them (they cool by 8 but recruit, +2 support), meet their demand (military spending to 5% of GDP), or ban the paramilitary groups (`suppressMovement`). AI nations now face both and answer by their politics (the left legalizes unions, the authoritarian right bans). Real options: 69 of 93. AI governments weigh what a spending demand costs (each point of GDP it adds lowers the option's appeal), since the first version, which met them as readily as a free bill, raised debt crises 19 → 30 in 6 worlds. *Measured* (24 worlds × 40 years against main): everything within 1.2 SE except sovereign defaults 3.1 → 5.4 (+1.8 SE), which come from a few worlds where one nation defaults again and again (four worlds with 12–21 against two with 11); banking crises 7.0 → 8.9 (+1.2), growth 1.36 → 1.28 (−1.1), regime changes 20.9 → 20.4. *Watch:* defaults and banking crises as more events join `AI_EVENTS`. Substitutes left then: Economic Boom, Inflation Spiral, Religious Revival, Scientific Breakthrough.
    - ✅ *Inflation Spiral rebuilt* (no longer a substitute): it fires when prices have risen at least 10% in a year (`inflationYoY`, money.js), not on any deficit, and says how fast and what drives it most (`inflationParts`: money growth, expectations, too much money). Measured on 2 worlds × 25 years, it is possible in 17% of nation-months (the old deficit condition: 63%). *Tighten* (only where the state controls money) cuts money growth by 4 points a year and stops printing for the deficit; *Austerity* cuts welfare by 2 points of GDP; *Let it run* changes nothing, and inflation keeps eroding the debt, wages and savings. The old "Print money" option, a flat 1% of GDP into the treasury, is gone. It stays the player's event: AI governments set money through `aiMoney`. Real options: 70 of 94.
    - ✅ *Economic Boom rebuilt* (no longer a substitute): it fires in the boom phase of the credit cycle (`cyclePhase`, credit.js: output more than 3% above trend and still growing), not whenever average growth is high, and says how far above trend the economy runs and how far private debt stands above its long-run level. Possible in 24% of nation-months (the old growth condition: 54%). *Rein in the banks* (under free banking) puts a bill for regulated banks forward; *Save the windfall* raises the tax 2 points; *Build while it lasts* raises infrastructure by 1% of GDP; *Ride it* changes nothing. The old options (a flat 2% to productivity, 1.5% of GDP into the treasury, a flat approval bonus) are gone. It stays the player's event. Real options: 73 of 95.
    - ✅ *Religious Revival rebuilt* (no longer a substitute): it fires when the religious movement is large and radical (`movementStirring`: support at least 8%, radicalism at least 45; possible in 22% of nation-months outside theocracies, where the old condition held almost always), names its leader, size, radicalism and demand, and says when traditionalist ideas from abroad feed it. *Give the clergy charge of the schools* meets the movement's demand (`enactDemand`); *Let them preach* cools it (radicalism −8) but lets it recruit (+2 support); *Keep church and state apart* rebuffs it (radicalism +8) and puts a bill for a secular state forward where there is none. It stays the player's event for now. *Next:* give its options `ai` weights and add it to `AI_EVENTS`, measured on 12 worlds. Real options: 76 of 96.
    - ✅ *Scientific Breakthrough retired:* it fired whenever education spending was 4% of GDP or more and paid out a flat year of growth or intelligentsia loyalty. The inventors of figures.js already make breakthroughs from the nation's graduates and its research, named in the news, and they advance the research under way (more in their own field). Real options: 76 of 94. **No substitutes are left.**
    - ✅ *Religious Revival joins `AI_EVENTS`:* its three answers now weigh by the church law, the government's authoritarianism, traditionalism and whether elections are free (a state church hands the schools to the clergy; a secular state keeps church and state apart). Not yet measured on 24 worlds with `npm run report`.
    - ✅ *Bad harvests replace the AI's flat crop failures* (`tickHarvests`, `harvestFactor`, society.js; the "harvests" system runs monthly, before production). A drought, a blight or floods ruin the crops of a farming region (a province chosen by how much it lives off its fields, and up to three of its most rural neighbours, which lose half as much) for a year: its farms, ranches and plantations and the peasants' own plots grow 15–35% less. Every nation faces the same weather, the player's too, about once in 25 years per nation; the province panel and the alert bar show where and for how long, and the news says how many peasants go short. The AI-only "Crop failures" shock (approval −12, workers −10, unrest +10) is gone, and the other AI shocks keep their old frequency. *Emerges* (14 nations × 20 years, 42 struck provinces): in a struck province the peasants' own grain falls by the loss (−18% on average), their income by 12% and their living standard by 4 points within two months, drawn through the usual chain; the national grain price barely moves where trade is open, since grain comes in from abroad. *Measured* (12 worlds × 40 years against main): within noise. Growth 1.36 → 1.39, stability 47.4 → 48.6 (+0.9 SE), crisis share 0.074 → 0.066, inflation 4.3 → 4.7 (+0.9), unemployment 1.48 → 1.49, regime changes 16.3 → 18.3 (+0.7), banking crises 6.7 → 7.5, debt crises 20.8 → 18.8. A first, larger version (25–50% of the crop, every neighbouring province) made the world clearly stormier (debt crises +1.9 SE, inflation +1.6, unemployment +1.5) and was cut down. *Next:* a nation that lives off its fields and cannot import (a weak currency, a blockade, no trading partners) should feel it as a real famine: dearer bread in the towns and hunger in the countryside; irrigation and high-yield crops could soften the loss.
    - ✅ *The Economic Boom joins `AI_EVENTS`:* AI governments in the boom phase of the credit cycle now face it and answer by their politics and their debts. The left, and any government watching private debt run far ahead of its long-run level, puts a bill to regulate free banks forward; a treasury in debt saves the windfall (tax +2 points); a spending government that can afford it builds (infrastructure +1% of GDP), more so where little is being built; the right rides it. "Ride it" no longer hands out flat approval (for the player too). It adds what `aiPolicy` lacks: a counter-cyclical answer, and banking regulation from a boom. *Measured* (12 worlds × 40 years against main; 6 more were run after the first 6 showed depressions +1.6 SE): within noise. Growth 1.22 → 1.30 (+0.5 SE), stability 48.3 → 47.5 (−0.6), crisis share 0.078 → 0.093 (+0.8), inflation 4.87 → 5.07, unemployment 1.52 → 1.62 (+0.8), banking crises 7.9 → 9.3, debt crises 22.7 → 22.7, regime changes 19.1 → 21.3 (+0.6), wars 4.3 → 5.6 (+0.9), laws adopted 45.5 → 49.3 (+0.8: the banking bills), depressions 7.3 → 9.2 (+1.2), share of nation-years in deflation 0.198 → 0.222 (+1.9), surviving nations 12.7 → 13.3, speed unchanged. Real options in the events audit: 76 of 94 (unchanged: "Ride it" was flat before and is a choice to do nothing now). *Watch:* depressions and regime changes.
    - *The Inflation Spiral stays the player's (decided):* it would add nothing for AI nations. `aiMoney` (money.js) already cuts money growth toward 2% when inflation passes 25% (unless an election is near) and sets printing afresh every month, so the event's *Tighten* would be undone within weeks, and *Austerity* duplicates the budget rule (`aiPolicy`, `aiHeedBackers`). If AI money policy should feel the spiral's politics (a government choosing to let it run before an election), that belongs in `aiMoney` itself. Next: the remaining AI upheavals' effects (below).
    - ✅ *The AI's upheavals strike where their causes are* (`AI_SHOCKS`, `aiShock`, `aiCrash`, sim.js; crop failures became bad harvests, above). Each comes as often as before for a typical nation (`AI_SHOCK_RATE`), and more often where its cause is: a **corruption scandal** with corruption and a press free to report it; **mass protests** with the poor's living standard and unemployment; a **palace intrigue** (states without free elections) with the court's opinion of the leader (agency.js); a **financial crash** with credit run ahead of its long-run level and firms whose debts eat their profits (credit.js). A nation with every cause sees several times as many upheavals as one with none, and the news names the cause. *Tried once* (closed PR #43): retiring the shocks outright left the AI worlds too calm, so these keep their frequency on average. *Measured* (12 worlds × 40 years against bad harvests, and against main): within noise. Growth 1.39 → 1.32 (main 1.36), stability 48.6 → 48.2 (47.4), crisis share 0.066 → 0.079 (0.074), regime changes 18.3 → 17.2 (16.3), banking crises 7.5 → 7.1, debt crises 18.8 → 20.3, inflation 4.7 → 4.6. *Watch:* surviving nations 13.3 → 12.4 (−1.9 SE; main 13.2). *Tried and reverted:* making the crash act through the credit cycle (confidence falls to 0.6 or 0.7, and owners lose a tenth of their savings) in place of its flat growth penalty. Growth rose (+2.0 SE against main: the flat penalty was large), output swung more and currency crises tripled, so it needs its own tuning. *Next:* that crash, measured alone (on the owner's draft #74). The scandal, protests and intrigue, which applied flat numbers (legitimacy, unrest, stability, loyalty). were rebuilt through real things (below): a scandal through the minister caught (as the Ministry Scandal event does), protests through the movement the hardship feeds, an intrigue through the schemers of agency.js.
    - ✅ *The AI's scandals, protests and intrigues act through real things* (`aiScandal`, `aiProtests`, `aiIntrigue`, sim.js). They come as often as before, where their causes are, and the news says who:
      - *A corruption scandal* goes through the minister the press catches (`scandalMinister`, the same one the Ministry Scandal event picks). A government with free elections or a free press (freedom over 55) dismisses them: their post falls vacant, they and their friends at court remember it (agency.js), their faction's loyalty falls 5 points, and corruption falls 3. A closed government shields them: they owe the ruler, and corruption rises 2. The right to rule falls by 4 + 12 × the press's freedom (before: stability −12, legitimacy −12, approval −6 for everyone), since a public learns only what its press can print.
      - *Mass protests* feed the movement the hardship comes from: the labour movement where people are out of work or the wage earners are worst off, the agrarian league where the peasants are (support +4, radicalism +15, a lingering grudge), with a smaller disorder on the day (unrest +12, before +25 and stability −6). Unrest then follows through the movement's pressure, and a radical movement can go on to take to the streets or rise. A repressive government (repression 1.2 or more) breaks the marches up (`suppressMovement`): the movement shrinks, its anger builds.
      - *A palace intrigue* goes through the court: the courtier (minister, heir or general) who thinks least of the ruler works on the general closest to them, whose favor falls 20 points, so his loyalty sinks over the following months toward the point where disloyal generals strike (characters.js). An authoritarian ruler purges a scheming minister, who leaves resentment behind. Stability −4 on the day (before: stability −15, military −10).
      - *Measured* (12 worlds × 40 years against main): within noise, a little calmer. Regime changes 19.1 → 15.5 (−1.0 SE), crisis share 0.078 → 0.057 (−1.2), stability 48.3 → 49.4 (+0.9), wars 4.3 → 5.8 (+1.0), banking crises 7.9 → 10.2 (+0.7), growth 1.22 → 1.23, inflation 4.87 → 4.87, unemployment 1.52 → 1.54, laws adopted 45.5 → 42.4, speed unchanged. The rare world-war stories (a stab-in-the-back myth, late joiners) were rarer (−2 SE, from 8 and 28 occurrences to 1 and 9 across 12 worlds). *Watch:* regime changes, now lower than with the flat shocks; if worlds feel too calm, the protests' movement push is the lever (6 worlds with a stronger push were not tried).
    - *The generals' demand* reads the officers' loyalty, but that loyalty is itself set mostly by what the army gets (32 + 4.5 points per point of GDP spent, `interestTargets`): in 93% of the months it can fire, spending is below what keeps them content. The text now says how much the army gets, and whether a war is being lost.
    - ✅ *The generals' demand acts through the generals and the budget:* "Refuse" lowers every general's favor by 12 (their loyalty sinks over the months toward where disloyal generals strike) and names the one to watch, with 5 points off the officers' loyalty on the day (before: a flat 12 and nothing else). "Raise military spending" is unchanged (the budget rises 1.5 points, and the officers' loyalty follows it, `interestTargets`, on top of 15 on the day). AI governments weigh the two answers exactly as before (`ai` weights reproduce the old ones). Real options: 77 of 94. *Tried and changed:* cutting the day's thanks for paying from 15 to 5 as well left AI armies longer under the event's threshold and moved the world measurably (18 worlds: growth 1.29 → 1.44, +1.8 SE; calm years with falling output −2.0; world-war months +2.5; average military spending 5.7% → 7.1% of GDP in a 3-world check), so that part was put back. *Measured* as kept (12 worlds × 40 years against #98): within noise. Growth 1.23 → 1.31 (+0.8 SE), calm years with falling output 0.271 → 0.265, stability 49.4 → 49.4, crisis share 0.057 → 0.064, regime changes 15.5 → 16.8, wars 5.8 → 5.3, banking crises 10.2 → 8.6, debt crises 21.7 → 24.0, inflation 4.87 → 4.52, surviving nations 13.0 → 13.4 (+1.3), late joiners to world wars 0.75 → 1.83 (+2.1, a rare count).
    - *Conditions still read a meter, not a cause:* see the generals' demand above.
- **Play-test:** a real play session by a human. This is the one Foundations item only you can do.

## Milestone 1: Empires, blocs and coalitions (L) ✓

Done, except war coalitions with joint war goals and peace, and confederation councils voting on shared policy. Turns the map from a set of independent states into a web of hierarchies and blocs.

### 1a. Subjects, annexation and releases
- **Overlord–subject relations:** puppet, vassal, protectorate and colony, each with its own autonomy, obligations (tribute, troops, following the overlord's foreign policy) and liberty desire.
- **Ways to gain subjects:** peace terms ("become our subject"), diplomatic offers to weak or threatened nations, and releasing land as a subject.
- **Liberty desire** rises with heavy tribute, cultural or ideological distance and an overlord's weakness, and falls with protection, shared government and investment. High liberty desire leads to independence demands, liberation movements and wars of independence. Rivals can back them.
- **Annexation as a choice:** gradually integrate a loyal subject (costs political capital and time; unrest in the absorbed land), outright annexation (fast, angry), and peaceful union by treaty or referendum.
- **Releasing nations:** release conquered or rebellious land as a new nation, independent or as a subject. The game generates its government, characters and parties. Dead nations can be restored.
- **Empire:** an overlord with subjects gets imperial titles and the "Empire" name, plus imperial prestige. A metropole/periphery split shows how much land is core and how much colonial.

### 1b. Blocs: alliances, trade zones and confederations
- **Multi-member organizations:** each has a name, a founder or leader, a charter, membership votes and a headquarters.
- **Military alliances:** collective defense with a mutual-defense clause, optionally offensive.
- **Customs unions and free-trade zones:** internal free trade (no tariffs, more trade openness), plus a common external tariff in customs unions. These plug into the existing market code; free trade within a bloc means a partial shared market.
- **Confederations:** a loose league with a council that votes on shared defense, trade and admitting members. Can deepen into a federation.
- **Bloc politics:** the leader sets direction; members can leave, be expelled or be sanctioned; blocs compete.
- **Economic agreements:** investment treaties, resource deals and development aid, alongside the existing trade agreements.
- ✅ **Every founding partner decides (fix of a known gap):** all founding paths (the player, AI pacts and trade zones, revisionist axes, alliances against a rival) now go through one function, `proposeBloc` (`blocs.js`). The partner weighs the offer with the same appeal a joining nation uses (relations, ideological distance, threat, the market on offer, giving up tariff policy), plus the founder's case: a shared grievance and regime for an axis, distrust of the common rival for an alliance against it. A refusal costs the founder a little goodwill (−3 relations). The Blocs tab shows each candidate's chance to accept a founding offer or an invitation (or that the members would vote it down).
  - **Measured** (24 worlds × 40 years against main): growth, calm-year falling GDP, inflation, stability, crisis share, unemployment, regime changes and world wars are within noise. Wars per world fell from 5.9 to 4.8 and revenge wars from 1.4 to 0.7 (about 1 and 1.8 standard errors), since fewer axes form when partners can say no. Watch that revisionist alignments still happen often enough to make world wars.
  - **Still open:** the victors' alliance after a peace conference still signs up the winning great powers as part of the treaty, without their own decision. The AI never offers the player a founding partnership.

### 1c. Federations and internal structure
- **Federation:** unify willing nations, or federalize your own state. Federal states have member regions with autonomy, local leaders and their own grievances.
- **Province designations:**
  - **special economic zones:** lower taxes, foreign investment, faster construction, but inequality and resentment elsewhere
  - **autonomous regions:** calm separatists at the cost of central control
  - **colonies:** extraction now, revolt later
  - **capital district**
- **Separatist movements:** a new movement type, growing in neglected or culturally distinct regions. Peaceful resolutions include autonomy, federalization and independence referendums.

### 1d. Parliamentary coalitions
- **Hung parliaments:** with no majority, parties negotiate. Partners demand cabinet posts (plugging into the cabinet system) and policy concessions, with confidence-and-supply as an alternative.
- **Coalition stability:** coalitions can split over policy, leading to votes of no confidence and early elections.
- **War coalitions:** joint war goals and joint peace deals among allies.
- **Teaching it:** new campaign chapters or tutorial steps for subjects, blocs and coalitions.

---

## Milestone 2: Laws and interest groups (L)

The biggest multiplier for political depth. Governments become combinations of laws instead of fixed types.

**Done (first pass):** nine law categories (head of state, suffrage, press, assembly, church and state, labor, economic system, policing, conscription) with each regime's traditional preset; bills that take months, need parliamentary seats or the power base, can stall or be voted down, and can be decreed in autocracies; interest groups with clout drawn from the pops and a law each one demands; petitions; hybrid regime names ("Guided Democracy", "Confessional Constitutional Monarchy"). Also done: interest-group leaders (moderate or radical, with portraits and traits; meet, co-opt or discredit them; radicals lead angry groups into the streets) and constitutional crises (term limits, impeachment, disputed successions, a state of exception that can end the republic). Also done: AI nations go through the same crises and choose by weighing their situation (an ambitious leader with a loyal army amends the constitution; a legitimate one steps aside); elections are counted province by province from each region's classes, with a new electoral-system law (proportional or winner-takes-all constituencies) and an Elections map mode; referendums decided by the public's views and the press; press barons who sway opinion, back parties, and can be courted, bought out or censored. Still to do: media in elections beyond party coverage, regional campaign spending.

- **Law categories:** head of state, legislature, suffrage, elections, press freedom, assembly, church and state, labor rights, economic system (laissez-faire, interventionist, planned), land ownership, citizenship, policing, conscription and term limits.
- **Government names follow the laws:** the current seven types become presets, and hybrids appear naturally (an elected monarchy, a one-party technocracy, a guided democracy).
- **Passing laws:** a law has to get through the legislature (or the power base, in autocracies). Each attempt takes months, can stall, and can provoke a backlash.
- **Interest groups:** the current factions grow into political actors drawn from the pops. Each has a leader character, approval, demands and clout.
- **Political arena:** media and press barons, polling broken down by class and region, regional constituencies so elections are fought province by province, referendums, and lobbying by interest groups with money.
- **Ideologies inside interest groups:** for example, a reformist or a reactionary clergy, and a moderate or radical labor wing. They shift as the pops underneath them change.
- **Constitutional crises:** term limits, failed impeachments, succession disputes and states of exception, each with its own event chain.

## Consolidation and war on the map (done, first pass)

- **Interest groups rest on their pops:** loyalty now also follows the living standard of their own classes (soldiers, clergy, workers, the middle and upper classes) and falls while their demanded law is unmet. Stability counts interest-group support weighted by clout, not an equal average.
- **Regimes inherit institutions:** coups and reforms keep the church, economic system, labor and electoral laws; only revolutions remake everything.
- **War on the map:** provinces are occupied during a war and change hands only at the peace (or a capitulation). Battles are fought sector by sector along the front: terrain favors the defender, half-surrounded provinces fall more easily, land reached only by sea is poorly supplied. War score comes from occupation. Postures (offensive, balanced, defensive) and general mobilization (bigger army, less industrial output, faster exhaustion) are the player's levers; AI nations choose both. Occupation is drawn on the map in the occupier's colors.
- **Still to do:** movements folded into radicalized interest groups, fewer meters overall, armies as units you can move, war goals from nationalism, AI long-term ambitions, a balance report across many seeds.

## Milestone 3: Society, peoples and culture (L)

Built on top of 4a–4b, so it can use wages, savings and debt. Every item states its mechanism.

**3a. Peoples ✅ (first pass):**
- **Cultures and faiths on every province:** a culture per nation, plus a handful of regional faiths. Border regions are mixed, and there are scattered communities further away.
- **New laws:**
  - *Citizenship* (equal / restricted / persecution) decides whether minorities can hold clerk and official jobs and vote. Exclusion lowers output and removes them from the electorate (fewer seats in regional elections).
  - *Immigration* (open / limited / closed).
- **The church law** now decides how religious minorities fare.
- **Assimilation and conversion** drift the mix, faster with literacy and under coercion.
- **Grievance** (exclusion plus a state faith not their own, worse when poor) feeds unrest (a new line in the breakdown) and separatism.
- **Migration:** every quarter people move toward better-off provinces, flee occupation, and emigrate to richer neighbors whose borders are open. They carry their culture and faith, building diasporas.
- **Nationalism:** provinces abroad where our people are a large share become claims. Claims sour relations and make AI governments far more willing to go to war "to bring our people home".
- **Interface:** Culture and Religion map modes, peoples and faiths in the province panel, a Peoples card in the Pops tab, and claims in diplomacy.
- **Measured (6 worlds × 40 years):**
  - minorities: about 19% of people, assimilating slowly
  - about 11 provinces claimed by nationalists per world
  - nations with open or limited borders take in roughly 0.1–0.2% of their population a year
  - economic metrics unchanged

**3b. Cities, housing and demographics ✅ (first pass):**
- **Housing is a stock in every province.** When the urban population outgrows it, rents rise: laborers, workers, clerks and officials pay, and landlords and owners receive (the state, under communism).
- **Slums** come from overcrowding and feed unrest (a new line in the breakdown).
- **Builders add housing** when rents pay, out of a share of national savings. Welfare above 11% of GDP adds public housing. Housing construction is real construction, buying steel and timber and employing laborers.
- **Housing services count in real GDP,** as in national accounts.
- **The demographic transition:** births fall as living standards and literacy rise, death rates fall as basic needs are met, and societies age.
- **Interface:** a Cities and people card (city dwellers, slums, rent burden, births and deaths, the largest cities), housing in the province panel, and city markers on the map with names when zoomed in.
- **Measured:**
  - 24% of people live in cities and 2.6% in slums
  - world population grows 1.1% a year, births about 22 per 1,000
  - growth per person is about 11% below the pre-housing baseline, because housing now takes part of investment, as in real economies
  - living standards and inequality are essentially unchanged

**3c. Aging, inequality and minority movements ✅ (first pass):**
- **Retirees leave the workforce,** so an aging society has fewer hands.
- **Pensions are paid first** from the welfare budget (about three times the elderly share of the population), so as a society ages, the same welfare spending buys less relief for the poor.
- **The aging electorate** shifts each province toward pensions and order.
- **Income inequality** is measured as a Gini figure from class incomes. It strengthens the labor movement and appears in the Pops tab and the Ledger.
- **A Minority Rights League** grows from excluded, aggrieved minorities and demands equal citizenship. Its radicalism feeds separatism, and its riots feed unrest.
- **Social mobility through schooling already exists:** literate jobs (clerks, officials) can only be filled as fast as literacy allows.
- **Measured:**
  - Gini about 0.50, typical of a largely agrarian world
  - pensions about 28% of welfare by year 40
  - minority grievance down 25% as governments concede equal citizenship
  - economic and political metrics unchanged

**3d. Universities, kinship and ideas ✅ (first pass):**
- **Universities:** education spending above the basics builds higher education. Graduates speed research (up to about +100%), staff the state (officials need graduates) and give the intelligentsia clout.
- **Kinship:** cultures belong to families of related peoples.
  - Kin count toward nationalist claims at 0.3 weight, but only where some of our own people live.
  - Kin nations get on better.
  - Strong, like-minded kin neighbors can unite peacefully (about once every three worlds), and the player can propose unification to a smaller kin nation.
- **Ideas spreading through the world** (the priority from Beyond the milestones, first pass):
  - **The currents:** liberalism, socialism, fascism and traditionalism, in each nation.
  - **How they spread:** from neighbors, trade partners and bloc allies, weighted by how prosperous and stable those regimes are, and stronger with a free press.
  - **Revolution shocks:** a revolution sends a shock wave through its neighbors.
  - **Where they land:** currents strengthen the matching movement and pull public opinion.
- **Measured:**
  - the strongest current averages about 0.2
  - regime changes rose to about 16 per world, within the range earlier versions produced, but worth watching
  - claims are back to about 12 provinces per world
  - the economy is unchanged

**3e. Finishing touches ✅ (first pass):**
- **Secondary schooling** is its own level, between literacy and universities. Clerks (the literate middle class) can only be hired as fast as people finish secondary school, and officials as fast as universities produce graduates.
- **Minorities are an interest group:**
  - clout from the minority population
  - loyalty falls with grievance and poverty
  - citizenship and church laws matter to them
  - the Minority Rights League is their radical wing, led by their leader once it grows
- **Unification by force:** a decisive victory by a kin nation over a much smaller one ends with the loser annexed.
- **Measured:** the economy and stability are back on baseline after calibrating the schooling limit.

**Milestone 3 is complete (first pass).** Later passes: teachers as a separate profession, faith-based interest groups beyond minorities, emigrant remittances, and the age pyramid in the Pops tab.

## Populations in motion: famine, flight and forced removal (M each; the owner's decision, December 2026)

Today people are a number that grows by births minus deaths, with a quarterly drift between provinces (`naturalGrowth`, society.js; `migrate`, peoples.js). Hunger raises deaths a little, a move costs nothing and kills no one, a war's dead now leave the soldier pops (`buryTheDead`, warfare.js) but its civilians do not die or flee, and a state cannot move or kill a people. The owner wants all four to be real, and each to land as politics, not as a number (rules 1, 6 and 9). Each is its own step; they share one idea: **a province's people can leave, die or be driven out, and every one of those is visible, has a cause and has a bill.**

- **Famine as mass death and flight, not an event** (M). *Today:* `tickHarvests` ruins a region's crops for some months, food grows dear and the peasants eat less (`fb`), which nudges the death rate up by a few hundredths of a percent a month. *Plan:* hunger is a quantity that builds. A province whose people cannot get enough food (its harvest, the stock, imports it can pay for, what the state distributes) accumulates a **hunger** level; above a threshold deaths rise steeply for the classes that eat least (laborers and peasants first), births fall, and a share of the survivors take to the roads as refugees (below). Relief is a real choice with winners and losers: buy grain abroad (reserves, the trade balance), ration and requisition (landowners and peasants lose, loyalty falls), open the granaries, or do nothing and watch. Causes stay visible (rule 7): a drought, a war that burned the fields, a blockade, a market that priced the poor out. A famine is remembered: a movement, a martyr, a regime in trouble, and a lasting fall in that province's peasants. **Measure:** famine deaths per world over 40 years (rare, severe, concentrated in poor farming regions and in war and blockade), and no famine in a rich, open-trade economy.
- ✅ **Migration has a cost, at least in lives** (S–M; first pass: `journeyLoss`, `MIGRATION`, peoples.js). Every move now loses some of its movers on the way: about 0.1% on a settled move at home, 0.3% across a border, more by sea, with each extra province of road, in winter (December to February), among the destitute (up to two and a half times) and, above all, when fleeing occupied land (seven times), capped at 12% of one journey. The dead leave the pops and are counted for the nation they left (`migYear.dead`, of which `fled` were fleeing); the survivors bring their savings and spend a quarter of them on the road, while the dead's savings stay with their families; half the workers who arrive start again as laborers and climb back as the province's factories hire. The Peoples card shows who died on the move last year and what share of the movers that was, and a season with many dead makes the news. *Measured* (12 worlds × 40 years against main, all within one standard error): growth per person 1.22 → 1.34%/yr, stability 48.3 → 47.9, crisis share 7.8 → 8.2%, unemployment 1.5 → 1.5%, regime changes 19.1 → 17.3 per world, wars 4.3 → 4.2, speed 42 → 43 ms a month. In a sweep of 4 worlds × 30 years (16 nations), 0.8% of the people who move die on the way, about 1,200 a world-year (10 per million people, against about 20,000 natural deaths per million), half again as many in a year with a war as in peace (2,100 against 1,000), a quarter of them fleeing occupation; the worst world-year lost about 5,800. Migration volumes stay near main's (about 140,000 emigrants a world-year). *Side effects to watch:* bankruptcy waves rose 92 → 114 per world (z 0.7; on the first 6 worlds alone 101 → 161, z 1.5), possibly because arriving migrants now bring less than the province's average savings; check it again with 4c's labor market. *Still to do:* a hard border (a closed or limited neighbour) that costs lives at the wall instead of simply refusing; seas between a nation's own provinces on different islands (only sea links between neighbours count today); the hemisphere in winter on maps with latitude; refugees from war (next step) will use the same loss. *Was:* `move` in peoples.js shifts up to 5% of a class between provinces with no loss. *Plan:* every move loses some of the movers, more with distance, with a border or a sea in between, with winter or war on the way, and with the poverty of the mover; the loss is deaths (counted and shown), plus a money cost that the movers carry (savings spent). Voluntary movers in peace lose little (a fraction of a percent); people fleeing famine or war across a hard border lose a lot. The missing hands are also real: the movers who arrive carry only part of their skills at first (a worker arrives as a laborer and climbs back, the brain-drain half of this). **Measure:** total deaths in transit per year stay small in a settled world and spike in a war or famine; migration volumes stay near today's.
- **Refugees from war** (M). *Today:* provinces in danger already push people abroad to richer neighbours with open laws (`migrate`), but it is a trickle, and the receiving nation has no say. *Plan:* a war (and a famine, and a persecution) makes **refugees**: a flow out of the provinces being fought over, in proportion to the fighting and to occupation, going to the nearest safe provinces first, inside the country and then across the border. For the receiving nation it is a real decision with winners and losers: admit them (labour for the factories, a burden on housing and food, and the native-born's grievance, minorities and nationalists react, the government's culture shifts), close the border (they die at the wall and the neighbours remember), or admit only a kind of people (kin, a faith). An aid appeal can ask for money and places. Refugees come back, or do not, when the war ends, by what the peace did to their homes. The AI answers the same way by its politics. **Measure:** refugees per war near a few percent of the contested provinces' population; a war between neighbours changes their minorities in ways the Culture and Religion map modes show.
- **Expulsions, deportations and massacres as options** (M, a heavy tool with heavy prices). *Today:* a state can persecute through its laws (citizenship, church, policing) and a conquered people can be assimilated or revolt, but it cannot move or kill them. *Plan:* three distinct actions against a people (culture or faith) inside the nation's borders, each available to governments by their laws and ideology (an autocracy or a fascist state has the means; a free state would need the law and the votes, and an emergency), none free:
  - **Deportation and resettlement:** move a people from one province to another (or settle our own in their land). It costs money, kills on the road (the migration cost above), empties the source province's economy for a time, and breeds a diaspora and a grievance that last for generations.
  - **Expulsion:** drive a people across the border. They become refugees abroad (the receiving nation decides, above), their land passes to others, the minority share falls at once, and the revanchism and claims of their kin state rise; the world sees it (infamy, coalition risk, sanctions).
  - **Massacre:** a mass killing of a people. It kills outright, destroys the province's output and the state's own legitimacy for good, gives a lasting martyr to that people's movement, makes the leader and the officers who carried it out named and tried (or protected) in history, and is the strongest trigger of infamy, coalitions and a world war's "great cause". It can be done by the state, or let happen by the state to a people the mob hates.
  - **How the AI uses them (rule 6):** only governments whose ideology and laws allow it, driven by their actual grievances (minority unrest, nationalist demand, a war against the minority's kin state); they use them rarely, and the news, history and charges at a peace conference record them. **The player faces the same options and the same bill:** each action shows, before it is chosen, what it kills, who gains and who loses, what the world will do and what it does to our own people's loyalty and the army's.
  - **Measure:** across many worlds, these actions are rare, concentrated in war and in the harshest regimes, and always followed by a visible reaction; and no nation reaches them by accident of a flat roll.
- **Where:** after "Manpower from the pops" (Order item 15), which takes the war dead out of the people and gives a population that can be moved, and after "Political economy", which gives the decisions their winners and losers. The migration cost can come first, on its own (S). The famine step also needs the labour and food prices of 4c–4d. Updates "How the systems connect": food, war and the pops feed refugees, minorities and politics; add the loop to "Known gaps" until built.

## Milestone 4: Deeper economy (L)

**Goal:** inflation, booms, recessions and depressions that come out of the simulation (money, credit, confidence and wages) rather than from scripted events, and that feed straight into politics.

### Starting point: what the economy does today
The economy is already dynamic: goods prices move with supply and demand every month, buildings run or go idle on profitability, investors build where it pays, pop incomes and living standards follow what each class can afford, and markets trade nationally, in blocs and with the world. But it settles back to normal: after a shock it drifts back toward a stable state. Nothing accumulates (no private debt or credit), there is no money or price level (prices are relative to fixed bases and capped at 0.25–4× base, so economy-wide inflation is impossible), and there are few delays and no expectations. Milestone 4 adds the missing ingredients.

**Measured baseline** (`npm run report`, 6 worlds × 40 years, saved in `tools/baseline.json`):
- **Prices:** world prices are calm (coefficient of variation 0.055; max/min ratio 1.24) and unemployment is low (mean 1.1%, worst 8%).
- **GDP is noisy rather than cyclical:** GDP per person moves ±4.5 points a year (±4.0 even in peaceful years with no regime change), and falls in 41% of nation-years. Year-on-year growth has no memory beyond one year (autocorrelation ≈ 0), so there are no cycles to speak of.
- **Causes found and fixed:**
  - Buildings were capped each month by their scarcest input, so supply-chain shortages rippled month to month. Firms now hold input stocks, which halved building-output jitter.
  - Productivity responded instantly to the noisy stability meter and to the infrastructure slider. Both are now stocks that build up and fade.
- **Causes still open:**
  - swings in trade openness (about ±2.5 points a year)
  - AI spending changes counted directly in GDP

**Implication:** before 4b adds credit cycles, the real economy needs to be calm enough that a genuine boom or bust stands out from the noise. Target: GDP per person falling in fewer than 20% of peaceful years, with any cycles showing as positive autocorrelation over 1–3 years.

**Noise fixed (with 4a):**
- **Real GDP:** growth is now measured on real GDP at base prices, from annual totals the way statistics offices measure it, so price swings no longer look like output swings.
- **Budgets on a year's average:** government budgets are set on a 12-month average economy instead of last month's.
- **Higher trend growth:** underlying technology growth was raised to give about 1.5% a year per person, as fits the postwar era.
- **Results:**
  - calm years with falling GDP per person: 21% (was 41%)
  - growth persists year to year (autocorrelation about 0.3)
  - depressions: −77%
- **Side effects to watch:**
  - living standards end about 19% higher
  - stability is 6% higher
  - months in crisis halved

### Design rules (the game-wide philosophy, applied to the economy)
1. **Emergence comes from four ingredients:**
   - *accumulating quantities* (debt, money, confidence)
   - *delays* (construction time, sticky wages, lagging expectations)
   - *tipping points* (defaults, bank runs, broken pegs, hyperinflation)
   - *coupling* (across classes, politics and nations)

   Every feature in this milestone should add at least one of them.
2. **Real causes, not bonuses.** No "inflation: −5 approval". Every new quantity either *is* a pop or goods quantity (prices, wages, savings, jobs, orders) or changes one directly. Approval, stability and the political systems move only because pops' living standards and employment change, through the existing pop → ideology → politics chain.
3. **Everything goes through pops and goods:**
   - **Inflation is measured from what pops buy.** The price level is built from goods weighted by each class's consumption, so each class has its own inflation rate.
   - **Incomes lag prices.** Wages adjust slowly, so inflation pushes pops down the needs tiers (luxury, then everyday, then basic).
   - **Savings are money.** Pops' wealth is held in money: inflation erodes savers (clerks, officials), and deflation makes debtors' burdens heavier (peasants, landowners).
   - **Credit funds real buildings.** Capitalist and landowner pops and the state borrow to build, so a boom is a wave of real construction projects in real provinces.
   - **Busts close real buildings.** Plants whose profits fall below their debt payments go idle or bankrupt, their workers become unemployed pops, and the lending classes lose wealth.
   - **Interest is income.** It goes to the wealthy classes, so rate decisions shift who can afford luxury goods.
   - **Confidence decides expansion, hiring and orders.** Falling orders for steel, tools and construction goods drop their prices and lay off their producers, which is how a slump spreads from sector to sector.
   - **Sticky wages mean layoffs.** Each building keeps its pay and sheds jobs when revenue falls, so unemployment lands in specific classes and provinces and feeds unrest and movements there.
   - **The world economy works through the world market.** Import prices follow exchange rates, and foreign recessions show up as falling demand for your exports.
   - **War uses the same chain.** Arms production bids up steel and fuel, mobilization takes workers out of buildings, and the resulting inflation and shortages hit specific classes. No war-only modifiers.
4. **Emergent must also be interesting.** Avoid a dead steady state, constant noise and runaway collapse. Each layer is tuned with balance runs across many seeds before the next one is added. Targets: cycles every 7–10 years, depressions rare but possible, hyperinflation only under reckless policy.
5. **The AI plays the same economy.** AI central banks and governments respond plausibly (raise rates against inflation, stimulate in a slump) and make mistakes for political reasons: a populist government that won't raise rates before an election. Different nations should end up with different economic stories.
6. **You have to be able to see why.**
   - breakdowns for inflation (money growth, expectations, wages, imports)
   - a confidence index
   - a cycle marker
   - Ledger charts

   A crash the player can't explain feels random, not emergent.
7. **Build one layer at a time:** 4a, measure, then 4b, measure, and so on. Never all at once.

### 4a. Money, inflation and the central bank ✅ (first pass)

**Done:**
- **The basics:** a price level, money supply and inflation expectations per nation, plus real and nominal GDP.
- **Debt and the treasury are in currency,** so inflation erodes debt. Interest rates set by the monetary system feed debt interest and investment.
- **Wages and salaries lag prices:** they're sticky, with the lag set by the labor law, so inflation squeezes workers and fixed incomes and moves value to profits.
- **Savings** lose real value to inflation and earn interest.
- **Monetary-system law:** gold standard, independent central bank, or government-controlled money with a money-growth slider and an option to print money to cover deficits.
- **AI governments with control of the money supply print more** at war, in debt or under populists, and don't tighten before elections.
- **Visible to the player:** a Money and prices card, an inflation breakdown, a top-bar warning, and Ledger charts for inflation, interest rates and real wages.
- **Measured results:** central banks hold about 2%, the gold standard about 0.5% with deflation in growth years, and government money about 5% with occasional hyperinflation.

**Still open:** import prices and exchange rates (with 4d), and inflation broken down by class (each class's own basket).

- **A currency per nation:** a money supply and a price level. Today's goods prices become relative prices, multiplied by the national price level.
- **What drives inflation:** money growth beyond real output (especially printing to cover deficits), expectations (people who expect rising prices raise them now), import prices and the exchange rate, and a wage-price spiral when unions are strong and labor is scarce.
- **Debts in your own currency:** the treasury and national debt are in your currency, so inflation erodes debt. That's the temptation; printing to cover a war or a deficit can spiral into hyperinflation.
- **Monetary-system law:**
  - *gold standard*: stable prices and trade, but deflation in a slump and no stimulus
  - *independent central bank*: interest rates set by a rule
  - *government-controlled money*: you set rates and can print
- **Interest rates:** they drive investment, consumer credit, the exchange rate and what debt costs to service.

### 4b. Credit, confidence and the business cycle ✅ (first pass)

**Done:**
- **Credit:** private debt that pays for real construction projects, driven by confidence, the real interest rate and existing leverage.
- **Debt service** comes out of owners' profits. When it exceeds about 40%, firms default and real buildings close, least profitable first, so workers lose their jobs.
- **Banks:** defaults eat bank capital, and below 4% a banking crisis freezes lending for 18 months.
  - Under free banking, a bank run wipes out a fifth of savings.
  - With insured deposits, the treasury pays to recapitalize.
  - The player can bail out the banks to restart lending sooner, which angers workers and pleases business.
- **Confidence** rises with growth above trend and falls with defaults, crises and unrest.
- **Credit affects prices:** credit above trend adds to broad money (booms inflate), and credit contraction deflates.
- **Central banks lean against booms and slumps.**
- **New banking law:** free banking, regulated banks with insured deposits, or state banks.
- **Interface:** a credit card with the cycle phase, confidence, debt burden, bank capital and defaults; a confidence breakdown; a top-bar warning during a banking crisis; Ledger charts.
- **Measured (6 worlds × 40 years):**
  - growth unchanged at about 1.6% a year per person
  - calm years with falling output: 21%
  - depressions: 4.5 per world
  - banking crises: about 3 per world
  - worst unemployment: 18%
  - growth persists year to year (autocorrelation 0.38)

**Still open:**
- **No regular cycle yet:** growth carries over from year to year but doesn't swing back at 3–5 years (no negative autocorrelation), so these are booms and busts rather than a regular cycle. Stronger construction delays and inventory cycles in 4c should help.
- **The stock and land markets** now have their own phase, 4e.

- **Private credit:** businesses borrow to invest when rates are low and confidence is high, so private debt builds up through the boom.
- **Overshooting:** construction takes time, so new capacity opens after demand has peaked. Prices and profits fall just as the debts come due.
- **The bust:** defaults lead to a credit crunch, cancelled projects, layoffs and falling demand. High debt plus falling prices can turn a recession into a depression (debt deflation).
- **Business confidence:** a visible index, moved by profits, the news, the press barons and events, that drives investment and hiring.
- **Banking crises:** bank runs, deposit insurance (a law), lender of last resort, bailouts or nationalization.
- **Optional asset market:** a stock or land index with bubbles in the boom and crashes at the turn.

### 4c. Labor, unemployment and fiscal policy
- **Economic systems as mechanisms, not modifiers:** today the economic-system law mostly shifts growth and interest-group loyalty, and a democracy with a "planned economy" still has private owners investing.
  - *Laissez-faire:* private owners decide all investment; no state building; low tariffs.
  - *Interventionist:* the state directs part of investment and protects chosen industries.
  - *Planned:* tied to the law rather than to communism. No private owners; the state sets output targets and prices, and price controls cause real shortages and queues.
- **Different tools for different regimes:**
  - *Democracies:* campaigning, negotiating bills, managing the press.
  - *Autocracies:* purges, rigged elections, secret police operations, buying off generals.
  - *Monarchies:* marriages, the succession, the court.
- **Fewer flat base numbers per government:** growth, corruption, repression and similar bonuses should come from the mechanisms underneath wherever possible. This is step 1 of "Governments that play differently" below.
- ✅ **AI fiscal response to the cycle** (first pass): each AI government takes a stance from the output gap, its debt and its politics (the ruling party's in a democracy). In a slump, the left and anyone with room to borrow stimulate, raising infrastructure and welfare toward a temporary target. Orthodox governments in debt impose austerity. In a boom, prudent ones cool things down. AI governments also bail out their banks in a crisis, centrists most readily.
- **Labor relations:** unions as organizations with membership, strikes and collective bargaining. Minimum-wage laws change how buildings split value between wages and profits.
- ✅ **Sticky wages** (first pass): each building's wage bill follows a smoothed value added, rising within months but falling slowly, slowest under free unions. When demand drops, pay eats the margin; when it eats all of it, private owners lay workers off. A planned economy, or one without private owners, keeps its plants running instead (the first economic-system difference that works through a mechanism).
- ✅ **Automatic stabilizers** (first pass): unemployment insurance pays laid-off laborers, workers and clerks a share of their class's income. The share is set by the labor law and the welfare budget. It's funded by contributions equal to its long-run cost, so the fund runs a deficit in slumps and a surplus in booms. Shown in the Economy tab with the share of squeezed businesses.
  - *Measured* (16 worlds × 30 years against main): growth per person 1.42 → 1.35%/yr, worst unemployment 15 → 18%, inflation 1.9 → 3.0%, stability 48.5 → 47.6. Bankruptcy waves roughly double (21 → 44 per world), because squeezed profits can't service debts. Debt deflation is real, but it could be toned down in a later pass.
- **The fiscal multiplier:** government spending moves output much more in a slump than in a boom, so stimulus versus austerity is a real choice. Partly emergent now: state demand restarts idle, squeezed capacity in a slump, but only bids up prices in a boom. It still needs measuring, and showing to the player.

### Closed-loop economy (runs across 4c–4e)

The rule: no goods or money created from nothing. Every unit of money has a source and an owner, and every debt is someone's asset. This is how Victoria-style economies stay honest: when the numbers balance, the interesting things (crowding out, debt crises, contagion, inflation that robs savers) fall out on their own instead of being scripted.

**Audit (3 worlds × 20 years, before phase 1).** Where money or goods appeared from nothing or vanished:

| Leak | Size | Realistic if modeled? |
|---|---|---|
| State spending set from GDP, not paid from cash: the economy got the spending whatever the treasury held | ~27% of GDP | Yes. Fixed in phase 1: spending is cut to what can be funded |
| Deficits as a negative number with no lender | deficits ~4.3% of GDP; debt ~25% | Yes. Phase 1: savers, banks and foreign lenders hold it |
| Interest on state debt paid to nobody | ~1.5% of GDP | Yes. Phase 1: it's income for the holders |
| Money printing for deficits | ~0.5% of GDP | Already explicit (money.js). Now listed as a funding source |
| Bailouts | episodic | Already treasury to bank capital; now funded like any other spending |
| Output paid for but unsold (firms are paid for all their output at the clearing price, even goods nobody bought) | ~18% of GDP, ¾ of it peasants' subsistence grain | Partly. Subsistence is self-consumption, imputed like national accounts do; the rest should become inventories or price cuts. Later pass |
| Pop wealth capped at 24 months of income (savings above the cap vanish) | ~8% of people at the cap | No. Should flow to the investment pool or assets (4e) |
| Corruption: a share of taxes disappears | ~3.7% of GDP | Should become income for officials and the connected. Later pass |
| Idle investment capital leaking abroad (0.5% a month) | ~0.3% of GDP | Should become foreign lending and assets (phase 2) |
| World market: imports and exports by good, valued at world prices, never paid for | net 0, gross imbalances ~1.5% of GDP | Phase 2: every import is someone's export, paid in reserves, debt or currency |

**Phase 1 ✅ (first pass): the state's budget and debt.** New `js/fiscal.js`.
- **The state pays from cash.** A deficit is lent by:
  - domestic savers, out of the owners' investment pool, so it crowds out private investment (most in a boom, when firms want that money; little in a slump, when it sits idle)
  - banks, up to a share of their deposits; buying bonds creates deposits, so bank-funded deficits add to inflation
  - foreign lenders, out of other nations' investment pools, more readily from friendly nations
  - or the printing press, if the monetary law allows it
- **Bondholders are real:**
  - savers' interest is income for capitalists and landowners
  - banks' interest becomes bank capital
  - foreign interest goes to the lending nation's investment pool
  - inflation erodes them all, since bonds are nominal
- **Lenders can refuse.**
  - Trust falls with debt, a recent default, war, inflation and unpaid bills.
  - The yield rises as trust falls.
  - When lenders won't cover the deficit, the state runs up arrears (unpaid wages and suppliers are also creditors), and next month it can only spend what it can fund. That is a **sovereign debt crisis**.
- **Default** writes holdings down by half:
  - savers lose wealth and business is furious
  - banks lose capital, which can tip them into a banking crisis (the doom loop)
  - foreign lenders' relations sour
  - trust stays low for years
- **The AI plays under the same limits.**
  - It closes deficits beyond what lenders will fund (about 4% of GDP, 6% in a slump stimulus, less as trust falls) with taxes and cuts, sparing education and state investment.
  - In a crisis it imposes austerity.
  - It defaults when interest eats its revenue.
- **Interface:**
  - a State debt card in the Economy tab: debt, yield, lenders' trust with its causes, a bar of who holds the debt, and last month's funding by source
  - a default button in a crisis
  - alert-bar entries
  - budget lines showing interest paid to bondholders
- **Measured** (16 worlds × 30 years against main):

  | Measure | Main | Phase 1 |
  |---|---|---|
  | Growth per person (%/yr) | 1.35 | 1.34 |
  | Inflation (%/yr) | 3.0 | 3.7 |
  | Stability | 47.6 | 47.3 |
  | Share of nation-months in crisis | 0.063 | 0.068 |
  | Banking crises per world | 2.4 | 2.1 |
  | Depressions per world | 5.1 | 4.5 |

  New: about 9 sovereign debt crises and 0.9 defaults per world; state debt ends near 17% of GDP. Inflation is higher because bank-bought bonds create money.
- **Later in phase 1:**
  - bondholders as an interest-group demand: rentiers oppose default and inflation, and their clout grows with their holdings
  - war bonds
  - a central bank that buys bonds (quantitative easing) as a distinct tool
  - IMF-style bailouts with conditions, from blocs and great powers (lending as diplomatic leverage)

**Phase 2, layer 1 ✅ (first pass): payments, lending and exchange rates** (`js/payments.js`).
- **Reserves:** earned by exports, spent on imports (world trade balances, so they only move between nations); reparations are paid out of them.
- **Foreign lending:** the owners' capital that used to leak abroad (0.5% of the investment pool a month) is lent to nations short of reserves, from nations with reserves to spare, and funds investment there. Interest and repayment flow back to the lenders' owners; debts past 120% of GDP are defaulted on (halved), and no one lends to the defaulter for five years. When a borrower ceases to exist, its lenders lose what it owed. Every foreign debt is someone's asset.
- **Exchange rates:** a currency falls as reserves drain and rises as they pile up (0.3× to 1.6×). A weak currency makes the nation buy less abroad (world and bloc trade), a strong one more, though never more of a good than it lacks at home, raises import prices at home (half the fall passes through) and pays exporters more at home.
- **Rationing:** a nation in arrears (reserves below −10% of GDP, no one left to lend) must cut imports outright.
- **Interface:** a Balance of payments card in the Economy tab (reserves, trade, debts and lenders, interest, exchange rate, rationing) and alerts.
- **What we learned tuning it:**
  - the persistent deficits were in world trade, in goods a nation lacks (oil, timber, fiber, meat, clothes), so a currency floor forced hard rationing
  - letting a weak currency win export share took sales from every other nation's firms and multiplied bankruptcies (+40%), so the adjustment now runs through imports only
  - recycling surplus reserves as official loans piled up foreign debt and cut living standards, so it was left out
- **Measured** (48 worlds × 40 years each, against main; ± is the standard error):

  | Measure | Main | Phase 2 layer 1 |
  |---|---|---|
  | Regime changes per world | 15.1 ± 1.2 | 16.9 ± 1.3 |
  | Stability | 47.7 | 47.5 |
  | Share of nation-months in crisis | 0.065 | 0.068 |
  | Growth per person (%/yr) | 1.27 | 1.30 |
  | Depressions per world | 6.2 | 6.4 |
  | Living standard | 42.4 | 42.4 |
  | Bankruptcy waves per world | 122 | 112 |
  | Sovereign defaults per world | 3.3 | 2.1 |
  | Banking crises per world | 6.2 | 5.2 |

  New: about 5 balance-of-payments crises per world; imports rationed (by more than 10%) in 18% of nation-months, mostly resource-poor nations that now pay for their imports; foreign debt about 0.5% of GDP.
- **Review fixes** (re-measured on 24 worlds × 40 years; every measure within the noise of the first pass): a strong currency could import up to twice a nation's shortfall in open economies; a foreign default's mark on credit was erased the next month; debts of annexed nations stayed on their lenders' books forever.
- **Side effects to watch:** frequent rationing in import-dependent nations; no foreign default happened in the layer-1 worlds (new borrowing then stopped at 60% of GDP; 25% since layer 3); foreign lending is small because only 0.5% of private capital looks abroad each month.
- **Still to do in phase 2:** recycling surpluses without the debt pile-up (lending at market rates by banks), tariffs that cut imports without cutting exports (with 4d), currency crises and pegs, foreign ownership (with phase 3).

**Phase 2, layer 2 ✅ (first pass): pegs and currency crises** (`js/payments.js`, `js/money.js`).
- **The real exchange rate:** trade now responds to the currency's value times prices at home over prices abroad. A floating rate behaves as in layer 1; on a peg, only prices can move it.
- **The gold standard as a peg:** the currency is held at its parity (fixed when a nation goes on gold). Deficits are paid in gold, and the money supply follows the gold out, so prices fall and the real rate with them (price-specie flow).
- **Speculative attacks:** when a gold nation's reserves fall below −8% of GDP, speculators attack. Owners send 2% of their capital a month to the nation with the most reserves to spare (it moves, nothing is lost), interest rates carry a 4% premium, and owners abroad lend up to three times as much, but only as much more as the defenders need; defenders are served first. The attack is beaten off when reserves are back above −3% of GDP or have risen four months running; speculators then wait two years unless reserves hit a new low.
- **Leaving gold:** the AI holds on by its politics (monarchies and theocracies longest, democracies with unemployment and dictatorships shortest); the player decides with a button on the card. The monetary law changes (to a central bank where elections are free, state money otherwise), interest groups react, and the currency falls fast for six months. Going back on gold needs reserves to back the parity and ten years since the exit.
- **Currency crises (floating):** a currency down a fifth in a year (not a devaluation after leaving gold) scares foreign lenders away for six months while capital flees; not called again within three years.
- **Interface:** the card shows the regime, parity, real rate and gold flow, warns before an attack, and explains a run while it lasts; alerts and news for attacks, defences, exits and collapses.
- **What we learned tuning it:** on a peg, deflation barely closes a deficit in goods a nation lacks, and foreign lending is small (only 0.5% of capital looks abroad), so most gold nations with structural deficits are forced off within a few decades, as the interwar gold standard was. Beaten-off attacks needed a cooling-off period or they restarted every month.
- **Measured** (24 worlds × 40 years, against layer 1; z is the difference in standard errors): growth 1.31 → 1.26 (−0.8), inflation 3.8% → 4.3% (+1.5, more nations leave gold), stability 47.3 → 47.6, crisis share 0.070 → 0.069, unemployment 1.53% → 1.54%, regime changes 17.6 → 16.8, wars 5.8 → 5.6, sovereign defaults 1.9 → 3.0 (+1.2), debt crises 11.5 → 14.6 (+1.0), imports rationed in 19% → 21% of nation-months. New per world: 5.6 attacks on gold parities, 1.0 defended, 4.5 exits from gold, 0.3 currency crises.
- **Side effects to watch:** most gold nations leave gold within 40 years; slightly more inflation, sovereign defaults and debt crises (all within noise so far).
- **Still to do:** bank lending abroad at market rates (it would let pegs be defended and ease rationing), pegs to another nation's currency (with spheres of influence), the player choosing the parity on returning to gold.

**Phase 2, layer 3 ✅ (first pass): banks lend abroad at market rates** (`js/payments.js`).
- **Bank lending:** banks in nations with reserves to spare lend 1% of the surplus a month abroad, as far as their capital allows (none in a banking crisis; state banks half as much, unregulated banks more). Together with the owners' capital, it goes to nations short of reserves.
- **Market rates:** borrowers pay a base of 6% plus premiums for debt abroad (0.2 points per point of GDP), war and empty reserves, and borrow less when the rate is high. Borrowing stops at 25% of GDP (was 60%).
- **Paid down:** foreign loans are repaid over about ten years, out of reserves when there are any.
- **Contagion:** a foreign default costs the lending banks their share of the loss in capital, which can bring on a banking crisis at home (credit.js); news and a notice when it hits the player's banks.
- **Interface:** the card shows the rate we pay abroad with its parts, and our banks' loans abroad.
- **What we learned tuning it:** at 3% of surplus reserves a month and a 60% cap, structural deficits were rolled over until foreign debt reached 36% of GDP; banking crises doubled and sovereign defaults rose 2.6×. A third of the lending, a 25% cap and a steeper premium brought debt to 14% of GDP with every other measure in the noise.
- **Measured** (24 worlds × 40 years, against layer 2; z in standard errors): growth 1.26 → 1.28, stability 47.6 → 47.4, crisis share 0.069 → 0.066, banking crises 5.9 → 5.8, sovereign defaults 3.0 → 3.1, debt crises 14.6 → 16.0, living standard 42.1 → 42.0, rationing 21% → 22% of nation-months; foreign debt 1% → 14% of GDP. Gold: attacks 5.6 → 10.8 per world (more nations stay on gold to be attacked), defended 1.0 → 7.3, exits 4.5 → 3.4 (−2.1). Balance-of-payments crises 5.3 → 6.4 (+1.9).
- **Fixed on the way:** reparations and the treasury's share of foreign debt service moved the treasury after the budget was financed, so the state's debt briefly did not match what its holders owned. Both are now charged with the next month's budget.
- **Side effects to watch:** rationing did not ease (the deficits are in goods some nations cannot make, and lending only postpones paying for them); more balance-of-payments crises.
- **Still to do:** lending with conditions (bailouts by blocs and great powers), pegs to another nation's currency (with spheres of influence), foreign ownership (phase 3).
- **Review fixes (after layers 1–3 merged):** a nation defaults abroad at most once in five years (it used to default again every month while its debt stayed above 120% of GDP). A reborn nation starts its payments afresh. Leaving gold no longer cancels an unrelated bill. A currency crisis runs out on gold too. Gold flow counts capital flight, which leaves after the trade settlement. Hot money no longer triples lending to nations that are not under attack. The rules for going back on gold (reserves, ten years) now also hold when a bill passes late, when a bill is decreed, and when a new regime brings in gold with its laws. Bloc recruitment and invitations skip nations at war with a member. Measured (24 worlds × 40 years against main): growth 1.25 → 1.26, calm-year falling-GDP share 0.264 → 0.251, inflation 4.2 → 4.4, stability 47.3 → 47.2, crisis share 0.073 → 0.075, unemployment 1.59 → 1.59, regime changes 19.0 → 17.6, wars 5.5 → 5.2; gold attacks 11.8 → 8.8 and exits from gold 4.1 → 2.2 per world, because revolutions no longer put nations back on gold they cannot back.
- **State bonds sold abroad go through reserves:** a foreign lender buying state bonds now pays in reserves, and coupons and repayments to foreign holders are paid out of the borrower's reserves (fiscal.js `bondReserves`). The Balance of payments card shows the state bonds held abroad. Measured (24 worlds × 40 years against main; z in standard errors): growth 1.26 → 1.26, stability 47.2 → 47.1, crisis share 0.075 → 0.078, unemployment 1.59 → 1.64, regime changes 17.6 → 19.7 (+0.7), wars 5.2 → 6.3 (+1.2), banking crises 6.3 → 8.1 (+1.1), depressions 6.6 → 8.0 (+1.3), debt crises 15.3 → 18.3 (+0.9). Each is within noise, but all point to more financial stress, as expected now that deficits funded abroad cost foreign currency. **Side effect to watch.** Also: AI bloc leaders' invitations now need the members' vote, as the player's do (within noise).

**Phase 2 (folds into 4d): balanced trade.** Every import is someone's export. A trade deficit is paid with reserves, foreign borrowing or a falling currency. This is the base for contagion, exchange rates, capital flows and currency crises. The investment pool's leak abroad becomes real foreign lending and ownership.

**Phase 3 (folds into 4e): owning assets.** Shares, land and mortgages are held by specific pops and banks, so the wealth cap goes away (savings become assets), crashes destroy real wealth, and foreclosures move land between classes.

**Politics and gameplay that fall out of it:**
- Debt becomes a political issue: bondholders oppose default and inflation, debtors (farmers, the indebted state) want inflation.
- Lending is diplomatic leverage: a creditor nation can demand terms, refuse rollovers, or seize collateral.
- **A sources-and-uses panel in the Ledger:** where every unit of money comes from (taxes, borrowing by lender, printing) and where it goes (spending by category, interest by holder), plus who holds the debt over time. The Economy tab's debt card is the first piece of it.

### 4d. The world economy
- **Contagion:** a recession in a big economy cuts world-market demand, and its trading partners feel it.
- **Exchange rates and capital flows:** money moves toward high interest rates and strong currencies. Devaluation helps exports, makes imports pricier and adds inflation.
- **Sovereign debt and currency crises:** lenders stop lending, a currency peg breaks, and a forced devaluation or default follows. Bailouts come with conditions, a lever for blocs and empires.
- **Protectionism:** raising tariffs in a depression protects jobs at home and deepens the global slump.
- **Substitutes (M; the owner's decision):** a nation short of a good is not stuck rationing imports forever. Two concrete mechanisms, no abstract "substitute" good:
  - **Switching between close goods:** pops' and industries' needs are grouped (fuel: coal or oil; cloth: cotton, wool or other fibers; food: grain or meat), and the mix within a group shifts toward the cheaper good as prices move. A nation short of oil burns more coal; prices do the work, nothing is scripted.
  - **Synthetic industries:** technologies unlock costly buildings that make a scarce good from what the nation has (synthetic fuel and rubber from coal, margarine from vegetable oils). They cost more than importing, so being cut off still hurts, but less.
  - **Why:** import rationing hits about a fifth of nation-months today in nations that lack a good entirely (closed-loop payments, layers 1–3). Substitutes ease it at a price, and make self-sufficiency a real strategy: the fascist state's push for autarky ("Governments that play differently"), preparing for blockades (Milestone 5's navies and trade routes), and "build synthetic plants or secure a supplier?" as a decision for the player and the AI.
  - **Meshes with:** goods and markets (needs and prices), payments (imports and reserves), technology (the unlocks), war (blockades), and governments (autarky).
  - **Measure:** import rationing and balance-of-payments crises should fall; growth, living standards and prices should stay near main; synthetic plants should be built mostly where a good is scarce or blockaded.
- **The trade view** (in the style of Victoria 3):
  - **Step 1 ✅ (first pass): bilateral flows and the interface.**
    - `js/tradeflows.js` splits the pooled bloc and world markets into flows between nations each month: bloc partners first, then the world market, shared out by each exporter's share of world sales. Flows are valued at world prices and kept as a 12-month average.
    - It is accounting only. 24 worlds × 40 years come out identical to main in every measure but speed (about 2 ms more a month), and a test checks that the flows add up to each nation's exports and imports and that the economy is unchanged with them.
    - Interface: a Trade map mode (lines thick by value, filter by good, hover for what flows each way and how much each side depends on the other), trading partners per good in the Market tab, and trade with the selected nation in the Diplomacy tab.
  - **Step 2:** routes with distance and shipping costs, chokepoints and straits, blockades of specific routes (with Milestone 5's navies), and animated trade flows on the map, so trade follows routes rather than shares of world sales.
  - Spheres of influence can now read trade dependence from these flows.

### 4e. The stock market and the land market

The asset side of the cycle. Through pops and goods: asset prices change what the owning and middle classes are worth, which changes what they spend, save and invest.

- **A stock market in each nation:**
  - **The price:** an index set by expected profits divided by the real interest rate plus a risk premium.
  - **Investors extrapolate recent gains,** so booms inflate bubbles above fundamentals.
  - **Crashes:** when prices run far above what profits justify, a shock (a default wave, a banking crisis, a war, a bad election) can crash them.
  - **Who holds shares:** capitalists, clerks and officials. Their wealth rises and falls with the index, and so does their consumption (the wealth effect).
  - **Firms invest more when shares are dear** (cheap to raise equity) and less when they're cheap.
  - **Buying on credit:** margin lending ties the stock market to 4b's credit.
- **A land market in each province:**
  - **Farmland** is priced from farm rents.
  - **Urban land** is priced from housing rents (3b), so city booms raise land values.
  - **Mortgages:** credit for housing links land, housing construction and banks. A housing bubble can burst, leaving mortgages unpaid and banks hurt.
  - **Deflation forecloses on indebted farmers.** Landowners and peasants with debts lose land, which feeds the agrarian league and land-reform demands.
- **Policy and law:**
  - financial regulation (margin limits, mortgage rules)
  - capital-gains and land taxes
  - land reform (redistributing large estates, which hurts landowners and pleases peasants)
  - nationalizing or privatizing listed companies
- **The AI plays it too:**
  - Investors in every nation react to share prices: they put in more when shares are dear.
  - AI governments respond to crashes with stimulus, bailouts or austerity (with 4c), shaped by their politics.
- **Interface:** an index chart and land prices in the Ledger, a "market overheating" warning on the alert bar, and crash news in the newspaper.
- **Measured:** bubbles and crashes should be rare and visible: a major crash about once a generation per nation, and land booms that follow urbanization.

### Player toolkit
- interest rates (where the law allows)
- money printing
- stimulus or austerity
- bank bailouts or nationalization
- price controls (shortages and black markets) and wage controls
- capital controls
- tariffs
- devaluation, or leaving the gold standard

### Ties to politics
- **Who wins and loses:**
  - inflation hurts fixed incomes and savers (clerks, officials, pensioners) and helps debtors
  - deflation crushes farmers and anyone in debt
- **Interest groups take sides on money:** business and banking want sound money, workers want full employment, landowners want cheap credit.
- **Downturns hit governments:** recessions cost incumbents elections, and depressions feed radical movements, so a 1930s-style slump can produce fascism or communism on its own.
- **War is paid for by printing or borrowing,** and pays the bill in inflation afterwards.

### Seeing it
- **New Ledger charts:** inflation, real versus nominal GDP, unemployment, interest rates, private debt, business confidence, and a marker for where you are in the cycle.
- **Breakdowns:** inflation broken into its causes (money growth, expectations, wages, imports).
- **Balance runs across many seeds,** aiming for cycles every 7–10 years, depressions rare but possible, and hyperinflation only under reckless policy.

### Also in this milestone (from the earlier plan)
- **Company and ownership models:** private capitalists, state enterprises, cooperatives and foreign owners. The ownership mix shifts with laws, and nationalization and privatization become political decisions.
- **Production methods:** each building chooses how to work (labor-intensive or automated, coal or oil power), changing inputs, jobs and output. Technology unlocks new methods.
- **Government bonds** with a credit rating.
- **Foreign investment:** build in other nations' special economic zones, own foreign companies, form multinationals.
- **Infrastructure per province:** roads, rail and ports limit how much a province can trade and produce, replacing the single infrastructure slider. This also feeds military supply in Milestone 5. Today the infrastructure stock is one number per nation (`E.infraStock` in `economy.js`), so a remote province is exactly as connected as the capital, and terrain matters only in battle. Serves rules 2 and 3, and the "distance that matters" item under World scale.
  - **First step (M to L, with 4d):** store the stock per province. The state builds where it is told or where investors push it; roads cost steel, timber, tools and laborers, as construction already does; the stock decays without upkeep.
  - **Reach of the state:** a province's distance from the capital, along the roads that exist, lowers tax collection and raises the cost and slowness of administering it, so a remote territory is harder to rule and supply because of the map, not because of a special rule. Separatism and the autonomy designations then have a cause that can be seen on the map.
  - **Terrain and climate start to count in the economy:** mountains raise the cost of roads, a natural harbor lowers the cost of trade.
  - **Measure:** growth and tax revenue by distance, the balance report's economy metrics unchanged on average, and a map mode (see Seeing it) that shows where the roads are and where the state's reach ends.
- **Resource depletion and an energy sector:** an electricity good, with power plants that need fuel.
- **Sanctions, embargoes and trade routes:** shipping between markets, with chokepoints and straits.
- **Economic statistics:** GDP by sector and the trade balance.

**Order inside the milestone:** 4a, then 4b (most of the gain is in these two), then 4c, then 4d. The remaining items slot in as they become relevant.

## History makers: notable people, the memory of defeat, world wars ✅ (first pass)

Asked for by the player: the people who shape an age, a lost war that a demagogue turns into a grievance and a grievance into a world war, and world wars themselves. Everything goes through systems that already existed (pops, idea currents, movements, interest groups, research, alliances and blocs, the war on the map), so the story is not scripted: each link happens only when its causes are there.

**Notable people** (`js/figures.js`):
- **Where they come from:** writers from the literate public (more with secondary schools and a free press), thinkers and inventors from university graduates. Each has a talent, politics of their own drawn from the public around them, and a renown that grows with every work and fades slowly.
- **Writers** publish books whose theme follows the times: grievance after a defeat, national epics where our people live abroad, anti-war novels after heavy losses, social novels in a slump, dissident writing under censorship, faith, or modernism in good times. A book is an idea shock to its current and a nudge to public opinion at home; famous books are translated by trade partners and neighbors with a free press. Grievance and anti-war books sharpen or soften the memory of defeat.
- **Thinkers** found schools (liberalism, socialism, fascism, traditionalism) chosen by their politics and pulled by the times. A treatise is a larger idea shock at home and abroad, worldwide for famous ones, and radicalizes the matching movement.
- **Inventors** add research in their field (up to about +30% for a famous one, more with a funded laboratory). Breakthroughs add progress to the current project, and AI research leans toward their fields.
- **Generals** gain renown and experience from battles won, learn command traits (Blitz Commander +15% attack, Defensive Genius +15% defense), grow less loyal as they grow famous, and after a war a hero may lead an opposition party.
- **Censorship and exile:** without a free press, a government can ban a writer or thinker; banned works circulate underground, and about a third of the banned flee abroad and write from exile. AI governments patronize those in tune with the regime and ban the rest.

**The memory of defeat** (`js/revanchism.js`):
- **The wound:** every losing peace (terms, a capitulation, a peace conference) records the victors, the humiliation of the terms and the war dead. *Revanchism* is a stock built from our former core land still ruled by others (weighted by our people there), the terms, the reparations still paid, the war dead and a disarmament treaty, amplified by hard times and the myth, sharpened by nationalist writers and demagogues, and softened by prosperity and warm relations with the victors. It rises quickly and fades over a generation, with a breakdown in the Politics tab.
- **Where it goes:** the nationalist movement's support (replacing the old permanent "lost land" flag), the fascist current, AI rearmament and revenge.
- **The stab in the back:** if the army comes home undefeated in the field (at least 55% of its prewar strength, under a quarter of the homeland occupied, no capitulation), veterans say it was never beaten. The myth is stronger when elected politicians, or a government or leader that took over during the war, signed the peace, and when a famous general says so. A crisis (player and AI) asks whether to tell the truth, honor the army and blame traitors at home, or seek reconciliation. The myth turns the military interest group against a civilian government and drains its legitimacy.
- **Demagogues:** when revanchism is high and the nationalist movement has a following, a demagogue takes its lead: a famous general, a grievance writer or a decorated veteran. Their charisma and renown draw crowds, and in a democracy they lead a nationalist party (founded if needed) whose vote grows with the movement. In power in a republic, they ask for an enabling act (player and AI).
- **Disarmament treaties** cap military spending for fifteen years. AI governments break them only when the victors look beatable (weakened, or matched by revisionist partners); breaking one costs infamy and the victors' goodwill.

**World wars** (`js/worldwar.js`):
- **Great powers:** the strongest quarter of the world by army and economy.
- **Wars grow:** each month, nations outside a war weigh joining it: allies whose friend is losing, pact members (defensive pacts defend; revisionist pacts attack together; pacts close ranks against their leader's great-power rival), neighbors with claims or a grudge, ideological crusaders, and great powers alarmed that one side will dominate. The player is asked when an ally is losing.
- **Alliance systems:** great powers facing a hostile rival of similar weight found pacts and recruit friends; nations nursing a defeat sign revisionist pacts ("Axis").
- **A world war:** great powers on both sides, three in all (or seven nations and half the world's output), the weaker side holding at least a third of the other's strength (half, for one nation against the world), for at least four months. Then AI belligerents mobilize and switch to war production, every nation's trade openness falls (shipping), exhaustion feeds communist revolutions in hungry nations, and new governments sign separate peaces.
- **The peace conference:** decided by the war score when the great powers are exhausted. The victors keep occupied land where their people live, free peoples the losers had conquered (new states take the victors' system), impose ten years of reparations and fifteen years of disarmament on the great powers that lost, and replace a beaten aggressor regime (always after its second world war lost). Nations that capitulated along the way come to the conference too. The victors draw together in an alliance.
- **War weariness:** every belligerent remembers its war dead (as a share of its people) for a generation, which lowers its appetite for war and for joining others' wars.
- **Interface:** the Notable people card (Leader tab), the Memory of defeat card with a breakdown (Politics tab), world-war badges, great-power standing and treaty limits (Military tab, and the military slider), great powers, world wars, figures of the age and the remembered dead (World tab), alerts, crises and news.

**Measured** (24 worlds × 40 years, the same seeds before and after; counts now come from every news item):

| Measure | Before | After |
|---|---|---|
| Regime changes per world | 15.5 | 15.6 |
| Wars per world | 6.4 | 5.9 |
| War length (months) | 15.3 | 17.8 |
| Stability, mean | 47.6 | 47.7 |
| Share of nation-months in crisis | 0.066 | 0.066 |
| Growth per person (%/yr) | 1.19 | 1.25 |
| Inflation (%/yr) | 3.7 | 4.0 |
| Nation-years above 50% inflation | 3.5 | 4.4 |
| Sovereign defaults per world | 2.8 | 3.8 |
| Strongest idea current, mean | 0.19 | 0.23 |

New: world wars in 12 of 24 worlds (0.67 per world, about 28 months each), and a second one in 4 of them. Per world: about 3 nations joining wars already under way, 1.4 wars of revenge, 4 demagogues rising and 0.8 coming to power, 0.5 stab-in-the-back crises, 0.5 separate peaces. About 2.3 notable people per nation, of whom 0.18 famous (renown 50+). Revanchism above 0.4 in 7% of nation-years. A month takes about 6% longer. In a search of 24 worlds × 50 years, most of the chain (at least four of its steps: the myth, a demagogue rising and coming to power, a war of revenge, a world war in its wake) appeared in a quarter of them, and all of it in two.

**Side effects to watch:** world wars are paid for by printing and borrowing, so hyperinflation (+25%) and sovereign defaults (+36%) rise afterwards. That fits "war pays the bill in inflation afterwards", but it should be checked once war bonds exist. War-weary nations fight about 7% fewer wars overall.

**Fixed along the way:**
- the balance report counted events only in the last 600 news items, so long-run counts were too low (all counts above are from complete logs, before and after)
- the report's immigration figure divided by zero for nations that no longer exist
- movement leaders aged two years a year
- a nation that capitulated in a war of many nations stayed occupied until the whole war ended

**Later passes:**
- the player negotiating at the peace conference (today the victors' terms follow the war score)
- war guilt and reparations paid in goods
- ✅ the war dead taken out of the soldier pops (first pass, `buryTheDead`; scheduled early, with the first step of "Armies come from the economy and the pops" in Milestone 5)
- war bonds
- a League of Nations
- a revanchism map mode
- artists and industrialists among the notable people
- inventions that spread to other nations
- a campaign chapter

## Political economy: choices that land politically (M each; the owner's decision)

The economy already decides who prospers and who suffers. This milestone makes that the heart of play: the player decides through politics, and feels each economic choice as politics. In this order:

1. **Who wins, who loses, before you choose.** Every economic decision (taxes, tariffs, spending, the monetary and banking laws, money growth, labour law) shows beforehand which classes and interest groups gain or lose, roughly by how much, and how angry the losers will be (from their living standards, savings, debts and jobs as the simulation computes them, not a new score). After the choice, the same view shows what actually happened.
   - ✅ **First pass, law reforms** (`js/winners.js`): each reform option in the Politics tab shows every interest group with a stake, the biggest stakes (by clout) first: its clout, its loyalty now, the day the law passes (its reaction to the change) and where it drifts in time (the law's lasting pull on its loyalty target, plus any demand the law meets or creates), whether that takes it under the line where the state is warned of a disloyal group (25) or back over it, and the change in the support meter (through the power base and the clout-weighted groups). Read-only; a test passes each law in a copy of the game and checks the view against what really happens.
   - ✅ **Taxes, spending and tariffs** (`policyWinners`, winners.js): the interest groups' loyalty targets now come from `interestTargets` (sim.js), one function the monthly tick and the view share (fingerprints after 10 and 40 years identical to main). Under the Economy tab's sliders, a live card compares the policy as the month began with the sliders as they stand: each group with a stake, biggest by clout first, how far its target moves, where its loyalty is heading, whether it turns disloyal or is won back, and the support meter once loyalties settle; a button puts the sliders back. A slider moves no loyalty at once: loyalty closes 7% of the gap to its target each month. A test plays the same month with and without a tax and education change: the intelligentsia moves exactly as predicted, business and workers a little more, because the tax also cuts their incomes at once (that is step (b)). Money growth moves no group directly; the card says so.
   - ✅ **Money growth** (`moneyWinners`, `moneyProjection`, winners.js): under a printing government's money growth slider, a card shows who gains and who loses from the inflation, through prices rather than loyalty. It projects the next year of the money system for the setting as the month began and for the slider as it stands, with money.js's own equations at its own weekly step: money, prices with the inertia of expectations, wages chasing prices at the labour law's speed, savers earning half the interest rate. It shows how many points faster or slower prices rise; what savers gain or lose in real terms, with the classes that hold most savings named; how much less (or more) wage earners' pay buys within the year; and how the state's debt and the private bank debts shrink or grow in today's money. Real growth and bank lending are held as they are, so the card reads the difference between two settings. A test plays a year at 4% and at 20% money growth: the projected extra price rise and the fall in real wages match the game within 30–40%. Interface only (fingerprints identical to main).
   - ✅ **Who pays a tax, who gains from welfare** (`classIncomeWinners`, winners.js): the sliders' card also shows each class's take-home income at once, from the economy's own accounts (gross pay × (1 − tax) + welfare), with gross pay held as it is: the direct effect before prices, jobs and wages respond. A test plays a month with and without a 5-point tax rise from the same save: each class's income falls by about what the card shows. Interface only (fingerprints identical to main).
   - ✅ **"What actually happened", for the crisis choices** (`choiceSnapshot`, `sinceChoice`, dilemmas.js): when the player answers a banking crisis, a run on the currency (or leaves gold from the Economy tab) or a debt crisis, the choice keeps a picture of the nation (each interest group's loyalty, support, stability, unemployment, living standards). For three years the matching Economy tab card shows what has moved since, the biggest movers by clout first, with a note that not all of it is the choice's doing. Kept in saves; AI nations keep none. Interface only for AI worlds (balance reports identical).
   - ✅ **"What actually happened", after the sliders and laws** (`notePolicyChoice`, `policyChoiceMoves`, sim.js; `lawChoice` in `enactLaw`, laws.js). The first time in a month the player moves a slider (spending, taxes, tariffs, money growth), the game keeps a picture of the nation as it stood before (the same `choiceSnapshot` as the crisis choices); later moves that month count as the same choice, and putting the sliders back clears it. From the next month on, for three years, the Policy card in the Economy tab shows what was set ("We set tax rate 25% → 30%, education 3.0% → 4.0%") and what has moved since: unemployment, living standards, support, stability and the interest groups that moved most, by clout. A law the player's nation adopts (passed, forced or put to a referendum) is pictured the same way, shown on the Constitution card. A new choice replaces the old picture. Kept in saves; AI nations keep none, and nothing in the simulation reads it (fingerprints identical to main).
   - ✅ **Whose pay the budget is** (`statePayChange`, `STATE_PAY`, winners.js): the take-home line of the sliders' card now also counts the state's own pay, as economy.js pays it: half the army's budget is soldiers' pay, 70% of police spending officials', 70% of schools and of hospitals clerks' (30% of schools the clergy's), 40% of public works laborers'. A cut in the army's budget shows at once as a cut in soldiers' take-home income, more for schools as a raise for the clerks, taxed like any wage. A test plays a month with the army cut 1.5 points and schools raised 1 from the same save: soldiers' and clerks' incomes move by about what the card shows. Interface only (fingerprints identical to main).
   - **Next:** (b) the rest of the effect on classes' living standards: who gains from a tariff (home producers' sales and wages against dearer imports for everyone), from the economy's own numbers, so the card shows the second half of a slider's effect; (c) ✅ done (above), except that only the latest choice of each kind is kept: a history of choices would let the player compare them; (d) the AI reads the same targets when it sets its own budget (today it follows its stance), so governments avoid angering the groups they depend on.
     - ✅ *(d), first pass* (PR #69, which carries #56's work; `aiHeedBackers`, sim.js): before an AI government settles its budget, it reads its backers' loyalty targets with `interestTargets`, the function the player's sliders card uses. A change that would set an uneasy member of its power base (loyalty under 45) further against it is taken only halfway, and never at the cost of the budget. A tax cut, a spending rise or a tariff change is halved. A spending cut is halved only if the money is found by cutting another line the uneasy backers mind less, so total spending stays where the budget put it and the pain moves to groups outside the power base (mostly the army). A tax rise, and more police for restless streets, always go through. Lenders' limits, war and debt come first: it does not hold back when the deficit must be closed, at war, or with debt above 30% of GDP. In a 14-nation world it holds back a handful of changes in 20 years (3 to 5 in the worlds checked), mostly welfare and infrastructure cuts: it matters when a backer is uneasy and debt is low. *Measured* (24 worlds × 40 years against main): within noise. Growth 1.33 → 1.32, stability 47.5 → 47.9, crisis share 0.077 → 0.069, regime changes 17.7 → 16.5, banking crises 7.9 → 7.2, debt crises 24.8 → 21.9, sovereign defaults 5.4 → 4.6, inflation 4.5 → 4.5, promises broken 2.5 → 2.9; speed unchanged. Prudent-nation check (12 worlds): the prudent nation's stability is 47.0 against 43.6 played as usual (main 47.7), its months in crisis 0.07 against 0.125 (main 0.065). *How it got there:* #56 held back half of every unpopular change, and the only changes it ever held were austerity packages, so budgets loosened and crises rose. Holding back police rises let unrest build, and heeding backers while debt was high weakened a prudent government (its stability fell to 45.6–45.9). *Next:* weigh the whole clout-weighted support in free states, not only the power base, and let a government seek the changes its backers want, not only avoid the ones they hate.
2. **Crises as political dilemmas.** A crisis stops being a button and becomes a choice in which every option costs someone, decided by the player and by AI governments by their politics:
   - ✅ *banks failing* (`js/dilemmas.js`): once in each banking crisis, a government with private banks chooses. *Bail them out:* the treasury recapitalizes the banks and lending resumes in a third of the time; business is relieved, workers ask why bankers were rescued. *Nationalize them:* through the "State banks" law (every group reacts as to that law), recapitalized, the owning classes lose 15% of their savings with their stake, lending resumes in half the time and is state-directed from then on. *Let them fail:* no public money, the owners lose their stake, and lending stays frozen for the whole crisis. The player gets a dialog showing each answer's cost, the months of frozen lending, whose savings go and every interest group's reaction (and the support meter's change), plus "Decide later" while the crisis lasts. AI governments weigh the same numbers by their politics: support through their power base, the cost against a treasury that may already be in debt (no rescue above 110% of GDP), how much a long freeze hurts an economy that runs on credit, and their ideology (the left nationalizes, market liberals let banks fail). This replaces the random AI bailout and the player's bailout button. *Measured* (24 worlds × 40 years against main): per world, 3.3 bailouts, 0.7 nationalizations and 1.8 banks left to fail, out of 8.1 banking crises (main: 4.9 bailouts, from the old random rule). Everything else is within noise: growth 1.37 → 1.42, inflation 4.8 → 4.9, stability 47.8 → 47.1, crisis share 0.072 → 0.084, unemployment 1.61 → 1.67, regime changes 22.5 → 23.8, banking crises 8.2 → 8.1, depressions 7.5 → 7.2, speed unchanged. Calm years with falling output 0.250 → 0.232 (−2.0 SE), slightly fewer. Wars 5.3 → 6.8 (+1.5 SE): war counts swing with the random draw. *Watch:* nationalization is permanent (state banks lend less), so the share of state-banking nations should not climb steadily over the decades. *Next:* the other three dilemmas below, in the same form.
   - ✅ *a run on the currency* (first pass, `currencyOptions` in dilemmas.js): when speculators attack the player's gold parity, a dialog sets out the two answers instead of a notice. *Defend the parity:* interest rates carry the 4% premium while the attack lasts and owners keep sending capital abroad (the monthly flight is shown); dearer credit deepens the slump, so borrowers and the jobless pay (today's unemployment is shown), while savers and creditors keep money worth its weight in gold. The vow is recorded and shown in the Economy tab. *Leave the gold standard:* the monetary law becomes a central bank (free elections) or government money, every interest group reacts as to that law (shown with the support meter's change), and the currency falls: exporters gain, imports (their share of GDP is shown) grow dearer for consumers, savers and foreign creditors are paid in cheaper money, and no new parity is believed for ten years. "Decide later" keeps the Economy tab's buttons, and the alert bar asks for the decision. AI governments are unchanged: they already decide by who they answer to (`aiLeavesGold`: monarchies and theocracies hold gold longest, democracies with high unemployment and the new dictatorships give up soonest), so AI-only worlds play exactly as before. *Next:* show the expected rise in unemployment from defending (from the interest rate's effect on credit and construction), and have AI governments weigh the same interest-group reactions instead of fixed patience by regime.
   - ✅ *a debt crisis* (first pass, `debtOptions` in dilemmas.js): when lenders refuse the player's nation credit, a dialog sets out the answers instead of a notice. *Cut spending by 15%* cuts every spending line, with each interest group's new loyalty target and the support meter in time (the same `policyWinners` as the sliders) and the cut as a share of GDP. *Print money* turns on the presses under government-controlled money (savers and wage earners pay through inflation, debtors gain; the money growth card shows how much); under other monetary laws it is shown as unavailable, with why. *Default* writes off half the debt and shows who pays: the domestic savers' loss, the banks' lost capital and whether it would start a banking crisis, and each foreign lender's loss (they turn hostile); it costs 15 political capital. Raising taxes stays on the sliders. The choice is recorded and shown in the Economy tab. In the first pass AI governments kept their old rule (`aiDebt`: forced cuts, and the deeply indebted default, populists sooner).
     - ✅ *AI governments answer by their politics* (`debtScores`, `aiDebtAnswer`): within a few months of the crisis breaking, once per crisis, they weigh the same three answers. A cut is scored by the support its interest groups would give or withdraw (through the power base), by ideology (the right cuts) and against unemployment (cuts deepen a slump). Printing needs government money and is scored by ideology (the left prints) and against inflation already running. Default is open only to a state deep in debt (over 50% of GDP) or interest (over a quarter of revenue), and is scored by ideology, the interest burden, and against a banking crisis at home and hostile foreign lenders. A government that chose to print keeps the presses on while the crisis lasts. A government that cut or printed can still default later under the old rule if the crisis drags on. *Measured* (24 worlds × 40 years against the first pass, which plays like main for AI nations): per world, 18.0 debt crises answered with cuts and 1.7 with printing (few AI nations print their own money), out of 21.3 debt crises (24.9 before, −0.8 SE); sovereign defaults 5.4 → 4.4 (−0.7 SE). Growth 1.42 → 1.31 (−1.4 SE) and calm years with falling output 0.232 → 0.251 (+1.7 SE): cuts in a crisis cost growth, as austerity does. Stability, the crisis share, unemployment, inflation, regime changes, wars and banking crises are within noise. A first version also let AI governments choose default by score: defaults rose from 5 to 31 per world, so default keeps its old rule. *Watch:* growth; if it stays lower, AI governments may be cutting too deep (15% of every line) where a smaller cut would win the lenders back. *Next:* a payments crisis as the fourth dilemma; give governments under gold or a central bank a real alternative to cuts (raising taxes, which the sliders already do).
   - ✅ *a payments crisis* (first pass, `paymentsOptions` in dilemmas.js): when the player's nation runs out of foreign currency, a dialog sets out three answers instead of a notice. *Ration imports:* the automatic cut goes on (its size now, up to 60%), and the goods we import most are named as where the shortages land. *Raise tariffs by 10 points:* dearer imports, shelter for home producers, more revenue, with each interest group's new loyalty target and the support meter (`policyWinners`); unavailable when a bloc sets the tariff. *Stop paying our foreign debts:* half the foreign debt is written off, each lender's loss is named, they turn hostile and their banks may freeze; unavailable within five years of the last default. The choice is recorded with "what actually happened" since. AI governments keep their rules (rationing is automatic, the deepest debtors default), so AI-only worlds play as before. *Still to do:* "borrow with conditions" (a foreign power's leverage) comes with spheres of influence (Order item 16).
3. **Economic pain lands on specific groups.** Inflation hurts savers and wage-earners and helps debtors; deflation hurts indebted farmers and firms; unemployment radicalizes workers; a devaluation splits exporters from consumers; a credit boom enriches owners and a bust ruins them. Much of this already runs through each class's living standards; it is made sharper, traced to its cause in the breakdowns, and carried into interest-group demands and movements.
4. **Getting policy through politics.** In a democracy an economic policy needs a majority: coalition partners ask for something in return, the opposition can block it, interest groups lobby, and a failed bill costs the government its mandate (step 5). Autocracies need their power base instead (the army, the court, the party, the clergy). This is the parliament screen of "Governments that play differently", brought forward.

5. **Governing without political capital** (the owner's decision; the most emergent design). Political capital stops being a currency. Measured on AI nations (6 worlds × 40 years): at the cap of 100 in 81% of nation-months, never below 15, and AI governments propose laws without paying it, so it limits nobody and the AI does not play the same game as the player (design rule 6). What a government can do comes instead from systems that already exist:
   - **Deals and promises.** Interest groups, coalition partners and the power base name their price (their demands, a ministry, a policy, money for their region) for backing a decision. A promise is recorded: what, to whom, by when. Keeping it ties the government's hands (that tax cannot be reversed for a while); breaking it costs that group's loyalty and trust for years, held in its leaders' memories (characters' goals, memories and opinions). A broken promise to the army is how coups start.
   - **Forcing.** The government can always decree or force a vote. The cost scales with how weak its support was and who opposed it: the opposing groups' loyalty falls, their leaders remember, their movements and parties gain, owners hold back investment. Each opponent becomes a named rival, not a number.
   - **Mandate.** Not a currency but a modifier on support and on what deals and forcing cost. It rises with election wins (a honeymoon), victories and growth; falls with scandals, defeats, failed bills and time in office. Calling an early election to renew it carries the risk of losing.
   - **Dictatorships are easier, for real reasons.** Fewer people decide (the power base), decrees take effect at once, and there is no parliament to persuade. The danger is the same few: their loyalty decides coups. With a muzzled press, the "who gains, who loses" preview grows less certain.
   - **Pacing: about five big decisions a year,** of varying weight, arriving rather than bought: crises (step 2), interest-group demands, partners' asks, opportunities, the government's own reforms. Routine matters run without the player.
   - **Stages, each measured:**
     1. ✅ *First pass* (`interestPrices` in winners.js, `payInterestPrice` in laws.js, `aiPayPrice` in sim.js). Stop the clicking: putting a bill forward costs no political capital, for the player as for AI governments (who already paid none); support in parliament or the power base decides it. "Meet with them" (+6 loyalty for 8 capital) is gone. In its place, every interest group has **"Hear their price"**: the group names what it wants for its loyalty, from what it really wants: *its bill* (the law it most wants changed: put forward at once, with today's backing, what it gains when it passes, and every other group's reaction) and *its policy* (the one slider move, a spending line up or a tax or tariff change, that lifts its loyalty target most: how far, about how much in six months, what it costs the treasury a year, and how every other group's target moves). Paying hands out no loyalty: the group warms as the bill passes or as its loyalty drifts to the new target, and a radical leader whose price is paid may soften. Rule 6: the AI's flat "+8 loyalty to the power base for 0.5% of GDP" when its stability is low is replaced by the same path: it hears its least loyal backer's price and pays the one the rest of its power base minds least, weighing a policy's cost against its debt. *Next:* the price becomes a promise with terms and a deadline (stage 2); co-opting and discrediting leaders, appeasing, and the other actions still cost political capital until stage 5.
     2. ✅ *First pass* (`makePromise`, `tickPromises`, `breakPromise` in laws.js; `aiHoldPromises` in sim.js). Deals and promises: every price paid is a promise, kept in a ledger (`c.promises`: which group, what, until when). *Its bill:* withdrawing it breaks the promise (a failed vote does not; passing keeps it). *Its policy:* the slider is bound for two years, at least (or at most) the promised value. Moving it back breaks the promise at the month's end: the group loses 10 loyalty at once, its leader remembers it for ten years (half-life; "Broke a promise to their group", in the characters' memories) and turns radical half the time, and for five years the group asks more (its next price must be bigger and lift its target further). A kept promise is remembered warmly. The Economy tab lists the promises under the sliders and warns, before the month runs, when the sliders as they stand break one; the price dialog states the terms. AI governments hold their promises, except when lenders will not fund the deficit (a costly promise to a group outside the power base breaks) or in a debt crisis (any costly promise breaks). *Next:* promises with other counterparties (coalition partners, the power base in an autocracy); a broken promise to the army feeding coup plots directly; deadlines shown on the timeline.
     3. ✅ *First pass* (`forceCosts`, `forceLaw`, `aiForce` in laws.js). Forcing: any bill under debate can be forced through, at no political capital: decreed where the regime rules by decree (no free elections, or an emergency), the vote forced in a free state. The cost scales with how far support fell short of a majority: the state loses legitimacy (free states 6 + 30 × shortfall, decree regimes 2 + 12 × shortfall) and stability (1 + 8 × shortfall); every group against the law loses loyalty by its stake (its preference against the law × (0.6 + 2.5 × shortfall), at most 25), on top of its reaction to the law itself; each opposing leader remembers being forced (a named rival in the characters' memories, ten-year half-life); and if business opposed, owners hold back investment (business confidence falls). The Politics tab shows all of it, rival by rival, before the click. AI governments force a stalled bill (six months, under a majority) that their power base wants when the backlash among their own backers, plus the legitimacy cost (weighed more in free states), is smaller than what the law gives them. *Next:* forcing a policy (not only a law) by decree; rivals acting on their grudge (plots, defections, movements gaining) beyond their opinion.
     4. ✅ *First pass* (`mandateOf`, `mandateParts` in laws.js). Mandate: a modifier from −1 to +1, shown in the Politics tab with its causes. An election won (`c.mandateWin`) or a new government brings a honeymoon of +0.5 that halves every year; growth adds or takes up to 0.3 (0.1 per point a year); a war being won or lost ±0.25; each bill voted down in the last two years −0.15; each year in office beyond four −0.06 (at most −0.3); legitimacy under 45 takes its shortfall / 100. Forcing a bill costs ×(1 − 0.4 × mandate) in legitimacy, stability and backlash, and a broken promise ×(1 − 0.3 × mandate) in loyalty, for AI governments as for the player: a new government forces its programme through in its first year, a tired one cannot. *Next:* an early election to renew the mandate (with the risk of losing); the mandate in the "who gains, who loses" previews; victories in war and scandals as one-off causes.
     5. Retire political capital: the remaining actions (characters, the press, blocs, subjects, bailouts, mobilization) cost what they really cost (money, relations, the loyalty of whoever loses out).
        - ✅ *Part 1, interest groups and the people* (laws.js, arena.js): "Appease" (+12 loyalty and a +6 modifier for 12 capital and 0.3% of GDP) is retired: "Hear their price" replaces it, and the campaign's lesson now teaches it. Co-opting a leader costs a council salary (0.1% of GDP) and angers the group's radical wing (+10 radicalism) instead of 15 capital. Discrediting one costs no capital, but under a free press the smear is exposed one time in three (−8 legitimacy, and the group turns further against us). A referendum costs no capital: it costs the risk of losing, and the people are asked no more than once a year (for AI governments too). 
        - ✅ *Part 2, characters and the press* (characters.js, arena.js): honoring a minister or general costs a generous budget (0.05% of GDP) and can be done once a year per person; retiring a general costs a state pension; arresting and smearing cost what they already cost (freedom, legitimacy, unrest; a smear traced back to us one time in four); offering a post can be made once a year, and a refusal is remembered. Courting a press baron costs dinners, access and exclusives (0.05% of GDP), once a year per paper; censoring costs freedom and the intelligentsia. No political capital in any of them.
        - ✅ *Part 3, cabinets, coalition partners and notable people:* appointing a minister costs no capital (the passed-over and the dismissed remember, and the outgoing minister's faction is slighted, as before); meeting a coalition partner's demand costs the policy itself, and concessions are money for their regions (0.1% of GDP) instead of 12 capital; patronizing a writer or inventor costs its stipend (0.2% of GDP) and cannot be repeated while it lasts; banning their works costs freedom and the intelligentsia.
        - ✅ *Part 4, mobilization, default and remaking the state:* mobilizing costs the factories their workers, the workers' loyalty and war weariness, as before, and no capital; defaulting costs the bondholders, the banks, foreign trust and a year of growth, and no capital; remaking the state costs no capital, but a failed attempt costs stability and legitimacy and may topple the government, as before, and the state can be remade only once in five years.
        - ✅ *Part 5, the domestic actions* (`DOMESTIC_ACTIONS`, sim.js): none costs political capital. Each costs what it costs (money, freedom, legitimacy, the people it hits) and can be taken again only after a wait (`wait`; once a year for propaganda, crackdowns and rallies, once in two years for reforms, anti-corruption drives and purges, six months between election campaigns; the button says how long). Five act through real things now: *a crackdown* breaks the most radical movements (up to two, `suppressMovement`: they shrink, may lose their leaders, nurse a grudge, and a very radical one riots), with unrest −8 on the day instead of a flat −25; *an anti-corruption drive* catches the corrupt and skimming ministers and generals (up to three, those who took most first, `anticorruptionTargets`): they lose their posts, what they skimmed (agency.js) goes back to the treasury, their friends at court remember, and corruption falls 3 + 4 for each one caught (before: a flat −12 whoever was caught); *a purge of the officer corps* dismisses the generals whose loyalty is under 50 and puts handpicked men in their place, the army shrinking 6% for each (at most 20%), instead of setting the army's loyalty to at least 65 (coups come from disloyal generals, so it now removes the danger itself); *liberalizing reforms* put the next freedom before parliament or the power base (a licensed press instead of state media, then a free press, the right to meet, the right to protest, as the students ask), which passes or fails like any bill, and political prisoners are released (the liberal movement cools by 8), instead of a flat +10 freedom and +12 intelligentsia; once the laws guarantee all four, there is nothing left to liberalize; *propaganda* goes through the press: where the state runs the papers, its message reaches as many as can read (or everyone, once there is broadcasting), approval 8 × that reach for six months; where papers are licensed or free, the government plants stories and buys advertising, so each press baron's attitude to us rises (0.19 licensed, 0.13 free, `tickPress` and `pressApproval`), and the direct effect is smaller (−35% licensed, −70% free) (before: a flat +7, or +10 with broadcasting, whatever the press). Player-only: AI governments do not take these actions (fingerprints identical to main). *Still flat:* the nationalist rally's approval (it should act through the nationalist movement and the public's ideas); and the AI should take the rebuilt actions too (rule 6).
        - *Still to do:* blocs and subjects, diplomacy, federal and separatist actions, the nationalist rally, still flat (see part 5), the AI taking the rebuilt ones, and unification; then the political capital meter itself.
   - **Measure:** regime changes and stability near today's (political capital may act as a release valve today, so taking it away could make governments fall more often); about five big decisions a year per nation; AI governments of different politics choosing differently in the same situation; promises kept and broken at believable rates; no single approach (always forcing, always dealing) best everywhere.
   - **The plan to finish it (agreed with the owner, December 2026).** Retire what is left in seven steps (0 to 6), each its own stacked PR measured on 12 worlds (step 0 is a refactor and needs fingerprints instead). Take them after the domestic actions (part 5) have merged, because they reuse its `wait` mechanism. Every action that cost capital becomes a real cost plus a cooldown; no new meter replaces the old one.
     - **The rule for every action:** (a) it costs what it really costs (money, relations, trust, obligations, the loyalty of whoever loses out); (b) it has a cooldown (`wait`, shown on the button: "available in 8 months"), the way the domestic actions have one; (c) the owner's rule is *within reason*: long enough that the action cannot be spammed, short enough that it is never pointless (a few months for a routine act, a year or two for a weighty one, per partner where the act is aimed at one nation); (d) the mandate scales what it costs and how long it waits; (e) the AI faces the same costs and the same cooldowns, so it does not act more often than today (it sits near the cap already, so capital limits it little).
     - **Step 0, one action system** (a refactor that changes nothing in the game; see "Consolidating the systems", idea 1). Every table of player and AI actions moves onto one shared definition (cost, cooldown, availability, effect, a "why not" message, an AI weight), so that each later step only has to say what its actions really cost and how long they wait. Proof: fingerprints identical to main after 10 years for 3 seeds. Do it before step 1, on top of the domestic actions' `wait` mechanism once that has merged.
     - **Step 1, diplomacy and war** (`DIPLOMACY` actions and the peace offer in sim.js). Improve relations, trade agreements and alliances: money, relations and, for an alliance, the obligation to be called into the partner's wars; a cooldown per partner. Denounce costs the relations it burns. Fund rebels costs money, and the target's grudge if found out. Declare war costs what it already costs (weariness, infamy, the allies' answer), plus a cooldown after a war ends. A peace offer costs war exhaustion and standing, with a wait between offers instead of capital.
     - **Step 2, subjects and the empire** (`empire.js`): offering protection, demanding vassalage, tightening control, granting autonomy, investing in a subject, integrating, annexing outright, declaring independence. Tribute, unrest in the land, the subject's resentment and the world's reaction; cooldown per subject, longer for the weighty moves (integration and annexation).
     - **Step 3, federal and separatist actions and blocs** (`federal.js`, `blocs.js`): special economic zones, autonomous regions, colonial administration, the regional actions (autonomy, suppress, referendum), federalizing and centralizing, founding a bloc and its membership acts. Money for the regions, the loyalty of the groups it hurts, and cooldowns per region and per bloc.
     - **Step 4, movement responses** (`movements.js`: meet the demand, suppress, co-opt the leader): the price of the demand itself, the backlash of a crackdown, a council salary for a co-opted leader; one response per movement per cooldown.
     - **Step 5, the oddities:** *propose unification* (ideas.js), the crisis rescue (`RESCUE.PC` in dilemmas.js: its real cost is the debt it takes on), the "Amend the constitution" event option, and the AI's 35-capital spend in `balance.js`.
     - **Step 6, remove the meter, last** (only when no action reads it): delete `c.pc` and `pcIncome`, the `pc` effect of laws (state media, no elections, sole ruler, planned economy, government money, state banks, state unions in laws.js), of the two technologies (Civil Service Reform and Public Relations in tech.js) and of the `pcGain` of each government type and the character traits (governments.js), the Society card row and tooltip, the "full" alert (alerts.js), the buttons' "Needs N PC" checks (ui-views.js, ui-dialogs.js), and the lines that teach it (the campaign, the hover explanations). Give the two technologies real effects (Civil Service Reform: less corruption and faster ministries; Public Relations: approval). Old saves simply drop the field.
     - **Measure at every step:** regime changes (today a release valve may be at work: the war-dead measurement already moved them by about 1.5 standard errors, so watch them), stability, wars, crisis share; about five big decisions a year per nation; no action that the player (or the AI) can repeat every month; the AI's action counts per nation near today's.

- **Meshes with:** pops and living standards, interest groups and their leaders, laws, movements, elections and coalitions, the budget and debt, money and banks, payments, characters' goals and memories.
- **Measure:** policies should have visible winners and losers in the balance report (living standards and loyalty by class); AI governments facing the same crisis should choose differently by their politics; no crisis option should be the right one everywhere.

## Consolidating the systems (found by reading the code, December 2026)

A read of `js/` against "How the systems connect". Idea 1 is scheduled (step 0 of "The plan to finish it", under Political economy step 5). Ideas 2 and 3 are unscheduled: do not build them unless the owner moves them into "Order". Each would be its own PR with its own measurement.

1. **One action system** (scheduled; refactor). The game has about twelve separate tables of actions: `DOMESTIC_ACTIONS` and `DIPLO_ACTIONS` (sim.js), `EMPIRE_ACTIONS` (empire.js), `SEPARATISM_ACTIONS` and `FEDERAL_ACTIONS` (federal.js), `MOVEMENT_ACTIONS` (movements.js), `CHAR_ACTIONS` (characters.js), `PRESS_ACTIONS` (arena.js), `FIGURE_ACTIONS` (figures.js), `LAW_ACTIONS` and `IG_ACTIONS` (laws.js) and `COALITION_ACTIONS` (coalitions.js). Only four of them (domestic, diplomacy, empire, figures) share `costOk` and `payCost`; the rest check their costs inline, and limits such as "once a year per person" (honoring, offering a post, courting a press baron) are written one by one. *The change:* one definition (id, name, cost in money, relations or loyalty, `wait` as a cooldown that can be per target, `check`, effect, AI weight, "why not" text), one function that lists what is available and one that performs an action, one shared way to draw the buttons with their cost and cooldown. Cooldowns are saved with the country (action and target mapped to the month it is next allowed). *How:* stacked PRs, a table at a time, starting with the four that already share the cost check; each keeps its political capital cost until its own step retires it. *Measure:* none beyond tests and fingerprints identical to main (10 years, 3 seeds); the player sees the same actions, with their cost, cooldown and reason shown the same way everywhere.
2. **Stability is derived and also pushed on its own** (unscheduled; moves balance). In sim.js the stability target is built from support, legitimacy and unrest, but it also takes its own flat terms, and several causes count in more than one meter: war exhaustion lowers approval (−0.25 per point) and stability (−0.1), and leader traits, cabinet, laws and temporary effects each feed approval, legitimacy and stability separately. *The change:* route each cause into one meter and make stability a pure readout of the meters it comes from, with its "see why" breakdown unchanged in form. *Measure:* 12 worlds, then 24 if regime changes move (they are already watched, see the war-dead measurement under "Armies come from the economy and the pops"); expect to retune the weights once.
3. **Partial control has three systems** (unscheduled; the largest refactor, after the political capital steps). Subject nations (empire.js: protectorate, vassal, puppet, colony), the status of a province inside a nation (federal.js: special economic zone, autonomous region, colonial administration) and occupied or non-core land all work on the same three quantities: how much of the tax the centre takes, how many soldiers it draws, and how much resentment or separatism results. *The change:* one "degree of control" ladder over provinces and nations that sets those three quantities, with the existing statuses as named rungs. *Measure:* 12 worlds; subjects, separatism and civil wars should stay near today's counts.

**Looked at and left alone:** money, credit, payments and the budget are separate layers with clear feeds (the systems table). "Factions" and "interest groups" are one thing under two names (`FACTIONS` in governments.js); a rename in the interface is cosmetic and can wait. The flat event modifiers are already covered by the events audit (Order item 12).

## Governments that play differently (M each)

Today the seven government types differ mostly in numbers: freedom, repression, growth, corruption, army size, political capital and their power base. Only a few have systems of their own (elections and coalitions in democracies, heirs and successions in absolute monarchies, no private owners under communism). Each type should play differently because of how it works, not because of its modifiers.

**What each type needs:**

| Type | Has now | Needs |
|---|---|---|
| Communist state | No private owners, high welfare, sham elections | A real planned economy: production quotas, fixed prices that cause shortages, queues and black markets, five-year plans as the gameplay loop. Party factions, purges, a succession decided by the leadership. |
| Military junta | A big army; disloyal generals stage coups | The officer corps as the electorate: commanders kept loyal with posts and budgets, a presidency that may rotate among them, a promised "return to civilian rule" as a legitimacy clock, coup-proofing that trades a weaker army for a safer regime. |
| Theocracy | A clergy loyalty bonus | Faith as legitimacy that literacy erodes, a clerical council that chooses the successor, religious law that shapes the economy (limits on lending), religious police, holy sites tied to the faiths, spreading the faith abroad. |
| Fascist state | Aggression and military bonuses | A leader cult fed by victories and spectacle (building on demagogue renown), corporatism (the state sets wages and prices with unions and business cartels), party militias competing with the army, a push for self-sufficiency. |
| Constitutional monarchy | A decorative monarch | Reserve powers: appointing a prime minister in a hung parliament, dismissing a government in a crisis, abdication crises, the monarch's popularity as a source of legitimacy. |
| Absolute monarchy | Heirs and disputed successions | The court: nobles and landowners as power holders, royal marriages that make alliances and claims to thrones, regencies, the crown's own income (with Milestone 8). |
| Liberal democracy | Elections, coalitions, polls, press, referendums | The parliament screen, bargaining over bills party by party, courts that can strike down laws, lobbying with money. This is where lawmaker play would live. |

**New types, emerging from combinations of laws** (as the hybrid names already do) rather than new presets:
- **Technocracy:** a merit-based civil service with parties sidelined. Ministers chosen by skill; legitimacy from performance (growth, prices, living standards) rather than votes.
- **Corporate state:** the largest companies govern, with influence weighted by ownership. Needs corporations as actors, after phase 3 of the closed-loop economy.
- **Competitive authoritarian:** real but tilted elections, through media control, electoral rules and a captured election commission. Partly possible already through the laws.
- **Also possible:** worker-council republics, and merchant oligarchies where the vote depends on wealth.

**Order:**
1. Replace the flat per-type numbers with mechanisms (with 4c).
2. Communist planning (ties into the economy milestone), junta officer politics, and the crown's reserve powers.
3. Technocracy as a law-based hybrid.
4. The corporate state, after corporations exist.
5. The monarchies' court and dynasties, with Milestone 8.

### National programmes (M; the owner's decision)

Long-term national goals, so a nation has a direction to work toward in peace as well as in war. Not scripted focus trees: a programme is a long commitment offered by the nation's real situation, and it works through the real systems.

| Programme | Offered when | What it does through the systems |
|---|---|---|
| Five-year plan | Communist state | Production quotas for chosen goods; shortages and queues if the targets outrun capacity |
| Rearmament | Rivals arming, a grudge, a threat | Factories turn to arms; fewer consumer goods, more debt, a stronger army in a few years |
| Self-sufficiency drive | Import-dependent nations, fascist or threatened ones | Builds synthetic industries and substitutes (4d); dearer goods, less exposure to blockades |
| Public works | Mass unemployment | Infrastructure spending and deficits: jobs now, debt later |
| Industrialization | Poor, rural nations | Pushes peasants into cities and factories; slums and unrest along the way |
| Others as systems allow | Education drives, land reform, colonization of empty land, export promotion | |

- **Each programme:** takes years, costs money and political capital, has interest groups for and against it, can be abandoned (at a cost), and shows its progress and why it is on offer.
- **The AI chooses programmes too,** by its politics and situation, so other nations visibly pursue their own plans (news, the Diplomacy tab).
- **Folds in** the plans already listed above: communist planning (five-year plans) and the fascist push for self-sufficiency.
- **Measure:** programmes should change outcomes they aim at (arms, industry, imports) without making any one of them the best choice everywhere.

**Kept in mind, not scheduled:** playing as a lawmaker (the parliament screen is now step 4 of "Political economy") and playing as a corporation or a church.

## Spheres of influence (M)

Formal control exists (puppets, vassals, protectorates, colonies), and so do blocs and a simple great-power ranking. A sphere is informal control, and it should come out of real ties rather than be declared.

- **Influence over a nation** is the sum of real ties to a great power:
  - the foreign debt it holds (payments.js already records every loan by lender)
  - the share of its trade that goes through that power or its bloc, read from the bilateral trade flows (`tradeflows.js`)
  - the factories its investors own (with phase 3, owning assets)
  - pacts and guarantees
  - shared ideas and kinship
- **A sphere** is the set of nations where one power's influence clearly leads.
- **Effects, through existing systems:**
  - clients lean toward their patron when choosing wars and blocs (`entryWish`, bloc appeal)
  - the patron's idea currents and press reach them more strongly
  - loans can come with conditions (lending as leverage, from the closed-loop plan)
  - a patron backs coups or rebels when a client drifts away (the existing "fund rebels" action, used by the AI)
- **Great-power status is earned:** from economy, military and the size of a power's sphere, replacing the fixed "strongest quarter" ranking in `worldwar.js`.
- **Why it matters:** two great powers competing for the same nations makes rivalries and crises emerge on their own, feeding the alliance systems, so world wars grow from competition between powers, not mainly from old defeats.
- **The player:** lend, invest, offer protection, sponsor parties and newspapers abroad, and defend clients.
- **Interface:** a spheres map mode, and each nation's influences in the Diplomacy tab.
- **Order:** after phase 2 of the closed-loop economy lands, alongside phase 3 (foreign ownership) and 4d (the world economy), and before AI ambitions, so AI goals like "dominate the market" have something to aim at.

## Deeper diplomacy and trade (M each; the owner's decision)

The economy now records who owes whom (payments), who depends on whom (trade flows) and who will join whom (blocs). This milestone turns that into politics between nations. It comes before national programmes.

- **Trade agreements and embargoes:** tariffs that can favour or punish one partner (asymmetric tariffs, with 4d), trade agreements with terms, and embargoes that cut a rival off from a good it lacks, pushing it to substitutes or to war.
- **Loans with conditions:** bailouts from blocs and great powers to nations in a payments or debt crisis. The money comes with conditions (reforms, alignment, bases, a say in policy), as a lever of spheres of influence.
- **Treaties with terms:** alliances, peace deals and trade pacts negotiated clause by clause (what each side gives and gets), not accepted or refused whole. The AI weighs each clause by its interests.
- **Trade routes** (step 2 of the trade view, 4d): distance, shipping costs, chokepoints and straits, and blockades of specific routes, so geography matters.
- **Meshes with:** payments and trade flows (what is at stake), spheres of influence (the leverage), blocs (who negotiates together), war (blockades and peace terms) and AI ambitions (what each nation wants).
- **The player:** a negotiation screen for treaties, and the trade and lending levers in the Diplomacy tab.

## Playing tall (a goal that runs through the milestones; the owner's decision)

A prudent, peaceful nation should be able to stay stable and become powerful through prosperity, finance and trade, while the world around it stays stormy. The world should not be calmer; tall play is a fortress in a stormy world, and storms still arrive through trade, ideas, refugees and neighbours' wars.

- **Prudence is a set of choices with costs,** all of them real systems already: regulated banks and deposit insurance (smaller booms), reserves and little foreign borrowing (less to invest), low state debt (less to spend in a slump), a central bank rather than gold (no anchor), welfare, health and schools (taxes).
- **Proof, kept true:** a prudent-nation check in the test tools. A scripted player follows prudent policies in many worlds; its stability, crisis share and growth are measured against the world's, and must stay clearly better as features are added.
  - ✅ **The tool** (`tools/prudence.js`, `npm run prudence`): each world is played twice from the same start, once as usual and once with its middle-sized nation held to regulated banks, a central bank and no money printing (everything else left to the AI), and the same nation is compared world by world.
  - **First result (24 worlds × 40 years): prudence does not pay yet.** Stability 47.3 → 46.8 (no difference), months in crisis 5.8% → 8.5% (+1.2 standard errors), growth 1.47 → 1.37%/yr (−0.7), regime changes 0.67 → 1.33 (+1.8; worse in 12 worlds, better in 3), bankruptcy waves 6.0 → 13.2 (+1.8; worse in 11, better in 4), banking, debt and payments crises no different; survived 22 → 23 of 24.
  - ✅ **The political cost, separated** (`--pick democracy`, `--mode accepted`; 12 worlds × 40 years each, monthly game). **In democracies prudence pays:** with the laws held in place (in force 97% of months), regime changes 1.67 → 0.67, banking crises 1.50 → 0.67, bankruptcy waves 17.3 → 9.9, debt crises 3.5 → 2.6, growth 1.41 → 1.81 %/yr; stability (49.9 → 49.7) and months in crisis (6% → 7%) no different; payments crises 0.58 → 0.83. When the democracy adopts the laws only once its decision-makers back them (in force 92% of months) the gains are smaller: regime changes 1.67 → 0.92, bankruptcy waves 17.3 → 12.8, banking crises 1.50 → 1.33, growth 1.41 → 1.60, stability 49.9 → 50.2. Any regime adopting them only when accepted (in force 66% of months; 3 of 12 nations democracies): stability 46.1 → 46.1, growth 1.21 → 1.58, regime changes 1.42 → 1.25, but bankruptcy waves 9.2 → 12.4 and banking crises 0.42 → 0.67. So the first result (prudence does not pay) was mostly political: imposing these laws on monarchies and dictatorships whose interest groups oppose them costs loyalty and coups. Still unexplained: why stability does not rise even where crises fall (the four meters may weigh fewer crises too little), and why non-democracies get more bankruptcy waves under regulated banks (step 2 below).
  - **Next, in this order:** (1) ✅ separate the political cost from the economic one (above): the check imposes the laws on every regime, and monarchies and dictatorships whose interest groups oppose them pay in loyalty and coups; measure democracies (which choose these laws) on their own, and a version that adopts them only where the interest groups accept them. (2) Find why regulated banks and a central bank bring more bankruptcy waves, not fewer, and fix the cause in the economy (credit.js, money.js) rather than tuning the check. (3) Re-measure until a prudent nation is clearly more stable than the same nation run as usual, without making it the best choice in every way (it should still grow a little slower in booms).
- **Seeing it:** the interface shows how exposed the nation is to each kind of crisis (bank capital, reserves, debt, import dependence, neighbours in turmoil), from the real numbers rather than a new score. ✅ **First pass** (`js/exposure.js`): an "Exposure to crises" card at the top of the Economy tab rates six risks low, moderate or high (banking crisis, bankruptcy wave, currency crisis or run on a gold parity, state debt crisis, shortages from imports, trouble next door), each with the number behind it and, on hover, what a prudent government does about it. Read-only.
- **The reward:** spheres of influence and deeper diplomacy let a creditor nation turn surplus reserves and loans into influence, as Britain, the Netherlands and Switzerland did before 1914. Being the world's banker is the tall nation's road to power.

## AI ambitions and personalities (M)

Most AI work happens inside each milestone, because the AI uses every system as it's built. This milestone adds what's left: long-term direction. It must come before the war layer, because a war AI needs aims.

Already in place from History makers: revenge as an aim (a grudge against the victors lowers the odds an AI needs before attacking them and makes it rearm), revisionist pacts among the defeated, great powers building alliance systems against their rivals, and war weariness from the war dead.

- **Long-term goals per nation:** expand, industrialize, unify our people, dominate the market, form a bloc, seek revenge. Goals are shaped by the leader's personality, the ruling interest groups and the nation's situation.
- **Diplomatic memory:** grudges, trust and broken promises, read from the structured history records (see Living histories) and from leaders' opinions of each other. The court already remembers how it was treated (`js/agency.js`); the same mechanism, memories that fade at their own pace and add up to an opinion, extends to foreign leaders, so a betrayal is remembered by the person betrayed and by the nation, and fades faster when the leader changes.
- **The leader's own goal feeds the nation's.** Leaders now have a goal (the top job, riches, glory, order and so on, from `agency.js`). A nation's long-term goal should read it, along with the ruling interest groups and the nation's situation, and the AI should pick laws and budgets by it. A leader seeking glory already makes a nation more war-ready; this is the rest.
- **Recognizable national personalities,** so each world's history feels different.

## Time and pacing (M)

The world moves in monthly jumps: every nation updates at once, news arrives in batches, and numbers change in steps. The goal is a world that feels continuous, and eventually a simulation that runs in weeks, so wars, crises and markets can move faster than a month.

**Stage 1: a daily clock on the monthly simulation.** The simulation still steps once a month; only how it is shown changes.
- ✅ **First pass (at the owner's request: "it should feel like a Victoria year"):** the calendar runs day by day ("14 Mar 1955" in the top bar) at five speeds: about 2½ minutes a year, about a minute (normal, and what Space starts), 30 seconds, 12 seconds, and a month at a time. The simulation steps on the 1st; each month's news is spread over its days and appears in the News tab and the newspaper when the calendar reaches it. "Next month" steps at once and shows the whole month. Interface only: the simulation is unchanged. Still to do from this stage: numbers that slide between months, then staggered nations.
- **The calendar runs day by day,** at speeds the player picks (pause, 1–5), with the date in the top bar.
- **Staggered nations:** each nation updates on its own fixed day of the month, so the work and the changes are spread out. World-level steps (market clearing, payments, trade flows) still run once a month, on day 1. Anything that assumes every nation has updated in the same instant has to be found and fixed first.
- **News on its day:** each event gets a day within the month and appears when the clock reaches it, not in a batch.
- **Smoothly moving numbers:** values shown in the interface (treasury, prices, exchange rate, army strength) slide between last month's and this month's values.
  - ✅ *First pass (the top bar):* treasury, approval and stability slide day by day from what was shown toward the month's new value, arriving on the last day of the month; inflation slides over each week, since prices are weekly. The player's own actions, "Next month" and the fastest speed show the new values at once, so a decision's effect is never hidden. The tooltips' breakdowns show the real current values. In the Economy tab, foreign reserves, the exchange rate, the price level and the interest rate slide over each week the same way; only those figures are redrawn each day (`slideSpan`, `slideTab`), not the tab. The Market tab's local and world prices slide over the week too, and the army and its strength (Nation and Military tabs) over the month.
- **Unchanged:** the economy, politics, tests and balance report. A 40-year run must give the same numbers, apart from the nation-order effects of staggering, which are measured and explained.

**Stage 2: systems on their own rhythms (the tick rework; next, at the owner's decision).** Each system runs as often as it needs to and no more, as in Victoria 3: the world really moves within the month, and the work stays affordable.

| Rhythm | Systems |
|---|---|
| Daily (with Milestone 5) | army movement and battles on the fronts |
| Weekly | market prices and trade (clearing, world and bloc markets, trade flows), money and credit, payments and currencies (reserves, lending, attacks, currency crises), bank runs |
| Monthly | production and construction, pops' jobs and wages, the budget and its financing, politics (meters, interest groups, laws, movements, elections when due), diplomacy and blocs, events |
| Yearly, where it saves time without harm | demographics (births, ageing, migration), research progress, notable people |

- **Measured today** (14 nations, monthly): 28 ms a month, of which the economy is 64% (mostly production and pops), each nation's politics, budget and army 17%, payments, trade flows, peoples and society about 6%. With only prices, trade, money and payments weekly, the cost should be about 1.5–2× today's, not 4×: at normal speed (a month in about 5 seconds) that is far below what a player notices, and the 24-world balance report stays well under 20 minutes. The Web Worker is not needed for this; it stays for world scale.
- **Steps, each its own pull request:**
  1. ✅ **A scheduler** (`js/time.js` and `tick` in `sim.js`): each system declares its rhythm and runs when it is due; durations count months of game time; histories (`c.hist`) are kept per month. With every rhythm still monthly, 24 worlds × 40 years must come out identical to main (game-state fingerprints and the balance report, apart from timing).
     - *Done:* `SYSTEMS` in `sim.js` lists every system in its old order with a rhythm (`RHYTHM.WEEK`, `MONTH`, `YEAR` with a `phase` month); `runSchedule` (time.js) moves the clock and runs what is due, setting `TIME.STEP_MONTHS` to the system's own step while it runs. `stepGame` runs one step; `tick` runs to the next month, so the interface and tools still call `tick` once a month. `game.week` exists only once a system runs faster than monthly (it is not saved yet: step 3 must add it to `serializeGame`). Measured: fingerprints after 10 and 40 years identical to main for three seeds (`node tools/fingerprint.js`); the 24 worlds × 40 years report identical in every number and every world apart from speed.
     - *Notes for step 3:* (`reserveTarget` no longer depends on the step: see step 2.) Unification is yearly but keeps a monthly step (`step: RHYTHM.MONTH`) because it was written as a monthly step. `main.js` should call `stepGame` once weekly systems exist (step 4).
  2. **Flows at their source:** quantities computed as "a month's worth" each run (production, consumption, wages, the budget, trade) are scaled once where they are produced, using the step of the system that runs them. Still monthly, still identical to main.
     - *Where the month's worth is made (inventory for this step):* `tickEconomy` (economy.js) does production, pop demand, state purchases, market clearing and accounting in one pass, all in monthly quantities: building output and inputs (`b.outQ`, `b.inQ`), peasants' subsistence (`ECON.SUBSIST`, grain per month), pop demand from monthly income (`p.inc`), state purchases from `E.gov` (monthly shares of `E.budgetBase`), construction (`pr.cost / ECON.BUILD_MONTHS`, plus `E.housingSpend` from society.js). The accounting then gives `E.gdpM` and `E.tradeBalance` per run (already annualized through `annualize`). The budget (`c.budget`, sim.js, added to the treasury once per run) and its financing (fiscal.js) are monthly sums; trade flows (tradeflows.js) and payments (payments.js) read `E.tradeBalance` and import bills as per-run amounts. Scaling these with `perStep` at the source, and reading them back as per-step amounts (with `annualize` where a yearly figure is shown), is this step. For step 3, `tickEconomy` has to be split: production, demand and the budget stay monthly; clearing, trade and payments run weekly on a quarter of the month's flows.
     - ✅ *Done:* **rates and amounts.** The national statistics stay *rates per month* whatever the step of the system that computes them: GDP (`gdpM`, `gdpRealM`), pops' incomes (`p.inc`, `incType`), wages and value added, building output and inputs, pop and state demand, imports, exports and the trade balance, the import bill, the tax and tariff bases, state profits, bond income (`bondIncome`) and housing construction (`housingSpend`, now reset by society each time it runs). A rate becomes an amount once, with `perStep`, where it changes a stock, in the system that books it: pops' wealth, the private and state investment funds (economy.js), reserves from the trade balance (payments.js), the treasury through the budget's revenue (sim.js; spending and interest were already per step), owners' debt service against their profits (credit.js). `time.js` adds `yearlyOf`/`monthlyOf` for rates (replacing `annualize`/`perYear` where a rate, not a step's amount, was converted) and `rateOf` for an amount over a step. The reserve target is three months of imports on any step (it used to divide by the step, so the interface read it wrongly off-step). This was chosen over making the statistics per-step amounts, because money, credit, society and the interface read GDP as a monthly level, and they will run on different rhythms from the economy. Measured: full-precision fingerprints (`tools/fingerprint.js` now hashes the whole state, caches included, at full precision) identical to main after 10 and 40 years for three seeds; 24 worlds × 40 years identical to main apart from timing. A test runs the economy and the budget on a weekly step from the same state: the rates match the monthly step, and the funds and the budget move by a quarter.
     - *Left for step 3 (the systems that stay monthly):* in `tickEconomy`, hiring and firing, births and literacy (section 6) and construction still use per-month factors. They are production and pops, which stay monthly, so the split of `tickEconomy` must keep them in the monthly part. Reparations (`amount` per month, sim.js) are monthly too. `game.week` must be saved once a weekly system exists.
  3. **Switch** markets and trade, money and credit, payments and bank runs to weekly. Compare 24 worlds × 40 years against the monthly game (growth, calm-year falling-GDP share, inflation, stability, crisis share, unemployment, regime changes, wars, banking and debt crises, payments crises, speed) and re-tune until the yearly numbers match, or explain what changes and why it is better. Random events keep their yearly frequency.
     - ✅ *Done (first pass):* **the world moves by the week.** `SYSTEMS` (sim.js) now runs weekly: `markets` (clearMarkets: bloc and world trade, prices, the trade balance and tariffs), `payments` (reserves, lending abroad, attacks on parities, currency crises), `tradeflows`, and `money` (tickMoney and tickCredit, which left tickCountry: prices, interest rates, lending, defaults, bank runs). Monthly: `production` (what buildings make and what pops and the state want to buy), `accounts` (incomes, wages, savings, jobs, births, statistics), society, the budget (`nations`) and politics. On the first week of a month the monthly systems run in their place, so the month's production meets that week's market and the accounts follow it. `tickEconomy` still runs the three economy parts in one pass for the warmup.
       - *Fixes the switch needed:* money's rates (inflation, expectations, money growth, real growth) are per week; other systems and the interface read them with `moneyAnnual`, which knows money's step. Inflation over the year reads the monthly history with 12 months. Printing covers a week's share of the monthly deficit. The default rate is a monthly rate; a week's share of loans goes bad each week, and the firms behind them close at the end of the month at once (a bankruptcy wave is counted once a month, not once a week: 4 times as many "waves" otherwise). Noise in a smoothed target grows as 1/√step (`targetNoise`, time.js): with √step scaling, weekly confidence barely wandered and banking crises fell. Money reads real growth once a month (the accounts measure it monthly), converted to its step: measured weekly, the month's whole change came as one week's jump and was clipped, so the banks' trend lagged in booms (confidence 3 SE high). `game.week` is saved.
       - *Measured* (24 worlds × 40 years, weekly against the monthly game): growth 1.32 vs 1.26 %/yr (+0.9 SE), calm years with falling GDP 0.255 vs 0.253, inflation 4.6 vs 4.3 %/yr, stability 46.9 vs 47.1, crisis share 0.077 vs 0.078, unemployment 1.59 vs 1.64 %, regime changes 18.2 vs 19.7 per world, wars 6.2 vs 6.3, banking crises 6.7 vs 8.1, debt crises 16.3 vs 18.3, payments crises 7.0 vs 6.9, gold attacks 8.8 vs 8.3, nations leaving gold 2.2 vs 2.2: all within noise. Kept differences: business confidence 0.99 vs 1.01 (−2.4 SE, 2%; it changes nothing measurable downstream: lending, crises and bankruptcies are within noise) and state debt at the end 15.1 vs 18.4 % of GDP (−2.9 SE; it comes from weekly markets, since with markets monthly it matches: slightly faster growth and inflation shrink the debt ratio). Speed: 33 vs 27 ms a month (1.22×) side by side on the same machine; well under the 1.5–2× budget. The prudent-nation check (`npm run prudence`, 12 worlds) gives the same verdict as monthly, prudence does not pay yet: stability 46.2 prudent vs 45.4 as usual (monthly 45.0 vs 46.1), growth 1.31 vs 1.52 %/yr (monthly 1.21 vs 1.21), banking crises 0.83 vs 0.17 (monthly 1.17 vs 0.42), debt crises 2.17 vs 0.67 (monthly 2.92 vs 1.58).
       - *Still to do:* the interface still steps a month at a time (step 4). Payments' borrowing closes a nation's reserve gap each step it runs (now each week); measured crises match, but watch it. Experiments to compare: `markets` monthly with everything else weekly gives confidence high (+2.1 SE) and fewer severe slumps; `money` monthly gives the monthly game's confidence and depressions.
  4. **The interface:** news carries its real week (the daily clock then shows real timing, not spread-out days); numbers update weekly.
     - ✅ *Done:* each line of news carries its week (`l.w`, sim.js `logNews`). The daily clock (main.js) runs the weekly steps on the 1st, 8th, 15th and 22nd and refreshes the interface after each, so prices, reserves, exchange rates and interest rates on screen move within the month, and a week's news gets a day inside that week. "Next month" and the fastest speed run the whole month (all four weeks) and show it complete. The browser test walks a month day by day: the weeks fall on their days, the grain price moves every week, and no news line shows outside its week. Interface only: the simulation is unchanged. A game loaded from a save opens on the last day of the week it reached.
  5. **Later:** war daily with Milestone 5; slow systems yearly where it saves time.
- **Freeze:** while steps 1–3 are open, no other change to simulation files (interface-only and documentation work may go on), so the rework is not built on a moving base.

**Order:**
1. ✅ Stage 1 (the daily clock), first pass.
2. ✅ The time-constant refactor, on the monthly tick, measured to change nothing.
3. Stage 2, steps 1–4 (next, before the rest of Milestone 4).
4. Daily war with Milestone 5; yearly slow systems as speed allows.

## Milestone 5: Military strategy, an operational layer (L)

**Design principle:** war should be an economic and political act, not a separate game. We take the parts of Hearts of Iron that make war about places and timing (fronts, breakthroughs, supply, encirclement) and skip the parts that demand constant micromanagement (division templates, combat width, daily ticks). The war layer runs itself; the player steps in for the big decisions and goes back to running the country.

Already in place (first pass): occupation until peace, fighting along the front by province, terrain, encirclement and sea supply, postures, general mobilization.

- ✅ **The record of a war** (S, first pass: `recordBattle`, `warToll`, warfare.js; `game.pastWars`, sim.js; from the owner's second play-test, "No battles, no casualties on screen"). Every battle is written down: the month, the province, who attacked and who defended, each side's best general, the dead on each side and whether the province fell (the latest 40 per war). Each war keeps its dead by side (also for nations that capitulated), the battles each side's attacks fought and won, and a monthly toll for a casualty chart. The war card now shows our dead and the enemy's, the battle count (how many of our attacks won, how many of theirs we held), the casualty chart and the six latest battles. When a war ends, the news says how many soldiers fell in how many battles, and the war is remembered (the last 30 wars, saved) with its toll, its last ten battles and its chart, for the war screen and the year in review. It reads the fighting and changes nothing (the balance report, 6 worlds × 40 years, is identical to main apart from speed). *Still to do (interface):* the war screen itself, with the battle log, a casualty chart per nation, past wars, and the dead in the year in review; the Wars map mode. *Still to do (simulation):* the dead leave the pops (with "Manpower from the pops", Order item 15).

**Build:**

- **Armies on the map:** a few army counters per nation (roughly one per front), not dozens of divisions. Each has strength (men and equipment) and organization (cohesion that battles drain first; at zero it retreats). Armies hold their front and follow their last order until told otherwise.
- **Orders:** *hold* (dig in, entrenchment builds over weeks), *advance* (push the whole line), and *spearhead* (draw an arrow to a target: the army concentrates, breaks through and drives deep). Optional: move an army yourself to plug a gap.
- **Supply and encirclement:** supply flows from the capital and ports along held provinces and fades with distance and poor infrastructure. Out-of-supply armies lose organization; encircled ones surrender. Overseas fronts depend on controlling the sea route.
- **Generals lead armies:** the existing general characters command, gain experience and traits ("Defensive Genius", "Blitz Commander"), and win popularity. A victorious, ambitious general is a coup risk. *First pass done in History makers:* renown and experience from battles, the two command traits, ambition from fame, war heroes entering politics. Still to do: one general per army counter.
- **Armies come from the economy and the pops:** manpower is drawn from soldier and peasant pops (and leaves the workforce); equipment from arms, steel and fuel bought on the market. Shortages at home become shortages at the front; a blockade starves both.
  - **First step, pulled forward (M, "Manpower from the pops" in the Order):** it does not need the army counters or the weekly war turns, so it comes right after labor and the fiscal policy of 4c. Serves rules 2, 3 and 6.
    - **Recruits leave the workforce.** Today army size is a formula (population × the military spending slider × a government multiplier, in `armyTarget`, `sim.js`) and nobody leaves a job. Instead, soldiers are drawn from the soldier pops and then from the peasants (laborers and workers only under mobilization), so a build-up shows at once as fewer hands, higher wages for those left and a smaller harvest or output.
    - ✅ **The dead stay dead** (first pass: `buryTheDead`, warfare.js; done ahead of the rest of this step, from a chat). Every battle's dead now leave the people: they come out of the soldier pops of the provinces where the soldiers live, and if the army outnumbers its soldier pops (it was raised faster than the barracks filled) the rest fall from the peasants and then the laborers. Before, a fallen soldier came back as a peasant when his post was cut. The Society card shows the fallen of last year (`c.warDeadYear`). *Measured* (24 worlds × 40 years against the branch with the migration cost): in 3 sweeps of 16 nations over 40 years, 330,000–710,000 soldiers fell per world (0.2–0.4% of the world's people), every one of them from the soldier pops (none from peasants or laborers). Regime changes 16.4 → 19.8 per world (z 1.5; median 16.5 → 18.5, higher in 12 worlds and lower in 9), wars 4.1 → 5.3 (z 1.2), crisis share 7.3 → 8.9% (z 1.5), debt crises 19.1 → 26.4 (z 1.7); growth, stability, living standards and speed unchanged. These move together (wars bring crises and regime changes) and the direct effect is too small to cause them, so they are read as one signal of about 1.5 standard errors. *Side effects to watch:* regime changes, which the roadmap asks not to climb; if the weekly audit sees them stay up against a seed-matched control, look first at how the soldiers' interest group and the army's rebuilding read the smaller soldier pops. *Still to do with the rest of this step:* the provinces that sent the most men losing the most (today the dead are spread by where soldiers live, which follows population), and the dead missing from the labor market once recruits leave the workforce. *Was:* Casualties come out of the soldier pops (the war dead taken out of the pops, listed under "Retune world wars" and in History makers), so a long war leaves a lasting hole in the soldier pops and in the labor market, and the provinces that sent the most men feel it most. War weariness, revanchism and the memory of defeat then read real losses.
    - **Strength follows the men and the goods.** Army strength reads the men actually serving and the arms they have (the existing `armsRatio`), instead of a size formula multiplied by meters.
    - **The AI recruits from its pops too,** under the same limits. That makes it possible to replace the flat `aiArmy` and `aiProd` difficulty bonuses (see "Questions for the owner").
    - **Measure:** unemployment, wages and growth in nations that mobilize; army sizes before and after (the balance report's war and regime-change counts must stay in range); the war dead per world.
- **War economy:** converting factories to arms, rationing, war bonds and price controls, each with its own interest-group winners and losers.
- **The home front:** casualty reports, anti-war movements, draft riots, a hostile press. Losing a war can bring down the government.
- **Casus belli and war goals:** a justification is needed to declare war, which can be fabricated. War goals come from politics (reconquest, nationalism from Milestone 3, interest-group demands) and drive war score.
- **The seas and the skies, abstracted:** fleets contest control of sea routes (landings, blockades that cut world-market trade, convoy raiding); air power is a regional superiority modifier, not units.
- **Time:** the game runs in weekly steps while a war is on, and monthly in peace (stage 2 of Time and pacing). On the map: army counters, battle markers, the front line between the sides, plan arrows, and highlighted encircled pockets.
- **AI:** fights with the same fronts and orders, so it can spearhead and encircle too.

**Retune world wars** (built early in History makers, on the first-pass war layer):
- **Pacing:** their length, the exhaustion limit for seeking peace, and the four-month test before a war counts as a world war, all tuned to monthly fronts.
- **Total war:** replace the stand-ins with the war economy (rationing, converted factories, war bonds) and naval blockades. Today AI powers simply mobilize, and every nation's trade openness drops.
- **Peace terms:** decided by war goals, not war score.
- **War dead:** taken out of the soldier pops, not only counted (part of the first step above, which comes earlier).
- **The memory of defeat:** "army intact" should come from the armies on the map, not from a strength ratio.
- **Measure again:** world wars per world, their length, and war finance side effects (hyperinflation, defaults).

**Skip on purpose:** division templates, combat width, daily ticks, unit-level air and naval combat, a production line for every weapon.

**Later:** military doctrines in the tech tree, officer quality tied to education and the military interest group, proxy wars and arming rebels for later eras.

## Milestone 6: Eras and scenarios (M each)

- **Start dates:** 1836, 1914, 1950 (the current one) and 2000. Each has era-appropriate goods, technologies, ideologies and governments.
- **Era transitions:** industrialization, decolonization, a cold war of blocs, the digital age, and new ideologies (environmentalism, theocratic revival, technocracy).
- **More campaigns** in the style of "The First Republic":
  - an autocrat's story ("The General's Dilemma")
  - a monarch's ("The Last Crown")
  - a revolutionary's ("Year Zero")
  - an imperial collapse ("The Long Retreat")
- **Journal / national goals:** objectives that come from the simulation, like "Survive the depression" when one actually hits, "Integrate the new provinces" after a conquest, or "Industrialize" for an agrarian nation. They give the sandbox direction without scripting its history, and could be pulled forward because they help pacing.
- **A history book:** a generated chronicle of your reign, and a "verdict of history" score at an optional end date.

## Milestone 8: Intrigue and dynasties (M)

The furthest from the pop-and-goods core, so it comes last, and every item ties into an existing system.

- **Relationships between characters:** friends, rivals, lovers, mentors. Opinions between characters affect loyalty and plots. ✅ *First pass, pulled forward (`js/agency.js`, PR #30):* friends and rivals among the court from shared politics, faction, years served together and clashing traits; memories of how the leader treated each person; opinion of the leader feeding loyalty (see Done). *Still to do:*
  - opinions of foreign leaders (diplomatic memory, see AI ambitions)
  - goals for interest-group leaders, movement leaders and press barons (the court has them today)
  - ministers acting through their department, as in "Governments that play differently", instead of a flat bonus per skill point
  - family bonds and lovers and mentors, which need dynasties below
- **Secrets and schemes:** blackmail, smear campaigns and assassination plots against you or by you. These build on the existing character actions.
- **Dynasties and family trees:** marriage alliances between royal houses, contested successions, regencies for child monarchs, and education of heirs.
- **Espionage:** spy networks, stealing technology (through the research system), sabotage (of real buildings and supply), election interference abroad (through the press and regional elections).
- **Play as a character:** optionally play a person instead of a state, so losing power doesn't end your game. You could be the opposition leader or an exiled general.

---

## Visuals and presentation (a track that runs alongside the milestones)

Visuals serve philosophy rule 7: the best graphics are the ones that show *why* something is happening. Two timing rules:
- **Do now:** the shared look (theme, map, top bar, tooltips).
- **Do after:** redesign a screen only once the systems behind it have settled. The Politics, Pops and Military tabs will change again in Foundations, Milestone 3 and Milestone 5.

**The graphics-card map (scheduled with AI ambitions, before Milestone 5)**

The map moves to WebGL 2, which works in every current browser, including when the game is opened as a file. The province layout, height and terrain are uploaded once per world; each month only a small color-per-province table changes; a shader does relief, borders, glows, stripes and the coastline for every pixel.
- **What it gives:** smooth 60-fps zoom and pan, instant map modes, and a base for rivers, roads, railways, city icons, animated fronts, plan arrows and trade routes. The current renderer stays as a fallback.
- **Expected quality:**
  - *procedural textures only:* about 70% of Victoria 3's zoomed-out political map
  - *with a handful of artist textures* (terrain set, surface relief, paper, ocean): about 85%
  - *true 3D close-ups* (city models, forests, trains) would need 3D assets and a 3D scene, decided later
- **Known limit:** world resolution (about 300×150 cells on a large map) makes close zoom blocky, so the shader adds generated fine detail.
- **Prototype first:** build it behind a toggle, compare screenshots side by side, then decide on textures.
- ✅ **Done (November 2026, the owner's request): WebGL 2 cartographic & 3D relief map** (`js/map3d-shaders.js`, `js/map3d.js`, `js/render.js`, `js/ui.js`, `js/main.js`, Three.js r158 in `js/vendor/`).
  - **GPU per-province pipeline:** static world tiles (`uTileStatic`), smoothed heights/coasts/river-valleys/biomes (`uTileFields`) and a seamless procedural noise texture upload once per world; tile-space border distance (`uBorderDist`) updates only when ownership changes; each month, selection or map-mode switch uploads only a 32 KB `2048×4` per-province lookup table (`uProvTable`, all 15 modes switch in ~5–120 ms total). The 2D canvas painter defers its pixel buffer lazily until needed and remains one click away (`2D`, remembered) and as the automatic fallback without WebGL 2.
  - **Resolution-independent GLSL3 borders & dual-scale look:** exact two-octave domain-warped 4-tile voting runs per pixel in GLSL3 (`fwidth`-antialiased coastlines, national ink borders, player gold trim, selected highlight, internal province hairlines and crisp diagonal occupation/enemy hatching) and matches CPU picking (`sampleWarpProvince`). Zooming out smoothly transitions to an antique parchment atlas (pastel political interiors, rich watercolor inner border wash, graticules, double-neatline frame, engraved ocean/sea names, vintage steamship vignette and procedural compass rose); zooming in rises into sunlit sculpted 3D terrain (2-pass smoothed slopes and beveled coasts, procedural biomes with close-zoom micro-grain, alpine snowcaps, turquoise coastal shallows, animated ocean ripples/surf, translucent political glaze and crisp border ribbons). A compact `Auto` / `Map` / `Hill` toggle lets the player lock either style.
  - **Close-zoom 3D world density & smooth camera feel:** crisp tapered vector river ribbons (`riversMesh`) with downstream shimmer, zoom-revealed land road & railway networks (`roadsMesh`, upgrading to iron ties along industrial/capital corridors), single-draw-call instanced 3D woodland groves (`forestsMesh`) and miniature 3D city/capital clusters (`citiesMesh`) that rise smoothly as you zoom in; horizon-filling camera framing that opens centered on the player's homeland (`focusNation`), stable drag panning with zero terrain-height bobbing, smooth `WASD`/Arrow panning, and continuous opacity-faded serif typography across every zoom level (oceans, nations, mountain ranges, rivers, capitals, cities, provinces) plus animated dashed trade sea-lanes. Interface only: no simulation file changes.
  - **Still to do here:** artist-painted terrain, paper and ocean textures if commissioned; tying roads, railways and ports to Milestone 4 per-province infrastructure; and war-on-the-map layers (army counters, front lines, plan arrows and battle markers for Milestone 5).

**Engines:** no engine change is needed for a stylized 2D map plus ornate panels. If we ever want true 3D close-ups, Godot (or three.js in the browser) is the option. The simulation is already separate from rendering (it runs headless), so a later move would mean a port, not a rewrite. A desktop release can wrap the web game with Tauri or Electron.

**Art is the real gap, not technology:** consistent icon sets, panel and frame artwork, layered 2D portraits, and an event art library. Sources: commissioned artists, licensed or open asset packs (check licenses, especially for a commercial release), and our own generated art.

**The map**
- **Natural features:**
  - ✅ *(visual pass)* crisp tapered vector river ribbons and named major rivers traced from the heightmap (`riversMesh`), plus lush green valley shading (*still to do:* river defensive lines in combat for Milestone 5)
  - ✅ *(visual pass)* instanced 3D woodland groves (`forestsMesh`) over procedural forest, farmland, arid dryland, alpine rock and snow biomes in the WebGL 2 shader (*still to do:* artist-painted texture overlays if commissioned)
  - ✅ nicer beveled coastlines, coastal surf and turquoise shallow seas
- **Cities on the map:** ✅ *(first pass)* instanced 3D miniature settlement and capital clusters scaled by urban population plus capital medallions and urban rings (*still to do:* richer architectural styles by culture/era and port docks).
- **Infrastructure drawn on the map:** ✅ *(visual pass)* zoom-revealed land road networks that upgrade to railways along industrial and capital corridors (*still to do:* tie roads, railways and ports to Milestone 4 per-province infrastructure and Milestone 5 supply routes).
- **Trade made visible:** ✅ *(first pass)* animated dashed trade sea-lanes between partners in Trade mode (*still to do:* physical routes, blockaded routes and chokepoints with 4d / Milestone 5).
- **War on the map** (with Milestone 5):
  - army counters
  - front lines drawn between the sides
  - plan arrows
  - battle markers
  - encircled pockets highlighted
- **Detail that follows the zoom:**
  - ✅ nation names that curve along the shape of the country
  - ✅ zoom-layered geography: named oceans, seas, mountain ranges, rivers, capitals, cities and province names with smooth opacity fades
  - ✅ smoother, sharp-border rendering when zoomed far in (WebGL 2 GLSL3 shader)
- **Map modes:** ✅ interactive gradient legends with live hover markers and province/nation readouts for continuous modes (`stability`, `sol`, `industry`, `relations`, `ideology`, `capital`), and new modes as systems arrive (inflation, unemployment, supply). Migration is a flow view (see Flow views).
- **Optional:** fog of war, plus lighting and seasons for atmosphere.

**Flow views**

Views that show what moves between nations, all built the same way as the trade view.

- **Shared method:**
  - **Accounting only:** each view records source-to-destination tables in a sim file, so the economy and politics come out unchanged. A test checks that, as the trade view's does.
  - **One shared line style** on the map: thickness by size, an arrow for direction, a filter, and a hover that says what moves and why.
  - **A "who and why" breakdown for each nation,** following the "tell the player why" rule.
  - **They read the systems and change none of them:** the trade, migration, payments and ideas rows of "How the systems connect".
- **The views, in order:**
  1. **Trade.** Step 1 is done (bilateral flows, the Trade map mode, trading partners and dependence); step 2, routes, is under 4d.
  2. **Migration.** People already move every quarter (peoples.js), but only yearly totals per nation are kept today; the view records who moves where. Arrows between nations sized by migrants and colorable by culture, and a card showing who arrives, who leaves, and why (work, war, open borders). This is the migration map mode listed under the map.
  3. **Capital and debt:** ✅ *(first pass, `js/capitalview.js`, `capital` map mode)* net creditor/debtor shading and lender-to-borrower flow arcs in real world-money units (combining external loans and price-level-deflated foreign state bonds), with instrument filter and hover breakdown. Spheres of influence will share this data once built.
  4. **Ideas:** a map mode for each current's strength, and a "where this current came from" breakdown. This needs the sources of each current (neighbors, trade, blocs, revolutions, writers and thinkers) to be stored, which they are not today.
  5. ✅ **The diplomatic web (`js/diploweb.js`, `css/diploweb.css`):** interactive SVG network graph of wars, world-war sides, military pacts, revisionist/victors' alliances, economic blocs, trade agreements, overlord–subject arrows and great-power rivalries in both Diplomacy (Focused) and Blocs (World constellation) tabs, with filter pills, hover spotlight, expandable full-size modal, and a declarative `DIPLO_EDGE_TYPES` / `DiploWeb.registerEdgeSource()` plugin API for future milestones (spheres of influence, arms supply, guarantees).
  6. **Later:** spheres of influence (once built), and arms and war supply (with Milestone 5).
- **Technology:** nothing spreads between nations today, so there is nothing to draw yet. A "where each technology came from" view follows once technology spreads (see "Technology as diffusion" under Deeper simulation).

**Pie charts (Order item 13b, right after "Political economy"; S–M; the owner's request)**
One reusable donut chart, drawn by hand in SVG (no library), with a legend, the exact numbers on hover, and a click on a slice for what is behind it (rule 7). Colours readable for colour-blind players and in both themes. Where shares answer a real question:

| Question | Chart | Tab |
|---|---|---|
| Who holds power? | interest groups by clout | Politics |
| Who sits in parliament? | seats by party (a half-circle) | Politics |
| Where does the money come from, and go? | revenue by source; spending by category | Economy |
| Who holds the state's debt? | savers, banks, foreign lenders | Economy |
| What does the economy make? | output by sector | Economy |
| Who are our people? | population by class; jobs by sector | Pops |
| Who do we trade with? | trade by partner | Market |

Read-only: it shows numbers the simulation already keeps and changes nothing (game-state fingerprints identical). A test checks that each chart's slices add up to the total it shows.

✅ *First pass* (`js/pies.js` for the data, DOM-free and tested; `js/ui-charts.js` draws them). One donut drawer, `UI.donutHtml`, in SVG by hand: up to seven slices plus "Others" (which lists what it holds), a legend row per slice with its number and share, the exact figure on hover (slice and legend), and a click on a slice or row that shows what is behind it (the group's loyalty and leader; the party's vote; the spending line's share of GDP; the sector's leading buildings; the lender's stake). Colours from the Okabe–Ito set, which stays distinct for the common kinds of colour blindness, and every slice is named in the legend, so no reading depends on colour. Placed in four tabs: *Politics:* interest groups by clout, parliament seats (a half circle, in party colours, after a real election); *Economy:* revenue by source and spending by line (with unemployment benefits and interest), a year at the rate the budget runs now, who holds the debt, and output by sector (value added); *Pops:* population by class and jobs by sector (filled jobs in the buildings); *Market:* exports and imports by partner. Fingerprints after 10 years identical to main; a test checks that each chart's slices add up to its total for every nation, and the browser test clicks a slice. Clicking a good in the Market tab's trading partners shows who we buy it from and sell it to as two charts. *Next:* spending per interest group's cause; the game has one (dark) theme, so a light theme would need its own check.

**Windows and customization (on the roadmap, not scheduled; the owner's request)**
- ✅ **Windows (`js/workspace.js`, `css/workspace.css`):** any tab, or any single card, opens in its own floating window that can be dragged, resized, focused, docked and closed; several at once (e.g. Economy beside Politics during a crisis); live-synced on every tick and interactive; layout remembered in `localStorage` with a one-click "Reset layout" button; stacks cleanly on narrow screens.
- ✅ **Choosing what is shown:** cards in each tab can be hidden, reordered (`↑`/`↓`), popped out individually, and restored per tab.
- ✅ **A watch list:** pin any key metric (inflation, real GDP growth, unemployment, debt/GDP, reserves, monthly balance, living standard, unrest, freedom, legitimacy, army, infamy, or any interest group's loyalty) to the top bar, clickable to jump to its tab.
- **The outliner** (below) as one of the windows.
- **Interface scale** (with Settings, under Polish).

**Screens (redesigned once their systems settle)**
- **Politics:** ✅ *(first pass, `js/screencharts.js`)* semicircular 200-seat parliament hemicycle ordered left-to-right with governing coalition highlight and majority line, plus a 3×3 visual constitution matrix showing traditional vs. reformed laws.
- **Economy:** a flow diagram of where goods go and where money comes from, the price level and the business cycle at a glance, and a per-province economy panel.
- **Pops:** class and culture breakdowns, an age pyramid (Milestone 3), and living standard by class over time.
- **Military:** an army and general roster, front overviews, and supply status.
- **An outliner:** a side panel of wars, crises, bills, movements and elections coming up.

**Characters, flags and art**
- **Portraits:** ✅ *(visual overhaul, `js/portrait.js`)* dimensional skin/hair/cloth shading, regime-tinted studio backdrops with brass framing, aging (silvering temples & lines), tailored attire by role and regime, and expressions under stress/traits.
- **Flags and arms:** ✅ *(visual overhaul, `js/art.js`)* heraldic coats of arms (`coatOfArmsSVG`) in nation headers, silk-fold flag sheen, and distinct regime emblems across all government types (including junta and dictatorship).
- **More event illustrations:** ✅ *(expanded, `js/art.js`)* added distinct illustrated scenes for banking/financial crises (`bank`), bad harvests (`harvest`), diplomatic summits (`diplomacy`), and press/scandal events (`press`); era variants follow in Milestone 6.
- **Newspapers and history:** a monthly front-page newspaper, and an illustrated history book of your reign.

**Polish**
- **Motion:** smooth panel and modal transitions, animated numbers and bars, map pulses for coups, elections, banking crises and shocks (done in 3D and 2D with `prefers-reduced-motion` support; battle pulses wait for Milestone 5).
- **Sound and music:** optional and toggleable: interface sounds, ambient tracks by era and mood.
- **Settings:** interface scale, colorblind-friendly palettes, reduced motion, a high-contrast mode.
- **Mobile:** a proper touch layout for phones and tablets.
- **Title and loading screens:** era-specific backgrounds once Milestone 6 adds start dates.
- ✅ **Tabletop theme (`css/tabletop.css`):** warm walnut-and-linen aesthetic with hand-rubbed walnut desk rails, oatmeal linen panels, ivory vellum index cards, sepia ink, warm graph-paper charts, broadsheet newspaper styling, and preserved high-contrast/colorblind accessibility modes.

## Quality of life (S each, can be slotted in anywhere)

- ✅ **Explain everything (first pass):** hover approval, stability, unrest, political capital, the treasury, infamy and wars for a breakdown of every part. Next: faction loyalty, growth, prices and pop needs.
- ✅ **Ledger:** graphs over time for your nation, comparisons between nations, and world market price history.
- ✅ **Alert bar:** under the top bar, coup and revolution risk meters that show the build-up before they happen (built from the same quantities that trigger them), plus alerts grouped by politics, economy, society, war and decisions waiting. Hover for the list; click to open the tab.
- **Outliner:** a side list of wars, movements, plots, constructions and upcoming elections.
- **Construction queue, province choice and automatic research** (from the first play-test): see "From the first play-test".
- ✅ **Province panel:** click a province for its pops, buildings and resources.
- ✅ **Saves:** multiple save slots, yearly autosave, and JSON save-file export/import with strict validation (`js/saves.js`, `js/ui-dialogs.js`).
- **Monthly newspaper:** a front page summing up the month in your nation and the world.
- ✅ **Settings (first pass, `js/settings.js`):** interface scale (`90%–120%`), colorblind-friendly Okabe–Ito map & UI palette, high-contrast theme, reduced motion toggle, and a keyboard/map controls guide in Menu → Settings. (Still to do: a lighter mobile layout.)
- **Sound and music** (optional, toggleable).
- ✅ **Map polish:** a painted map with relief, ocean depth, hand-drawn borders and generated national flags. More in the visuals track.
- ✅ **Visual overhaul:** brass-and-midnight theme, illustrated event scenes, a title screen with a live world preview, plus Business Cycle & Money Flow SVG diagrams on the Economy tab, Class Living Standard vs. Expectation bullet charts and Demographic/Culture/Faith mix bars on the Pops tab, and a compact Economy mini-panel in clicked provinces (`js/econvisuals.js`).

## Platform (M each)

- **Save compression.** (The Web Worker moved to the foundations.)
- **Data-driven content:** governments, goods, buildings, events, techs and campaigns defined in JSON so they're easy to extend.
- **Modding:** a mod loader for custom events, campaigns, governments and world models.
- **Editors:** a scenario and map editor to paint borders, place nations and write starting conditions.
- **Multiplayer:** hotseat first (the simulation is deterministic, which makes it feasible), later asynchronous online play.

---

## Beyond the milestones

Ideas for after (or alongside) the milestones. They follow the same design philosophy: real causes through pops and goods, emergence over scripting, and the AI playing the same game. ★ marks priorities that are scheduled in the Order below.

### Priorities

- ★ **The world newspaper and a generated history book.** This brings together the monthly newspaper (quality of life), the history book (Milestone 6) and the newspapers in the visuals track.
  - **The newspaper:** a front page every month, with foreign headlines alongside our own: wars far away, great-power rivalries, revolutions, crashes, elections. It's built from the game's event log and statistics, with headlines chosen by importance, so the world feels alive rather than revolving around the player.
    - ✅ **First pass** (`js/newspaper.js`): a front page at the top of the News tab, one edition per month, paging back through past editions. Stories are scored by kind (wars and crises over routine laws), by words that mark big events (world wars, revolutions, defaults, crashes), by who is in them (our nation, our neighbours, the great powers) and by the size of their economies; each edition reaches back three months, older news ranking lower, and near-identical lines are shown once. The lead story is set large, five more below, marked "At home" and dated when older, with our nation's growth, inflation, unemployment and the world's wars in a box. It only reads the log: the simulation is unchanged. Still to do: written headlines (not the log's sentences), pictures, the history book.
    - ✅ **The year in review** (`yearEdition`, newspaper.js): on the first of January, once the month's other news is dealt with, the paper opens with the year just ended. It shows the twelve months' eight biggest stories (scored as the front page scores them, with no penalty for age), dated by month and marked "At home"; our nation's year in numbers (output per person and stability against last January, the rise in prices, unemployment); and the world's year (wars declared, governments overthrown, banking and debt crises, wars still going). "No more yearly editions" turns it off (kept in the browser). Not shown in the campaign. The News tab's front page has a button for the year in review that closed the edition on screen, so past years can be read again (and the yearly pop-up turned back on). Read-only: the simulation is unchanged. Still to do: with the history book, the same review for a whole reign.
  - **The history book:** ✅ *(first pass, `js/historybook.js`)* parchment-styled chronicle of your reign and world history organized into auto-titled era chapters, with a data-driven "Verdict of History" grade and prose summary, leading powers table, and notable figures gallery (read-only; opened from the News tab or Menu). Still to do: optional end-date verdict trigger once eras land in Milestone 6.
- ★ **Ideas spreading through the world.** (First pass done in Milestone 3d.)
  - **The mechanism:** ideologies (liberalism, socialism, fascism, nationalism, later environmentalism) are currents with a strength in each nation. They travel along trade links, migrant flows, the press barons and bloc ties.
  - **Revolutions inspire neighbors:** a revolution or a striking success in one country boosts the matching current next door.
  - **Where it lands:** currents feed movements, party polls and interest-group radicalism, so 1848-style waves and domino effects emerge from the simulation.
- ★ **A desktop release:** the web game wrapped with Tauri or Electron, saves to disk, bundled fonts for offline play, and a store-ready package later. Planned together with eras, toward a public release.

### Deeper simulation

- **Environment and climate:**
  - pollution from industry
  - resource depletion
  - droughts and famines
  - later, climate change as a slow global crisis that needs international cooperation
- **Technology as diffusion, not a tree:** inventions spread from where they're made, through trade, students abroad, spies and foreign investment, seeded by the notable inventors (figures.js), whose breakthroughs are where an invention starts. Rich nations pull ahead, and catch-up growth becomes a strategy. Once technology spreads, a "where each technology came from" flow view follows (see Flow views).
- **Corporations as actors:** large companies with owners and leaders that lobby, bribe, buy newspapers, move factories abroad and get nationalized.
  - **First pass (M):** group the capitalists' buildings in each nation into a few named firms, each owned by a capitalist pop and led by a character (with a goal, as in `agency.js`). A firm's profit comes from its real buildings; its lobbying is paid out of those profits and works through the business interest group's clout and the press barons, not through a bonus. It is the first step toward the "corporate state" under "Governments that play differently" and toward foreign ownership.
  - **Measure:** the economy unchanged on average with firms switched on (they only group existing buildings), and the business group's clout tracking the largest firms.
- **Organized crime and the black economy:** smuggling under tariffs and price controls, black markets in shortages, and corruption as a network rather than a meter.

### Deeper politics

- **Global institutions:**
  - a League of Nations or UN-style body
  - world courts
  - sanctions votes
  - a global reserve currency
  - development banks with strings attached
- **Spheres of influence and a hierarchy of powers:** now a section of its own (Spheres of influence), with ranks in World scale.

### World scale

**Why the world feels small:**
- **Few actors:** 14 nations by default (40 at most) and a few hundred provinces, against hundreds of countries and thousands of provinces in Victoria, and thousands of counties and characters in CK.
- **One flat level of geography:** no named states, regions, subcontinents, seas, mountain ranges or rivers.
- **Everything fits on one screen,** so there's nothing beyond the horizon.
- **Nations are all one size class.**
- **Distance barely matters.**
- **The news is mostly about you.**

**What would make it feel bigger:**
1. **More nations and provinces:** a larger default world, with hundreds of nations and thousands of provinces on large maps. *Depends on the graphics-card map and the Web Worker.*
2. ✅ *(first pass, visual)* **A hierarchy of geography:** named oceans, seas, mountain ranges and major rivers on the map (real Earth names on Earth models, deterministic names on generated worlds), with labels that smoothly crossfade by zoom level (oceans → nations → mountain ranges & rivers → capitals & cities → provinces), and horizon-filling framing that opens on the player's homeland so distant continents sit beyond the horizon. *Still to do:* named subcontinents, straits and political states/regions in the simulation.
3. **A hierarchy of powers:** great power, major and minor ranks with different diplomatic weight; spheres of influence; microstates and unclaimed land at the edges. *Independent.*
4. **Distance that matters:** trade costs and routes, slower migration and influence across oceans, supply and power projection that weaken with distance, regional markets before a single world market. *Fits Milestone 4d.*
5. **Far-off places worth noticing:** distant continents you rarely deal with until you do, and regional crises and wars that ripple to you through trade and ideas. *Fits idea spread.*
6. **A living world feed:** the world newspaper above. *Fits the newspaper.*
7. ✅ *(first pass, visual)* **Density at close zoom:** instanced 3D miniature city and capital skylines, 3D woodland groves, land road and railway networks, crisp vector river ribbons, and zoom-revealed province names emerging smoothly as you zoom in. *Still to do:* tie roads, railways and ports to Milestone 4 per-province infrastructure.

### Ways to play

- **Play as a character** (from Milestone 8): an opposition leader, an exiled general or a press baron, so losing power doesn't end the game.
- **Story campaigns** (from Milestone 6), and national goals that come from the simulation.
- **A real-Earth historical scenario, the Victorian era in 1850** (L, the owner's idea; parked until after the milestones, not started). *Today:* "Earth: Real Countries" has modern borders from Natural Earth (`js/country-mask.js`, built by `tools/build-country-mask.js`), but the nations are generic and consolidated to fit a count, the start year is fixed at 1950 (`startYear` in `createGame`), and the tech, events and goods are all modern. *Plan:* a **scenario layer**, a data file that gives a year, borders, a hand-authored roster of about 30 to 40 states, and optional scripted events, kept apart from the random world models, so 1850 is the first scenario and 1914, 1917 or 1939 come cheap later.
  - **Borders:** bake the 1850 snapshot of the open Historical Basemaps dataset (year files such as `world_1815.geojson` and `world_1880.geojson` exist; 1850 may need the nearest snapshot or a hand fix) into the same 0.5° raster the Real Countries mode uses. Real 1850 frontiers: a divided Germany and Italy, the Qing, the Ottomans, the Habsburg lands, a Russian Empire reaching Alaska, the Mexican cession just made.
  - **Roster, not consolidation:** each state gets a starting government, leader, bloc ties and strength. Britain is a constitutional monarchy with a narrow franchise, not a modern democracy. Colonies and protectorates start as the existing `colony` and `protectorate` subjects under their overlords (`empire.js`).
  - **Period content:** start year and calendar from the scenario; a period technology set (rail, steam, telegraph, the gold standard) with the 20th-century tree held back, as in Milestone 6's era-appropriate goods and technologies; period events; the gold standard as the default money system.
  - **Scripted history is optional and comes second:** free play from the 1850 position first. Guided beats (the Taiping rebellion, unification of Germany and Italy, the Scramble for Africa) later.
  - **Why 1850 first and not 1917:** no world war has to be pre-seeded; empires and colonies, the era's engine, already exist. A 1917 scenario needs a war in progress and the Russian Revolution scripted, so it follows.
  - **Measure:** the start year shows in dates and saves; no modern technology or event appears in the first decades; frontiers match the year's atlas for the big states; across many worlds the empires neither collapse in the first years nor stay frozen.
  - *Where:* beyond the milestones, after eras and scenarios (Milestone 6), which supplies the era-specific goods and technologies.
- **A fantasy conversion** (much later, the owner's idea): the same simulation on a second data set. See "From the first play-test".

### Living histories

- **The newspaper and history book** (priority above).
- **Structured history records (S, before AI ambitions and the history book):** the world's history becomes data the simulation can ask about, not sentences it can only print. Serves rules 1, 6 and 7.
  - **The problem today:** `game.log` holds lines of text (600 kept, 300 saved). The News tab, the newspaper and the balance report each work out what happened by matching the wording. Persistent memories (revanchism, the war dead, claims) are each special-cased, and nothing lets the AI look up "this nation betrayed us 20 years ago".
  - **The record:** `{ type, actors, provinces, month, magnitude }` plus a kind of text for the news, written when the event happens (wars and their ends, treaties and broken treaties, revolutions and coups, defaults, crises, successions, reforms, migrations, disasters). The news line is made from the record, not the other way round.
  - **Readers:** diplomatic memory (AI ambitions) asks for the records between two nations and weights them by magnitude and age; the newspaper scores headlines from `type` and `magnitude` and stops matching words; the history book (Milestone 6) is a chronicle drawn from the records; the balance report counts records and no longer parses sentences.
  - **Saves** keep the whole record list (small) while the text log stays capped, and old saves are read by building records from the log where possible.
  - **Measure:** record counts per world by type match the report's current counts from the log (they should agree before anything starts reading the new data); saves stay small.
- **The past stays alive:** in the news, in nationalist claims, and in the memory of old wars and revolutions, which feeds diplomacy and movements. *First pass done:* revanchism and the war dead remember wars for a generation; the World tab keeps world wars, the figures of the age and the most renowned of the dead.

### Community and release

- **The desktop release** (priority above).
- **Modding and editors** (from Platform): a mod loader for events, campaigns, governments and world models; a scenario and map editor.
- **Multiplayer:** hotseat first (the simulation is deterministic), later asynchronous online play.
- **Art direction and commissions:** an art direction document, map textures, an icon set, then panels, portraits and event art (see the visuals track).

### Under the hood

- ✅ **Time constants (first pass, `js/time.js`):** the length of a step (`TIME.STEP_MONTHS`, 1 today) and helpers (`perStep`, `perYear`, `annualize`, `smooth`, `decay`, `perStepChance`, `lagMonths`, `countdown`). Converted: markets and production (`economy.js`), money, credit, the budget and its financing (`fiscal.js`, the budget in `sim.js`), payments, trade flows, war (fronts, exhaustion, mobilization, peace chances, reparations) and the army. On the monthly step each helper returns exactly what the old code computed, so 24 worlds × 40 years give identical reports. New code uses the helpers.
  - **Still monthly, by design:** politics (meters, elections, laws, movements), society and demographics, ideas, figures, research, diplomacy and events. When the step shrinks they run only at the start of each month.
  - **Before weekly ticks can run:** flows (production, consumption, wages, the budget) are computed as a month's amount each step and must be scaled at their sources; per-step histories (`c.hist`) assume months; and the "still monthly" systems need their month-start gate. A test steps the helpers at a quarter-month and checks that a year adds up the same.
- **The Web Worker:** the simulation runs in a background thread. Needed for world scale and weekly war turns. *Keep it possible:* ✅ the interface (`js/ui*.js`) no longer mutates game state directly — policy sliders, monetize/auto-research/auto-invest toggles, peace negotiation, pending prompts and campaign tracking go through simulation functions, guarded by a test in `tools/test.js`. *Still to do:* moving the simulation loop into the Worker when weekly war turns arrive.
- **Data-driven content:** goods, buildings, laws, events and campaigns defined in JSON. *When:* when modding becomes a goal (see Community and release), not before. Until then, keep definitions as plain data objects with the logic apart from them, so the move is mechanical.
- **Save compression and versioning,** so saves keep loading across updates.
- **Balance reports for every change** (exists: `npm run report`), widened as systems are added.

---

## Order

1. ✅ **Milestone 1:** empires, blocs, coalitions.
2. ✅ **Quick wins:** number breakdowns, the ledger, the province panel, save slots, the visual overhaul.
3. ✅ **Milestone 2:** laws, interest groups and their leaders, constitutional crises, regional elections, referendums, the press.
4. ✅ **Consolidation and war on the map (first pass).**
5. ✅ **Foundations:** consolidation, balance report, economy baseline and noise fix, campaign chapter VIII. The first play-test by a human (15 minutes, November 2026) is in: see "From the first play-test". The Web Worker is deferred until weekly war turns arrive.
6. ✅ **Milestone 4a–4b:** money, inflation, credit and the business cycle (first pass).
7. ✅ **Milestone 3** (first pass), with ideas spreading through the world folded in: 3a peoples, 3b cities and demographics, 3c aging, inequality, minority movements and healthcare, 3d universities, kinship and unification, idea spread, 3e secondary schools, the minorities interest group, unification by force. Also done: **the alert bar** (see Quality of life).
8. ✅ **History makers (first pass):** notable people, the memory of defeat and its demagogues, world wars and peace conferences. Pulled forward at the player's request; it uses the existing war layer and leaves the operational war layer to Milestone 5.
9. ✅ **The time-constant refactor** (stage 2, step 1 of Time and pacing): `js/time.js`, measured on 24 worlds × 40 years to change nothing. New code uses the helpers.
10. ✅ **Characters with goals, memories and opinions (first pass, `js/agency.js`, PR #30).** It landed ahead of the tick rework despite the note below that new simulation features wait for it. It should be safe: it runs on the monthly politics rhythm (quarterly inside it), which the rework leaves monthly by design, and its one money flow (skimming from the treasury) is a per-quarter amount, not a per-step one. Convert its constants to the `time.js` helpers if the step changes, and check it in the rework's before-and-after measurements.
11. ✅ **The tick rework** (Time and pacing, stage 2, first pass): systems on their own rhythms. Markets, trade, payments, money and credit run weekly; production, pops, the budget and politics monthly; the news carries its week and the daily clock shows it. See "Time and pacing" for what remains.
12. **Events audit** (Foundations, M): sort events into expressions of the simulation and substitutes for it, retire or rebuild the substitutes, and make event options change real quantities (wages, housing, infrastructure, grievances) instead of flat faction and approval numbers. It comes before "Political economy", whose crises-as-dilemmas need options with real consequences, and after the tick rework, so the new options are tuned for it.
13. **Political economy:** who wins and who loses shown before every economic choice, crises as political dilemmas, economic pain landing on specific groups, governing without political capital (step 5: deals and promises, forcing, mandate; the owner's decision), and getting policy through parliament or the power base (each regime's own power base comes with "Governments that play differently"). The owner's priority after the tick rework.
13b. ✅ *(first pass)* **Pie charts** (Visuals and presentation; S–M; the owner's request): where shares matter (interest groups by clout, parliament seats, revenue and spending, debt holders, output by sector, population by class, trade partners), with hover and click-through. Read-only. Windows and other customization stay on the roadmap, unscheduled.
12b. **Play-test quick wins** (S each, can slot in anywhere; the owner's play-test): ✅ the construction queue and ✅ building in a chosen province (first passes), ✅ automatic research with a short queue (first passes), and the Trade screen (✅ first pass, see "Trade, revamped") that makes trade visible (the tools come with items 14 and 17). From the second play-test (see "From the second play-test"): ✅ subjects held to an arms limit, with warnings for the overlord (first pass); next, in this order, the Wars map mode, the war screen with battles and casualties, smoother zoom, the Trade tab saying what the player can do today, and naming the world war's shipping disruption where the player looks.
13c. **Revolutions you can fight, and civil wars** (M; the owner's play-test), with unrest per province first: uprisings the government can crush, negotiate with or give way to; a crushed group loses its leaders and organization; a failed crackdown splits the country by where the rebels' pops are and starts a civil war. The AI faces the same.
14. **Milestone 4c–4e,** with step 1 of "Governments that play differently" (mechanisms instead of flat per-type numbers) in 4c: labor relations and fiscal policy (including AI governments responding to the cycle), the world economy (with distance that matters, from World scale), and the stock and land markets, with the **closed-loop economy** running through all three (phase 1, the state's budget and debt, and phase 2's payments layers 1–3 are done). 4d includes substitutes and asymmetric tariffs, and infrastructure per province with the reach of the state falling off with distance from the capital (see "Infrastructure per province" under Milestone 4). Production methods come with the first part of the bigger technology tree, whose technologies unlock real things instead of flat bonuses (from the play-test).
15. **Manpower from the pops,** the first step of "Armies come from the economy and the pops" (Milestone 5), pulled forward: recruits leave the workforce, the war dead come out of the soldier pops (✅ first pass done), army strength follows the men and arms really there, and the AI recruits from its pops under the same limits. It needs the labor market of 4c, not the army counters or weekly war turns.
15b. **Populations in motion** (M each; the owner's decision, December 2026): ✅ the cost of migration in lives (first pass, from a chat: `journeyLoss`, peoples.js), refugees from war, famine as mass death and flight, then deportation, expulsion and massacre as costly options for governments that can do them. See "Populations in motion".
16. **Spheres of influence,** with loans with conditions, once payments and foreign ownership exist (bilateral trade flows already do). It brings the great-power screen, map modes and great-power actions (from the play-test).
17. **Deeper diplomacy and trade:** treaties with terms and embargoes, then trade routes. With it, the player's trade tools from the play-test: agreements with named partners, export bans and quotas, stockpiles, export subsidies, embargoes with a bloc.
18. **National programmes,** with "Governments that play differently".
19. **Structured history records** (Living histories, S): the world's history as data (`{ type, actors, provinces, month, magnitude }`) that diplomatic memory, the newspaper and the history book read. Small, and it must come before the three that depend on it.
20. **AI ambitions and personalities, with the graphics-card map**, plus the first art commissions: an art direction document, map textures and an icon set. The war layer needs the new map for army counters, fronts, plan arrows and supply routes.
21. **The world newspaper and history book.** This can move earlier. World wars, treaties and the figures of the age are natural headlines and chapters. With the structured history records (item 19) in place, headlines and chapters come from the records, not from matching the log's wording.
22. **Milestone 5:** the war layer, an operational layer. Moved later at the owner's decision (a political simulator): war is the extreme end of politics. Its first step, manpower from the pops, is item 15.
23. **Eras and scenarios (Milestone 6) and the desktop release,** together toward a public release. Superpowers and the cold war come with the eras, and each era adds its share of the technology tree.

Later: Milestone 8 (intrigue and dynasties), world scale (as the map and Web Worker allow), a fantasy conversion, and the rest of Beyond the milestones.

Playing tall runs through items 14 and 16–18: the prudent-nation check comes first (with 4c–4e), the exposure view with it, and the creditor's road to power with spheres of influence and deeper diplomacy.

Time and pacing: the time-constant refactor (item 9) and the daily calendar (stage 1, first pass) are done; the tick rework is item 11. Numbers that slide between updates slot in between features. Staggered nation updates are no longer needed: real weekly steps replace them. Weekly ticks wait for Milestone 5 and the Web Worker.

Flow views (visuals track) slot in as their data arrives: migration right after the trade view, capital and debt after phase 2 of the closed-loop economy, and ideas after that.

If we want to show the game to other people sooner (screenshots, a playable link, recruiting an artist), the graphics-card map can move earlier, because the map is most of the first impression.

Throughout: each milestone follows the design philosophy, the AI uses every new system as it's built, and each big milestone ships with a campaign chapter and its share of the visuals track (cities with Milestone 3, infrastructure and economy screens with Milestone 4, war on the map with Milestone 5, era styling with Milestone 6).

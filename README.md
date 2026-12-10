# The World As It Should Be

A political simulator in the browser. Generate a random world, take control of any nation, and steer it through elections, coups, revolutions, wars and diplomacy. Turn your nation into the system you think the world should have, and try to stay in power while you do it.

## Play

No install or build step. Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000. It can also be hosted as-is on GitHub Pages.

**New to the game?** Choose **Play the campaign: The First Republic** on the start screen. It's a short story campaign that teaches every system as you go.

## What's in it

**The First Republic: a story campaign and tutorial.** Lead the young Republic of Velmora after its king abdicates, guided by your chief of staff through eight chapters:
- forming a cabinet
- balancing the budget, plus markets, construction and pops
- a first election against the opposition leader
- a general's ultimatum
- a hostile junta next door
- research and a dockyard strike
- a common market with a neighbor, and a special economic zone
- the constitution, interest groups and their radical wings, and how wars are fought on the map

Briefings are written as dialogue with portraits. Objectives are checked against the live simulation and highlight the part of the screen to use. The ending depends on what kind of state you built.

**Nine world models**, each with random nations, leaders and histories (4–40 nations, three map sizes, any seed):

| Model | What you get |
|---|---|
| Continents | A few large continents and scattered islands |
| Supercontinent | One vast landmass: long land borders and crowded neighborhoods |
| Archipelago | Countless islands and straits |
| Twin Continents | An Old World and a New World across a wide ocean |
| Inland Sea | A ring of lands around a great central sea |
| Shattered Lands | Continents cracked by long rifts into peninsulas and channels |
| Earth | Our planet's real coastlines and mountain ranges, carved into fictional nations |
| Earth: Historical Regions | Earth with nations founded at the heartlands of real regions, so borders loosely echo history |
| Earth: Real Countries | Earth with its real borders (Natural Earth), up to 60 nations. The most important countries keep their names and frontiers; when there are fewer nations than countries, the rest are folded into the neighbor they are most closely tied to, and the nation panel lists who was absorbed |

Nations border each other by land or across narrow straits.

**Eleven forms of government**, each with its own rules and regime mechanics. None grows faster by decree: growth comes from what a government does (corruption, schooling, trade, its leader's administration), so a clean, well-schooled autocracy can outgrow a corrupt democracy. Nor does any type repress by decree: how far the police go against unrest, and whether a government reaches for crackdowns, bans and arrests, comes from its policing law (civilian police, gendarmerie, secret police) and the right to meet, so a democracy that brings in secret police represses like a police state.

| Government | Elections | Power base | Flavor & Mechanics |
|---|---|---|---|
| Liberal Democracy | Free, every 4 years | Intelligentsia, business, workers | High freedom and low corruption; bipartisan commissions break legislative deadlock |
| Constitutional Monarchy | Free, every 4 years | Business, clergy, intelligentsia | Crown popularity lends legitimacy; royal reserve powers can dissolve parliament |
| Merchant Oligarchy | Wealth-weighted, every 4 years | Business, military, intelligentsia | Property franchise tilts elections to owners; open ports and commercial exchanges |
| Workers' Council Republic | Workplace-weighted, every 3 years | Workers, intelligentsia | Federated workplace councils give workers and laborers full voting weight |
| Technocratic Republic | None (meritocracy) | Intelligentsia, business | Performance legitimacy from real growth, low inflation & SOL; meritocratic succession |
| Absolute Monarchy | None | Clergy, military, business | Hereditary rule, royal court & noble diets; successions are a gamble |
| Military Junta | None | Military | Officer cohesion & return-to-barracks clock; rotating presidency & coup-proofing |
| Communist State | Single-list | Workers, military | Planned economy, party plenum succession & Five-Year Plans steering state construction |
| Corporate State | Single-list | Business, military | Syndicate boardroom succession & 70% capitalist reinvestment |
| Fascist State | None | Military, business | Leader cult fed by renown & victories; autarky campaigns targeting raw materials |
| Theocracy | None | Clergy | Faith-based legitimacy eroded by literacy; clerical council succession & convocations |

**Characters.** Every nation has a cast with skills (administration, diplomacy, military, charisma), traits, loyalty, ambition and modular 2.5D painted portraits:
- **Leader:** their skills and traits shape approval, corruption, relations and the army.
- **Cabinet:** a chief of staff plus ministers of the interior, finance, foreign affairs and defense, each running a department and bringing their faction's goodwill. A capable interior minister makes the police budget go further against unrest (a poor one wastes it), a capable chief of staff wins the newspapers over, a capable finance minister's audits stop courtiers skimming the treasury, a capable defense minister makes the officers feel the money spent on the army, and a capable foreign minister gets treaties signed and makes goodwill missions go further.
- **Generals:** they lead the army, and disloyal, ambitious ones stage coups.
- **Opposition:** party leaders and dissidents campaign against you; election winners and coup leaders come from this cast.
- **Royals:** monarchies have heirs and successions.
- **Foreign leaders:** they have personalities that drive their diplomacy.
- **Notable people:** writers, political thinkers and inventors (see below), and generals who make their names in battle.

Characters are managed from the Leader tab: appoint and dismiss ministers, honor, retire, arrest, smear or co-opt.

**Everyone at court wants something, and remembers.** Each character has a goal (the top job, riches, their interest group's cause, glory, reform, order or prosperity), drawn from their traits, role and faction. They remember what was done to them (appointed, passed over, honored, dismissed, arrested, smeared), and those memories fade at their own pace. Their opinion of the leader comes from those memories and from whether their goal is being served, and it feeds their loyalty. Hover a character's opinion to see why. Goals change what people do, not a number on a sheet:
- **Riches:** corrupt ministers and leaders take real money out of the treasury, more when corruption is already high.
- **A cause ignored:** a minister whose goal goes unmet for two years, and who thinks little of you, resigns, slighting their faction. In a democracy they may cross the floor to lead an opposition party; under one party they may turn dissident.
- **The top job:** ambitious ministers who resent the leader work on the general who likes them best, and their allies at court strengthen their claim when an autocrat dies.
- **Glory or order:** a leader who wants glory goes to war more readily; one who wants order avoids it.
- **Friends and rivals:** shared politics, the same faction and years served together make friends; clashing politics, honest-versus-corrupt and rival ambitions make enemies. Dismiss a minister and their friends remember it.

**Politics.**
- **No political capital.** There is no points meter to spend: every action costs what it really costs (money, relations, legitimacy, freedom, the loyalty of whoever loses out) and can be repeated only after a wait shown on its button. The top bar shows your **mandate** instead, with its causes on hover: an election won, a new government and a growing economy strengthen it; bills voted down, a war being lost and long years in office wear it down. A strong mandate makes forcing a bill and breaking a promise cheaper and the waits shorter.
- Five factions (military, workers, business, clergy, intelligentsia) react to your policies. Each regime's power base keeps it standing.
- Public opinion moves on a two-axis political compass. The gap between people and regime breeds unrest.
- Multi-party elections use proportional seats, polling and incumbency effects.
- Actions: campaigns, snap elections (other democracies call them too, when the polls promise the majority they lack, and sometimes lose the gamble), ballot rigging, states of emergency, crackdowns, propaganda, purges and reforms. None costs political capital: each costs money, freedom or legitimacy and can be repeated only after a wait. A crackdown breaks the most radical movements, an anti-corruption drive catches named ministers and generals and recovers what they took, a purge replaces the generals you cannot trust, liberalizing reforms put the next freedom (of the press, of assembly) before parliament as a bill, and propaganda works through the press: state media reach as far as people can read, while licensed or free papers have to be won over, and a nationalist rally borrows its fervor from the nationalist movement, which marches behind you for a while. AI governments take the same actions by the same rules: an unpopular regime runs propaganda or, if it leans authoritarian, calls a rally; one facing an angry liberal movement either reforms or cracks down, by its politics.
- Lose an election and you can concede, or refuse and gamble on the army.
- **Political movements** (labor, agrarian, liberal, nationalist, religious, monarchist) grow out of aggrieved pops. They make demands, radicalize when ignored, and can rise up behind their own leaders. Meet their demands (the demand itself is the price), suppress them (the police cost money, and anger builds), or co-opt their leaders (a council salary, if they accept); no answer costs political capital, and each can be given to the same movement once a year.
- **Events** come in chains: scandals that break months later, ultimatums with follow-ups, election debates decided by charisma, dissident manifestos leading to round-table talks, and summits with foreign leaders.
- Below 30 stability (or above 55 unrest), coups can topple a regime and revolutions break out as **uprisings** led by an aggrieved interest group, movement or dissident. Choose whether to **crush it** (decided by real army, officer and police loyalty against rebel pops, radicalism and foreign arms: if crushed, its leaders are arrested and its clout drops for years while martyrs store up bitterness; if it fails, **civil war** erupts), **negotiate** (concede its demanded law and bring its leader into the cabinet), or **step down**.
- **Civil wars:** the country splits by where the rebels' classes and local unrest are strongest, and disloyal generals defect with part of the army. Choose whether to fight for the government or lead the revolution (losing the civil war ends your game). Victory reunites the nation; an exhausted stalemate can leave a lasting split. Foreign powers can back either side with arms and funds, and AI nations face the same uprisings and civil wars.

**Pops and economy.**
- **Pops:** every province holds nine social classes: peasants, laborers, workers, soldiers, clerks, officials, clergy, capitalists and landowners. Each has a size, income, savings, standard of living and political lean. New jobs recruit from the peasantry; clerks and capitalists also need literacy.
- **Goods and production:** 16 goods made by 16 building types. Farms, ranches and plantations need arable land or pasture; mines, wells, logging camps and fishing fleets need the province's deposits. Factories chain together: iron + coal → steel → tools, arms and appliances; oil → fuel; fiber → clothes; timber → furniture.
- **Markets:** each nation has its own market. Prices follow supply and demand, shortages ration everyone, and surpluses and shortages are traded on a world market. Trade agreements and laissez-faire open it up; tariffs, war, planned economies and **export bans** (keeping up to 3 strategic goods at home at the cost of business goodwill) close it. Close goods stand in for each other: households and industry burn fuel or coal, whichever is cheaper and to be had, so a nation short of oil burns more coal (the Trade tab says how much and why). Our own tariff keeps imports out; our exporters face the tariffs of the nations that buy from us, and over about a year our partners answer our tariff, raising theirs on our goods against a protector and lowering them for an open market (the Trade page shows how far, and the tariff slider says what a change would bring).
- **Needs:** pops buy basic needs, then everyday goods, then luxuries, and save the rest. Living standard against what each class expects drives approval and unrest. Poverty radicalizes, literacy liberalizes, and the class mix pulls public opinion.
- **Economic & ownership models (7 laws):** choose between **Agrarian** (landowner-led farms, costly industrialization), **Laissez-Faire** (high private reinvestment and open trade, no sector subsidies or nationalization), **Interventionist** (mixed economy with sector subsidies, compensated nationalization and privatization), **Corporatist** (tripartite profit sharing, stickier wages and milder layoffs), **State Capitalism** (state takes a 40% strategic stake in industry & extraction with cheaper state construction), **Worker Cooperatives** (worker/clerk profit dividends and cooperative capital reinvestment with no private capitalists), and **Planned Economy** (full state enterprise, state construction and no wage-squeeze layoffs).
- **Investment & active economic levers:** capitalists, landowners and worker cooperatives reinvest profits in profitable buildings, while the state builds from its investment fund. Depending on your economic law, you can **nationalize** (by buyout or seizure) or **privatize** individual building levels, **subsidize** up to 3 sectors to cover wage shortfalls and protect jobs, and build or release **strategic stockpiles** (grain, coal, iron, oil, steel, fuel and arms) from the state fund. AI nations use the same economic levers in wars and crises.
- **The state is part of the economy:** taxes come from pop incomes; soldiers, officials and teachers draw state wages; the army buys arms (shortages weaken it); infrastructure spending buys steel, timber and tools; industrial subsidies come straight out of the budget.
- **Budget:** set taxes, tariffs and spending on the military, welfare, education, police, infrastructure and state investment (plus automatic unemployment benefits and active industrial subsidies). Deficits pile up debt, and at 150% of GDP the state defaults.
- **Budget deals:** short of a majority for a budget, you can win a party's votes with money for its regions (each party's price is shown beside its vote, unless the budget goes too far against its views; the money is spent in the provinces it won, in wages and contracts), and coalition partners back a budget that meets the demand they joined you on. Or give your word instead: promise the line a party or group cares about most ("welfare at least 8% of GDP") for two years once the budget passes. It costs nothing now and binds your sliders; break it and a party will not take your word again for five years, at a cost in legitimacy.
- **Confidence:** in a democracy a budget is a matter of confidence. Lose one vote and the card warns you; lose a second within two years and the government falls, with early elections in three months.
- **Other governments' budgets** go through the same vote as yours (see Budget bills below): a hung parliament abroad can vote its government's budget down, and you will read about it in the news.
- **Budget bills:** the ministries may move each line a little in a year on their own (tax by a point, tariffs by two, each spending line by 0.3% of GDP). Move a slider further and the change becomes a budget bill: in a democracy parliament votes on it, party by party (the left wants more for welfare, schools and hospitals, the right lower taxes, the authoritarian more for the army and police), and the governing parties back you unless you go too far against them; elsewhere your power base (the army, the party, the court, the clergy) decides, by what the budget does for each of them. The Policy card shows who votes for and against before you put it. A budget with a majority passes in a few months; one that stalls can be voted down, which keeps the old budget and weakens your mandate. You can force it through, at a price in legitimacy and the loyalty of those it hurts. In a state of emergency, and for the army in a war, the sliders act at once.
- **The Legislature:** a page in the Politics category, named for your regime's chamber (Parliament, the Party Congress, the Council of Officers...), shows who decides (the seats by party, or your power base and how loyal each part of it is), your mandate, and every bill before the house, the law reform and the budget, with its support, who votes for and against, its progress and the buttons to withdraw or force it.

**Empires, blocs and federations.**
- **Subjects:** nations can be made protectorates, vassals, puppets or colonies through peace terms, protection offers or ultimatums. Subjects pay tribute and fight their overlord's wars, and vassals, puppets and colonies may spend no more than 3% of GDP on their army (a revanchist subject can tear that limit up, openly). The realm table shows each subject's strength against ours, and an alert warns when one wants out and could win. Their desire for independence grows with tribute, ideological distance and a weak overlord, and can end in a war of independence. Overlords can tighten or loosen control, invest, integrate peacefully, annex outright or set subjects free. AI overlords do the same by the same rules: aid for a restless subject, a looser leash when aid is not enough, a tighter grip on a docile one. None of this costs political capital: each act costs what it really costs (money for envoys, aid or administrators, infamy, a subject's resentment; annexing one makes the others fear they are next) and can be repeated on the same subject only after a wait, shown on the button.
- **Releases:** conquered land can be returned to its people, or used to restore a fallen nation, independent or as a subject.
- **Blocs:** military pacts (collective defense), free-trade zones and customs unions (a shared market that trades tariff-free before the world market, with a common external tariff for customs unions) and confederations. Members vote on applicants; leaders invite, expel and set the tariff. A founding partner or invitee decides for itself, by relations, shared politics, threats and what the bloc offers, and the Blocs tab shows the chance it will accept. AI nations found and join blocs the same way, and turn each other down too.
- **Provinces:** click any province for its details. Your own can become special economic zones, autonomous regions or (if conquered) colonial administrations. None of these, the answers to separatists (autonomy, arrests, a referendum), federalizing, or founding and running a bloc costs political capital: each costs what it really costs (money, taxes and soldiers given up, the risk of losing a vote, a member's resentment) and waits before it can be repeated, as its button says.
- **Separatism:** unintegrated conquests and federal states grow separatist movements, answered with autonomy, repression or a referendum. AI governments answer theirs by the same rules: free ones grant autonomy, closed ones arrest the leaders, and authoritarian ones run quiet conquered land as colonies. When a separatist region rises up, you can concede autonomy, let it depart peacefully, or fight a **war of secession** to keep the union. Large nations can federalize, and confederations can merge into one federation.
- **Coalitions:** with no majority (101 of 200 seats), parties form coalitions. Partners hold ministries and make policy demands; ignore them and they walk out, bringing the government down. Minority governments are possible but fragile.

**Technology.** 19 technologies across industry, land, society, military and statecraft. Queue up to five projects, or let the academy choose the next one by your government's tastes and your inventors' fields. They're researched with points from education, literacy and the economy, and each gives specific bonuses: more productive buildings, a stronger army or defense, less corruption, better tax collection. Research is slow: the leading nation takes about sixty years to discover them all, and a middling one a lifetime.

**War & diplomacy.**
- Relations follow ideological distance and leaders' diplomatic skill.
- Diplomatic actions: trade deals, defensive alliances (allies get called in), funding rebels (whose arms strengthen uprisings for three years), sending arms and funds to a side in a foreign civil war or war of secession, wars of conquest.
- Provinces change hands at the front. Take an enemy's capital (or most of its land) and it capitulates.
- **Conquest has costs:**
  - **Infamy:** wars of aggression and taking land raise infamy, which sours relations with everyone.
  - **Arms races:** threatened neighbors arm up and draw together.
  - **Coalitions:** high infamy can unite them in a coalition war against you.
  - **Occupation:** conquered land is occupied for five years (half output, unrest, possible revolts back to its old owner).
  - **Integration:** it then stays non-core for twenty years, with less tax, fewer soldiers, lower legitimacy and an overextension penalty to stability.
- **Difficulty:** Easy, Normal, Hard or Brutal. Higher levels make AI nations stronger, warier of you and quicker to fund insurgents.
- **Peace terms:** demand provinces, reparations or a change of regime. Each costs war score; a winning enemy will demand terms from you.

**Events.** Strikes, scandals, plotting colonels, student protests, booms, disasters, border incidents, opposition firebrands and more, each with choices. AI nations face the same everyday events (fires and epidemics, mine disasters, bread lines, railway manias, press wars, backbench revolts, heretical sects and more) about as often as you do, and answer them by their politics; the news says what they chose.

**The panel.** Seven categories along the top (Nation, Politics, Economy, Research, Military, Diplomacy, World) instead of fourteen tabs; a category with several pages lists them in a row beneath (Economy: Economy, Market, Trade, Pops, Ledger; Nation: Nation and Leader; Diplomacy: Diplomacy and Blocs; World: World and News), and each category reopens the page last seen in it. Any card still opens as its own movable window, and a page's **Windows** menu (above its cards; tried first on Trade) lists its cards to open one by one or all side by side over the map. Windows snap to the screen's and each other's edges (hold Alt to place one freely); 📌 pins a window in place, and **H** hides every window that isn't pinned and brings them back. On Trade, *Set tariffs* and *Stockpiles* open the Economy card that holds them in a window beside it, so the trade screen stays in view. On a narrow screen windows become full-screen sheets, one at a time (⇆ for the next).

**Map.** WebGL 2 cartographic and 3D relief map resting on a physical hand-planed walnut war-room table (with a matching framed-parchment `2D` flat fallback): zoomed out it sits as a warm antique cotton-rag parchment chart with alternating degree-bar neatlines, brass corner weights, subtle fold creases, hand-tinted watercolor washes, engraved mountain hachures, coastal wave-hachures, graticules, rhumb lines, sepia ocean names, a compass rose, a vintage steamship vignette, curved serif country labels, and 3D desk instruments (leather atlas book, rolled scroll, brass compass, drafting ruler, inkwell & quill, dividers, magnifying glass, wax seal and spyglass) resting on the wood beside it; zooming in transitions smoothly into sunlit 3D mountains, biomes, vector rivers, instanced 3D forests, miniature city skylines, road and railway networks, coastal shallows and zoom-layered mountain range, river, city and province names (use the `Auto` / `Map` / `Hill` button to lock either look). Scroll to zoom, left-drag or use `WASD`/Arrow keys to pan, and right- or shift-drag to tilt. Modes: political, government, stability, public opinion, terrain, resources, living standard, blocs, administration, industry, elections, culture, religion, relations, trade (animated dashed sea-lanes) and capital (net creditor/debtor shading and lender-to-borrower real loan/bond flows). Continuous modes show an interactive gradient legend with a live hover marker, and elections, regime changes, banking crises and shocks pulse briefly at their capitals. Hover a province to see its classes, buildings and resources.

The game saves to your browser's local storage (Menu → Save game).

**Laws and interest groups.** Nine law categories, from press freedom to the economic system, kept with every bill before the house on the Legislature page (the Politics page shows what the laws make you and the way there). Bills cost no political capital: they take months, need votes in parliament (or the power base's backing), and stir up the interest groups they hurt. Each group's clout comes from the classes behind it, and each wants something changed. Drift far enough from tradition and your regime gets a new name: a Guided Democracy, a Plebiscitary Junta. Every group has a leader, moderate or radical, whom you can co-opt (a council seat: a salary, and their radical wing calls it betrayal) or discredit (cheap, unless a free press exposes the smear). A bill short of support can always be forced through, by decree or by forcing the vote: it costs no political capital, but the further support fell short, the more legitimacy it costs, the harder its opponents turn, and each opposing leader becomes a rival who remembers. Your mandate, shown with its causes, sets what forcing and broken promises cost: strong after an election won or a new government's arrival and while the economy grows, worn down by bills voted down, a war being lost and long years in office. Ask any group to name its price: it wants its bill put forward, or one change of policy (more spending on what it cares about, a lower tax, a tariff), and the dialog shows what that costs the treasury and how every other group takes it. Paying hands out no loyalty: they warm as what they asked for takes effect. Every price paid is a promise: their bill must not be withdrawn, and the policy holds for two years. Break it and the group turns on you at once, its leader remembers for years and may turn radical, and next time they ask more. Telling a petition you will "consider it" is a promise too: the group waits a year for its bill (the Legislature page counts down under the mandate), and if none comes, it counts as broken. AI governments in trouble pay their own backers' prices the same way. Constitutional crises (a third term, impeachment, a disputed succession, an emergency that never ends) can remake the state, and AI nations go through them too. Elections are fought province by province, under proportional or winner-takes-all rules. Put a law to a referendum (no more than one a year), and court, buy or censor the press barons who shape opinion.

**War on the map.** The **Wars** map mode colours every nation at war by its side, each war in its own pair of colours (a world war's two camps first) and nations at peace grey; its legend lists the wars with their sides and the enemy provinces each holds, and a click on a name opens that nation. Any war, running or past, has a **war screen**: each nation's dead, the casualty chart, and the whole battle log with both sides' generals; it opens from the war card, from the legend, and from the Military tab's list of past wars. Battles are fought province by province along the front. Captured land is occupied, not annexed, until the peace. Hills and mountains favor defenders, encircled provinces fall faster, and overseas landings are hard to supply. Choose an offensive, balanced or defensive posture, and mobilize the reserves at the cost of your factories. Active wars render live on both the 3D and 2D maps with traced border front lines, operational advance arrows, battle clash markers, dashed encircled-pocket warnings, and clickable army counters (toggleable with `⚔` on the map bar), while the Military tab displays an army and arms-supply readiness dashboard, your high-command general roster with portraits and traits, and tug-of-war front overviews with one-click map focus. Every battle is recorded: the war card shows the dead on each side, a casualty chart and the latest battles (where, who attacked, which general, what each side lost, who held the field), and the news counts the fallen when a war ends. The fallen leave the population for good, so the army must recruit their replacements; the Society card shows last year's toll. On the 3D relief map, seasons shift snowlines, foliage, sunlight, and subtle cloud shadows across both hemispheres (toggleable from the map bar).

**Money and inflation.** Each nation has a currency, a price level and a monetary system: a gold standard, an independent central bank, or money the government controls and can print. Inflation follows money growth with the inertia of expectations; wages lag prices, so inflation squeezes workers and pensioners, erodes savings, and quietly shrinks the national debt. Print too much and you get hyperinflation. When you control the money, a card under the money growth slider shows who gains and who loses before you commit: how much faster prices would rise, what savers lose and which classes hold the savings, how far pay falls behind, and how much lighter the state's and the borrowers' debts become.

**Booms and busts.** Businesses borrow to build when confidence is high and money is cheap. Debts pile up through a boom; when they outrun profits, firms default, real factories close and workers lose their jobs. Defaults eat into bank capital, and a banking crisis freezes lending (and, without deposit insurance, wipes out savings). Choose free banking, regulated banks or state banks. When the banks fail, you face a choice, and the dialog shows what each answer costs, how long lending stays frozen, whose savings go and which interest groups cheer or fume: bail them out (quick recovery, workers ask why bankers were rescued), nationalize them (the left cheers, business and the owners lose their stake, and the state directs lending from then on), or let them fail (it costs the treasury nothing, but the owners lose their stake and the slump runs its full course). AI governments face the same choice and answer by their politics.

**Peoples and faiths.** Every province has its own mix of cultures and faiths. Citizenship laws decide whether minorities may vote and work for the state; exclusion breeds grievance, unrest and separatism, while coercion speeds assimilation at a price. People migrate toward work and away from war, carrying their culture and part of their savings with them; some die on the way (more across borders and seas, in winter, among the poorest and above all when fleeing occupation), and skilled workers often start again as laborers. A closed border does not stop the desperate: where a poorer people has no open way out, some try the wall anyway, a few in a hundred die there and about a third get through, and their country turns against the one that built it (the Peoples card counts our people who died at closed borders abroad, and those who died at ours). Nationalists claim the provinces abroad where their people live.

**Refugees.** War drives people out of the provinces being fought over: to safe provinces at home first, then across the nearest border at peace with both sides, dying on the road in numbers. Each country chooses its border: admit every refugee (hands for the factories, but mouths to feed, crowded cities, and nationalists who grow on resentment once refugees are more than a few percent of the people), let in only its own kin, or close it, which leaves many dead at the border, a neighbour that remembers, and a little infamy in the world. On the Peoples card the player sets the border and sees who fled, who is sheltered, who was turned away and who came home; AI countries decide by their migration law and their politics, and close up as the burden grows. When the fighting ends the refugees go home, quickly if their province is still their country's, slowly if the peace gave it away. A law of persecution drives minorities abroad too, to their kin across the border first, and they come back only once the law is gone. A state church does the same to other faiths where citizenship is restricted or persecuting: some of their believers leave each year for a country of their own faith, and come back when the hounding stops. A country sheltering many refugees can appeal to the world once a year for help with their keep: friendly countries answer by their means and politics (enemies of the country the refugees fled give more), the money reaches the refugees' hands, and the native-born resent them less while others pay. On the Peoples card you choose whether to appeal and whether to answer others' appeals.

**Famine.** When disaster strikes a province (a failed harvest, enemy occupation, or imports suddenly cut off, for the first two years of the cut) and its peasants and laborers cannot get enough to eat for months, hunger builds into famine; poverty alone does not starve a province: the poor die in numbers, the survivors take to the roads, and every death costs the government its right to rule. Relief is a choice with a bill: buy grain from the treasury, requisition it from the province's landowners and capitalists (business resents it), or do nothing and let it run its course. The Peoples card shows which provinces are going hungry before famine strikes, the dead, what relief cost, and the famines the nation remembers; AI governments choose relief by their politics and purse. Relief runs on for two years after a famine while the poor still go hungry. The Hunger map mode shows where the poor go hungry, where famine strikes and where refugees shelter. Few children are born in a famine, and the countryside remembers it: the Agrarian League grows on past famines for a decade.

**Deportation, expulsion and massacre.** A government whose laws give it the means (and, in a free democracy, a public behind it: strong nationalists and high approval) can move a people from one of its provinces to a far one (restricted or persecuting citizenship and a police that does not answer to the courts), drive them across the border as refugees (persecution), or kill them (persecution, a secret police and no elections). None is free: each costs legitimacy, stability and standing in the world, turns the minorities and their kin state against the nation for a generation, and goes into the record under the leader's name; a massacre scars the government's right to rule for decades. The Peoples card shows every option with its toll before it is chosen, and asks for confirmation. AI governments with the means use them rarely, against a radical minority or the people of a nation they are at war with.

**Building.** Order a building from the Industry card, where the ministries advise or in a province you pick. If the state cannot pay yet, the order joins a construction queue and starts when the money is there; you can reorder the queue, cancel orders, and stop a project under way for half its cost back.

**Bad harvests.** Now and then a drought, a blight or floods ruin the crops of a farming region for a year, in your nation or any other: its farms and peasant plots grow a sixth to a third less, food grows dear and the peasants go short. The province panel and the alert bar show where and for how long; grain can still be bought abroad.

**Cities and people.** Cities grow with industry. When they outgrow their housing, rents rise (paid by working people to landlords) and slums spread, breeding unrest; builders and public housing respond. Families have fewer children as living standards and literacy rise, and societies age.

**Ideas and kin.** Liberalism, socialism, fascism and traditionalism spread between nations through borders, trade and alliances; a revolution next door inspires your own radicals. Related peoples can unite peacefully, and universities speed research and staff the state.

**Every import is paid for, by whoever buys it.** Exports earn foreign reserves and imports spend them, and nothing arrives that no one can pay for: each week a nation buys abroad only what its reserves, its export earnings and real loans cover, after what it owes abroad. Capital that finds no use at home, and banks with reserves to spare, lend to nations short of them at market rates, but only as much as the borrower's exports could repay; the more a nation owes, the more it pays. Private borrowers who cannot pay their interest abroad for a year default on their own loans, and the state is not made to pay for them. The state keeps its own foreign currency (shown on the Balance of payments card): what it borrows abroad or receives in reparations, out of which it pays its foreign bondholders and its own reparations, buying more at home before importers buy theirs; a year in arrears to its foreign bondholders is a sovereign default. A default abroad costs the lending banks, and can start a banking crisis there. A currency falls as its reserves drain: imports grow dearer and the nation buys less abroad, while buyers abroad turn to its cheaper goods; what counts is a currency's value against the others'. A nation that can neither pay nor borrow has to ration its imports; when yours does, a dialog lets you ration, raise tariffs (with who gains and who loses) or stop paying your foreign debts (naming what each lender loses). On the gold standard the currency is held at a parity instead: deficits are paid in gold, so money shrinks and prices fall, and when the reserves run out speculators attack. When they do, a dialog puts the choice to you with who gains and who loses: defend the parity with high interest rates while capital flees (borrowers and the jobless pay, savers keep sound money), or leave gold and let the currency fall (exporters gain, consumers and creditors lose, and each interest group reacts to the new monetary law). A floating currency that collapses scares foreign lenders away for a while. See the Balance of payments card in the Economy tab.

**Every debt is someone's asset.** The state pays from cash. Deficits are lent by savers (crowding out private investment), banks or foreign nations, who earn the interest. At war, the state also sells war bonds to its own people: every class lends part of its savings (more under a trusted government and in a world war), earns the coupons, and is paid back after the war, unless the state defaults. When lenders lose trust, yields climb, and if they refuse, bills go unpaid and spending is cut: a sovereign debt crisis. A dialog then puts the choice to you with who pays for each answer: cut spending (and see which interest groups turn against you), print money if your monetary law allows it (savers and wage earners pay through inflation), or default (the bondholders, the banks, perhaps starting a banking crisis, and your foreign creditors, who turn hostile).

**Unions bargain for their share.** The labor law decides how hard workers can bargain over what businesses make: free unions win a bigger share of it when workers are scarce and a large labor movement backs them, and give little back in a slump; without protections employers cut pay when workers are plentiful; state unions hold pay where the state sets it. The Economy tab shows wages' share of value added and why, and how many wage earners belong to a union: membership builds over years under free unions and a large labor movement, and a ban takes years to break it. A bigger share means better-off workers and less profit for owners to invest. When workers are scarce and the contracts lag what free unions could win, they strike: meet the demand and the new contracts pay it at once, wait it out and they settle for half, or break the strike and radicalize the labor movement.

**Slumps hurt like real ones.** Wages are slow to fall, so a drop in demand becomes layoffs, and unemployment insurance cushions the jobless. The laid-off stay in their trade and their town: some move to provinces with openings, workers and clerks out of work for years lose their trade and look for laborers' work, and few go back to farming, slowly and only where there is land. So a slump leaves lasting unemployment, which weighs on their class's living standard and feeds the labor movement. The Economy tab shows who is out of work and where. Public works are a spending line of their own: they hire the jobless where they are, so in a slump with many out of work each point of GDP spent raises output by more than a point, while with nobody idle they only bid up pay and prices. The policy card shows how many a change would hire and what it would do to output.**Armies are made of men.** The army is the soldiers who have actually joined: recruits come first from the jobless, then from the peasants, and under mobilization from the fields, mines and factories too, so a build-up takes months and a call-up leaves fewer hands at home. Hover over the Army figure in the Overview to see how many are serving, how many the state wants and where they come from. AI governments spend, cut, start public works, and rescue, nationalize or abandon their banks through the cycle, according to their politics.

**Notable people.** Every nation produces writers, political thinkers and inventors out of its pops: writers from a literate public (more with secondary schools and a free press), thinkers and inventors from the universities. Each has a talent, a renown that grows with every work and fades slowly, and politics of their own.
- **Writers'** books move public opinion and the idea currents at home, and famous ones are translated by trade partners and neighbors with a free press. Their themes follow the times: a lost war breeds grievance literature or anti-war novels, a slump breeds social novels, censorship breeds dissidents.
- **Thinkers'** treatises found schools of liberalism, socialism, fascism or traditionalism that travel further than any novel, and give the matching movement a doctrine.
- **Inventors** speed research in their field (up to about a third faster for a famous one), and breakthroughs jump-start a project.
- **Generals** gain renown and experience from every battle won. Famous ones learn to command (Blitz Commander, Defensive Genius), grow ambitious, and after a war may take off the uniform and lead a party.
- **Your options:** patronize them (a state prize: renown, and politics closer to the regime's; a laboratory for inventors) or, without a free press, ban their works, which may send them into exile, where they write on. AI governments do the same.
- **The World tab** lists the figures of the age everywhere, and the most renowned of the dead are remembered.

**The memory of defeat.** A nation that loses a war remembers it: the provinces it lost and the people living there, the terms it was made to sign, the reparations it still pays, and its war dead. Together they make **revanchism**, which rises quickly after a defeat and fades over a generation (faster in good times and as relations with the victors warm; it festers in hard times). It feeds the nationalist movement and fascist ideas, and makes AI governments rearm, look for revisionist allies and plan a war of revenge. Hover it in the Politics tab for every cause.
- **The stab in the back.** When the army comes home undefeated in the field (still mostly intact, the homeland mostly unoccupied), veterans insist it was never beaten, and more so if the peace was signed by elected politicians or a government that took over during the war. Tell the truth, honor the army and blame the traitors at home, or seek reconciliation with the victors. The myth turns the officers against a civilian government and drains its legitimacy, and nationalist writers, agitators and an angry army keep it alive.
- **Demagogues.** Once the grievance runs high, a demagogue rises at the head of the nationalist movement: a famous general who says the army was never beaten, the author of a grievance bestseller, or a decorated veteran with a gift for oratory. Their charisma draws crowds, and in a democracy they lead a nationalist party into elections, where a mass movement brings votes. They come to power by winning, by the movement's uprising, or by a coup, and in a republic they then ask parliament for the power to rule by decree.

**World wars.** Wars grow while they are fought. Each month, nations outside a war weigh joining it: allies whose friend is losing, pact members (pacts now close ranks against their leader's great-power rival), neighbors with claims or a grudge who see a chance, ideological crusaders, and great powers alarmed that one side is about to dominate. The great powers (the strongest quarter of the world by army and economy) build alliance systems against hostile rivals, and nations nursing a defeat sign revisionist pacts ("Axis") with each other.
- **When three great powers are drawn in** (with great powers on both sides, and the weaker side holding at least a third of the other's strength), the war becomes the Great War, then the Second World War, and so on. AI powers mobilize and turn their factories to arms, shipping is disrupted for every nation (the more of the world's output is at war and the longer it lasts, the deeper the losses at sea, and the news tells you each time your trade openness falls another point), exhausted belligerents are ripe for revolution, and a new revolutionary government may sign a separate peace, which its army will remember.
- **It ends at a peace conference.** The victors keep the occupied land where their people live, free the peoples the losers had conquered, and impose ten years of reparations and fifteen years of disarmament (a cap on military spending) on the great powers that lost. A beaten aggressor regime is replaced by the victors' system. The victors draw together in an alliance to guard the peace.
- **The next war grows out of the last peace.** The losers carry the wound, revanchist governments tear up the disarmament clauses once the victors look beatable, and a nation that has bled is slow to fight again. In balance runs, about half of the worlds see a world war within 40 years, and some see a second one.

**Who trades with whom.** Trade clears through each bloc's shared market and then the world market. The game splits it into flows between nations each month. The Trade map mode draws a line between trading partners, thicker for more trade, with a filter by good; hover a line to see what each side sells the other and what share of its imports it gets from the other. The Market tab lists who we buy each good from and sell it to, and the Diplomacy tab shows our trade with the selected nation and where either side depends on the other. The Trade tab opens with what we can do about trade today: set the tariff, propose trade agreements to our biggest partners, keep the suppliers we lean on friendly, join a trade bloc, or build at home what is short, each with its button. It also breaks trade openness into its causes, and while a world war rages it says how much the disrupted shipping cuts it, naming the war among the causes of every shortage.

**Warnings before it's too late.** An alert bar under the top bar shows coup and revolution risk building up, and flags trouble in politics, the economy, society and war, plus decisions waiting for you. When bread or clothing runs short, a Shortages alert says how short and why, and a click opens the Trade tab on that good.

**The newspaper and history book.** The News tab opens with a front page of the month's most important news, at home and abroad. On the first of January a special edition reviews the year just ended: its biggest stories, how your nation fared, and the world's wars, revolutions and crises. Open the **History Book** from the News tab or Menu for a chapter-by-chapter chronicle of your reign and world history, notable figures, leading powers, and a Verdict of History.

**Time.** The calendar runs day by day at five speeds (Space starts and pauses). Markets, trade, payments, money and the banks move every week, on the 1st, 8th, 15th and 22nd: prices, reserves, exchange rates and interest rates change during the month, and a bank run or an attack on the currency breaks in the week it happens. Production, wages and incomes, the budget and politics move once a month. "Next month" runs a whole month at once.

**Seeing why & the outliner.** Hover approval, stability, unrest, support, the mandate, the treasury, faction loyalty, real GDP growth, any market good's price, or any social class's living standard for a live breakdown of what drives it. A collapsible **Outliner** panel on the map keeps active wars, bills and promises, upcoming elections, stirring movements, plotting generals, construction projects and research one click away. The Ledger tab charts your nation over time, compares you with your rivals, and tracks world market prices.

**Shares at a glance.** Donut charts show who holds power (interest groups by clout, seats in parliament), where the money comes from and goes (including spending grouped by interest group's cause), who holds the debt, what the economy makes, who your people are and who you trade with. Hover a slice for its exact figure, click it for what is behind it.

**Economic pain lands on someone.** Inflation that outruns the interest on savings turns the owners and the middle classes against you, while firms in debt quietly gain; wages that lag behind prices anger the workers; falling prices make firms' debts weigh more; a falling currency makes imports dearer for workers and helps exporters (a rising one undercuts them); a wave of defaults ruins owners. Each interest group in the Politics tab lists what the economy is doing to it and by how much, the news says when a group turns against the government over it, and AI nations' groups feel the same. The pain shapes what they ask for: savers watching inflation eat their savings come to demand sound money (an independent central bank or gold), and owners whose debts grow heavier as prices fall under gold come to demand leaving it.

**Who gains, who loses.** Before you choose, every reform on the Legislature page and every tax, spending and tariff slider in the Economy tab shows which interest groups gain and which lose, weighted by their clout, where their loyalty is heading, and who would turn disloyal. A tariff change also shows what dearer (or cheaper) imports cost each class against the shelter it gives home producers, and in which goods. Loyalty doesn't jump when you move a slider: it drifts toward its new target over the months. Afterwards, for three years, the Policy card and the Constitution card show what actually happened since your last slider moves and your last new law: unemployment, living standards, support, stability and the interest groups that moved most.

**Whose pay the budget is.** The sliders' card also shows each class's take-home income at once: what a tax takes, what welfare gives, and whose pay the state's budget is. A cut to the army is a cut in soldiers' pay; more for schools and hospitals is a raise for teachers, nurses and clerks.

**Saves and settings.** As many save slots as you like, an autosave every January, one-click **Save & export (.json)** (Menu → Save game / export… or `Ctrl+S`), per-slot `.json` export, and drag-and-drop or file-picker save import (Menu → Load game / import…, or from the title screen). The title screen also offers to continue your latest game. Menu → Settings provides interface scaling (90%–120%), a colorblind-friendly Okabe–Ito map and UI palette, a high-contrast theme, reduced motion, and a keyboard/map controls guide.

## Code layout

| File | Purpose |
|---|---|
| `css/tabletop.css` | Warm walnut-and-linen tabletop theme harmonizing panels, cards, charts, overlays, modals and accessibility modes with the parchment atlas |
| `js/rng.js` | Seeded random numbers |
| `js/format.js` | Text formatting shared by the simulation and the interface: money, people, percentages, HTML escaping |
| `js/names.js` | Procedural names for nations, people and provinces |
| `js/governments.js` | Government types, factions, parties, traits |
| `js/earth-data.js` | Earth's land mask at 0.5° resolution (run-length encoded) |
| `js/country-mask.js`, `js/countries-data.js` | Earth's real country borders, populations and capitals (generated by `tools/build-country-mask.js`), and country centres |
| `js/mapgen.js` | World models (heightmaps) → land/sea → provinces → nations |
| `js/economy.js` | Pops, goods, buildings, markets, world trade, investment |
| `js/balance.js` | Infamy, coalitions, occupation, core land, arms races, difficulty |
| `js/empire.js` | Subjects, integration, annexation, releasing and restoring nations |
| `js/blocs.js` | Military pacts, free-trade zones, customs unions, confederations |
| `js/diploweb.js`, `css/diploweb.css` | Read-only interactive Diplomatic Web network graph (wars, blocs, revisionist pacts, subjects, rivalries) with extensible `DIPLO_EDGE_TYPES` / `registerEdgeSource` API |
| `js/federal.js` | Province designations, separatism, federations |
| `js/coalitions.js` | Hung parliaments, coalition governments, partner demands |
| `js/laws.js` | Laws, bills, interest groups and their leaders, hybrid regime labels |
| `js/warfare.js` | Fronts, occupation, terrain and supply, posture, mobilization |
| `js/workspace.js`, `css/workspace.css` | Floating draggable/resizable tab and card windows, top-bar Watch List pins, and per-tab card hiding/reordering (persisted in `localStorage`) |
| `js/money.js` | Currency, price level, inflation, wages, interest rates, monetary systems |
| `js/fiscal.js` | State budget and debt: lenders, holders, debt crises, default |
| `js/time.js` | Time constants: the length of a step and the helpers that convert per-month rates, smoothing, chances and durations |
| `js/payments.js` | Balance of payments: reserves, foreign lending and debt, exchange rates, import rationing |
| `js/credit.js` | Private credit, confidence, defaults and bankruptcies, banking crises |
| `js/dilemmas.js` | Crises as political choices: when the banks fail, bail them out, nationalize them or let them fail (the player in a dialog, AI governments by their politics); when speculators attack a gold parity, defend it or leave gold; when lenders refuse credit, cut, print or default; when foreign currency runs out, ration, protect or stop paying abroad; and what actually happened after each choice |
| `js/pies.js` | The shares behind the donut charts (clout, seats, revenue, spending, spending by cause, debt holders, output by sector, classes, trade partners), read-only and tested to add up |
| `js/pain.js` | Economic pain by cause (inflation and savings, wages behind prices, deflation and debts, the currency, a credit bust), laid on the interest groups whose people carry it |
| `js/ui-charts.js` | The donut chart: slices, legend, hover figures and click-through |
| `js/peoples.js` | Cultures, faiths, assimilation, grievance, migration, nationalist claims |
| `js/famine.js` | Famine: hunger that builds from the poor's food, the deaths and flight it brings, relief and its bill |
| `js/removal.js` | Deportation, expulsion and massacre: who can use them, their toll and their consequences |
| `js/refugees.js` | Refugees from war: flight from the provinces being fought over, the border stance of the countries they reach, their return |
| `js/society.js` | Cities, housing and rents, slums, births and deaths, aging; bad harvests |
| `js/tradeflows.js` | Bilateral trade flows split from the pooled markets (accounting only), with a 12-month average |
| `js/tradeview.js`, `js/ui-trade.js` | The Trade screen: why goods are short, who leans on whom, trade by good and partner, the balance chart (read-only) |
| `js/winners.js` | Who wins, who loses: the previews before a law, a slider or a money-growth change, and each group's price |
| `js/exposure.js` | How exposed a nation is to each kind of crisis, read from the simulation's own numbers |
| `js/newspaper.js` | The monthly newspaper: a front page built from the news log |
| `js/econvisuals.js` | Read-only Business Cycle & Money Flow SVG diagram, Class Living Standard bullet chart, demographic/culture/faith bars, and Province Economy mini-panel |
| `js/ideas.js` | Universities, kinship and unification, ideas spreading between nations |
| `js/alerts.js` | Alert bar: coup and revolution risk, alerts by category |
| `js/outliner.js` | Read-only Outliner HUD sections and hover breakdown calculators (faction loyalty, growth, prices, pop needs) |
| `js/arena.js` | Crises for AI nations, regional elections, referendums, press barons |
| `js/sim.js` | The simulation's schedule (which systems run weekly, monthly, yearly), politics, elections, regime change, war, peace, diplomacy, actions, save/load |
| `js/characters.js` | Leaders, cabinets, generals, opposition, heirs; loyalty and succession |
| `js/agency.js` | Characters' goals, memories, opinions, friends and rivals, and what they do about them |
| `js/portrait.js` | Modular 2.5D painted layer portrait compositor (`PORTRAIT_PACKS`, `assets/portraits/historical/*.webp`) with live skin/hair/age tinting, regime dual-rim lighting, and SVG fallback |
| `js/art.js` | Icons, generated national flags, heraldic coats of arms, and event scene banners (painted WebP plates in `assets/events/` with procedural SVG fallbacks) |
| `js/screencharts.js` | Read-only SVG parliament hemicycle and visual constitution matrix (`css/polish.css` for smooth transitions) |
| `js/tech.js` | Technology tree and research |
| `js/movements.js` | Political movements, demands and uprisings |
| `js/figures.js` | Notable people: writers, thinkers and inventors from the pops; generals' renown and command traits |
| `js/events.js` | Event engine (chains, flags, scheduled follow-ups, repeat-avoidance history) and core events |
| `js/events-more.js` | Expanded simulation-grounded events and multi-step chains (urban society, industry/resources, finance/trade, culture/minorities, science/press, wartime/diplomacy, and regime-specific events) |
| `assets/events/` | Painted historical oil-painting WebP illustration plates displayed in event and crisis modals |
| `js/revanchism.js` | The memory of defeat: revanchism, the stab-in-the-back myth, demagogues, disarmament treaties |
| `js/worldwar.js` | Great powers, nations joining wars in progress, rival and revisionist pacts, world wars, peace conferences |
| `js/civilwar.js` | Fightable uprisings, civil wars (province and army splits, side choice, foreign backing, reunification or lasting split), and separatist wars of secession |
| `js/campaign.js` | The First Republic campaign: setup, story steps, endings |
| `js/capitalview.js` | Read-only capital & debt flow view helpers (real-deflated foreign bonds + external loans, net creditor/debtor positions) |
| `js/render.js` | Map mode color tables, zoom-layered curved label overlay (oceans, nations, mountain ranges, rivers, compass rose, ship vignette, cities, provinces, event pulses) and 2D flat fallback renderer |
| `js/map3d-shaders.js`, `js/map3d-models.js`, `js/map3d.js` | WebGL 2 GLSL3 physical war-room tabletop, antique paper-atlas and 3D relief map engine (Three.js r158), carved 3D rivers & bridges, raised ballast railways, moving steam trains & ocean steamships, multi-species 3D forests, Victorian cities/harbors, sharp shader borders and picking |
| `js/ui.js`, `js/ui-views.js`, `js/ui-dialogs.js` | Interface core and map interaction, tab views, dialogs |
| `js/saves.js` | Save slots in IndexedDB, autosave, JSON save-file export and validated import |
| `js/settings.js` | Interface scale, colorblind-friendly palette, high-contrast mode and reduced motion preferences |
| `js/historybook.js` | Read-only generated History Book chronicle, era chapters, notable figures and Verdict of History |
| `js/main.js` | Game clock, world previews and wiring |

## Tests and tools

```bash
npm test
```

`npm test` runs the headless test suite (`tools/test.js`, 142 tests) with no dependencies. It checks:
- every world model, and that generation is deterministic
- 25-year simulations for NaNs, bounded prices and non-negative populations
- save/load round-trips
- every event option and peace terms
- notable figures, the memory of defeat (myth, demagogue, enabling act) and a world war through its peace conference
- invariants: goods conserved in trade, meters on their scales, finite accounts and consistent maps over simulated worlds (and that corrupted worlds are caught)
- a full campaign playthrough

```bash
npm install
```

```bash
npx playwright install chromium
```

```bash
npm run test:browser
```

The browser smoke test (`tools/browser-test.js`) plays in headless Chromium and fails on any page error. GitHub Actions runs both suites on every pull request and every push to main.

For balancing and long-run verification, `node tools/simtest.js <seed> <years>` reports politics and war, `node tools/econtest.js <seed> <years>` reports prices, living standards and jobs, and `node tools/prudence.js --seeds 6 --years 40` tests prudent peaceful play against baseline AI. `npm run invariants` plays 8 worlds for 25 years and checks the rules that must always hold (goods conserved, meters bounded, the map consistent). `npm run events-audit` plays every option of every event and reports which change something real in the simulation and which only move flat numbers (the events audit in ROADMAP.md). For multi-century stress runs (`1y`–`1,000y` with periodic invariant and memory checks), run `node tools/stress-test.js --seed stress-0 --years 250`.

## Roadmap

See [ROADMAP.md](ROADMAP.md) for what's planned next.

## Credits

The Earth model's coastlines come from [Natural Earth](https://www.naturalearthdata.com/) 1:50m land data (public domain), via the [world-atlas](https://github.com/topojson/world-atlas) package (ISC). The polygons are rasterized into a 0.5° land mask in `js/earth-data.js`. Mountain ranges are hand-placed approximations.

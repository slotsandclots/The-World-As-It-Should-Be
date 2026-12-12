# Recorded music

The game plays a recording when one exists for the country's mood and the year, and its own generated
score (js/music.js) only when none does. Tracks are generated with an AI music generator, never
commissioned. The same game state chooses them: a war, a famine, unrest, a slump, a boom, a quiet time.

## Adding a track

1. Generate an **instrumental** track from a prompt below (no vocals, no lyrics), about 2 to 3 minutes.
2. Save it as mp3 (or ogg) in a folder here, its name starting with its mood:
   `assets/music/<folder>/<mood>-<anything>.mp3`, for example `assets/music/any/war-1.mp3`.
   - Moods: `calm`, `boom`, `hard`, `crisis`, `war`.
   - Folders: `any` (every era), `romantic` (before 1870), `brass` (1870 to 1914), `interwar` (1914 to 1945),
     `midcentury` (1945 to 1975), `modern` (after 1975).
3. Run `node tools/music-tracks.js` (it rewrites js/music-tracks.js, the list the game reads) and commit both.

Several tracks for the same mood and folder are played in turn. A mood with no track in its era uses the
`any` folder, then the nearest era, then a neighbouring mood (boom and calm; hard, crisis and war), so five
tracks in `any` already replace the generated score everywhere.

Keep files small: 128 kbps mp3, 2 to 3 minutes is about 2 to 3 MB. Tracks should begin and end quietly
(they cross-fade), at a similar loudness to each other.

## Licence

Use a generator and a plan whose terms allow commercial use in a game, and keep a note of which
generator, plan and date made each track in `assets/music/CREDITS.md`. Steam asks games to disclose
AI-generated content.

## Prompts

Put this in front of every prompt:

> Instrumental only, no vocals, no choir words. Live symphony orchestra recorded in a concert hall,
> modern cinematic film-score production, wide stereo, natural dynamics. Grand strategy game soundtrack,
> background music that can play for hours without tiring. Starts and ends softly.

### The starter set: folder `any` (five tracks replace the generated score in every era)

- **calm** — A nation at peace. Warm strings and solo woodwinds over harp, a slow noble melody in a major
  key, unhurried, about 70 bpm, hopeful and stately, like looking over a map by lamplight.
- **boom** — Prosperity and industry. Bright and busy, about 100 bpm, pizzicato strings and light staccato
  woodwinds like machinery in motion, confident horn melody, major key, optimistic momentum.
- **hard** — Slump and hunger. Sparse and slow, about 56 bpm, solo cello and low strings, a lone oboe,
  long silences, minor key, grief held with dignity, no percussion.
- **crisis** — Unrest in the streets. Tense and restless, about 86 bpm, low string ostinato, muted brass
  swells, soft timpani pulse, uneasy minor harmony that never resolves, suspense without action.
- **war** — The nation at war. A grim, determined orchestral march, about 104 bpm, snare drum and timpani,
  low brass and driving strings, minor key, heavy and resolute, not triumphant.

### By era (optional, each replaces `any` for its years)

Add the era's colour to the mood line above.

- **romantic** (before 1870) — Early Romantic orchestra in the manner of the 1830s to 1860s: strings,
  woodwinds, natural horns, harp; a waltz or pastoral lilt when calm; fife and field drums at war.
- **brass** (1870 to 1914) — Late Romantic and the age of empire: full brass section, military band
  colours, grand piano, broad sweeping melodies, pomp when calm or booming, heavy marches at war.
- **interwar** (1914 to 1945) — Early twentieth century: leaner orchestra, clarinet and muted trumpet,
  piano, impressionist harmony when calm, a hint of dance band in a boom, bleak and angular in crisis and war.
- **midcentury** (1945 to 1975) — Mid-century film score: lush strings, French horns, vibraphone and
  celesta touches, cool restraint when calm, cold-war suspense in crisis, modern percussion at war.
- **modern** (after 1975) — Contemporary cinematic orchestra with subtle synthesizer pads and pulses under
  the strings, minimalist repeating figures when calm or booming, dark hybrid percussion in crisis and war.

# Art brief: event pictures, goods and building icons, and big moments

The owner's rule (December 2026): new art is **generated**, never commissioned, and follows the style of the
existing pictures. Portraits have their own brief (`assets/portraits/ART_BRIEF.md`). This one covers everything
else. The prompt for every slot is in `assets/ART_PROMPTS.md` (made by `node tools/art-prompts.js`).

## The slots

Every slot already works with a drawn placeholder; a painted picture replaces it the moment it is on disk.

| Slot | Folder and name | Size | Shown |
|---|---|---|---|
| An event's own picture | `assets/events/by-event/<event id>.webp` | 800 x 450 | The event's dialog banner |
| A scene's plate | `assets/events/<scene>.webp` | 800 x 450 | Every event of that scene without its own picture, and the other dialogs (elections, uprisings, crises) |
| A good | `assets/goods/<good>.webp` | 256 x 256 | Trade screen, trade table, stockpiles, price charts |
| A building | `assets/buildings/<building>.webp` | 256 x 256 | Economy screen's industry tiles |
| A big moment | `assets/vignettes/<kind>.webp` | 1600 x 900 | The vignette's backdrop (js/vignettes.js) |

Which picture an event shows, most particular first: its own, its scene's plate, the plate its scene borrows
today (`SCENE_PLATES` in js/art.js), then the drawn scene. Eleven scene plates exist; twelve scenes still borrow
one (mine, rail, university, courtroom, slums, spy, diplomacy, war, revolution, city, peace, election).

## The style

Match the eleven plates in `assets/events/` and attach `crowd.webp`, `factory.webp` and `palace.webp` as style
references: an oil painting in a rich 19th-century academic manner, painterly, warm dramatic light, muted earth
tones lit by gold and ember, crowded with period detail. No text, no lettering, no frame. Icons are one object
painted the same way on a plain dark warm-brown background. Big-moment backdrops keep the lower third and the
right edge calm and dark, because the game writes the title, the real numbers and the ruler's portrait there.

## Adding pictures

1. Generate with the prompts in `assets/ART_PROMPTS.md`; put the sources in the project's shared files under
   `art-src/` (named by slot, for example `events/strike.png`, `goods/grain.png`).
2. Convert to .webp at the size above (for example `cwebp -q 82 -resize 800 450 in.png -o strike.webp`) and put
   it in its folder.
3. Run `node tools/art-manifest.js`. The game asks only for pictures the manifest lists, so a missing one never
   shows as a broken image; `npm test` fails if the manifest is out of date.

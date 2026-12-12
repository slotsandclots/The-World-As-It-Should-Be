# Portrait art brief: new generated layers (part 3 of "More portrait variety")

*December 2026:* the face pack (`js/facepack.js`) now builds faces, hair, beards, ageing and children in code from
the six painted heads, so this brief is no longer blocking. Generated images would still help where code cannot
reach: more painted heads (they join the part pool as they are), and outfits for the 1910s–1970s.

The owner's decision (December 2026): new portrait art is **generated**, never commissioned, and follows the
style of the existing "historical" pack. This brief is what an image generator is given; the results are cut
into layers with `tools/extract-portrait-layer.py` and registered in `PORTRAIT_PACKS` (js/portrait.js).

## The style (match the existing pack)

- Painted 2.5D, stylised realism: soft painterly shading, crisp clean edges, slightly angular faces, a light
  graphic-novel finish. Three-quarter view, the face turned towards the viewer's left, eyes to the viewer.
- Head and shoulders only, centred, the chin at about 45% of the height, shoulders cut at the bottom edge.
- Neutral even studio light. The game adds the coloured key and rim light, the backdrop and the frame, so
  none of those are painted.
- Look at `assets/portraits/historical/heads/m1.webp`, `heads/f2.webp`, `outfits/monarch.webp` and
  `hair/waves.webp` and attach them to the generator as style references.

## The pipeline (why every image must follow these rules)

Every layer is cut from a full image on a flat chroma-key background by comparing it with a **base bust**:

1. **Base bust** (one per head): a bald head on a plain dark grey crew-neck top, on a flat pure green
   background (`#00FF00`), 1080 × 1440 or any 3:4 size (the tool resizes to 270 × 360). Cut with
   `extract-portrait-layer.py head`.
2. **Edits** of that same base image (the same head, pose, framing and light; only the one thing changed):
   an outfit, a hairstyle, a beard, long back hair. Cut with the `outfit`, `hair`, `beard` or `back` modes,
   which subtract the base. An edit that moves the head even a little will not cut cleanly, so generate edits
   as image edits (inpainting) of the base, not as new images.
3. **Hair and beards are painted in a neutral mid grey-brown**, as `hair/waves.webp` is: the game tints them.
4. **Heads are painted with fair, neutral skin**: the game tints skin by the character's people, from fair to
   dark brown. (Two of today's heads have their own darker skin; new heads should not.)
5. Outfits are painted in full colour; they are not tinted.

## What to generate

Names are the file names to use under `assets/portraits/historical/`.

| Layer | Files | Notes |
|---|---|---|
| Adult heads | `heads/m4`–`m10`, `heads/f4`–`f10` | Varied bone structure, noses, brows, eye shapes, ages 25–70; bald base, fair neutral skin |
| Young heads | `heads/m_young1`–`2`, `heads/f_young1`–`2` | Ages 12–17: softer, rounder, no stubble |
| Child heads | `heads/m_child1`, `heads/f_child1` | Ages 4–10 (replaces the cameo silhouette for children) |
| Hair, men | `hair/m_*` (6 more) | Short crop, side part with pomade, curls, long tied back (1830s–40s), receding, tight coils |
| Hair, women | `hair/f_*` (6 more) | Centre part with ringlets (1830s–40s), braided crown, bun, tight coils, short bob (1920s on), long loose |
| Beards | `beards/sideburns`, `beards/chin`, `beards/goatee`, `beards/stubble` | Mutton-chop sideburns for the 1800s |
| Outfits, 1836 era | `outfits/frockcoat`, `outfits/court_dress`, `outfits/uniform_1836`, `outfits/f_gown_1836`, `outfits/clergy_1836`, `outfits/peasant` | High collars, cravats, epaulettes, empire and Victorian lines |
| Outfits, children | `outfits/child_sailor`, `outfits/child_dress` | For the child heads |

Prompt pattern for a base bust: *"Painted stylised-realistic 2.5D portrait bust, three-quarter view facing
left, [description of the face, age, sex], bald head, plain dark grey crew-neck top, neutral even studio
light, fair neutral skin, flat pure green #00FF00 background, head and shoulders centred, same style as the
reference images."* For an edit: *"Same image, change only [the outfit / the hair / add a beard] to
[description], keep the head, pose, framing, light and background identical."*

## After generating

Put the images in the project's shared files under `portraits-src/` (base busts and their edits named so the
pairs are clear, for example `m4_base.png`, `m4_hair_curls.png`). A session then cuts them, adds them to
`PORTRAIT_PACKS`, makes outfits depend on the era as well as the regime, and replaces the child cameo with the
child heads where they exist.

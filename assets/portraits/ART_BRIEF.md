# Portrait art brief: new generated layers (part 2 of "More portrait variety")

The owner's decision (December 2026): new portrait art is **generated**, never commissioned, and follows the
style of the existing "historical" pack. This brief is what an image generator is given; the results are cut
into layers with `tools/extract-portrait-layer.py` and registered in `PORTRAIT_PACKS` (js/portrait.js).

## The style (match the existing pack)

- Painted 2.5D, stylised realism: soft painterly shading, crisp clean edges, slightly angular faces, a light
  graphic-novel finish. Three-quarter view, the face turned towards the viewer's **right** (ear on the viewer's left), eyes to the viewer.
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
   an outfit, a hairstyle, a beard, long back hair, aging lines. Cut with the `outfit`, `hair`, `beard`, `back` or `aging` modes,
   which subtract the base. An edit that moves the head even a little will not cut cleanly, so generate edits
   as image edits (inpainting) of the base, not as new images.
3. **Hair and beards are painted in a neutral mid grey-brown**, as `hair/waves.webp` is: the game tints them.
4. **Heads are painted with fair, neutral skin**: the game tints skin by the character's people, from fair to
   dark brown. (Two of today's original heads have their own darker skin; new heads should not.)
5. Outfits are painted in full colour; they are not tinted.

## What to generate (and current status)

Names are the file names to use under `assets/portraits/historical/`. Note: the game starts in **1900** (Belle Époque / Edwardian era transitioning into mid-century), so early-era outfits (`outfitsEarly`, active before 1930) should fit turn-of-the-century 1900–1925 as well as 19th-century starts.

| Layer | Files | Status & Notes |
|---|---|---|
| Adult heads | `heads/m4`–`m10` ✅, `heads/f4`–`f10` ✅ | 10 male + 10 female adult heads across varied bone structures and ages; bald base, fair neutral skin |
| Young heads | `heads/m_young1`–`2` ✅, `heads/f_young1` ✅, `heads/f_young2` (optional) | Ages 12–17: softer, rounder, no stubble |
| Child heads | `heads/m_child1`–`2` ✅, `heads/f_child1`–`2` ✅ | Ages 4–11 (replaces the cameo silhouette for children ages 4–11; cameo kept for ages 0–3) |
| Aging overlays | `aging/mature` ✅, `aging/elder` ✅, `aging/venerable` ✅ | Modular high-pass wrinkle overlays composited progressively from age 46–85+ |
| Eye iris layer | `eyes/iris` ✅ | Modular iris overlay tinted by `PORTRAIT_EYE_PALETTE` + `cultureLooks` + `genes` |
| Hair, men | `hair/m_crop` ✅, `hair/m_receding` ✅; `m_pomade`, `m_curls`, `m_tied`, `m_coils` (pending) | Neutral mid grey-brown; `m_receding` age 42+ |
| Hair, women | `hair/f_bob_back` ✅ (1918+); `f_ringlets`, `f_braid`, `f_bun`, `f_coils`, `f_loose` (pending) | Neutral mid grey-brown; Belle Époque updos & buns for 1900 start, bob from 1918+ |
| Beards | `beards/sideburns` ✅, `beards/chin` ✅, `beards/goatee` ✅, `beards/stubble` ✅ | Mutton-chop sideburns, imperial goatee & chin curtain weighted higher in 1900–1929 |
| Outfits, 1900 / early era | `outfits/frockcoat` ✅, `outfits/court_dress` ✅, `outfits/uniform_1836` ✅, `outfits/f_gown_1836` ✅, `outfits/clergy_1836` ✅; `outfits/peasant` (pending) | High starched collars, cravats, gold epaulettes, Edwardian/Victorian gowns (`outfitsEarly` for `< 1930`) |
| Outfits, children | `outfits/child_dress` ✅; `outfits/child_sailor` (pending) | Classic 1900 sailor tunic & lace collar dress for child heads |

Prompt pattern for a base bust: *"Exact edit of the reference portrait bust. Keep the exact same head position, scale, skull silhouette, three-quarter angle facing right, ear placement, eye coordinates, neck, shoulders, plain dark grey crew-neck top, neutral even studio lighting, flat pure #00FF00 green background, and painted 2.5D stylized-realistic graphic-novel brushwork. Change ONLY the facial features: [description of the face, age, sex], bald head, fair neutral light skin tone matching the reference."* For an edit: *"Exact edit of the reference portrait bust, change only [the outfit / the hair / add a beard] to [description], keep the head, pose, framing, light and #00FF00 background identical."*

## After generating remaining layers

Cut the remaining images with `tools/extract-portrait-layer.py`, drop the `.webp` files under `assets/portraits/historical/`, and register them in `PORTRAIT_PACKS` (`js/portrait.js`) under `heads.female`, `heads.young`, `heads.child`, `outfits`, `outfitsEarly`, and `hair`. The compositor, age-band selection, child-cameo replacement, and 1900-era outfit/hair gating are already wired and tested.

# Visual & UI/UX Audit

Captured and visually inspected `26` Chromium screenshots per pass (`1440×900` setup, nation pick, all `14` tabs, map modes, 3D view, newspaper, settings, menu, plus `1280×720` responsive viewport) before and after PR `#131` (`2af13b5`), with zero page errors (`favicon.ico` 404 benign under static HTTP server).

## Strengths Verified Across Captures
- **Tabletop Atlas Aesthetic:** Parchment right inspector cards, warm mahogany tabletop framing, engraved fonts (`Cinzel` / `EB Garamond`), 2D/3D relief terrain, border washes, vector rivers, and war counters (`map_3d.png`) render cleanly across light, high-contrast, colorblind, and reduced-motion modes.
- **Rich Data Visualizations:** Modular 2.5D portraits (`js/portrait.js`), Diplomatic Web interactive graph (`tab_10_diplomacy.png`, `tab_11_blocs.png`), Ledger multi-series charts (`tab_13_ledger.png`), Parliament hemicycle, and Trade flow arrows (`map_trade.png`) operate cleanly without visual glitches.

## Visual, Functional & Accessibility Resolution Matrix (`VIS-01`..`VIS-10`)
| ID | Severity | Location | Visual / UI Issue & Fix | Status |
| --- | --- | --- | --- | --- |
| VIS-01 | **High** | [js/ui.js](js/ui.js) | **Colorblind legend mismatch:** Wired `Settings.isColorblind()` into `gradientLegendSpec()` so `#map-legend` renders Okabe-Ito vermilion-cream-blue matching the canvas (verified in `map_stability_colorblind.png`). | **VERIFIED** (PR `#131`) |
| VIS-02 | **High** | [js/screencharts.js](js/screencharts.js) | **Hemicycle coalition partner IDs:** Extracted string ID from `coalition.partners` objects in `parliamentHemicycleSVG` so coalition seats count toward governing total and gold rings. | **VERIFIED** (PR `#131`) |
| VIS-03 | **High** | [js/workspace.js](js/workspace.js) | **Watch List unemployment readout:** Fixed `econ.unemp` -> `econ.unemployment` in `wsWatchCatalog()` (verified by automated workspace test). | **VERIFIED** (PR `#131`) |
| VIS-04 | **Medium** | [js/art.js](js/art.js), [js/ui.js](js/ui.js) | **Missing `Trade` tab icon:** Added `'trade'` SVG icon path to `ICON_PATHS`, aligning the `Trade` tab cleanly with all other 13 tabs (verified in `tab_06_trade.png`). | **VERIFIED** (PR `#131`) |
| VIS-05 | **Medium** | [js/render.js](js/render.js), [js/warvisuals.js](js/warvisuals.js), [css/polish.css](css/polish.css) | **Reduced motion preference:** Wired `Settings.isReducedMotion()` into canvas and war-overlay animation throttlers plus CSS transitions. | **VERIFIED** (PR `#131`) |
| VIS-06 | **Medium** | [css/style.css](css/style.css) | **Topbar wrap at `1280×720`:** Tightened `#tb-stats` flex sizing so all topbar badges fit cleanly on one row at 1280px width (verified in `viewport_1280x720.png`). | **VERIFIED** (PR `#131`) |
| VIS-07 | **Medium** | [js/ui-trade.js](js/ui-trade.js), [css/style.css](css/style.css) | **Trade "Make it at home" layout:** Replaced inline adjacent text/buttons with aligned row grid cells (verified in `tab_06_trade.png`). | **VERIFIED** (PR `#131`) |
| VIS-08 | **Low** | [css/polish.css](css/polish.css), [css/style.css](css/style.css) | **World table & Constitution cell wrapping:** Fixed `.const-cell .cc-val` wrapping (`tab_03_politics.png`) and prevented World ledger row/icon overflow (`tab_12_world.png`). | **VERIFIED** (PR `#131`) |
| VIS-09 | **Low** | [css/style.css](css/style.css), [js/ui-dialogs.js](js/ui-dialogs.js) | **Setup drawer layout:** Removed map zoom-control overlap behind setup overlay and improved setup panel styling; minor cosmetic note remains in `01_setup_modal.png` where closed native `<select>` for `DIFFICULTY` truncates `"Normal: The world pushes back against c..."` near right border. | **VERIFIED** (zoom overlap fixed; `<select>` copy length minor note) |
| VIS-10 | **Low** | [js/ui.js](js/ui.js) | **Unsafe `UI.closeModal(el)`:** Added `!el` guard preventing `TypeError` when closed without element argument (verified in `tools/test.js` & `test:browser`). | **VERIFIED** (PR `#131`) |

## Victoria 3 Visuals, 3D Map & HUD Overhaul Pass
Captured and inspected `13` Chromium WebGL2/2D screenshots before and after (`1440×900` title screen, paper tabletop, mid-zoom transition, capital close-up, ultra close-up, regional political relief, terrain + economy, active war + military, trade + politics, 2D fallback, Earth paper atlas, Earth Europe 3D relief, plus `1280×720` active-war viewport) with zero page or shader errors.

| ID | Area | Files | Defect Caught & Fix Applied | Status |
| --- | --- | --- | --- | --- |
| VIS-11 | **Cartography & Palette** | [js/render.js](js/render.js) | Replaced raw HSL nation washes (which produced neon hues and identical adjacent colors) with a 20-pigment Victorian chromolithograph palette using neighbor-aware graph coloring and curated historical ISO colors on Earth maps; upgraded to uppercase `Cinzel` serif with clamped tilt angles (`<=36°`), high-contrast mid-zoom ink curve, and smoked-walnut/brass close-zoom city plaques. | **VERIFIED** |
| VIS-12 | **3D Terrain & Framing** | [js/map3d.js](js/map3d.js), [js/map3d-shaders.js](js/map3d-shaders.js) | Tamed sheer Alps cliff walls (`RELIEF`/`RIDGES` tuning + 3-pass Gaussian height smoothing), added European patchwork farmland, translucent Victoria 3 frontier ribbons, feathered natural-teal river estuaries, dry-land spline validation for railways, antique sepia/brass map neatline, and wider panoramic Earth `maxDist()` framing. | **VERIFIED** |
| VIS-13 | **3D Models & Cities** | [js/map3d-models.js](js/map3d-models.js), [js/map3d.js](js/map3d.js) | Reworked 6-tree conifer/broadleaf groves with grounded forest-floor shadows, added coast-safe urban cobblestone plazas, Gothic cathedrals, rural farmsteads, non-overlapping radial city placement, multi-station tapered steamship hulls, and proportional trains/coaches. | **VERIFIED** |
| VIS-14 | **HUD Chrome & Layout** | [css/tabletop.css](css/tabletop.css), [js/warvisuals.js](js/warvisuals.js), [index.html](index.html) | Consolidated scattered `<link rel="stylesheet">` tags into `<head>`, unified `#map-zoom` and `#map-modes` into smoked-walnut & brass docks, replaced raw Unicode war/season toggle glyphs with custom inline SVGs, prevented `#topbar` wrapping during active war at `1440×900` and `1280×720`, and removed blank bottom void on `.modal.title-card`. | **VERIFIED** |


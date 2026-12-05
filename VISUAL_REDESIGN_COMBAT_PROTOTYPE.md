# Origin Enhanced Edition — Vertical Combat Arena Prototype

Status: design/implementation specification only. No gameplay code or runtime behavior is changed by this document.

## Approved visual target

The user approved a portrait mobile combat screen inspired by the supplied reference image:

- Portrait orientation is mandatory; the game remains a mobile-first 2D Action RPG.
- Realistic dark-fantasy environment with strong depth, atmospheric light, mist, stone, foliage and a readable combat floor.
- Player and enemy occupy one shared arena, facing one another. Do not present them as separate cards.
- The environment fills most of the available screen.
- The HUD is ornate and integrated into the scene, but remains readable and functional on a small phone.
- Controls remain simple and retain their existing gameplay meaning.
- Keep the existing HTML/CSS/Vanilla JS architecture. No framework, canvas or engine migration.

The supplied user reference is the visual acceptance target. This document does not authorize replacing it with a different style.

## Repository baseline inspected

Repository: `Poul12/origin-enhanced-edition`  
Branch: `feature/save-import-restore`  
Inspected HEAD: `b9a77a15e099398d30966f050a1e74119f225f22`

Relevant implementation:

- `www/live/js/views/battleView.js` builds the battle view template and owns `renderBattleView()`, `initBattleView()` and `destroyBattleView()`.
- `www/walka.html` is the older/static battle markup; the live runtime currently builds the actual battle view from `battleView.js`.
- `www/live/js/combat.js` starts encounters and renders the player combat avatar. `renderPlayerAvatar()` composes the player from equipment layers.
- `www/live/js/battle.js` renders exploration slots and enemies. The selected enemy remains inside `#explore-options` during combat; its sprite is an image with ID `enemy-slot-${i}` and is appended inside the selected `.explore-slot`.
- `www/live/js/combat.js` obtains the selected enemy through `.explore-slot[data-index]`, attaches `enemy.dom.slot` to that slot, appends `.enemy-content` to the enemy image, and animates the player through `#player-combat-slot.fade-in`. This confirms that moving the selected enemy or player nodes to a new wrapper would break assumptions unless all consumers are adapted.
- `www/live/css/battle.css` styles the current slot-based presentation and combat animations. Player slot and enemy slot currently have approximately 87 × 150 px containers; player layered avatar is 78 × 125 px; enemy sprite is created inline at 80 × 120 px.
- `www/js/app.js` calls `loadLiveRuntime()`, which awaits `Promise.all([liveCssLoadPath(), liveJsLoadPath()])`. The active CSS loading path is therefore `www/js/menu.js` → `liveCssLoadPath()` → `assetManager.loadPatchedCss()`; a new scoped stylesheet can be added to that list without changing `index.html`.
- `www/js/asset-manager.js` resolves code files (`.js`/`.css`) from the local checkout on `localhost`/`127.0.0.1`, but ordinary image assets are served from the configured external asset repository (`Poul12.github.io/rpglooter-assets`) unless locally cached/offline fallback applies. A new background image therefore needs an explicit asset-delivery decision; placing it only in this repository will not automatically make it available in the normal online runtime.
- `www/js/assetBundles.js` declares combat, enemy and story assets.
- `www/js/asset-manager.js` resolves and preloads assets from the existing asset-management system.
- `www/live/js/location.js` maps current location IDs to existing small slot backgrounds. The first active Story locations are currently Elmaris Port, Thalorn Village and Reaper's Road; do not silently rename these to Rivenfell.
- The current player layered avatar is styled around 78 × 125 CSS pixels; the current combat player slot is around 87 × 150 CSS pixels. Enemy sprites are initially created around 80 × 120 CSS pixels.

## Prototype scope

Build one portrait combat presentation prototype for a forest environment. The prototype must be a presentation-layer change only.

### Composition target

Use the reference image as the layout guide, not as a flat full-screen screenshot:

1. **Top HUD:** compact player portrait/level and primary resources on the upper edge; secondary currency/resource and settings grouped opposite. Keep all existing values data-bound to current game state.
2. **Arena:** the dominant central area. One continuous environment background; player toward the lower-left foreground and selected enemy toward the lower-right/midground. Preserve enough negative space between them for attack telegraphs and combat feedback.
3. **Combat information:** player and enemy health indicators are visually anchored to the arena edges, not rendered as detached cards. Keep current HP update logic and selectors working.
4. **Bottom controls:** retain the existing action/skill/potion/flee interactions. Arrange them in a compact thumb-friendly composition with ornate dark-metal frames and clear cooldown/disabled states.
5. **Location label:** integrated near the bottom edge of the arena/control boundary, without obscuring controls or the combat floor.

Percentages and exact sizing must be tuned against the real mobile viewport after the first implementation; do not hard-code a desktop layout.

### Layer model

Keep independently addressable layers:

- arena background image;
- optional subtle atmosphere layer (mist/light) only if performance allows;
- ground/shadow plane;
- player layered avatar;
- selected enemy sprite;
- combat VFX and damage/status feedback;
- player/enemy health and intent indicators;
- HUD and controls.

Do not bake characters, text, health bars, icons or buttons into the background image. The environment asset must remain reusable across different enemies and player equipment.

## Integration constraints

- Preserve all current combat IDs and event targets used by combat logic, including `#combat-slots`, `#player-combat-slot`, `#player-avatar`, the player equipment layer IDs, `#player-health-fill`, `#player-health-text`, `#vs-symbol` (it may be visually suppressed, but don't remove it until all references are audited), `#explore-options`, and enemy slot IDs/classes.
- Preserve `startCombat()`, enemy attack timelines, Perfect Block/timed block, Critical State, stamina, cooldowns, status effects, damage calculations, flee/pause behavior, save/recovery behavior and rewards.
- Do not move or recreate live combat nodes until all references to their DOM parents, IDs and event listeners have been checked.
- Prefer a dedicated arena wrapper and scoped prototype stylesheet. Avoid broad global CSS changes.
- Avoid changing gameplay scripts merely to achieve visual positioning.
- Keep Story mode as the acceptance mode. Do not modify Sandbox.
- Test in mobile Chrome/local HTTP server; an Android APK build is not an acceptance requirement.
- Optimize new art for low-end Android memory and decoding cost. Avoid large continuously animated filters or expensive full-screen effects.
- New assets must be registered through the existing asset pipeline or be deliberately documented as local static prototype assets. Do not assume a new image will resolve automatically.

## Implementation sequence

1. **Finish DOM/CSS dependency audit.** Trace all selectors, DOM-parent assumptions, transforms and combat animation targets. Confirm which CSS loading function actually runs at startup.
2. **Choose and verify the background delivery path.** The image asset host is a separate repository from `origin-enhanced-edition`; do not silently publish to it. For local prototype testing, decide whether to use a documented local asset path or a temporary asset-host update after explicit approval.
3. **Add a non-destructive arena presentation layer.** Prefer styling the existing `#combat-slots` and its descendants first. Do not move `#player-combat-slot`, the selected `.explore-slot`, enemy sprite, or their health/status/effect nodes until every parent-dependent consumer has been audited.
4. **Add the portrait arena layout.** Scope all visual rules to the battle view. Suppress the old VS graphic visually only after confirming no logic depends on it.
5. **Integrate the clean forest background as a separate reusable asset.** Keep characters, HUD, controls and effects out of the image.
6. **Scale and position combatants.** Reuse the current layered player equipment and enemy sprite rendering. Validate hit/attack/dodge/windup/death animations at the new scale; note that the current player entrance animation applies transforms to the slot itself.
7. **Restyle health bars, HUD and controls.** Preserve values, selectors, handlers, hit targets, cooldown/status feedback and the existing thumb-friendly controls.
8. **Run regression checks and user device test.** Check ordinary combat, each combat style, Critical State, pause/flee, status effects, potions, skills, enemy death, victory/defeat and view cleanup. Compare visual output at the user's portrait viewport.

## Acceptance criteria

- The result is portrait-first and visually close to the approved reference.
- The forest background fills the arena without looking like a small card or repeated tile.
- Player and enemy clearly share one physical scene and are large enough to read on a phone.
- Player equipment layers remain visible and update when equipment changes.
- Existing combat actions, timing and state transitions behave exactly as before.
- HUD text and controls remain legible and tappable at the target viewport.
- No new console errors, missing assets, stale nodes or noticeable frame drops on the user's test device.
- The prototype is accepted by the user before this visual system is generalized to other locations or screens.

## Explicit non-goals for this first prototype

- Rewriting the combat engine.
- Changing combat balance, timing, damage, cooldowns or progression.
- Replacing all enemies, player layers, skill icons or the entire asset library.
- Redesigning exploration, inventory, skills, menu or other screens yet.
- Publishing/deploying new assets to the external asset repository without a separate, explicit deployment decision.


## Follow-up audit findings (HEAD b9a77a1)

- The selected enemy is not a detached battle actor: it remains a selected exploration slot. `startCombat(i)` stores that slot in `enemy.dom.slot`, adds `.enemy-content` to the `#enemy-slot-i` image, and later calls `renderOptions()` and `renderPlayerCombatSlot(enemy)`. The first prototype should therefore change the visual presentation without relocating these nodes.
- The player entrance animation uses `#player-combat-slot.fade-in` and transforms the slot from offscreen to its combat position. Scaling the slot itself can conflict with this transform; the player avatar layer should be scaled/positioned separately where possible.
- The enemy sprite receives inline width/height of 80 × 120 px in `battle.js`; CSS-only width changes may be overridden by inline dimensions unless targeted deliberately.
- The active CSS loader was confirmed in `www/js/app.js`: `loadLiveRuntime()` awaits `liveCssLoadPath()` and `liveJsLoadPath()` in parallel. `liveCssLoadPath()` in `www/js/menu.js` loads the stylesheets through `assetManager.loadPatchedCss()`.
- Image assets are resolved separately from local code files. In local browser testing, JS/CSS paths resolve to the current checkout, while ordinary images use the external asset host unless cached or offline. Do not assume a generated background placed in this repo will load in online mode.

## Current work state

- A portrait forest/ruined-fortress background has been generated (864 × 1821 PNG, approximately 3.5 MB) as a clean environment plate with no characters or UI. It has not yet been committed or wired into the game because the runtime normally resolves image assets from the separate `Poul12.github.io/rpglooter-assets` repository; do not silently publish there.
- The user tested the first arena layout and reported that it changed only the combat-slot area, made the selected slots misaligned, and clipped upper status indicators. This is not the desired composition. Treat that first implementation as rejected; do not extend its slot-positioning rules.
- Replaced `www/live/css/combat-arena-prototype.css` with a full playable-screen atmosphere layer. The background is attached to `#game-layer` whenever `#battle-view` exists, not to `#combat-slots`; the existing top stat strip, combat HUD/orbs, and EXP/mastery bar receive transitional translucent surfaces so the environment can visually continue behind them. The bottom `.bottom-menu` is deliberately not restyled and remains outside the environment's intended visual area. All combat slot positions, player entrance transforms, selected enemy DOM and combat animation targets are left to the existing CSS/JS.
- This current pass uses CSS gradients only. The generated forest image is still not wired because it requires a deliberate asset-delivery path. This is not yet the final visual redesign or a final HUD treatment.
- Added `live/css/combat-arena-prototype.css` to `liveCssLoadPath()` in `www/js/menu.js`; verified that `loadLiveRuntime()` in `www/js/app.js` invokes that loader. The stylesheet is loaded after `battle.css` so its scoped rules take precedence.
- Changes committed to `feature/save-import-restore`: `39907be` (scoped arena stylesheet) and `7923b14` (load stylesheet).
- This is an initial layout skeleton, not the approved final art direction yet: it still needs the generated background asset delivery, combatant scale/placement tuning, HUD/control redesign, and real-device validation.


## User direction update — full playable screen

The user's reference screenshots distinguish exploration (four random location slots) from combat (player and selected enemy face each other). The environment background must span the complete playable scene from behind the upper resource/stat strip and the HP/stamina orb HUD through the potion/skill controls, stopping before the fixed bottom navigation menu. The whole HUD is intended for a later visual redesign; the current translucent top surfaces are only a temporary integration check.

The first combat-only prototype was rejected by the user: it affected only the explore-options area, made the slots misalign and clipped status indicators. The current CSS intentionally removes those positioning overrides and instead establishes the background on `#game-layer`, which contains the fixed stats bar, orb HUD, EXP/mastery bar, app view and bottom menu. The bottom menu itself is left untouched.

Current implementation commit: `8881bd39661d57f66462e150950fb5b99843c9e7`.

Next implementation steps:
1. Have the user inspect the new full-screen atmosphere in both exploration and combat. Confirm that the background is visible continuously behind the HUD and view, while bottom navigation remains visually separate.
2. If the coverage is correct, replace the temporary gradients with the approved portrait forest environment image after confirming the asset delivery destination. Do not write to the separate asset repository without explicit permission.
3. Design and implement the new HUD as a separate phase: top resources/stats, HP and stamina orbs, EXP/mastery, combat status indicators, skills/actions and potions. Preserve existing IDs, event delegation, and state updates while changing presentation.
4. Only after the scene composition is approved, tune exploration slots and combatant scale/placement. Do not conflate exploration's four-slot row with the selected enemy's combat presentation.


## Rivenfell artwork integration — 2026-12-05

- The user confirmed that `img/backgrounds/rivenfell-forest-scene.png` is present in `Poul12/rpglooter-assets` on `gh-pages` and authorized using it in Origin Enhanced Edition.
- Verified the asset repository tree contains the PNG at that exact path (3,562,067 bytes). The manifest already contains it with hash `073e5e7301b72f4dc0a2c9c7e12a586c`; the local PNG's MD5 was independently computed and matches. No asset repository files or manifest entries were changed.
- `www/js/app.js` now calls `preloadLocationSceneAsset()` before loading the live CSS/JS runtime. It uses the existing `setCssAssetVar` / AssetManager pipeline to decode and set `--location-scene-bg`. Failure is caught and logged so a missing/offline image does not block game startup.
- `www/live/css/combat-arena-prototype.css` now uses `var(--location-scene-bg, none)` as the full-screen `#game-layer` background, with a restrained dark overlay for legibility and the existing gradient atmosphere as fallback. It does not change slot geometry or combat behavior. The fixed bottom navigation remains outside the background layer's intended visible coverage as before.
- Implementation commits: app loader `32b95020cff3a933628042ca6ee6c77e2af82c1d`; scene CSS `03ab3c79f41c515172741dcc97a0dc77f9c0d9a8`.
- Next: user should hard-refresh the local Story build and inspect the background in both exploration and combat. Verify that the forest image loads, covers the playable scene behind the HUD, and that the bottom navigation remains separate. No on-device visual test has been performed by the assistant.


## Browser asset-cache failure — 2026-12-05

- User reported the launcher error `Problem with data files save` while entering Story after the Rivenfell artwork was added.
- The supplied diagnostics confirmed that the Story save loaded successfully and the remote asset manifest loaded successfully (709 entries). The failure occurred while downloading the single new PNG and calling `AssetManager.saveFile()` -> `Filesystem.writeFile()`. The browser local-test environment has no Capacitor Filesystem plugin; this is a browser asset-cache incompatibility, not a corrupted `save_story`.
- In `www/js/asset-manager.js`, after loading the remote manifest, AssetManager now checks for the Capacitor Filesystem plugin. If unavailable, it switches to remote asset URLs and returns `online_remote` without attempting local cache writes or cleanup. Native Capacitor builds with Filesystem present retain the existing cache/sync behavior.
- Fix commit: `141a1ffe0125326894ac022a55131930c0c339fc`.
- Static verification confirmed the guard is after successful remote manifest loading and before the update/sync/write path; the existing Rivenfell preloader and CSS variable remain wired. The assistant has not run the app on the user's device.
- Next: refresh the local browser Story build and retry Continue. If the launcher opens, verify that the forest scene image appears; then export a fresh diagnostics report only if another error occurs. No save data should be deleted or reset for this fix.

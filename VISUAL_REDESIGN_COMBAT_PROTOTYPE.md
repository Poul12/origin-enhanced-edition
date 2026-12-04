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
Inspected HEAD: `43a343ae3afb58d0c3ed082b2a7234ac193a1424`

Relevant implementation:

- `www/live/js/views/battleView.js` builds the battle view template and owns `renderBattleView()`, `initBattleView()` and `destroyBattleView()`.
- `www/walka.html` is the older/static battle markup; the live runtime currently builds the actual battle view from `battleView.js`.
- `www/live/js/combat.js` starts encounters and renders the player combat avatar. `renderPlayerAvatar()` composes the player from equipment layers.
- `www/live/js/battle.js` renders exploration slots and enemies. The selected enemy remains inside `#explore-options` during combat.
- `www/live/css/battle.css` styles the current slot-based presentation and combat animations.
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

1. **Finish DOM/CSS dependency audit.** Trace every combat node used by combat, animation, HUD and cleanup code. Identify stylesheet loading and asset preloading.
2. **Add a non-destructive arena wrapper.** Keep current IDs and controls intact; initially use the current player/enemy sprites and existing combat behavior.
3. **Add the portrait arena layout.** Scope all visual rules to the new wrapper and the combat view. Hide the old VS treatment visually only after confirming no logic depends on it.
4. **Add the forest environment asset.** Use a clean background with no characters/UI; register it in the chosen asset pipeline. Keep it separate from player/enemy sprites.
5. **Scale and position combatants.** Reuse the current layered player equipment and enemy sprite rendering. Validate hit/attack/dodge/windup/death animations at the new scale.
6. **Restyle health bars, HUD and controls.** Preserve values, selectors, handlers and cooldown/status feedback.
7. **Run regression checks and user device test.** Check ordinary combat, each combat style, Critical State, pause/flee, status effects, potions, skills, enemy death, victory/defeat and view cleanup. Compare visual output at the user's portrait viewport.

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

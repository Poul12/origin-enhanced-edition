
// === FLEE CONFIG ===
const FLEE_CFG = {
  BASE_CHANCE: 1,        // bazowa szansa 0.55
  LVL_DIFF_BONUS: 0.05,     // +5% za każdy poziom przewagi gracza
  LVL_DIFF_PENALTY: 0.05,   // -5% za każdy poziom przewagi wroga
  MIN_CHANCE: 0.15,         // dolne ograniczenie
  MAX_CHANCE: 0.90,         // górne ograniczenie
  GOLD_LOSS_ON_SUCCESS: 0.10, // -10% złota gdy ucieczka się uda
  GOLD_LOSS_ON_FAIL: 0.05,    // -5% złota gdy się nie uda
  FATIGUE_SEC: 5,           // “zmęczenie” po udanej ucieczce (blokuje skille)
  REENGAGE_LOCK_SEC: 5,     // wróg „nieaktywny” chwilę po ucieczce
  FAIL_EXTRA_HIT: true,     // przy nieudanej ucieczce wróg od razu atakuje
  PITY_BONUS: 0.08          // +8% za każdy fail
};

const STAMINA_COST = {
  TIMED_BLOCK: 15,
  DEFENSIVE_BLOCK: 8,
  DODGE: 25
};

const CRITICAL_FINISHER_TIME = 2300;

const DEFENSIVE_HP_REGEN_PERCENT_PER_SEC = 0.8;
const DEFENSIVE_POTION_EFFECT_MULTIPLIER = 1.4;
const DEFENSIVE_GUARD_STACK_INTERVAL = 1.2; // sek
const DEFENSIVE_GUARD_STACK_MAX = 3;

const ACTION_BUTTON_SELECTORS = [
  "#attack-button",
  "#attack-left",
  "button.skill-button",
  //".potion-slot",
  //".potions-grid",
  ".potions-section"
];

// ——— COMBAT ———

let isBlocking = false;
let blockDrainInterval = null;

let isOnCooldown = false;
let enemyContent;

let isExploring = false;


function initCombatState() {
  const stats = gameState.combat.stats;
  const player = calculatePlayerStats(gameState.char);
  
  stats.hp = player.maxHp;
  stats.dmg = player.dmg;
  stats.def = player.def;

 // console.error(`combatState.dmg in init`, stats.dmg);
}

function updatePlayerHp(newHp) {
  const char = gameState.char;

  const clampedHp = Math.max(0, Math.min(newHp, char.maxHp));

  char.hp = clampedHp;
 }

let currentBuff = { dmg: 0, def: 0 };

function updatePlayerDmg(newDmg, isBuff = false) {
   
  if (isBuff) {
    currentBuff.dmg = newDmg; 
  } else {
    gameState.char.dmg = newDmg;
    saveGame();
  }
  
  renderStats();
}

function updatePlayerDef(newDef, isBuff = false) {
    
  if (isBuff) {
    currentBuff.def = newDef; 
  } else {
    gameState.char.def = newDef;
    saveGame(); 
  }
  
  renderStats();
}


function updateEnemyHealthBar(enemy, i) {
  //console.log("start update enemy health bar", i);
  if (i === null) return;
  
  const slot = document.querySelectorAll('.explore-slot')[i];
  //const percent = (currentHp / maxHp) * 100;

  //console.log("before percent update enemy health bar", enemy.currentHp, enemy.maxHp);

  const percent = Math.max(0, Math.min(100, (enemy.currentHp / enemy.maxHp) * 100));
  
  const fill = slot.querySelector('.enemy-health-fill');
  const text = slot.querySelector('.enemy-health-text');
  
  //console.log("after percent and fill update enemy health bar", percent);
  
  /*const dom = enemy.dom;
  if(dom?.healthFill) enemy.dom.healthFill.style.transform = `scaleX(${percent / 100})`;
  if(dom?.healthText) enemy.dom.healthText.textContent = `${formatNumber(enemy.currentHp)}/${formatNumber(enemy.maxHp)}`;
  
  console.log("dom.healthFill, dom.healthText", dom.healthFill, dom.healthText.textContent, percent)*/
  
  //if (fill) fill.style.width = `${percent}%`;
  if (fill) fill.style.transform = `scaleX(${percent / 100})`;
  if (text) text.textContent = `${formatNumber(enemy.currentHp)}/${formatNumber(enemy.maxHp)}`;
}

function enterCombat() {
  const char = gameState.char;
    
  char.inCombat = true;
  char.lastRegenTs = Date.now();
  char.regenAllowedAt = 0;
  gameState.resources.staminaState.inCombat = true;
}

function hideOtherNonCombatElements(enemy) {
  const world = gameState.world;
  const progressBar = document.getElementById("progress-container");
  const arrows = document.querySelector(".arrows-center");
  const questBtn = document.getElementById("quest-button");
  const storeBtn = document.getElementById("store-button");
  const stats = document.querySelector(".enemy-stat-group");
  const enemyInfo = document.querySelector(".enemy-info");
  const testBtn = document.getElementById("test-holder");

  if(enemy.type === `mini_boss`) {
    enemyInfo.style.opacity = `0`;
  }
  
  //stats.style.opacity = `0`;
  progressBar.style.opacity = `0`;
  arrows.style.opacity = `0`;
  testBtn.style.opacity = `0`;

  if(world.mode === `story`) {
    questBtn.style.opacity = `0`;
  } else {
    storeBtn.style.opacity = `0`;
  }
}

async function startCombat(i) {
  const world = gameState.world;
  const combat = gameState.combat;
  const char = gameState.char;
  const perfectBar = document.querySelector(".perfect-block-bar");
  const bar = document.getElementById("poise-mode");
  const expBar = document.getElementById("exp-bar-container");
  const style = getCurrentWeaponStyle();
  const selectedOpt = world.exploreOptions[i];
  if (!selectedOpt || isEnemyReengageLocked(selectedOpt.enemyData)) return;

  expBar.classList.add("hud-mastery-mode");
  expBar.dataset.discipline = style || "unknown";
  const masteryStyleApplied = setMasteryStyle(style);
  if (masteryStyleApplied) {
    showMasteryTitle(style);
  } else {
    console.warn("[HUD mastery] Could not identify the active discipline:", style);
  }
  
  //window.scrollTo(0, 0);
   
 // console.log(`block mode`, combat.playerBlock.mode);
  
  const eq = gameState.char?.equipment || {};
  const weapon = eq[`weapon`];

  if(weapon?.baseName === `hammer`) {
    //perfectBar.classList.add("mode-poise");
    //perfectBar.classList.remove("mode-timing");
    bar.classList.remove("hidden");
    combat.activeRingMode = "poise";
  }else {
    combat.activeRingMode = ``;
  }

  // Keep the viewport fixed throughout the scene transition. The previous
  // focusOnAttackDialogBox() call scrolled the document after the FLIP started,
  // making both characters appear to jump vertically.
  const transitionScrollX = window.scrollX;
  const transitionScrollY = window.scrollY;
  const restoreTransitionViewport = () => {
    if (window.scrollX !== transitionScrollX || window.scrollY !== transitionScrollY) {
      window.scrollTo({ left: transitionScrollX, top: transitionScrollY, behavior: "instant" });
    }
  };
  const viewportGuard = () => restoreTransitionViewport();
  window.addEventListener("scroll", viewportGuard, { passive: true });

  // Hold the document scroll position from before the first layout change.
  // Locking only after the duel transition lets mobile scroll anchoring move
  // the whole scene during the initial FLIP frame.
  lockCombatScroll();

  // Fade the current exploration HUD away before switching the shared
  // combat footer and layout. The staged slot transition starts after this.
  if (typeof fadeCombatHudOut === "function") await fadeCombatHudOut(420);

  world.selectedSlotIndex = i;
  world.inCombat = true;
  renderCombat(true);
  restoreTransitionViewport();
  world.exploreOptions[i].isAttacked = true;
  const enemy = world.exploreOptions[world.selectedSlotIndex].enemyData;
  if (typeof resetEnemyAI === "function") resetEnemyAI(enemy);
  //console.log("enemy ", enemy.name);
  setMenuDisabled(true); // zablokuj menu
  
  if(enemy?.skills) {
    enemy.skillState = enemy?.skills.map(skill => ({
      id: skill.id,
      level: skill.level ?? 1,
      expiresAt: 0
    }));
  }
  
  resetSlotActionButton(i);
  
  //focusOnAttackDialogBox();
  
  combat.flags.isCritical = false;
  
  combat.stats.combo = 0;
  
  enterCombat();
  
  initCombatState();
  
  playSound(`open`, 0.4);

  const enSlot = document.querySelectorAll('.explore-slot')[i];
  enemy.dom = {
    slot: enSlot,
    healthBar: enSlot.querySelector('.enemy-health-bar'),
    healthFill: enSlot.querySelector('.enemy-health-fill'),
    healthText: enSlot.querySelector('.enemy-health-text'),
    cooldownFill: document.getElementById(`enemy-cooldown-fill-${i}`)
  }
  
  const playerSlot = document.getElementById('player-combat-slot');
  char.dom = {
    slot: playerSlot,
  };
  
  /*if(combat.flags.isLowHp && ) {
    combat.lowHpBonus.lowHpDmgActive = true;
  }*/
  
  
  const cost = getEnergyCostForSlot(world.exploreOptions[i].type);
  const multiplier = getEnergyCombatMultiplier(cost);
  
  //console.error(`cost i multiplier in start combat`, cost, multiplier, energyState.current);
  
  if(gameState.resources.energyState.current >= cost) {
    combat.stats.energyFatigueStack = 1;
    //saveState();
  }
  
  const energyState = gameState.resources.energyState;
  combat.interruptedCombatEnergyRefund = energyState.noEnergyUse
    ? 0
    : Math.min(energyState.current, cost);

  spendEnergy(world.exploreOptions[i].type);
  
  if(multiplier < 1) {
    combat.flags.isDebuff = true;
    combat.flags.previewStats = true;
    //combatState.energyMultiplier = multiplier;
    const hpPercent = getHpPercentFromChar();
    //console.error(`hpPercent in start combat `, hpPercent);
    //console.error(`debuff stats multiplier in start combat `, multiplier);
    //playSound(`player-exhausted`, 0.38);
    applyEnergyDebuff(multiplier);
    applyEnergyFatigue();
    applyPercentToChar(hpPercent);
    renderStats();
    getDebuffPercentHp();
  }
  
  // 🔒 twarda blokada regeneracji
  if (enemy.regen) {
    enemy.regen = null;
  }
  
  const enemySlot = document.getElementById(`enemy-slot-${i}`);
  enemyContent = document.createElement("div");
  enemyContent.className = "enemy-content";
  enemySlot.appendChild(enemyContent);
  //enemy.enemyContent = enemyContent;
  
  const enemySlotGlow = document.querySelector(`.explore-slot[data-index='${i}']`);

  enemySlotGlow.classList.remove("enemy-glow", "enemy-glow-normal");
  if(enemy?.type === "elite") {
    enemySlotGlow.classList.remove("enemy-glow", "enemy-glow-elite");
  }
  
 // startEnemyAttackTimeline(enemy, i);
  
  if (i < 0 || i >= world.exploreOptions.length) {
   // console.warn(`Nieprawidłowy index: ${i}`);
    return;
  }
  
  const attackBtn = document.getElementById(`slot-attack-button-${i}`);
  attackBtn.classList.add("hidden");
  
  isExploring = false;
  stopEnemyUiRegenTick();
  
  hideOtherNonCombatElements(enemy);

  // Stage one: fade the non-selected enemies out in their exploration positions.
  const leavingSlots = Array.from(document.querySelectorAll(".explore-slot"))
    .filter((slot) => Number(slot.dataset.index) !== i);
  const leavingAnimations = leavingSlots.map((slot) => {
    if (typeof slot.animate !== "function") {
      slot.classList.add("faded");
      return Promise.resolve();
    }
    const animation = slot.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: 760, easing: "ease-in-out", fill: "forwards" }
    );
    return animation.finished.catch(() => {});
  });

  await Promise.all(leavingAnimations);

  renderOptions();
  renderPlayerCombatSlot(enemy);

  // Match the longer, single-pass character transition before combat begins.
  await wait(1650);
  restoreTransitionViewport();
  window.removeEventListener("scroll", viewportGuard);
  
  // VS overlay removed from the duel presentation.
  
  gameState.combat.isStart = true;
  
  //renderPlayerCombatSlot();
  
  //animateEnemyStatsToCombat();
  startEnemyAttackTimeline(enemy, i);
  
 // animateEnemyStatsToCombat();
  //applyEnemyRegen(enemy);
  //renderCombat();
  lockCombatScroll();
  //renderOptions();
  lockOtherActions(i);
  focusOnAttackDialogBox({ scroll: false });
  hideNavigateButtons();
  saveGame();
}

function renderPlayerCombatSlot(enemy){
    const slot = document.getElementById("player-combat-slot");

    if(!gameState.world.inCombat){
      return;
    }
  
    slot.classList.remove("fade-out");
    slot.classList.remove("boss-fight");

    // wymuszenie restartu animacji
    void slot.offsetWidth;

    slot.classList.add("fade-in");
    
    if(enemy.type === `mini_boss`) {
      slot.classList.add("boss-fight");
    }
  
    const bg = document.getElementById("player-slot-bg");

    setResolvedCombatImage(
      bg,
      `img/backgrounds/${backgroundMap[gameState.world.currentLocation]}`
    );
    bg.style.marginTop = "15px";
  
    //const playerBody = document.getElementById("player-body");
    //playerBody.src = assetManager.getResolvedAsset("img/avatar/avatar-body.png");
     
    /*const playerShadow = document.getElementById("player-shadow");
    playerShadow.className = "enemy-shadow";*/
    
    const playerFrame = document.getElementById("player-frame");

    playerFrame.alt = `Player Frame`;
    setResolvedCombatImage(playerFrame, "img/frames/explore-frame.png");
  
    renderPlayerHealth();
    //renderPlayerCooldown();
  
    renderPlayerAvatar();

    // Keep the player shadow as a sibling; combat-animations.js mirrors
    // the avatar's movement on the shadow without applying transforms twice.
}

function setResolvedCombatImage(img, path) {
  if (!img) return false;
  const resolvedUrl = path ? assetManager.getResolvedAsset(path) : null;
  if (!resolvedUrl) {
    img.removeAttribute("src");
    return false;
  }
  img.src = resolvedUrl;
  return true;
}

function renderPlayerAvatar() {
  const eq = gameState.char?.equipment || {};

  const weapon = eq.weapon;
  const helmet = eq.helmet;
  const armor = eq.armor;
  const gloves = eq.gloves;
  const boots = eq.boots;
  const pants = eq.pants;
  const shoulder = eq.shoulder;
  const bracer = eq.bracers;
  const shield = eq.shield;
  
  const is2H = weapon?.twoHanded;
  
  const basePath = `img/avatar/`;
  const bodyFile = is2H
    ? "body-for-2h.png"
    : "body-for-1h.png";
  
  // Combat avatar layers use the base equipment appearance, not the
  // rarity-specific inventory icon (legendary items have img/items/ assets).
  const armorAvatarSprite = getAvatarLayerSprite(armor) || "chestplate.png";
  const armorType = armorAvatarSprite.replace(/\.png$/i, "");
  
  const handsFile =
    `hands-for-${is2H ? "2h" : "1h"}-${armorType}.png`;
  
  const playerBody = document.getElementById("player-body");
  const playerHead = document.getElementById("player-head");
  const playerHands = document.getElementById("player-hands");

  // Create the missing contact shadow inside the animated avatar wrapper.
  // This guarantees it follows the exact same transform as the character.
  const playerAvatar = document.getElementById("player-avatar");
  if (playerAvatar && !playerAvatar.querySelector("#player-shadow")) {
    const playerShadow = document.createElement("div");
    playerShadow.id = "player-shadow";
    playerShadow.className = "player-shadow";
    playerAvatar.insertBefore(playerShadow, playerAvatar.firstChild);
  }

  setResolvedCombatImage(playerBody, basePath + bodyFile);
  setResolvedCombatImage(playerHead, "img/avatar/head.png");
  setResolvedCombatImage(playerHands, basePath + handsFile);

  playerHead.style.display = helmet ? "none" : "";

  
  renderLayer("player-helmet", helmet);
  renderLayer("player-armor", armor);
  renderLayer("player-boots", boots);
  renderLayer("player-pants", pants);
  renderLayer("player-gloves", gloves);
  renderLayer("player-bracer", bracer);
  renderLayer("player-shoulder", shoulder);
  renderLayer("player-weapon", weapon);
  renderLayer("player-shield", shield);
  
}

function getAvatarLayerSprite(item) {
  if (!item) return null;

  // baseName is the equipment subtype (e.g. plate_armor); assignSprite()
  // maps it to the shared avatar layer (e.g. plate-armor.png).
  const baseName = item.baseName || item.nameData?.base;
  if (baseName && typeof assignSprite === "function") {
    return assignSprite(baseName);
  }

  // Compatibility fallback for older non-legendary saves.
  if (item.klasa !== "legendary" && item.sprite) {
    return item.sprite;
  }

  return null;
}

function renderLayer(id, item){
  const img = document.getElementById(id);
  if (!img) return;

  if (!item) {
    img.style.display = "none";
    return;
  }

  const avatarSprite = getAvatarLayerSprite(item);
  const resolvedUrl = avatarSprite
    ? assetManager.getResolvedAsset(`img/avatar/${avatarSprite}`)
    : null;

  // Never assign an unresolved asset (which becomes a request to /undefined).
  if (!resolvedUrl) {
    img.removeAttribute("src");
    img.style.display = "none";
    return;
  }

  img.style.display = "";
  img.src = resolvedUrl;
}


function vsSymbolAnimationShow() {
    const vsSymbol = document.getElementById("vs-symbol");

    setResolvedCombatImage(vsSymbol, "img/exploring-slots/vs-symbol-combat.png");
  
    //vsSymbol.classList.remove("vs-enter");
    void vsSymbol.offsetWidth;
    vsSymbol.classList.add("vs-enter");
}

function renderPlayerHealth(){

    const char = gameState.char;

    const percent = char.hp / char.maxHp * 100;

    document.getElementById("player-health-fill").style.width =
        percent + "%";

    document.getElementById("player-health-text").innerText =
        `${formatNumber(char.hp)}/${formatNumber(char.maxHp)}`;
}

function vsSymbolAnimationHide() {
    const vsSymbol = document.getElementById("vs-symbol");

    vsSymbol.classList.remove("vs-enter");
}

function hidePlayerAvatar() {
    const slot = document.getElementById("player-combat-slot");
  
    //slot.classList.add("hidden");
    //slot.style.opacity = `0`;
    //slot.classList.remove("fade-in");
  
    /*requestAnimationFrame(() => {
      slot.classList.add("fade-out");
    });*/
  
    void slot.offsetWidth;
    slot.classList.add("fade-out");
  
   /* requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        //slot.classList.add("fade-out");
        //slot.style.transform = "translateX(-150px) scale(1.14)";
      });
    });*/
}

function playerHasShieldEquipped() {
  const eq = gameState.char?.equipment || {};
  const shield = eq[`shield`];
  
  if(shield){
    return true;
  }
  
  return false;
}

function animateEnemyStatsToCombat() {
  const stats = document.querySelector(".enemy-stat-group");
  const enemyInfo = document.querySelector(".enemy-info");

  if (!stats) return;
  
  requestAnimationFrame(() => {
    stats.classList.add("combat-layout");
    enemyInfo.classList.add("enemy-name-combat");
    
    enemyInfo.style.opacity = `1`;
    stats.style.opacity = `1`;
  });
}

function restoreEnemyStatsLayout() {
  const stats = document.querySelector(".enemy-stat-group");
  const enemyInfo = document.querySelector(".enemy-info");

  if (!stats) return;
  
  stats.classList.remove("combat-layout");
  
  enemyInfo.classList.remove("enemy-name-combat");

  stats.style.opacity = `1`;
}

function renderCombatPotionButton() {
  const potions = Array.isArray(gameState.resources.potions)
    ? gameState.resources.potions
    : [];
  const firstIndex = potions.findIndex(Boolean);
  const potionCount = potions.reduce((total, potion) => {
    if (!potion) return total;
    const quantity = Number(potion.quantity);
    return total + (Number.isFinite(quantity) && quantity > 0 ? quantity : 1);
  }, 0);
  const hasPotion = firstIndex >= 0;
  const imagePath = hasPotion
    ? "img/items/medium-heal-potion.png"
    : "img/items/medium-empty-potion.png";
  const imageUrl = assetManager.getResolvedAsset(imagePath);
  const imageMarkup = imageUrl
    ? `<img src="${imageUrl}" alt="Mikstura" />`
    : "";
  const potion = hasPotion ? potions[firstIndex] : null;
  const title = hasPotion ? (potion.id || "heal_potion") : "Brak mikstury";
  const action = hasPotion ? `onclick="usePotion(${firstIndex})"` : "disabled";

  return `
    <button
      type="button"
      class="potion-slot ${hasPotion ? "potion-full rare-slot" : "potion-empty common-slot"} combat-primary-potion combat-potion-button"
      data-potion="${hasPotion ? firstIndex : ""}"
      title="${title}"
      aria-label="Mikstury: ${potionCount}"
      ${action}
    >
      ${assetManager.getResolvedAsset("img/frames/round-icon-frame.png")
        ? `<img class="round-control-frame utility-control-frame" src="${assetManager.getResolvedAsset("img/frames/round-icon-frame.png")}" alt="" aria-hidden="true" />`
        : ""}
      ${imageMarkup}
      <span class="combat-potion-count">${potionCount}</span>
    </button>
  `;
}

function restoreCombatFooterToExploration() {
  const dlg = document.getElementById("attack-dialog-box");
  const battleView = document.getElementById("battle-view");
  const footerRow = document.querySelector("#attack-dialog-box > .combat-bottom-row");
  if (!dlg || !battleView || !footerRow) return;

  const titleSlot = footerRow.querySelector(".combat-location-title-slot");
  const locationTitle = document.querySelector(".location-name-container");
  const progressContainer = battleView.querySelector("#progress-container");

  const flowPlaceholder = document.getElementById("combat-location-flow-placeholder");
  if (locationTitle && titleSlot?.contains(locationTitle)) {
    if (flowPlaceholder?.parentNode) {
      // The placeholder preserved the title's original flow height during
      // combat. Replace it instead of inserting a second title above it;
      // leaving both nodes in flow adds the title height twice and shifts
      // the entire exploration scene downward after every completed duel.
      flowPlaceholder.replaceWith(locationTitle);
    } else if (progressContainer) {
      battleView.insertBefore(locationTitle, progressContainer);
    } else {
      battleView.appendChild(locationTitle);
    }
  } else if (flowPlaceholder?.parentNode) {
    // Never leave a stale spacer behind if the title was already restored
    // through another route.
    flowPlaceholder.remove();
  }
  // Keep the footer inside #attack-dialog-box with the action buttons and skills.
  // It must participate in the same scrolling/layout context, not overlay the battle HUD.
  battleView.classList.remove("combat-layout-active");
}

function setCombatActionRarity(button, item, disabled = false) {
  if (!button) return;

  const rarities = ["common", "rare", "unique", "epic", "legendary", "set", "special"];
  button.classList.remove(
    "shield-disabled",
    ...rarities,
    ...rarities.map(rarity => `rarity-${rarity}`)
  );

  if (disabled) {
    button.classList.add("shield-disabled", "rarity-common");
    return;
  }

  // Item data may use display labels (e.g. "Rare") or slot-style keys.
  // Normalize both forms so the combat control always receives its real item tier.
  const rawRarity = item?.klasa ?? item?.rarity ?? item?.class ?? "common";
  const normalizedRarity = String(rawRarity).trim().toLowerCase()
    .replace(/[_\s]+/g, "-")
    .replace(/-slot$/, "");
  const rarityAliases = {
    normal: "common",
    magic: "rare",
    uncommon: "rare",
    set: "set"
  };
  const candidate = rarityAliases[normalizedRarity] || normalizedRarity;
  const rarity = rarities.includes(candidate) ? candidate : "common";
  button.classList.add(`rarity-${rarity}`);
}

function renderCombat(renderPotion = false) {
  const dlg = document.getElementById("attack-dialog-box");
  const player = getPlayerStats();
  const eq = gameState.char?.equipment || {};
  const shield = eq[`shield`];
  const weapon = eq[`weapon`];
  
  let shieldSprite = `img/icons/left-hand-placeholder.png`;
  let weaponSprite = `img/icons/right-hand-placeholder.png`;
  
  if(weapon){
    weaponSprite = `img/items/` + weapon.sprite;
  }
  
  if(playerHasShieldEquipped()) {
    shieldSprite = `img/items/` + shield.sprite;
  }
  
  if(weapon?.twoHanded) {
    shieldSprite = `img/items/` + weapon.sprite;
    gameState.combat.playerBlock.mode = null;
    //shieldIcon.classList.add(`shield-disabled`);
  }
 
  //console.error(`shieldSprite`, shieldSprite);
  //console.error(`weaponSprite`, weaponSprite);
  
  const shieldUrl = assetManager.getResolvedAsset(shieldSprite);
  const weaponUrl = assetManager.getResolvedAsset(weaponSprite);
  const roundFrameUrl = assetManager.getResolvedAsset("img/frames/round-icon-frame.png");
  
    // 🧱 Layout główny renderowany tylko raz
  if (!dlg.dataset.initialized) {
    dlg.innerHTML = `
      <div id="combat-enemy-section"></div>

      <div id="test-holder">
        <button class="menu-item" type="button" onclick="toggleEnergyTestMode()" id="energy-test-btn" title="Tryb testowy energii">E</button>
      </div>
    
      <div id="focus-holder">
        ${renderFocusSkillButton(player.level)}
      </div>
    
      <div class="attack-row combat-action-row">
        <div class="attack-slot action-slot-left">
          <div class="attack-wrapper left" id="left-hand" data-action="block">
${roundFrameUrl ? `<img class="round-control-frame action-control-frame" src="${roundFrameUrl}" alt="" aria-hidden="true" />` : ""}
            <button class="attack-button" id="attack-left">
${shieldUrl ? `<img class="shield-icon" id="defense-icon" src="${shieldUrl}" alt="Atak Lewa Ręka" />` : ""}
              <span class="block-cooldown-overlay"></span>
              <div class="lock-overlay"></div>
            </button>
          </div>
        </div>

        <div class="combat-skills-grid" aria-label="Umiejętności">
          <div class="skill skill-1">${renderSkillButtons(player.level, 1, 1)}</div>
          <div class="skill skill-2">${renderSkillButtons(player.level, 2, 2)}</div>
          <div class="skill skill-3">${renderSkillButtons(player.level, 3, 3)}</div>
          <div class="skill skill-4">${renderSkillButtons(player.level, 4, 4)}</div>
          <div class="skill skill-5">${renderSkillButtons(player.level, 5, 5)}</div>
          <div class="skill skill-6">${renderSkillButtons(player.level, 6, 6)}</div>
        </div>

        <div class="attack-slot action-slot-right">
          <div class="attack-wrapper right" id="right-hand" data-action="attack">
            <div class="guard-ring hidden" id="guard-ring">
              <svg viewBox="0 0 100 100" class="guard-svg">
                <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="6" />
                <circle class="guard-segment seg-1" cx="50" cy="50" r="46" fill="none" stroke-width="6" transform="rotate(-90 50 50)" />
                <circle class="guard-segment seg-2" cx="50" cy="50" r="46" fill="none" stroke-width="6" transform="rotate(-90 50 50)" />
                <circle class="guard-segment seg-3" cx="50" cy="50" r="46" fill="none" stroke-width="6" transform="rotate(-90 50 50)" />
              </svg>
            </div>
            <img class="round-control-frame action-control-frame" src="${roundFrameUrl}" alt="" aria-hidden="true" />
            <button class="attack-button" id="attack-button">
${weaponUrl ? `<img class="shield-icon" id="attack-icon" src="${weaponUrl}" alt="Atak Prawa Ręka" />` : ""}
              <div class="cooldown-overlay"></div>
              <div class="lock-overlay"></div>
            </button>
          </div>
        </div>
      </div>

      <div id="exploration-action-row" aria-label="Akcja zaznaczonego obiektu">
        <div class="exploration-action-slot center" id="exploration-primary-action"></div>
      </div>

      <div class="combat-bottom-row">
        <div class="potions-section wide common" data-action="potion">
          ${renderCombatPotionButton()}
        </div>
        <div class="combat-location-title-slot"></div>
        <div class="attack-center" id="attack-center-container" data-action="flee"></div>
      </div>
    `;

    dlg.dataset.initialized = "true";
  }

  const battleView = document.getElementById("battle-view");
  const footerRow = document.querySelector("#attack-dialog-box > .combat-bottom-row");
  const potionsSection = footerRow?.querySelector(".potions-section");
  if (!potionsSection) return;
  potionsSection.innerHTML = renderCombatPotionButton();

  // The footer remains a child of #attack-dialog-box, beside the action row.
  // Do not move it to #battle-view: it must scroll with the combat controls.
  const titleSlot = footerRow?.querySelector(".combat-location-title-slot");
  const progressContainer = battleView?.querySelector("#progress-container");
  const locationTitle = document.querySelector(".location-name-container");
  if (gameState.world.inCombat) {
    if (locationTitle && titleSlot && !titleSlot.contains(locationTitle)) {
      // Moving the location plaque into the combat footer used to remove its
      // height from the document flow above #combat-slots. On mobile this
      // shifted the entire scene vertically just as the FLIP transition began.
      // Keep an invisible placeholder at the exact original flow position.
      let flowPlaceholder = document.getElementById("combat-location-flow-placeholder");
      if (!flowPlaceholder && locationTitle.parentNode) {
        const titleRect = locationTitle.getBoundingClientRect();
        const titleStyle = getComputedStyle(locationTitle);
        flowPlaceholder = document.createElement("div");
        flowPlaceholder.id = "combat-location-flow-placeholder";
        flowPlaceholder.setAttribute("aria-hidden", "true");
        flowPlaceholder.style.display = "block";
        flowPlaceholder.style.boxSizing = "border-box";
        flowPlaceholder.style.width = `${titleRect.width}px`;
        flowPlaceholder.style.height = `${titleRect.height}px`;
        flowPlaceholder.style.margin = titleStyle.margin;
        flowPlaceholder.style.visibility = "hidden";
        flowPlaceholder.style.pointerEvents = "none";
        locationTitle.parentNode.insertBefore(flowPlaceholder, locationTitle);
      }
      titleSlot.appendChild(locationTitle);
    }
  } else {
    if (locationTitle && titleSlot?.contains(locationTitle)) {
      const flowPlaceholder = document.getElementById("combat-location-flow-placeholder");
      if (flowPlaceholder?.parentNode) {
        // Replace the placeholder in place so the original document geometry
        // is restored without inserting the plaque into a different flow row.
        flowPlaceholder.replaceWith(locationTitle);
      } else if (progressContainer) {
        battleView.insertBefore(locationTitle, progressContainer);
      } else {
        battleView?.appendChild(locationTitle);
      }
    }
    // Footer remains inside #attack-dialog-box in both exploration and combat.
  }
  const explorationMode = gameState.world.inCombat !== true;
  battleView?.classList.toggle("combat-layout-active", !explorationMode);
  battleView?.classList.toggle("exploration-ui-active", explorationMode);
  dlg.classList.toggle("exploration-ui-active", explorationMode);
  dlg.parentElement?.classList.toggle("exploration-ui-active", explorationMode);

  // fadeCombatHudOut hides the shared dialog during the duel transition.
  // Exploration still needs this same root to display StartCombat, even though
  // the combat-only HUD children are hidden by exploration-ui-active CSS.
  if (explorationMode) {
    dlg.getAnimations?.().forEach((animation) => animation.cancel());
    dlg.style.setProperty("visibility", "visible");
    dlg.style.setProperty("opacity", "1");
  }

  if (renderPotion) return;
  
  applyImageFallback(dlg);
  
  updateGuardUI(guardStacks);
  
  const shieldIcon = document.getElementById("attack-left");
  const shieldVisualItem = weapon?.twoHanded ? weapon : shield;
  setCombatActionRarity(shieldIcon, shieldVisualItem, !shield || !!weapon?.twoHanded);

  const weaponIcon = document.getElementById("attack-button");
  setCombatActionRarity(weaponIcon, weapon);
  
  // 🧠 Dane przeciwnika
  let enemy = null;
  const opt = gameState.world.selectedSlotIndex !== null ? gameState.world.exploreOptions[gameState.world.selectedSlotIndex] : null;

  if (opt && opt.enemyData) {
    enemy = opt.enemyData;
  } else if (opt && opt.type === "shrine" && !opt.used) {
    const s = opt.shrineData;
    enemy = {
      name: t(s.name),
      level: "-",
      maxHp: s.type === "heal" ? s.bonusAmount : "-",
      currentHp: 0,
      dmg: s.type === "attack" ? s.bonusAmount : "-",
      def: s.type === "defense" ? s.bonusAmount : "-"
    };
  } else if (opt && opt.type === "chest" && !opt.used) {
    enemy = {
      name: t(opt.chestData.name),
      level: "-",
      maxHp: "-",
      currentHp: 0,
      dmg: "-",
      def: "-"
    };
  } else if (opt && opt.type === `npc`) {
    enemy = { name: t(opt.npcData.name), level: "NPC", maxHp: "-", currentHp: 0, dmg: "-", def: "-" };
  } else {
    enemy = { name: `---`, level: "-", maxHp: "-", currentHp: 0, dmg: "-", def: "-" };
  }

  // 🔁 Aktualizacja sekcji wroga
  const enemySection = document.getElementById("combat-enemy-section");
  const hpIconUrl = assetManager.getResolvedAsset("img/icons/menu-hp-icon.png");
  const dmgIconUrl = assetManager.getResolvedAsset("img/icons/menu-dmg-icon.png");
  const defIconUrl = assetManager.getResolvedAsset("img/icons/menu-def-icon.png");
  
  if (gameState.world.inCombat) {
    enemySection.innerHTML = `
   <div class="enemy-section">
      <div class="enemy-info"><strong>${t(enemy.name)} (${t("enemy_lvl_info")} ${enemy.level})</strong></div>
      <div class="enemy-stat-group">
        <div class="enemy-stat-block" data-stat="enemy-hpstat">
          <div class="enemy-stat-icon">
            ${hpIconUrl ? `<img src="${hpIconUrl}" alt="HP" class="stat-img" />` : ""}
          </div>
          <div class="enemy-stat-main">${formatStat(enemy.maxHp)}</div>
        </div>
        <div class="enemy-stat-block" data-stat="enemy-dmgstat">
          <div class="enemy-stat-icon">
            ${dmgIconUrl ? `<img src="${dmgIconUrl}" alt="DMG" class="stat-img" />` : ""}
          </div>
          <div class="enemy-stat-main">${formatStat(enemy.dmg)}</div>
        </div>
        <div class="enemy-stat-block" data-stat="enemy-defstat">
          <div class="enemy-stat-icon">
            <img src="${defIconUrl}" alt="DMG" class="stat-img" />
          </div>
          <div class="enemy-stat-main">${formatStat(enemy.def)}</div>
        </div>
      </div>
  
  
      <!--<div id="focus-holder"></div>-->

  
    <!--  <div id="focus-btn">${renderFocusSkillButton(player.level)}</div>-->
  
  
    </div>
    `;
  } else {
    // Exploration uses the dedicated floating target panel; do not render the legacy footer stats.
    enemySection.replaceChildren();
  }
  
  const focusHolder = document.getElementById("focus-holder");

  if (!focusHolder.dataset.ready) {
    focusHolder.innerHTML = renderFocusSkillButton(player.level);
    focusHolder.dataset.ready = "true";
  }
  
 /* const potionsSection = document.querySelector(".potions-section");
  potionsSection.innerHTML = `
    <div class="potions-grid">
       ${renderPotions()}
    </div>
  `;
  
  if(renderPotion) return;*/
  
  // One shared action button is routed to the exploration action rail or combat footer.
  const attackCenter = document.getElementById("attack-center-container");
  const explorationActionRow = document.getElementById("exploration-action-row");
  const explorationActionSlot = document.getElementById("exploration-primary-action");
  attackCenter.innerHTML = "";
  if (explorationActionRow) explorationActionRow.classList.remove("has-action");
  if (explorationActionSlot) {
    explorationActionSlot.innerHTML = "";
    explorationActionSlot.classList.remove("has-action");
  }

  if (gameState.world.selectedSlotIndex !== null) {
    const selectedIndex = gameState.world.selectedSlotIndex;
    const button = document.createElement("button");
    button.className = "slot-button hidden";
    button.id = `slot-attack-button-${selectedIndex}`;

    if (gameState.world.inCombat) {
      button.classList.remove("hidden");
      attackCenter.appendChild(button);

      // renderCombat rebuilds this shared button. Rebind the flee action and its
      // artwork to the newly-created node instead of leaving a blank, stale button.
      setupFleeButton();
      if (gameState.combat?.flags?.isCritical) {
        hideFleeButton();
      } else {
        showFleeButton();
      }
    } else {
      const selectedOption = gameState.world.exploreOptions[selectedIndex];
      const canStartCombat = selectedOption &&
        ["enemy", "mini_boss", "boss", "story_enemy", "elite"].includes(selectedOption.type);
      const canUseShrine = selectedOption?.type === "shrine" && !selectedOption.used;
      const canOpenChest = selectedOption?.type === "chest" && !selectedOption.used && !selectedOption.chestOpened;

      if (canStartCombat || canUseShrine || canOpenChest) {
        button.classList.remove("hidden");
        explorationActionRow?.classList.add("has-action");
        explorationActionSlot?.classList.add("has-action");
        explorationActionSlot?.appendChild(button);
      }
    }
  }

  // 🔄 Pasek życia
  /*if (world.selectedSlotIndex !== null && enemy.maxHp !== "-") {
    updateEnemyHealthBar(enemy, world.selectedSlotIndex);
  }*/
  
  //console.error(`attack-button`,  document.getElementById("attack-button"));
  dlg.classList.remove("hidden");
  updateEnergyTestButton();
}


function handleAttack() {
  if (!canPerformAction(`attack`)) return;
  
  // Critical rescue inputs must not be discarded by the ordinary attack stun.
  if (playerAttackCooldown.isStunActive && !gameState.combat.flags.isCritical) {
    return;
  }
  
 // console.time("attack");
  //console.error(`sprawdzam handleAttack`);
  const player = getPlayerStats();
  const enemy = gameState.world.exploreOptions[gameState.world.selectedSlotIndex]?.enemyData;
  const now = getGameTime();

  let isDefShield = false;

  // Critical State: Warden's attack input resolves the active spear timing bar.
  if (gameState.combat.flags.isCritical && getCurrentWeaponStyle() === "warden") {
    resolveSpearControl(enemy);
    return;
  }
  
  if (gameState.combat.armorBreakTimingActive) {
    //console.error(`armor break attack`);

    /*attack(isDefShield);
    spawnEffect("basic", enemy.dom.slot);
    playHit(`enemy`);*/

    resolveArmorBreak(enemy);
    
    //return;
  }
  
  if (enemy.armorBreakReady) {
    showArmorBreakTimingUI(enemy, player);
    gameState.combat.armorBreakTimingActive = true;
    return;
  }
  
  if (gameState.combat.bleedTimingActive) {
    handleBleedAttack(enemy, player);
    return;
  }
  
  if (enemy.bleedReady) {
    enemy.lastBleedHit = getGameTime();
    showBleedTimingUI(player);
    gameState.combat.bleedTimingActive = true;
    return;
  }

  //console.error(`sprawdzam handleAttack`);

  if (now < playerAttackCooldown.playerCooldownEnd) {
    //console.log("Atak zablokowany – cooldown trwa");
    return;
  }
  
  //updateFatigue();
  const atkSpeed = getPlayerAttackSpeed();
  let cooldownDuration = calculatePlayerCooldown(atkSpeed);

  if (gameState.combat.playerBlock.active && gameState.combat.playerBlock.mode === "defensive") {
    const { atkSpd: penaltyAtkSpeed } = computeShieldPenalties(player.blockPower, atkSpeed);
    //cooldownDuration = penaltyCooldown;
    cooldownDuration = calculatePlayerCooldown(penaltyAtkSpeed);
    isDefShield = true;
    //console.error("Atak spowolniony przez Postawę Obronną, befor, after", cooldownDuration, atkSpeed, penaltyAtkSpeed);
    //console.error("getAttackSpeedPenaltyPercent", getAttackSpeedPenaltyPercent(calculateCooldown(atkSpeed), calculateCooldown(penaltyAtkSpeed)));
    //console.error(`Obrazenia zmniejszone o %`, lerp(0.2, 0.35, player.blockPower));
  }
  
  if(gameState.resources.staminaState.current <= 0) {
    cooldownDuration = calculatePlayerCooldown(atkSpeed * 0.7);
  }
  
  if(gameState.combat.playerMark.isActive) {
    const value = gameState.combat.playerMark.atkspd;
    const atkspdDebuff = 1 - value;
    cooldownDuration = calculatePlayerCooldown(atkSpeed * atkspdDebuff);
   // console.error(`atkspdDebuff while player is marker, cooldownDuration, atkspdDebuff`, cooldownDuration, atkspdDebuff);
  }

  
  //console.error(`common break attack`);

  //playPlayerAnimation("attack");
  
  const guardStacksBeforeAttack = guardStacks;
  attack(isDefShield);
  if (guardStacksBeforeAttack > 0 && guardStacks === 0) saveGame();
  spawnEffect("basic", enemy.dom.slot);
  playHit(`enemy`);
  //console.error(`cooldownDuration in handle attack`, cooldownDuration, atkSpeed);
  
  if (!enemy.armorBreakReady) {
   // console.error(`start atack cooldown`);

    startAttackCooldown(cooldownDuration);
    //return;
  }

  //startAttackCooldown(cooldownDuration);
  
  // zapisz czas końca cooldownu
  playerAttackCooldown.playerCooldownEnd = now + cooldownDuration * 1000;
}


function handleShieldAction() {
 // console.error(`enter handleShieldAction`);
  const combat = gameState.combat;
  const now = getGameTime();
  const playerBlock = combat.playerBlock;

  // 🔴 KLUCZ: blokada na poziomie logiki
  if (playerBlock.cooldownUntil > now) {
    return;
  }
  
  if (!canPerformAction(`block`)) return;
  const blockButton = document.getElementById("attack-left");
  //const blockButton = document.getElementById("attack-left").querySelector(".attack-button");
  //combat.flags.isBlocked = false;
  
 // console.error(`enter shield`);
  
  // Critical State always uses a manual rescue block, regardless of discipline.
  // Never let a previously active defensive stance resolve the finisher by itself.
  if (combat.flags.isCritical) {
    if (playerBlock.active && playerBlock.mode === "defensive") {
      deactivateDefensiveStance({ criticalTransition: true });
    } else if (playerBlock.active) {
      return;
    }

    if (playerBlock.mode === "timed" || playerBlock.mode === "defensive") {
      if (playerBlock.mode === "timed" && !spendStamina(STAMINA_COST.TIMED_BLOCK)) return;
      executeTimedBlock();
    }
    return;
  }

  if (combat.playerBlock.active) {
    //console.error(`player.block.mode`, combat.playerBlock.mode);
    // jeśli aktywna postawa obronna → wyłącz
    if (combat.playerBlock.mode === "defensive") {
      deactivateDefensiveStance();
      blockButton.classList.add(`cooldown`);
    }
    return;
  }

  // wybór trybu (np. z UI / ustawień gracza)
  if (combat.playerBlock.mode === "defensive") {
    if(combat.flags.isCritical) {
      executeTimedBlock();
    } else {
      activateDefensiveStance();
    }
    
    //blockButton.classList.add(`active`);
    blockButton.classList.add(`turtle`);
   // console.error(`na cooldownie`);
  } else if (combat.playerBlock.mode === "timed" && perfectBlockTimingActive) {
    if(!spendStamina(STAMINA_COST.TIMED_BLOCK)) return;
    //activateTimedBlock();
    executeTimedBlock();
    //blockButton.classList.add(`timed`);
  }
}

function endTimedBlock(result, cooldown) {
  const shieldBtn = document.getElementById("attack-left");
  //const shieldBtn = document.getElementById("attack-left").querySelector(".attack-button");
  let playerBlock = gameState.combat.playerBlock;
  
  playerBlock.active = false;
  playerBlock.activePaused = false;
  playerBlock.activeRemaining = 0;
  playerBlock.lastResult = result;
  playerBlock.cooldownUntil = getGameTime() + cooldown;
  playerBlock.cooldown = cooldown;
  
  stopTimedBlockUI();
  
  //if(shieldBtn) shieldBtn.classList.remove("timed");

  //console.log(`🛡️ Timed Block zakończony: ${result}`);
}

function updateBlockState() {
  //const shieldBtn = document.getElementById("attack-left");
  let playerBlock = gameState.combat.playerBlock;
  
  if (
    playerBlock.mode === "timed" &&
    playerBlock.active &&
    !playerBlock.activePaused && // 🔥 KLUCZ
    getGameTime() > playerBlock.endTime
  ) {
    showOutcome("miss", `${t("miss_outcome")}`);
    endTimedBlock("miss", 3500);
    
    reducePerfectBlockChain(playerBlock);
    
    if(gameState.combat.perfectChainStacks) {
      gameState.combat.perfectChainStacks = 0;
    }
  }
  
}


function recordCombatRecoveryLayout() {
  if (!window.RuntimeDiagnostics?.record) return;

  const selectors = {
    layout: "#layout",
    statsBar: ".stats-bar",
    combatHud: ".combat-hud",
    bottomMenu: ".bottom-menu",
    appWrapper: "#app-wrapper",
    app: "#app",
    battleView: "#battle-view",
    locationTitle: ".location-name-container",
    explorationProgress: "#progress-container",
    combatCenter: ".combat-center",
    hpOrb: ".orb-container.left",
    staminaOrb: ".orb-container.right"
  };

  const elements = {};
  for (const [key, selector] of Object.entries(selectors)) {
    const element = document.querySelector(selector);
    if (!element) {
      elements[key] = null;
      continue;
    }

    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    elements[key] = {
      top: Math.round(rect.top * 100) / 100,
      bottom: Math.round(rect.bottom * 100) / 100,
      height: Math.round(rect.height * 100) / 100,
      display: style.display,
      position: style.position,
      transform: style.transform,
      opacity: style.opacity,
      zIndex: style.zIndex
    };
  }

  const rootStyle = getComputedStyle(document.documentElement);
  window.RuntimeDiagnostics.record("combat.recovery.layout", {
    scrollY: window.scrollY,
    innerHeight: window.innerHeight,
    visualViewportHeight: window.visualViewport?.height ?? null,
    visualViewportOffsetTop: window.visualViewport?.offsetTop ?? null,
    bodyClasses: document.body.className,
    layoutVars: {
      statsHeight: rootStyle.getPropertyValue("--stats-h").trim(),
      combatHeight: rootStyle.getPropertyValue("--combat-h").trim(),
      bottomHeight: rootStyle.getPropertyValue("--bottom-h").trim(),
      expHeight: rootStyle.getPropertyValue("--exp-h").trim()
    },
    elements
  });
}

function restoreCombat() {
  const world = gameState.world;
  const slotIndex = world.selectedSlotIndex;
  const enemy = world.exploreOptions?.[slotIndex]?.enemyData;

  if (!world.inCombat || !enemy || !Number.isInteger(slotIndex)) {
    console.warn("Cannot restore combat: saved combat target is missing");
    // Do not leave the game clock frozen if the saved battle cannot be restored.
    if (appState.resumeInterruptedCombatOnEnter === true) {
      appState.resumeInterruptedCombatOnEnter = false;
      resumeCombat();
    }
    return false;
  }

  // Migrate legacy runtime clocks: performance.now() deadlines cannot survive a reload.
  if (enemy.status) {
    if (enemy.status.slow && !Number.isFinite(enemy.status.slowExpiresAt)) {
      enemy.status.slow = 0;
      enemy.status.slowRemaining = 0;
      enemy.status.slowEnd = null;
      enemy.status.currentSpeedMultiplier = 1;
    }
    if (enemy.status.stun && !Number.isFinite(enemy.status.stunExpiresAt)) {
      enemy.status.stun = 0;
      enemy.status.stunRemaining = 0;
      enemy.status.stunEnd = null;
      enemy.status.speedBeforeStun = null;
      enemy.status.currentSpeedMultiplier = enemy.status.slow
        ? enemy.status.slow / 100
        : 1;
    }
  }
  if (enemy.vulnerable && !Number.isFinite(enemy.vulnerableExpiresAt)) {
    enemy.vulnerable = false;
  }
  if (enemy.poiseBroken && !Number.isFinite(enemy.poiseBreakExpiresAt)) {
    enemy.poiseBroken = false;
    enemy.poise = (Number(enemy.maxPoise) || 100) * 0.5;
  }
  if (Array.isArray(enemy.skillState)) {
    enemy.skillState.forEach(skill => {
      if (skill.cooldownClock !== "gameTime") skill.expiresAt = 0;
      skill.cooldownClock = "gameTime";
    });
  }

  const selectedSlotSelector = `.explore-slot[data-index="${slotIndex}"]`;
  const hadRenderedSelectedSlot = !!document.querySelector(selectedSlotSelector);

  // Reapply the normal combat centering transform. On a fresh battle view,
  // the first render may need to create the slot before the second can center it.
  renderOptions();
  if (!hadRenderedSelectedSlot) renderOptions();

  const enemySlot = document.querySelector(selectedSlotSelector);
  if (enemySlot) {
    enemy.dom = {
      slot: enemySlot,
      healthBar: enemySlot.querySelector(".enemy-health-bar"),
      healthFill: enemySlot.querySelector(".enemy-health-fill"),
      healthText: enemySlot.querySelector(".enemy-health-text"),
      cooldownFill: document.getElementById(`enemy-cooldown-fill-${slotIndex}`)
    };
  }
  gameState.char.dom = { slot: document.getElementById("player-combat-slot") };

  if (
    appState.resumeInterruptedCombatOnEnter === true &&
    typeof restoreVisibilityPauseStaminaState === "function"
  ) {
    restoreVisibilityPauseStaminaState();
  }

  gameState.combat.isStart = true;
  enterCombat();
  setMenuDisabled(true);
  hideOtherNonCombatElements(enemy);
  renderCombat();
  renderPlayerCombatSlot(enemy);

  if (!gameState.combat.flags.isCritical && typeof restorePlayerDots === "function") {
    restorePlayerDots(enemy);
  }

  restoreGuardStacks();
  restoreDefensiveStanceRuntime();
  if (!gameState.combat.flags.isCritical) restoreSkillCooldowns();

  if (gameState.combat.activeRingMode === "spear") {
    updateSpearRing(enemy);
  } else if (gameState.combat.activeRingMode === "bleed") {
    updateBleedRing(enemy);
  } else if (["sword", "longsword", "axe", "mace"].includes(gameState.combat.activeRingMode)) {
    updateGuardRing(gameState.combat.activeRingMode, gameState.combat.stats.combo || 0);
  }
  lockCombatScroll();
  lockOtherActions(slotIndex);
  // Recovery restores an existing combat; do not run the initial-combat
  // scrollIntoView animation against a freshly rebuilt battle layout.
  focusOnAttackDialogBox({ scroll: false });
  hideNavigateButtons();

  setupFleeButton();
  if (gameState.combat.flags.isCritical) {
    if (gameState.combat.flags.finisherResolved) {
      if (gameState.combat.stats.currentHp > 0) {
        exitCriticalState();
      } else {
        handlePlayerDeath();
        return true;
      }
    } else {
      // The previous page's timeout handles are stale; do not call stopEnemyAttack(),
      // because it also clears saved slow/stun status values.
      enemyAttackTimeline.isRunning = false;
      enemyAttackTimeline.isPaused = false;
      enemy.finisherTimeout = null;
      enemy.recoveryTimeout = null;
      const savedState = enemy.attackState;
      const remaining = savedState?.phase === "finisher-windup" &&
        Number.isFinite(savedState.remaining) && savedState.remaining > 0
          ? savedState.remaining
          : CRITICAL_FINISHER_TIME;
      startFinisherBar(remaining, enemy);
      startEnemyFinisherWindup(enemy, slotIndex, remaining);
    }
    hideFleeButton();
  } else {
    restoreEnemyAttackTimeline(enemy, slotIndex);
    showFleeButton();
  }

  // Resume only after the combat state and its cooldowns have been restored.
  if (appState.resumeInterruptedCombatOnEnter === true) {
    appState.resumeInterruptedCombatOnEnter = false;
    resumeCombat();
  }

  // Capture geometry after the new battle DOM and renderOptions RAF transforms settle.
  requestAnimationFrame(() => requestAnimationFrame(recordCombatRecoveryLayout));

  return true;
}

function addExp(amount) {
  const character = gameState.char;
  let levelUpPrefix = "";

  // Ustawienia domyślne, jeśli nie istnieją
  if (!character.level) character.level = 1;
  if (!character.experience) character.experience = 0;
  if (!character.expToNextLevel) character.expToNextLevel = 125;
  if (!character.skillPoints) character.skillPoints = 0; // 🔹 nowy atrybut

  character.experience += amount;

  // Level Up – dopóki mamy więcej exp niż potrzeba
  while (character.experience >= character.expToNextLevel) {
    character.experience -= character.expToNextLevel;
    character.level += 1;
    character.expToNextLevel = Math.round(character.expToNextLevel * 1.7); // rosnące wymagania
    character.skillPoints += 1; // 🔹 dodajemy punkt umiejętności
   // console.log("skillPoints addExp", character.skillPoints);
    levelUpPrefix = `Awansowałeś na ${character.level} poziom! (+1 punkt umiejętności)`;
   // console.error("availableAttributePoints addExp", character.availableAttributePoints);
   
    character.availableAttributePoints += 5;
    
    showLevelUpPopup();
    
    updateCharMenuIcon();         
    updateSkillsMenuIcon();
    
    const { maxHp } = calculateTotalStats(character.equipment || {});
    character.hp = maxHp;
    //character.lastRegenTs = Date.now();
    
    renderHpBar(character.hp, maxHp);
  }

  saveGame();
  
  // Aktualizacja UI
  const percent = Math.min(125, Math.round(100 * character.experience / character.expToNextLevel));
  document.getElementById("exp-bar").style.width = percent + "%";
  document.getElementById("exp-label").textContent = `${character.experience} / ${character.expToNextLevel}`;
  
  return levelUpPrefix;
}


let fleeIsSet = false;
let fleeBtn;

function setupFleeButton() {
  const world = gameState.world;
  const slotIndex = world.selectedSlotIndex;
  const player = getPlayerStats();
  const enemy = world.exploreOptions?.[slotIndex]?.enemyData;
  if (!world.inCombat || !Number.isInteger(slotIndex) || !enemy) {
    fleeBtn = null;
    fleeIsSet = false;
    return;
  }

  const penaltyPercent = calculateGoldLossOnFlee(player);
  const gold = parseInt(gameState.resources.gold, 10);
  const loss = Math.floor(gold * penaltyPercent);

  // renderCombat may replace the central action button; always bind to the
  // current node instead of reusing a stale reference from the previous fight.
  fleeBtn = document.getElementById(`slot-attack-button-${slotIndex}`);
  if (!fleeBtn) {
    renderCombat();
    fleeBtn = document.getElementById(`slot-attack-button-${slotIndex}`);
  }
  if (!fleeBtn) {
    fleeIsSet = false;
    return;
  }

  // The exploration action button can survive the transition into combat:
  // renderCombat(true) intentionally returns before rebuilding the shared action
  // slot. Move that existing node into the combat footer before binding Flee,
  // otherwise it remains inside the exploration-only action row.
  const attackCenter = document.getElementById("attack-center-container");
  if (attackCenter && fleeBtn.parentElement !== attackCenter) {
    attackCenter.replaceChildren(fleeBtn);
  }

  fleeBtn.type = "button";
  let fleeIcon = fleeBtn.querySelector(".flee-icon");
  if (!fleeIcon) {
    fleeIcon = document.createElement("img");
    fleeIcon.className = "flee-icon";
    fleeBtn.appendChild(fleeIcon);
  }
  const fleeIconUrl = assetManager.getResolvedAsset("img/icons/flee.png");
  if (fleeIconUrl && fleeIcon.src !== fleeIconUrl) fleeIcon.src = fleeIconUrl;
  fleeIcon.alt = "";
  fleeIcon.setAttribute("aria-hidden", "true");

  if (!fleeBtn.querySelector(".round-control-frame")) {
    const frame = document.createElement("img");
    frame.className = "round-control-frame utility-control-frame";
    setResolvedCombatImage(frame, "img/frames/round-icon-frame.png");
    frame.alt = "";
    frame.setAttribute("aria-hidden", "true");
    fleeBtn.appendChild(frame);
  }

  // przypisz zachowanie po kliknięciu
  fleeBtn.onclick = (e) => {
    playSound(`open`, 0.4);

    e.stopPropagation();
    showCustomConfirm(
    `${t("flee_cost1")} <span style="color:red;"> ${loss}${t("flee_cost2")}</span>${t("flee_cost3")}<span style="color:#0096FF;">${t("flee_cost4")}</span> \n ${t("flee_cost5")}`,
    () => {
      attemptFlee();
      // If the flee attempt fails, DOT timers must resume with the rest of combat.
      dotIsPaused = false;
      resumeAllSkillsCooldown();
      resumeCombat();
      gameState.resources.staminaState.disabled = false;
      saveGame();
    },
    () => {
      resumeEnemyAttack(enemy, slotIndex);
      resumeAllSkillsCooldown();
      resumeCombat();
      resumeTimedBlockUI();
      resumeBleedUI();
      resumeSpearUI();
      dotIsPaused = false;
      gameState.resources.staminaState.disabled = false;
      saveGame();
    }
    );
  };

  //resumePlayerAttack();
  //resumeDefensiveCooldown();

  // na start ukryty
  fleeBtn.classList.add("hidden");
  fleeIsSet = true;
}
function showFleeButton() {
  if (fleeBtn && fleeBtn.classList.contains("hidden")) {
    fleeBtn.classList.remove("hidden");
    //fleeBtn.classList.add("visible");
   // console.log("Flee button shown", fleeBtn);
  }
}

function hideFleeButton() {
  if (fleeBtn) {
    //fleeBtn.classList.remove("visible");
    fleeBtn.classList.add("hidden");
   // console.log(`chowam fleeBtn`, fleeBtn);
  }
  fleeIsSet = false;
}

function resetSlotActionButton(i) {
  const btn = document.getElementById(`slot-attack-button-${i}`);
  if (!btn) return;

  if (fleeBtn === btn) fleeBtn = null;
  fleeIsSet = false;
  btn.innerHTML = "";          // 💥 usuwa stare ikony
  btn.onclick = null;          // 💥 resetuje klik
  btn.className = "slot-button";
}

function calculateReducedEnemyDamage(damage, enemy, player, scaling = 0.2) {
    
  const roll = Math.random() * 100;
  const dodgeRoll = Math.random() * 100;
  if(!gameState.combat.playerBlock.lastResult) {
    let dodgeValue = player.dodge;
 
    if(gameState.combat.critBonus.dodgeBonus.isActive) {
      const dodgeBonus = gameState.char.combatAffixes[`crit_grant_dodge`]?.value;
      dodgeValue = getDodgeWithBonus(player.dodge, dodgeBonus);
      //console.log(`dodgeValue after crit`, dodgeValue);

      //dodgeValue = player.dodge + dodgeBonus;
    }
    
    if(dodgeRoll < dodgeValue) {
      const dodgeCostReduce = player.dodgeCostReduce;
      if(spendStamina(STAMINA_COST.DODGE * (1 - dodgeCostReduce))) {
        showOutcome("dodge", `${t("dodge_outcome")}`);
        
        if(!whirlwindState.isActive) { 
          playPlayerAnimation("dodge");
        }
    
        if(gameState.char.combatAffixes[`dodge_grant_crit`]) {
          const critChance = gameState.char.combatAffixes[`dodge_grant_crit`].value;
          gameState.combat.dodgeBonus.critBonus.expiresAt = getGameTime() + 4000;
          gameState.combat.dodgeBonus.critBonus.isActive = true;
          
          gameState.combat.activeBonus.critSources.dodge = critChance;
          recalculateCritBonus();
        }
        
        if(gameState.char.combatAffixes[`dodge_grant_energy`]) {
          const energyGain = gameState.char.combatAffixes[`dodge_grant_energy`].value;
          gainEnergy(energyGain);
          //showReward(`+${(energyGain).toFixed(1)} ${t("to_energy_reward")}`, 2300);
          showEnergyGain(energyGain);
        }
        
        if(gameState.char.combatAffixes[`atkspd_after_dodge`] && !gameState.combat.dodgeBonus.atkSpdBonus.isActive) { 
          gameState.combat.dodgeBonus.atkSpdBonus.isActive = true;
          gameState.combat.dodgeBonus.atkSpdBonus.expiresAt = getGameTime() + 4000;
          const atkSpdBonus = gameState.char.combatAffixes[`atkspd_after_dodge`].value;
          gameState.combat.activeBonus.atkSpd += atkSpdBonus;
          
          updateStatusPlayerUI(enemy);
        }
        
        if(gameState.char.combatAffixes[`stamina_cost_after_dodge`]) {
          gameState.combat.dodgeBonus.staminaBonus.expiresAt = getGameTime() + 4000;
          gameState.combat.dodgeBonus.staminaBonus.isActive = true;
        }
     
        
        return {
          isDodge: true,
          dmg: 0
        };
      } else showOutcome("dodge", `${t("miss_failed_attack")}`);
    
    }
  }
  
  // 1️⃣ Armor (physical only)
  //console.log(`player def before`, player.def);
  
  let baseArmor = player.def;
  
  if(gameState.char.combatAffixes[`perfect_block_gain_def`]) {
    const gainedDef = gameState.char.combatAffixes[`perfect_block_gain_def`].value;
    baseArmor = getArmorWithBonus(baseArmor, gainedDef);
  }
  
  if(gameState.char.combatAffixes[`defensive_stance_gain_def`]) {
    const gainedDef = gameState.char.combatAffixes[`defensive_stance_gain_def`].value;
    baseArmor = getArmorWithBonusWhileBlock(baseArmor, gainedDef);
   // console.error(`gainedDef, blocking`, gainedDef);
  }
  
  if(gameState.char.combatAffixes[`def_per_guard_stack`]) {
    const gainedDef = gameState.char.combatAffixes[`def_per_guard_stack`].value;
    const stacks = gameState.combat.guardBonus.defBonus.stacks;
    baseArmor *= (1 + (gainedDef / 100) * stacks);
   // console.error(`gainedDef, guard stacks`, gainedDef, stacks, baseArmor);
  }
  
  const isExhausted = gameState.resources.staminaState.fatigue === "exhausted" || gameState.resources.staminaState.fatigue === "critical";

  if(isExhausted && gameState.char.combatAffixes[`def_exhausted`]) {
    const gainedDef = gameState.char.combatAffixes[`def_exhausted`].value;
    baseArmor *= 1 + (gainedDef / 100);
   // console.error(`gainedDef exhauted`, gainedDef);
  }
  
  if(gameState.char.combatAffixes[`def_per_sec_while_blocking`]) {
    const gainedDef = gameState.combat.guardBonus.defBonus.accumulate;
    baseArmor *= 1 + (gainedDef / 100);
    //console.error(`gainedDef def/sec`, gainedDef, baseArmor);
  }

  if(enemy?.armorBreak?.value && gameState.char.combatAffixes[`def_after_armor_break`]) {
    const gainedDef = gameState.char.combatAffixes[`def_after_armor_break`].value;
    baseArmor *= 1 + (gainedDef / 100);
    //console.error(`gainedDef while armor break`, gainedDef, baseArmor);
  }

  if(gameState.combat.flags.isLowHp && gameState.char?.combatAffixes[`gain_def_below_hp`]) {
    const defBelowHp = 1 + (gameState.char.combatAffixes[`gain_def_below_hp`].value / 100);
    baseArmor *= 1 + (defBelowHp / 100);
    //console.error(`defBelowHp`, defBelowHp, baseArmor);
  }

  
 // console.log(`player def after`, baseArmor);

  let effectiveArmor = getArmorReduction(baseArmor, enemy.level);
  
  //console.error(`player.effectiveArmor`, effectiveArmor);
  
  effectiveArmor = getArmorWithStacks(effectiveArmor, player.stackDefense?.stack / 100);
  
  //console.error(`player.effectiveArmor`, effectiveArmor);
 
  const stackArmor = gameState.combat.armorStacks.stacks;
  
  if(gameState.combat.armorStacks.stacks > 0) {
    showReward(`+${(stackArmor * player.stackDefense.stack).toFixed(0)}% ${t("stack_defense_reward")} x${gameState.combat.armorStacks.stacks}`);
  }  
  
  let dmg = damage * (1 - effectiveArmor);
  
  //console.log(`enemy dmg after player def`, dmg);
  
  // 2️⃣ Redukcje procentowe
  const physRed = (player.physDmgReduction || 0) / 100;
  
  //console.log(`player.physDmgReduction`, player.physDmgReduction);
  
  //console.log(`physRed`, physRed);
  
  // 3️⃣ Zastosowanie redukcji
  dmg *= (1 - physRed);
  
  if(gameState.char.combatAffixes[`dmg_reduced_while_control`] && enemy.spear?.stackControl) {
    const reducedDmg = gameState.char.combatAffixes[`dmg_reduced_while_control`].value;
    dmg *= 1 - (reducedDmg / 100);
    //console.error(`reducedDmg, dmg`, reducedDmg, dmg);
  }
  
  if(gameState.char.combatAffixes[`dmg_taken_after_break`] && gameState.combat.poiseBonus.dmgTakenBonus.isActive) {
    const value = gameState.char.combatAffixes[`dmg_taken_after_break`].value;
    const reducedDamage = 1 - (value / 100);
    dmg = getReducedDamageAfterBreak(dmg, reducedDamage);
    //console.error(`reduced dmg after break, reducedDamage value`, dmg, reducedDamage);
  }

  if(gameState.char.combatAffixes[`bleed_enemy_deal_less_damage`] && enemy?.bleed) {
    const value = gameState.char.combatAffixes[`bleed_enemy_deal_less_damage`].value;
    const reducedDamage = 1 - (value / 100);
    dmg *= reducedDamage;
    //console.error(`reduced dmg while enemy bleed, reducedDamage, value`, dmg, reducedDamage);
  }

  
  
  
  //console.log(`enemy dmg after all reduction`, dmg);
  
  dmg = applyIronStanceReduction(dmg, player.dmgReduction?.cooldown * 1000);
  
  
  if(gameState.combat.playerMark.isActive) {
    const value = gameState.combat.playerMark.dmgTaken;
    const increasedDamage = 1 + value;
    dmg *= increasedDamage;
   // console.error(`increased dmg while player is marker, dmg, increasedDamage`, dmg, increasedDamage);
  }

  
  //console.error(`applyIronStanceReduction`, dmg);
  
  return {
    isDodge: false, 
    dmg: Math.max(1, Math.round(dmg))
  };
}

function calculateReducedPlayerDamage(playerDmg, player, enemy, scaling = 0.2) {
  //console.log(`player dmg i enemy def`, playerDmg, enemy.name, enemy?.def);
  
  let effectiveArmor = getArmorReduction(enemy.def, player.level);
 // console.log(`enemy.effectiveArmor`, effectiveArmor);
  
  if (enemy.armorBreak?.value) {
    effectiveArmor *= (1 - enemy.armorBreak.value);
    //console.error(`enemy.armorBreak`, effectiveArmor);
  }
  
  
  /*if (gameState.combat.stats.nextHitPenetration) {
    effectiveArmor *= (1 - gameState.combat.stats.nextHitPenetration);
    gameState.combat.stats.nextHitPenetration = 0;
    console.error(`longsword armorBreak`, effectiveArmor);
    showReward("ZŁAMANA OBRONA -25%");
    triggerRingFull();
    triggerRingBurst();
    setTimeout(() => {
        resetGuardRing();
    }, 300);
  }*/
  
  //console.log(`enemy.effectiveArmor`, effectiveArmor);

  let dmg = playerDmg * (1 - effectiveArmor);
  
  
  if(gameState.combat.enemyDmgReduction.isActive) {
    const reducedDmg = gameState.combat.enemyDmgReduction.value;
    dmg *= 1 - (reducedDmg / 100);
    //console.log(`smoke bomb reducedDmg`, gameState.combat.enemyDmgReduction.value);
  }
  
  //console.error(`player dmg after enemy def`, dmg);
  
  /*const physRed = (enemy.physDmgReduction || 0) / 100;
  const allRed = (enemy.allDmgReduction || 0) / 100;

  const totalReduction =
    1 - (1 - physRed) * (1 - allRed);

  dmg *= (1 - totalReduction);*/

  return Math.max(1, Math.round(dmg));
}


function applyCritDamage(baseDamage, player, noCrit = false) {
  const combat = gameState.combat;
  let rawCritChance = player.crit;
  
  const enemy = gameState.world.exploreOptions[gameState.world.selectedSlotIndex]?.enemyData;

  if(enemy.vulnerable){
    rawCritChance += 25;
  }
  
  if(gameState.combat.weakPoint.isActive) {
    rawCritChance += gameState.combat.weakPoint.crit;
  }
  
  if(gameState.combat.bloodPact.isActive) {
    rawCritChance += gameState.combat.bloodPact.crit;
  }
 
  
  const precisionCritFactor = 1 + (gameState.combat.perfectChainBlock.crit / 100);
  rawCritChance *= precisionCritFactor;
  
  if(gameState.char.combatAffixes[`dodge_grant_crit`]) {
    const critBonus = gameState.char.combatAffixes[`dodge_grant_crit`].value;
    //console.warn(`rawCritChance before dodge`, rawCritChance);
    rawCritChance = getCritWithBonus(rawCritChance, critBonus);
    //console.warn(`rawCritChance after dodge`, rawCritChance);
  }
  
 // console.log(`raw crit chance before`, rawCritChance);

  if(gameState.char.combatAffixes[`crit_per_guard_stack`]) {
    const critBonus = gameState.char.combatAffixes[`crit_per_guard_stack`].value;
    const critStacks = gameState.combat.guardBonus.critBonus.stacks;
    rawCritChance += critBonus * critStacks;
    
   // console.log(`raw crit chance after guard`, rawCritChance, critBonus, critStacks);
  }                
  
  if(gameState.char.combatAffixes[`crit_after_break`] && gameState.combat.poiseBonus.critBonus.isActive) {
    const critBonus = gameState.char.combatAffixes[`crit_after_break`].value;
    rawCritChance = getCritWithBonusAfterBreak(rawCritChance, critBonus);
    //console.log(`raw crit chance after break`, rawCritChance, critBonus);
  }
  
  
  const isExhausted = gameState.resources.staminaState.fatigue === "exhausted" || gameState.resources.staminaState.fatigue === "critical";
   
  if(isExhausted && gameState.char.combatAffixes[`crit_exhausted`]) {
    const critBonus = gameState.char.combatAffixes[`crit_exhausted`].value;
    rawCritChance += critBonus;
    //console.log(`raw crit chance after exhausted`, rawCritChance, critBonus);
  }                

  if(gameState.char.combatAffixes[`crit_while_energy_fatique`] && gameState.combat.energyBonus.critBonus.isActive) {
    const critBonus = gameState.char.combatAffixes[`crit_while_energy_fatique`].value;
    rawCritChance += critBonus;
    //console.log(`raw crit chance after energy fatique`, rawCritChance, critBonus);
  }
  
  if(gameState.char.combatAffixes[`crit_while_bleed`] && enemy.bleed) {
    const critBonus = gameState.char.combatAffixes[`crit_while_bleed`].value;
    rawCritChance += critBonus;
    //console.log(`raw crit chance after bleed`, rawCritChance, critBonus);
  }

  if(gameState.char.combatAffixes[`crit_per_control_stack`] && gameState.combat.controlBonus.critBonus.isActive) {
    const critBonus = gameState.combat.controlBonus.critBonus.accumulate;
    rawCritChance += critBonus;
    //console.log(`raw crit chance after control`, rawCritChance, critBonus);
  }

  if(gameState.char.combatAffixes[`crit_missing_hp`]) {
    const char = gameState.char;
    const critBonus = gameState.char.combatAffixes[`crit_missing_hp`].value;
    const missHp = char.maxHp - char.hp;
    //const critMultiplier = (missHp / char.maxHp) * 100;
    const missingRatio = missHp / char.maxHp;
    //const stacks = Math.floor(critMultiplier / 10);

    //rawCritChance += critBonus * stacks;
    rawCritChance += critBonus * (missingRatio * 10);

    //console.log(`raw crit chance after missHp, critMultiplier, stacks, missHp`, rawCritChance, critMultiplier, stacks, missHp);
    //console.log(`raw crit chance after missHp, missingRatio, missHp`, rawCritChance, missingRatio, missHp);
  }
  
  if(gameState.char.combatAffixes[`crit_vs_armor_break`] && enemy?.armorBreak?.value) {
    const critBonus = gameState.char.combatAffixes[`crit_vs_armor_break`].value;
    rawCritChance += critBonus;
    //console.log(`raw crit chance after armor break`, rawCritChance, critBonus);
  }


  
  const effectiveCritChance = getEffectiveCritChance(rawCritChance);
  const roll = Math.random() * 100;
  let critBonusPercent = player.critDmg;
  
  //console.log(`raw crit chance and damage`, rawCritChance, critBonusPercent);
  //console.log(`effectiveCritChance and damage`, effectiveCritChance, critBonusPercent);
  
  if(!noCrit) {
    //combat.playerBlock.nextAttackGuaranteedCrit = true;
    if (roll <= effectiveCritChance || combat.playerBlock.nextAttackGuaranteedCrit) {
      
      if(combat.playerBlock.nextAttackGuaranteedCrit) {
        critBonusPercent = getCritBonus(player.blockPower) * 100;
      }
      
      let critMultiplier = 1 + critBonusPercent / 100;
      
      if (getStaminaRatio() <= 0) {
        critMultiplier *= 0.6;
      }
      
      if(enemy.vulnerable){
        critMultiplier *= 1.25;
      }
      
      if(gameState.combat.weakPoint.isActive) {
        critMultiplier *= gameState.combat.weakPoint.critDmg;
        
        addWeaponMasteryExp(`duelist`, 5, `weak-point-crit`);
      }
      
      const precisionCritDmgFactor = 1 + (gameState.combat.perfectChainBlock.critDmg / 100);
      critMultiplier *= precisionCritDmgFactor;
      
     // console.log(`critBonusPercent`, critBonusPercent, critMultiplier);

      onCrit();
      
      if(gameState.char.combatAffixes[`stamina_on_crit`]) {
        const staminaGained = gameState.char.combatAffixes[`stamina_on_crit`].value;
        gainStamina(staminaGained);
        //showReward(`+${staminaGained.toFixed(0)} ${t("stamina_on_kill_reward")}`, 2100);
        showStaminaPopup(staminaGained);
      }

      if(gameState.char.combatAffixes[`crit_grant_dodge`]) {
        gameState.combat.critBonus.dodgeBonus.expiresAt = getGameTime() + 4000;
        gameState.combat.critBonus.dodgeBonus.isActive = true;
      }

      if(gameState.char.combatAffixes[`armor_break_on_crit`]) {
        const value = gameState.char.combatAffixes[`armor_break_on_crit`].value;
        const armorBreakRoll = Math.random() * 100;
        
        if(armorBreakRoll < 99) {
          let powerBonus = 1;
          if(gameState.char.combatAffixes[`armor_break_effect`]) {
            powerBonus = 1 + (gameState.char.combatAffixes[`armor_break_effect`].value / 100);
          }

          applyArmorBreak(enemy, 0.25, 3);
          //showReward(`-${(25 * powerBonus).toFixed(1)}% ${t("break_defense_reward")}`, 2300);
        }
       }

      
      
     // console.error(`baseDamage and critMultiplier`, baseDamage, critMultiplier);
      combat.playerBlock.nextAttackGuaranteedCrit = false;
      
      playSound(`crit`, 0.4);
      
      //const enemy = gameState.world.exploreOptions[gameState.world.selectedSlotIndex]?.enemyData;

      spawnEffect("crit", enemy.dom.slot);
      
      return {
        damage: Math.floor(baseDamage * critMultiplier),
        isCrit: true,
        critMultiplier
      }; 
    }
  }
  
  return {
    damage: Math.floor(baseDamage),
    isCrit: false,
    effectiveCritChance
  };
}

function startBlock() {
  let staminaState = gameState.resources.staminaState;

//  console.error("startBlock staminaState.disabled", staminaState.disabled);

  if (staminaState.disabled) return false;

  isBlocking = true;

  lockActions({ duration: 200, reason: "block", allow: [`attack`, `potion`, `block`] });
  
  playSound(`turtle-up`, 1.3, 1, 0.4);
  
  skillsOff(); 
  
    
  if(gameState.char.combatAffixes[`defensive_stance_gain_def`]) {
    const gainedDef = gameState.char.combatAffixes[`defensive_stance_gain_def`].value;
    //console.error(`start def while blocking`);
    gameState.combat.blockingBonus.defBonus.isActive = true;
    //gameState.combat.activeBonus.def += gainedDef;
    //showBuff(`def`, gameState.combat.activeBonus.def);
    gameState.combat.activeBonus.defSources.defensiveStance = gainedDef;
    recalculateDefenseBonus();
  }
  
  blockDrainInterval = setInterval(() => {
    if (!isBlocking) return;
    
    if(staminaState.disabled) return;
    
    if(gameState.char.combatAffixes[`def_per_sec_while_blocking`]) {
      const defBonus = gameState.char.combatAffixes[`def_per_sec_while_blocking`].value;// / 10;
      //console.log(`defBonus per sec`, defBonus);
      gameState.combat.guardBonus.defBonus.accumulate += defBonus;
      
      gameState.combat.activeBonus.defSources.perSecBlock = gameState.combat.guardBonus.defBonus.accumulate;
      recalculateDefenseBonus();
      //console.log(`defBonus per sec total before stop`, gameState.combat.guardBonus.defBonus.accumulate);
    }

    
   /* staminaState.current -= staminaState.blockDrainPerSecond / 10;

    if (staminaState.current <= 0) {
      staminaState.current = 0;
      deactivateDefensiveStance();
      //stopBlock();
      triggerStaminaBreak();
    }

    staminaState.lastSpendTs = performance.now();*/
    //saveStamina();
  }, 1000);

  return true;
}


function restoreDefensiveStanceRuntime() {
  const combat = gameState.combat;
  const playerBlock = combat.playerBlock;

  if (combat.flags.isCritical || !playerBlock?.active || playerBlock.mode !== "defensive") return false;

  // Restore runtime-only state without replaying activation effects or reapplying bonuses.
  isBlocking = true;
  lockActions({ duration: 200, reason: "block", allow: [`attack`, `potion`, `block`] });
  skillsOff();

  const blockButton = document.getElementById("attack-left");
  blockButton?.classList.add("turtle");

  if (blockDrainInterval) clearInterval(blockDrainInterval);
  blockDrainInterval = setInterval(() => {
    const staminaState = gameState.resources.staminaState;
    if (!isBlocking || staminaState.disabled) return;

    if (gameState.char.combatAffixes[`def_per_sec_while_blocking`]) {
      const defBonus = gameState.char.combatAffixes[`def_per_sec_while_blocking`].value;
      combat.guardBonus.defBonus.accumulate += defBonus;
      combat.activeBonus.defSources.perSecBlock = combat.guardBonus.defBonus.accumulate;
      recalculateDefenseBonus();
    }
  }, 1000);

  return true;
}

function stopBlock({ preserveCriticalLock = false } = {}) {
  isBlocking = false;

  if (!preserveCriticalLock) {
    unlockCriticalActions();
  }
  
  playSound(`turtle-down`, 1.4, 1, 0.4);
  
  skillsOn();
  
  if(gameState.char.combatAffixes[`defensive_stance_gain_def`]) {
    gameState.combat.blockingBonus.defBonus.isActive = false;
   // console.log(`stop def while blocking`);
  
    const value = gameState.char.combatAffixes["defensive_stance_gain_def"].value;
    //decreaseBonusDefBuff(value);
    
    gameState.combat.activeBonus.defSources.defensiveStance = 0;
    recalculateDefenseBonus();
     
    clearAllDiffs(`def`);
  }
  
  if(gameState.char.combatAffixes[`def_per_sec_while_blocking`]) {
    //console.log(`defBonus per sec total after stop`, gameState.combat.guardBonus.defBonus.accumulate);
    //decreaseBonusDefBuff(gameState.combat.guardBonus.defBonus.accumulate);
    
    gameState.combat.activeBonus.defSources.perSecBlock = 0;
    recalculateDefenseBonus();
    
    gameState.combat.guardBonus.defBonus.accumulate = 0;
    clearAllDiffs(`def`);
  }

  gameState.combat.counterStrike.isActive = false;
  
  if (blockDrainInterval) {
    clearInterval(blockDrainInterval);
    blockDrainInterval = null;
    saveStamina();
  }

  gameState.resources.staminaState.lastSpendTs = performance.now();
}

function drainStamina(delta) {
    
    if (!isBlocking) return;
  
    let staminaState = gameState.resources.staminaState;

    if(staminaState.disabled) return;
    
    if(gameState.combat.lastBastion.isActive) return;
  
   /* if(gameState.char.combatAffixes[`def_per_sec_while_blocking`]) {
      //gameState.combat.poiseBonus.atkSpdBonus.isActive = true;
      const defBonus = gameState.char.combatAffixes[`def_per_sec_while_blocking`].value;// / 10;
      //console.log(`defBonus per sec`, defBonus);
      //gameState.combat.activeBonus.def += defBonus;
      gameState.combat.guardBonus.defBonus.accumulate += defBonus * delta;
      //showBuff("def", gameState.combat.activeBonus.def);
      
      gameState.combat.activeBonus.defSources.perSecBlock = gameState.combat.guardBonus.defBonus.accumulate;
      //recalculateDefenseBonus();
      //console.log(`defBonus per sec total before stop`, gameState.combat.guardBonus.defBonus.accumulate);
    }*/
  
    //gameState.combat.counterStrike.isActive = true;
  
    staminaState.current -= staminaState.blockDrainPerSecond * delta * gameState.combat.ironWill.cost;// / 10;

    //console.log(`drain stamina`, gameState.combat.lastBastion.isActive);

  
    if (staminaState.current <= 0) {
      staminaState.current = 0;
      deactivateDefensiveStance();
      //stopBlock();
      triggerStaminaBreak();
    }

    staminaState.lastSpendTs = performance.now();
    //saveStamina();

}

function activateDefensiveStance() {
  const stats = gameState.combat.stats;
  const now = getGameTime();
  const player = getPlayerStats();
  let playerBlock = gameState.combat.playerBlock;
  
  if (playerBlock.cooldownUntil > now) return;
  //if (!playerHasStamina()) return;

  gameState.combat.activeRingMode = `guard`;
  stats.combo = 0;
  stats.comboReady = false;
  stats.nextHitMultiplier = 0;

  const { attackPenalty: penaltyDmg } = computeShieldPenalties(player.blockPower);

  const minusValue = (0 - 1) + (1 - penaltyDmg);
  
  showPercentDebuff(`dmg`, minusValue * 100); 
  
  resetGuardRing();

  // Do not persist a half-activated stance when stamina is temporarily disabled.
  if (!startBlock()) return false;

  playerBlock.active = true;
  playerBlock.mode = "defensive";
  skillsOff();

  //playerBlock.damageReduction = rollDefensiveReduction();
  
  const timedBlockReduction = getTimedBlockReduction(player.blockPower);
  const finalBlockReduction = getStaminaNormalBlockReduction(timedBlockReduction);
  
  const damageReduction = getDefensiveBlockReduction(player.blockPower);
  
  showOutcome("normal",  `${t("turtle_outcome")}`);
  showReward(`${(damageReduction * 100).toFixed(0)}% ${t("dmg_reduction_reward")}`);
  
  if (gameState.char.combatAffixes[`loh_while_blocking`]) {
    gameState.combat.blockingBonus.lohBonus.isActive = true;
  }

  if (gameState.char.combatAffixes[`bleed_duration_while_blocking`]) {
    gameState.combat.blockingBonus.bleedBonus.isActive = true;
  }

  saveGame();
  
  /*if(!combatState.isCritical) {
    lockActions({ duration: 230, reason: "block", allow: [] });
  }*/
  
 // console.error("Postawa Obronna AKTYWNA");
}

function deactivateDefensiveStance({ criticalTransition = false } = {}) {
  const blockButton = document.getElementById("attack-left");
  //const blockButton = document.getElementById("attack-left").querySelector(".attack-button");
  let playerBlock = gameState.combat.playerBlock;

  stopBlock({ preserveCriticalLock: criticalTransition });
  
  showPercentDebuff(`dmg`, 0); 

  //gameState.combat.activeRingMode = ``;
  
  gameState.combat.lastBastion.isActive = false;
  
  playerBlock.active = false;
  //playerBlock.mode = null;
  
  const COOLDOWN = 3000;
  playerBlock.cooldownUntil = criticalTransition ? 0 : getGameTime() + COOLDOWN;
  //playerBlock.cooldownRemaining = COOLDOWN;
  //playerBlock.cooldownPaused = false;
  
  //blockButton.classList.remove(`active`);
  blockButton.classList.remove(`turtle`);

  if (gameState.char.combatAffixes[`loh_while_blocking`]) {
    gameState.combat.blockingBonus.lohBonus.isActive = false;
  }
  
  if (gameState.char.combatAffixes[`bleed_duration_while_blocking`]) {
    gameState.combat.blockingBonus.bleedBonus.wasAdded = false;
    gameState.combat.blockingBonus.bleedBonus.isActive = false;
  }

  if (!criticalTransition) saveGame();

  //console.error("Postawa Obronna WYŁĄCZONA");
}

const TIMED_DURATION = 600;
const PERFECT_START = 200;//200
const PERFECT_END = 320;//320
const PERFECT_CENTER = TIMED_DURATION / 2; 

function executeTimedBlock() {
  //console.error(`enter execute timed block, isCritical`, perfectBlockTimingActive, gameState.combat.flags.isCritical);

  if(!perfectBlockTimingActive) return;

  //console.error(`after return execute timed block`, gameState.combat.flags.isCritical);
  
  const blockButton = document.getElementById("attack-left");
  
  const enemy = gameState.world.exploreOptions[gameState.world.selectedSlotIndex]?.enemyData;
  //const result = executeEnemyIntent(enemy);
  
  let playerBlock = gameState.combat.playerBlock;
  
  const now = getGameTime();
  
  //if (playerBlock.cooldownUntil > now) return;
  
 // console.error(`executed timed block`);
  const player = gameState.char;

  //const blockButton = document.getElementById("attack-left");

  // During Critical State keep the selected discipline; defensive mode is
  // interpreted as timed only for this one finisher resolution.
  if (!gameState.combat.flags.isCritical) {
    playerBlock.mode = "timed";
  }
  playerBlock.active = true;
  playerBlock.activePaused = false;

  /*playerBlock.startTime = now;
  playerBlock.endTime = now + TIMED_DURATION;
  playerBlock.lastResult = null;
  playerBlock.activeRemaining = TIMED_DURATION;*/
  
  if (gameState.combat.flags.isCritical) {
    performEnemyFinisherAttack(enemy, gameState.world.selectedSlotIndex);
  } else {
    enemy.attackState.result = executeEnemyIntent(enemy);
    //console.error(`enemy state dmg multiplier`, enemy.attackState.result.dmgMultiplier);
    
    if (enemy.attackState.result.type === "skill") {
        //console.error(`state.result.type (skill)`, state.result.type);
        executeEnemySkill(
          enemy,
          enemy.intent.skillId
        );
      } else {
        performIntentAttack(enemy, gameState.world.selectedSlotIndex, {multiplier: enemy.attackState.result.dmgMultiplier});
      }
  }
  
  //blockButton.classList.add(`timed`);

  if(!gameState.combat.flags.isCritical) {
    lockActions({ duration: 230, reason: "block", allow: [] });
  }

}

function activateTimedBlock() {
  //if (!canPerformAction()) return;
  //console.error(`enter activate timed block`, gameState.combat.playerBlock.cooldownUntil > getGameTime());
  
  const player = gameState.char;
  const totalDuration = TIMED_DURATION * gameState.combat.openingStrike.windUpMultiplier;
  let playerBlock = gameState.combat.playerBlock;
  
  const now = getGameTime();
  
  if(!gameState.combat.flags.isCritical) {
    if (playerBlock.cooldownUntil > now) return;
  }
  
 // console.error(`timed block activated`);
  
  //const blockButton = document.getElementById("attack-left");

 /* playerBlock.mode = "timed";
  playerBlock.active = true;
  playerBlock.activePaused = false;*/

  playerBlock.startTime = now;
  playerBlock.endTime = now + totalDuration;
  playerBlock.lastResult = null;
  playerBlock.activeRemaining = totalDuration;
  
  //playSound(`timed-block`, 0.4);
  
  //triggerSlowMo(0.35, 300);
  //slowMoAlert();
  //slowMoDecision();
  //slowMoImpact();
  
  //blockButton.classList.add(`timed`);
  
  //const { start, end } = getPerfectWindowRange(player);
  //showTimedBlockUI(0, TIMED_DURATION, start, end);
  showTimedBlockUI(player);
  
  /*if(!gameState.combat.flags.isCritical) {
    lockActions({ duration: 230, reason: "block", allow: [] });
  }*/
  
  //console.error("Blok Taktyczny AKTYWNY");
}


function resolveTimedBlock(damage, player, enemy) {
  const now = getGameTime();
  const elapsed = now - gameState.combat.playerBlock.startTime;
  //const elapsed = getGameTime() - combat.playerBlock.logicStartTime;
  let playerBlock = gameState.combat.playerBlock;
  const expeditionLevelStats = gameState.expedition.modes[gameState.world.expeditionMode].level;
  const expeditionRunStats = gameState.expedition.modes[gameState.world.expeditionMode].run;

  gameState.combat.flags.isBlocked = true;
  
  //const errorMs = Math.abs(elapsed - PERFECT_CENTER);  
  const offset = Math.abs(elapsed - (PERFECT_CENTER * gameState.combat.openingStrike.windUpMultiplier));  
  
  const { perfect, normal, miss } = getBlockWindows(player);
  
  const perfectCooldown = getTimedBlockCooldown(player.blockPower);

  // Critical State uses Perfect Block only to survive the finisher. Do not
  // trigger ordinary block refunds, affixes, rewards, mastery, or chain effects.
  if (gameState.combat.flags.isCritical) {
    if (offset <= perfect) {
      endTimedBlock("perfect", perfectCooldown);
      playSound("perfect", 0.38);
      showOutcome("perfect", `${t("perfect_outcome")}`);
      return 1.0;
    }

    if (offset <= normal) {
      const timedBlockReduction = getTimedBlockReduction(player.blockPower);
      const finalBlockReduction = getStaminaNormalBlockReduction(timedBlockReduction);
      endTimedBlock("normal", 3500);
      playSound("normal", 0.40);
      showOutcome("normal", `${t("good_outcome")}`);
      return finalBlockReduction;
    }

    endTimedBlock("miss", 3500);
    showOutcome("miss", `${t("miss_outcome")}`);
    return 0;
  }
 // console.error(`offset, perfect, normal`, offset, perfect, normal);

  if (offset <= perfect) {
    const refund = getPerfectBlockRefund(STAMINA_COST.TIMED_BLOCK, offset, player.blockPower) 
    let staminaState = gameState.resources.staminaState;
   // console.error(`refund`, refund);
    
    //addWeaponMasteryExp(`duelist`, 10, `perfect-block`);
     
    staminaState.current = Math.min(
        staminaState.max,
        staminaState.current + refund
    );
     
    if(gameState.world.mode === `expedition`) {
      expeditionLevelStats.perfectBlock++;
      expeditionRunStats.perfectBlock++;
    }
    
    if(gameState.char.combatAffixes[`perfect_block_restore_hp`]) {
      const restoredHpValue = gameState.char.combatAffixes[`perfect_block_restore_hp`].value;
      healPlayer(restoredHpValue);
    }
    
    if(gameState.char.combatAffixes[`perfect_block_gain_def`]) {
      const gainedDef = gameState.char.combatAffixes[`perfect_block_gain_def`].value;
      gameState.combat.perfectBlockBonus.defBonus.expiresAt = now + 5000;
      //console.error(`perfect_block_gain_def`, gainedDef);
      gameState.combat.perfectBlockBonus.defBonus.isActive = true;
      //gameState.combat.activeBonus.def += gainedDef;
      //showBuff(`def`, gameState.combat.activeBonus.def);
      gameState.combat.activeBonus.defSources.perfectBlock = gainedDef;
      recalculateDefenseBonus();
    }
    
    if(gameState.char.combatAffixes[`perfect_block_grant_stamina`]) {
      const gainedStamina = gameState.char.combatAffixes[`perfect_block_grant_stamina`].value;
      gainStamina(gainedStamina);
      //showReward(`+${gainedStamina.toFixed(0)} ${t("stamina_on_kill_reward")}`, 2100);
      showStaminaPopup(gainedStamina);
    }

    if(gameState.char.combatAffixes[`perfect_block_missing_hp`]) {
      const value = gameState.char.combatAffixes[`perfect_block_missing_hp`].value;
      healPlayer(value, true);
    }
 
    if(gameState.char.combatAffixes[`perfect_block_atkspd`] && !gameState.combat.perfectBlockBonus.atkSpdBonus.isActive) { 
      gameState.combat.perfectBlockBonus.atkSpdBonus.expiresAt = getGameTime() + 4000;
      gameState.combat.perfectBlockBonus.atkSpdBonus.isActive = true;
      const atkSpdBonus = gameState.char.combatAffixes[`perfect_block_atkspd`].value;
      gameState.combat.activeBonus.atkSpd += atkSpdBonus;
      
      updateStatusPlayerUI(enemy);
    }
    
    if(gameState.char.combatAffixes[`perfect_block_armor_break`]) {
      const value = gameState.char.combatAffixes[`perfect_block_armor_break`].value;
      const armorBreakValue = value / 100;
      
      let powerBonus = 1;
      if(gameState.char.combatAffixes[`armor_break_effect`]) {
        powerBonus = 1 + (gameState.char.combatAffixes[`armor_break_effect`].value / 100);
      }
 
      applyArmorBreak(enemy, armorBreakValue, 4);
      //showReward(`${t("break_defense_reward")} -${((armorBreakValue * powerBonus) * 100).toFixed(0)}%`);
    }

    if(gameState.char.combatAffixes[`perfect_block_bleed`]) {
      const value = gameState.char.combatAffixes[`perfect_block_bleed`].value;
      const bleedValue = value / 100;
      applyBleed(enemy, bleedValue, 3);
    }

    if(gameState.char.combatAffixes[`perfect_block_remove_energy_fatigue_stack`]) {
      if(gameState.combat.stats.energyFatigueStack > 0) {      
       // console.error(`remove energy fatique stack`);
        gameState.combat.stats.energyFatigueStack--;
        showReward(`-1 ${t("remove_fatique_stack")}`);
      } 
    }
    
    const eq = gameState.char?.equipment || {};
    const weapon = eq[`weapon`];
  
    if (weapon?.baseName === `Długi Miecz`){
      longswordOnPerfect();
    }
    
    onPerfectBlock();
    playSound(`perfect`, 0.38);
    tryTriggerBlockReward(damage, player, enemy);
    
    //slowMoImpact();
    //hitStop(60);
    
    tryInterruptEnemy(enemy, `perfect-block`);
    
    gameState.combat.flags.isPerfectDmgBonus = true;
    
    if(gameState.char.bonus.perfectChainBonus) {
      gameState.combat.perfectChainStacks++;
      gameState.combat.perfectBonusDmgNextHit = true;
      // showReward(`${t("perfect_counterattack_reward")} x${gameState.combat.perfectChainStacks}`);
    }
    
    endTimedBlock("perfect", perfectCooldown);
    showOutcome("perfect", `${t("perfect_outcome")}`);
    
    // Critical State Perfect Block is a rescue, not a Duelist progression event.
    if (!gameState.combat.flags.isCritical) {
      extendPerfectBlockChain(playerBlock);
    }
   
    if (gameState.combat.parryMaster?.isActive) {
      const stackChain = gameState.combat.playerBlock.stackChain;
      const reduction = gameState.combat.parryMaster.reduce * stackChain;
      const shieldReduction = gameState.combat.parryMaster.shieldReduce * stackChain;
    
      if(gameState.combat.precision.buffMultiplier > 1) {
          reduction *= gameState.combat.precision.buffMultiplier;
          addWeaponMasteryExp(`duelist`, 2, `reduce-cooldown-buff`);
      }
      
      updateStatusPlayerUI(enemy);
      
     // console.log(`parry master perfect block`, reduction, stackChain);
      
      gainStamina(5 * stackChain);
  
      for (const skillId in skillCooldownState) {
        if (skillId === "parry-master") continue;
        
        reduceSkillCooldown(skillId, reduction);
        
        addWeaponMasteryExp(`duelist`, 3, `parry-master`);

        //reduceShieldCooldown(shieldReduction);
        
        gameState.combat.parryMaster.remainingMs = 4000;
      }
    }
    
    if(gameState.combat.openingStrike.windUpMultiplier > 1) {
      addWeaponMasteryExp(`duelist`, 6, `opening-strike`);
    }
    
    //showReward(`100% Redukcji Obrażeń`);
    return 1.0; // 100% redukcji
  }
  
  if (offset <= normal) {
    
    const timedBlockReduction = getTimedBlockReduction(player.blockPower);
    let finalBlockReduction = getStaminaNormalBlockReduction(timedBlockReduction); 
 
    let normalCooldown = 3500;
    
    addWeaponMasteryExp(`duelist`, 4, `normal-block`);
    
    if(gameState.char.bonus.blockReductionBonus) {
      const bonus = gameState.char.bonus.blockReductionBonus / 100;
      finalBlockReduction *= 1 + bonus;
     // normalCooldown = gameState.char.bonus.blockCooldownBonus * 1000;
      //console.error(`bonus`, bonus);

      normalCooldown *= 1 - bonus;
    }
    
    //console.error(`NORMAL BLOCK COOLDOWN!`, normalCooldown);
    playSound(`normal`, 0.40);
    endTimedBlock("normal", normalCooldown);
    //console.error(`NORMAL BLOCK!`);
    showOutcome("normal", `${t("good_outcome")}`);
       
    if(gameState.combat.perfectChainStacks) {
      gameState.combat.perfectChainStacks--;
      //showReward(`Perfekcyjny Kontratak x${gameState.combat.perfectChainStacks}`);
    }
    
    reducePerfectBlockChain(playerBlock);

    showReward(`${(finalBlockReduction * 100).toFixed(0)}% ${t("dmg_reduction_reward")}`);
    return finalBlockReduction;
    //return 0.6; // 60% redukcji
  }

  reducePerfectBlockChain(playerBlock);
  
  playerBlock.lastResult = "miss";
  playerBlock.cooldownUntil = now + 3500;
  
  endTimedBlock("miss", 3500);
  showOutcome("miss", `${t("miss_outcome")}`);
  
  if(gameState.combat.perfectChainStacks) {
      gameState.combat.perfectChainStacks = 0;
    }
  
  return 0;
}

function applyBlock(incomingDamage, player, enemy) {
  let playerBlock = gameState.combat.playerBlock;
 // console.error(`enter apply block`, playerBlock.active);

  if (!playerBlock.active) return incomingDamage;

  //console.error(`player.block`, player.blockPower);
  const damageReduction = getDefensiveBlockReduction(player.blockPower);
  const reduced = incomingDamage * (1 - damageReduction);

  if (playerBlock.mode === "timed" || (playerBlock.mode === "defensive" && gameState.combat.flags.isCritical)) {
    const damageMultiplierReduced = resolveTimedBlock(incomingDamage, player, enemy);
    
    //console.error(`dmg multiplier in normal block`, damageMultiplierReduced);
    return incomingDamage * (1 - damageMultiplierReduced);
  }

  return Math.floor(reduced);
}

function showOtherNonCombatElements(enemy) {
  const world = gameState.world;
  const progressBar = document.getElementById("progress-container");
  const arrows = document.querySelector(".arrows-center");
  const questBtn = document.getElementById("quest-button");
  const storeBtn = document.getElementById("store-button");
  const enemyInfo = document.querySelector(".enemy-info");
  
  if(enemy.type === `mini_boss`) {
    enemyInfo.style.opacity = `1`;
  }
  
  progressBar.style.opacity = `1`;
  arrows.style.opacity =`1`;
  const testBtn = document.getElementById("test-holder");
  if (testBtn) testBtn.style.opacity = "1";
  if(world.mode === `story`) {
    questBtn.style.opacity = `1`;
  } else {
    storeBtn.style.opacity = `1`;
  }
}

function exitCombat() {
  const char = gameState.char;
  const world = gameState.world;
  const slotIndex = world?.selectedSlotIndex;
  const enemy = Number.isInteger(slotIndex)
    ? world.exploreOptions?.[slotIndex]?.enemyData
    : null;

  // End all timers and delayed callbacks owned by the finished encounter.
  if (typeof clearSkillEffectTimeouts === "function") clearSkillEffectTimeouts();
  if (typeof clearCombatTimers === "function") clearCombatTimers();
  if (typeof clearAllPlayerDots === "function") clearAllPlayerDots(enemy);

  const combat = gameState.combat;
  if (combat.playerMark) {
    combat.playerMark.isActive = false;
    combat.playerMark.dmgTaken = 0;
    combat.playerMark.atkspd = 0;
  }
  for (const key of ["enemyAtkspdBuff", "enemyDmgReduction", "enemyDmgBuff"]) {
    if (combat[key]) {
      combat[key].isActive = false;
      combat[key].value = 0;
    }
  }
  cancelCombatTimer("player-status:stun");
  cancelCombatTimer("player-status:slow");
  if (typeof playerAttackCooldown !== "undefined") {
    if (playerAttackCooldown.isStunActive && typeof resumePlayerAttack === "function") {
      resumePlayerAttack();
    }
    playerAttackCooldown.isStunActive = false;
    if (playerAttackCooldown.slow) playerAttackCooldown.slow.active = false;
  }
  document.getElementById("player-cooldown-fill")?.classList.remove("stun", "slow");

  char.inCombat = false;
  char.lastRegenTs = Date.now();
  char.regenAllowedAt = Date.now() + 3000;
  gameState.resources.staminaState.inCombat = false;
  
  hidePlayerAvatar();
  vsSymbolAnimationHide();
  
  const expBar = document.getElementById("exp-bar-container");
  expBar.classList.remove("hud-mastery-mode");
}





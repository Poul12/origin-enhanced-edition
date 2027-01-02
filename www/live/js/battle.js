let allItems = [];
let lastLoot = [];
let selectedItem = null;
let selectedItemId = null;
let selectedSource = null;
//let isInitializing = false;
let potionStreak = null;

// Keep the per-enemy lookup weak; track active timer IDs separately for teardown.
const reengageCountdownIntervals = new WeakMap();
const activeReengageCountdownIntervals = new Set();

function clearReengageCountdownIntervals() {
  for (const interval of activeReengageCountdownIntervals) {
    clearInterval(interval);
  }
  activeReengageCountdownIntervals.clear();
}

function isEnemyReengageLocked(enemy, now = Date.now()) {
  return Boolean(enemy?.reengageLockedUntil && enemy.reengageLockedUntil > now);
}

function updateEnergyTestButton() {
  const energyState = gameState.resources.energyState;
  const btn = document.getElementById("energy-test-btn");
  if (!btn) return;

  btn.style.backgroundColor = energyState.noEnergyUse ? "limegreen" : "red";
  btn.textContent = energyState.noEnergyUse ? "E✓" : "E";
  btn.title = energyState.noEnergyUse
    ? "Tryb testowy energii: aktywny"
    : "Tryb testowy energii: wyłączony";
}

function updateBypassEnemyCheckTestButton() {
  const world = gameState.world;
  const btn = document.getElementById("bypass-enemy-test-btn");
  if (!btn) return;

  const enabled = world.bypassEnemyCheck === true;
  btn.style.backgroundColor = enabled ? "limegreen" : "#7a2525";
  btn.textContent = enabled ? "T✓" : "T";
  btn.title = enabled
    ? "Tryb testowy progresji: aktywny (pomija przeciwników i wymagania questowe)"
    : "Tryb testowy progresji: wyłączony";
}

function toggleBypassEnemyCheckTestMode() {
  const world = gameState.world;
  const enabled = world.bypassEnemyCheck !== true;

  // Non-enumerable property keeps routine JSON saves from persisting test mode.
  Object.defineProperty(world, "bypassEnemyCheck", {
    value: enabled,
    writable: true,
    configurable: true,
    enumerable: false
  });

  updateBypassEnemyCheckTestButton();
}

const slotTypeWeights = [
  { type: "enemy",   weight: 86 },
  { type: "chest",   weight: 7 },
  { type: "shrine",  weight: 7 }
];


// ——— MEMORY ———

function loadState() {
  const world = gameState.world;

  // Testowy bypass ma zawsze startować wyłączony i nie trafiać do JSON save.
  Object.defineProperty(world, "bypassEnemyCheck", {
    value: false,
    writable: true,
    configurable: true,
    enumerable: false
  });
  updateBypassEnemyCheckTestButton();

  restoreBuffsAfterReload();
  restoreFirecampState();
  
  updateEnergyTestButton();
  
  showNavigateButtons();
  if (world.bossDefeatedState.isBossDefeated && world.currentStepIndex + 1 >= world.locationSteps.length) {
    hideGoBackButton();
  }
    
  if (world.battleState.quests) {
    const active = Object.values(world.battleState.quests).filter(q => q.state === "active");
   // console.log("🔹 Aktywne questy:", active);
  }
    
     // 🔄 MIGRACJA: upewnij się, że każdy krok ma lootItems
    for (const step of world.locationSteps) {
      if (!Array.isArray(step.lootItems)) {
        // jeśli ktoś kiedyś wrzucił loot do exploreOptions
        if (Array.isArray(step.exploreOptions) && step.exploreOptions.lootItems) {
          step.lootItems = step.exploreOptions.lootItems;
          delete step.exploreOptions.lootItems;
        } else {
          step.lootItems = [];
        }
      }
    }

    if (world.locationSteps.length > 0) {
      initializeProgressBar(world.locationSteps);
    }

    if (world.locationSteps[world.currentStepIndex]?.exploreOptions) {
      world.exploreOptions = world.locationSteps[world.currentStepIndex].exploreOptions;
      //console.log("loading lootItems", world.locationSteps[world.currentStepIndex].lootItems);
    } else {
      world.exploreOptions = [];
    }

    if(world.isMinibossLastStep && !world.bossDefeatedState.isBossDefeated && world.currentStepIndex + 1 >= world.locationSteps.length) {
      //console.log("isMiniboss last step");
      hideNavigateButtons();
      /*const prevBtn = document.getElementById("prev-btn");
      const nextBtn = document.getElementById("next-btn");
      prevBtn.classList.add(`hidden`);
      if(!world.bossDefeatedState.isBossDefeated){
        console.log("!isBossDefeated");
        //nextBtn.classList.add(`hidden`);
      } else {
        //showNavigateButtons();
      }*/
    } 
    
   // console.log("🔁 Stan gry załadowany:");
  
    renderStats();
    updateLocationName();
   // syncStepEnemies(world.currentStepIndex);
    renderOptions();
    updateQuestNotification();
    updateQuestShortInfo();
    renderLoots();
    showEnemyDialogBox();
    restoreActionLock();
    updateActionLockUI();
    restoreAttackCooldownAfterLoad();

    if (
      world.inCombat &&
      world.selectedSlotIndex !== null &&
      !appState.resolveInterruptedCriticalDeathOnEnter
    ) {
      restoreCombat();
    }

    // Fallback: if Recovery could not enter restoreCombat (for example, a missing
    // selected slot), release the clock freeze instead of trapping the game paused.
    if (appState.resumeInterruptedCombatOnEnter === true) {
      appState.resumeInterruptedCombatOnEnter = false;
      resumeCombat();
    }

    //console.error("After load playerBlock.cooldownPaused:", combat.playerBlock.cooldownPaused);
}


function toggleEnergyTestMode() {
  const energyState = gameState.resources.energyState;
  energyState.noEnergyUse = !energyState.noEnergyUse;

  updateEnergyTestButton();
  saveGame();
}

function areAllEnemiesDefeated(step = null) {
  const world = gameState.world;

  if (world.bypassEnemyCheck) return true;
   
  if (!step) step = world.locationSteps[world.currentStepIndex];
  if (!step || !Array.isArray(step.exploreOptions)) return false;

  //console.log(`areAllEnemiesDefeated`, step);
  
  return step.exploreOptions
    .filter(opt => opt.type === "enemy" || opt.type === "mini_boss" || opt.type === "boss" || opt.type === "elite" || opt.type === "story_event" || opt.type === "story_enemy")
    .every(opt => opt.used);
}

function checkIfGameIsSaved() {
  const world = gameState.world;

  if (!world) return;

  //console.log("check saved");

  if(world.mode === "expedition"){
    checkExpeditionState();
    return;
  }
  
  if(world.mode === "sandbox" || world.mode === "adventure"){
    checkSandboxState();
    return;
  }

  checkStoryState();
}


function checkStoryState() {
  const world = gameState.world;

  if (world) {
    //console.log(`check saved`);
    // Jeśli wchodzimy w NOWY region → nadpisz stary stan nowym poziomem
    if (world.isStartNewRegion && world.selectedRegionId) {
     // console.log(`▶ Nowy region (${world.selectedRegionId}) — start nowego poziomu`);
      world.isInitializing = true;
      world.isStartNewRegion = false;
      world.bossDefeatedState.isBossDefeated = false;
      //if(world.mode === "adventure") updateLocationForLoop();
      startLevel();
      renderStats();
      loadFirstStep();
      renderOptions();
      showEnemyDialogBox();
      initStamina();
      saveGame();
      return;
    }

    // Jeśli mamy stan i NIE jest to nowy region → wczytaj zapis
    if (!world.isStartNewRegion && world.locationSteps && world.locationSteps.length > 0) {
      //console.log("🔁 Wczytywanie stanu gry...");
      //console.log("isBossDefeated", world.bossDefeatedState.isBossDefeated);
      loadState();
      return;
    }
  }

}

function checkExpeditionState(){
  const world = gameState.world;

  if(world.isStartNewRegion){
    //console.error(`world.isStartNewRegion in check`, world.isStartNewRegion);
    world.isInitializing = true;
    world.isStartNewRegion = false;
    //console.error(`checkExpeditionState region`, world.selectedRegionId);

    startExpeditionLevel();

    renderStats();
    loadFirstStep();
    renderOptions();
    showEnemyDialogBox();

    initStamina();

    saveGame();

    return;
  }

  if(world.locationSteps && world.locationSteps.length > 0){
    //console.error(`loadState in check`);
    loadState();
    return;
  }
}

function checkSandboxState(){
  const world = gameState.world;

  if(world.isStartNewRegion){
    world.isInitializing = true;
    world.isStartNewRegion = false;
    
    startSandboxLevel();
        
    renderStats();
    loadFirstStep();
    renderOptions();
    showEnemyDialogBox();

    saveGame();

    return;
  }

  if(world.locationSteps && world.locationSteps.length > 0){
    //console.error(`loadState in check`);
    loadState();
    return;
  }
}

// ——— EXPLORATION ———

function weightedRandom(options) {
  const totalWeight = options.reduce((sum, opt) => sum + opt.weight, 0);
  let r = Math.random() * totalWeight;

  for (const opt of options) {
    if (r < opt.weight) return opt.type;
    r -= opt.weight;
  }
  
  return options[options.length - 1]?.type; // fallback
}

function cloneEnemyForStep(enemy, stepIndex, slotIndex) {
  const clone = structuredClone(enemy); // 🔥 idealne tutaj

  clone.__stepIndex = stepIndex;
  clone.__slotIndex = slotIndex;

  // 🧹 WYTNJ wszystko czasowe
  clone.regen = null;
  clone.lastCombatTimestamp = null;
  clone.hpAtLastCombat = clone.currentHp;

  return clone;
}

function initializeExploreOptions(newStep) {
  const level = gameState.char.level || 1;
  const world = gameState.world;

  const story = getStoryConfig(world.currentLocation);
  
  if (!newStep.exploreOptions) {
    newStep.exploreOptions = newStep.contents.map((type, i) => {
      const opt = {
        type,
        used: false,
        chestOpened: false,
        chestItems: []
      };
      if (type === "enemy") {
        const forced = newStep.forcedAllEnemies;
      //  console.warn("step.forcedAllEnemies", forced);

        let enemy = forced 
            ? generateEnemy(level, false, forced)
            : generateEnemy(level);
        
        //enemy = rawEnemy = applyExpeditionScaling(rawEnemy, `expedition`);
       
        opt.enemyData = enemy;
        
        // 🔑 KLUCZOWE
        opt.enemyData.__stepIndex = world.currentStepIndex;
        opt.enemyData.__slotIndex = i;
      } else if (type === "elite") {
        const enemy = generateEliteEnemy(level);
        
        opt.enemyData = enemy;
        
        opt.enemyData.__stepIndex = world.currentStepIndex;
        opt.enemyData.__slotIndex = i;
      } else if (type === "shrine") {
        let shrine = pickRandomShrine();
        //console.log("renderuje shrine w initialize", shrine);
        opt.shrineData = pickRandomShrine();
      } else if (type === "chest") {
        let chest = getRandomChest();
       // console.log("renderuje chest w initialize", chest);
        opt.chestData = getRandomChest();
      } else if (type === "npc") {
        const locationKey = (world.currentLocation || "")
         .toLowerCase()
         .replace(/\s+/g, "_");

        const npcs = NPC_DATA[locationKey] || [];
        const indexInStep = i;
        
        const stepInjection = story.storyInjections?.[world.currentStepIndex];
       
        // 🆕 Pobierz ID z injection (pojedynczy NPC)
        const npcId = (stepInjection?.inject?.id || "").trim();

        // 🆕 Znajdź NPC po jego ID
        let npc = npcs.find(n => n.id === npcId);
        
        // Jeśli nie znaleziono — daj ostrzeżenie i weź cokolwiek, żeby nie wywalić gry
        if (!npc) {
          //console.warn(`NPC with id "${npcId}" not found in location "${locationKey}"`);
          npc = npcs[indexInStep] || npcs[npcs.length - 1];
        }
        
        opt.npcData = npc;
      } else if (type === "story_enemy") {
        const storyData = story.storyEnemies?.[world.currentStepIndex];
        //console.warn(`story.storyEnemies story_enemy`, storyData.enemyId);
        const forced = newStep.forcedEnemy;
        //console.warn(`step.forcedEnemy enemyData`, forced);
    
        opt.enemyData = forced 
            ? generateStoryEnemy(forced, level)
            : generateEnemy(level, true);
        
        // 🔑 KLUCZOWE
        opt.enemyData.__stepIndex = world.currentStepIndex;
        opt.enemyData.__slotIndex = i;
   
        let guaranteedDrop = storyData?.guaranteedDrop || null;
                
       // console.warn(`opt.enemyData, guaranteedDrop`, opt.enemyData.name, guaranteedDrop);
        
        opt.questId = storyData?.questId || null;
        opt.guaranteedDrop = storyData?.guaranteedDrop || null;
      } else if (type === "story_event") {
        opt.storyEvent = story.storyInjections?.[world.currentStepIndex]?.inject || {};
      }
      
      return opt;
    });
  }
}

function randomOpt() {
  const types = ["chest", "shrine", "enemy", "elite", "mini_boss", "boss", "npc"];
  const type = types[Math.floor(Math.random() * types.length)];

  const opt = {
    type,
    used: false,
    chestOpened: false,
    chestItems: []
  };

  if (type === "enemy") {
    const level = gameState.char.level || 1;
    opt.enemyData = generateEnemy(level);
  }

  return opt;
}

function renderActionButtons(opt, div, i) {
    // === 🔥 Dodaj przycisk walki / reengage lock ===
    const actionBtn = document.createElement("div");
    actionBtn.className = "reangage-countdown hidden";
    actionBtn.id = `reengage-btn-${i}`;
  
    const enemy = opt.enemyData;
    const isRunestoneGuardian = enemy.name === "runic_stone_guardian" && enemy.currentHp <= 2000;
  
    const now = Date.now();
      if (isEnemyReengageLocked(enemy, now)) {
          let remaining = Math.ceil((enemy.reengageLockedUntil - now) / 1000);
          actionBtn.disabled = true;
          div.classList.add("used", "disabled");
          actionBtn.classList.remove("hidden");
          actionBtn.innerText = `(${remaining}s)`;

          const previousInterval = reengageCountdownIntervals.get(enemy);
          if (previousInterval) {
              clearInterval(previousInterval);
              activeReengageCountdownIntervals.delete(previousInterval);
          }

          const interval = setInterval(() => {
              remaining--;
              updateSkillButtonsFatigueState();
              if (remaining > 0) {
                  actionBtn.innerText = `(${remaining}s)`;
              } else {
                  clearInterval(interval);
                  activeReengageCountdownIntervals.delete(interval);
                  if (reengageCountdownIntervals.get(enemy) === interval) {
                      reengageCountdownIntervals.delete(enemy);
                      skillsOn();
                      actionBtn.disabled = false;
                      opt.used = false;
                      div.classList.remove("used", "disabled");
                      actionBtn.classList.add("hidden");
                  }
              }
          }, 1000);

          reengageCountdownIntervals.set(enemy, interval);
          activeReengageCountdownIntervals.add(interval);
      } else if (opt.enemyData.currentHp <= 0 || isRunestoneGuardian) {
          opt.used = true;
          div.classList.add("used");
      } else {
          actionBtn.disabled = false;
          div.classList.remove("used");
          actionBtn.onclick = (e) => {
              e.stopPropagation();
              slotClicked(i);
          };
      }
    div.appendChild(actionBtn);
}           
      

async function fadeCombatHudOut(duration = 300) {
  const hud = document.getElementById("attack-dialog-box");
  if (!hud || typeof hud.animate !== "function") return;

  const currentOpacity = Number.parseFloat(getComputedStyle(hud).opacity);
  const animation = hud.animate(
    [{ opacity: Number.isFinite(currentOpacity) ? currentOpacity : 1 }, { opacity: 0 }],
    { duration, easing: "ease-in-out", fill: "forwards" }
  );
  try {
    await animation.finished;
  } catch (_) {
    // A newer scene transition may have replaced this animation.
  }
  hud.style.opacity = "0";
  hud.style.visibility = "hidden";
  animation.cancel();
}

function fadeCombatHudIn(delay = 0, duration = 850) {
  const hud = document.getElementById("attack-dialog-box");
  if (!hud || typeof hud.animate !== "function") return;

  hud.style.visibility = "visible";
  hud.style.opacity = "0";
  const animation = hud.animate(
    [{ opacity: 0 }, { opacity: 1 }],
    {
      duration,
      delay,
      easing: "cubic-bezier(.42,0,.58,1)",
      fill: "both"
    }
  );
  animation.onfinish = () => {
    hud.style.opacity = "";
    hud.style.visibility = "";
    animation.cancel();
  };
}

function animateSceneElementWithOverlay(sourceElement, targetElement, snapshot, fromRect, duration = 1650) {
  if (!sourceElement || !targetElement || !fromRect || typeof sourceElement.animate !== "function") return;

  const targetRect = targetElement.getBoundingClientRect();
  if (!fromRect.width || !fromRect.height || !targetRect.width || !targetRect.height) return;

  // Animate a visual snapshot in viewport coordinates. The real scene may
  // reflow freely underneath; it cannot move the snapshot before its motion.
  const overlay = document.createElement("div");
  overlay.className = "scene-transition-overlay";
  Object.assign(overlay.style, {
    position: "fixed",
    left: `${fromRect.left}px`,
    top: `${fromRect.top}px`,
    width: `${fromRect.width}px`,
    height: `${fromRect.height}px`,
    margin: "0",
    padding: "0",
    border: "0",
    transform: "none",
    // Keep the contact point at the character feet while slot height changes.
    transformOrigin: "50% 100%",
    pointerEvents: "none",
    overflow: "visible",
    zIndex: "9999",
    opacity: "1"
  });

  if (!snapshot) return;

  // The snapshot already contains the frozen computed styles from the
  // source scene at capture time. Do not copy styles from sourceElement here:
  // it is the live destination node after the layout switch, and its world/duel
  // styles would corrupt the old-scene snapshot (notably bars and slot layers).
  snapshot.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  snapshot.removeAttribute("id");
  [snapshot, ...snapshot.querySelectorAll("*")].forEach((node) => {
    node.style.transition = "none";
    node.style.animation = "none";
    node.style.pointerEvents = "none";
  });
  Object.assign(snapshot.style, {
    position: "absolute",
    left: "0",
    top: "0",
    width: `${fromRect.width}px`,
    height: `${fromRect.height}px`,
    margin: "0",
    transform: "none",
    transformOrigin: "top left",
    pointerEvents: "none"
  });
  overlay.appendChild(snapshot);
  document.body.appendChild(overlay);

  // Hide the live node only after the snapshot is in place.
  const oldVisibility = sourceElement.style.visibility;
  sourceElement.style.visibility = "hidden";

  const sx = targetRect.width / fromRect.width;
  const sy = targetRect.height / fromRect.height;

  // The enemy snapshot keeps the exploration shadow's computed offset, but
  // the destination duel slot uses a different bottom offset. Set the frozen
  // shadow to the destination offset before the overlay is scaled, and undo
  // that scale so its screen-space position matches the live duel shadow.
  const snapshotEnemyShadow = snapshot.querySelector(".enemy-shadow, .miniboss-shadow");
  const targetEnemyShadow = targetElement.querySelector(".enemy-shadow, .miniboss-shadow");
  if (snapshotEnemyShadow && targetEnemyShadow && Number.isFinite(sy) && sy > 0) {
    const targetBottom = Number.parseFloat(getComputedStyle(targetEnemyShadow).bottom);
    if (Number.isFinite(targetBottom)) {
      snapshotEnemyShadow.style.setProperty("bottom", `${targetBottom / sy}px`, "important");
    }
  }

  // Bottom-centre origin: compensate translation to preserve the exact target rect.
  const dx = targetRect.left - fromRect.left + (sx - 1) * fromRect.width / 2;
  const dy = targetRect.top - fromRect.top + (sy - 1) * fromRect.height;
  const animation = overlay.animate([
    { transform: "translate(0px, 0px) scale(1, 1)" },
    { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }
  ], {
    duration,
    easing: "cubic-bezier(.42,0,.58,1)",
    fill: "forwards"
  });

  animation.onfinish = () => {
    sourceElement.style.visibility = oldVisibility;
    overlay.remove();
    animation.cancel();
  };
  animation.oncancel = () => {
    sourceElement.style.visibility = oldVisibility;
    overlay.remove();
  };
}

function animateSceneElementFromRect(
  element,
  fromRect,
  duration = 1050,
  delay = 0,
  transitionToRestore = element?.style.transition ?? ""
) {
  if (!element || !fromRect || typeof element.animate !== "function") return;

  // The target layout must be measured only after CSS transitions have been
  // disabled. Otherwise getBoundingClientRect() returns an intermediate point
  // from the stylesheet's own transform transition, producing the visible
  // pre-movement jump followed by a second FLIP movement.
  element.style.transition = "none";
  void element.offsetWidth;
  const toRect = element.getBoundingClientRect();
  if (!toRect.width || !toRect.height) {
    element.style.transition = transitionToRestore;
    return;
  }

  const scaleX = fromRect.width / toRect.width;
  const scaleY = fromRect.height / toRect.height;
  const translateX = fromRect.left - toRect.left + (scaleX - 1) * toRect.width / 2;
  // .explore-slot uses transform-origin: center bottom in both scene
  // layouts. The vertical scale correction must therefore use the full
  // element height (bottom-anchored), not half-height (center-anchored).
  // The old half-height term created an index-dependent vertical jump because
  // each exploration slot has a different scale.
  const translateY = fromRect.top - toRect.top + (scaleY - 1) * toRect.height;
  const previousTranslate = element.style.translate;
  const previousScale = element.style.scale;

  // Pin the exact pre-layout geometry and let WAAPI perform the only movement.
  element.style.translate = `${translateX}px ${translateY}px`;
  element.style.scale = `${scaleX} ${scaleY}`;

  const animation = element.animate([
    {
      translate: `${translateX}px ${translateY}px`,
      scale: `${scaleX} ${scaleY}`
    },
    {
      translate: "0px 0px",
      scale: "1 1"
    }
  ], {
    duration,
    delay,
    easing: "cubic-bezier(.42,0,.58,1)",
    fill: "both"
  });
  animation.onfinish = () => {
    animation.cancel();
    element.style.translate = previousTranslate;
    element.style.scale = previousScale;
    element.style.transition = transitionToRestore;
  };
}

function renderOptions() {
  //console.log("renderuje sloty");
  const world = gameState.world;

  const step = world.locationSteps[world.currentStepIndex];
  const root = document.getElementById("explore-options");
  const sceneRoot = document.getElementById("combat-slots");
  const resources = gameState.resources;

  // Capture the current character containers before switching scene geometry.
  // The same FLIP transition is used in both directions (exploration <-> duel).
  const wasDuelLayout = !!sceneRoot?.classList.contains("duel-scene-layout");
  const isDuelLayout = !!world.inCombat;
  const sceneTransition = wasDuelLayout !== isDuelLayout;
  // Keep the document viewport pinned while the scene containers are reflowed.
  // This guard is also used on the return transition (not only startCombat).
  const sceneScrollX = window.scrollX;
  const sceneScrollY = window.scrollY;
  const restoreSceneViewport = () => {
    if (window.scrollX !== sceneScrollX || window.scrollY !== sceneScrollY) {
      window.scrollTo({ left: sceneScrollX, top: sceneScrollY, behavior: "instant" });
    }
  };
  const sceneScrollGuard = () => restoreSceneViewport();
  if (sceneTransition) window.addEventListener("scroll", sceneScrollGuard, { passive: true });
  const playerBeforeElement = sceneTransition
    ? document.getElementById("player-combat-slot")
    : null;
  const playerTransitionBefore = playerBeforeElement?.style.transition ?? "";
  const playerBefore = playerBeforeElement?.getBoundingClientRect() || null;
  const previousActiveEnemy = sceneTransition
    ? (
        root?.querySelector(`.explore-slot[data-index="${world.selectedSlotIndex}"]`) ||
        root?.querySelector(".explore-slot:not(.faded):not(.disabled)")
      )
    : null;
  const previousEnemyIndex = previousActiveEnemy
    ? Number(previousActiveEnemy.dataset.index)
    : Number.isInteger(world.selectedSlotIndex) ? world.selectedSlotIndex : null;
  const enemyTransitionBefore = previousActiveEnemy?.style.transition ?? "";
  const enemyBefore = previousActiveEnemy?.getBoundingClientRect() || null;
  // Capture the complete visual state before changing any scene classes.
  // Inline the PRE-TRANSITION computed styles on the clones while their original
  // world/duel ancestor selectors still apply. The overlay helper must never
  // restyle these clones from the post-switch destination nodes.
  const freezeSceneSnapshot = (source) => {
    if (!source) return null;
    const snapshot = source.cloneNode(true);
    const sourceNodes = [source, ...source.querySelectorAll("*")];
    const snapshotNodes = [snapshot, ...snapshot.querySelectorAll("*")];
    sourceNodes.forEach((sourceNode, index) => {
      const copyNode = snapshotNodes[index];
      if (!copyNode) return;
      const computed = getComputedStyle(sourceNode);
      for (let propertyIndex = 0; propertyIndex < computed.length; propertyIndex++) {
        const property = computed[propertyIndex];
        copyNode.style.setProperty(property, computed.getPropertyValue(property), computed.getPropertyPriority(property));
      }
      copyNode.removeAttribute("id");
      copyNode.style.transition = "none";
      copyNode.style.animation = "none";
      copyNode.style.pointerEvents = "none";
    });
    snapshot.removeAttribute("id");
    return snapshot;
  };
  const playerSnapshot = freezeSceneSnapshot(playerBeforeElement);
  const enemySnapshot = freezeSceneSnapshot(previousActiveEnemy);

  // Freeze both moving containers BEFORE changing layout classes. This stops
  // the .explore-slot stylesheet transition from moving a selected enemy
  // toward its duel/world destination before FLIP has measured the endpoint.
  if (sceneTransition) {
    if (playerBeforeElement) playerBeforeElement.style.transition = "none";
    if (previousActiveEnemy) previousActiveEnemy.style.transition = "none";
  }

  sceneRoot?.classList.toggle("world-scene-layout", !world.inCombat);
  sceneRoot?.classList.toggle("duel-scene-layout", !!world.inCombat);
  root?.classList.toggle("world-scene-options", !world.inCombat);
  if (!world.inCombat && typeof renderPlayerAvatar === "function") renderPlayerAvatar();

  let slotToKeep = null;
  if (world.inCombat && world.selectedSlotIndex !== null) {
    slotToKeep = document.querySelector(`.explore-slot[data-index="${world.selectedSlotIndex}"]`);
  }
    
  root.innerHTML = "";
    
  world.exploreOptions.forEach((opt, i) => {
     // jeśli jesteśmy w walce i to jest aktywny slot -> pomiń renderowanie
    if (world.inCombat && i === world.selectedSlotIndex && slotToKeep) {
     // console.log("wstawiam slot to keep");
      // wstawiamy ponownie istniejący slot bez nadpisywania
      root.appendChild(slotToKeep);
      
      //console.log(`enter slot centering in renderOptions`, slotToKeep);
      
      // Let the duel layout CSS define the final position. A second inline
      // transform here competed with FLIP and produced a two-stage movement.
      // Keep the transition lock applied above until FLIP has installed its
      // inverse transform. Removing the inline transition here re-enables the
      // world-scene CSS transform transition and makes each slot travel part
      // of the way to its duel position before FLIP starts (different amounts
      // for each slot because their exploration scales/positions differ).
      slotToKeep.style.removeProperty("transform");
      slotToKeep.style.transition = "none";
      void slotToKeep.offsetWidth;
      return;
    }
    
    const div = document.createElement("div");
    div.className = "explore-slot" + (!world.inCombat ? " world-scene-object" : "") +
      (opt.used ? " used" : "") +
      (world.inCombat && i !== world.selectedSlotIndex ? " disabled faded " : "");
    div.dataset.index = i;
    div.dataset.objectType = opt.type;
    if (sceneTransition && !world.inCombat && i === previousEnemyIndex) {
      // New exploration slots are inserted during the return transition.
      // Disable their CSS transform transition before insertion so their
      // first painted position is the final CSS destination, not an
      // interpolated point that FLIP would mistake for the endpoint.
      div.style.transition = "none";
    }
    if (!world.inCombat && world.selectedSlotIndex === i) div.classList.add("world-selected");

    div.onclick = () => slotClicked(i);
    
     // Renderuj przeciwnika
    if ((opt.type === "enemy" || opt.type === `story_enemy`) && opt.enemyData) {
      
     // console.log(`enemy type in renderOptions`, opt.enemyData.type);
      //console.log(`currentLocation`, world.currentLocation);  
      // Obrazek
      const slotBg = document.createElement("img");
      
      const slotBgUrl = assetManager.getResolvedAsset(`img/backgrounds/${backgroundMap[world.currentLocation]}`);

      //slotBg.src = `${ASSET_BASE}img/backgrounds/forest-slot-bg.png`;
      //slotBg.src = `${ASSET_BASE}img/backgrounds/${backgroundMap[world.currentLocation] || "forest-slot-bg.png"}`;
      slotBg.src = slotBgUrl;
      slotBg.alt = `Tło`;  
      slotBg.className = `slot-bg`;   
      if(world.currentLocation === `Fort Lirwen`) {
        slotBg.style.marginTop = "-5px";
      } else {
        slotBg.style.marginTop = "15px";
      }        
      const shadow = document.createElement("div");
      shadow.className = "enemy-shadow";
        
      if(world.currentLocation === `Szeptane Drzewa`) {
        shadow.style.bottom = `23px`;
      }
      
      const enemySpriteUrl = assetManager.getResolvedAsset(`img/exploring-slots/` + opt.enemyData.sprite);

      const img = document.createElement("img");
      //img.src = `${ASSET_BASE}img/exploring-slots/` + opt.enemyData.sprite;
      img.src = enemySpriteUrl;
      img.alt = opt.enemyData.name;
      img.id = `enemy-slot-${i}`;
      img.className = "enemy-slot";
      img.style.width = "80px";
      img.style.height = "120px";
      /*img.style.display = "block";*/
      img.style.marginTop = "20px";
      //img.style.transform = "translateY(30px)";
      
      div.appendChild(slotBg);

      if(!opt.enemyData.isDead) {
        div.appendChild(shadow);
        div.appendChild(img);
      }
      
      if(opt.enemyData.beforeDeath) {
        const enemy = opt.enemyData;
        enemy.beforeDeath = false;
        enemy.isDead = true;
        deathAnimation(img); 
      }
      
      /*let enemyHp = opt.enemyData.currentHp;

      if(areAllEnemiesDefeated(step)) enemyHp = 0;
      
      console.log(`enemyHp`, enemyHp);*/
      
       // Pasek życia
      const healthPercent = (opt.enemyData.currentHp / opt.enemyData.maxHp) * 100;
      const healthBar = document.createElement("div");
      const currentHpText = Math.max(0, opt.enemyData.currentHp);
      healthBar.className = "enemy-health-bar";
      healthBar.id = `enemy-health-bar-${i}`;
      healthBar.style.left = "2px";
      healthBar.style.width = "92%";
      healthBar.innerHTML = `
        <div class="enemy-health-fill" style="width:${healthPercent}%;"></div>
        <div class="enemy-health-text">${formatNumber(currentHpText)}/${formatNumber(opt.enemyData.maxHp)}</div>
      `;
      div.appendChild(healthBar);
      
      const damageFloatContainer = document.createElement("div");
      damageFloatContainer.id = `enemy-damage-float-container-${i}`;
      
      div.appendChild(damageFloatContainer);
      
      const cooldownBar = document.createElement("div");
      cooldownBar.className = "enemy-cooldown-bar";
      cooldownBar.style.width = "95%";
      cooldownBar.style.left = "2.4px";
      cooldownBar.innerHTML = `
        <div class="enemy-cooldown-fill" id="enemy-cooldown-fill-${i}" ></div>
      `;
      
      const statusContainer = document.createElement("div");
      statusContainer.id = `enemy-status-container-${i}`;
      statusContainer.className = "enemy-status-container";
      div.appendChild(statusContainer);
 
      const windupBar = document.createElement("div");
      windupBar.id = `enemy-windup-bar-${i}`;
      windupBar.className = `enemy-windup-bar`;
      windupBar.innerHTML = `
        <div class="windup-fill" id="enemy-windup-fill-${i}" ></div>
      `;
      
      div.appendChild(windupBar);
      
      //console.log("render healthPercent", i, healthPercent);
        
      div.appendChild(cooldownBar);
        
      renderActionButtons(opt, div, i);
      
    } else if(opt.type === "chest" && opt.chestData){
      showNavigateButtons();   
      const slotBgUrl = assetManager.getResolvedAsset(`img/backgrounds/${backgroundMap[world.currentLocation]}`);

      const slotBg = document.createElement("img");
      //slotBg.src = `${ASSET_BASE}img/backgrounds/${backgroundMap[world.currentLocation] || "forest-slot-bg.png"}`;
      slotBg.src = slotBgUrl;
      slotBg.alt = `Tło`;  
      slotBg.className = `slot-chest-bg`;   
      if(world.currentLocation === `Fort Lirwen`) {
        slotBg.style.marginTop = "-5px";
      } else {
        slotBg.style.marginTop = "0px";
      }        
      const shadow = document.createElement("div");
      shadow.className = "enemy-shadow";
      shadow.style.width = `50%`;
      shadow.style.bottom = `20px`;
      
      div.appendChild(slotBg);
      div.appendChild(shadow);
      
      if (resources.firecampState.active) {
          const bar = document.createElement("div");
          bar.className = "campfire-bar";

          const fill = document.createElement("div");
          fill.className = "campfire-bar-fill";
          bar.appendChild(fill);

          div.appendChild(bar);
          updateCampfireBar(fill);
          hideNavigateButtons();
      }
      const firecampPath = `img/exploring-slots/${
                              resources.firecampState.active
                              ? "campfire.png"
                              : opt.chestData.sprite
                            }`;
      const firecampUrl = assetManager.getResolvedAsset(firecampPath);

      const img = document.createElement("img");
        //img.src = `${ASSET_BASE}img/exploring-slots/` + opt.chestData.sprite;
        /*img.src = `${ASSET_BASE}img/exploring-slots/${
          resources.firecampState.active
          ? "campfire.png"
          : opt.chestData.sprite
        }`;*/
        img.src = firecampUrl;
        if(opt.firecampUsed) {
          //img.src = `${ASSET_BASE}img/exploring-slots/campfire-off.png`;
          img.src = assetManager.getResolvedAsset(`img/exploring-slots/campfire-off.png`);
        }
        img.alt = opt.chestData.name;
        img.className = `enemy-slot`;
        img.id = `enemy-slot-${i}`;
        img.style.width = "80px";
        img.style.height = "150px";
        img.style.display = "block";
        img.style.margin = "0 auto";
        div.appendChild(img);
        
    } else if (opt.type === "shrine" && opt.shrineData){
        showNavigateButtons();
        const slotBgUrl = assetManager.getResolvedAsset(`img/backgrounds/${backgroundMap[world.currentLocation]}`);

        const slotBg = document.createElement("img");
        //slotBg.src = `${ASSET_BASE}img/backgrounds/${backgroundMap[world.currentLocation] || "forest-slot-bg.png"}`;
        slotBg.src = slotBgUrl;
        slotBg.alt = `Tło`;  
        slotBg.className = `slot-chest-bg`;   
        if(world.currentLocation === `Fort Lirwen`) {
          slotBg.style.marginTop = "-5px";
        } else {
          slotBg.style.marginTop = "0px";
        }        
        const shadow = document.createElement("div");
        shadow.className = "enemy-shadow";
        shadow.style.width = `50%`;
        shadow.style.bottom = `20px`;
      
        div.appendChild(slotBg);
        div.appendChild(shadow);
      
        if (resources.firecampState.active) {
          const bar = document.createElement("div");
          bar.className = "campfire-bar";

          const fill = document.createElement("div");
          fill.className = "campfire-bar-fill";
          bar.appendChild(fill);

          div.appendChild(bar);
          updateCampfireBar(fill);
          hideNavigateButtons();
        }
      
       // console.warn(`firecampState.active`, resources.firecampState.active);
        const firecampPath = `img/exploring-slots/${
                              resources.firecampState.active
                              ? "campfire.png"
                              : opt.shrineData.sprite
                            }`;
        const firecampUrl = assetManager.getResolvedAsset(firecampPath);

      
        const img = document.createElement("img");
        //img.src = `${ASSET_BASE}img/exploring-slots/` + opt.shrineData.sprite;
       /* img.src = `${ASSET_BASE}img/exploring-slots/${
          resources.firecampState.active
          ? "campfire.png"
          : opt.shrineData.sprite
        }`;*/
        img.src = firecampUrl;
        if(opt.firecampUsed) {
          //img.src = `${ASSET_BASE}img/exploring-slots/campfire-off.png`;
          img.src = assetManager.getResolvedAsset(`img/exploring-slots/campfire-off.png`);
        }
        img.alt = opt.shrineData.name;
        img.className = "enemy-slot";
        img.id = `enemy-slot-${i}`;
        img.style.width = "80px";
        img.style.height = "150px";
        img.style.display = "block";
        img.style.margin = "0 auto";
        div.appendChild(img);
      
    } else if (opt.type === "story_event" && opt.storyEvent) {
      // Story events are intentionally represented by the existing Coming Soon
      // placeholder until their dedicated world-scene presentation is designed.
      const placeholder = document.createElement("div");
      placeholder.className = "world-scene-placeholder";
      placeholder.textContent = "Coming soon";
      div.appendChild(placeholder);
    } else if ((opt.type === "mini_boss" || opt.type === `elite`) && opt.enemyData) {
     // console.warn("MINIBOSS");
      const slotBg = document.createElement("img");
      if (world.mode === "story") {
       // console.log("MINIBOSS sprite bg", opt.storyEvent.sprite);
        const storyEventUrl = assetManager.getResolvedAsset(`img/exploring-slots/` + opt.storyEvent.sprite);

        //slotBg.src = `${ASSET_BASE}img/exploring-slots/` + opt.storyEvent.sprite;
        slotBg.src = storyEventUrl;
        slotBg.alt = `Tło`;
        slotBg.className = "slot-bg";
        slotBg.style.width = "180px";
        slotBg.style.height = "120px";
      } else {
        const slotBgUrl = assetManager.getResolvedAsset(`img/backgrounds/${backgroundMap[world.currentLocation]}`);
        //slotBg.src = `${ASSET_BASE}img/backgrounds/${backgroundMap[world.currentLocation] || "forest-slot-bg.png"}`;
        slotBg.src = slotBgUrl;
        slotBg.alt = `Tło`;  
        slotBg.className = `slot-chest-bg`;   
        if(world.currentLocation === `Fort Lirwen`) {
          slotBg.style.marginTop = "-5px";
        } else {
          slotBg.style.marginTop = "0px";
        }
      }
      
      const shadow = document.createElement("div");
      shadow.className = "miniboss-shadow";
      
      const enemySpriteUrl = assetManager.getResolvedAsset(`img/exploring-slots/` + opt.enemyData.sprite);

      const img = document.createElement("img");
      //img.src = `${ASSET_BASE}img/exploring-slots/` + opt.enemyData.sprite;
      img.src = enemySpriteUrl;
      img.alt = opt.enemyData.name;
      img.className = "enemy-slot";
      img.id = `enemy-slot-${i}`;
      img.style.width = "180px";
      img.style.height = "120px";
    
      document.querySelector(`.slot-row`).style.alignItems = `center`;
      document.querySelector(`.slot-row`).style.justifyContent = `center`;
      div.style.width = "180px";
    
      if(opt.enemyData.beforeDeath) {
        const enemy = opt.enemyData;
        enemy.beforeDeath = false;
        enemy.isDead = true;
        deathAnimation(img); 
      }
      
      div.appendChild(slotBg);
      div.appendChild(shadow);
      div.appendChild(img);

      // Pasek życia
      const healthPercent = (opt.enemyData.currentHp / opt.enemyData.maxHp) * 100;
      const healthBar = document.createElement("div");
      const currentHpText = Math.max(0, opt.enemyData.currentHp);
      healthBar.className = "enemy-health-bar";
      healthBar.style.height = "16px";
      healthBar.style.left = "0px";
      healthBar.style.width= "98%";
      /*healthBar.innerHTML = `
        <div class="enemy-health-fill" style="width:${healthPercent}%;"></div>
        <div class="enemy-health-text">${formatNumber(currentHpText)}/${formatNumber(opt.enemyData.maxHp)}</div>
      `;*/
      healthBar.innerHTML = `
        <div class="enemy-health-fill" style="transform:scaleX(${healthPercent / 100});"></div>
        <div class="enemy-health-text">${formatNumber(currentHpText)}/${formatNumber(opt.enemyData.maxHp)}</div>
      `;
      div.appendChild(healthBar);
      
      const damageFloatContainer = document.createElement("div");
      damageFloatContainer.id = `enemy-damage-float-container-${i}`;
      
      div.appendChild(damageFloatContainer);
      
      const statusContainer = document.createElement("div");
      statusContainer.id = `enemy-status-container-${i}`;
      statusContainer.className = "enemy-status-container";
      
      div.appendChild(statusContainer);
      
      const cooldownBar = document.createElement("div");
      cooldownBar.className = "enemy-cooldown-bar";
      cooldownBar.style.height = "16px";
      cooldownBar.style.left = "-1px";
      cooldownBar.style.width= "100%";
      cooldownBar.innerHTML = `
        <div class="enemy-cooldown-fill" id="enemy-cooldown-fill-${i}" ></div>
      `;
      
      const windupBar = document.createElement("div");
      windupBar.id = `enemy-windup-bar-${i}`;
      windupBar.className = `enemy-windup-bar`;
      windupBar.innerHTML = `
        <div class="windup-fill" id="enemy-windup-fill-${i}" ></div>
      `;
      
      div.appendChild(windupBar);
    
      div.appendChild(cooldownBar);
        
      renderActionButtons(opt, div, i);
        
    } else if (opt.type === "boss" && opt.enemyData) {
      const enemySpriteUrl = assetManager.getResolvedAsset(`img/exploring-slots/` + opt.enemyData.sprite);

      const img = document.createElement("img");
      //img.src = `${ASSET_BASE}img/exploring-slots/` + opt.enemyData.sprite;
      img.src = enemySpriteUrl;
      img.alt = opt.enemyData.name;
      img.id = `enemy-slot-${i}`;
      img.className = "enemy-slot boss-img";
      img.style.width = "320px";//320
      img.style.height = "130px";
      
      div.appendChild(img);
      
      const healthPercent = (opt.enemyData.currentHp / opt.enemyData.maxHp) * 100;
      const currentHpText = Math.max(0, opt.enemyData.currentHp);
      const healthBar = document.createElement("div");
      healthBar.className = "enemy-health-bar boss-health-bar";
      healthBar.style.left = "7px";
      healthBar.innerHTML = `
        <div class="enemy-health-fill" style="width:${healthPercent}%;"></div>
        <div class="enemy-health-text">${formatNumber(currentHpText)}/${formatNumber(opt.enemyData.maxHp)}</div>
      `;
      div.appendChild(healthBar);
 
      const damageFloatContainer = document.createElement("div");
      damageFloatContainer.id = `enemy-damage-float-container-${i}`;
      
      div.appendChild(damageFloatContainer);
      
      const statusContainer = document.createElement("div");
      statusContainer.id = `enemy-status-container-${i}`;
      statusContainer.className = "enemy-status-container";
  
      div.appendChild(statusContainer);
      
      const cooldownBar = document.createElement("div");
      cooldownBar.className = "enemy-cooldown-bar";
      cooldownBar.style.height = "15px";
      cooldownBar.style.bottom = "4px";
      cooldownBar.style.left = "10px";
      cooldownBar.style.width= "94%";
      cooldownBar.innerHTML = `
        <div class="enemy-cooldown-fill" id="enemy-cooldown-fill-${i}" ></div>
      `;
      div.appendChild(cooldownBar);
        
      renderActionButtons(opt, div, i);
        
    } else if (opt.type === "npc" && opt.npcData) {
      const npc = opt.npcData;
      const quest = QUEST_DATA[npc.questId];
      const npcSpriteUrl = assetManager.getResolvedAsset(`img/exploring-slots/${npc.sprite}`);
      const img = document.createElement("img");
      //img.src = `${ASSET_BASE}img/exploring-slots/${npc.sprite}`;
      img.src = npcSpriteUrl;
      img.alt = npc.name;
      img.className = "npc-slot";
      img.style.width = "80px";
      img.style.height = "120px";
      //img.style.marginTop = "10px";
      //img.style.transform = "translateY(10px)"
        
      const nameplate = document.createElement("div");
      nameplate.className = "npc-nameplate legendary";
             
      // Rozdziel imię i tytuł, jeśli są dwa słowa
      const parts = t(npc.name).split(" ");
      if (parts.length >= 2) {
        nameplate.innerHTML = `${parts[0]}<br>${parts.slice(1).join(" ")}`;
      } else {
        // jedno słowo — wyśrodkuj w dwóch liniach
        nameplate.innerHTML = `${parts[0]}<br>&nbsp;`;
      }
        
      div.appendChild(img);
      div.appendChild(nameplate);

      img.dataset.type = "npc";
      img.dataset.npcId = npc.id;
      
      // Po kliknięciu NPC otwiera okno dialogowe
      /*img.addEventListener("click", () => {
        openNpcDialog(npc, quest);
      });*/
        
    } else {
      // Inne typy
      const title = document.createElement("div");
      title.innerText = opt.type;
      div.appendChild(title);
    }
      
      if (!world.inCombat && opt.enemyData) {
        const levelBadge = document.createElement("div");
        levelBadge.className = "world-scene-level";
        levelBadge.textContent = "Lv. " + (opt.enemyData.level ?? "—");
        div.appendChild(levelBadge);
      }

      // Ramka jako osobny element nad slotem
    const frame = document.createElement("img");
    frame.alt = "slot frame";
    frame.className = "slot-frame";
    if (opt.type === "boss") {
      const bossFrameUrl = assetManager.getResolvedAsset(`img/frames/explore-boss-frame2.png`);
   
      //frame.src =`${ASSET_BASE}img/frames/explore-boss-frame2.png`;
      frame.src = bossFrameUrl;
      frame.style.width = "345px";
      frame.style.height = "565px";
      //frame.style.left = "-2px";
      //frame.style.top = "0px";
      //frame.style.transform = "rotate(90deg) translateY(-40px)";
      frame.style.transform = "translateY(25px)";
    } else if (opt.type === "mini_boss") {
      const minibossFrameUrl = assetManager.getResolvedAsset(`img/frames/explore-miniboss-frame2.png`);
   
      //frame.src =`${ASSET_BASE}img/frames/explore-miniboss-frame2.png`;
      frame.src = minibossFrameUrl;
      frame.style.height = "185px";
      frame.style.width = "255px"; // dostosować do grafiki
      //frame.style.top = "-18px";
      //frame.style.left = "-28px";
      frame.style.filter = "brightness(1.1) contrast(1.0)";
      //frame.style.transform = "translateY(-30px)";
      //frame.style.transform = "rotate(90deg)";
        
    } else if (opt?.enemyData?.type === `elite`) {
      const eliteFrameUrl = assetManager.getResolvedAsset(`img/frames/explore-elite-frame.png`);
   
      //frame.src =`${ASSET_BASE}img/frames/explore-elite-frame.png`;
      frame.src = eliteFrameUrl;
      frame.id = `slot-frame-${i}`;
      frame.style.height = "185px";
      frame.style.width = "100px"; // dostosować do grafiki
      frame.style.transform = "translate(calc(-50% + 1px), -50%)";
      //frame.style.top = "-18px";
      //frame.style.left = "-7.5px";
      frame.style.filter = "brightness(1.5) contrast(0.9)";
    } else if (opt.type === "chest"){ 
      const chestFrameUrl = assetManager.getResolvedAsset(`img/frames/explore-chest-frame.png`);
   
      //frame.src =`${ASSET_BASE}img/frames/explore-chest-frame.png`;
      frame.src = chestFrameUrl;
      frame.style.height = "190px";
      frame.style.width = "103px"; // dostosować do grafiki
      frame.style.transform = "translate(-50%, calc(-50% - 3px))";
      //frame.style.top = "-24px";
      //frame.style.left = "-8px";
        
    } else if (opt.type === "shrine"){ 
      const shrineFrameUrl = assetManager.getResolvedAsset(`img/frames/explore-shrine-frame.png`);
   
      //frame.src =`${ASSET_BASE}img/frames/explore-shrine-frame.png`;
      frame.src = shrineFrameUrl;
      frame.style.height = "189px";
      frame.style.width = "106px"; // dostosować do grafiki
      //frame.style.top = "-20px";
      //frame.style.left = "-9px";
    } else if (opt.type === "npc" || opt.type === "story_event"){ 
      if(opt.storyEvent?.boss) {
       //  console.log(`story event boss frame`);
         const bossFrameUrl = assetManager.getResolvedAsset(`img/frames/explore-boss-frame2.png`);
  
         //frame.src =`${ASSET_BASE}img/frames/explore-boss-frame2.png`;
         frame.src = bossFrameUrl;
         frame.style.width = "345px";
         frame.style.height = "565px";
        // frame.style.left = "-2px";
         frame.style.transform = "translateY(25px)";
      } else if(opt.storyEvent?.miniboss) {
         //console.log(`story event miniboss frame`);
         const minibossFrameUrl = assetManager.getResolvedAsset(`img/frames/explore-miniboss-frame2.png`);
  
         //frame.src =`${ASSET_BASE}img/frames/explore-miniboss-frame2.png`;
         frame.src = minibossFrameUrl;
         frame.style.height = "185px";
         frame.style.width = "255px"; // dostosować do grafiki
         //frame.style.top = "-18px";
         //frame.style.left = "-28px";
         frame.style.filter = "brightness(1.1) contrast(1.0)";
         /*frame.style.transform = "translateY(-30px)";*/
        //frame.style.transform = "rotate(90deg)";
      } else if(opt.type === "story_event"){
         const otherFrameUrl = assetManager.getResolvedAsset(`img/frames/other-frame.png`);
  
         //frame.src =`${ASSET_BASE}img/frames/other-frame.png`;
         frame.src = otherFrameUrl;
         frame.style.width = "102px";
         frame.style.height = "192px";
         frame.style.transform = "translate(-50%, calc(-50% - 1px))";
         //frame.style.top = "-22px";
         //frame.style.left = "-7px";
         //frame.style.transform = "rotate(90deg)";
      } else {
         const otherFrameUrl = assetManager.getResolvedAsset(`img/frames/other-frame.png`);
  
         //frame.src =`${ASSET_BASE}img/frames/other-frame.png`;
         frame.src = otherFrameUrl;
         frame.style.width = "102px";
         frame.style.height = "190px";
         //frame.style.top = "-22px";
         //frame.style.left = "-7px";
         //frame.style.transform = "rotate(90deg)";
      }
    } else { 
      const normalFrameUrl = assetManager.getResolvedAsset(`img/frames/explore-normal-frame.png`);
  
      //frame.src =`${ASSET_BASE}img/frames/explore-normal-frame.png`;
      frame.src = normalFrameUrl;
      frame.id = `slot-frame-${i}`;
      frame.style.height = "223px";
      frame.style.width = "110px"; // dostosować do grafiki
      frame.style.transform = "translate(-50%, calc(-50% + 12px))";  
      //frame.style.top = "-25px";
      //frame.style.left = "-11px";
      frame.style.filter = "brightness(1.7) contrast(1.0)";
        
        //console.log("ramka sie dodaje");
      //frame.style.transform = "rotate(180deg)";
    }
    
    // Składamy slot
    div.appendChild(frame);

    // On the return transition the newly-rendered exploration slots must be
    // hidden before the browser paints this DOM update. Hiding them later in
    // requestAnimationFrame causes a one-frame flash of all remaining enemies.
    if (
      sceneTransition &&
      !world.inCombat &&
      i !== previousEnemyIndex
    ) {
      div.style.opacity = "0";
    }

    root.appendChild(div);
  });

  if (sceneTransition) {
    // Lock exploration input before the first animation frame. The lock is
    // released by the return-transition completion below, regardless of taps
    // received while the scene is moving.
    if (!world.inCombat) world.sceneTransitioning = true;
    requestAnimationFrame(() => {
      const enteringDuel = world.inCombat;
      // Other enemies have already completed their fade before this point.
      // Start both main characters immediately and let them travel in one pass.
      const moveDelay = 0;
      const moveDuration = 1650;
      const playerAfter = document.getElementById("player-combat-slot");

      if (enteringDuel) {
        fadeCombatHudIn(0, 1100);
      } else {
        // HUD fade and character movement begin together on this frame.
        // Keep all other exploration slots hidden until the selected enemy
        // has completed its return movement.
        fadeCombatHudOut(1100);
        playerAfter?.classList.remove("fade-out");
      }
      restoreSceneViewport();
      // Snapshot-based transition: the overlay is positioned in viewport
      // coordinates and is independent of the scene's changing CSS layout.
      // Keep the real player/enemy nodes hidden until the overlay reaches them.
      animateSceneElementWithOverlay(
        playerAfter,
        playerAfter,
        playerSnapshot,
        playerBefore,
        moveDuration
      );

      const transitionEnemyIndex = enteringDuel
        ? world.selectedSlotIndex
        : previousEnemyIndex;
      if (Number.isInteger(transitionEnemyIndex)) {
        const enemyAfter = root.querySelector(`.explore-slot[data-index="${transitionEnemyIndex}"]`);
        animateSceneElementWithOverlay(
          enemyAfter,
          enemyAfter,
          enemySnapshot,
          enemyBefore,
          moveDuration
        );
      }

      const returningOtherSlots = [];
      root.querySelectorAll(".explore-slot").forEach((slot) => {
        const index = Number(slot.dataset.index);
        if (index === transitionEnemyIndex) return;

        if (enteringDuel) {
          // Non-selected slots stay out of the duel scene.
          slot.style.display = "none";
        } else {
          // Keep the remaining world fully hidden until the selected enemy
          // has reached its original exploration position.
          slot.style.display = "";
          slot.style.opacity = "0";
          returningOtherSlots.push(slot);
        }
      });

      if (!enteringDuel) {
        setTimeout(() => {
          returningOtherSlots.forEach((slot) => {
            const fade = slot.animate(
              [{ opacity: 0 }, { opacity: 1 }],
              { duration: 520, easing: "ease-out", fill: "both" }
            );
            fade.onfinish = () => {
              slot.style.opacity = "";
              fade.cancel();
            };
          });
        }, moveDuration);
      }
      // Keep scroll position stable through the full FLIP and fade sequence.
      restoreSceneViewport();
      setTimeout(() => {
        restoreSceneViewport();
        window.removeEventListener("scroll", sceneScrollGuard);
      }, 2450);
    });
  }

  if (!world.inCombat && world.selectedSlotIndex !== null && !sceneTransition) {
    updateExplorationTargetPanel(world.selectedSlotIndex);
  } else {
    document.getElementById("exploration-target-panel")?.classList.add("hidden");
    // During the return transition the shared HUD root is still fading out.
    // Rebuilding it here would briefly expose StartCombat before cleanup.
    if (!world.inCombat && !sceneTransition && typeof renderCombat === "function") renderCombat();
  }

  if (sceneTransition && !world.inCombat) {
    const returningIndex = world.selectedSlotIndex;
    setTimeout(() => {
      // Do not leave the input lock behind if selectedSlotIndex changed during
      // the transition (for example, through a queued/touch click).
      if (gameState.world.inCombat) return;
      const returnedSlot = document.querySelector(`#explore-options .explore-slot[data-index="${returningIndex}"]`);
      returnedSlot?.classList.remove(
        "world-selected", "enemy-glow", "enemy-glow-normal", "enemy-glow-chest",
        "enemy-glow-shrine", "enemy-glow-miniboss", "enemy-glow-boss",
        "enemy-glow-elite", "enemy-glow-npc"
      );
      gameState.world.selectedSlotIndex = null;
      gameState.world.sceneTransitioning = false;
      document.getElementById("exploration-target-panel")?.classList.add("hidden");

      // Rebuild exploration slots once the return transition and the delayed
      // fade-in have fully finished. The selected slot is reused during FLIP;
      // rebuilding here removes any stale inline/WAAPI geometry left on that
      // reused node and restores every enemy to the canonical world-scene CSS
      // position before the next duel starts.
      renderOptions();

      if (typeof renderCombat === "function") renderCombat();
    }, 2300);
  }

  isExploring = true;
  startEnemyUiRegenTick();
}



function handleExplorationBackgroundClick(event) {
  const world = gameState.world;
  if (!world || world.inCombat || world.selectedSlotIndex === null) return;

  // Any click outside an actual exploration object clears the current selection.
  // The information panel is not a selectable object, so clicking it also dismisses it.
  if (event.target.closest("#explore-options .explore-slot")) return;

  world.selectedSlotIndex = null;
  document.querySelectorAll("#explore-options .explore-slot").forEach((slot) => {
    slot.classList.remove(
      "world-selected",
      "enemy-glow",
      "enemy-glow-normal",
      "enemy-glow-chest",
      "enemy-glow-shrine",
      "enemy-glow-miniboss",
      "enemy-glow-boss",
      "enemy-glow-elite",
      "enemy-glow-npc"
    );
  });

  document.getElementById("exploration-target-panel")?.classList.add("hidden");
  if (typeof renderCombat === "function") renderCombat();
}

function updateExplorationTargetPanel(index) {
  const panel = document.getElementById("exploration-target-panel");
  const option = gameState.world.exploreOptions?.[index];
  if (!panel || !option) {
    panel?.classList.add("hidden");
    return;
  }

  panel.replaceChildren();
  panel.classList.remove("hidden");

  const title = document.createElement("div");
  title.className = "exploration-target-title";
  const level = document.createElement("span");
  level.className = "exploration-target-level";
  const stats = document.createElement("div");
  stats.className = "exploration-target-stats top-hud-combat-stats";
  const detail = document.createElement("div");
  detail.className = "exploration-target-detail";

  const addStat = (statKey, iconName, alt, value) => {
    const item = document.createElement("div");
    item.className = "stat-block";
    item.dataset.stat = statKey;

    const icon = document.createElement("div");
    icon.className = "stat-icon";
    const image = document.createElement("img");
    image.className = "stat-img";
    image.alt = alt;
    image.src = assetManager.getResolvedAsset("img/icons/" + iconName + ".png");
    icon.appendChild(image);

    const amount = document.createElement("span");
    amount.className = "stat-main";
    amount.textContent = String(value);
    item.append(icon, amount);
    stats.appendChild(item);
  };

  if (option.enemyData) {
    const enemy = option.enemyData;
    title.textContent = t(enemy.name);
    level.textContent = "Lv. " + (enemy.level ?? "—");
    addStat(
      "hpstat",
      "menu-hp-icon",
      "HP",
      formatNumber(Math.max(0, enemy.currentHp)) + " / " + formatNumber(enemy.maxHp)
    );
    addStat("dmgstat", "menu-dmg-icon", "DMG", formatNumber(enemy.dmg ?? 0));
    addStat("defstat", "menu-def-icon", "DEF", formatNumber(enemy.def ?? 0));
    detail.textContent = enemy.description ? t(enemy.description) : "";
  } else if (option.chestData) {
    title.textContent = t(option.chestData.name || "Skrzynia");
    level.textContent = "OBIEKT";
    detail.textContent = option.used ? "Skrzynia została już otwarta." : "Możesz otworzyć skrzynię.";
  } else if (option.shrineData) {
    title.textContent = t(option.shrineData.name || "Kapliczka");
    level.textContent = "OBIEKT";
    detail.textContent = option.used ? "Kapliczka została już użyta." : "Możesz aktywować kapliczkę.";
  } else if (option.storyEvent) {
    title.textContent = "Coming soon";
    level.textContent = "WYDARZENIE";
    detail.textContent = "Wydarzenie fabularne będzie dostępne później.";
  } else if (option.npcData) {
    title.textContent = t(option.npcData.name || "Postać");
    level.textContent = "NPC";
  } else {
    title.textContent = "Nieznany obiekt";
  }

  const heading = document.createElement("div");
  heading.className = "exploration-target-heading";
  heading.append(title, level);
  panel.append(heading);
  if (stats.childElementCount) panel.append(stats);
  if (detail.textContent) panel.append(detail);
}

// ——— SLOT CLICK ———

function slotClicked(i) {
  //console.log("slot clicked", i);
  const world = gameState.world;

  if(gameState.resources.firecampState.active) return;

  if(world.inCombat || world.sceneTransitioning) return;
    
  const opt = world.exploreOptions[i];
  if (!opt || isEnemyReengageLocked(opt.enemyData)) return;

  const slots = document.querySelectorAll(".explore-slot");
  const slot = slots[i];
  const enemy = world.exploreOptions[i].enemyData;
    
  for (let s = 0; s <= 3; s++) {
         
    const enemySlot = document.querySelector(`.explore-slot[data-index='${s}']`);
      
      if (enemySlot) {
      enemySlot.classList.remove(
        "enemy-glow-normal",
        "enemy-glow-chest",
        "enemy-glow-shrine",
        "enemy-glow-miniboss",
        "enemy-glow-boss",
        "enemy-glow-elite",
        "enemy-glow-npc"
      );
    }
  }
    
const enemySlot = document.querySelector(`.explore-slot[data-index='${i}']`);
    
if (enemySlot) {
  switch (opt.type) {
    case "enemy":
    case `story_enemy`:
      enemySlot.classList.add("enemy-glow", "enemy-glow-normal");
      break;
    case "chest":
      enemySlot.classList.add("enemy-glow", "enemy-glow-chest");
      break;
    case "shrine":
      enemySlot.classList.add("enemy-glow", "enemy-glow-shrine");
      break;
    case "mini_boss":
      enemySlot.classList.add("enemy-glow", "enemy-glow-miniboss");
      break;
    case "boss":
      enemySlot.classList.add("enemy-glow", "enemy-glow-boss");
      break;
    case "npc":
      enemySlot.classList.add("enemy-glow", "enemy-glow-npc");
      break;
  }
  
  if(opt?.enemyData?.type === "elite") {
    enemySlot.classList.add("enemy-glow", "enemy-glow-elite");
  }
  
}
    
  // Usuń poprzednie przyciski
 /* slots.forEach(slot => {
    const existing = slot.querySelector(".slot-button-container");
    if (existing) existing.remove();
    slot.addEventListener("mousedown", () => slot.blur());
    slot.addEventListener("touchstart", () => slot.blur());
  });*/
    
  // Tworzymy kontener przycisków
  const btnContainer = document.createElement("div");
  btnContainer.className = "slot-button-container";
   
  //console.log("slotCliked i: ", i);
     
  const lootBtn = document.createElement("button");
    
  if (world.inCombat && i !== world.selectedSlotIndex) return;
  //console.log("sprawdzam combat", i);

  if (opt.used && (!opt.enemyData || world.selectedSlotIndex !== i)) return;
  //console.log("sprawdzam opt", i);
    
  world.selectedSlotIndex = i;
  document.querySelectorAll("#explore-options .explore-slot").forEach((item, index) => {
    item.classList.toggle("world-selected", index === i);
  });
  updateExplorationTargetPanel(i);
  renderCombat();
    
  let attackBtn = document.getElementById(`slot-attack-button-${i}`);
  const fleeBtn = document.getElementById(`slot-flee-button-${i}`);

  // Recreate the exploration action node if a previous combat render or
  // transition cleanup detached it. Selection must always restore StartCombat.
  const actionRow = document.getElementById("exploration-action-row");
  const actionSlot = document.getElementById("exploration-primary-action");
  if (!attackBtn && actionSlot) {
    attackBtn = document.createElement("button");
    attackBtn.type = "button";
    attackBtn.className = "slot-button";
    attackBtn.id = `slot-attack-button-${i}`;
    actionSlot.appendChild(attackBtn);
  }
  if (attackBtn) {
    attackBtn.type = "button";
    attackBtn.classList.remove("hidden");
    attackBtn.style.removeProperty("display");
    attackBtn.style.removeProperty("visibility");
    actionRow?.classList.add("has-action");
    actionSlot?.classList.add("has-action");
  }

  // Wznowienie przerwanej walki
  /*const slotInfo = document.getElementById("slot-name");
  slotInfo.style.color = "white";*/
    
  if (opt.type === "enemy" || opt.type === "mini_boss" || opt.type === "boss" || opt.type === `story_enemy` || opt.type === `elite`) {
     //slotInfo.classList.remove("hidden");
     //slotInfo.textContent = `${opt.enemyData.name} (Poziom ${opt.enemyData.level})  `;
     
     playSound("open-slot", 0.4);
    
     const reengageBtn = document.getElementById(`reengage-btn-${i}`);
     const startIcon = document.createElement("img");
     reengageBtn?.classList.add("hidden");

     // Rebuild StartCombat after returning from duel mode. Never assume that
     // the previous shared action node survived the scene transition.
     if (!attackBtn) return;
     attackBtn.replaceChildren();
     attackBtn.classList.remove("hidden");
     attackBtn.style.removeProperty("display");
     attackBtn.style.removeProperty("visibility");
    
     debuffStatsPreview(opt.type, i);
    
     const startIconUrl = assetManager.getResolvedAsset(`img/icons/start-combat.png`);
  
     startIcon.className = "start-attack-icon";
     startIcon.id = `action-btn-icon`;
     startIcon.src = startIconUrl;
     attackBtn.onclick = (e) => { e.stopPropagation(); startCombat(i); };
     attackBtn.appendChild(startIcon);

     // renderCombat may have routed the shared button to the combat footer
     // during the transition. Explicitly mount it back into the exploration rail.
     if (actionSlot && attackBtn.parentElement !== actionSlot) {
       actionSlot.replaceChildren(attackBtn);
     }
     actionRow?.classList.add("has-action");
     actionSlot?.classList.add("has-action");
     attackBtn.classList.remove("hidden");
     attackBtn.style.setProperty("display", "flex", "important");
     attackBtn.style.setProperty("visibility", "visible", "important");
     attackBtn.style.setProperty("opacity", "1", "important");
     attackBtn.style.setProperty("pointer-events", "auto", "important");
            
    lootBtn.className = "slot-button";
    lootBtn.id = `slot-loot-button-${i}`;
    lootBtn.innerText = "📦";
    lootBtn.classList.add("hidden");
    lootBtn.onclick = (e) => { e.stopPropagation(); openLoot(i); };
    btnContainer.appendChild(lootBtn);
      
     } else if (opt.type === "shrine" && !opt.used) {
      //slotInfo.classList.remove("hidden");
      //slotInfo.textContent = `Kapliczka życia`;
       
      playSound("open-slot", 0.4);

      const prayBtn = document.getElementById(`slot-attack-button-${i}`); 
      prayBtn.className = "slot-button";
      prayBtn.onclick = (e) => { e.stopPropagation(); useShrine(i); };
    
     const shrineIcon = document.createElement("img");
     prayBtn.classList.remove("hidden");

     const shrineIconUrl = assetManager.getResolvedAsset(`img/icons/shrine.png`);
  
     shrineIcon.className = "use-shrine-icon";
     //shrineIcon.src = `${ASSET_BASE}img/icons/shrine.png`;
     shrineIcon.src = shrineIconUrl;
     prayBtn.appendChild(shrineIcon);
         
     } else if (opt.type === "chest") {
      //slotInfo.classList.remove("hidden");
      //slotInfo.textContent = `Skrzynia ze skarbem`;
  
      playSound("open-slot", 0.4);
       
      const openBtn = document.getElementById(`slot-attack-button-${i}`); 
      openBtn.className = "slot-button";
      openBtn.onclick = (e) => { e.stopPropagation(); openChest(i); };
      
     const chestIcon = document.createElement("img");
     openBtn.classList.remove("hidden");
       
     const chestIconUrl = assetManager.getResolvedAsset(`img/icons/chest.png`);
  
     chestIcon.className = "open-chest-icon";
     //chestIcon.src = `${ASSET_BASE}img/icons/chest.png`;
     chestIcon.src = chestIconUrl;
     openBtn.appendChild(chestIcon);
       
     } else if(opt.type === `story_event`){
       
       const quest = QUEST_DATA[opt.storyEvent.id];
       //console.log(`opt.storyEvent.id`, opt.storyEvent.id);
          
       if (quest) {
         openStoryEventDialog(quest);
         playSound("open-slot", 0.4);
       }
       
     } 
    
  slot.appendChild(btnContainer);

}


// ——— UTILS ———

function focusOnDialogBox(){
  document.getElementById("dialog-box").scrollIntoView({ behavior: "smooth" });
}

function focusOnAttackDialogBox({ scroll = true } = {}){
  const dialog = document.getElementById("attack-dialog-box");
  if (!dialog || !scroll) return;

  dialog.scrollIntoView({ behavior: "smooth" });
  //console.log(`focus on dlg`);
  //const container = document.getElementById("attack-dialog-box");
  //smoothScrollToElement(container);
}

function showLootBtn() {
  document.getElementById("loot-btn").classList.remove("hidden");
}

function hideLootBtn() {
  document.getElementById("loot-btn").classList.add("hidden");
}

function smoothScrollToElement(element, duration = 1000) {
  const container = document.getElementById("battle-view");
 // console.log(`focus on dlg`);
   
  const start = window.scrollY;
  const target =
    element.getBoundingClientRect().top + window.scrollY;

  const distance = target - start;
  const startTime = performance.now();

  function animate(currentTime) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);

    // easeInOut
    const eased =
      progress < 0.5
        ? 2 * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 2) / 2;

    window.scrollTo(
      0,
      start + distance * eased
    );
   
    //console.log(`focus on dlg`, start, progress, distance);

  //  console.log(`scrollTop`, document.getElementById("battle-view").scrollTop);
    
    /*console.log(`scrollHeight vs clientHeight`,
      document.getElementById("battle-view").scrollHeight,
      document.getElementById("battle-view").clientHeight
    );*/
    
   /* document.querySelectorAll("*")
  .forEach(el => {
    if (el.scrollHeight > el.clientHeight) {
      console.log(el);
    }
  });*/
    
    if (progress < 1) {
      requestAnimationFrame(animate);
    }
  }

  requestAnimationFrame(animate);
}

/*function focusOnAttackDialogBox() {
  const el = document.getElementById("attack-dialog-box");

  if (!el) return;

  smoothScrollToElement(el, 1500); // 1.5 sekundy
}*/

function focusOnSlots(){
  const target = document.getElementById("explore-options");
  target.scrollIntoView({ behavior: "smooth", block: "start" });
  window.scrollBy({ top: -180, behavior: "smooth" });

}

function closeChest() {
  focusOnSlots();
 }

function hideDialog(){
    //document.getElementById("slot-name").classList.add("hidden");
    const dlg = document.getElementById("dialog-box");
}

function hideEnemyDialog() {
  const dlg = document.getElementById("attack-dialog-box");
    const dlgFrame = document.getElementById("attack-dialog-box-frame");
    
  dlg.classList.remove('opacity-100');
  dlg.classList.add('opacity-0');
  dlgFrame.classList.remove('opacity-100');
  dlgFrame.classList.add('opacity-0');
 
  setTimeout(() => {
    dlg.classList.add('hidden');
    dlg.style.display = 'none';
    dlgFrame.classList.add("hidden");
    dlgFrame.style.display = 'none';
  }, 400); // Czas musi być zgodny z transition-opacity
  
}

function smoothFade(context){
  context.classList.add("fade-out");
  setTimeout(() => {
      context.classList.add("hidden");
      context.classList.remove("fade-out");
      context.innerHTML = "";
    }, 400);
}

function clearDialog(){
  document.getElementById("dialog-box").innerHTML = "";
}


function lockOtherActions(activeIndex) {
  document.getElementById("next-btn").disabled = true;
  document.querySelectorAll(".explore-slot").forEach((el, i) => {
    if (i === activeIndex) {
      el.style.pointerEvents = "auto"; // aktywny slot pozostaje klikalny
    } else {
      el.style.pointerEvents = "none"; // pozostałe wyłączone
    }
  });
}


function unlockActions() {
  document.getElementById("next-btn").disabled = false;
  document.querySelectorAll(".explore-slot").forEach(el=>el.style.pointerEvents="auto");
}

function showNavigateButtons() {
  const prev = document.getElementById("prev-btn");
  const next = document.getElementById("next-btn");
  
  if(!prev && !next) return;
  
  prev.classList.remove("hidden");
  next.classList.remove("hidden");
}

function hideNavigateButtons() {
  const prev = document.getElementById("prev-btn");
  const next = document.getElementById("next-btn");
  prev.classList.add("hidden");
  next.classList.add("hidden");
}

function hideGoBackButton() {
  const prev = document.getElementById("prev-btn");
  prev.classList.add("hidden");
}

function showEnemyMessage(msg){
  const dlg = document.getElementById("attack-dialog-box");
  dlg.innerText = msg;
}

function showEnemyDialogBox() {
  const enemyDlg = document.querySelector('#attack-dialog-box');
  const dlgFrame = document.getElementById("attack-dialog-box-frame");
  
  renderCombat();
  enemyDlg.style.display = 'block';
  enemyDlg.classList.add('opacity-100');
  enemyDlg.classList.remove('opacity-0');
}

/*window.onload = function () {
    console.log(`battle.js load`);
    document.querySelectorAll("[data-src]").forEach(img => {
         img.src = `${ASSET_BASE}${img.getAttribute("data-src")}`;
      });
  
    startUiTick();
  
    preloadSounds();
  
   
  const shouldGenerate = gameState.world.generateNewLevelOnLoad;
  if (shouldGenerate === "1") {
    //console.log("current location before load new level", world.currentLocation);
    updateLocationName();
    //console.log("current location after updateLocationName new level", world.currentLocation);
    generateLocation();
    loadFirstStep();
    renderOptions();
    highlightCurrentStep();
    gameState.world.generateNewLevelOnLoad = `0`;
    saveGame();
  }
  
  window.addEventListener("enemy-attack-windup", e => {
    const { enemy, slotIndex, duration } = e.detail;
    //console.error(`slotIndex wind up`, enemy, slotIndex, duration);
    const slot = document.getElementById(`enemy-slot-${slotIndex}`);
    slot.classList.add("windup");

    if(combat.flags.isCritical) {
      showOutcome(`miss`, `STAN KRYTYCZNY`);
    } else {
      showOutcome("wind-up", "ZAMACH", duration);
    }
    
    setTimeout(() => {
      slot.classList.remove("windup");
    }, duration);
  });
  
  const player = getPlayerStats();
  combat.playerBlock.mode = player.blockMode;
  //console.log(`player.blockMode`, player.blockMode);
  
  document.addEventListener('click', function (e) {
       const attackButton = e.target.closest('#attack-button');
       if (attackButton) {
         if (!world.inCombat) {
           console.log("Walka zakończona – przycisk nie działa");
           return;
         }
         if (typeof handleAttack === 'function') {
           handleAttack();
         } else {
           console.warn("handleAttack nie jest funkcją");
         }
       }
    });
    
  
    document.addEventListener('click', function (e) {
      const shieldButton = e.target.closest('#attack-left');

      if (!shieldButton) return;

      if (!world.inCombat) {
        console.log("Poza walką – tarcza nieaktywna");
        return;
      }

      if (!playerHasShieldEquipped()) {
        console.log("Brak tarczy w lewej ręce");
        return;
      } 

      handleShieldAction();
    });
    
    checkIfGameIsSaved(); // sprawdź czy jest save
  
};*/
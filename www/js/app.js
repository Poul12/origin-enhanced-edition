/*document.addEventListener("DOMContentLoaded", () => {
    
    navigate("menu"); 
});*/

window.liveRuntimeReady = false;
window.liveRuntimePromise = null;

function appTrace(stage, details = {}) {
  window.__originStartupStage = stage;
  window.RuntimeDiagnostics?.record("app." + stage, details);
}

function restoreVisibilityPauseStaminaState() {
  const staminaState = gameState?.resources?.staminaState;
  if (!staminaState || staminaState.visibilityPausePending !== true) return;

  const wasDisabled = staminaState.visibilityPauseDisabledBefore === true;
  const wasStaminaBreak = staminaState.visibilityPauseBreakWasActive === true;
  const breakStillActive =
    Number(staminaState.breakExpiresAt) > Date.now();

  staminaState.disabled = wasStaminaBreak
    ? breakStillActive
    : wasDisabled;

  staminaState.visibilityPausePending = false;
  staminaState.visibilityPauseDisabledBefore = false;
  staminaState.visibilityPauseBreakWasActive = false;

  if (typeof restoreStaminaBreakState === "function") {
    restoreStaminaBreakState();
  }
}

function installCombatVisibilityPause() {
  if (window.__originCombatVisibilityPauseInstalled) return;
  window.__originCombatVisibilityPauseInstalled = true;

  const pauseForInterruption = source => {
    if (
      gameState?.world?.inCombat !== true ||
      gameState?.combat?.flags?.isCritical === true ||
      appState.isPaused ||
      appState.visibilityPaused
    ) {
      if (gameState?.world?.inCombat === true) {
        window.RuntimeDiagnostics?.record("combat.visibility.pause.skipped", {
          source,
          isCritical: gameState?.combat?.flags?.isCritical === true,
          appPaused: appState.isPaused === true,
          visibilityPaused: appState.visibilityPaused === true,
          buffTimerRemainingMs: typeof getCombatTimerRemaining === "function"
            ? getCombatTimerRemaining("player-buff:dmg")
            : null
        });
      }
      return;
    }

    const slotIndex = gameState.world.selectedSlotIndex;
    const enemy = gameState.world.exploreOptions?.[slotIndex]?.enemyData;

    appState.visibilityPaused = true;
    const staminaState = gameState.resources?.staminaState;
    if (staminaState) {
      if (staminaState.visibilityPausePending !== true) {
        staminaState.visibilityPauseDisabledBefore = staminaState.disabled === true;
        staminaState.visibilityPauseBreakWasActive =
          Number(staminaState.breakExpiresAt) > Date.now();
        staminaState.visibilityPausePending = true;
      }
      appState.visibilityPauseStaminaDisabled =
        staminaState.visibilityPauseDisabledBefore === true;
    }

    if (enemy && typeof pauseEnemyAttack === "function") {
      pauseEnemyAttack(enemy, slotIndex);
    }
    if (typeof pauseAllSkillsCooldown === "function") {
      pauseAllSkillsCooldown();
    }
    if (typeof dotIsPaused !== "undefined") dotIsPaused = true;
    if (typeof pauseCombatTimers === "function") pauseCombatTimers("visibility");
    if (gameState.resources?.staminaState) {
      gameState.resources.staminaState.disabled = true;
    }
    pauseGame();

    try {
      saveGame();
    } catch (error) {
      window.RuntimeDiagnostics?.captureError(error, "combat-visibility-save");
    }

    window.RuntimeDiagnostics?.record("combat.visibility.paused", {
      source,
      mode: gameState.world.mode,
      selectedSlotIndex: gameState.world.selectedSlotIndex ?? null
    });
  };

  const resumeAfterInterruption = source => {
    if (!appState.visibilityPaused) {
      if (gameState?.world?.inCombat === true) {
        window.RuntimeDiagnostics?.record("combat.visibility.resume.skipped", {
          source,
          appPaused: appState?.isPaused === true,
          visibilityPaused: appState?.visibilityPaused === true,
          isCritical: gameState?.combat?.flags?.isCritical === true,
          buffTimerRemainingMs: typeof getCombatTimerRemaining === "function"
            ? getCombatTimerRemaining("player-buff:dmg")
            : null
        });
      }
      return;
    }

    const slotIndex = gameState?.world?.selectedSlotIndex;
    const enemy = gameState?.world?.exploreOptions?.[slotIndex]?.enemyData;

    if (enemy && typeof resumeEnemyAttack === "function") {
      resumeEnemyAttack(enemy, slotIndex);
    }
    if (typeof resumeAllSkillsCooldown === "function") {
      resumeAllSkillsCooldown();
    }
    resumeCombat();
    if (typeof resumeCombatTimers === "function") resumeCombatTimers("visibility");
    if (typeof resumeTimedBlockUI === "function") resumeTimedBlockUI();
    if (typeof resumeBleedUI === "function") resumeBleedUI();
    if (typeof resumeSpearUI === "function") resumeSpearUI();
    if (typeof dotIsPaused !== "undefined") dotIsPaused = false;
    restoreVisibilityPauseStaminaState();
    delete appState.visibilityPauseStaminaDisabled;
    appState.visibilityPaused = false;

    try {
      saveGame();
    } catch (error) {
      window.RuntimeDiagnostics?.captureError(error, "combat-visibility-resume-save");
    }

    window.RuntimeDiagnostics?.record("combat.visibility.resumed", {
      source,
      mode: gameState?.world?.mode || null,
      inCombat: gameState?.world?.inCombat === true
    });
  };

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      pauseForInterruption("visibilitychange");
    } else {
      resumeAfterInterruption("visibilitychange");
    }
  });

  window.addEventListener("pagehide", () => {
    pauseForInterruption("pagehide");
  });

  window.addEventListener("pageshow", () => {
    if (document.visibilityState !== "hidden") {
      resumeAfterInterruption("pageshow");
    }
  });
}

function startStartupWatchdog() {
  let overlay = null;
  const timer = window.setTimeout(() => {
    if (!document.body.classList.contains("boot-hidden")) return;

    overlay = document.createElement("div");
    overlay.id = "startup-diagnostic-overlay";
    overlay.style.cssText = [
      "position:fixed", "inset:0", "z-index:2147483000",
      "display:flex", "align-items:center", "justify-content:center",
      "padding:24px", "box-sizing:border-box", "background:rgba(0,0,0,.94)",
      "color:#f2eadc", "visibility:visible", "font:14px/1.5 sans-serif",
      "text-align:center"
    ].join(";");

    const panel = document.createElement("div");
    panel.style.cssText = "max-width:340px;border:1px solid #75634b;padding:20px;background:#17131d";
    const heading = document.createElement("div");
    heading.textContent = "Uruchamianie trwa dłużej niż zwykle";
    heading.style.cssText = "font-weight:700;font-size:17px;margin-bottom:10px";
    const message = document.createElement("div");
    message.textContent = "Gra nadal czeka na zakończenie ładowania. Nie zamykaj jej — możesz wyeksportować diagnostykę.";
    const stage = document.createElement("div");
    stage.id = "startup-diagnostic-stage";
    stage.style.cssText = "margin:12px 0;color:#d7b982;overflow-wrap:anywhere";
    stage.textContent = "Etap: " + (window.__originStartupStage || "nieustalony");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "EKSPORTUJ DIAGNOSTYKĘ";
    button.style.cssText = "margin-top:12px;padding:10px 14px;background:#403044;color:#fff;border:1px solid #a78b68";
    button.addEventListener("click", () => window.RuntimeDiagnostics?.downloadReport());
    panel.append(heading, message, stage, button);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    window.RuntimeDiagnostics?.record("app.startup.watchdog-shown", {
      stage: window.__originStartupStage || "unknown"
    });
  }, 12000);

  return function stopStartupWatchdog() {
    window.clearTimeout(timer);
    overlay?.remove();
  };
}

document.addEventListener("DOMContentLoaded", async () => {
  const stopStartupWatchdog = startStartupWatchdog();
  const startupStartedAt = performance.now();
  appTrace("domcontentloaded.start", { readyState: document.readyState });
  runtimeHanlderError();
  //initAssets();
  
  Analytics.gameStarted();
  appTrace("analytics.initialized");
  
  initializeGameState();
  if (typeof restoreStaminaBreakState === "function") {
    restoreStaminaBreakState();
  }
  installCombatVisibilityPause();
  appTrace("game-state.initialized");

  // Language must be ready before resumeAfterReload can display recovery UI.
  detectLanguage();

  if(await resumeAfterReload()) {
    stopStartupWatchdog();
    appTrace("resume-after-reload.completed");
    return;
  }
  
  enterMenu();
  appTrace("menu.entered");
  detectLanguage();
  applyTranslations();
  renderMenuView();
  appTrace("menu.rendered");
  
  appTrace("bootstrap.start");
  
  const runtimeWaitStartedAt = performance.now();
  appTrace("live-runtime.wait.start");
  await bootstrap();
  appTrace("live-runtime.wait.complete", { durationMs: Math.round(performance.now() - runtimeWaitStartedAt) });

  setAffixesForCodex();
  
  document.body.classList.remove("boot-hidden");
  stopStartupWatchdog();
  appTrace("startup.visible", { durationMs: Math.round(performance.now() - startupStartedAt) });
   
  console.log({
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio
  });
  
});

async function preloadCssAssets() {
  await setCssAssetVar("--compare-bg", "img/backgrounds/compare-background.png");
  await setCssAssetVar("--skill-tree-bg", "img/backgrounds/tree-skills-bg.png");
}

async function preloadLocationSceneAsset() {
  try {
    await setCssAssetVar(
      "--location-scene-bg",
      "img/backgrounds/rivenfell-forest-scene.png"
    );
    appTrace("location-scene.asset-ready");
  } catch (error) {
    // The scene artwork is an enhancement; never block game startup if it
    // cannot be resolved (for example, when offline and not yet cached).
    console.warn("⚠️ Location scene background unavailable", error);
    appTrace("location-scene.asset-failed", {
      message: String(error?.message || error)
    });
  }
}

async function loadLiveRuntime() {
  const startedAt = performance.now();
  appTrace("live-runtime.load.start");
  try {
    await preloadLocationSceneAsset();
    await Promise.all([liveCssLoadPath(), liveJsLoadPath()]);
    appTrace("live-runtime.load.complete", { durationMs: Math.round(performance.now() - startedAt) });
  } catch (error) {
    window.RuntimeDiagnostics?.captureError(error, "live-runtime-load");
    appTrace("live-runtime.load.fail", { durationMs: Math.round(performance.now() - startedAt), message: String(error?.message || error) });
    throw error;
  }
}

function bootstrap() {
  // Both the normal startup and reload recovery share one runtime task.
  if (window.liveRuntimePromise) {
    return window.liveRuntimePromise;
  }

  const startedAt = performance.now();
  window.liveRuntimePromise = (async () => {
    try {
      appTrace("bootstrap.update-internet.start");
      await assetManager.updateInternetStatus();
      appTrace("bootstrap.update-internet.complete", {
        durationMs: Math.round(performance.now() - startedAt),
        hasInternet: assetManager.hasInternet
      });

      await loadLiveRuntime();
      window.liveRuntimeReady = true;
      appTrace("bootstrap.runtime-ready");
      console.log("✅ Live runtime ready");
    } catch (err) {
      appTrace("bootstrap.runtime-failed", { message: String(err?.message || err) });
      window.RuntimeDiagnostics?.captureError(err, "bootstrap-live-runtime");
      console.error("❌ Live runtime failed", err);
      window.liveRuntimeReady = false;
      throw err;
    }
  })();

  return window.liveRuntimePromise;
}

async function resumeAfterReload() {
  const resume = sessionStorage.getItem("resumeAfterReload");
  const resumeMode = sessionStorage.getItem("resumeMode");
  sessionStorage.removeItem("resumeAfterReload");
  sessionStorage.removeItem("resumeMode");

  if (resume === "game") {
    gameState.world.mode = resumeMode;
    
    await bootstrap();
    setAffixesForCodex();
    
    document.body.classList.remove("boot-hidden");
    
    //await wait(150);
    
    //continueGame(resumeMode);
    
    
    try {
      continueGame(resumeMode);
    } catch(err) {
      console.error("CONTINUE GAME FAILED", err);
    }
    
     //console.error("after reload", resumeMode);

    //wait bootGame();
    return true;
  }

}

function runtimeHanlderError() {
  
  window.addEventListener("error", (event) => {
    showLoaderError({
      type: "RUNTIME_CRASH",
      message: event.message,
      stack: event.error?.stack,
      code: "RUNTIME_CRASH"
    });
  });
  
  window.addEventListener("unhandledrejection", (event) => {
    showLoaderError({
      type: "RUNTIME_CRASH",
      message: String(event.reason),
      stack: event.reason?.stack,
      code: "RUNTIME_CRASH"
    });
  });

}

 /*window.liveRuntimePromise =
  liveJsLoadPath()
    .then(() => {

      window.liveRuntimeReady = true;

      console.log("✅ Live runtime ready");
    })
    .catch(err => {

      console.error("❌ Live runtime failed", err);

      window.liveRuntimeReady = false;
    });*/



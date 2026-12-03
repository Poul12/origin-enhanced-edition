const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const enemySource = fs.readFileSync(path.join(__dirname, "../live/js/enemy.js"), "utf8");
const skillSource = fs.readFileSync(path.join(__dirname, "../live/js/skills-combat.js"), "utf8");
const enemySkillsSource = fs.readFileSync(path.join(__dirname, "../live/js/enemy-skills.js"), "utf8");
const combatSource = fs.readFileSync(path.join(__dirname, "../live/js/combat.js"), "utf8");
const combatStyleSource = fs.readFileSync(path.join(__dirname, "../live/js/combat-style.js"), "utf8");
const combatUtilitySource = fs.readFileSync(path.join(__dirname, "../live/js/combat-utility.js"), "utf8");
const menuViewSource = fs.readFileSync(path.join(__dirname, "../js/views/menuView.js"), "utf8");
const sharedSource = fs.readFileSync(path.join(__dirname, "../js/shared.js"), "utf8");

function functionSource(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `missing function ${name}`);
  const next = source.indexOf("\nfunction ", start + 1);
  return source.slice(start, next === -1 ? source.length : next);
}

test("enemy status deadlines are evaluated on gameTime without requiring the attack timeline", () => {
  const update = functionSource(enemySource, "updateEnemyStatusTimers");
  const context = {
    getGameTime: () => 5000,
    updateStatusEnemyUI: () => {},
    clearEnemyStun: (enemy) => { enemy.status.stun = 0; enemy.status.stunExpiresAt = 0; },
    clearEnemySlow: (enemy) => { enemy.status.slow = 0; enemy.status.slowExpiresAt = 0; }
  };
  vm.runInNewContext(update + "\nthis.update = updateEnemyStatusTimers;", context);

  const enemy = {
    vulnerable: true,
    vulnerableExpiresAt: 4000,
    poiseBroken: true,
    poiseBreakExpiresAt: 4000,
    maxPoise: 120,
    status: {
      stun: 0.001, stunExpiresAt: 6000,
      slow: 70, slowExpiresAt: 4000
    }
  };

  context.update(enemy, 0);
  assert.equal(enemy.vulnerable, false);
  assert.equal(enemy.poiseBroken, false);
  assert.equal(enemy.poise, 60);
  assert.equal(enemy.status.stun, 0.001);
  assert.equal(enemy.status.stunRemaining, 1000);
  assert.equal(enemy.status.slow, 0);
});

test("legacy performance.now status deadlines are discarded safely", () => {
  const update = functionSource(enemySource, "updateEnemyStatusTimers");
  const context = {
    getGameTime: () => 100,
    updateStatusEnemyUI: () => {},
    clearEnemyStun: (enemy) => { enemy.status.stun = 0; },
    clearEnemySlow: (enemy) => { enemy.status.slow = 0; }
  };
  vm.runInNewContext(update + "\nthis.update = updateEnemyStatusTimers;", context);

  const enemy = {
    vulnerable: true,
    poiseBroken: true,
    maxPoise: 80,
    status: { stun: 0.001, slow: 50 }
  };
  context.update(enemy, 0);

  assert.equal(enemy.vulnerable, false);
  assert.equal(enemy.poiseBroken, false);
  assert.equal(enemy.poise, 40);
  assert.equal(enemy.status.stun, 0);
  assert.equal(enemy.status.slow, 0);
});

test("enemy skill cooldown creation and readiness use the same gameTime clock", () => {
  const readyMatch = enemySkillsSource.match(/function isEnemySkillReady\(enemy, skillId\) \{[\s\S]*?\n\}/);
  assert.ok(readyMatch, "missing isEnemySkillReady function");
  const ready = readyMatch[0];
  const context = { getGameTime: () => 1000 };
  vm.runInNewContext(ready + "\nthis.ready = isEnemySkillReady;", context);

  assert.ok(enemySkillsSource.includes("runtimeSkill.expiresAt ="));
  assert.ok(enemySkillsSource.includes("getGameTime() + skill.cooldown * 1000"));
  assert.ok(enemySkillsSource.includes('runtimeSkill.cooldownClock = "gameTime"'));

  const enemy = { skillState: [{ id: "test", expiresAt: 4000 }] };
  assert.equal(context.ready(enemy, "test"), false);
  context.getGameTime = () => 4000;
  assert.equal(context.ready(enemy, "test"), true);
});
test("restoreCombat migrates old runtime-clock deadlines and cooldowns", () => {
  const restore = functionSource(combatSource, "restoreCombat");
  assert.match(restore, /slowExpiresAt/);
  assert.match(restore, /stunExpiresAt/);
  assert.match(restore, /vulnerableExpiresAt/);
  assert.match(restore, /poiseBreakExpiresAt/);
  assert.match(restore, /skill\.cooldownClock !== "gameTime"/);
});

test("enemy status expiry runs before the stopped or paused attack-timeline return", () => {
  const update = functionSource(enemySource, "updateEnemyAttack");
  assert.ok(update.indexOf("updateEnemyStatusTimers(enemy, slotIndex)") < update.indexOf("if (!timeline.isRunning || timeline.isPaused"));
});

test("stun and slow are assigned gameTime deadlines, not performance.now deadlines", () => {
  const applyStun = functionSource(skillSource, "applyEnemyStun");
  const applySlow = functionSource(skillSource, "applyEnemySlow");
  assert.ok(applyStun.includes("const now = getGameTime()"));
  assert.match(applyStun, /stunExpiresAt = .*now/);
  assert.ok(applySlow.includes("const now = getGameTime()"));
  assert.match(applySlow, /slowExpiresAt = .*now/);
  assert.ok(!applyStun.includes("performance.now()"));
  assert.ok(!applySlow.includes("performance.now()"));
});

test("defensive stance does not become active when stamina state blocks activation", () => {
  const startBlock = functionSource(combatSource, "startBlock");
  const activate = functionSource(combatSource, "activateDefensiveStance");
  assert.match(startBlock, /if \(staminaState\.disabled\) return false/);
  assert.match(startBlock, /return true/);
  assert.match(activate, /if \(!startBlock\(\)\) return false/);
  assert.ok(activate.indexOf("if (!startBlock()) return false") < activate.indexOf("playerBlock.active = true"));
  assert.ok(activate.indexOf("playerBlock.active = true") < activate.indexOf("skillsOff()"));
});

test("view loader preserves the combat menu lock even when no loader was displayed", () => {
  const loader = functionSource(menuViewSource, "withViewLoader");
  assert.match(loader, /setMenuDisabled\(gameState\?\.world\?\.inCombat === true\)/);
  assert.ok(loader.lastIndexOf("setMenuDisabled(gameState?.world?.inCombat === true)") > loader.indexOf("finally"));
});

test("combat recovery does not scroll the rebuilt battle view to the attack dialog", () => {
  const restoreStart = combatSource.indexOf("function restoreCombat()");
  assert.notEqual(restoreStart, -1);
  const restore = combatSource.slice(restoreStart);
  assert.match(restore, /focusOnAttackDialogBox\(\{\s*scroll:\s*false\s*\}\)/);
});


test("combat confirmation pauses real-time combat timers and resumes only its own pause", () => {
  const confirm = functionSource(sharedSource, "showCustomConfirm");
  assert.match(confirm, /isCritical = gameState\.combat\?\.flags\?\.isCritical === true/);
  assert.match(confirm, /combatTimersPausedByConfirm = pauseCombatTimers\("flee-confirm"\) === true/);
  assert.equal((sharedSource.match(/resumeCombatTimers\("flee-confirm"\)/g) || []).length, 2);
  assert.match(confirm, /finally/);
});

test("combat timer manager preserves remaining time across visibility pause", () => {
  const utility = fs.readFileSync(path.join(__dirname, "../live/js/combat-utility.js"), "utf8");
  const start = utility.indexOf("const combatTimers = new Map();");
  const end = utility.indexOf("\nlet actionLockTimeout = null;", start);
  assert.notEqual(start, -1, "missing combat timer manager");
  assert.notEqual(end, -1, "missing end of combat timer manager");
  const manager = utility.slice(start, end);
  let now = 1000;
  let nextId = 0;
  const timers = new Map();
  const context = {
    Date: { now: () => now },
    setTimeout: (callback, delay) => {
      const id = ++nextId;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout: id => timers.delete(id),
    gameState: { combat: { actionLock: { locked: false, until: 0 } } },
    window: { RuntimeDiagnostics: { record() {} } }
  };
  context.advance = ms => {
    now += ms;
    let due;
    do {
      due = [...timers.entries()].filter(([, timer]) => timer.at <= now);
      if (due.length) {
        for (const [id, timer] of due) {
          timers.delete(id);
          timer.callback();
        }
      }
    } while (due.length);
  };
  vm.runInNewContext(manager, context);
  let fired = 0;
  context.scheduleCombatTimer("pause-test", () => fired++, 1000);
  context.advance(350);
  assert.equal(context.pauseCombatTimers(), true);
  assert.equal(context.pauseCombatTimers(), false, "nested pause must not claim ownership");
  context.advance(5000);
  assert.equal(fired, 0);
  context.resumeCombatTimers();
  assert.equal(context.pauseCombatTimers(), true, "pause ownership must be released after resume");
  context.resumeCombatTimers();
  context.advance(649);
  assert.equal(fired, 0);
  context.advance(1);
  assert.equal(fired, 1);
});

test("combat timer manager replaces same-key timers and clears only encounter scope", () => {
  const utility = fs.readFileSync(path.join(__dirname, "../live/js/combat-utility.js"), "utf8");
  const start = utility.indexOf("const combatTimers = new Map();");
  const end = utility.indexOf("\nlet actionLockTimeout = null;", start);
  const manager = utility.slice(start, end);
  let now = 0;
  let nextId = 0;
  const timers = new Map();
  const context = {
    Date: { now: () => now },
    setTimeout: (callback, delay) => {
      const id = ++nextId;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout: id => timers.delete(id),
    gameState: { combat: { actionLock: { locked: false, until: 0 } } }
  };
  context.advance = ms => {
    now += ms;
    const due = [...timers.entries()].filter(([, timer]) => timer.at <= now);
    for (const [id, timer] of due) {
      timers.delete(id);
      timer.callback();
    }
  };
  vm.runInNewContext(manager, context);
  let oldFired = 0;
  let newFired = 0;
  let persistentFired = 0;
  context.scheduleCombatTimer("replace", () => oldFired++, 100);
  context.scheduleCombatTimer("replace", () => newFired++, 200);
  context.advance(200);
  assert.equal(oldFired, 0);
  assert.equal(newFired, 1);

  context.scheduleCombatTimer("encounter", () => oldFired++, 200);
  context.scheduleCombatTimer("persistent", () => persistentFired++, 200, { scope: "persistent" });
  context.clearCombatTimers();
  context.advance(250);
  assert.equal(oldFired, 0);
  assert.equal(persistentFired, 1);
});


test("shrine buff pause diagnostics trace timer ownership and remaining time", () => {
  const utility = fs.readFileSync(path.join(__dirname, "../live/js/combat-utility.js"), "utf8");
  const skills = fs.readFileSync(path.join(__dirname, "../live/js/skills-combat.js"), "utf8");
  const shared = fs.readFileSync(path.join(__dirname, "../js/shared.js"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "../js/app.js"), "utf8");

  assert.match(utility, /combat\.timers\.pause\.request/);
  assert.match(utility, /combat\.timers\.resume\.request/);
  assert.match(utility, /source = "unspecified"/);
  assert.match(shared, /pauseCombatTimers\("flee-confirm"\)/);
  assert.match(shared, /resumeCombatTimers\("flee-confirm"\)/);
  assert.match(shared, /combat\.confirm\.pause\.result/);
  assert.match(app, /pauseCombatTimers\("visibility"\)/);
  assert.match(app, /resumeCombatTimers\("visibility"\)/);
  assert.match(app, /combat\.visibility\.pause\.skipped/);
  assert.match(skills, /combat\.buff\.created/);
  assert.match(skills, /combat\.buff\.expiry\.callback/);
  assert.match(skills, /combat\.buff\.remove/);
});

test("visibility diagnostics explicitly expose the flee-confirm overlap case", () => {
  const app = fs.readFileSync(path.join(__dirname, "../js/app.js"), "utf8");
  const shared = fs.readFileSync(path.join(__dirname, "../js/shared.js"), "utf8");
  assert.match(app, /appPaused: appState\.isPaused === true/);
  assert.match(app, /visibilityPaused: appState\.visibilityPaused === true/);
  assert.match(shared, /appPausedBeforeConfirm: appState\?\.isPaused === true/);
  assert.match(shared, /visibilityPausedBeforeConfirm: appState\?\.visibilityPaused === true/);
});


test("Critical State converts an active defensive stance into a manual timed rescue", () => {
  const utility = fs.readFileSync(path.join(__dirname, "../live/js/combat-utility.js"), "utf8");
  const combat = fs.readFileSync(path.join(__dirname, "../live/js/combat.js"), "utf8");
  const enterCritical = functionSource(utility, "enterCriticalState");
  const stopBlock = functionSource(combat, "stopBlock");
  const deactivate = functionSource(combat, "deactivateDefensiveStance");
  const shieldAction = functionSource(combat, "handleShieldAction");
  const execute = functionSource(combat, "executeTimedBlock");

  assert.ok(enterCritical.indexOf('deactivateDefensiveStance({ criticalTransition: true })') <
    enterCritical.indexOf('lockActions({ duration: Infinity, reason: "critical"'),
    "defensive stance must be torn down before Critical State lock setup");
  assert.match(stopBlock, /if \(!preserveCriticalLock\)\s*\{\s*unlockCriticalActions\(\);/);
  assert.match(deactivate, /stopBlock\(\{ preserveCriticalLock: criticalTransition \}\)/);
  assert.match(deactivate, /playerBlock\.cooldownUntil = criticalTransition \? 0 : getGameTime\(\) \+ COOLDOWN/);
  assert.match(shieldAction, /if \(combat\.flags\.isCritical\)[\s\S]*?executeTimedBlock\(\);[\s\S]*?return;/);
  assert.ok(shieldAction.indexOf("if (combat.flags.isCritical)") < shieldAction.indexOf("if (combat.playerBlock.active)"),
    "Critical State shield handling must take precedence over ordinary stance toggle");
  assert.match(execute, /if \(!gameState\.combat\.flags\.isCritical\)\s*\{\s*playerBlock\.mode = "timed";\s*\}/);
});

test("Critical State defensive rescue cannot auto-resolve while the stance is inactive", () => {
  const combat = fs.readFileSync(path.join(__dirname, "../live/js/combat.js"), "utf8");
  const applyBlock = functionSource(combat, "applyBlock");
  const execute = functionSource(combat, "executeTimedBlock");
  assert.match(execute, /if \(gameState\.combat\.flags\.isCritical\) \{\s*performEnemyFinisherAttack/);
  assert.match(applyBlock, /if \(!playerBlock\.active\) return incomingDamage/);
  assert.match(applyBlock, /playerBlock\.mode === "defensive" && gameState\.combat\.flags\.isCritical/);
});


test("Critical State death clears the infinite action lock and finisher timers", () => {
  const utility = fs.readFileSync(path.join(__dirname, "../live/js/combat-utility.js"), "utf8");
  const death = functionSource(utility, "handlePlayerDeath");
  assert.match(death, /combat\.actionLock\?\.locked[\s\S]*?combat\.actionLock\.reason === "critical"[\s\S]*?unlockCriticalActions\(\)/);
  assert.ok(death.indexOf("unlockCriticalActions()") < death.indexOf("exitCombat()"));
  assert.match(death, /cancelCriticalFinisherBar\(\)/);
});

test("Critical State exit cancels its pending finisher warning and cleanup timers", () => {
  const utility = fs.readFileSync(path.join(__dirname, "../live/js/combat-utility.js"), "utf8");
  const animations = fs.readFileSync(path.join(__dirname, "../live/js/combat-animations.js"), "utf8");
  const exit = functionSource(utility, "exitCriticalState");
  const cancel = functionSource(animations, "cancelCriticalFinisherBar");
  const start = functionSource(animations, "startFinisherBar");
  assert.match(exit, /cancelCriticalFinisherBar\(\)/);
  assert.match(cancel, /clearTimeout\(criticalFinisherWarningTimeout\)/);
  assert.match(cancel, /clearTimeout\(criticalFinisherCleanupTimeout\)/);
  assert.match(cancel, /enemyFinisherActive = false/);
  assert.match(start, /criticalFinisherWarningTimeout = setTimeout/);
  assert.match(start, /criticalFinisherCleanupTimeout = setTimeout/);
  assert.match(start, /if \(gameState\.combat\.flags\.isCritical\)[\s\S]*?showEnemyOutcome/);
});

test("Critical State Perfect Block does not advance Duelist precision chain", () => {
  const combat = fs.readFileSync(path.join(__dirname, "../live/js/combat.js"), "utf8");
  const resolve = functionSource(combat, "resolveTimedBlock");
  assert.match(resolve, /if \(!gameState\.combat\.flags\.isCritical\) \{\s*extendPerfectBlockChain\(playerBlock\);\s*\}/);
  assert.equal((resolve.match(/extendPerfectBlockChain\(playerBlock\)/g) || []).length, 1);
});


test("Critical State block timing grants no ordinary Perfect Block rewards or side effects", () => {
  const resolve = functionSource(combatSource, "resolveTimedBlock");

  function createContext(isCritical, elapsed) {
    const playerBlock = { startTime: 0, lastResult: null, stackChain: 2 };
    const calls = [];
    const context = {
      gameState: {
        combat: {
          playerBlock,
          flags: { isCritical, isBlocked: false },
          openingStrike: { windUpMultiplier: 1 },
          perfectChainStacks: 3,
          parryMaster: null
        },
        world: { mode: "story", expeditionMode: "normal", selectedSlotIndex: 0 },
        expedition: { modes: { normal: { level: { perfectBlock: 0 }, run: { perfectBlock: 0 } } } },
        char: { combatAffixes: {}, bonus: { perfectChainBonus: false }, equipment: {} },
        resources: { staminaState: { current: 20, max: 100 } }
      },
      getGameTime: () => elapsed,
      PERFECT_CENTER: 260,
      STAMINA_COST: { TIMED_BLOCK: 15 },
      getBlockWindows: () => ({ perfect: 10, normal: 30, miss: 30 }),
      getTimedBlockCooldown: () => 600,
      getTimedBlockReduction: () => 0.5,
      getStaminaNormalBlockReduction: value => value * 0.8,
      endTimedBlock: (result, cooldown) => {
        calls.push(["endTimedBlock", result, cooldown]);
        playerBlock.active = false;
        playerBlock.lastResult = result;
        playerBlock.cooldownUntil = elapsed + cooldown;
      },
      playSound: (...args) => calls.push(["playSound", ...args]),
      showOutcome: (...args) => calls.push(["showOutcome", ...args]),
      t: value => value,
      getPerfectBlockRefund: () => 7,
      onPerfectBlock: () => calls.push(["onPerfectBlock"]),
      tryTriggerBlockReward: () => calls.push(["tryTriggerBlockReward"]),
      tryInterruptEnemy: () => calls.push(["tryInterruptEnemy"]),
      extendPerfectBlockChain: () => calls.push(["extendPerfectBlockChain"]),
      reducePerfectBlockChain: () => calls.push(["reducePerfectBlockChain"]),
      addWeaponMasteryExp: () => calls.push(["addWeaponMasteryExp"]),
      gainStamina: () => calls.push(["gainStamina"]),
      healPlayer: () => calls.push(["healPlayer"]),
      applyArmorBreak: () => calls.push(["applyArmorBreak"]),
      applyBleed: () => calls.push(["applyBleed"]),
      longswordOnPerfect: () => calls.push(["longswordOnPerfect"]),
      updateStatusPlayerUI: () => calls.push(["updateStatusPlayerUI"]),
      reduceSkillCooldown: () => calls.push(["reduceSkillCooldown"]),
      setSkillDisabled: () => calls.push(["setSkillDisabled"]),
      showReward: () => calls.push(["showReward"]),
      showStaminaPopup: () => calls.push(["showStaminaPopup"]),
      recalculateDefenseBonus: () => calls.push(["recalculateDefenseBonus"])
    };
    vm.runInNewContext(resolve + "\nthis.resolve = resolveTimedBlock;", context);
    return { context, calls, playerBlock };
  }

  for (const [elapsed, expectedResult, expectedReduction] of [
    [260, "perfect", 1],
    [280, "normal", 0.4],
    [300, "miss", 0]
  ]) {
    const { context, calls, playerBlock } = createContext(true, elapsed);
    const staminaBefore = context.gameState.resources.staminaState.current;
    const result = context.resolve(100, { blockPower: 1 }, {});
    assert.equal(result, expectedReduction);
    assert.equal(playerBlock.lastResult, expectedResult);
    assert.equal(context.gameState.flags?.isBlocked, undefined);
    assert.equal(context.gameState.combat.flags.isBlocked, true);
    assert.equal(context.gameState.resources.staminaState.current, staminaBefore);
    assert.equal(context.gameState.expedition.modes.normal.level.perfectBlock, 0);
    assert.equal(context.gameState.combat.perfectChainStacks, 3);
    assert.equal(playerBlock.stackChain, 2);
    assert.deepEqual(calls.filter(call => call[0] === "endTimedBlock").map(call => call[1]), [expectedResult]);
    assert.equal(calls.some(call => !["endTimedBlock", "playSound", "showOutcome"].includes(call[0])), false);
  }

  const ordinary = createContext(false, 260);
  const ordinaryResult = ordinary.context.resolve(100, { blockPower: 1 }, {});
  assert.equal(ordinaryResult, 1);
  assert.ok(ordinary.calls.some(call => call[0] === "onPerfectBlock"));
  assert.ok(ordinary.calls.some(call => call[0] === "tryTriggerBlockReward"));
  assert.ok(ordinary.calls.some(call => call[0] === "extendPerfectBlockChain"));
  assert.equal(ordinary.context.gameState.resources.staminaState.current, 27);
});


test("Berserker Critical State finisher records only the rescue result and grants no normal bleed effects", () => {
  const handler = functionSource(combatStyleSource, "handleBleedAttack");
  const calls = [];
  const enemy = {
    bleedStacks: 3,
    bleedReady: true,
    perfectBleed: { stacks: 2 },
    hitAfterResolve: false
  };
  const context = {
    getTimingResult: () => "perfect",
    gameState: {
      combat: { flags: { isCritical: true }, bleedTimingActive: true },
      world: { selectedSlotIndex: 4 }
    },
    stopBleedTimingUI: () => calls.push(["stopBleedTimingUI"]),
    performEnemyFinisherAttack: (...args) => calls.push(["performEnemyFinisherAttack", ...args]),
    extendBleedStack: () => calls.push(["extendBleedStack"]),
    playSound: () => calls.push(["playSound"]),
    triggerBleedBurst: () => calls.push(["triggerBleedBurst"]),
    triggerCriticalShake: () => calls.push(["triggerCriticalShake"]),
    showOutcome: () => calls.push(["showOutcome"]),
    reduceBleedStack: () => calls.push(["reduceBleedStack"]),
    updateBleedRing: () => calls.push(["updateBleedRing"]),
    performance: { now: () => 1234 },
    getPlayerAttackSpeed: () => 1,
    calculatePlayerCooldown: () => 500,
    startAttackCooldown: () => calls.push(["startAttackCooldown"]),
    playerAttackCooldown: { playerCooldownEnd: 0 },
    gameTime: {}
  };
  vm.runInNewContext(handler + "\\nthis.handle = handleBleedAttack;", context);

  context.handle(enemy, {});

  assert.equal(enemy.bleedLastResult, "perfect");
  assert.equal(enemy.bleedStacks, 3);
  assert.equal(enemy.bleedReady, true);
  assert.equal(enemy.hitAfterResolve, true);
  assert.equal(context.gameState.combat.bleedTimingActive, false);
  assert.deepEqual(calls, [
    ["stopBleedTimingUI"],
    ["performEnemyFinisherAttack", enemy, 4]
  ]);
});


test("Warden Critical State hit bypasses normal spear debuff application", () => {
  const handler = functionSource(combatStyleSource, "spearOnHit");
  const calls = [];
  const context = {
    gameState: { combat: { flags: { isCritical: true }, activeRingMode: null } },
    resolveSpearControl: enemy => calls.push(["resolveSpearControl", enemy]),
    applySpearDebuff: (...args) => calls.push(["applySpearDebuff", ...args])
  };
  vm.runInNewContext(handler + "\\nthis.handle = spearOnHit;", context);
  const enemy = { spear: { stacks: 0 } };

  context.handle(enemy, { str: 100 });

  assert.equal(context.gameState.combat.activeRingMode, "spear");
  assert.deepEqual(calls, [["resolveSpearControl", enemy]]);
});

test("Warden Critical State timing records only the rescue result and grants no control rewards", () => {
  const resolver = functionSource(combatStyleSource, "resolveSpearControl");

  for (const result of ["perfect", "normal", "miss"]) {
    const calls = [];
    const enemy = {
      spear: { stacks: 3, slow: 0.1, windupBonus: 100, pushback: 200, expiresAt: 5000, stackControl: 2 },
      spearLastResult: null
    };
    const context = {
      gameState: {
        combat: { flags: { isCritical: true }, spearDiscipline: { isActive: true } },
        char: { combatAffixes: {}, bonus: {} },
        world: { selectedSlotIndex: 2 }
      },
      getTimingResult: () => result,
      getGameTime: () => 1000,
      performEnemyFinisherAttack: (...args) => calls.push(["performEnemyFinisherAttack", ...args]),
      resetSpear: (...args) => calls.push(["resetSpear", ...args]),
      resetSpearUI: () => calls.push(["resetSpearUI"]),
      stopSpearControlUI: () => calls.push(["stopSpearControlUI"]),
      extendSpearControl: () => calls.push(["extendSpearControl"]),
      reduceSpearControl: () => calls.push(["reduceSpearControl"]),
      tryInterruptEnemy: () => calls.push(["tryInterruptEnemy"]),
      playSound: () => calls.push(["playSound"]),
      updateStatusEnemyUI: () => calls.push(["updateStatusEnemyUI"]),
      addWeaponMasteryExp: () => calls.push(["addWeaponMasteryExp"]),
      gainEnergy: () => calls.push(["gainEnergy"]),
      gainStamina: () => calls.push(["gainStamina"]),
      applyArmorBreak: () => calls.push(["applyArmorBreak"]),
      showOutcome: () => calls.push(["showOutcome"]),
      setSkillDisabled: () => calls.push(["setSkillDisabled"]),
      document: { getElementById: () => ({ classList: { add() {}, remove() {} } }), querySelectorAll: () => [] },
      requestAnimationFrame: callback => callback()
    };
    vm.runInNewContext(resolver + "\\nthis.resolve = resolveSpearControl;", context);

    context.resolve(enemy);

    assert.equal(enemy.spearLastResult, result);
    assert.deepEqual(calls, [
      ["performEnemyFinisherAttack", enemy, 2],
      ["resetSpear", enemy],
      ["resetSpearUI"],
      ["stopSpearControlUI"]
    ], result);
  }
});

test("Critical State perfect rescue for Duelist, Berserker, and Warden skips all finisher damage resolution", () => {
  const finisher = functionSource(combatUtilitySource, "performEnemyFinisherAttack");
  for (const resultType of ["block", "bleed", "spear"]) {
    const calls = [];
    const enemy = {
      dmg: 999,
      finisherTimeout: null,
      bleedLastResult: resultType === "bleed" ? "perfect" : null,
      spearLastResult: resultType === "spear" ? "perfect" : null
    };
    const combat = {
      flags: { isCritical: true, finisherResolved: false, isBlocked: resultType === "block" },
      playerBlock: { lastResult: resultType === "block" ? "perfect" : null },
      stats: { currentHp: 0 }
    };
    const context = {
      gameState: { combat },
      getPlayerStats: () => ({}),
      clearTimeout: () => calls.push(["clearTimeout"]),
      applyBlock: () => { calls.push(["applyBlock"]); return 999; },
      calculateReducedEnemyDamage: () => { calls.push(["calculateReducedEnemyDamage"]); return { dmg: 999 }; },
      triggerCriticalShake: () => calls.push(["triggerCriticalShake"]),
      updatePlayerHp: hp => { calls.push(["updatePlayerHp", hp]); combat.stats.currentHp = hp; },
      resolveFinalEnemyAttack: target => calls.push(["resolveFinalEnemyAttack", target])
    };
    vm.runInNewContext(finisher + "\\nthis.runFinisher = performEnemyFinisherAttack;", context);

    context.runFinisher(enemy, 0);

    assert.equal(combat.stats.currentHp, 2, resultType);
    assert.equal(combat.flags.finisherResolved, true, resultType);
    assert.equal(calls.some(call => call[0] === "applyBlock"), false, resultType);
    assert.equal(calls.some(call => call[0] === "calculateReducedEnemyDamage"), false, resultType);
    assert.deepEqual(calls.filter(call => call[0] === "updatePlayerHp").map(call => call[1]), [2]);
    assert.equal(calls.some(call => call[0] === "resolveFinalEnemyAttack"), true, resultType);
  }
});

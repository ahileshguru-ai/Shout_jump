/**
 * Entry point: immediate game launch upon microphone permission,
 * Space/Tap fallback, live HUD voice meter, and requestAnimationFrame loop.
 */

import { MicController, SfxPlayer } from './audio.js';
import { WorldGenerator } from './world.js';
import { GameRenderer } from './renderer.js';
import { EchoMarioGame } from './game.js';

const canvas = document.getElementById('gameCanvas');
const hud = document.getElementById('hud');
const scoreValue = document.getElementById('scoreValue');
const coinsValue = document.getElementById('coinsValue');
const bestValue = document.getElementById('bestValue');
const comboPill = document.getElementById('comboPill');
const comboValue = document.getElementById('comboValue');
const biomeBadge = document.getElementById('biomeBadge');

const micStatusDot = document.getElementById('micStatusDot');
const micModeLabel = document.getElementById('micModeLabel');
const meterFill = document.getElementById('meterFill');
const meterThreshold = document.getElementById('meterThreshold');
const micLevelText = document.getElementById('micLevelText');

const sensitivitySliders = document.querySelectorAll('[data-sensitivity-slider]');
const sensStepButtons = document.querySelectorAll('[data-sens-step]');
const sensReadouts = document.querySelectorAll('[data-sens-readout]');
const sensBadges = document.querySelectorAll('[data-sens-badge]');
const calibrateBtn = document.getElementById('calibrateBtn');
const sfxToggleBtn = document.getElementById('sfxToggleBtn');
const pauseBtn = document.getElementById('pauseBtn');

const startOverlay = document.getElementById('startOverlay');
const enableMicBtn = document.getElementById('enableMicBtn');
const keyboardModeBtn = document.getElementById('keyboardModeBtn');
const micErrorBanner = document.getElementById('micErrorBanner');

const pauseOverlay = document.getElementById('pauseOverlay');
const resumeBtn = document.getElementById('resumeBtn');
const restartFromPauseBtn = document.getElementById('restartFromPauseBtn');

const gameOverOverlay = document.getElementById('gameOverOverlay');
const newBestBadge = document.getElementById('newBestBadge');
const deathReasonText = document.getElementById('deathReasonText');
const finalScore = document.getElementById('finalScore');
const finalBest = document.getElementById('finalBest');
const finalCoins = document.getElementById('finalCoins');
const finalStomps = document.getElementById('finalStomps');
const playAgainBtn = document.getElementById('playAgainBtn');
const switchInputBtn = document.getElementById('switchInputBtn');

const mic = new MicController();
const sfx = new SfxPlayer(mic);
const world = new WorldGenerator();
const renderer = new GameRenderer(canvas);

function updateMeters(intensity, threshold, inputMode, isCalibrating) {
  const pct = Math.round(intensity * 100);
  meterThreshold.style.left = `${Math.round(threshold * 100)}%`;
  meterFill.style.width = `${pct}%`;
  micLevelText.textContent = isCalibrating ? 'Cal...' : `${pct}%`;

  if (inputMode === 'key') {
    micStatusDot.dataset.state = 'key';
    micModeLabel.textContent = 'KEY';
  } else if (intensity >= threshold) {
    micStatusDot.dataset.state = 'active';
    micModeLabel.textContent = 'JUMP!';
  } else if (mic.isReady) {
    micStatusDot.dataset.state = 'live';
    micModeLabel.textContent = isCalibrating ? 'CAL' : 'MIC';
  } else {
    micStatusDot.dataset.state = 'off';
    micModeLabel.textContent = 'MIC';
  }
}

const game = new EchoMarioGame({
  renderer,
  world,
  mic,
  sfx,
  onHudUpdate: (data) => {
    scoreValue.textContent = String(data.score);
    coinsValue.textContent = String(data.coins);
    bestValue.textContent = String(data.bestScore);
    biomeBadge.textContent = data.biomeName;
    if (data.combo > 1) {
      comboPill.hidden = false;
      comboValue.textContent = `x${data.combo}`;
    } else {
      comboPill.hidden = true;
    }
  },
  onGameOver: (summary) => {
    finalScore.textContent = String(summary.score);
    finalBest.textContent = String(summary.bestScore);
    finalCoins.textContent = String(summary.coinsCollected);
    finalStomps.textContent = String(summary.stomps);
    deathReasonText.textContent = summary.reason;
    newBestBadge.hidden = !summary.isNewBest;
    gameOverOverlay.hidden = false;
  },
});

function handleResize() {
  renderer.resize();
}
window.addEventListener('resize', handleResize);
handleResize();

function showPlayState(inputMode) {
  startOverlay.hidden = true;
  pauseOverlay.hidden = true;
  gameOverOverlay.hidden = true;
  hud.hidden = false;
  game.startRun(inputMode);
}

enableMicBtn.addEventListener('click', async () => {
  micErrorBanner.hidden = true;
  enableMicBtn.disabled = true;
  const labelSpan = enableMicBtn.querySelector('span');
  labelSpan.textContent = 'Waiting for Allow...';

  const hintTimer = window.setTimeout(() => {
    if (enableMicBtn.disabled) {
      labelSpan.textContent = 'Click Allow in Browser Popup...';
    }
  }, 1800);

  try {
    await mic.enable();
    window.clearTimeout(hintTimer);
    enableMicBtn.disabled = false;
    labelSpan.textContent = 'Allow Microphone & Play';
    showPlayState('mic');
  } catch (err) {
    window.clearTimeout(hintTimer);
    enableMicBtn.disabled = false;
    labelSpan.textContent = 'Allow Microphone & Play';
    micErrorBanner.hidden = false;
    const isDenied = err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
    micErrorBanner.textContent = isDenied
      ? 'Microphone permission was blocked. Please allow mic access in your browser address bar and click again, or play with Space / Tap below.'
      : err?.message || 'Could not access microphone. You can still play using Space / Tap mode.';
  }
});

keyboardModeBtn.addEventListener('click', () => {
  showPlayState('key');
});

const SENSITIVITY_KEY = 'super_echo_run_mic_sens_v1';

function describeSensitivity(val) {
  if (val < 1.2) return 'Loud Sound Needed';
  if (val <= 2.4) return 'Balanced';
  if (val <= 3.6) return 'Sensitive';
  return 'Soft Voice Ready';
}

function applySensitivity(rawVal) {
  const clamped = Math.round(Math.max(0.4, Math.min(5.0, Number(rawVal) || 2.0)) * 10) / 10;
  mic.setSensitivity(clamped);
  localStorage.setItem(SENSITIVITY_KEY, String(clamped));

  const label = `${clamped.toFixed(1)}x`;
  for (const slider of sensitivitySliders) {
    slider.value = String(clamped);
  }
  for (const out of sensReadouts) {
    out.textContent = label;
  }
  for (const badge of sensBadges) {
    badge.textContent = `${label} • ${describeSensitivity(clamped)}`;
  }
}

applySensitivity(localStorage.getItem(SENSITIVITY_KEY) || 2.0);

for (const slider of sensitivitySliders) {
  slider.addEventListener('input', (e) => {
    applySensitivity(e.target.value);
  });
}

for (const btn of sensStepButtons) {
  btn.addEventListener('click', () => {
    const delta = Number(btn.dataset.sensStep || 0);
    applySensitivity(mic.sensitivity + delta);
  });
}

calibrateBtn.addEventListener('click', () => {
  if (mic.isReady) {
    mic.startCalibration();
  }
});

sfxToggleBtn.addEventListener('click', () => {
  sfx.enabled = !sfx.enabled;
  sfxToggleBtn.setAttribute('aria-pressed', String(sfx.enabled));
});

pauseBtn.addEventListener('click', () => {
  if (game.mode === 'playing') {
    game.pause();
    pauseOverlay.hidden = false;
  } else if (game.mode === 'paused') {
    pauseOverlay.hidden = true;
    game.resume();
  }
});

resumeBtn.addEventListener('click', () => {
  pauseOverlay.hidden = true;
  game.resume();
});

restartFromPauseBtn.addEventListener('click', () => {
  showPlayState(game.inputMode);
});

playAgainBtn.addEventListener('click', () => {
  showPlayState(game.inputMode);
});

switchInputBtn.addEventListener('click', () => {
  gameOverOverlay.hidden = true;
  hud.hidden = true;
  startOverlay.hidden = false;
  game.mode = 'ready';
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Minus' || e.code === 'BracketLeft') {
    applySensitivity(mic.sensitivity - 0.3);
    return;
  }
  if (e.code === 'Equal' || e.code === 'BracketRight') {
    applySensitivity(mic.sensitivity + 0.3);
    return;
  }

  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (game.mode === 'playing') {
      game.pause();
      pauseOverlay.hidden = false;
    } else if (game.mode === 'paused') {
      pauseOverlay.hidden = true;
      game.resume();
    }
    return;
  }

  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    if (game.mode === 'playing' && game.inputMode === 'key') {
      e.preventDefault();
      game.setKeyHeld(true);
    } else if (game.mode === 'gameover' && performance.now() - game.gameOverAt > 900) {
      e.preventDefault();
      showPlayState(game.inputMode);
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    game.setKeyHeld(false);
  }
});

canvas.addEventListener('pointerdown', () => {
  if (game.mode === 'playing' && game.inputMode === 'key') {
    game.setKeyHeld(true);
  }
});

window.addEventListener('pointerup', () => {
  game.setKeyHeld(false);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.mode === 'playing') {
    game.pause();
    pauseOverlay.hidden = false;
  }
});

window.addEventListener('blur', () => {
  game.setKeyHeld(false);
});

let lastTs = performance.now();
let vocalRestartCooldown = 0;

function tick(now) {
  const dt = (now - lastTs) / 1000;
  lastTs = now;

  game.step(dt);
  updateMeters(game.micIntensity, mic.activationThreshold, game.inputMode, mic.isCalibrating);

  if (
    game.mode === 'gameover' &&
    game.inputMode === 'mic' &&
    now - game.gameOverAt > 1100 &&
    game.micIntensity > 0.65
  ) {
    vocalRestartCooldown += dt;
    if (vocalRestartCooldown > 0.14) {
      vocalRestartCooldown = 0;
      showPlayState('mic');
    }
  } else {
    vocalRestartCooldown = 0;
  }

  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);

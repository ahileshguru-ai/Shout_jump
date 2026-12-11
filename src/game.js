/**
 * Core Super Echo Run engine: pure Mario-style platforming driven by voice intensity.
 */

import { WORLD_HEIGHT, GROUND_Y, getWorldForLevel } from './world.js';
import { ParticleSystem } from './particles.js';

const BEST_SCORE_KEY = 'super_echo_run_best_v1';

export class EchoMarioGame {
  constructor({ renderer, world, mic, sfx, onHudUpdate, onGameOver }) {
    this.renderer = renderer;
    this.world = world;
    this.mic = mic;
    this.sfx = sfx;
    this.particles = new ParticleSystem();

    this.onHudUpdate = onHudUpdate;
    this.onGameOver = onGameOver;

    this.mode = 'ready'; // 'ready' | 'playing' | 'paused' | 'gameover'
    this.inputMode = 'mic'; // 'mic' | 'key'
    this.keyHeld = false;
    this.keyIntensity = 0;

    this.time = 0;
    this.cameraX = 0;
    this.cameraSpeed = 235;
    this.micIntensity = 0;
    this.shake = 0;

    this.score = 0;
    this.level = 1;
    this.bestScore = Number(localStorage.getItem(BEST_SCORE_KEY) || 0);
    this.coinsCollected = 0;
    this.stomps = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.distancePoints = 0;
    this.gameOverAt = 0;

    this.player = this._createPlayer();
    this._rippleCooldown = 0;

    this.resetWorld();
  }

  _createPlayer() {
    return {
      x: 150,
      y: GROUND_Y - 22,
      r: 22,
      vx: 235,
      vy: 0,
      grounded: true,
      coyoteTime: 0.11,
      hoverFuel: 0.85,
      bonkLock: 0,
      scaleX: 1,
      scaleY: 1,
      hasShield: false,
      invuln: 0,
    };
  }

  resetWorld() {
    this.world.reset();
    this.particles.clear();
    this.player = this._createPlayer();
    this.cameraX = 0;
    this.cameraSpeed = 235;
    this.score = 0;
    this.level = 1;
    this.coinsCollected = 0;
    this.stomps = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.distancePoints = 0;
    this.shake = 0;
    this.keyHeld = false;
    this.keyIntensity = 0;
    this.mic.resetPeak();
    this._notifyHud();
  }

  startRun(inputMode) {
    if (inputMode) {
      this.inputMode = inputMode;
    }
    this.resetWorld();
    this.mode = 'playing';
  }

  pause() {
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.keyHeld = false;
      this.keyIntensity = 0;
    }
  }

  resume() {
    if (this.mode === 'paused') {
      this.mode = 'playing';
    }
  }

  setKeyHeld(held) {
    this.keyHeld = held;
  }

  _sampleInput(dt) {
    if (this.inputMode === 'mic' && this.mic.isReady) {
      return this.mic.sample();
    }
    if (this.keyHeld) {
      this.keyIntensity = Math.min(1, this.keyIntensity + dt * 4.0);
    } else {
      this.keyIntensity = Math.max(0, this.keyIntensity - dt * 5.5);
    }
    return this.keyIntensity;
  }

  step(rawDt) {
    const dt = Math.min(0.033, Math.max(0.001, rawDt));
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 28);

    this.micIntensity = this._sampleInput(dt);

    if (this.mode === 'ready') {
      this.player.y = GROUND_Y - 22;
      this.renderer.render(this._renderState(), dt);
      return;
    }

    if (this.mode === 'paused' || this.mode === 'gameover') {
      this.particles.update(dt);
      this.renderer.render(this._renderState(), dt);
      return;
    }

    this._updatePlaying(dt);
    this.renderer.render(this._renderState(), dt);
  }

  _updatePlaying(dt) {
    const p = this.player;
    const threshold = this.mic.activationThreshold;
    const intensity = this.micIntensity;

    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    p.scaleX += (1 - p.scaleX) * Math.min(1, dt * 14);
    p.scaleY += (1 - p.scaleY) * Math.min(1, dt * 14);
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.bonkLock > 0) p.bonkLock = Math.max(0, p.bonkLock - dt);

    // Smooth Mario forward speed scales clearly with each Checkpoint Level
    const baseSpeed = Math.min(415, 235 + (this.level - 1) * 26 + this.score * 0.025);
    const vocalSurge = intensity >= threshold ? intensity * 48 : 0;
    p.vx = baseSpeed + vocalSurge;
    this.cameraSpeed = p.vx;

    if (p.grounded) {
      p.coyoteTime = 0.12;
      p.hoverFuel = 0.88;
    } else {
      p.coyoteTime = Math.max(0, p.coyoteTime - dt);
    }

    // Instant sound-intensity jump & prolonged airtime lift
    const levelGravity = 1520 + Math.min(340, (this.level - 1) * 65);
    const levelJumpBoost = Math.min(75, (this.level - 1) * 14);

    if (intensity >= threshold && p.bonkLock <= 0) {
      if (p.coyoteTime > 0) {
        const jumpPower = 485 + intensity * 405 + levelJumpBoost;
        p.vy = -jumpPower;
        p.grounded = false;
        p.coyoteTime = 0;
        p.hoverFuel = 0.44 + intensity * 0.66;
        p.scaleX = 0.78;
        p.scaleY = 1.25;

        this.sfx.playJump(intensity);
        this.particles.emitSonicRipple(p.x, p.y, intensity);
        this.particles.emitBurst(p.x, p.y + p.r, {
          count: 8,
          color: '#fde047',
          speedMin: 40,
          speedMax: 140,
          baseAngle: Math.PI * 0.5,
          spread: Math.PI * 0.8,
        });
      } else if (p.hoverFuel > 0) {
        // Louder sustained sound keeps climbing higher and extends airtime
        const liftAccel = levelGravity * 0.55 + intensity * 1320;
        p.vy -= liftAccel * dt;
        const maxRise = -(390 + intensity * 270);
        if (p.vy < maxRise) {
          p.vy = maxRise;
        }
        const drainRate = Math.max(0.38, 1.1 - intensity * 0.65);
        p.hoverFuel = Math.max(0, p.hoverFuel - dt * drainRate);
      } else {
        // Gentle sustained-sound hangtime glide
        p.vy = Math.min(p.vy, 380);
      }

      this._rippleCooldown -= dt;
      if (this._rippleCooldown <= 0) {
        this.particles.emitSonicRipple(p.x, p.y, intensity);
        this._rippleCooldown = 0.14;
      }
    }

    // Crisp Mario gravity scaling slightly with level pace
    p.vy += levelGravity * dt;
    p.vy = Math.min(p.vy, 820);

    const prevX = p.x;
    const prevY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.y - p.r < 24) {
      p.y = 24 + p.r;
      p.vy = Math.max(0, p.vy * 0.25);
    }

    p.grounded = false;
    this._resolveSolids(prevX, prevY, dt);
    this._resolveBlocks(prevX, prevY, dt);
    this._resolveCollectibles();
    this._resolveFlagpoles();

    if (this._resolveEnemies(prevY, dt)) return;

    // Camera follows Mario smoothly
    this.cameraX = Math.max(0, p.x - this.renderer.viewWidth * 0.26);

    const newDistScore = Math.floor(p.x / 55);
    if (newDistScore > this.distancePoints) {
      this.score += newDistScore - this.distancePoints;
      this.distancePoints = newDistScore;
    }

    this.world.update(this.cameraX, this.renderer.viewWidth, this.score);

    if (p.y - p.r > WORLD_HEIGHT + 36) {
      this._triggerGameOver('Fell into a chasm!');
      return;
    }

    this.particles.update(dt);
    this._notifyHud();
  }

  _resolveSolids(prevX, prevY, dt) {
    const p = this.player;
    const prevBottom = prevY + p.r;

    // Ground / cloud islands
    for (const plat of this.world.platforms) {
      if (plat.bouncePad && plat.bouncePad.squish > 0) {
        plat.bouncePad.squish = Math.max(0, plat.bouncePad.squish - dt * 5);
      }

      const withinX = p.x + p.r * 0.72 > plat.x && p.x - p.r * 0.72 < plat.x + plat.w;
      if (withinX && p.vy >= 0 && prevBottom <= plat.y + 16 && p.y + p.r >= plat.y) {
        if (plat.bouncePad) {
          const padLeft = plat.x + plat.bouncePad.xOffset;
          const padRight = padLeft + plat.bouncePad.w;
          if (p.x + p.r * 0.5 >= padLeft && p.x - p.r * 0.5 <= padRight) {
            p.y = plat.y - p.r - 4;
            p.vy = -900;
            p.grounded = false;
            p.hoverFuel = 0.95;
            p.scaleX = 0.74;
            p.scaleY = 1.3;
            plat.bouncePad.squish = 1;

            this.score += 10;
            this.sfx.playBounce();
            this.particles.emitPopup(p.x, p.y - 24, 'BOUNCE +10', '#fb7185');
            this.particles.emitBurst(p.x, plat.y, { count: 14, color: '#ef4444' });
            continue;
          }
        }

        if (p.vy > 220) {
          p.scaleX = 1.22;
          p.scaleY = 0.78;
        }
        p.y = plat.y - p.r;
        p.vy = 0;
        p.grounded = true;
      } else if (
        plat.kind === 'ground' &&
        p.y + p.r * 0.65 > plat.y + 8 &&
        p.y - p.r * 0.65 < plat.y + plat.h &&
        prevX + p.r <= plat.x + 10 &&
        p.x + p.r > plat.x
      ) {
        p.x = plat.x - p.r;
      }
    }

    // Green Mario Pipes (solid top + side wall so you can jump onto or over them)
    for (const pipe of this.world.pipes) {
      const withinX = p.x + p.r * 0.72 > pipe.x && p.x - p.r * 0.72 < pipe.x + pipe.w;
      if (withinX && p.vy >= 0 && prevBottom <= pipe.y + 16 && p.y + p.r >= pipe.y) {
        p.y = pipe.y - p.r;
        p.vy = 0;
        p.grounded = true;
      } else if (
        p.y + p.r * 0.7 > pipe.y + 6 &&
        p.y - p.r * 0.7 < pipe.y + pipe.h &&
        prevX + p.r <= pipe.x + 12 &&
        p.x + p.r > pipe.x
      ) {
        p.x = pipe.x - p.r;
      }
    }
  }

  _resolveBlocks(prevX, prevY, dt) {
    const p = this.player;
    const prevBottom = prevY + p.r;
    const prevTop = prevY - p.r;

    for (const b of this.world.blocks) {
      if (b.bump > 0) {
        b.bump = Math.max(0, b.bump - dt * 6);
      }

      const withinX = p.x + p.r * 0.72 > b.x && p.x - p.r * 0.72 < b.x + b.w;

      // Landing on top of block
      if (withinX && p.vy >= 0 && prevBottom <= b.y + 14 && p.y + p.r >= b.y) {
        p.y = b.y - p.r;
        p.vy = 0;
        p.grounded = true;
        continue;
      }

      // Head-bonking block from underneath!
      if (withinX && p.vy < 0 && prevTop >= b.y + b.h - 16 && p.y - p.r <= b.y + b.h) {
        p.y = b.y + b.h + p.r;
        p.vy = 135;
        p.bonkLock = 0.16;
        b.bump = 1;
        this.sfx.playBlockBonk();

        if (!b.used) {
          b.used = true;
          if (b.kind === 'mystery' && b.reward === 'shield') {
            p.hasShield = true;
            this.score += 30;
            this.sfx.playPowerup();
            this.particles.emitPopup(b.x + b.w * 0.5, b.y - 16, 'STAR SHIELD +30!', '#7dd3fc');
            this.particles.emitBurst(b.x + b.w * 0.5, b.y, { count: 16, color: '#38bdf8' });
          } else {
            this.coinsCollected += 1;
            const pts = 20 * this.combo;
            this.score += pts;
            this.combo = Math.min(5, this.combo + 1);
            this.comboTimer = 2.6;
            this.sfx.playCoin(this.combo);
            this.particles.emitPopup(b.x + b.w * 0.5, b.y - 14, `+${pts}`, '#fde047');
            this.particles.emitBurst(b.x + b.w * 0.5, b.y, { count: 10, color: '#facc15' });
          }
        }
        continue;
      }

      // Side bump against block
      if (
        p.y + p.r * 0.65 > b.y + 6 &&
        p.y - p.r * 0.65 < b.y + b.h - 6 &&
        prevX + p.r <= b.x + 10 &&
        p.x + p.r > b.x
      ) {
        p.x = b.x - p.r;
      }
    }
  }

  _resolveCollectibles() {
    const p = this.player;

    for (const coin of this.world.coins) {
      if (coin.collected) continue;
      const dx = p.x - coin.x;
      const dy = p.y - coin.y;
      const hitR = p.r + coin.r + 4;
      if (dx * dx + dy * dy <= hitR * hitR) {
        coin.collected = true;
        this.coinsCollected += 1;
        const pts = 10 * this.combo;
        this.score += pts;
        this.combo = Math.min(5, this.combo + 1);
        this.comboTimer = 2.6;

        this.sfx.playCoin(this.combo);
        this.particles.emitPopup(coin.x, coin.y - 14, `+${pts}`, '#fde047');
        this.particles.emitBurst(coin.x, coin.y, { count: 8, color: '#facc15' });
      }
    }

    for (const pu of this.world.powerups) {
      if (pu.collected) continue;
      const dx = p.x - pu.x;
      const dy = p.y - pu.y;
      const hitR = p.r + pu.r + 4;
      if (dx * dx + dy * dy <= hitR * hitR) {
        pu.collected = true;
        p.hasShield = true;
        this.score += 25;
        this.sfx.playPowerup();
        this.particles.emitPopup(pu.x, pu.y - 16, 'STAR SHIELD!', '#7dd3fc');
        this.particles.emitBurst(pu.x, pu.y, { count: 16, color: '#38bdf8' });
      }
    }
  }

  _resolveFlagpoles() {
    const p = this.player;
    for (const pole of this.world.flagpoles) {
      if (!pole.triggered && p.x >= pole.x - 10) {
        pole.triggered = true;
        this.level = Math.max(this.level + 1, pole.nextLevel || this.level + 1);
        const heightRatio = Math.max(0, Math.min(1, (pole.baseY - p.y) / pole.height));
        const bonus = heightRatio > 0.65 ? 150 : heightRatio > 0.3 ? 100 : 50;
        this.score += bonus;
        this.sfx.playFlagpole();
        this.particles.emitPopup(
          pole.x,
          p.y - 30,
          `LEVEL ${this.level}! +${bonus}`,
          '#4ade80'
        );
        this.particles.emitBurst(pole.x, p.y, { count: 24, color: '#fde047', speedMax: 270 });
      }
    }
  }

  _resolveEnemies(prevY, dt) {
    const p = this.player;
    const prevBottom = prevY + p.r;

    for (const enemy of this.world.enemies) {
      if (enemy.dead) continue;

      enemy.x += enemy.vx * dt;
      if (enemy.x <= enemy.minX) {
        enemy.x = enemy.minX;
        enemy.vx = Math.abs(enemy.vx);
      } else if (enemy.x >= enemy.maxX) {
        enemy.x = enemy.maxX;
        enemy.vx = -Math.abs(enemy.vx);
      }

      // Hopping Goombas on Level 3+
      if (enemy.canHop) {
        if (enemy.y >= enemy.baseY) {
          enemy.hopTimer -= dt;
          if (enemy.hopTimer <= 0) {
            enemy.vy = -340;
            enemy.hopTimer = 1.05 + Math.random() * 0.65;
          }
        }
        enemy.vy += 1100 * dt;
        enemy.y += enemy.vy * dt;
        if (enemy.y > enemy.baseY) {
          enemy.y = enemy.baseY;
          enemy.vy = 0;
        }
      }

      const closestX = Math.max(enemy.x, Math.min(p.x, enemy.x + enemy.w));
      const closestY = Math.max(enemy.y, Math.min(p.y, enemy.y + enemy.h));
      const dx = p.x - closestX;
      const dy = p.y - closestY;

      if (dx * dx + dy * dy <= (p.r - 3) * (p.r - 3)) {
        if (p.vy > 15 && prevBottom <= enemy.y + enemy.h * 0.6) {
          enemy.dead = true;
          p.vy = -620;
          p.hoverFuel = 0.85;
          p.scaleX = 1.2;
          p.scaleY = 0.82;

          this.stomps += 1;
          const pts = 25 * this.combo;
          this.score += pts;
          this.combo = Math.min(5, this.combo + 1);
          this.comboTimer = 2.6;
          this.shake = 7;

          this.sfx.playStomp();
          this.particles.emitPopup(enemy.x + enemy.w * 0.5, enemy.y - 10, `STOMP +${pts}`, '#fbbf24');
          this.particles.emitBurst(enemy.x + enemy.w * 0.5, enemy.y + 12, {
            count: 14,
            color: '#d97706',
            speedMax: 220,
          });
        } else if (p.invuln <= 0) {
          if (this._consumeShield(enemy.x + enemy.w * 0.5, enemy.y)) {
            enemy.dead = true;
            return false;
          }
          this._triggerGameOver('Bumped into a Goomba Slime!');
          return true;
        }
      }
    }
    return false;
  }

  _consumeShield(x, y) {
    if (!this.player.hasShield) return false;
    this.player.hasShield = false;
    this.player.invuln = 1.25;
    this.shake = 10;
    this.sfx.playShieldBreak();
    this.particles.emitPopup(x, y - 24, 'SHIELD SAVED!', '#7dd3fc');
    this.particles.emitBurst(x, y, { count: 22, color: '#7dd3fc', speedMax: 270 });
    return true;
  }

  _triggerGameOver(reason) {
    this.mode = 'gameover';
    this.gameOverAt = performance.now();
    this.shake = 14;
    this.sfx.playGameOver();
    this.particles.emitBurst(this.player.x, this.player.y, {
      count: 24,
      color: '#ef4444',
      speedMax: 280,
    });

    const isNewBest = this.score > this.bestScore;
    if (isNewBest) {
      this.bestScore = this.score;
      localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
    }

    this._notifyHud();
    this.onGameOver({
      score: this.score,
      bestScore: this.bestScore,
      coinsCollected: this.coinsCollected,
      stomps: this.stomps,
      isNewBest,
      reason,
    });
  }

  _notifyHud() {
    if (!this.onHudUpdate) return;
    const worldInfo = getWorldForLevel(this.level);
    this.onHudUpdate({
      score: this.score,
      bestScore: this.bestScore,
      coins: this.coinsCollected,
      combo: this.combo,
      biomeName: `Level ${this.level} • ${worldInfo.name}`,
    });
  }

  _renderState() {
    return {
      time: this.time,
      score: this.score,
      level: this.level,
      cameraX: this.cameraX,
      cameraSpeed: this.cameraSpeed,
      micIntensity: this.micIntensity,
      shake: this.shake,
      player: this.player,
      world: this.world,
      particles: this.particles,
    };
  }
}

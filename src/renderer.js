/**
 * HiDPI 2D Canvas renderer for Super Echo Run (pure Mario-style platformer).
 */

import { WORLD_HEIGHT, getWorldForLevel } from './world.js';

function lerpColor(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const rr = Math.round(ar + (br - ar) * t);
  const rg = Math.round(ag + (bg - ag) * t);
  const rb = Math.round(ab + (bb - ab) * t);
  return `rgb(${rr}, ${rg}, ${rb})`;
}

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.cssWidth = 1280;
    this.cssHeight = 720;
    this.scale = 1;
    this.viewWidth = 1280;
    this._lastCameraX = 0;

    this._palette = { ...getWorldForLevel(1) };
    this._clouds = Array.from({ length: 8 }, (_, i) => ({
      x: i * 260 + Math.random() * 100,
      y: 72 + (i % 4) * 58,
      scale: 0.7 + (i % 3) * 0.25,
      speed: 14 + (i % 3) * 6,
    }));
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cssWidth = window.innerWidth;
    this.cssHeight = window.innerHeight;
    this.canvas.width = Math.floor(this.cssWidth * this.dpr);
    this.canvas.height = Math.floor(this.cssHeight * this.dpr);

    this.scale = this.cssHeight / WORLD_HEIGHT;
    this.viewWidth = this.cssWidth / this.scale;
  }

  _updatePalette(level, dt) {
    const target = getWorldForLevel(level);
    const blend = Math.min(1, dt * 1.5);
    const keys = [
      'skyTop',
      'skyMid',
      'skyBottom',
      'hillFar',
      'hillNear',
      'groundTop',
      'groundBody',
      'brickColor',
      'pipeMain',
      'pipeLight',
    ];
    for (const k of keys) {
      if (this._palette[k].startsWith('#')) {
        this._palette[k] = lerpColor(this._palette[k], target[k], blend);
      } else {
        const m = this._palette[k].match(/\d+/g);
        if (m) {
          const hex =
            '#' +
            m
              .slice(0, 3)
              .map((n) => Number(n).toString(16).padStart(2, '0'))
              .join('');
          this._palette[k] = lerpColor(hex, target[k], blend);
        } else {
          this._palette[k] = target[k];
        }
      }
    }
    this._palette.name = target.name;
  }

  render(state, dt) {
    const { ctx } = this;
    this._lastCameraX = state.cameraX;
    this._updatePalette(state.level || 1, dt);

    ctx.save();
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);

    if (state.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
    }

    this._drawBackground(state, dt);
    this._drawWorld(state);
    this._drawParticles(state.particles);
    this._drawMarioHero(state.player, state.micIntensity, state.time);

    ctx.restore();
  }

  _drawBackground(state, dt) {
    const { ctx, viewWidth } = this;
    const p = this._palette;

    const sky = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    sky.addColorStop(0, p.skyTop);
    sky.addColorStop(0.62, p.skyMid);
    sky.addColorStop(1, p.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(-30, -30, viewWidth + 60, WORLD_HEIGHT + 60);

    // Sun reacting gently to voice loudness
    const sunX = viewWidth * 0.82;
    const sunY = 130;
    const pulse = 54 + state.micIntensity * 16;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, pulse * 2.1);
    sunGlow.addColorStop(0, 'rgba(255, 252, 224, 0.95)');
    sunGlow.addColorStop(0.35, 'rgba(253, 224, 71, 0.35)');
    sunGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, pulse * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Mario-style cheerful rounded clouds
    for (const c of this._clouds) {
      c.x -= (c.speed + state.cameraSpeed * 0.08) * dt;
      if (c.x < -220) c.x = viewWidth + 180;

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale, c.scale);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.beginPath();
      ctx.arc(0, 8, 24, 0, Math.PI * 2);
      ctx.arc(28, -4, 30, 0, Math.PI * 2);
      ctx.arc(60, 4, 24, 0, Math.PI * 2);
      ctx.roundRect(-24, 6, 108, 26, 13);
      ctx.fill();
      ctx.restore();
    }

    this._drawHillLayer(state.cameraX * 0.16, 540, 86, 0.0034, p.hillFar, 0.45);
    this._drawHillLayer(state.cameraX * 0.34, 600, 62, 0.0055, p.hillNear, 0.5);
  }

  _drawHillLayer(offset, baseY, amp, freq, color, alpha) {
    const { ctx, viewWidth } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-20, WORLD_HEIGHT + 20);
    for (let x = -20; x <= viewWidth + 40; x += 28) {
      const wx = x + offset;
      const y = baseY + Math.sin(wx * freq) * amp + Math.cos(wx * freq * 0.5) * (amp * 0.4);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(viewWidth + 40, WORLD_HEIGHT + 20);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawWorld(state) {
    const { ctx } = this;
    const world = state.world;
    const p = this._palette;

    ctx.save();
    ctx.translate(-state.cameraX, 0);

    for (const pole of world.flagpoles) {
      this._drawFlagpole(pole, state.time);
    }

    for (const plat of world.platforms) {
      this._drawPlatform(plat, p);
    }

    for (const pipe of world.pipes) {
      this._drawPipe(pipe, p);
    }

    for (const block of world.blocks) {
      this._drawBlock(block, p, state.time);
    }

    for (const coin of world.coins) {
      if (!coin.collected) {
        this._drawCoin(coin, state.time);
      }
    }

    for (const pu of world.powerups) {
      if (!pu.collected) {
        this._drawPowerup(pu, state.time);
      }
    }

    for (const enemy of world.enemies) {
      if (!enemy.dead) {
        this._drawGoomba(enemy, state.time);
      }
    }

    ctx.restore();
  }

  _drawPlatform(plat, palette) {
    const { ctx } = this;
    if (plat.kind === 'cloud') {
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(plat.x, plat.y, plat.w, plat.h, 14);
      ctx.fill();

      ctx.fillStyle = palette.groundTop;
      ctx.beginPath();
      ctx.roundRect(plat.x, plat.y, plat.w, 12, [14, 14, 4, 4]);
      ctx.fill();
    } else {
      // Classic Mario brick-earth ground block
      ctx.fillStyle = palette.groundBody;
      ctx.beginPath();
      ctx.roundRect(plat.x, plat.y + 8, plat.w, plat.h, [10, 10, 0, 0]);
      ctx.fill();

      // Subtle earth brick seams
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      for (let bx = plat.x + 14; bx < plat.x + plat.w - 34; bx += 48) {
        ctx.fillRect(bx, plat.y + 34, 28, 12);
      }

      // Grassy Mario top edge
      ctx.fillStyle = palette.groundTop;
      ctx.beginPath();
      ctx.roundRect(plat.x - 2, plat.y, plat.w + 4, 22, 10);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.beginPath();
      ctx.roundRect(plat.x + 8, plat.y + 4, plat.w - 16, 5, 3);
      ctx.fill();
    }

    // Bounce Mushroom Pad
    if (plat.bouncePad) {
      const pad = plat.bouncePad;
      const px = plat.x + pad.xOffset;
      const squish = pad.squish || 0;
      const stemW = 24;

      // Stem
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(px + (pad.w - stemW) * 0.5, plat.y - 12, stemW, 12);

      // Red spotted mushroom cap
      const capY = plat.y - 24 + squish * 8;
      const capH = 18 - squish * 5;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.roundRect(px, capY, pad.w, capH, [12, 12, 5, 5]);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px + 14, capY + capH * 0.48, 4.5, 0, Math.PI * 2);
      ctx.arc(px + pad.w * 0.5, capY + capH * 0.4, 5.2, 0, Math.PI * 2);
      ctx.arc(px + pad.w - 14, capY + capH * 0.48, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawPipe(pipe, palette) {
    const { ctx } = this;
    const grad = ctx.createLinearGradient(pipe.x, 0, pipe.x + pipe.w, 0);
    grad.addColorStop(0, palette.pipeMain);
    grad.addColorStop(0.28, palette.pipeLight);
    grad.addColorStop(0.78, palette.pipeMain);
    grad.addColorStop(1, '#064e3b');

    // Pipe shaft
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(pipe.x + 6, pipe.y + 18, pipe.w - 12, pipe.h - 18, 4);
    ctx.fill();

    // Pipe lip collar
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(pipe.x, pipe.y, pipe.w, 22, 6);
    ctx.fill();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pipe.x + 1, pipe.y + 1, pipe.w - 2, 20);
  }

  _drawBlock(block, palette, time) {
    const { ctx } = this;
    const offsetY = block.bump ? -Math.sin(block.bump * Math.PI) * 11 : 0;
    const bx = block.x;
    const by = block.y + offsetY;

    if (block.used) {
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.roundRect(bx, by, block.w, block.h, 7);
      ctx.fill();
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(bx + 2, by + 2, block.w - 4, block.h - 4);
      return;
    }

    if (block.kind === 'mystery') {
      const pulse = 0.92 + Math.sin(time * 6) * 0.08;
      const grad = ctx.createLinearGradient(bx, by, bx, by + block.h);
      grad.addColorStop(0, '#fde047');
      grad.addColorStop(1, '#d97706');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(bx, by, block.w, block.h, 8);
      ctx.fill();

      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(bx + 2, by + 2, block.w - 4, block.h - 4);

      // Corner rivets
      ctx.fillStyle = '#92400e';
      for (const [rx, ry] of [
        [bx + 7, by + 7],
        [bx + block.w - 7, by + 7],
        [bx + 7, by + block.h - 7],
        [bx + block.w - 7, by + block.h - 7],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(bx + block.w * 0.5, by + block.h * 0.52);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 26px Trebuchet MS, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 1);
      ctx.restore();
    } else {
      // Classic Brick Block
      ctx.fillStyle = palette.brickColor;
      ctx.beginPath();
      ctx.roundRect(bx, by, block.w, block.h, 6);
      ctx.fill();

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx + 1, by + 1, block.w - 2, block.h - 2);
      ctx.beginPath();
      ctx.moveTo(bx, by + block.h * 0.5);
      ctx.lineTo(bx + block.w, by + block.h * 0.5);
      ctx.moveTo(bx + block.w * 0.5, by);
      ctx.lineTo(bx + block.w * 0.5, by + block.h * 0.5);
      ctx.moveTo(bx + block.w * 0.25, by + block.h * 0.5);
      ctx.lineTo(bx + block.w * 0.25, by + block.h);
      ctx.stroke();
    }
  }

  _drawCoin(coin, time) {
    const { ctx } = this;
    const bob = Math.sin(time * 4.5 + coin.phase) * 4;
    const spin = Math.max(0.28, Math.abs(Math.cos(time * 4.2 + coin.phase)));

    ctx.save();
    ctx.translate(coin.x, coin.y + bob);
    ctx.scale(spin, 1);

    ctx.fillStyle = 'rgba(250, 204, 21, 0.26)';
    ctx.beginPath();
    ctx.arc(0, 0, coin.r + 5, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(-3, -4, 2, 0, 0, coin.r);
    grad.addColorStop(0, '#fef08a');
    grad.addColorStop(0.65, '#facc15');
    grad.addColorStop(1, '#ca8a04');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, coin.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 2;
    ctx.strokeRect(-2.5, -6, 5, 12);
    ctx.restore();
  }

  _drawPowerup(pu, time) {
    const { ctx } = this;
    const bob = Math.sin(time * 4 + pu.phase) * 5;
    ctx.save();
    ctx.translate(pu.x, pu.y + bob);

    // Super Star Shield
    ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, pu.r + 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? pu.r : pu.r * 0.48;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawGoomba(enemy, time) {
    const { ctx } = this;
    const cx = enemy.x + enemy.w * 0.5;
    const cy = enemy.y + enemy.h * 0.5;
    const waddle = Math.sin(time * 11 + enemy.x * 0.05) * 2.5;

    ctx.save();
    ctx.translate(cx, cy);

    // Feet
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.ellipse(-9, 14 + waddle * 0.4, 7, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(9, 14 - waddle * 0.4, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mushroom cap body (crimson-purple for hopping Goombas, brown for classic)
    const grad = ctx.createLinearGradient(0, -18, 0, 12);
    if (enemy.canHop) {
      grad.addColorStop(0, '#f43f5e');
      grad.addColorStop(1, '#881337');
    } else {
      grad.addColorStop(0, '#b45309');
      grad.addColorStop(1, '#78350f');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, -2, enemy.w * 0.52, 16, 0, Math.PI, 0);
    ctx.lineTo(enemy.w * 0.44, 10);
    ctx.quadraticCurveTo(0, 14, -enemy.w * 0.44, 10);
    ctx.closePath();
    ctx.fill();

    if (enemy.canHop) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-8, -10, 2.8, 0, Math.PI * 2);
      ctx.arc(8, -10, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Angry-cute eyes
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-6, 1, 4.2, 5.2, 0, 0, Math.PI * 2);
    ctx.ellipse(6, 1, 4.2, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-5, 2, 2.2, 0, Math.PI * 2);
    ctx.arc(5, 2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-10, -5);
    ctx.lineTo(-3, -2);
    ctx.moveTo(10, -5);
    ctx.lineTo(3, -2);
    ctx.stroke();

    ctx.restore();
  }

  _drawFlagpole(pole, time) {
    const { ctx } = this;
    const topY = pole.baseY - pole.height;

    // Base stone block
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.roundRect(pole.x - 16, pole.baseY - 22, 32, 22, 4);
    ctx.fill();

    // Pole shaft
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(pole.x - 4, topY, 8, pole.height - 20);

    // Golden finial orb
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(pole.x, topY, 10, 0, Math.PI * 2);
    ctx.fill();

    // Flag banner
    const flagY = pole.triggered ? topY + 20 : topY + 130;
    const wave = Math.sin(time * 7) * 4;
    ctx.fillStyle = pole.triggered ? '#22c55e' : '#ef4444';
    ctx.beginPath();
    ctx.moveTo(pole.x + 4, flagY);
    ctx.lineTo(pole.x + 56, flagY + 14 + wave);
    ctx.lineTo(pole.x + 4, flagY + 32);
    ctx.closePath();
    ctx.fill();
  }

  _drawParticles(ps) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(-this._lastCameraX, 0);

    for (const r of ps.ripples) {
      const alpha = Math.max(0, r.life / r.maxLife) * 0.7;
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const pt of ps.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = '800 18px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    for (const pop of ps.popups) {
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillText(pop.text, pop.x + 1.5, pop.y + 1.5);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }

    ctx.restore();
  }

  _drawMarioHero(player, micIntensity, time) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(player.x - this._lastCameraX, player.y);

    if (player.invuln > 0 && Math.floor(time * 18) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    // Voice-driven sonic aura around feet/body
    if (micIntensity > 0.09) {
      const auraR = 26 + micIntensity * 22;
      const aura = ctx.createRadialGradient(0, 0, 8, 0, 0, auraR);
      aura.addColorStop(0, `rgba(250, 204, 21, ${0.38 * micIntensity})`);
      aura.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    const tilt = Math.max(-0.22, Math.min(0.28, player.vy * 0.00032));
    ctx.rotate(tilt);
    ctx.scale(player.scaleX, player.scaleY);

    // Animated running legs
    const stride = player.grounded ? Math.sin(time * 18) * 7 : 6;
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.roundRect(-9 + stride * 0.4, 8, 8, 12, 4);
    ctx.roundRect(1 - stride * 0.4, 8, 8, 12, 4);
    ctx.fill();

    // Boots
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.roundRect(-10 + stride * 0.5, 16, 11, 6, 3);
    ctx.roundRect(1 - stride * 0.5, 16, 11, 6, 3);
    ctx.fill();

    // Overalls body
    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.roundRect(-13, -3, 26, 16, 8);
    ctx.fill();

    // Red shirt sleeves
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(-11, 2, 5.5, 0, Math.PI * 2);
    ctx.arc(11, 2, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Cheerful Head
    ctx.fillStyle = '#fed7aa';
    ctx.beginPath();
    ctx.arc(0, -10, 13.5, 0, Math.PI * 2);
    ctx.fill();

    // Mario Red Cap + Visor
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(0, -13, 14, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-2, -16, 18, 5, 3);
    ctx.fill();

    // White cap emblem
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(2, -20, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Expressive Eye (widens when shouting loud!)
    const blinking = Math.sin(time * 2.1) > 0.975;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(6, -10, 2.5, blinking ? 0.8 : 3.4 + micIntensity * 1.1, 0, 0, Math.PI * 2);
    ctx.fill();

    // Signature cheerful mustache
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.ellipse(6, -4, 5.5, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Active Star Shield Bubble
    if (player.hasShield) {
      ctx.save();
      ctx.translate(player.x - this._lastCameraX, player.y);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.92)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, player.r + 10 + Math.sin(time * 6) * 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

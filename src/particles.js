/**
 * Lightweight particle, sonic ripple, and floating score-text system.
 */

export class ParticleSystem {
  constructor(maxParticles = 240) {
    this.maxParticles = maxParticles;
    this.particles = [];
    this.ripples = [];
    this.popups = [];
  }

  clear() {
    this.particles.length = 0;
    this.ripples.length = 0;
    this.popups.length = 0;
  }

  emitBurst(x, y, {
    count = 10,
    color = '#fbbf24',
    speedMin = 60,
    speedMax = 210,
    sizeMin = 2.5,
    sizeMax = 6,
    lifeMin = 0.28,
    lifeMax = 0.6,
    gravity = 320,
    spread = Math.PI * 2,
    baseAngle = 0,
  } = {}) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) {
        this.particles.shift();
      }
      const angle = baseAngle + (Math.random() - 0.5) * spread;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const life = lifeMin + Math.random() * (lifeMax - lifeMin);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        life,
        maxLife: life,
        gravity,
        color,
      });
    }
  }

  emitSonicRipple(x, y, intensity = 0.5) {
    if (this.ripples.length > 24) {
      this.ripples.shift();
    }
    this.ripples.push({
      x,
      y,
      radius: 14,
      maxRadius: 36 + intensity * 52,
      life: 0.42,
      maxLife: 0.42,
      color: intensity > 0.65 ? '#fb7185' : intensity > 0.35 ? '#fbbf24' : '#38bdf8',
    });
  }

  emitPopup(x, y, text, color = '#fde68a') {
    if (this.popups.length > 24) {
      this.popups.shift();
    }
    this.popups.push({
      x,
      y,
      vy: -58,
      text,
      color,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.ripples.splice(i, 1);
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      r.radius = 14 + (r.maxRadius - 14) * (1 - Math.pow(1 - progress, 2));
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.96;
    }
  }
}

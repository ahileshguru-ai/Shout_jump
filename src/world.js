/**
 * Procedural Mario-style world generator with Checkpoint Level difficulty scaling:
 * ground islands, chasms, green warp pipes, ?-mystery & brick blocks,
 * bounce mushrooms, patrolling & hopping Goomba Slimes, coins, and checkpoint flagpoles.
 */

export const WORLD_HEIGHT = 720;
export const GROUND_Y = 575;

export const WORLDS = [
  {
    name: 'Meadow',
    skyTop: '#2563eb',
    skyMid: '#38bdf8',
    skyBottom: '#bae6fd',
    hillFar: '#60a5fa',
    hillNear: '#22c55e',
    groundTop: '#22c55e',
    groundBody: '#b45309',
    brickColor: '#d97706',
    pipeMain: '#16a34a',
    pipeLight: '#4ade80',
  },
  {
    name: 'Cloud Heights',
    skyTop: '#1e1b4b',
    skyMid: '#4338ca',
    skyBottom: '#a5f3fc',
    hillFar: '#4f46e5',
    hillNear: '#0ea5e9',
    groundTop: '#38bdf8',
    groundBody: '#334155',
    brickColor: '#64748b',
    pipeMain: '#0284c7',
    pipeLight: '#7dd3fc',
  },
  {
    name: 'Sunset Valley',
    skyTop: '#581c87',
    skyMid: '#db2777',
    skyBottom: '#fed7aa',
    hillFar: '#9333ea',
    hillNear: '#e11d48',
    groundTop: '#fb923c',
    groundBody: '#7c2d12',
    brickColor: '#ea580c',
    pipeMain: '#e11d48',
    pipeLight: '#fda4af',
  },
  {
    name: 'Starlight Castle',
    skyTop: '#020617',
    skyMid: '#0f172a',
    skyBottom: '#1e293b',
    hillFar: '#1e293b',
    hillNear: '#0f766e',
    groundTop: '#2dd4bf',
    groundBody: '#312e81',
    brickColor: '#475569',
    pipeMain: '#9333ea',
    pipeLight: '#d8b4fe',
  },
];

export function getWorldForLevel(level) {
  const idx = Math.max(0, (level - 1) % WORLDS.length);
  return WORLDS[idx];
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

export class WorldGenerator {
  constructor() {
    this.platforms = [];
    this.blocks = [];
    this.pipes = [];
    this.coins = [];
    this.enemies = [];
    this.powerups = [];
    this.flagpoles = [];
    this.nextX = 0;
    this.lastY = GROUND_Y;
    this.chunkCount = 0;
    this.generatedLevel = 1;
  }

  reset() {
    this.platforms = [];
    this.blocks = [];
    this.pipes = [];
    this.coins = [];
    this.enemies = [];
    this.powerups = [];
    this.flagpoles = [];
    this.nextX = 0;
    this.lastY = GROUND_Y;
    this.chunkCount = 0;
    this.generatedLevel = 1;

    this._addStarterChunk();
    while (this.nextX < 2600) {
      this.spawnNextChunk(0);
    }
  }

  _addStarterChunk() {
    this.platforms.push({
      x: -160,
      y: GROUND_Y,
      w: 1120,
      h: WORLD_HEIGHT - GROUND_Y + 60,
      kind: 'ground',
    });

    const blockY = GROUND_Y - 145;
    this.blocks.push(
      { x: 420, y: blockY, w: 46, h: 46, kind: 'brick', used: false, bump: 0 },
      { x: 466, y: blockY, w: 46, h: 46, kind: 'mystery', reward: 'coin', used: false, bump: 0 },
      { x: 512, y: blockY, w: 46, h: 46, kind: 'brick', used: false, bump: 0 },
      { x: 558, y: blockY, w: 46, h: 46, kind: 'mystery', reward: 'shield', used: false, bump: 0 }
    );

    for (let i = 0; i < 4; i++) {
      this.coins.push({
        x: 270 + i * 44,
        y: GROUND_Y - 46 - (i === 1 || i === 2 ? 36 : 0),
        r: 14,
        collected: false,
        phase: i * 0.5,
      });
    }

    this.pipes.push({
      x: 780,
      y: GROUND_Y - 82,
      w: 68,
      h: 82,
    });

    this.coins.push(
      { x: 792, y: GROUND_Y - 145, r: 14, collected: false, phase: 0.3 },
      { x: 836, y: GROUND_Y - 145, r: 14, collected: false, phase: 0.9 }
    );

    this.nextX = 960;
    this.lastY = GROUND_Y;
    this.chunkCount = 1;
  }

  update(cameraX, viewWidth, score) {
    while (this.nextX < cameraX + viewWidth + 1200) {
      this.spawnNextChunk(score);
    }

    const pruneX = cameraX - 450;
    this.platforms = this.platforms.filter((p) => p.x + p.w > pruneX);
    this.blocks = this.blocks.filter((b) => b.x + b.w > pruneX);
    this.pipes = this.pipes.filter((p) => p.x + p.w > pruneX);
    this.coins = this.coins.filter((c) => !c.collected && c.x + 40 > pruneX);
    this.enemies = this.enemies.filter((e) => !e.dead && e.x + e.w > pruneX);
    this.powerups = this.powerups.filter((pu) => !pu.collected && pu.x + 40 > pruneX);
    this.flagpoles = this.flagpoles.filter((f) => f.x + 180 > pruneX);
  }

  spawnNextChunk(score) {
    this.chunkCount += 1;
    const lvl = this.generatedLevel;
    const difficulty = Math.min(1, (lvl - 1) * 0.22 + score / 3000);

    // Every 7 chunks, spawn a Checkpoint Flagpole and escalate world generation level!
    if (this.chunkCount % 7 === 0) {
      this._spawnFlagpolePlaza(lvl);
      this.generatedLevel += 1;
      return;
    }

    const roll = Math.random();
    if (roll < 0.3) {
      this._spawnPipeRunChunk(difficulty, lvl);
    } else if (roll < 0.56) {
      this._spawnMysteryBlocksChunk(difficulty, lvl);
    } else if (roll < 0.8) {
      this._spawnChasmHopsChunk(difficulty, lvl);
    } else {
      this._spawnMushroomSkyChunk(difficulty, lvl);
    }
  }

  _makeEnemy(x, groundY, minX, maxX, speed, level) {
    const canHop = level >= 3 && Math.random() < Math.min(0.65, 0.22 + (level - 3) * 0.14);
    return {
      x,
      y: groundY - 34,
      baseY: groundY - 34,
      vy: 0,
      w: 38,
      h: 34,
      vx: speed,
      minX,
      maxX,
      canHop,
      hopTimer: randRange(0.4, 1.3),
      dead: false,
    };
  }

  _spawnPipeRunChunk(difficulty, level) {
    const gap = Math.min(205, randRange(92, 130 + level * 14));
    const platX = this.nextX + gap;
    const platY = Math.max(485, Math.min(595, this.lastY + randRange(-38, 38)));
    const pipeCount = level >= 2 && Math.random() < 0.55 ? 3 : 2;
    const platW = pipeCount === 3 ? randRange(700, 840) : randRange(530, 690);

    this.platforms.push({
      x: platX,
      y: platY,
      w: platW,
      h: WORLD_HEIGHT - platY + 60,
      kind: 'ground',
    });

    const pipePositions = [];
    const stepX = (platW - 190) / pipeCount;
    for (let i = 0; i < pipeCount; i++) {
      const px = platX + 115 + i * stepX;
      const ph = randRange(78 + i * 16, Math.min(185, 118 + level * 14 + i * 14));
      this.pipes.push({ x: px, y: platY - ph, w: 68, h: ph });
      pipePositions.push({ x: px, h: ph });
    }

    // Patrolling/hopping Goombas between pipes
    const enemySpeed = 62 + (level - 1) * 20;
    for (let i = 0; i < pipePositions.length - 1; i++) {
      const leftEdge = pipePositions[i].x + 76;
      const rightEdge = pipePositions[i + 1].x - 44;
      if (rightEdge - leftEdge > 45 && (i === 0 || level >= 2)) {
        this.enemies.push(
          this._makeEnemy(
            (leftEdge + rightEdge) * 0.5,
            platY,
            leftEdge,
            rightEdge,
            (i % 2 === 0 ? -1 : 1) * enemySpeed,
            level
          )
        );
      }

      // Coin arc between pipes
      for (let c = 0; c < 3; c++) {
        this.coins.push({
          x: leftEdge + 12 + c * 42,
          y: platY - Math.max(pipePositions[i].h, pipePositions[i + 1].h) - 54 - (c === 1 ? 26 : 0),
          r: 14,
          collected: false,
          phase: c * 0.5 + i,
        });
      }
    }

    this.nextX = platX + platW;
    this.lastY = platY;
  }

  _spawnMysteryBlocksChunk(difficulty, level) {
    const gap = Math.min(200, randRange(92, 128 + level * 13));
    const platX = this.nextX + gap;
    const platY = Math.max(505, Math.min(595, this.lastY + randRange(-25, 25)));
    const platW = randRange(510, 650);

    this.platforms.push({
      x: platX,
      y: platY,
      w: platW,
      h: WORLD_HEIGHT - platY + 60,
      kind: 'ground',
    });

    const rowY = platY - 142;
    const startBX = platX + 120;
    const types = ['brick', 'mystery', 'brick', 'mystery', 'brick'];
    types.forEach((kind, idx) => {
      this.blocks.push({
        x: startBX + idx * 46,
        y: rowY,
        w: 46,
        h: 46,
        kind,
        reward: idx === 3 && Math.random() < 0.4 ? 'shield' : 'coin',
        used: false,
        bump: 0,
      });
    });

    if (Math.random() < 0.72) {
      this.blocks.push({
        x: startBX + 92,
        y: rowY - 135,
        w: 46,
        h: 46,
        kind: 'mystery',
        reward: 'coin',
        used: false,
        bump: 0,
      });
      this.coins.push(
        { x: startBX + 55, y: rowY - 52, r: 14, collected: false, phase: 0.2 },
        { x: startBX + 115, y: rowY - 52, r: 14, collected: false, phase: 0.7 },
        { x: startBX + 175, y: rowY - 52, r: 14, collected: false, phase: 1.2 }
      );
    }

    const enemySpeed = 66 + (level - 1) * 20;
    this.enemies.push(
      this._makeEnemy(platX + platW * 0.65, platY, platX + 35, platX + platW - 70, -enemySpeed, level)
    );

    if (level >= 3) {
      this.enemies.push(
        this._makeEnemy(platX + platW * 0.3, platY, platX + 35, platX + platW - 70, enemySpeed, level)
      );
    }

    this.nextX = platX + platW;
    this.lastY = platY;
  }

  _spawnChasmHopsChunk(difficulty, level) {
    const steps = level >= 3 ? 4 : 3;
    let cursorX = this.nextX + Math.min(200, randRange(96, 132 + level * 14));
    let y = this.lastY;
    const enemySpeed = 60 + (level - 1) * 18;

    for (let i = 0; i < steps; i++) {
      const minW = Math.max(130, 185 - level * 10);
      const maxW = Math.max(195, 290 - level * 14);
      const w = randRange(minW, maxW);
      y = Math.max(365, Math.min(585, y + randRange(-88, 80)));
      const isCloud = i % 2 === 1 && y < 485;

      this.platforms.push({
        x: cursorX,
        y,
        w,
        h: isCloud ? 34 : WORLD_HEIGHT - y + 60,
        kind: isCloud ? 'cloud' : 'ground',
      });

      for (let c = 0; c < 3; c++) {
        this.coins.push({
          x: cursorX + w * 0.2 + c * 42,
          y: y - 55 - (c === 1 ? 28 : 0),
          r: 14,
          collected: false,
          phase: c * 0.5,
        });
      }

      if (w > 175 && Math.random() < 0.4 + difficulty * 0.32) {
        this.enemies.push(
          this._makeEnemy(
            cursorX + w * 0.5,
            y,
            cursorX + 14,
            cursorX + w - 52,
            (Math.random() < 0.5 ? 1 : -1) * enemySpeed,
            level
          )
        );
      }

      const nextGap = Math.min(210, randRange(105, 145 + level * 15));
      cursorX += w + nextGap;
    }

    this.nextX = cursorX - 45;
    this.lastY = y;
  }

  _spawnMushroomSkyChunk(difficulty, level) {
    const startX = this.nextX + Math.min(185, 100 + level * 12);
    const lowY = 575;

    this.platforms.push({
      x: startX,
      y: lowY,
      w: 240,
      h: WORLD_HEIGHT - lowY + 60,
      kind: 'ground',
      bouncePad: { xOffset: 132, w: 66, squish: 0 },
    });

    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      this.coins.push({
        x: startX + 230 + i * 52,
        y: 350 - Math.sin(t * Math.PI) * 145,
        r: 14,
        collected: false,
        phase: i * 0.45,
      });
    }

    const bridgeX = startX + 510;
    const bridgeY = 395 + Math.min(55, difficulty * 45);
    const bridgeW = Math.max(175, 240 - level * 10);
    this.platforms.push({
      x: bridgeX,
      y: bridgeY,
      w: bridgeW,
      h: 34,
      kind: 'cloud',
    });

    this.blocks.push({
      x: bridgeX + bridgeW * 0.4,
      y: bridgeY - 135,
      w: 46,
      h: 46,
      kind: 'mystery',
      reward: Math.random() < 0.5 ? 'shield' : 'coin',
      used: false,
      bump: 0,
    });

    if (level >= 2) {
      this.enemies.push(
        this._makeEnemy(
          bridgeX + bridgeW * 0.6,
          bridgeY,
          bridgeX + 12,
          bridgeX + bridgeW - 48,
          -(55 + level * 16),
          level
        )
      );
    }

    this.nextX = bridgeX + bridgeW;
    this.lastY = bridgeY;
  }

  _spawnFlagpolePlaza(currentLevel) {
    const plazaX = this.nextX + 100;
    const plazaY = GROUND_Y;
    const plazaW = 420;

    this.platforms.push({
      x: plazaX,
      y: plazaY,
      w: plazaW,
      h: WORLD_HEIGHT - plazaY + 60,
      kind: 'ground',
    });

    this.flagpoles.push({
      x: plazaX + 210,
      baseY: plazaY,
      height: 260,
      nextLevel: currentLevel + 1,
      triggered: false,
    });

    this.nextX = plazaX + plazaW;
    this.lastY = plazaY;
  }
}

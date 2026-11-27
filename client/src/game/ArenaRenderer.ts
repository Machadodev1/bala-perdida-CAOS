import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
} from "pixi.js";
import {
  ChaosRoomState,
  DUNGEON_CORRIDORS,
  DUNGEON_HEIGHT,
  DUNGEON_WALL_BLOCKS,
  DUNGEON_WIDTH,
  DungeonBiome,
  DungeonPropState,
  EnemyState,
  PlayerState,
  RARITY_COLORS,
  RoomZoneState,
  ServerVfxEvent,
  WEAPON_META,
} from "../../../shared/types";
import { soundManager } from "../audio/SoundManager";

interface InterpolatedPos {
  x: number;
  y: number;
  angle: number;
}

interface SlashFx {
  x: number;
  y: number;
  angle: number;
  radius: number;
  arcRad: number;
  color: number;
  life: number;
  maxLife: number;
}

interface LightningFx {
  points: Array<{ x: number; y: number }>;
  color: number;
  life: number;
  maxLife: number;
}

interface RingFx {
  x: number;
  y: number;
  radius: number;
  color: number;
  filled: boolean;
  life: number;
  maxLife: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  life: number;
  maxLife: number;
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

interface FloatingDamageText {
  node: Text;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

function hexToNum(hex: string): number {
  const clean = hex.replace("#", "");
  const parsed = parseInt(clean, 16);
  return Number.isNaN(parsed) ? 0xf59e0b : parsed;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class ArenaRenderer {
  private app: Application | null = null;
  private hostEl: HTMLElement;
  private destroyed = false;

  private world = new Container();
  private floorGraphics = new Graphics();
  private wallGraphics = new Graphics();
  private hazardGraphics = new Graphics();
  private propGraphics = new Graphics();
  private lootGraphics = new Graphics();
  private entityGraphics = new Graphics();
  private bulletGraphics = new Graphics();
  private glowGraphics = new Graphics();
  private fxGraphics = new Graphics();
  private particleGraphics = new Graphics();
  private blackoutSprite!: Sprite;
  private labelLayer = new Container();
  private floatingTextLayer = new Container();
  private crosshairGraphics = new Graphics();

  // Dynamic Blackout / Shadow canvas
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;
  private lightTexture!: Texture;

  private currentState: ChaosRoomState | null = null;
  private localPlayerId = "";
  private renderedBiomeKey = "";

  private interpPlayers = new Map<string, InterpolatedPos>();
  private interpEnemies = new Map<string, InterpolatedPos>();
  private playerLabels = new Map<string, Text>();
  private zoneLabels: Text[] = [];
  private lootLabels = new Map<string, Text>();
  private worldPromptText: Text | null = null;

  private slashes: SlashFx[] = [];
  private lightnings: LightningFx[] = [];
  private rings: RingFx[] = [];
  private sparks: SparkParticle[] = [];
  private ambientMotes: AmbientMote[] = [];
  private floatingTexts: FloatingDamageText[] = [];

  // Smooth Lerp Camera State
  private camX = DUNGEON_WIDTH / 2;
  private camY = DUNGEON_HEIGHT / 2;
  private camZoom = 1;
  private cameraInitialized = false;

  private shakeMagnitude = 0;
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private worldScale = 1;
  private worldOffsetX = 0;
  private worldOffsetY = 0;
  private localAimAngle = 0;
  private animTime = 0;

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;
    this.lightCanvas = document.createElement("canvas");
    this.lightCanvas.width = 400;
    this.lightCanvas.height = 300;
    const ctx = this.lightCanvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not initialize 2D lighting context");
    }
    this.lightCtx = ctx;

    // Seed floating atmospheric dust / ember motes across the dungeon
    for (let i = 0; i < 85; i++) {
      this.ambientMotes.push({
        x: Math.random() * DUNGEON_WIDTH,
        y: Math.random() * DUNGEON_HEIGHT,
        vx: (Math.random() - 0.5) * 14,
        vy: -10 - Math.random() * 18,
        size: 1.5 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public async init(): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: this.hostEl,
      backgroundColor: 0x020617,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    this.app = app;
    this.hostEl.appendChild(app.canvas);

    this.lightTexture = Texture.from(this.lightCanvas);
    this.blackoutSprite = new Sprite(this.lightTexture);
    this.blackoutSprite.width = DUNGEON_WIDTH;
    this.blackoutSprite.height = DUNGEON_HEIGHT;
    this.blackoutSprite.visible = false;

    this.worldPromptText = new Text({
      text: "",
      style: {
        fontFamily: "Chakra Petch",
        fontSize: 13,
        fontWeight: "700",
        fill: 0xfbbf24,
        stroke: { color: 0x020617, width: 4 },
      },
    });
    this.worldPromptText.anchor.set(0.5, 1);
    this.worldPromptText.visible = false;
    this.labelLayer.addChild(this.worldPromptText);

    this.world.addChild(
      this.floorGraphics,
      this.hazardGraphics,
      this.propGraphics,
      this.lootGraphics,
      this.entityGraphics,
      this.bulletGraphics,
      this.wallGraphics,
      this.glowGraphics,
      this.fxGraphics,
      this.particleGraphics,
      this.blackoutSprite,
      this.labelLayer,
      this.floatingTextLayer,
      this.crosshairGraphics
    );

    app.stage.addChild(this.world);

    app.ticker.add((ticker) => {
      this.renderTick(ticker.deltaMS / 1000);
    });
  }

  public setState(state: ChaosRoomState, localPlayerId: string): void {
    const prevBulletCount = this.currentState?.bullets.length || 0;
    this.currentState = state;
    this.localPlayerId = localPlayerId;

    if (!this.cameraInitialized && state.players[localPlayerId]) {
      this.camX = state.players[localPlayerId].x;
      this.camY = state.players[localPlayerId].y;
      this.cameraInitialized = true;
    }

    if (state.bullets.length > prevBulletCount) {
      const newest = state.bullets[state.bullets.length - 1];
      if (newest && !newest.isEnemy && newest.ownerId === localPlayerId) {
        if (newest.isMeleeSlash) {
          soundManager.play("slash", 75);
        } else if (
          newest.weaponId === "combat_shotgun" ||
          newest.weaponId === "crystal_shotgun"
        ) {
          soundManager.play("shotgun", 110);
        } else {
          soundManager.play("shoot", 55);
        }
      }
    }

    const biomeKey = `${state.biome}_${state.zones.length}`;
    if (this.renderedBiomeKey !== biomeKey && state.zones.length > 0) {
      this.renderedBiomeKey = biomeKey;
      this.drawStaticDungeonArchitecture(state.biome, state.zones);
    }
  }

  public pushVfxEvents(events: ServerVfxEvent[]): void {
    for (const ev of events) {
      switch (ev.kind) {
        case "damage": {
          this.spawnFloatingText(ev);
          if (ev.isPlayerDamage) {
            soundManager.play("hit", 90);
            this.shakeMagnitude = Math.max(this.shakeMagnitude, 6);
          }
          break;
        }
        case "melee_slash": {
          this.slashes.push({
            x: ev.x,
            y: ev.y,
            angle: ev.angle,
            radius: ev.radius,
            arcRad: ev.arcRad,
            color: ev.color,
            life: 0.16,
            maxLife: 0.16,
          });
          soundManager.play("slash", 70);
          break;
        }
        case "chain_lightning": {
          this.lightnings.push({
            points: ev.points,
            color: ev.color,
            life: 0.18,
            maxLife: 0.18,
          });
          break;
        }
        case "explosion": {
          this.rings.push({
            x: ev.x,
            y: ev.y,
            radius: ev.radius,
            color: ev.color,
            filled: true,
            life: 0.34,
            maxLife: 0.34,
          });
          this.spawnSparkBurst(ev.x, ev.y, ev.color, 18);
          soundManager.play("explosion", 80);
          this.shakeMagnitude = Math.max(this.shakeMagnitude, 12);
          break;
        }
        case "shock_ring": {
          this.rings.push({
            x: ev.x,
            y: ev.y,
            radius: ev.radius,
            color: ev.color,
            filled: false,
            life: 0.28,
            maxLife: 0.28,
          });
          break;
        }
        case "forge_sparks": {
          this.spawnSparkBurst(ev.x, ev.y, 0xfbbf24, 28);
          soundManager.play("fuse", 20);
          this.shakeMagnitude = Math.max(this.shakeMagnitude, 5);
          break;
        }
        case "toast":
          break;
      }
    }
  }

  private spawnSparkBurst(
    x: number,
    y: number,
    color: number,
    count: number
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 190;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2 + Math.random() * 2.5,
        color,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
      });
    }
  }

  public updatePointerScreen(screenX: number, screenY: number): number {
    this.mouseScreenX = screenX;
    this.mouseScreenY = screenY;
    const worldPos = this.screenToWorld(screenX, screenY);
    const me =
      this.interpPlayers.get(this.localPlayerId) ||
      this.currentState?.players[this.localPlayerId];
    if (me) {
      this.localAimAngle = Math.atan2(worldPos.y - me.y, worldPos.x - me.x);
    }
    return this.localAimAngle;
  }

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    const scale = this.worldScale || 1;
    return {
      x: (sx - this.worldOffsetX) / scale,
      y: (sy - this.worldOffsetY) / scale,
    };
  }

  private spawnFloatingText(
    ev: Extract<ServerVfxEvent, { kind: "damage" }>
  ): void {
    if (!this.app || this.floatingTexts.length > 60) return;

    const fill = ev.isHeal
      ? 0x34d399
      : ev.isPlayerDamage
      ? 0xf87171
      : ev.isCrit
      ? 0xfbbf24
      : 0xf8fafc;

    const label = ev.isHeal
      ? `+${ev.amount}`
      : ev.isCrit
      ? `${ev.amount}!`
      : `${ev.amount}`;

    const node = new Text({
      text: label,
      style: {
        fontFamily: "Chakra Petch",
        fontSize: ev.isCrit ? 19 : 14,
        fontWeight: "700",
        fill,
        stroke: { color: 0x020617, width: 3 },
      },
    });
    node.anchor.set(0.5);
    node.position.set(ev.x, ev.y);
    this.floatingTextLayer.addChild(node);

    this.floatingTexts.push({
      node,
      vx: (Math.random() - 0.5) * 26,
      vy: -48 - Math.random() * 18,
      life: 0.58,
      maxLife: 0.58,
    });
  }

  // ==========================================================================
  // PROCEDURAL MULTI-ROOM DUNGEON ARCHITECTURE (CATACOMBS vs MAGMA FOUNDRY)
  // ==========================================================================

  private drawStaticDungeonArchitecture(
    biome: DungeonBiome,
    zones: RoomZoneState[]
  ): void {
    const fg = this.floorGraphics;
    const wg = this.wallGraphics;
    fg.clear();
    wg.clear();

    for (const lbl of this.zoneLabels) lbl.destroy();
    this.zoneLabels = [];

    const isMagma = biome === "magma_foundry";
    const abyssColor = isMagma ? 0x130604 : 0x030712;
    const floorBase = isMagma ? 0x1c1412 : 0x131924;
    const floorAlt = isMagma ? 0x241916 : 0x18202e;
    const groutColor = isMagma ? 0x0c0807 : 0x090d16;
    const wallBody = isMagma ? 0x291d1a : 0x1e293b;
    const wallTop = isMagma ? 0x44302b : 0x334155;
    const chasmRim = isMagma ? 0xea580c : 0x38bdf8;

    // 1. Deep Outer Abyss / Chasm Void
    fg.rect(0, 0, DUNGEON_WIDTH, DUNGEON_HEIGHT).fill({ color: abyssColor });

    const walkableRects = [
      ...zones.map((z) => ({
        x: z.x,
        y: z.y,
        width: z.width,
        height: z.height,
      })),
      ...DUNGEON_CORRIDORS,
    ];

    // 2. Chasm / Lava Rim Glow around every room & corridor
    for (const r of walkableRects) {
      fg.rect(r.x - 10, r.y - 10, r.width + 20, r.height + 20).fill({
        color: chasmRim,
        alpha: isMagma ? 0.22 : 0.08,
      });
    }

    // 3. Textured Stone Flagstones with dark mortar joints & cracks
    const tile = 60;
    for (const r of walkableRects) {
      fg.rect(r.x, r.y, r.width, r.height).fill({ color: floorBase });

      for (let tx = r.x; tx < r.x + r.width; tx += tile) {
        for (let ty = r.y; ty < r.y + r.height; ty += tile) {
          const w = Math.min(tile, r.x + r.width - tx);
          const h = Math.min(tile, r.y + r.height - ty);
          const hash = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
          if (hash % 3 === 0) {
            fg.rect(tx + 2, ty + 2, w - 4, h - 4).fill({
              color: floorAlt,
              alpha: 0.75,
            });
          }
          fg.rect(tx, ty, w, h).stroke({
            width: 1.5,
            color: groutColor,
            alpha: 0.85,
          });

          // Procedural floor cracks & moss/magma veins
          if (hash % 11 === 0 && w > 30 && h > 30) {
            fg.moveTo(tx + 12, ty + 14)
              .lineTo(tx + 28, ty + 26)
              .lineTo(tx + 22, ty + 42)
              .stroke({
                width: 1.4,
                color: isMagma ? 0x7c2d12 : 0x0f172a,
                alpha: 0.7,
              });
          }
        }
      }

      // Inner room recessed shadow border
      fg.rect(r.x + 4, r.y + 4, r.width - 8, r.height - 8).stroke({
        width: 4,
        color: 0x020617,
        alpha: 0.45,
      });
    }

    // 4. Grand Engraved Arcane Rune Circle in the Central Sanctuary (1200, 900)
    const cx = 1200;
    const cy = 900;
    const runeColor = isMagma ? 0xf97316 : 0xf59e0b;
    fg.circle(cx, cy, 175).stroke({ width: 3, color: runeColor, alpha: 0.22 });
    fg.circle(cx, cy, 132).stroke({
      width: 1.8,
      color: isMagma ? 0xfbbf24 : 0x38bdf8,
      alpha: 0.2,
    });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      fg.moveTo(cx + Math.cos(a) * 132, cy + Math.sin(a) * 132)
        .lineTo(cx + Math.cos(a) * 175, cy + Math.sin(a) * 175)
        .stroke({ width: 2, color: runeColor, alpha: 0.24 });
    }

    // Engraved Floor Titles for each Wing
    for (const z of zones) {
      const lbl = new Text({
        text: `// ${z.name}`,
        style: {
          fontFamily: "Chakra Petch",
          fontSize: 13,
          fontWeight: "700",
          fill: isMagma ? 0x7c2d12 : 0x334155,
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(z.x + z.width / 2, z.y + 28);
      this.labelLayer.addChild(lbl);
      this.zoneLabels.push(lbl);
    }

    // 5. 3D-Beveled Dungeon Stone Walls around the Multi-Room Perimeter
    for (const b of DUNGEON_WALL_BLOCKS) {
      wg.rect(b.x, b.y, b.width, b.height)
        .fill({ color: abyssColor, alpha: 0.96 })
        .stroke({ width: 3, color: wallBody });
    }

    // Parapet stone trim around every walkable room & corridor edge
    for (const r of walkableRects) {
      wg.rect(r.x - 4, r.y - 4, r.width + 8, r.height + 8).stroke({
        width: 5,
        color: wallTop,
        alpha: 0.55,
      });
    }
  }

  // ==========================================================================
  // PER-FRAME RENDER LOOP (SMOOTH CAMERA + DUNGEON ENTITIES + LIGHTING)
  // ==========================================================================

  private renderTick(dtSec: number): void {
    if (!this.app || !this.currentState) return;
    this.animTime += dtSec;
    const state = this.currentState;

    this.interpolateEntities(state, dtSec);
    this.updateSmoothCamera(state, dtSec);

    this.drawPortalsHazardsAndTelegraphs(state);
    this.drawPropsAndShrine(state);
    this.drawLoot(state);
    this.drawEntities(state);
    this.drawBullets(state);
    this.drawWarmTorchGlows(state);
    this.drawTransientFx(dtSec);
    this.drawAmbientAndSparkParticles(dtSec, state.biome);
    this.updateWorldInteractionPrompt(state);
    this.updateBlackoutLighting(state);
    this.drawCrosshair();
  }

  private updateSmoothCamera(state: ChaosRoomState, dtSec: number): void {
    if (!this.app) return;
    const vw = this.app.screen.width;
    const vh = this.app.screen.height;

    // Dynamic Zoom: zoom out slightly during Boss Encounters so lasers/slams are readable
    const targetZoom = state.bossActive ? 0.86 : 1.0;
    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, dtSec * 3.5);

    const baseScale = Math.max(vw / 1260, vh / 860);
    this.worldScale = Math.max(0.55, Math.min(1.45, baseScale * this.camZoom));

    const me =
      this.interpPlayers.get(this.localPlayerId) ||
      state.players[this.localPlayerId] ||
      Object.values(state.players)[0];

    if (me) {
      // Subtle look-ahead toward mouse aim
      const lookAhead = 72;
      const targetX = me.x + Math.cos(this.localAimAngle) * lookAhead;
      const targetY = me.y + Math.sin(this.localAimAngle) * lookAhead;

      const lerpFactor = 1 - Math.exp(-8.5 * dtSec);
      this.camX += (targetX - this.camX) * lerpFactor;
      this.camY += (targetY - this.camY) * lerpFactor;
    }

    // Clamp camera to dungeon bounds
    const halfViewW = vw / (2 * this.worldScale);
    const halfViewH = vh / (2 * this.worldScale);
    const clampedCamX =
      halfViewW >= DUNGEON_WIDTH / 2
        ? DUNGEON_WIDTH / 2
        : Math.max(halfViewW, Math.min(DUNGEON_WIDTH - halfViewW, this.camX));
    const clampedCamY =
      halfViewH >= DUNGEON_HEIGHT / 2
        ? DUNGEON_HEIGHT / 2
        : Math.max(halfViewH, Math.min(DUNGEON_HEIGHT - halfViewH, this.camY));

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeMagnitude > 0.2) {
      shakeX = (Math.random() - 0.5) * this.shakeMagnitude * 2;
      shakeY = (Math.random() - 0.5) * this.shakeMagnitude * 2;
      this.shakeMagnitude *= Math.pow(0.03, dtSec);
    } else {
      this.shakeMagnitude = 0;
    }

    this.worldOffsetX = vw / 2 - clampedCamX * this.worldScale + shakeX;
    this.worldOffsetY = vh / 2 - clampedCamY * this.worldScale + shakeY;

    this.world.scale.set(this.worldScale);
    this.world.position.set(this.worldOffsetX, this.worldOffsetY);
  }

  private interpolateEntities(state: ChaosRoomState, dtSec: number): void {
    const alpha = Math.min(1, dtSec * 18);

    const activePids = new Set(Object.keys(state.players));
    for (const pid of this.interpPlayers.keys()) {
      if (!activePids.has(pid)) {
        this.interpPlayers.delete(pid);
        const lbl = this.playerLabels.get(pid);
        if (lbl) {
          lbl.destroy();
          this.playerLabels.delete(pid);
        }
      }
    }

    for (const [pid, p] of Object.entries(state.players)) {
      const cur = this.interpPlayers.get(pid);
      if (!cur || Math.hypot(p.x - cur.x, p.y - cur.y) > 200) {
        this.interpPlayers.set(pid, {
          x: p.x,
          y: p.y,
          angle: pid === this.localPlayerId ? this.localAimAngle : p.angle,
        });
      } else {
        cur.x += (p.x - cur.x) * alpha;
        cur.y += (p.y - cur.y) * alpha;
        cur.angle =
          pid === this.localPlayerId
            ? this.localAimAngle
            : lerpAngle(cur.angle, p.angle, alpha);
      }
    }

    const activeEids = new Set(Object.keys(state.enemies));
    for (const eid of this.interpEnemies.keys()) {
      if (!activeEids.has(eid)) {
        this.interpEnemies.delete(eid);
      }
    }

    for (const [eid, en] of Object.entries(state.enemies)) {
      const cur = this.interpEnemies.get(eid);
      if (!cur || Math.hypot(en.x - cur.x, en.y - cur.y) > 220) {
        this.interpEnemies.set(eid, {
          x: en.x,
          y: en.y,
          angle: en.angle,
        });
      } else {
        cur.x += (en.x - cur.x) * alpha;
        cur.y += (en.y - cur.y) * alpha;
        cur.angle = lerpAngle(cur.angle, en.angle, alpha);
      }
    }
  }

  private drawPortalsHazardsAndTelegraphs(state: ChaosRoomState): void {
    const g = this.hazardGraphics;
    g.clear();

    const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 11);

    // 6 Runic Invasion Portals
    for (const portal of state.portals) {
      if (portal.activeSpawn) {
        g.circle(portal.x, portal.y, 40 + pulse * 10)
          .fill({ color: 0xa855f7, alpha: 0.24 + pulse * 0.2 })
          .stroke({ width: 3.5, color: 0xe879f9, alpha: 0.95 });
        g.circle(portal.x, portal.y, 22).fill({
          color: 0xef4444,
          alpha: 0.65 + pulse * 0.3,
        });
      } else {
        g.circle(portal.x, portal.y, 28)
          .fill({ color: 0x0f172a, alpha: 0.85 })
          .stroke({ width: 2.5, color: 0x6366f1, alpha: 0.5 });
        g.circle(portal.x, portal.y, 14).stroke({
          width: 1.5,
          color: 0x818cf8,
          alpha: 0.35,
        });
      }
    }

    // Hazards (Acid Pools, Meteor Telegraphs, Phase 2 Abyss Ground Blasts)
    if (state.hazards) {
      for (const h of state.hazards) {
        if (h.kind === "meteor_telegraph" || h.kind === "abyss_blast") {
          const isAbyss = h.kind === "abyss_blast";
          const mainColor = isAbyss ? 0xe879f9 : 0xef4444;
          const progress = 1 - Math.max(0, h.ttlMs) / Math.max(1, h.maxTtlMs);
          g.circle(h.x, h.y, h.radius)
            .fill({ color: mainColor, alpha: 0.14 + progress * 0.25 })
            .stroke({ width: 2.8, color: mainColor, alpha: 0.95 });
          g.circle(h.x, h.y, Math.max(6, h.radius * progress)).fill({
            color: isAbyss ? 0xf0abfc : 0xf97316,
            alpha: 0.38,
          });
        } else if (h.kind === "acid_pool") {
          g.circle(h.x, h.y, h.radius)
            .fill({ color: 0x22c55e, alpha: 0.25 + pulse * 0.08 })
            .stroke({ width: 2, color: 0x4ade80, alpha: 0.75 });
          for (let i = 0; i < 4; i++) {
            const a = this.animTime * 2 + (i * Math.PI) / 2;
            g.circle(
              h.x + Math.cos(a) * (h.radius * 0.48),
              h.y + Math.sin(a) * (h.radius * 0.48),
              8
            ).fill({ color: 0x86efac, alpha: 0.45 });
          }
        }
      }
    }

    // Boss & Mini-Boss Telegraphs ("line", "circle", "ring")
    for (const en of Object.values(state.enemies)) {
      if (!en.telegraphType) continue;
      const tx = en.telegraphX ?? en.x;
      const ty = en.telegraphY ?? en.y;
      const tr = en.telegraphRadius ?? 160;

      if (en.telegraphType === "line" && en.telegraphAngle !== undefined) {
        const endX = tx + Math.cos(en.telegraphAngle) * tr;
        const endY = ty + Math.sin(en.telegraphAngle) * tr;
        g.moveTo(tx, ty)
          .lineTo(endX, endY)
          .stroke({
            width: 34,
            color: 0xef4444,
            alpha: 0.22 + pulse * 0.16,
          });
        g.moveTo(tx, ty)
          .lineTo(endX, endY)
          .stroke({
            width: 4,
            color: 0xfca5a5,
            alpha: 0.95,
          });

        // Twin opposite laser beam in Abyss Architect Phase 2
        if (en.type === "boss_abyss_architect" && en.phase >= 2) {
          const oppX = tx - Math.cos(en.telegraphAngle) * tr;
          const oppY = ty - Math.sin(en.telegraphAngle) * tr;
          g.moveTo(tx, ty)
            .lineTo(oppX, oppY)
            .stroke({ width: 30, color: 0xe879f9, alpha: 0.22 });
          g.moveTo(tx, ty)
            .lineTo(oppX, oppY)
            .stroke({ width: 4, color: 0xf5d0fe, alpha: 0.95 });
        }
      } else {
        g.circle(tx, ty, tr)
          .fill({ color: 0xdc2626, alpha: 0.22 + pulse * 0.2 })
          .stroke({ width: 3.5, color: 0xfca5a5, alpha: 0.95 });
        g.circle(tx, ty, tr * (0.4 + pulse * 0.5)).stroke({
          width: 2,
          color: 0xf59e0b,
          alpha: 0.8,
        });
      }
    }
  }

  // ==========================================================================
  // ALL 10 DUNGEON PROPS & CENTRAL SHRINE
  // ==========================================================================

  private drawPropsAndShrine(state: ChaosRoomState): void {
    const g = this.propGraphics;
    g.clear();
    const flicker = 0.5 + 0.5 * Math.sin(this.animTime * 14);

    for (const prop of state.props) {
      this.drawSingleDungeonProp(g, prop, state.biome, flicker);
    }

    if (state.status === "wave_intermission" && state.healingStation) {
      const st = state.healingStation;
      g.circle(st.x, st.y, 44)
        .fill({ color: 0x064e3b, alpha: 0.7 })
        .stroke({ width: 2.5, color: 0x10b981, alpha: 0.95 });
      g.rect(st.x - 14, st.y - 5, 28, 10).fill({ color: 0x34d399 });
      g.rect(st.x - 5, st.y - 14, 10, 28).fill({ color: 0x34d399 });

      if (!st.chestOpened) {
        g.roundRect(st.x - 18, st.y + 24, 36, 24, 4)
          .fill({ color: 0x78350f })
          .stroke({ width: 2, color: 0xfbbf24 });
        g.rect(st.x - 5, st.y + 32, 10, 8).fill({ color: 0xfbbf24 });
      }
    }
  }

  private drawSingleDungeonProp(
    g: Graphics,
    prop: DungeonPropState,
    biome: DungeonBiome,
    flicker: number
  ): void {
    switch (prop.kind) {
      case "stone_pillar": {
        const fill = biome === "magma_foundry" ? 0x3b2824 : 0x334155;
        const rim = biome === "magma_foundry" ? 0x785249 : 0x64748b;
        g.circle(prop.x + 4, prop.y + 6, prop.radius).fill({
          color: 0x020617,
          alpha: 0.45,
        });
        g.circle(prop.x, prop.y, prop.radius)
          .fill({ color: fill })
          .stroke({ width: 4, color: rim });
        g.circle(prop.x, prop.y, prop.radius * 0.6).stroke({
          width: 2,
          color: 0x0f172a,
          alpha: 0.7,
        });
        break;
      }

      case "ancient_urn": {
        g.circle(prop.x, prop.y, prop.radius)
          .fill({ color: 0x9a3412 })
          .stroke({ width: 2, color: 0xf59e0b });
        g.circle(prop.x, prop.y, prop.radius * 0.48)
          .fill({ color: 0x431407 })
          .stroke({ width: 1.5, color: 0xfbbf24 });
        break;
      }

      case "wooden_crate": {
        g.roundRect(
          prop.x - prop.width / 2,
          prop.y - prop.height / 2,
          prop.width,
          prop.height,
          4
        )
          .fill({ color: 0x713f12 })
          .stroke({ width: 2.2, color: 0xd97706 });
        g.moveTo(prop.x - prop.width / 2 + 5, prop.y - prop.height / 2 + 5)
          .lineTo(prop.x + prop.width / 2 - 5, prop.y + prop.height / 2 - 5)
          .stroke({ width: 2.5, color: 0x451a03 });
        break;
      }

      case "iron_chest":
      case "mimic_chest": {
        if (prop.kind === "mimic_chest" && prop.used) break;
        const isOpened = Boolean(prop.used);
        g.roundRect(
          prop.x - prop.width / 2,
          prop.y - prop.height / 2,
          prop.width,
          prop.height,
          5
        )
          .fill({ color: isOpened ? 0x1e293b : 0x334155 })
          .stroke({
            width: 2.5,
            color: isOpened ? 0x64748b : 0xfbbf24,
          });
        // Gold bands & lock clasp
        if (!isOpened) {
          g.rect(prop.x - prop.width / 2 + 6, prop.y - prop.height / 2, 5, prop.height).fill({
            color: 0xd97706,
          });
          g.rect(prop.x + prop.width / 2 - 11, prop.y - prop.height / 2, 5, prop.height).fill({
            color: 0xd97706,
          });
          g.roundRect(prop.x - 5, prop.y - 5, 10, 11, 2).fill({
            color: 0xfef08a,
          });
        }
        break;
      }

      case "gunpowder_barrel": {
        g.circle(prop.x, prop.y, prop.radius)
          .fill({ color: 0x991b1b })
          .stroke({ width: 2.5, color: 0xf59e0b });
        g.circle(prop.x, prop.y, 6).fill({
          color: 0xfef08a,
          alpha: 0.7 + flicker * 0.3,
        });
        break;
      }

      case "spike_trap": {
        const active = Boolean(prop.active);
        g.roundRect(
          prop.x - prop.width / 2,
          prop.y - prop.height / 2,
          prop.width,
          prop.height,
          6
        )
          .fill({ color: active ? 0x3f1212 : 0x0f172a, alpha: 0.9 })
          .stroke({
            width: 2,
            color: active ? 0xef4444 : 0x475569,
          });

        for (let sx = -22; sx <= 22; sx += 22) {
          for (let sy = -22; sy <= 22; sy += 22) {
            if (active) {
              g.circle(prop.x + sx, prop.y + sy, 6.5)
                .fill({ color: 0xe2e8f0 })
                .stroke({ width: 2, color: 0xef4444 });
            } else {
              g.circle(prop.x + sx, prop.y + sy, 3.2).fill({
                color: 0x475569,
              });
            }
          }
        }
        break;
      }

      case "blood_altar": {
        const ready = !prop.used;
        g.circle(prop.x, prop.y, prop.radius + 8).fill({
          color: 0x7f1d1d,
          alpha: ready ? 0.35 + flicker * 0.15 : 0.1,
        });
        g.circle(prop.x, prop.y, prop.radius)
          .fill({ color: 0x1c1917 })
          .stroke({
            width: 3,
            color: ready ? 0xef4444 : 0x57534e,
          });
        // Glowing blood rune chalice
        g.circle(prop.x, prop.y, 13).fill({
          color: ready ? 0xdc2626 : 0x44403c,
        });
        break;
      }

      case "weapon_forge": {
        g.roundRect(
          prop.x - prop.width / 2,
          prop.y - prop.height / 2,
          prop.width,
          prop.height,
          8
        )
          .fill({ color: 0x27272a })
          .stroke({ width: 3, color: 0xf59e0b });
        // Molten furnace bed + iron anvil
        g.circle(prop.x - 14, prop.y, 14).fill({
          color: 0xf97316,
          alpha: 0.75 + flicker * 0.25,
        });
        g.roundRect(prop.x + 2, prop.y - 11, 24, 22, 3)
          .fill({ color: 0x94a3b8 })
          .stroke({ width: 1.5, color: 0x0f172a });
        break;
      }

      case "torch_brazier": {
        g.circle(prop.x, prop.y, prop.radius)
          .fill({ color: 0x292524 })
          .stroke({ width: 2, color: 0x78716c });
        g.circle(prop.x, prop.y, 8 + flicker * 2.5).fill({
          color: 0xf97316,
          alpha: 0.9,
        });
        g.circle(prop.x, prop.y, 4.2).fill({ color: 0xfef08a });
        break;
      }
    }
  }

  private drawWarmTorchGlows(state: ChaosRoomState): void {
    const g = this.glowGraphics;
    g.clear();
    const flicker = Math.sin(this.animTime * 13) * 6;

    for (const prop of state.props) {
      if (prop.kind === "torch_brazier") {
        g.circle(prop.x, prop.y, 92 + flicker).fill({
          color: 0xf59e0b,
          alpha: 0.08,
        });
        g.circle(prop.x, prop.y, 44 + flicker * 0.4).fill({
          color: 0xfb923c,
          alpha: 0.12,
        });
      } else if (prop.kind === "weapon_forge") {
        g.circle(prop.x, prop.y, 115 + flicker).fill({
          color: 0xf97316,
          alpha: 0.11,
        });
      } else if (prop.kind === "blood_altar" && !prop.used) {
        g.circle(prop.x, prop.y, 105 + flicker).fill({
          color: 0xef4444,
          alpha: 0.1,
        });
      }
    }
  }

  private drawLoot(state: ChaosRoomState): void {
    const g = this.lootGraphics;
    g.clear();
    const bob = Math.sin(this.animTime * 5) * 2.5;
    const activeWeaponLootIds = new Set<string>();

    for (const drop of state.lootDrops) {
      if (drop.kind === "gold") {
        g.circle(drop.x, drop.y + bob * 0.5, 6)
          .fill({ color: 0xfbbf24 })
          .stroke({ width: 1.5, color: 0x78350f });
      } else if (drop.kind === "energy") {
        g.circle(drop.x, drop.y + bob * 0.5, 6.5)
          .fill({ color: 0x38bdf8 })
          .stroke({ width: 1.5, color: 0xe0f2fe });
      } else if (drop.kind === "health") {
        g.roundRect(drop.x - 7, drop.y - 7 + bob * 0.5, 14, 14, 3)
          .fill({ color: 0x10b981 })
          .stroke({ width: 1.5, color: 0xd1fae5 });
      } else if (drop.kind === "weapon" && drop.weaponId) {
        activeWeaponLootIds.add(drop.id);
        const wMeta = WEAPON_META[drop.weaponId];
        const rarityHex = hexToNum(RARITY_COLORS[wMeta.rarity].hex);

        g.circle(drop.x, drop.y + bob, 19).fill({
          color: rarityHex,
          alpha: 0.22,
        });
        g.roundRect(drop.x - 15, drop.y - 9 + bob, 30, 18, 4)
          .fill({ color: 0x0f172a })
          .stroke({ width: 2, color: rarityHex });

        let lbl = this.lootLabels.get(drop.id);
        if (!lbl) {
          lbl = new Text({
            text: wMeta.name,
            style: {
              fontFamily: "Chakra Petch",
              fontSize: 10,
              fontWeight: "700",
              fill: rarityHex,
              stroke: { color: 0x020617, width: 2.5 },
            },
          });
          lbl.anchor.set(0.5, 1);
          this.labelLayer.addChild(lbl);
          this.lootLabels.set(drop.id, lbl);
        }
        lbl.text = wMeta.name;
        lbl.position.set(drop.x, drop.y - 14 + bob);
      }
    }

    for (const [id, lbl] of this.lootLabels.entries()) {
      if (!activeWeaponLootIds.has(id)) {
        lbl.destroy();
        this.lootLabels.delete(id);
      }
    }
  }

  // ==========================================================================
  // PLAYERS, TURRETS & ALL DUNGEON ENEMIES / ELITES / BOSSES
  // ==========================================================================

  private drawEntities(state: ChaosRoomState): void {
    const g = this.entityGraphics;
    g.clear();

    for (const t of state.turrets) {
      if (t.isPet) {
        g.circle(t.x, t.y, 10)
          .fill({ color: 0x0f172a })
          .stroke({ width: 2, color: 0x38bdf8 });
        g.circle(t.x, t.y, 4).fill({ color: 0x38bdf8 });
      } else {
        g.circle(t.x, t.y, 15)
          .fill({ color: 0x1e293b })
          .stroke({ width: 2.5, color: 0x3b82f6 });
        g.moveTo(t.x, t.y)
          .lineTo(t.x + Math.cos(t.angle) * 20, t.y + Math.sin(t.angle) * 20)
          .stroke({ width: 4.5, color: 0x93c5fd });
      }
    }

    for (const [eid, en] of Object.entries(state.enemies)) {
      const pos = this.interpEnemies.get(eid) || en;
      this.drawDungeonEnemy(g, en, pos.x, pos.y, pos.angle);
    }

    for (const [pid, p] of Object.entries(state.players)) {
      const pos = this.interpPlayers.get(pid) || p;
      this.drawOperator(g, p, pos.x, pos.y, pos.angle);
    }
  }

  private drawDungeonEnemy(
    g: Graphics,
    en: EnemyState,
    x: number,
    y: number,
    angle: number
  ): void {
    let radius = 16;
    let bodyColor = 0x16a34a;
    let trimColor = 0x052e16;

    if (en.isMimic) {
      radius = 24;
      bodyColor = 0x78350f;
      trimColor = 0xa855f7;
    } else {
      switch (en.type) {
        case "goblin_dagger":
          radius = 15;
          bodyColor = 0x16a34a;
          trimColor = 0xfacc15;
          break;
        case "skeleton_archer":
          radius = 16;
          bodyColor = 0xe2e8f0;
          trimColor = 0x475569;
          break;
        case "slime_splitter":
          radius = en.isMini ? 13 : 19;
          bodyColor = 0x84cc16;
          trimColor = 0xecfccb;
          break;
        case "cultist_mage":
          radius = 18;
          bodyColor = 0x6b21a8;
          trimColor = 0xe879f9;
          break;
        case "armored_golem":
          radius = 27;
          bodyColor = 0x44403c;
          trimColor = 0xf97316;
          break;
        case "kamikaze_imp":
          radius = 15;
          bodyColor = 0xea580c;
          trimColor = 0xfef08a;
          break;
        case "miniboss_warden":
          radius = 38;
          bodyColor = 0x334155;
          trimColor = 0xf59e0b;
          break;
        case "boss_abyss_architect":
          radius = 46;
          bodyColor = en.phase >= 2 ? 0x86198f : 0x3b0764;
          trimColor = en.phase >= 2 ? 0xf43f5e : 0xc084fc;
          break;
      }
    }

    // Elite Rank Visual Auras!
    if (en.rank === "elite_haste" && !en.isMimic) {
      g.circle(x, y, radius + 7).stroke({
        width: 2,
        color: 0xfacc15,
        alpha: 0.85,
      });
    } else if (en.rank === "elite_shielder") {
      g.circle(x, y, radius + 11).stroke({
        width: 2.5,
        color: 0x38bdf8,
        alpha: 0.9,
      });
    } else if (en.rank === "elite_summoner") {
      g.circle(x, y, radius + 10).stroke({
        width: 2.5,
        color: 0xc084fc,
        alpha: 0.9,
      });
    }

    // Shield Barrier Ring if shielded by Elite Shielder or Boss Phase 2
    if (en.shieldHp > 0) {
      g.circle(x, y, radius + 5).fill({ color: 0x38bdf8, alpha: 0.22 });
    }

    if ((en.burningMs || 0) > 0) {
      g.circle(x, y, radius + 4).fill({ color: 0xf97316, alpha: 0.35 });
    }

    if (en.isMimic) {
      // Chomping Toothed Mimic Chest Silhouette!
      g.roundRect(x - 22, y - 18, 44, 36, 5)
        .fill({ color: bodyColor })
        .stroke({ width: 3, color: trimColor });
      g.rect(x - 16, y - 4, 32, 8).fill({ color: 0x450a0a });
      for (let tx = -12; tx <= 12; tx += 8) {
        g.circle(x + tx, y, 2.8).fill({ color: 0xfef08a });
      }
    } else {
      const hx1 = x + Math.cos(angle - 0.5) * (radius * 0.95);
      const hy1 = y + Math.sin(angle - 0.5) * (radius * 0.95);
      const hx2 = x + Math.cos(angle + 0.5) * (radius * 0.95);
      const hy2 = y + Math.sin(angle + 0.5) * (radius * 0.95);
      g.circle(hx1, hy1, radius * 0.28)
        .fill({ color: bodyColor })
        .stroke({ width: 1.8, color: 0x020617 });
      g.circle(hx2, hy2, radius * 0.28)
        .fill({ color: bodyColor })
        .stroke({ width: 1.8, color: 0x020617 });

      g.circle(x, y, radius)
        .fill({ color: bodyColor })
        .stroke({ width: en.isBoss ? 4.5 : 2.5, color: trimColor });

      // Boss Phase 2 rotating arcane halo
      if (en.type === "boss_abyss_architect") {
        g.circle(x, y, radius + 12).stroke({
          width: 2.5,
          color: en.phase >= 2 ? 0xf43f5e : 0xe879f9,
          alpha: 0.8,
        });
      }

      const ex1 = x + Math.cos(angle - 0.32) * (radius * 0.52);
      const ey1 = y + Math.sin(angle - 0.32) * (radius * 0.52);
      const ex2 = x + Math.cos(angle + 0.32) * (radius * 0.52);
      const ey2 = y + Math.sin(angle + 0.32) * (radius * 0.52);
      g.circle(ex1, ey1, en.isBoss ? 4.5 : 2.5).fill({
        color: en.type === "skeleton_archer" ? 0xef4444 : 0xff2222,
      });
      g.circle(ex2, ey2, en.isBoss ? 4.5 : 2.5).fill({
        color: en.type === "skeleton_archer" ? 0xef4444 : 0xff2222,
      });
    }

    // Mini HP bar above non-boss damaged enemies (Bosses get the epic HUD bar!)
    if (!en.isBoss && (en.hp < en.maxHp || en.shieldHp > 0)) {
      const bw = 36;
      const bh = 4;
      const bx = x - bw / 2;
      const by = y - radius - 12;
      const ratio = Math.max(0, Math.min(1, en.hp / Math.max(1, en.maxHp)));
      g.rect(bx, by, bw, bh).fill({ color: 0x020617, alpha: 0.85 });
      g.rect(bx + 1, by + 1, (bw - 2) * ratio, bh - 2).fill({
        color: en.shieldHp > 0 ? 0x38bdf8 : 0xef4444,
      });
    }
  }

  private drawOperator(
    g: Graphics,
    p: PlayerState,
    x: number,
    y: number,
    angle: number
  ): void {
    if (!p.alive) return;
    const colorNum = hexToNum(p.color);

    if (p.isDowned) {
      g.circle(x, y, 36).stroke({ width: 2.5, color: 0xef4444, alpha: 0.8 });
      if (p.reviveProgress > 0) {
        g.arc(
          x,
          y,
          36,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * p.reviveProgress
        ).stroke({ width: 4, color: 0x10b981 });
      }
      g.circle(x, y, 16)
        .fill({ color: colorNum, alpha: 0.45 })
        .stroke({ width: 2, color: 0xef4444 });
      return;
    }

    // Forge Upgrade Golden Aura if weaponLevel >= 3
    if (p.weaponLevel >= 3) {
      g.circle(x, y, 25).fill({ color: 0xf59e0b, alpha: 0.14 });
    }

    if ((p.invulnerableMs || 0) > 0) {
      g.circle(x, y, 25).stroke({ width: 2.5, color: 0x38bdf8, alpha: 0.95 });
    }

    if (p.shield > 0) {
      const shAlpha = 0.18 + (p.shield / Math.max(1, p.maxShield)) * 0.32;
      g.circle(x, y, 22).stroke({
        width: 1.8,
        color: 0x22d3ee,
        alpha: shAlpha,
      });
    }

    if (p.perks.includes("orbital_drone")) {
      const orbAng = this.animTime * 3.8;
      g.circle(
        x + Math.cos(orbAng) * 58,
        y + Math.sin(orbAng) * 58,
        9
      )
        .fill({ color: 0xa855f7 })
        .stroke({ width: 2, color: 0xf5d0fe });
    }

    const activeWep = p.weaponSlots[p.activeSlot] || p.weaponSlots[0];
    const wMeta = WEAPON_META[activeWep];
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    if (wMeta.isMelee) {
      const bladeColor =
        activeWep === "bayonet_saber"
          ? 0xf43f5e
          : activeWep === "hammer_seismic"
          ? 0xf59e0b
          : 0x38bdf8;
      g.moveTo(x + cos * 14, y + sin * 14)
        .lineTo(x + cos * 38, y + sin * 38)
        .stroke({
          width: activeWep === "hammer_seismic" ? 6 : 4,
          color: bladeColor,
        });
    } else {
      g.moveTo(x + cos * 14, y + sin * 14)
        .lineTo(x + cos * 32, y + sin * 32)
        .stroke({ width: 6, color: 0x334155 });
      g.moveTo(x + cos * 26, y + sin * 26)
        .lineTo(x + cos * 33, y + sin * 33)
        .stroke({
          width: 3,
          color: p.weaponLevel >= 2 ? 0xfbbf24 : 0xf59e0b,
        });
    }

    const h1x = x + Math.cos(angle - 0.55) * 16;
    const h1y = y + Math.sin(angle - 0.55) * 16;
    const h2x = x + Math.cos(angle + 0.35) * 19;
    const h2y = y + Math.sin(angle + 0.35) * 19;
    g.circle(h1x, h1y, 5.5)
      .fill({ color: colorNum })
      .stroke({ width: 2, color: 0x020617 });
    g.circle(h2x, h2y, 5.5)
      .fill({ color: colorNum })
      .stroke({ width: 2, color: 0x020617 });

    g.circle(x, y, 18)
      .fill({ color: colorNum })
      .stroke({ width: 3, color: 0x020617 });

    g.circle(x + cos * 7, y + sin * 7, 7.5).fill({ color: 0x0f172a });
    g.circle(x + cos * 9.5, y + sin * 9.5, 3.2).fill({ color: 0x38bdf8 });

    let lbl = this.playerLabels.get(p.id);
    if (!lbl) {
      lbl = new Text({
        text: p.name,
        style: {
          fontFamily: "Chakra Petch",
          fontSize: 11,
          fontWeight: "700",
          fill: p.id === this.localPlayerId ? 0xfbbf24 : 0xe2e8f0,
          stroke: { color: 0x020617, width: 3 },
        },
      });
      lbl.anchor.set(0.5, 1);
      this.labelLayer.addChild(lbl);
      this.playerLabels.set(p.id, lbl);
    }
    lbl.text = p.weaponLevel > 1 ? `${p.name} [+${p.weaponLevel}]` : p.name;
    lbl.position.set(x, y - 24);
  }

  private drawBullets(state: ChaosRoomState): void {
    const g = this.bulletGraphics;
    g.clear();

    for (const b of state.bullets) {
      if (b.isMeleeSlash) continue;

      if (b.isBlackHole) {
        const coreColor = b.color || 0x9333ea;
        g.circle(b.x, b.y, b.radius + 14).fill({
          color: coreColor,
          alpha: 0.28,
        });
        g.circle(b.x, b.y, b.radius)
          .fill({ color: 0x020617 })
          .stroke({ width: 3, color: coreColor });
        continue;
      }

      if (b.isFlame) {
        g.circle(b.x, b.y, b.radius).fill({ color: 0xf97316, alpha: 0.78 });
        g.circle(b.x, b.y, b.radius * 0.5).fill({ color: 0xfef08a });
        continue;
      }

      const color = b.isEnemy ? b.color || 0xef4444 : b.color || 0xfbbf24;

      // Emissive halo on magic orbs & arcane shots
      if (b.isMagicOrb) {
        g.circle(b.x, b.y, b.radius + 6).fill({
          color,
          alpha: 0.3,
        });
      }

      g.circle(b.x, b.y, b.radius)
        .fill({ color })
        .stroke({ width: 1.5, color: 0xffffff, alpha: 0.75 });
    }
  }

  private drawTransientFx(dtSec: number): void {
    const g = this.fxGraphics;
    g.clear();

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life -= dtSec;
      if (s.life <= 0) {
        this.slashes.splice(i, 1);
        continue;
      }
      const alpha = s.life / s.maxLife;
      const start = s.angle - s.arcRad / 2;
      const end = s.angle + s.arcRad / 2;
      g.arc(s.x, s.y, s.radius, start, end).stroke({
        width: 12 * alpha,
        color: s.color,
        alpha: alpha * 0.85,
      });
      g.arc(s.x, s.y, s.radius - 6, start, end).stroke({
        width: 4 * alpha,
        color: 0xffffff,
        alpha,
      });
    }

    for (let i = this.lightnings.length - 1; i >= 0; i--) {
      const l = this.lightnings[i];
      l.life -= dtSec;
      if (l.life <= 0) {
        this.lightnings.splice(i, 1);
        continue;
      }
      const alpha = l.life / l.maxLife;
      for (let p = 0; p < l.points.length - 1; p++) {
        const a = l.points[p];
        const b = l.points[p + 1];
        const midX = (a.x + b.x) / 2 + (Math.random() - 0.5) * 18;
        const midY = (a.y + b.y) / 2 + (Math.random() - 0.5) * 18;
        g.moveTo(a.x, a.y)
          .lineTo(midX, midY)
          .lineTo(b.x, b.y)
          .stroke({ width: 3.5, color: l.color, alpha });
        g.moveTo(a.x, a.y)
          .lineTo(midX, midY)
          .lineTo(b.x, b.y)
          .stroke({ width: 1.5, color: 0xffffff, alpha });
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dtSec;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      const alpha = 1 - progress;
      const curRadius = r.radius * (0.35 + progress * 0.65);
      if (r.filled) {
        g.circle(r.x, r.y, curRadius)
          .fill({ color: r.color, alpha: alpha * 0.42 })
          .stroke({ width: 4, color: 0xfef08a, alpha });
      } else {
        g.circle(r.x, r.y, curRadius).stroke({
          width: 3.5,
          color: r.color,
          alpha,
        });
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dtSec;
      if (ft.life <= 0) {
        ft.node.destroy();
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.node.x += ft.vx * dtSec;
      ft.node.y += ft.vy * dtSec;
      ft.node.alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
    }
  }

  private drawAmbientAndSparkParticles(
    dtSec: number,
    biome: DungeonBiome
  ): void {
    const g = this.particleGraphics;
    g.clear();
    const moteColor = biome === "magma_foundry" ? 0xf97316 : 0xfbbf24;

    // Floating Dungeon Embers & Dust
    for (const m of this.ambientMotes) {
      m.x += (m.vx + Math.sin(this.animTime + m.phase) * 8) * dtSec;
      m.y += m.vy * dtSec;
      if (m.y < 60) {
        m.y = DUNGEON_HEIGHT - 80;
        m.x = Math.random() * DUNGEON_WIDTH;
      }
      const alpha = 0.25 + 0.25 * Math.sin(this.animTime * 2.5 + m.phase);
      g.circle(m.x, m.y, m.size).fill({ color: moteColor, alpha });
    }

    // Burst Sparks (Forge Anvil & Explosions)
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dtSec;
      if (sp.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dtSec;
      sp.y += sp.vy * dtSec;
      sp.vx *= 0.94;
      sp.vy *= 0.94;
      g.circle(sp.x, sp.y, sp.size).fill({
        color: sp.color,
        alpha: sp.life / sp.maxLife,
      });
    }
  }

  // ==========================================================================
  // FLOATING IN-WORLD INTERACTION PROMPTS ([F] FORGE, ALTAR, CHEST, WEAPON)
  // ==========================================================================

  private updateWorldInteractionPrompt(state: ChaosRoomState): void {
    if (!this.worldPromptText) return;
    const me = state.players[this.localPlayerId];
    if (!me || !me.alive || me.isDowned) {
      this.worldPromptText.visible = false;
      return;
    }

    for (const drop of state.lootDrops) {
      if (drop.kind === "weapon" && drop.weaponId) {
        if (Math.hypot(drop.x - me.x, drop.y - me.y) <= 80) {
          this.worldPromptText.text = `[F] EQUIPAR ${WEAPON_META[drop.weaponId].name}`;
          this.worldPromptText.position.set(drop.x, drop.y - 32);
          this.worldPromptText.visible = true;
          return;
        }
      }
    }

    for (const prop of state.props) {
      if (Math.hypot(prop.x - me.x, prop.y - me.y) > 98) continue;

      if ((prop.kind === "iron_chest" || prop.kind === "mimic_chest") && !prop.used) {
        this.worldPromptText.text = `[F] COFRE DE HIERRO - ${prop.costGold ?? 35} ORO`;
        this.worldPromptText.position.set(prop.x, prop.y - 28);
        this.worldPromptText.visible = true;
        return;
      }

      if (prop.kind === "weapon_forge") {
        this.worldPromptText.text =
          me.weaponLevel >= 5
            ? "FORJA AL MÁXIMO (NV.5)"
            : `[F] FORJAR ARMA (NV.${me.weaponLevel + 1}) - ${prop.costGold ?? 50} ORO`;
        this.worldPromptText.position.set(prop.x, prop.y - 38);
        this.worldPromptText.visible = true;
        return;
      }

      if (prop.kind === "blood_altar" && !prop.used) {
        this.worldPromptText.text = "[F] ALTAR DE SANGRE - 25 HP";
        this.worldPromptText.position.set(prop.x, prop.y - 42);
        this.worldPromptText.visible = true;
        return;
      }
    }

    if (state.status === "wave_intermission" && state.healingStation) {
      const st = state.healingStation;
      if (Math.hypot(st.x - me.x, st.y - me.y) <= 105) {
        const needsVital = me.hp < me.maxHp || me.energy < me.maxEnergy - 20;
        this.worldPromptText.text = needsVital
          ? `[F] SANTUARIO CURATIVO - ${st.healCost} ORO`
          : !st.chestOpened
          ? `[F] COFRE DE SUMINISTRO - ${st.chestCost} ORO`
          : "";
        this.worldPromptText.position.set(st.x, st.y - 48);
        this.worldPromptText.visible = this.worldPromptText.text.length > 0;
        return;
      }
    }

    this.worldPromptText.visible = false;
  }

  private updateBlackoutLighting(state: ChaosRoomState): void {
    if (state.waveEvent !== "blackout" || state.status !== "wave_active") {
      this.blackoutSprite.visible = false;
      return;
    }

    this.blackoutSprite.visible = true;
    const cw = this.lightCanvas.width;
    const ch = this.lightCanvas.height;
    const sx = cw / DUNGEON_WIDTH;
    const sy = ch / DUNGEON_HEIGHT;
    const ctx = this.lightCtx;

    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = "rgba(2, 6, 23, 0.90)";
    ctx.fillRect(0, 0, cw, ch);

    ctx.globalCompositeOperation = "destination-out";

    // Torchlight holes
    for (const prop of state.props) {
      if (prop.kind !== "torch_brazier" && prop.kind !== "weapon_forge") continue;
      const tx = prop.x * sx;
      const ty = prop.y * sy;
      const g = ctx.createRadialGradient(tx, ty, 2, tx, ty, 22);
      g.addColorStop(0, "rgba(0,0,0,0.85)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(tx, ty, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Operator directional flashlights
    for (const [pid, p] of Object.entries(state.players)) {
      if (!p.alive) continue;
      const pos = this.interpPlayers.get(pid) || p;
      const px = pos.x * sx;
      const py = pos.y * sy;

      const aura = ctx.createRadialGradient(px, py, 4, px, py, 34);
      aura.addColorStop(0, "rgba(0,0,0,1)");
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(px, py, 34, 0, Math.PI * 2);
      ctx.fill();

      const coneLen = 88;
      const fx = px + Math.cos(pos.angle) * (coneLen * 0.5);
      const fy = py + Math.sin(pos.angle) * (coneLen * 0.5);
      const coneGrad = ctx.createRadialGradient(px, py, 6, fx, fy, coneLen);
      coneGrad.addColorStop(0, "rgba(0,0,0,0.98)");
      coneGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, coneLen, pos.angle - 0.52, pos.angle + 0.52);
      ctx.closePath();
      ctx.fill();
    }

    this.lightTexture.source.update();
  }

  private drawCrosshair(): void {
    const g = this.crosshairGraphics;
    g.clear();
    if (this.mouseScreenX === 0 && this.mouseScreenY === 0) return;

    const wp = this.screenToWorld(this.mouseScreenX, this.mouseScreenY);
    g.circle(wp.x, wp.y, 10).stroke({
      width: 1.5,
      color: 0xf59e0b,
      alpha: 0.9,
    });
    g.circle(wp.x, wp.y, 2).fill({ color: 0xfbbf24 });
    g.moveTo(wp.x - 15, wp.y)
      .lineTo(wp.x - 6, wp.y)
      .moveTo(wp.x + 6, wp.y)
      .lineTo(wp.x + 15, wp.y)
      .moveTo(wp.x, wp.y - 15)
      .lineTo(wp.x, wp.y - 6)
      .moveTo(wp.x, wp.y + 6)
      .lineTo(wp.x, wp.y + 15)
      .stroke({ width: 1.5, color: 0xf59e0b, alpha: 0.9 });
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}

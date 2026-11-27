import {
  BulletState,
  ChaosRoomState,
  DEFAULT_META_UPGRADES,
  DUNGEON_HEIGHT,
  DUNGEON_WIDTH,
  DungeonBiome,
  DungeonPropState,
  ENEMY_DISPLAY_NAMES,
  EnemyRank,
  EnemyState,
  EnemyType,
  GameOverPayload,
  HazardZoneState,
  HealingStationState,
  JoinRoomOptions,
  LootDropState,
  MAX_PLAYER_ENERGY,
  MetaUpgrades,
  OperatorClass,
  PERK_META,
  PerkId,
  PlayerInputPayload,
  PlayerState,
  RoomZoneState,
  ServerVfxEvent,
  SpawnPortalState,
  TACTICAL_COLORS,
  TurretState,
  WaveEvent,
  WavePhase,
  WeaponId,
} from "../types";
import { DungeonGenerator } from "./DungeonGenerator";
import { MatterModuleLike, PhysicsEngine } from "./PhysicsEngine";
import {
  ENEMY_SPECS,
  ScheduledPortalBatch,
  WaveDirector,
} from "./WaveDirector";
import {
  WEAPON_CATALOG,
  findWeaponFusion,
  getStarterWeaponByLevel,
  rollChestWeaponDrop,
  rollWeaponDrop,
} from "./WeaponCatalog";

export interface PerkOfferNotification {
  wave: number;
  perks: PerkId[];
  waveCreditsBonus: number;
}

export interface SimulationEvents {
  onStateSnapshot?: (snapshot: ChaosRoomState) => void;
  onBroadcastVfx?: (events: ServerVfxEvent[]) => void;
  onPlayerVfx?: (playerId: string, events: ServerVfxEvent[]) => void;
  onPerkOffer?: (playerId: string, offer: PerkOfferNotification) => void;
  onGameOver?: (summary: GameOverPayload) => void;
}

interface PlayerRuntime {
  input: PlayerInputPayload;
  lastDamagedAt: number;
  lastShotAt: number;
  shieldRegenDelayMs: number;
  shieldRegenPerSec: number;
  metaWeaponDamageMult: number;
  shockShieldCooldownMs: number;
  spikeDamageCooldownMs: number;
  orbitalAngle: number;
  orbitalHitTimers: Map<string, number>;
  dashTimerMs: number;
  dashDirX: number;
  dashDirY: number;
  dashSpeed: number;
  bloodPactCount: number;
  offeredPerks: PerkId[];
  perkChosenThisWave: boolean;
}

interface BulletRuntime {
  state: BulletState;
  ttlMs: number;
  damage: number;
  pierceLeft: number;
  bouncesLeft: number;
  explosionRadius: number;
  spawnsShardsOnBoom: number;
  slowOnHitMs: number;
  isChainLightning: boolean;
  chainTargets: number;
  chainRange: number;
  hitEnemyIds: Set<string>;
  blackHoleTickMs: number;
}

interface EnemyRuntime {
  state: EnemyState;
  radius: number;
  attackCooldownMs: number;
  contactCooldownMs: number;
  specialCooldownMs: number;
  eliteAuxTimerMs: number;
  telegraphTimerMs: number;
  chargeActiveMs: number;
  chargeDirX: number;
  chargeDirY: number;
  spiralAngle: number;
  laserSweepMs: number;
  burnTickMs: number;
  burnDamagePerTick: number;
}

interface TurretRuntime {
  state: TurretState;
  fireCooldownMs: number;
  orbitAngle: number;
}

export class DungeonSimulation {
  public readonly roomCode: string;
  public readonly biome: DungeonBiome;
  public status: ChaosRoomState["status"] = "waiting";
  public wave = 0;
  public wavePhase: WavePhase = "preparing";
  public waveEvent: WaveEvent = "normal";
  public intermissionTimerMs = 0;

  private physics: PhysicsEngine;
  private events: SimulationEvents;
  private bossIntroTimerMs = 0;
  private waveElapsedMs = 0;
  private spikeCycleMs = 0;

  private players = new Map<string, PlayerState>();
  private playerRuntime = new Map<string, PlayerRuntime>();
  private playerSpawns: Array<{ x: number; y: number }> = [];

  private zones: RoomZoneState[] = [];
  private props: DungeonPropState[] = [];
  private portals: SpawnPortalState[] = [];

  private enemies = new Map<string, EnemyRuntime>();
  private bullets = new Map<string, BulletRuntime>();
  private turrets = new Map<string, TurretRuntime>();
  private lootDrops = new Map<string, LootDropState>();
  private hazards = new Map<string, HazardZoneState>();
  private healingStation: HealingStationState | null = null;

  private spawnBatches: ScheduledPortalBatch[] = [];
  private pendingSpawnCount = 0;
  private meteorSpawnTimerMs = 1500;
  private entitySeq = 1;
  private vfxQueue: ServerVfxEvent[] = [];

  constructor(
    matterModule: MatterModuleLike,
    roomCode: string,
    options: Partial<JoinRoomOptions> = {},
    events: SimulationEvents = {}
  ) {
    this.roomCode = roomCode;
    this.events = events;

    if (
      options.biome === "ancient_catacombs" ||
      options.biome === "magma_foundry"
    ) {
      this.biome = options.biome;
    } else {
      this.biome =
        Math.random() < 0.5 ? "ancient_catacombs" : "magma_foundry";
    }

    this.physics = new PhysicsEngine(matterModule);
    this.resetDungeonLayout();
  }

  private nextId(prefix: string): string {
    return `${prefix}_${this.entitySeq++}`;
  }

  public getPlayerCount(): number {
    return this.players.size;
  }

  public getEnemiesRemaining(): number {
    return this.pendingSpawnCount + this.enemies.size;
  }

  public isBossActive(): boolean {
    for (const e of this.enemies.values()) {
      if (e.state.isBoss) return true;
    }
    return false;
  }

  private resetDungeonLayout(): void {
    const generated = DungeonGenerator.generate(this.biome);
    this.zones = generated.zones;
    this.props = generated.props;
    this.portals = generated.portals;
    this.playerSpawns = generated.playerSpawns;
    this.physics.syncProps(this.props);
  }

  public addPlayer(
    playerId: string,
    options: Partial<JoinRoomOptions> = {}
  ): PlayerState {
    const idx = this.players.size % this.playerSpawns.length;
    const spawn = this.playerSpawns[idx] || { x: 1200, y: 900 };

    const upgrades: MetaUpgrades = {
      ...DEFAULT_META_UPGRADES,
      ...(options.metaUpgrades || {}),
    };

    const hpLv = Math.max(0, Math.min(5, Math.floor(upgrades.maxHpLevel || 0)));
    const shLv = Math.max(
      0,
      Math.min(5, Math.floor(upgrades.maxShieldLevel || 0))
    );
    const regLv = Math.max(
      0,
      Math.min(5, Math.floor(upgrades.shieldRegenLevel || 0))
    );
    const wepLv = Math.max(
      0,
      Math.min(3, Math.floor(upgrades.starterWeaponLevel || 0))
    );
    const hasRoboPet = Boolean(upgrades.roboPetUnlocked);

    const maxHp = 100 + hpLv * 20;
    const maxShield = 50 + shLv * 15;
    const starterWeapon = getStarterWeaponByLevel(wepLv);

    const validClasses: OperatorClass[] = [
      "assault",
      "recon",
      "chemist",
      "engineer",
    ];
    const opClass: OperatorClass = validClasses.includes(
      options.operatorClass as OperatorClass
    )
      ? (options.operatorClass as OperatorClass)
      : "assault";

    const cleanName =
      (options.name || `OP-${playerId.slice(0, 4)}`).trim().slice(0, 16) ||
      "OPERATOR";
    const cleanColor =
      options.color && /^#[0-9A-Fa-f]{6}$/.test(options.color)
        ? options.color
        : TACTICAL_COLORS[idx % TACTICAL_COLORS.length].hex;

    const player: PlayerState = {
      id: playerId,
      name: cleanName,
      color: cleanColor,
      operatorClass: opClass,
      x: spawn.x,
      y: spawn.y,
      angle: 0,
      hp: maxHp,
      maxHp,
      shield: maxShield,
      maxShield,
      energy: MAX_PLAYER_ENERGY,
      maxEnergy: MAX_PLAYER_ENERGY,
      gold: 45,
      kills: 0,
      alive: true,
      isDowned: false,
      weaponSlots: [starterWeapon, null],
      activeSlot: 0,
      weaponLevel: 1,
      activeBuffs: [],
      reviveProgress: 0,
      abilityCooldownMs: 0,
      dashCooldownMs: 0,
      perks: [],
      hasRoboPet,
      abilityActiveMs: 0,
      invulnerableMs: this.status === "wave_active" ? 2000 : 0,
    };

    this.players.set(playerId, player);
    this.playerRuntime.set(playerId, {
      input: { moveX: 0, moveY: 0, angle: 0, shooting: false },
      lastDamagedAt: 0,
      lastShotAt: 0,
      shieldRegenDelayMs: Math.max(1700, 3000 - regLv * 240),
      shieldRegenPerSec: 16 + regLv * 6,
      metaWeaponDamageMult: 1 + wepLv * 0.08,
      shockShieldCooldownMs: 0,
      spikeDamageCooldownMs: 0,
      orbitalAngle: Math.random() * Math.PI * 2,
      orbitalHitTimers: new Map(),
      dashTimerMs: 0,
      dashDirX: 1,
      dashDirY: 0,
      dashSpeed: 0,
      bloodPactCount: 0,
      offeredPerks: [],
      perkChosenThisWave: false,
    });

    this.physics.addPlayerBody(playerId, spawn.x, spawn.y, 18);

    if (hasRoboPet) {
      this.spawnRoboPet(playerId, spawn.x + 28, spawn.y - 28);
    }

    return player;
  }

  public removePlayer(playerId: string): void {
    this.players.delete(playerId);
    this.playerRuntime.delete(playerId);
    this.physics.removePlayerBody(playerId);

    for (const [tid, t] of this.turrets.entries()) {
      if (t.state.ownerId === playerId) {
        this.turrets.delete(tid);
      }
    }
  }

  private spawnRoboPet(ownerId: string, x: number, y: number): void {
    const id = this.nextId("pet");
    this.turrets.set(id, {
      state: {
        id,
        ownerId,
        x,
        y,
        angle: 0,
        ttlMs: 99999999,
        isPet: true,
      },
      fireCooldownMs: 450,
      orbitAngle: 0,
    });
  }

  public setPlayerInput(playerId: string, payload: PlayerInputPayload): void {
    const rt = this.playerRuntime.get(playerId);
    const p = this.players.get(playerId);
    if (!rt || !p || !p.alive) return;

    const mx = Number.isFinite(payload.moveX)
      ? Math.max(-1, Math.min(1, payload.moveX))
      : 0;
    const my = Number.isFinite(payload.moveY)
      ? Math.max(-1, Math.min(1, payload.moveY))
      : 0;
    const ang = Number.isFinite(payload.angle) ? payload.angle : p.angle;

    rt.input = {
      moveX: mx,
      moveY: my,
      angle: ang,
      shooting: Boolean(payload.shooting),
    };
    if (!p.isDowned) {
      p.angle = ang;
    }
  }

  public handleStartWave(): void {
    if (this.status === "waiting") {
      this.beginNextWave();
    } else if (
      this.status === "wave_intermission" &&
      this.intermissionTimerMs > 1000
    ) {
      const allPicked = Array.from(this.playerRuntime.values()).every(
        (r) => r.perkChosenThisWave || r.offeredPerks.length === 0
      );
      if (allPicked) {
        this.intermissionTimerMs = 250;
      }
    }
  }

  public handleRestartRun(): void {
    if (this.status === "game_over") {
      this.restartMatch();
    }
  }

  public handleSwitchWeapon(playerId: string, slot?: 0 | 1): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.isDowned) return;
    if (slot === 0 || slot === 1) {
      if (slot === 1 && !p.weaponSlots[1]) return;
      p.activeSlot = slot;
    } else {
      p.activeSlot = p.activeSlot === 0 && p.weaponSlots[1] ? 1 : 0;
    }
  }

  private beginNextWave(): void {
    this.wave += 1;
    this.status = "wave_active";
    this.waveElapsedMs = 0;
    this.intermissionTimerMs = 0;
    this.healingStation = null;

    // Despawn ground weapons (and leftover loot) that have been on the floor for a full round
    for (const [lid, drop] of this.lootDrops.entries()) {
      const dropWave = drop.spawnedWave ?? 0;
      if (this.wave > dropWave) {
        this.lootDrops.delete(lid);
      }
    }

    const plan = WaveDirector.buildWavePlan(
      this.wave,
      this.players.size,
      this.portals.length
    );

    this.spawnBatches = plan.batches;
    this.waveEvent = plan.waveEvent;
    this.meteorSpawnTimerMs = 1400;

    for (const portal of this.portals) {
      portal.activeSpawn = false;
    }

    let portalTotal = 0;
    for (const b of plan.batches) {
      portalTotal += b.entries.length;
    }
    this.pendingSpawnCount = portalTotal;

    if (plan.sanctuaryBoss) {
      this.wavePhase = "boss_intro";
      this.bossIntroTimerMs = 2400;
      this.spawnEnemy(
        plan.sanctuaryBoss.type,
        plan.sanctuaryBoss.rank,
        1200,
        785
      );
      const bossTitle = ENEMY_DISPLAY_NAMES[plan.sanctuaryBoss.type];
      this.vfxQueue.push({
        kind: "shock_ring",
        x: 1200,
        y: 785,
        radius: 170,
        color: 0xef4444,
      });
      this.vfxQueue.push({
        kind: "toast",
        text: `⚠ BOSS AWAKENED: ${bossTitle}!`,
        tone: "red",
      });
    } else {
      this.wavePhase = this.wave > 10 ? "victory_loop" : "combat";
      const banner =
        this.wave > 10
          ? `∞ LOOP WAVE ${this.wave} // EXPONENTIAL HORDE`
          : this.waveEvent !== "normal"
          ? `WAVE ${String(this.wave).padStart(2, "0")} // ${this.waveEvent
              .replace("_", " ")
              .toUpperCase()}`
          : `WAVE ${String(this.wave).padStart(2, "0")} // DUNGEON BREACH`;
      this.vfxQueue.push({
        kind: "toast",
        text: banner,
        tone: this.wave > 10 ? "purple" : "amber",
      });
    }
  }

  private enterWaveIntermission(): void {
    const justClearedFinalBoss = this.wave === 10;
    this.status = "wave_intermission";
    this.wavePhase = this.wave >= 10 ? "victory_loop" : "intermission";
    this.intermissionTimerMs = justClearedFinalBoss ? 14000 : 11000;
    this.waveEvent = "normal";

    for (const portal of this.portals) {
      portal.activeSpawn = false;
    }

    const newProps = DungeonGenerator.replenishIntermissionProps(
      this.props,
      this.wave
    );
    if (newProps.length > 0) {
      this.props.push(...newProps);
      this.physics.syncProps(this.props);
    }

    for (const [pid, p] of this.players.entries()) {
      if (p.isDowned || !p.alive) {
        p.alive = true;
        p.isDowned = false;
        p.reviveProgress = 0;
        p.hp = Math.max(Math.round(p.maxHp * 0.45), 40);
        p.shield = p.maxShield;
      } else {
        p.energy = Math.min(p.maxEnergy, p.energy + 50);
      }
      p.gold += (justClearedFinalBoss ? 100 : 18) + this.wave * 4;

      const rt = this.playerRuntime.get(pid);
      if (rt) {
        rt.perkChosenThisWave = false;
        rt.offeredPerks = WaveDirector.rollPerkChoices(p.perks, 3);
        this.events.onPerkOffer?.(pid, {
          wave: this.wave,
          perks: rt.offeredPerks,
          waveCreditsBonus: (justClearedFinalBoss ? 120 : 20) + this.wave * 5,
        });
      }
    }

    this.healingStation = {
      x: 1200,
      y: 900,
      healCost: 25,
      chestCost: 35,
      chestOpened: false,
    };

    if (justClearedFinalBoss) {
      this.spawnLootDrop({
        id: this.nextId("loot"),
        kind: "weapon",
        weaponId: "black_hole_gun",
        x: 1165,
        y: 955,
        value: 1,
      });
      this.spawnLootDrop({
        id: this.nextId("loot"),
        kind: "weapon",
        weaponId: rollChestWeaponDrop(true),
        x: 1235,
        y: 955,
        value: 1,
      });
      this.vfxQueue.push({
        kind: "toast",
        text: "★ ARCHITECT DEFEATED! LEGENDARY CHEST & INFINITE LOOP UNLOCKED!",
        tone: "purple",
      });
    } else {
      if (this.wave === 1 || this.wave % 2 === 0 || this.wave === 5) {
        this.spawnLootDrop({
          id: this.nextId("loot"),
          kind: "weapon",
          weaponId: rollWeaponDrop(this.wave, this.wave % 5 === 0),
          x: 1200 + (Math.random() * 80 - 40),
          y: 958,
          value: 1,
        });
      }
      this.vfxQueue.push({
        kind: "toast",
        text: `WAVE ${this.wave} CLEARED! VISIT FORGE, ALTAR OR CHESTS`,
        tone: "emerald",
      });
    }
  }

  private triggerGameOver(): void {
    if (this.status === "game_over") return;
    this.status = "game_over";

    let totalKills = 0;
    const summaryPlayers: GameOverPayload["players"] = [];
    for (const p of this.players.values()) {
      totalKills += p.kills;
      summaryPlayers.push({
        id: p.id,
        name: p.name,
        operatorClass: p.operatorClass,
        kills: p.kills,
        gold: p.gold,
      });
    }

    const creditsEarned = Math.max(30, this.wave * 32 + totalKills * 2);
    this.events.onGameOver?.({
      waveReached: Math.max(1, this.wave),
      totalKills,
      creditsEarned,
      players: summaryPlayers,
    });
  }

  private restartMatch(): void {
    this.wave = 0;
    this.status = "waiting";
    this.wavePhase = "preparing";
    this.waveEvent = "normal";
    this.intermissionTimerMs = 0;
    this.enemies.clear();
    this.bullets.clear();
    this.lootDrops.clear();
    this.hazards.clear();
    this.healingStation = null;
    this.spawnBatches = [];
    this.pendingSpawnCount = 0;

    for (const [tid, t] of this.turrets.entries()) {
      if (!t.state.isPet) {
        this.turrets.delete(tid);
      }
    }

    this.resetDungeonLayout();

    let idx = 0;
    for (const [pid, p] of this.players.entries()) {
      const sp = this.playerSpawns[idx % this.playerSpawns.length];
      idx++;
      p.alive = true;
      p.isDowned = false;
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      p.energy = p.maxEnergy;
      p.gold = 45;
      p.kills = 0;
      p.weaponLevel = 1;
      p.activeBuffs = [];
      p.reviveProgress = 0;
      p.perks = [];
      p.activeSlot = 0;
      p.weaponSlots = [p.weaponSlots[0], null];
      p.abilityCooldownMs = 0;
      p.dashCooldownMs = 0;
      p.abilityActiveMs = 0;
      p.invulnerableMs = 0;
      p.x = sp.x;
      p.y = sp.y;
      const rt = this.playerRuntime.get(pid);
      if (rt) rt.bloodPactCount = 0;
      this.physics.setPlayerPosition(pid, sp.x, sp.y);
    }

    this.beginNextWave();
  }

  public handleDash(playerId: string): void {
    const p = this.players.get(playerId);
    const rt = this.playerRuntime.get(playerId);
    if (!p || !rt || !p.alive || p.isDowned) return;
    if (p.dashCooldownMs > 0) return;

    let dx = rt.input.moveX;
    let dy = rt.input.moveY;
    const len = Math.hypot(dx, dy);
    if (len > 0.05) {
      dx /= len;
      dy /= len;
    } else {
      dx = Math.cos(p.angle);
      dy = Math.sin(p.angle);
    }

    rt.dashDirX = dx;
    rt.dashDirY = dy;
    rt.dashTimerMs = 210;
    rt.dashSpeed = 790;
    p.invulnerableMs = Math.max(p.invulnerableMs || 0, 260);
    p.dashCooldownMs = 2000;

    this.vfxQueue.push({
      kind: "shock_ring",
      x: p.x,
      y: p.y,
      radius: 28,
      color: 0x38bdf8,
    });
  }

  public handleClassAbility(playerId: string): void {
    const p = this.players.get(playerId);
    const rt = this.playerRuntime.get(playerId);
    if (!p || !rt || !p.alive || p.isDowned) return;
    if (p.abilityCooldownMs > 0) return;

    switch (p.operatorClass) {
      case "assault": {
        p.abilityActiveMs = 5000;
        p.abilityCooldownMs = 12000;
        this.vfxQueue.push({
          kind: "shock_ring",
          x: p.x,
          y: p.y,
          radius: 50,
          color: 0xf59e0b,
        });
        this.vfxQueue.push({
          kind: "toast",
          text: `${p.name}: DUAL OVERDRIVE!`,
          tone: "amber",
        });
        break;
      }
      case "recon": {
        const dx = Math.cos(p.angle);
        const dy = Math.sin(p.angle);
        rt.dashDirX = dx;
        rt.dashDirY = dy;
        rt.dashTimerMs = 260;
        rt.dashSpeed = 980;
        p.invulnerableMs = 440;
        p.abilityActiveMs = 3000;
        p.abilityCooldownMs = 10000;
        this.vfxQueue.push({
          kind: "shock_ring",
          x: p.x,
          y: p.y,
          radius: 52,
          color: 0x06b6d4,
        });
        break;
      }
      case "chemist": {
        p.abilityCooldownMs = 9000;
        const speed = 550;
        const bulletId = this.nextId("acid");
        this.bullets.set(bulletId, {
          state: {
            id: bulletId,
            ownerId: p.id,
            isEnemy: false,
            x: p.x + Math.cos(p.angle) * 20,
            y: p.y + Math.sin(p.angle) * 20,
            vx: Math.cos(p.angle) * speed,
            vy: Math.sin(p.angle) * speed,
            radius: 9,
            isAcidFlask: true,
            color: 0x4ade80,
          },
          ttlMs: 450,
          damage: 30,
          pierceLeft: 0,
          bouncesLeft: 0,
          explosionRadius: 94,
          spawnsShardsOnBoom: 0,
          slowOnHitMs: 2500,
          isChainLightning: false,
          chainTargets: 0,
          chainRange: 0,
          hitEnemyIds: new Set(),
          blackHoleTickMs: 0,
        });
        break;
      }
      case "engineer": {
        p.abilityCooldownMs = 14000;
        const tid = this.nextId("turret");
        const tx = this.physics.clampX(p.x + Math.cos(p.angle) * 34, 20);
        const ty = this.physics.clampY(p.y + Math.sin(p.angle) * 34, 20);
        this.turrets.set(tid, {
          state: {
            id: tid,
            ownerId: p.id,
            x: tx,
            y: ty,
            angle: p.angle,
            ttlMs: 15000,
            isPet: false,
          },
          fireCooldownMs: 200,
          orbitAngle: 0,
        });
        this.vfxQueue.push({
          kind: "shock_ring",
          x: tx,
          y: ty,
          radius: 44,
          color: 0x3b82f6,
        });
        break;
      }
    }
  }

  public handleInteract(playerId: string): void {
    const p = this.players.get(playerId);
    const rt = this.playerRuntime.get(playerId);
    if (!p || !rt || !p.alive || p.isDowned) return;

    let closestWeaponLoot: LootDropState | null = null;
    let closestDist = 80;
    for (const drop of this.lootDrops.values()) {
      if (drop.kind !== "weapon" || !drop.weaponId) continue;
      const d = Math.hypot(drop.x - p.x, drop.y - p.y);
      if (d < closestDist) {
        closestDist = d;
        closestWeaponLoot = drop;
      }
    }

    if (closestWeaponLoot && closestWeaponLoot.weaponId) {
      const pickedWeapon = closestWeaponLoot.weaponId;
      this.lootDrops.delete(closestWeaponLoot.id);

      if (p.weaponSlots[1] === null) {
        p.weaponSlots[1] = pickedWeapon;
        p.activeSlot = 1;
      } else {
        const replaced = p.weaponSlots[p.activeSlot];
        p.weaponSlots[p.activeSlot] = pickedWeapon;
        if (replaced) {
          this.spawnLootDrop({
            id: this.nextId("loot"),
            kind: "weapon",
            weaponId: replaced,
            x: this.physics.clampX(p.x + 24, 18),
            y: this.physics.clampY(p.y + 12, 18),
            value: 1,
          });
        }
      }

      this.sendPlayerToast(
        playerId,
        `EQUIPPED ${WEAPON_CATALOG[pickedWeapon].name}`,
        "cyan"
      );
      return;
    }

    for (const prop of this.props) {
      const d = Math.hypot(prop.x - p.x, prop.y - p.y);
      if (d > 98) continue;

      if (prop.kind === "mimic_chest" && !prop.used) {
        this.awakenMimicChest(prop);
        return;
      }

      if (prop.kind === "iron_chest" && !prop.used) {
        const cost = prop.costGold ?? 35;
        if (p.gold < cost) {
          this.sendPlayerToast(
            playerId,
            `NEED ${cost} GOLD FOR IRON CHEST`,
            "red"
          );
          return;
        }
        p.gold -= cost;
        prop.used = true;
        const droppedWeapon = rollChestWeaponDrop(false);
        this.spawnLootDrop({
          id: this.nextId("loot"),
          kind: "weapon",
          weaponId: droppedWeapon,
          x: prop.x,
          y: prop.y + 34,
          value: 1,
        });
        this.vfxQueue.push({
          kind: "shock_ring",
          x: prop.x,
          y: prop.y,
          radius: 62,
          color: 0xfbbf24,
        });
        this.vfxQueue.push({
          kind: "toast",
          text: `CHEST OPENED: ${WEAPON_CATALOG[droppedWeapon].name}!`,
          tone: "amber",
        });
        return;
      }

      if (prop.kind === "blood_altar" && !prop.used) {
        if (p.hp <= 25) {
          this.sendPlayerToast(
            playerId,
            "NOT ENOUGH VITALITY FOR BLOOD ALTAR (>25 HP)",
            "red"
          );
          return;
        }
        p.hp -= 25;
        prop.used = true;
        rt.bloodPactCount += 1;
        const [bonusPerk] = WaveDirector.rollPerkChoices(p.perks, 1);
        if (bonusPerk) {
          p.perks.push(bonusPerk);
          if (bonusPerk === "vitality_boost") {
            p.maxHp += 35;
            p.hp = Math.min(p.maxHp, p.hp + 35);
            p.maxShield += 20;
            p.shield = Math.min(p.maxShield, p.shield + 20);
          }
        }
        p.gold += 40;
        this.vfxQueue.push({
          kind: "shock_ring",
          x: prop.x,
          y: prop.y,
          radius: 85,
          color: 0xef4444,
        });
        this.vfxQueue.push({
          kind: "damage",
          x: p.x,
          y: p.y - 24,
          amount: 25,
          isPlayerDamage: true,
        });
        this.vfxQueue.push({
          kind: "toast",
          text: `BLOOD ALTAR PACT: +40G & ${
            bonusPerk ? PERK_META[bonusPerk].title : "PERK"
          }!`,
          tone: "red",
        });
        return;
      }

      if (prop.kind === "weapon_forge") {
        const cost = prop.costGold ?? 50;
        if (p.weaponLevel >= 5) {
          this.sendPlayerToast(
            playerId,
            "ARSENAL FORGE ALREADY AT MAX LV.5",
            "cyan"
          );
          return;
        }
        if (p.gold < cost) {
          this.sendPlayerToast(
            playerId,
            `NEED ${cost} GOLD TO FORGE WEAPON`,
            "red"
          );
          return;
        }
        p.gold -= cost;
        p.weaponLevel = Math.min(5, p.weaponLevel + 1);
        const bonusPct = (p.weaponLevel - 1) * 20;
        this.vfxQueue.push({
          kind: "forge_sparks",
          x: prop.x,
          y: prop.y,
        });
        this.vfxQueue.push({
          kind: "shock_ring",
          x: prop.x,
          y: prop.y,
          radius: 72,
          color: 0xf59e0b,
        });
        this.vfxQueue.push({
          kind: "toast",
          text: `${p.name} FORGED WEAPON LV.${p.weaponLevel} (+${bonusPct}% DMG)!`,
          tone: "amber",
        });
        return;
      }
    }

    if (this.status === "wave_intermission" && this.healingStation) {
      const st = this.healingStation;
      const d = Math.hypot(st.x - p.x, st.y - p.y);
      if (d <= 105) {
        const needsVital = p.hp < p.maxHp || p.energy < p.maxEnergy - 20;
        if (needsVital && p.gold >= st.healCost) {
          p.gold -= st.healCost;
          const healAmt = Math.min(70, p.maxHp - p.hp);
          p.hp = Math.min(p.maxHp, p.hp + 70);
          p.shield = p.maxShield;
          p.energy = Math.min(p.maxEnergy, p.energy + 120);
          this.vfxQueue.push({
            kind: "damage",
            x: p.x,
            y: p.y - 20,
            amount: Math.max(healAmt, 25),
            isHeal: true,
          });
          this.sendPlayerToast(
            playerId,
            "SANCTUARY SHRINE RESTORED HP & ENERGY",
            "emerald"
          );
          return;
        }

        if (!st.chestOpened && p.gold >= st.chestCost) {
          p.gold -= st.chestCost;
          st.chestOpened = true;
          const wp = rollChestWeaponDrop(false);
          this.spawnLootDrop({
            id: this.nextId("loot"),
            kind: "weapon",
            weaponId: wp,
            x: st.x,
            y: st.y + 44,
            value: 1,
          });
          this.vfxQueue.push({
            kind: "shock_ring",
            x: st.x,
            y: st.y,
            radius: 65,
            color: 0xfbbf24,
          });
          return;
        }
      }
    }
  }

  private awakenMimicChest(prop: DungeonPropState): void {
    if (prop.used) return;
    prop.used = true;
    this.physics.removePropBody(prop.id);

    const eid = this.nextId("mimic");
    const hp = WaveDirector.computeScaledEnemyHp(
      "armored_golem",
      "elite_haste",
      Math.max(1, this.wave),
      this.players.size
    );

    this.enemies.set(eid, {
      state: {
        id: eid,
        type: "armored_golem",
        rank: "elite_haste",
        phase: 1,
        x: prop.x,
        y: prop.y,
        angle: -Math.PI / 2,
        hp,
        maxHp: hp,
        shieldHp: 40,
        isBoss: false,
        isMimic: true,
      },
      radius: 24,
      attackCooldownMs: 600,
      contactCooldownMs: 0,
      specialCooldownMs: 2500,
      eliteAuxTimerMs: 0,
      telegraphTimerMs: 0,
      chargeActiveMs: 0,
      chargeDirX: 0,
      chargeDirY: 0,
      spiralAngle: 0,
      laserSweepMs: 0,
      burnTickMs: 0,
      burnDamagePerTick: 0,
    });
    this.physics.addEnemyBody(eid, prop.x, prop.y, 24);

    this.vfxQueue.push({
      kind: "explosion",
      x: prop.x,
      y: prop.y,
      radius: 65,
      color: 0xa855f7,
    });
    this.vfxQueue.push({
      kind: "toast",
      text: "⚠ MIMIC CHEST AWAKENED! DEFEAT IT FOR EPIC LOOT!",
      tone: "purple",
    });
  }

  public handleDropWeapon(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.isDowned || !p.weaponSlots[1]) return;

    const dropped = p.weaponSlots[1];
    p.weaponSlots[1] = null;
    p.activeSlot = 0;

    this.spawnLootDrop({
      id: this.nextId("loot"),
      kind: "weapon",
      weaponId: dropped,
      x: this.physics.clampX(p.x + Math.cos(p.angle) * 36, 20),
      y: this.physics.clampY(p.y + Math.sin(p.angle) * 36, 20),
      value: 1,
    });

    this.sendPlayerToast(
      playerId,
      `DROPPED ${WEAPON_CATALOG[dropped].name}`,
      "amber"
    );
  }

  public handleFuseWeapons(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.isDowned) return;
    if (this.status !== "wave_intermission" && this.status !== "waiting") {
      this.sendPlayerToast(
        playerId,
        "FUSION ALTAR AVAILABLE DURING INTERMISSION",
        "red"
      );
      return;
    }

    const fused = findWeaponFusion(p.weaponSlots[0], p.weaponSlots[1]);
    if (!fused) return;

    p.weaponSlots = [fused, null];
    p.activeSlot = 0;
    p.energy = Math.min(p.maxEnergy, p.energy + 60);

    this.vfxQueue.push({
      kind: "shock_ring",
      x: p.x,
      y: p.y,
      radius: 85,
      color: 0xf43f5e,
    });
    this.vfxQueue.push({
      kind: "toast",
      text: `${p.name} FUSED ${WEAPON_CATALOG[fused].name}!`,
      tone: "purple",
    });
  }

  public handleSelectPerk(playerId: string, perkId: PerkId): void {
    const p = this.players.get(playerId);
    const rt = this.playerRuntime.get(playerId);
    if (!p || !rt) return;
    if (rt.perkChosenThisWave || !rt.offeredPerks.includes(perkId)) return;

    rt.perkChosenThisWave = true;
    rt.offeredPerks = [];
    p.perks.push(perkId);

    if (perkId === "vitality_boost") {
      p.maxHp += 35;
      p.hp = Math.min(p.maxHp, p.hp + 35);
      p.maxShield += 20;
      p.shield = Math.min(p.maxShield, p.shield + 20);
    }

    this.sendPlayerToast(
      playerId,
      `PERK ACQUIRED: ${PERK_META[perkId].title}`,
      "emerald"
    );
  }

  private sendPlayerToast(
    playerId: string,
    text: string,
    tone: "amber" | "emerald" | "red" | "cyan" | "purple" = "amber"
  ): void {
    this.events.onPlayerVfx?.(playerId, [{ kind: "toast", text, tone }]);
  }

  public update(dtMs: number): ChaosRoomState {
    const now = Date.now();
    const dtSec = dtMs / 1000;

    if (this.status === "wave_active") {
      this.waveElapsedMs += dtMs;
      if (this.wavePhase === "boss_intro") {
        this.bossIntroTimerMs -= dtMs;
        if (this.bossIntroTimerMs <= 0) {
          this.wavePhase = this.wave > 10 ? "victory_loop" : "combat";
        }
      }
      this.updatePortalBatches();
      if (this.waveEvent === "meteor_shower") {
        this.updateMeteorShower(dtMs);
      }
    } else if (this.status === "wave_intermission") {
      this.intermissionTimerMs = Math.max(0, this.intermissionTimerMs - dtMs);
      if (this.intermissionTimerMs <= 0) {
        this.beginNextWave();
      }
    }

    this.updateSpikeTrapsAndMimicProximity(dtMs, now);
    this.updatePlayers(dtMs, dtSec, now);
    this.updateTurrets(dtMs, dtSec);
    this.updateEnemies(dtMs, dtSec, now);
    this.physics.step(dtMs);
    this.syncBodyPositions();
    this.updateBullets(dtMs, dtSec, now);
    this.updateHazards(dtMs, now);
    this.updateLootPickups();
    this.checkWaveOrGameEnd();

    const snapshot = this.serializeSnapshot(this.isBossActive());
    this.events.onStateSnapshot?.(snapshot);

    if (this.vfxQueue.length > 0) {
      const batch = this.vfxQueue;
      this.vfxQueue = [];
      this.events.onBroadcastVfx?.(batch);
    }

    return snapshot;
  }

  private updatePortalBatches(): void {
    const activeIndices = new Set<number>();

    for (const batch of this.spawnBatches) {
      if (batch.spawned) continue;

      if (
        this.waveElapsedMs >= batch.warnAtMs &&
        this.waveElapsedMs < batch.spawnAtMs
      ) {
        batch.warned = true;
        activeIndices.add(batch.portalIndex);
      } else if (this.waveElapsedMs >= batch.spawnAtMs) {
        batch.spawned = true;
        const portal = this.portals[batch.portalIndex] || this.portals[0];
        for (let i = 0; i < batch.entries.length; i++) {
          const entry = batch.entries[i];
          const ang = (i / Math.max(1, batch.entries.length)) * Math.PI * 2;
          const sx = portal.x + Math.cos(ang) * 26;
          const sy = portal.y + Math.sin(ang) * 26;
          this.spawnEnemy(entry.type, entry.rank, sx, sy);
          this.pendingSpawnCount = Math.max(0, this.pendingSpawnCount - 1);
        }
      }
    }

    const architectPhase2 = Array.from(this.enemies.values()).some(
      (e) =>
        e.state.type === "boss_abyss_architect" && e.state.phase >= 2
    );

    for (let i = 0; i < this.portals.length; i++) {
      this.portals[i].activeSpawn =
        architectPhase2 || activeIndices.has(i);
    }
  }

  private spawnEnemy(
    type: EnemyType,
    rank: EnemyRank,
    x: number,
    y: number,
    isMini = false
  ): void {
    const spec = ENEMY_SPECS[type];
    const radius = isMini ? Math.round(spec.radius * 0.68) : spec.radius;
    const scaledHp = WaveDirector.computeScaledEnemyHp(
      type,
      rank,
      Math.max(1, this.wave),
      this.players.size,
      isMini
    );
    const id = this.nextId("en");

    this.enemies.set(id, {
      state: {
        id,
        type,
        rank,
        phase: 1,
        x,
        y,
        angle: 0,
        hp: scaledHp,
        maxHp: scaledHp,
        shieldHp: rank === "elite_shielder" ? 65 : 0,
        isBoss: spec.isBoss,
        isMini,
      },
      radius,
      attackCooldownMs: 900 + Math.random() * 600,
      contactCooldownMs: 0,
      specialCooldownMs: spec.isBoss ? 3200 : 4000,
      eliteAuxTimerMs: rank === "elite_summoner" ? 4500 : 1800,
      telegraphTimerMs: 0,
      chargeActiveMs: 0,
      chargeDirX: 0,
      chargeDirY: 0,
      spiralAngle: 0,
      laserSweepMs: 0,
      burnTickMs: 0,
      burnDamagePerTick: 0,
    });

    this.physics.addEnemyBody(id, x, y, radius);
  }

  private updateSpikeTrapsAndMimicProximity(dtMs: number, now: number): void {
    this.spikeCycleMs = (this.spikeCycleMs + dtMs) % 4100;
    const spikesActive = this.spikeCycleMs >= 2600;

    for (const prop of this.props) {
      if (prop.kind === "spike_trap") {
        prop.active = spikesActive;
        if (!spikesActive) continue;

        const halfW = prop.width / 2;
        const halfH = prop.height / 2;

        for (const [pid, p] of this.players.entries()) {
          if (!p.alive || p.isDowned || (p.invulnerableMs || 0) > 0) continue;
          const rt = this.playerRuntime.get(pid);
          if (!rt || rt.spikeDamageCooldownMs > 0) continue;
          if (
            Math.abs(p.x - prop.x) <= halfW + 10 &&
            Math.abs(p.y - prop.y) <= halfH + 10
          ) {
            rt.spikeDamageCooldownMs = 650;
            this.damagePlayer(pid, 16, now);
          }
        }

        if (
          Math.floor((this.spikeCycleMs - dtMs) / 360) !==
          Math.floor(this.spikeCycleMs / 360)
        ) {
          for (const [eid, en] of [...this.enemies.entries()]) {
            if (en.state.isBoss) continue;
            if (
              Math.abs(en.state.x - prop.x) <= halfW + en.radius &&
              Math.abs(en.state.y - prop.y) <= halfH + en.radius
            ) {
              this.damageEnemy(
                eid,
                26 + this.wave * 3,
                "trap",
                false,
                false,
                400
              );
            }
          }
        }
      } else if (prop.kind === "mimic_chest" && !prop.used) {
        for (const p of this.players.values()) {
          if (!p.alive || p.isDowned) continue;
          if (Math.hypot(p.x - prop.x, p.y - prop.y) <= 72) {
            this.awakenMimicChest(prop);
            break;
          }
        }
      }
    }
  }

  private updateMeteorShower(dtMs: number): void {
    this.meteorSpawnTimerMs -= dtMs;
    if (this.meteorSpawnTimerMs <= 0) {
      this.meteorSpawnTimerMs = 1350;
      const living = Array.from(this.players.values()).filter(
        (p) => p.alive && !p.isDowned
      );
      for (let i = 0; i < 2; i++) {
        const anchor =
          living[Math.floor(Math.random() * living.length)] || {
            x: 1200,
            y: 900,
          };
        const mx = anchor.x + (Math.random() * 440 - 220);
        const my = anchor.y + (Math.random() * 340 - 170);
        if (this.physics.isInsideWallBlock(mx, my, 40)) continue;
        const hid = this.nextId("meteor");
        this.hazards.set(hid, {
          id: hid,
          kind: "meteor_telegraph",
          x: mx,
          y: my,
          radius: 86,
          ttlMs: 1300,
          maxTtlMs: 1300,
        });
      }
    }
  }

  private updatePlayers(dtMs: number, dtSec: number, now: number): void {
    for (const [pid, p] of this.players.entries()) {
      const rt = this.playerRuntime.get(pid);
      if (!rt) continue;

      p.dashCooldownMs = Math.max(0, p.dashCooldownMs - dtMs);
      p.abilityCooldownMs = Math.max(0, p.abilityCooldownMs - dtMs);
      p.abilityActiveMs = Math.max(0, (p.abilityActiveMs || 0) - dtMs);
      p.invulnerableMs = Math.max(0, (p.invulnerableMs || 0) - dtMs);
      rt.shockShieldCooldownMs = Math.max(0, rt.shockShieldCooldownMs - dtMs);
      rt.spikeDamageCooldownMs = Math.max(0, rt.spikeDamageCooldownMs - dtMs);

      const buffs: string[] = [];
      if (p.weaponLevel > 1) {
        buffs.push(`FORGE +${(p.weaponLevel - 1) * 20}%`);
      }
      if ((p.abilityActiveMs || 0) > 0) {
        buffs.push(
          p.operatorClass === "assault" ? "DUAL OVERDRIVE" : "PHANTOM CRIT"
        );
      }
      if (rt.bloodPactCount > 0) {
        buffs.push(`BLOOD PACT x${rt.bloodPactCount}`);
      }
      if (this.wave > 10) {
        buffs.push("INFINITE LOOP");
      }
      p.activeBuffs = buffs;

      if (!p.alive) {
        this.physics.setPlayerVelocity(pid, 0, 0);
        continue;
      }

      if (p.isDowned) {
        this.physics.setPlayerVelocity(pid, 0, 0);
        let reviverNear = false;
        for (const other of this.players.values()) {
          if (other.id === p.id || !other.alive || other.isDowned) continue;
          if (Math.hypot(other.x - p.x, other.y - p.y) <= 80) {
            reviverNear = true;
            break;
          }
        }
        if (reviverNear) {
          p.reviveProgress = Math.min(1, p.reviveProgress + dtSec / 2.2);
          if (p.reviveProgress >= 1) {
            p.isDowned = false;
            p.reviveProgress = 0;
            p.hp = Math.round(p.maxHp * 0.45);
            p.shield = Math.round(p.maxShield * 0.6);
            p.invulnerableMs = 1500;
            this.vfxQueue.push({
              kind: "shock_ring",
              x: p.x,
              y: p.y,
              radius: 56,
              color: 0x10b981,
            });
            this.vfxQueue.push({
              kind: "toast",
              text: `${p.name} REVIVED!`,
              tone: "emerald",
            });
          }
        } else {
          p.reviveProgress = Math.max(0, p.reviveProgress - dtSec * 0.25);
        }
        continue;
      }

      p.energy = Math.min(p.maxEnergy, p.energy + 4.8 * dtSec);
      if (
        p.shield < p.maxShield &&
        now - rt.lastDamagedAt >= rt.shieldRegenDelayMs
      ) {
        p.shield = Math.min(
          p.maxShield,
          p.shield + rt.shieldRegenPerSec * dtSec
        );
      }

      if (rt.dashTimerMs > 0) {
        rt.dashTimerMs = Math.max(0, rt.dashTimerMs - dtMs);
        this.physics.setPlayerVelocity(
          pid,
          (rt.dashDirX * rt.dashSpeed) / 60,
          (rt.dashDirY * rt.dashSpeed) / 60
        );
      } else {
        let baseSpeed = 272;
        if (p.operatorClass === "recon" && (p.abilityActiveMs || 0) > 0) {
          baseSpeed *= 1.35;
        }
        let mx = rt.input.moveX;
        let my = rt.input.moveY;
        const mLen = Math.hypot(mx, my);
        if (mLen > 1) {
          mx /= mLen;
          my /= mLen;
        }
        this.physics.setPlayerVelocity(
          pid,
          (mx * baseSpeed) / 60,
          (my * baseSpeed) / 60
        );
      }

      const droneCount = p.perks.filter((k) => k === "orbital_drone").length;
      if (droneCount > 0) {
        rt.orbitalAngle += dtSec * 3.8;
        const ox = p.x + Math.cos(rt.orbitalAngle) * 58;
        const oy = p.y + Math.sin(rt.orbitalAngle) * 58;
        for (const [eid, en] of this.enemies.entries()) {
          const lastHit = rt.orbitalHitTimers.get(eid) || 0;
          if (now - lastHit < 320) continue;
          if (Math.hypot(en.state.x - ox, en.state.y - oy) <= en.radius + 18) {
            rt.orbitalHitTimers.set(eid, now);
            this.damageEnemy(eid, 30 * droneCount, p.id, false, false, 0);
          }
        }
      }

      if (rt.input.shooting) {
        this.tryFirePlayerWeapon(p, rt, now);
      }
    }
  }

  private tryFirePlayerWeapon(
    p: PlayerState,
    rt: PlayerRuntime,
    now: number
  ): void {
    const weaponId = p.weaponSlots[p.activeSlot] || p.weaponSlots[0];
    const spec = WEAPON_CATALOG[weaponId];
    if (!spec) return;

    const isAssaultOverdrive =
      p.operatorClass === "assault" && (p.abilityActiveMs || 0) > 0;
    const effectiveCooldown = isAssaultOverdrive
      ? spec.cooldownMs * 0.78
      : spec.cooldownMs;

    if (now - rt.lastShotAt < effectiveCooldown) return;
    if (spec.energyCost > 0 && p.energy < spec.energyCost) return;

    rt.lastShotAt = now;
    if (spec.energyCost > 0) {
      p.energy = Math.max(0, p.energy - spec.energyCost);
    }

    const guaranteedCrit =
      p.operatorClass === "recon" && (p.abilityActiveMs || 0) > 0;
    const isCrit = guaranteedCrit || Math.random() < 0.08;

    const forgeMult = 1 + (p.weaponLevel - 1) * 0.2;
    let dmgMult = rt.metaWeaponDamageMult * forgeMult;
    if (isCrit) dmgMult *= 1.85;

    const finalDamage = Math.round(spec.damage * dmgMult);
    const hasRicochet = p.perks.includes("ricochet");
    const extraProjectiles = p.perks.filter(
      (k) => k === "extra_projectile"
    ).length;
    const hasIncendiary =
      Boolean(spec.incendiary) || p.perks.includes("incendiary_rounds");

    if (spec.isMelee) {
      const slashRadius = spec.meleeRadius || 98;
      const slashArc = spec.meleeArcRad || Math.PI * 0.9;
      const meleeDamage = isAssaultOverdrive
        ? Math.round(finalDamage * 1.75)
        : finalDamage;

      this.executeMeleeSlash(
        p,
        slashRadius,
        slashArc,
        meleeDamage,
        isCrit,
        hasIncendiary,
        spec.slowOnHitMs || 0,
        spec.color,
        weaponId
      );

      if (spec.firesWaveProjectile) {
        this.spawnPlayerProjectile(
          p,
          spec,
          p.angle,
          Math.round(finalDamage * 0.75),
          isCrit,
          hasRicochet,
          hasIncendiary
        );
      }
      return;
    }

    const volleyPasses = isAssaultOverdrive ? 2 : 1;
    const totalCount = spec.projectiles + extraProjectiles;

    for (let pass = 0; pass < volleyPasses; pass++) {
      const lateralOffset = volleyPasses === 2 ? (pass === 0 ? -7 : 7) : 0;
      for (let i = 0; i < totalCount; i++) {
        let shotAngle = p.angle;
        if (totalCount > 1) {
          const frac = i / (totalCount - 1) - 0.5;
          shotAngle +=
            frac * Math.max(spec.spreadRad, 0.14) +
            (Math.random() - 0.5) * 0.03;
        } else {
          shotAngle += (Math.random() - 0.5) * spec.spreadRad;
        }

        this.spawnPlayerProjectile(
          p,
          spec,
          shotAngle,
          finalDamage,
          isCrit,
          hasRicochet,
          hasIncendiary,
          lateralOffset
        );
      }
    }
  }

  private executeMeleeSlash(
    p: PlayerState,
    slashRadius: number,
    slashArc: number,
    damage: number,
    isCrit: boolean,
    hasIncendiary: boolean,
    slowMs: number,
    color: number,
    weaponId: WeaponId
  ): void {
    const halfArc = slashArc / 2;

    for (const [bid, br] of this.bullets.entries()) {
      if (!br.state.isEnemy) continue;
      const dx = br.state.x - p.x;
      const dy = br.state.y - p.y;
      if (Math.hypot(dx, dy) <= slashRadius + br.state.radius + 10) {
        const diff = Math.abs(
          this.normalizeAngle(Math.atan2(dy, dx) - p.angle)
        );
        if (diff <= halfArc + 0.25) {
          this.bullets.delete(bid);
        }
      }
    }

    for (const [eid, en] of [...this.enemies.entries()]) {
      const dx = en.state.x - p.x;
      const dy = en.state.y - p.y;
      if (Math.hypot(dx, dy) <= slashRadius + en.radius) {
        const diff = Math.abs(
          this.normalizeAngle(Math.atan2(dy, dx) - p.angle)
        );
        if (diff <= halfArc + 0.18) {
          const push = en.state.isBoss ? 6 : 22;
          const ang = Math.atan2(dy, dx);
          this.physics.nudgeEnemy(
            eid,
            Math.cos(ang) * push,
            Math.sin(ang) * push,
            en.radius
          );
          this.damageEnemy(eid, damage, p.id, isCrit, hasIncendiary, slowMs);
        }
      }
    }

    for (const prop of [...this.props]) {
      const dx = prop.x - p.x;
      const dy = prop.y - p.y;
      if (Math.hypot(dx, dy) <= slashRadius + prop.radius) {
        const diff = Math.abs(
          this.normalizeAngle(Math.atan2(dy, dx) - p.angle)
        );
        if (diff <= halfArc + 0.2) {
          if (prop.kind === "mimic_chest" && !prop.used) {
            this.awakenMimicChest(prop);
          } else if (prop.destructible) {
            this.damageProp(prop.id, damage, p.id);
          }
        }
      }
    }

    const slashId = this.nextId("slash");
    this.bullets.set(slashId, {
      state: {
        id: slashId,
        ownerId: p.id,
        isEnemy: false,
        x: p.x + Math.cos(p.angle) * (slashRadius * 0.45),
        y: p.y + Math.sin(p.angle) * (slashRadius * 0.45),
        vx: 0,
        vy: 0,
        radius: slashRadius * 0.6,
        weaponId,
        isMeleeSlash: true,
        color,
      },
      ttlMs: 110,
      damage: 0,
      pierceLeft: 99,
      bouncesLeft: 0,
      explosionRadius: 0,
      spawnsShardsOnBoom: 0,
      slowOnHitMs: 0,
      isChainLightning: false,
      chainTargets: 0,
      chainRange: 0,
      hitEnemyIds: new Set(),
      blackHoleTickMs: 0,
    });

    this.vfxQueue.push({
      kind: "melee_slash",
      x: p.x,
      y: p.y,
      angle: p.angle,
      radius: slashRadius,
      arcRad: slashArc,
      color,
    });
  }

  private spawnPlayerProjectile(
    p: PlayerState,
    spec: (typeof WEAPON_CATALOG)[WeaponId],
    angle: number,
    damage: number,
    isCrit: boolean,
    hasRicochet: boolean,
    hasIncendiary: boolean,
    lateralOffset = 0
  ): void {
    const perpX = -Math.sin(angle) * lateralOffset;
    const perpY = Math.cos(angle) * lateralOffset;
    const sx = this.physics.clampX(p.x + Math.cos(angle) * 22 + perpX, 6);
    const sy = this.physics.clampY(p.y + Math.sin(angle) * 22 + perpY, 6);

    const id = this.nextId("b");
    this.bullets.set(id, {
      state: {
        id,
        ownerId: p.id,
        isEnemy: false,
        x: sx,
        y: sy,
        vx: Math.cos(angle) * spec.bulletSpeed,
        vy: Math.sin(angle) * spec.bulletSpeed,
        radius: spec.bulletRadius,
        weaponId: spec.id,
        isBlackHole: Boolean(spec.isBlackHole),
        isFlame: Boolean(spec.isFlame),
        isCrit,
        isIncendiary: hasIncendiary,
        color: spec.color,
      },
      ttlMs: spec.ttlMs,
      damage,
      pierceLeft: spec.pierce,
      bouncesLeft: spec.bounces + (hasRicochet ? 1 : 0),
      explosionRadius: spec.explosionRadius,
      spawnsShardsOnBoom: spec.spawnsShardsOnBoom || 0,
      slowOnHitMs: spec.slowOnHitMs || 0,
      isChainLightning: Boolean(spec.isChainLightning),
      chainTargets: spec.chainTargets || 0,
      chainRange: spec.chainRange || 0,
      hitEnemyIds: new Set(),
      blackHoleTickMs: 180,
    });
  }

  private updateTurrets(dtMs: number, dtSec: number): void {
    for (const [tid, t] of this.turrets.entries()) {
      if (t.state.isPet) {
        const owner = this.players.get(t.state.ownerId);
        if (!owner || !owner.alive) continue;
        t.orbitAngle += dtSec * 2.1;
        const targetX = owner.x + Math.cos(t.orbitAngle) * 44;
        const targetY = owner.y + Math.sin(t.orbitAngle) * 44;
        t.state.x += (targetX - t.state.x) * Math.min(1, dtSec * 8);
        t.state.y += (targetY - t.state.y) * Math.min(1, dtSec * 8);
      } else {
        t.state.ttlMs -= dtMs;
        if (t.state.ttlMs <= 0) {
          this.turrets.delete(tid);
          continue;
        }
      }

      t.fireCooldownMs -= dtMs;
      if (t.fireCooldownMs <= 0) {
        const range = t.state.isPet ? 380 : 470;
        const target = this.findClosestEnemy(t.state.x, t.state.y, range);
        if (target) {
          t.fireCooldownMs = t.state.isPet ? 450 : 235;
          const ang = Math.atan2(
            target.state.y - t.state.y,
            target.state.x - t.state.x
          );
          t.state.angle = ang;
          const bid = this.nextId("tb");
          this.bullets.set(bid, {
            state: {
              id: bid,
              ownerId: t.state.ownerId,
              isEnemy: false,
              x: t.state.x + Math.cos(ang) * 14,
              y: t.state.y + Math.sin(ang) * 14,
              vx: Math.cos(ang) * 780,
              vy: Math.sin(ang) * 780,
              radius: 4.5,
              color: t.state.isPet ? 0x38bdf8 : 0x60a5fa,
            },
            ttlMs: 900,
            damage: t.state.isPet ? 17 + this.wave * 2 : 24 + this.wave * 2,
            pierceLeft: 0,
            bouncesLeft: 0,
            explosionRadius: 0,
            spawnsShardsOnBoom: 0,
            slowOnHitMs: 0,
            isChainLightning: false,
            chainTargets: 0,
            chainRange: 0,
            hitEnemyIds: new Set(),
            blackHoleTickMs: 0,
          });
        } else {
          t.fireCooldownMs = 150;
        }
      }
    }
  }

  private updateEnemies(dtMs: number, dtSec: number, now: number): void {
    const frenzyMult = this.waveEvent === "speed_frenzy" ? 1.4 : 1.0;

    for (const [eid, en] of [...this.enemies.entries()]) {
      if (!this.enemies.has(eid)) continue;
      const spec = ENEMY_SPECS[en.state.type];

      en.contactCooldownMs = Math.max(0, en.contactCooldownMs - dtMs);
      en.attackCooldownMs = Math.max(0, en.attackCooldownMs - dtMs);
      en.specialCooldownMs = Math.max(0, en.specialCooldownMs - dtMs);
      en.eliteAuxTimerMs -= dtMs;

      if ((en.state.slowedMs || 0) > 0) {
        en.state.slowedMs = Math.max(0, (en.state.slowedMs || 0) - dtMs);
      }
      if ((en.state.burningMs || 0) > 0) {
        en.state.burningMs = Math.max(0, (en.state.burningMs || 0) - dtMs);
        en.burnTickMs -= dtMs;
        if (en.burnTickMs <= 0) {
          en.burnTickMs = 450;
          this.damageEnemy(
            eid,
            en.burnDamagePerTick || 14,
            "burn",
            false,
            false,
            0
          );
          if (!this.enemies.has(eid)) continue;
        }
      }

      if (en.state.rank === "elite_shielder" && en.eliteAuxTimerMs <= 0) {
        en.eliteAuxTimerMs = 2800;
        for (const ally of this.enemies.values()) {
          if (ally.state.isBoss) continue;
          if (
            Math.hypot(ally.state.x - en.state.x, ally.state.y - en.state.y) <=
            195
          ) {
            ally.state.shieldHp = Math.min(95, ally.state.shieldHp + 40);
          }
        }
        this.vfxQueue.push({
          kind: "shock_ring",
          x: en.state.x,
          y: en.state.y,
          radius: 180,
          color: 0x38bdf8,
        });
      }

      if (
        en.state.rank === "elite_summoner" &&
        en.eliteAuxTimerMs <= 0 &&
        this.enemies.size < 42
      ) {
        en.eliteAuxTimerMs = 6000;
        for (let s = 0; s < 2; s++) {
          const offX = s === 0 ? -32 : 32;
          const sx = en.state.x + offX;
          const sy = en.state.y + 24;
          if (!this.physics.isInsideWallBlock(sx, sy, 18)) {
            this.spawnEnemy("skeleton_archer", "normal", sx, sy);
          }
        }
        this.vfxQueue.push({
          kind: "shock_ring",
          x: en.state.x,
          y: en.state.y,
          radius: 64,
          color: 0xa855f7,
        });
      }

      const nearestPlayer = this.findClosestLivingPlayer(
        en.state.x,
        en.state.y
      );
      if (!nearestPlayer) {
        this.physics.setEnemyVelocity(eid, 0, 0);
        continue;
      }

      if (en.state.type === "miniboss_warden") {
        if (this.updateMinibossWarden(eid, en, nearestPlayer, dtMs, now)) {
          continue;
        }
      }

      if (en.state.type === "boss_abyss_architect") {
        this.updateBossAbyssArchitect(eid, en, nearestPlayer, dtMs, dtSec, now);
        continue;
      }

      const wp = this.physics.computeDungeonWaypoint(
        en.state.x,
        en.state.y,
        nearestPlayer.x,
        nearestPlayer.y
      );

      const dxToWp = wp.x - en.state.x;
      const dyToWp = wp.y - en.state.y;
      const angMove = Math.atan2(dyToWp, dxToWp);

      const dxToPlayer = nearestPlayer.x - en.state.x;
      const dyToPlayer = nearestPlayer.y - en.state.y;
      const distToPlayer = Math.hypot(dxToPlayer, dyToPlayer) || 1;
      const angToPlayer = Math.atan2(dyToPlayer, dxToPlayer);

      en.state.angle = angToPlayer;

      const hasteMult =
        en.state.rank === "elite_haste" || en.state.isMimic ? 1.52 : 1.0;
      const miniSpeedMult = en.state.isMini ? 1.32 : 1.0;
      const slowFactor = (en.state.slowedMs || 0) > 0 ? 0.52 : 1.0;
      const moveSpeed =
        spec.speed * frenzyMult * hasteMult * miniSpeedMult * slowFactor;

      const isDirectRoom = wp.x === nearestPlayer.x && wp.y === nearestPlayer.y;
      if (
        isDirectRoom &&
        spec.rangedCooldownMs &&
        distToPlayer < 260 &&
        distToPlayer > 140
      ) {
        const sx = -Math.sin(angToPlayer) * 0.55;
        const sy = Math.cos(angToPlayer) * 0.55;
        this.physics.setEnemyVelocity(
          eid,
          (sx * moveSpeed) / 60,
          (sy * moveSpeed) / 60
        );
      } else {
        this.physics.setEnemyVelocity(
          eid,
          (Math.cos(angMove) * moveSpeed) / 60,
          (Math.sin(angMove) * moveSpeed) / 60
        );
      }

      if (
        isDirectRoom &&
        spec.rangedCooldownMs &&
        en.attackCooldownMs <= 0 &&
        distToPlayer < 680
      ) {
        en.attackCooldownMs =
          en.state.rank === "elite_haste"
            ? spec.rangedCooldownMs * 0.68
            : spec.rangedCooldownMs;
        const count = spec.rangedProjectiles || 1;
        const spread = spec.rangedSpread || 0;
        const bSpeed = spec.rangedSpeed || 330;
        const bDmg = spec.rangedDamage || 15;

        for (let i = 0; i < count; i++) {
          const shotAng =
            spread >= Math.PI * 1.9
              ? angToPlayer + (i / count) * Math.PI * 2
              : angToPlayer +
                (count > 1 ? (i / (count - 1) - 0.5) * spread : 0);

          this.spawnEnemyBullet(
            eid,
            en.state.x + Math.cos(shotAng) * (en.radius + 6),
            en.state.y + Math.sin(shotAng) * (en.radius + 6),
            shotAng,
            bSpeed,
            bDmg,
            en.state.type === "cultist_mage",
            en.state.type === "cultist_mage" ? 0xc084fc : 0xfbbf24
          );
        }
      }

      if (distToPlayer <= en.radius + 19 && en.contactCooldownMs <= 0) {
        en.contactCooldownMs = 680;
        if (en.state.type === "kamikaze_imp") {
          this.killEnemy(eid, undefined, now);
        } else {
          this.damagePlayer(nearestPlayer.id, spec.contactDamage, now);
        }
      }
    }
  }

  private updateMinibossWarden(
    eid: string,
    en: EnemyRuntime,
    target: PlayerState,
    dtMs: number,
    now: number
  ): boolean {
    if (en.chargeActiveMs > 0) {
      en.chargeActiveMs -= dtMs;
      const chargeSpeed = 620;
      this.physics.setEnemyVelocity(
        eid,
        (en.chargeDirX * chargeSpeed) / 60,
        (en.chargeDirY * chargeSpeed) / 60
      );

      this.shatterPropsNear(en.state.x, en.state.y, en.radius + 36);

      for (const p of this.players.values()) {
        if (!p.alive || p.isDowned) continue;
        if (Math.hypot(p.x - en.state.x, p.y - en.state.y) <= en.radius + 20) {
          this.damagePlayer(p.id, 38, now);
        }
      }
      return true;
    }

    if (en.telegraphTimerMs > 0) {
      en.telegraphTimerMs -= dtMs;
      this.physics.setEnemyVelocity(eid, 0, 0);

      if (en.telegraphTimerMs <= 0) {
        const tType = en.state.telegraphType;
        const tAngle = en.state.telegraphAngle || 0;
        const tx = en.state.telegraphX ?? en.state.x;
        const ty = en.state.telegraphY ?? en.state.y;
        const tr = en.state.telegraphRadius ?? 160;

        en.state.telegraphType = undefined;
        en.state.telegraphX = undefined;
        en.state.telegraphY = undefined;
        en.state.telegraphRadius = undefined;
        en.state.telegraphAngle = undefined;

        if (tType === "line") {
          en.chargeDirX = Math.cos(tAngle);
          en.chargeDirY = Math.sin(tAngle);
          en.chargeActiveMs = 560;
        } else {
          this.shatterPropsNear(tx, ty, tr + 24);
          this.vfxQueue.push({
            kind: "explosion",
            x: tx,
            y: ty,
            radius: tr,
            color: 0xef4444,
          });
          for (const p of this.players.values()) {
            if (!p.alive || p.isDowned) continue;
            if (Math.hypot(p.x - tx, p.y - ty) <= tr + 14) {
              this.damagePlayer(p.id, 42, now);
            }
          }
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            this.spawnEnemyBullet(
              eid,
              en.state.x,
              en.state.y,
              a,
              350,
              18,
              true,
              0xf97316
            );
          }
        }
      }
      return true;
    }

    if (en.specialCooldownMs <= 0) {
      en.specialCooldownMs = 4200;
      const dist = Math.hypot(target.x - en.state.x, target.y - en.state.y);
      if (dist > 175 || Math.random() < 0.55) {
        const ang = Math.atan2(target.y - en.state.y, target.x - en.state.x);
        en.state.angle = ang;
        en.state.telegraphType = "line";
        en.state.telegraphX = en.state.x;
        en.state.telegraphY = en.state.y;
        en.state.telegraphAngle = ang;
        en.state.telegraphRadius = 380;
        en.telegraphTimerMs = 1050;
      } else {
        en.state.telegraphType = "circle";
        en.state.telegraphX = en.state.x;
        en.state.telegraphY = en.state.y;
        en.state.telegraphRadius = 165;
        en.telegraphTimerMs = 1150;
      }
      return true;
    }

    return false;
  }

  private updateBossAbyssArchitect(
    eid: string,
    en: EnemyRuntime,
    target: PlayerState,
    dtMs: number,
    dtSec: number,
    now: number
  ): void {
    if (en.state.phase === 1 && en.state.hp <= en.state.maxHp * 0.5) {
      en.state.phase = 2;
      en.state.shieldHp = 180;
      this.vfxQueue.push({
        kind: "explosion",
        x: en.state.x,
        y: en.state.y,
        radius: 210,
        color: 0xe879f9,
      });
      this.vfxQueue.push({
        kind: "toast",
        text: "⚠ ABYSS ARCHITECT PHASE II — ALL 6 PORTALS UNLEASHED!",
        tone: "purple",
      });

      for (const portal of this.portals) {
        portal.activeSpawn = true;
        if (this.enemies.size < 36) {
          this.spawnEnemy("cultist_mage", "normal", portal.x, portal.y);
        }
      }
    }

    const isPhase2 = en.state.phase >= 2;
    const wp = this.physics.computeDungeonWaypoint(
      en.state.x,
      en.state.y,
      target.x,
      target.y
    );
    const moveAng = Math.atan2(wp.y - en.state.y, wp.x - en.state.x);
    const speed = isPhase2 ? 112 : 82;

    if (en.laserSweepMs > 0) {
      en.laserSweepMs -= dtMs;
      this.physics.setEnemyVelocity(eid, 0, 0);
      en.spiralAngle += dtSec * (isPhase2 ? 1.85 : 1.35);
      en.state.angle = en.spiralAngle;
      en.state.telegraphType = "line";
      en.state.telegraphX = en.state.x;
      en.state.telegraphY = en.state.y;
      en.state.telegraphAngle = en.spiralAngle;
      en.state.telegraphRadius = 560;

      if (en.attackCooldownMs <= 0) {
        en.attackCooldownMs = isPhase2 ? 75 : 95;
        const beams = isPhase2 ? 2 : 1;
        for (let b = 0; b < beams; b++) {
          const bAng = en.spiralAngle + b * Math.PI;
          this.spawnEnemyBullet(
            eid,
            en.state.x + Math.cos(bAng) * 44,
            en.state.y + Math.sin(bAng) * 44,
            bAng,
            560,
            19,
            true,
            0xf43f5e
          );
        }
      }

      if (en.laserSweepMs <= 0) {
        en.state.telegraphType = undefined;
      }
      return;
    }

    this.physics.setEnemyVelocity(
      eid,
      (Math.cos(moveAng) * speed) / 60,
      (Math.sin(moveAng) * speed) / 60
    );

    if (en.attackCooldownMs <= 0) {
      en.attackCooldownMs = isPhase2 ? 260 : 420;
      en.spiralAngle += 0.38;
      const arms = isPhase2 ? 5 : 4;
      for (let i = 0; i < arms; i++) {
        const shotAng = en.spiralAngle + (i / arms) * Math.PI * 2;
        this.spawnEnemyBullet(
          eid,
          en.state.x + Math.cos(shotAng) * 42,
          en.state.y + Math.sin(shotAng) * 42,
          shotAng,
          isPhase2 ? 350 : 300,
          18,
          true,
          isPhase2 ? 0xe879f9 : 0xa855f7
        );
      }
    }

    if (en.specialCooldownMs <= 0) {
      en.specialCooldownMs = isPhase2 ? 4600 : 6200;
      en.laserSweepMs = 2400;
      en.spiralAngle =
        Math.atan2(target.y - en.state.y, target.x - en.state.x) - 0.8;

      if (isPhase2) {
        for (const p of this.players.values()) {
          if (!p.alive || p.isDowned) continue;
          const hid = this.nextId("abyss_blast");
          this.hazards.set(hid, {
            id: hid,
            kind: "abyss_blast",
            x: p.x,
            y: p.y,
            radius: 95,
            ttlMs: 1200,
            maxTtlMs: 1200,
          });
        }
      }
    }

    if (
      Math.hypot(target.x - en.state.x, target.y - en.state.y) <=
        en.radius + 20 &&
      en.contactCooldownMs <= 0
    ) {
      en.contactCooldownMs = 700;
      this.damagePlayer(target.id, 36, now);
    }
  }

  private shatterPropsNear(x: number, y: number, radius: number): void {
    for (let i = this.props.length - 1; i >= 0; i--) {
      const prop = this.props[i];
      if (
        prop.kind !== "stone_pillar" &&
        prop.kind !== "ancient_urn" &&
        prop.kind !== "wooden_crate"
      ) {
        continue;
      }
      if (Math.hypot(prop.x - x, prop.y - y) <= radius + prop.radius) {
        this.props.splice(i, 1);
        this.physics.removePropBody(prop.id);
        this.vfxQueue.push({
          kind: "shock_ring",
          x: prop.x,
          y: prop.y,
          radius: 44,
          color: 0x94a3b8,
        });
      }
    }
  }

  private spawnEnemyBullet(
    ownerId: string,
    x: number,
    y: number,
    angle: number,
    speed: number,
    damage: number,
    isMagicOrb: boolean,
    color: number
  ): void {
    const bid = this.nextId("eb");
    this.bullets.set(bid, {
      state: {
        id: bid,
        ownerId,
        isEnemy: true,
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: isMagicOrb ? 6.5 : 5,
        isMagicOrb,
        color,
      },
      ttlMs: 3200,
      damage,
      pierceLeft: 0,
      bouncesLeft: 0,
      explosionRadius: 0,
      spawnsShardsOnBoom: 0,
      slowOnHitMs: 0,
      isChainLightning: false,
      chainTargets: 0,
      chainRange: 0,
      hitEnemyIds: new Set(),
      blackHoleTickMs: 0,
    });
  }

  private syncBodyPositions(): void {
    for (const [pid, p] of this.players.entries()) {
      const pos = this.physics.getPlayerPosition(pid);
      if (pos) {
        p.x = pos.x;
        p.y = pos.y;
      }
    }
    for (const [eid, en] of this.enemies.entries()) {
      const pos = this.physics.getEnemyPosition(eid, en.radius);
      if (pos) {
        en.state.x = pos.x;
        en.state.y = pos.y;
      }
    }
  }

  private updateBullets(dtMs: number, dtSec: number, now: number): void {
    for (const [bid, br] of this.bullets.entries()) {
      const b = br.state;
      br.ttlMs -= dtMs;

      if (b.isMeleeSlash) {
        if (br.ttlMs <= 0) this.bullets.delete(bid);
        continue;
      }

      b.x += b.vx * dtSec;
      b.y += b.vy * dtSec;

      if (b.isAcidFlask && br.ttlMs <= 0) {
        this.bullets.delete(bid);
        const hid = this.nextId("acid_pool");
        this.hazards.set(hid, {
          id: hid,
          kind: "acid_pool",
          x: b.x,
          y: b.y,
          radius: 92,
          ttlMs: 5600,
          maxTtlMs: 5600,
          ownerId: b.ownerId,
        });
        this.vfxQueue.push({
          kind: "shock_ring",
          x: b.x,
          y: b.y,
          radius: 92,
          color: 0x4ade80,
        });
        continue;
      }

      if (!b.isEnemy && b.isIncendiary) {
        this.checkIncendiaryAcidReaction(b.x, b.y, b.radius + 10, b.ownerId);
      }

      if (b.isBlackHole) {
        const pullRadius = 205;
        for (const [eid, en] of this.enemies.entries()) {
          const dx = b.x - en.state.x;
          const dy = b.y - en.state.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 6 && dist <= pullRadius) {
            const pullStrength = (en.state.isBoss ? 48 : 165) * dtSec;
            this.physics.nudgeEnemy(
              eid,
              (dx / dist) * pullStrength,
              (dy / dist) * pullStrength,
              en.radius
            );
          }
        }

        br.blackHoleTickMs -= dtMs;
        if (br.blackHoleTickMs <= 0) {
          br.blackHoleTickMs = 240;
          for (const [eid, en] of [...this.enemies.entries()]) {
            if (Math.hypot(en.state.x - b.x, en.state.y - b.y) <= 120) {
              this.damageEnemy(eid, br.damage, b.ownerId, false, false, 600);
            }
          }
          if (br.isChainLightning) {
            const closest = this.findClosestEnemy(b.x, b.y, 220);
            if (closest) {
              this.triggerChainLightning(
                b.x,
                b.y,
                closest.state.id,
                Math.round(br.damage * 0.9),
                b.ownerId,
                3,
                210,
                0xe879f9
              );
            }
          }
        }

        if (br.ttlMs <= 0) {
          this.triggerExplosion(
            b.x,
            b.y,
            br.explosionRadius || 135,
            br.damage * 2.4,
            b.ownerId,
            false,
            b.color || 0x9333ea
          );
          this.bullets.delete(bid);
        }
        continue;
      }

      if (br.ttlMs <= 0) {
        if (br.explosionRadius > 0) this.detonateProjectile(br);
        this.bullets.delete(bid);
        continue;
      }

      const wallHit = this.physics.checkBulletWallOrProp(
        b.x,
        b.y,
        b.radius,
        this.props
      );
      if (wallHit.hit) {
        if (!b.isEnemy && wallHit.propId) {
          const hitProp = this.props.find((pr) => pr.id === wallHit.propId);
          if (hitProp?.kind === "mimic_chest" && !hitProp.used) {
            this.awakenMimicChest(hitProp);
          } else if (hitProp?.destructible) {
            this.damageProp(hitProp.id, br.damage, b.ownerId);
          }
        }

        if (b.isAcidFlask) {
          this.bullets.delete(bid);
          const hid = this.nextId("acid_pool");
          this.hazards.set(hid, {
            id: hid,
            kind: "acid_pool",
            x: b.x,
            y: b.y,
            radius: 92,
            ttlMs: 5600,
            maxTtlMs: 5600,
            ownerId: b.ownerId,
          });
          continue;
        }

        if (br.explosionRadius > 0) {
          this.detonateProjectile(br);
          this.bullets.delete(bid);
          continue;
        }

        if (!b.isEnemy && br.bouncesLeft > 0) {
          br.bouncesLeft -= 1;
          const dot = b.vx * wallHit.normalX + b.vy * wallHit.normalY;
          b.vx = b.vx - 2 * dot * wallHit.normalX;
          b.vy = b.vy - 2 * dot * wallHit.normalY;
          b.x += wallHit.normalX * 6;
          b.y += wallHit.normalY * 6;
          br.hitEnemyIds.clear();
          continue;
        } else {
          this.bullets.delete(bid);
          continue;
        }
      }

      if (b.isEnemy) {
        for (const p of this.players.values()) {
          if (!p.alive || p.isDowned) continue;
          if (Math.hypot(p.x - b.x, p.y - b.y) <= 17 + b.radius) {
            this.damagePlayer(p.id, br.damage, now);
            this.bullets.delete(bid);
            break;
          }
        }
      } else {
        for (const [eid, en] of [...this.enemies.entries()]) {
          if (br.hitEnemyIds.has(eid)) continue;
          if (
            Math.hypot(en.state.x - b.x, en.state.y - b.y) <=
            en.radius + b.radius
          ) {
            br.hitEnemyIds.add(eid);

            if (br.explosionRadius > 0) {
              this.detonateProjectile(br);
              this.bullets.delete(bid);
              break;
            }

            this.damageEnemy(
              eid,
              br.damage,
              b.ownerId,
              Boolean(b.isCrit),
              Boolean(b.isIncendiary),
              br.slowOnHitMs
            );

            if (br.isChainLightning) {
              this.triggerChainLightning(
                b.x,
                b.y,
                eid,
                Math.round(br.damage * 0.78),
                b.ownerId,
                br.chainTargets,
                br.chainRange,
                b.color || 0xc084fc
              );
            }

            if (br.pierceLeft > 0) {
              br.pierceLeft -= 1;
            } else {
              this.bullets.delete(bid);
              break;
            }
          }
        }
      }
    }
  }

  private detonateProjectile(br: BulletRuntime): void {
    const b = br.state;
    this.triggerExplosion(
      b.x,
      b.y,
      br.explosionRadius,
      br.damage,
      b.ownerId,
      Boolean(b.isIncendiary),
      b.color || 0xf97316
    );

    if (br.spawnsShardsOnBoom > 0) {
      for (let i = 0; i < br.spawnsShardsOnBoom; i++) {
        const ang = (i / br.spawnsShardsOnBoom) * Math.PI * 2;
        const sid = this.nextId("shard");
        this.bullets.set(sid, {
          state: {
            id: sid,
            ownerId: b.ownerId,
            isEnemy: false,
            x: b.x,
            y: b.y,
            vx: Math.cos(ang) * 580,
            vy: Math.sin(ang) * 580,
            radius: 4.5,
            color: 0x67e8f9,
          },
          ttlMs: 560,
          damage: Math.round(br.damage * 0.36),
          pierceLeft: 0,
          bouncesLeft: 1,
          explosionRadius: 0,
          spawnsShardsOnBoom: 0,
          slowOnHitMs: 1800,
          isChainLightning: false,
          chainTargets: 0,
          chainRange: 0,
          hitEnemyIds: new Set(),
          blackHoleTickMs: 0,
        });
      }
    }
  }

  private triggerChainLightning(
    startX: number,
    startY: number,
    firstEnemyId: string,
    arcDamage: number,
    ownerId: string,
    maxJumps: number,
    jumpRange: number,
    color: number
  ): void {
    const visited = new Set<string>([firstEnemyId]);
    const points: Array<{ x: number; y: number }> = [{ x: startX, y: startY }];
    let curX = startX;
    let curY = startY;

    for (let j = 0; j < maxJumps; j++) {
      let nextEnemy: EnemyRuntime | null = null;
      let bestDist = jumpRange;
      for (const [eid, en] of this.enemies.entries()) {
        if (visited.has(eid)) continue;
        const d = Math.hypot(en.state.x - curX, en.state.y - curY);
        if (d <= bestDist) {
          bestDist = d;
          nextEnemy = en;
        }
      }
      if (!nextEnemy) break;

      visited.add(nextEnemy.state.id);
      curX = nextEnemy.state.x;
      curY = nextEnemy.state.y;
      points.push({ x: curX, y: curY });
      this.damageEnemy(nextEnemy.state.id, arcDamage, ownerId, false, false, 300);
    }

    if (points.length > 1) {
      this.vfxQueue.push({
        kind: "chain_lightning",
        points,
        color,
      });
    }
  }

  private checkIncendiaryAcidReaction(
    x: number,
    y: number,
    hitRadius: number,
    ownerId: string
  ): void {
    for (const [hid, h] of this.hazards.entries()) {
      if (h.kind !== "acid_pool") continue;
      if (Math.hypot(h.x - x, h.y - y) <= h.radius + hitRadius) {
        this.hazards.delete(hid);
        this.triggerExplosion(
          h.x,
          h.y,
          165,
          160 + this.wave * 10,
          ownerId,
          true,
          0xf97316
        );
        this.vfxQueue.push({
          kind: "toast",
          text: "CHEMICAL IGNITION SYNERGY!",
          tone: "amber",
        });
        break;
      }
    }
  }

  private triggerExplosion(
    x: number,
    y: number,
    radius: number,
    damage: number,
    ownerId: string,
    incendiary: boolean,
    color: number,
    hurtsPlayers = false
  ): void {
    this.vfxQueue.push({
      kind: "explosion",
      x,
      y,
      radius,
      color,
    });

    if (incendiary) {
      this.checkIncendiaryAcidReaction(x, y, radius * 0.7, ownerId);
    }

    for (const [eid, en] of [...this.enemies.entries()]) {
      if (Math.hypot(en.state.x - x, en.state.y - y) <= radius + en.radius) {
        this.damageEnemy(eid, Math.round(damage), ownerId, false, incendiary, 0);
      }
    }

    for (const prop of [...this.props]) {
      if (!prop.destructible) continue;
      if (Math.hypot(prop.x - x, prop.y - y) <= radius + prop.radius) {
        this.damageProp(prop.id, Math.round(damage), ownerId);
      }
    }

    if (hurtsPlayers) {
      const now = Date.now();
      for (const p of this.players.values()) {
        if (!p.alive || p.isDowned) continue;
        if (Math.hypot(p.x - x, p.y - y) <= radius) {
          this.damagePlayer(p.id, 28, now);
        }
      }
    }
  }

  private updateHazards(dtMs: number, now: number): void {
    for (const [hid, h] of this.hazards.entries()) {
      const prevTtl = h.ttlMs;
      h.ttlMs -= dtMs;

      if (h.kind === "meteor_telegraph" || h.kind === "abyss_blast") {
        if (h.ttlMs <= 0) {
          this.hazards.delete(hid);
          const isAbyss = h.kind === "abyss_blast";
          this.triggerExplosion(
            h.x,
            h.y,
            h.radius,
            isAbyss ? 45 : 100 + this.wave * 8,
            "hazard",
            !isAbyss,
            isAbyss ? 0xe879f9 : 0xef4444,
            true
          );
        }
      } else if (h.kind === "acid_pool") {
        if (h.ttlMs <= 0) {
          this.hazards.delete(hid);
          continue;
        }
        if (Math.floor(prevTtl / 350) !== Math.floor(h.ttlMs / 350)) {
          for (const [eid, en] of [...this.enemies.entries()]) {
            if (Math.hypot(en.state.x - h.x, en.state.y - h.y) <= h.radius + en.radius) {
              this.damageEnemy(
                eid,
                19 + this.wave * 2,
                h.ownerId || "",
                false,
                false,
                650
              );
            }
          }
        }
      }
    }
    void now;
  }

  private damageProp(propId: string, damage: number, ownerId: string): void {
    const idx = this.props.findIndex((pr) => pr.id === propId);
    if (idx === -1) return;
    const prop = this.props[idx];
    if (!prop.destructible) return;

    prop.hp -= damage;
    if (prop.hp > 0) return;

    this.props.splice(idx, 1);
    this.physics.removePropBody(prop.id);

    if (prop.kind === "gunpowder_barrel") {
      this.triggerExplosion(
        prop.x,
        prop.y,
        145,
        145 + this.wave * 10,
        ownerId,
        true,
        0xf97316,
        true
      );
      return;
    }

    this.vfxQueue.push({
      kind: "shock_ring",
      x: prop.x,
      y: prop.y,
      radius: 32,
      color: 0xd97706,
    });

    const r = Math.random();
    if (r < 0.42) {
      this.spawnLootDrop({
        id: this.nextId("loot"),
        kind: "gold",
        x: prop.x,
        y: prop.y,
        value: prop.kind === "wooden_crate" ? 16 : 11,
      });
    } else if (r < 0.76) {
      this.spawnLootDrop({
        id: this.nextId("loot"),
        kind: "energy",
        x: prop.x,
        y: prop.y,
        value: 40,
      });
    } else if (r < 0.94) {
      this.spawnLootDrop({
        id: this.nextId("loot"),
        kind: "health",
        x: prop.x,
        y: prop.y,
        value: 25,
      });
    } else {
      this.spawnLootDrop({
        id: this.nextId("loot"),
        kind: "weapon",
        weaponId: rollWeaponDrop(Math.max(1, this.wave), false),
        x: prop.x,
        y: prop.y,
        value: 1,
      });
    }
  }

  private damageEnemy(
    enemyId: string,
    amount: number,
    attackerId: string,
    isCrit: boolean,
    incendiary: boolean,
    slowMs: number
  ): void {
    const en = this.enemies.get(enemyId);
    if (!en) return;

    let dmg = Math.max(1, Math.round(amount));

    if (en.state.shieldHp > 0) {
      const absorbed = Math.min(en.state.shieldHp, dmg);
      en.state.shieldHp -= absorbed;
      dmg -= absorbed;
    }

    if (dmg > 0) {
      en.state.hp -= dmg;
    }

    if (slowMs > 0) {
      en.state.slowedMs = Math.max(en.state.slowedMs || 0, slowMs);
    }
    if (incendiary) {
      en.state.burningMs = Math.max(en.state.burningMs || 0, 3200);
      en.burnDamagePerTick = 13 + this.wave * 2;
    }

    this.vfxQueue.push({
      kind: "damage",
      x: en.state.x + (Math.random() * 16 - 8),
      y: en.state.y - en.radius,
      amount: Math.max(1, Math.round(amount)),
      isCrit,
    });

    if (en.state.hp <= 0) {
      this.killEnemy(enemyId, attackerId, Date.now());
    }
  }

  private killEnemy(
    enemyId: string,
    killerId: string | undefined,
    now: number
  ): void {
    const en = this.enemies.get(enemyId);
    if (!en) return;
    this.enemies.delete(enemyId);
    this.physics.removeEnemyBody(enemyId);

    const spec = ENEMY_SPECS[en.state.type];

    if (killerId) {
      const killer = this.players.get(killerId);
      if (killer && killer.alive) {
        killer.kills += 1;
        const vampStacks = killer.perks.filter((k) => k === "vampire").length;
        if (vampStacks > 0 && killer.hp < killer.maxHp) {
          const heal = (spec.isBoss ? 25 : 4) * vampStacks;
          killer.hp = Math.min(killer.maxHp, killer.hp + heal);
        }
      }
    }

    if (spec.splitsOnDeath && !en.state.isMini) {
      for (let i = 0; i < 2; i++) {
        const off = i === 0 ? -20 : 20;
        const sx = en.state.x + off;
        const sy = en.state.y + (i === 0 ? -10 : 10);
        if (!this.physics.isInsideWallBlock(sx, sy, 14)) {
          this.spawnEnemy("slime_splitter", "normal", sx, sy, true);
        }
      }
    }

    if (spec.explodesOnDeath) {
      this.vfxQueue.push({
        kind: "explosion",
        x: en.state.x,
        y: en.state.y,
        radius: spec.explosionRadius || 105,
        color: 0xf97316,
      });
      for (const p of this.players.values()) {
        if (!p.alive || p.isDowned) continue;
        if (
          Math.hypot(p.x - en.state.x, p.y - en.state.y) <=
          (spec.explosionRadius || 105)
        ) {
          this.damagePlayer(p.id, spec.explosionDamage || 32, now);
        }
      }
    }

    if (en.state.isMimic) {
      const epicWep = rollChestWeaponDrop(true);
      this.spawnLootDrop({
        id: this.nextId("loot"),
        kind: "weapon",
        weaponId: epicWep,
        x: en.state.x,
        y: en.state.y,
        value: 1,
      });
      for (let i = 0; i < 3; i++) {
        this.spawnLootDrop({
          id: this.nextId("loot"),
          kind: "gold",
          x: en.state.x + (i - 1) * 20,
          y: en.state.y + 16,
          value: 18,
        });
      }
      this.vfxQueue.push({
        kind: "toast",
        text: `MIMIC SLAIN! DROPPED ${WEAPON_CATALOG[epicWep].name}!`,
        tone: "purple",
      });
      return;
    }

    const lootMult =
      (this.waveEvent === "speed_frenzy" ? 2 : 1) *
      (en.state.rank !== "normal" && en.state.rank !== "boss" ? 1.6 : 1);

    this.spawnLootDrop({
      id: this.nextId("loot"),
      kind: "gold",
      x: en.state.x + (Math.random() * 14 - 7),
      y: en.state.y + (Math.random() * 14 - 7),
      value: Math.round(spec.goldDrop * lootMult),
    });

    if (Math.random() < 0.45) {
      this.spawnLootDrop({
        id: this.nextId("loot"),
        kind: "energy",
        x: en.state.x + (Math.random() * 20 - 10),
        y: en.state.y + (Math.random() * 20 - 10),
        value: 28,
      });
    }

    if (Math.random() < 0.12) {
      this.spawnLootDrop({
        id: this.nextId("loot"),
        kind: "health",
        x: en.state.x,
        y: en.state.y,
        value: 22,
      });
    }

    if (spec.isBoss || Math.random() < 0.08) {
      this.spawnLootDrop({
        id: this.nextId("loot"),
        kind: "weapon",
        weaponId: spec.isBoss
          ? rollChestWeaponDrop(true)
          : rollWeaponDrop(this.wave, false),
        x: en.state.x,
        y: en.state.y,
        value: 1,
      });
    }
  }

  private damagePlayer(playerId: string, rawDamage: number, now: number): void {
    const p = this.players.get(playerId);
    const rt = this.playerRuntime.get(playerId);
    if (!p || !rt || !p.alive || p.isDowned) return;
    if ((p.invulnerableMs || 0) > 0) return;

    rt.lastDamagedAt = now;
    let remaining = Math.max(1, Math.round(rawDamage));

    const hadShield = p.shield > 0;
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, remaining);
      p.shield -= absorbed;
      remaining -= absorbed;
    }

    if (
      hadShield &&
      p.shield <= 0 &&
      p.perks.includes("shock_shield") &&
      rt.shockShieldCooldownMs <= 0
    ) {
      rt.shockShieldCooldownMs = 3500;
      this.vfxQueue.push({
        kind: "shock_ring",
        x: p.x,
        y: p.y,
        radius: 140,
        color: 0x60a5fa,
      });
      for (const [eid, en] of [...this.enemies.entries()]) {
        const dx = en.state.x - p.x;
        const dy = en.state.y - p.y;
        if (Math.hypot(dx, dy) <= 140 + en.radius) {
          const ang = Math.atan2(dy, dx);
          this.physics.nudgeEnemy(
            eid,
            Math.cos(ang) * 32,
            Math.sin(ang) * 32,
            en.radius
          );
          this.damageEnemy(eid, 65, p.id, false, false, 1100);
        }
      }
    }

    if (remaining > 0) {
      p.hp = Math.max(0, p.hp - remaining);
    }

    this.vfxQueue.push({
      kind: "damage",
      x: p.x,
      y: p.y - 22,
      amount: Math.round(rawDamage),
      isPlayerDamage: true,
    });

    if (p.hp <= 0) {
      const otherStanding = Array.from(this.players.values()).some(
        (other) => other.id !== p.id && other.alive && !other.isDowned
      );
      if (this.players.size > 1 && otherStanding) {
        p.isDowned = true;
        p.hp = 0;
        p.reviveProgress = 0;
        this.vfxQueue.push({
          kind: "toast",
          text: `${p.name} IS DOWNED! MOVE CLOSE TO REVIVE`,
          tone: "red",
        });
      } else {
        p.alive = false;
        p.isDowned = false;
      }
    }
  }

  private spawnLootDrop(drop: LootDropState): void {
    if (drop.spawnedWave === undefined) {
      // Drops during intermission survive through the upcoming wave; combat drops despawn when the next wave begins
      drop.spawnedWave =
        this.status === "wave_intermission" ? this.wave + 1 : this.wave;
    }
    if (this.lootDrops.size > 110) {
      const oldestKey = this.lootDrops.keys().next().value;
      if (oldestKey !== undefined) {
        this.lootDrops.delete(oldestKey);
      }
    }
    this.lootDrops.set(drop.id, drop);
  }

  private updateLootPickups(): void {
    for (const [lid, drop] of this.lootDrops.entries()) {
      if (drop.kind === "weapon") continue;

      for (const p of this.players.values()) {
        if (!p.alive || p.isDowned) continue;
        const hasMagnet = p.perks.includes("energy_magnet");
        const magnetRadius = hasMagnet ? 165 : 80;
        const bonusMult = hasMagnet ? 1.35 : 1.0;

        const dx = p.x - drop.x;
        const dy = p.y - drop.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= 30) {
          if (drop.kind === "gold") {
            p.gold += Math.round(drop.value * bonusMult);
          } else if (drop.kind === "energy") {
            p.energy = Math.min(
              p.maxEnergy,
              p.energy + Math.round(drop.value * bonusMult)
            );
          } else if (drop.kind === "health") {
            if (p.hp >= p.maxHp) continue;
            const heal = Math.round(drop.value * bonusMult);
            p.hp = Math.min(p.maxHp, p.hp + heal);
            this.vfxQueue.push({
              kind: "damage",
              x: p.x,
              y: p.y - 20,
              amount: heal,
              isHeal: true,
            });
          }
          this.lootDrops.delete(lid);
          break;
        } else if (dist <= magnetRadius) {
          drop.x += (dx / dist) * 10;
          drop.y += (dy / dist) * 10;
        }
      }
    }
  }

  private checkWaveOrGameEnd(): void {
    if (this.players.size === 0) return;

    if (this.status === "wave_active" || this.status === "wave_intermission") {
      const anyStanding = Array.from(this.players.values()).some(
        (p) => p.alive && !p.isDowned
      );
      if (!anyStanding) {
        this.triggerGameOver();
        return;
      }
    }

    if (
      this.status === "wave_active" &&
      this.pendingSpawnCount === 0 &&
      this.enemies.size === 0
    ) {
      this.enterWaveIntermission();
    }
  }

  private findClosestLivingPlayer(x: number, y: number): PlayerState | null {
    let best: PlayerState | null = null;
    let bestDist = Infinity;
    for (const p of this.players.values()) {
      if (!p.alive || p.isDowned) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  private findClosestEnemy(
    x: number,
    y: number,
    maxRange: number
  ): EnemyRuntime | null {
    let best: EnemyRuntime | null = null;
    let bestDist = maxRange;
    for (const en of this.enemies.values()) {
      const d = Math.hypot(en.state.x - x, en.state.y - y);
      if (d <= bestDist) {
        bestDist = d;
        best = en;
      }
    }
    return best;
  }

  private normalizeAngle(a: number): number {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  public serializeSnapshot(bossActive = this.isBossActive()): ChaosRoomState {
    const playersObj: Record<string, PlayerState> = {};
    for (const [id, p] of this.players.entries()) {
      playersObj[id] = {
        ...p,
        hp: Math.round(p.hp),
        shield: Math.round(p.shield),
        energy: Math.round(p.energy),
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        angle: Math.round(p.angle * 1000) / 1000,
      };
    }

    const enemiesObj: Record<string, EnemyState> = {};
    for (const [id, en] of this.enemies.entries()) {
      enemiesObj[id] = {
        ...en.state,
        hp: Math.round(en.state.hp),
        shieldHp: Math.round(en.state.shieldHp),
        x: Math.round(en.state.x * 10) / 10,
        y: Math.round(en.state.y * 10) / 10,
        angle: Math.round(en.state.angle * 100) / 100,
      };
    }

    const bulletsArr: BulletState[] = [];
    for (const br of this.bullets.values()) {
      bulletsArr.push({
        ...br.state,
        x: Math.round(br.state.x * 10) / 10,
        y: Math.round(br.state.y * 10) / 10,
      });
    }

    const turretsArr: TurretState[] = [];
    for (const t of this.turrets.values()) {
      turretsArr.push({
        ...t.state,
        x: Math.round(t.state.x * 10) / 10,
        y: Math.round(t.state.y * 10) / 10,
      });
    }

    return {
      roomCode: this.roomCode,
      status: this.status,
      mapWidth: DUNGEON_WIDTH,
      mapHeight: DUNGEON_HEIGHT,
      biome: this.biome,
      wave: this.wave,
      wavePhase: this.wavePhase,
      waveEvent: this.waveEvent,
      bossActive,
      intermissionTimerMs: Math.round(this.intermissionTimerMs),
      enemiesRemaining: this.pendingSpawnCount + this.enemies.size,
      zones: this.zones,
      props: this.props,
      portals: this.portals,
      enemies: enemiesObj,
      players: playersObj,
      bullets: bulletsArr,
      turrets: turretsArr,
      lootDrops: Array.from(this.lootDrops.values()),
      hazards: Array.from(this.hazards.values()),
      healingStation: this.healingStation,
    };
  }
}

// ============================================================================
// BALA PERDIDA: CAOS — Dungeon Horde Survival Contracts & Metadata
// ============================================================================

export type DungeonBiome = "ancient_catacombs" | "magma_foundry";
export type BiomeSelection = DungeonBiome | "random";

// Backward-compatible aliases
export type MapTheme = DungeonBiome;
export type MapSelection = BiomeSelection;

export type OperatorClass = "assault" | "recon" | "chemist" | "engineer";

export type WeaponRarity =
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "legendary"
  | "fused";

export type WeaponId =
  | "tactical_pistol"
  | "laser_katana"
  | "plasma_smg"
  | "combat_shotgun"
  | "heavy_rifle"
  | "piercing_sniper"
  | "hammer_seismic"
  | "crystal_shotgun"
  | "chain_lightning"
  | "rocket_launcher"
  | "black_hole_gun"
  | "flamethrower"
  | "double_eagle"
  | "bayonet_saber"
  | "glacial_mortar"
  | "singular_storm";

export type EnemyRank =
  | "normal"
  | "elite_haste"
  | "elite_shielder"
  | "elite_summoner"
  | "boss";

export type EnemyType =
  | "goblin_dagger"
  | "cultist_mage"
  | "skeleton_archer"
  | "slime_splitter"
  | "armored_golem"
  | "kamikaze_imp"
  | "miniboss_warden"
  | "boss_abyss_architect";

export type DungeonPropKind =
  | "stone_pillar"
  | "ancient_urn"
  | "wooden_crate"
  | "iron_chest"
  | "mimic_chest"
  | "gunpowder_barrel"
  | "spike_trap"
  | "blood_altar"
  | "weapon_forge"
  | "torch_brazier";

export type WavePhase =
  | "preparing"
  | "combat"
  | "boss_intro"
  | "intermission"
  | "victory_loop";

export type WaveEvent =
  | "normal"
  | "blackout"
  | "meteor_shower"
  | "speed_frenzy"
  | "golden_wave";

export type PerkId =
  | "ricochet"
  | "extra_projectile"
  | "vampire"
  | "shock_shield"
  | "orbital_drone"
  | "incendiary_rounds"
  | "energy_magnet"
  | "vitality_boost";

export interface MetaUpgrades {
  maxHpLevel: number;
  maxShieldLevel: number;
  shieldRegenLevel: number;
  starterWeaponLevel: number;
  roboPetUnlocked: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  color: string;
  operatorClass: OperatorClass;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  energy: number;
  maxEnergy: 200;
  gold: number;
  kills: number;
  alive: boolean;
  isDowned: boolean;
  weaponSlots: [WeaponId, WeaponId | null];
  activeSlot: 0 | 1;
  weaponLevel: number; // 1 to 5 (+20% base weapon damage per level above 1)
  activeBuffs: string[];
  reviveProgress: number;
  abilityCooldownMs: number;
  dashCooldownMs: number;
  perks: PerkId[];
  hasRoboPet: boolean;
  abilityActiveMs?: number;
  invulnerableMs?: number;
}

export interface EnemyState {
  id: string;
  type: EnemyType;
  rank: EnemyRank;
  phase: number; // 1 or 2 for bosses
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  isBoss: boolean;
  telegraphType?: "circle" | "line" | "ring";
  telegraphX?: number;
  telegraphY?: number;
  telegraphRadius?: number;
  telegraphAngle?: number;
  isMini?: boolean;
  isMimic?: boolean;
  burningMs?: number;
  slowedMs?: number;
}

export interface SpawnPortalState {
  id: string;
  x: number;
  y: number;
  activeSpawn: boolean;
}

export interface DungeonPropState {
  id: string;
  kind: DungeonPropKind;
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  hp: number;
  maxHp: number;
  destructible: boolean;
  used?: boolean;
  active?: boolean;
  costGold?: number;
}

export interface RoomZoneState {
  id: string;
  name: string;
  x: number; // Top-left X
  y: number; // Top-left Y
  width: number;
  height: number;
  unlocked: boolean;
}

export interface LootDropState {
  id: string;
  kind: "gold" | "energy" | "health" | "weapon";
  weaponId?: WeaponId;
  x: number;
  y: number;
  value: number;
  spawnedWave?: number;
}

export interface TurretState {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  angle: number;
  ttlMs: number;
  isPet?: boolean;
}

export interface BulletState {
  id: string;
  ownerId: string;
  isEnemy: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  weaponId?: WeaponId;
  isMeleeSlash?: boolean;
  isBlackHole?: boolean;
  isFlame?: boolean;
  isCrit?: boolean;
  isIncendiary?: boolean;
  isAcidFlask?: boolean;
  isMagicOrb?: boolean;
  color?: number;
}

export interface HazardZoneState {
  id: string;
  kind: "meteor_telegraph" | "acid_pool" | "abyss_blast";
  x: number;
  y: number;
  radius: number;
  ttlMs: number;
  maxTtlMs: number;
  ownerId?: string;
}

export interface HealingStationState {
  x: number;
  y: number;
  healCost: number;
  chestCost: number;
  chestOpened: boolean;
}

export type RoomStatus =
  | "waiting"
  | "wave_active"
  | "wave_intermission"
  | "game_over";

export interface ChaosRoomState {
  roomCode: string;
  status: RoomStatus;
  mapWidth: number;
  mapHeight: number;
  biome: DungeonBiome;
  wave: number;
  wavePhase: WavePhase;
  waveEvent: WaveEvent;
  bossActive: boolean;
  intermissionTimerMs: number;
  enemiesRemaining: number;
  zones: RoomZoneState[];
  props: DungeonPropState[];
  portals: SpawnPortalState[];
  enemies: Record<string, EnemyState>;
  players: Record<string, PlayerState>;
  bullets: BulletState[];
  turrets: TurretState[];
  lootDrops: LootDropState[];
  hazards?: HazardZoneState[];
  healingStation?: HealingStationState | null;
}

// ============================================================================
// Network Payloads & Events
// ============================================================================

export interface JoinRoomOptions {
  name: string;
  color: string;
  operatorClass: OperatorClass;
  biome?: BiomeSelection;
  roomCode?: string;
  metaUpgrades: MetaUpgrades;
}

export interface PlayerInputPayload {
  moveX: number;
  moveY: number;
  angle: number;
  shooting: boolean;
}

export type ServerVfxEvent =
  | {
      kind: "damage";
      x: number;
      y: number;
      amount: number;
      isCrit?: boolean;
      isPlayerDamage?: boolean;
      isHeal?: boolean;
    }
  | {
      kind: "melee_slash";
      x: number;
      y: number;
      angle: number;
      radius: number;
      arcRad: number;
      color: number;
    }
  | {
      kind: "chain_lightning";
      points: Array<{ x: number; y: number }>;
      color: number;
    }
  | {
      kind: "explosion";
      x: number;
      y: number;
      radius: number;
      color: number;
    }
  | {
      kind: "shock_ring";
      x: number;
      y: number;
      radius: number;
      color: number;
    }
  | {
      kind: "forge_sparks";
      x: number;
      y: number;
    }
  | {
      kind: "toast";
      text: string;
      tone?: "amber" | "emerald" | "red" | "cyan" | "purple";
    };

export interface GameOverPayload {
  waveReached: number;
  totalKills: number;
  creditsEarned: number;
  players: Array<{
    id: string;
    name: string;
    operatorClass: OperatorClass;
    kills: number;
    gold: number;
  }>;
}

// ============================================================================
// Shared Dungeon Dimensions & Multi-Room Architectural Blueprint (2400 x 1800)
// ============================================================================

export const DUNGEON_WIDTH = 2400;
export const DUNGEON_HEIGHT = 1800;
// Keep aliases for smooth imports
export const ARENA_WIDTH = DUNGEON_WIDTH;
export const ARENA_HEIGHT = DUNGEON_HEIGHT;

export const MAX_PLAYERS = 4;
export const MAX_PLAYER_ENERGY = 200 as const;

export interface DungeonRect {
  x: number; // Top-left X
  y: number; // Top-left Y
  width: number;
  height: number;
}

export const DUNGEON_CORRIDORS: DungeonRect[] = [
  // North Corridor (Sanctuary -> Boss Sanctum)
  { x: 1090, y: 440, width: 220, height: 180 },
  // South Corridor (Sanctuary -> Treasure Crypt)
  { x: 1090, y: 1180, width: 220, height: 180 },
  // West Corridor (Ritual Chamber -> Sanctuary)
  { x: 620, y: 790, width: 200, height: 220 },
  // East Corridor (Sanctuary -> Armory)
  { x: 1580, y: 790, width: 200, height: 220 },
];

// Exact complementary solid wall blocks partitioning 2400x1800 around all 5 rooms & 4 corridors
export const DUNGEON_WALL_BLOCKS: DungeonRect[] = [
  // Outer perimeter borders
  { x: 0, y: 0, width: 2400, height: 80 },
  { x: 0, y: 1720, width: 2400, height: 80 },
  { x: 0, y: 620, width: 80, height: 560 },
  { x: 2320, y: 620, width: 80, height: 560 },
  // North-West & North-East Abyss flanks around North Boss Sanctum
  { x: 0, y: 80, width: 800, height: 360 },
  { x: 1600, y: 80, width: 800, height: 360 },
  // Upper Corridor Neck Walls (y: 440..620)
  { x: 0, y: 440, width: 1090, height: 180 },
  { x: 1310, y: 440, width: 1090, height: 180 },
  // West Corridor Side Walls (x: 620..820)
  { x: 620, y: 620, width: 200, height: 170 },
  { x: 620, y: 1010, width: 200, height: 170 },
  // East Corridor Side Walls (x: 1580..1780)
  { x: 1580, y: 620, width: 200, height: 170 },
  { x: 1580, y: 1010, width: 200, height: 170 },
  // Lower Corridor Neck Walls (y: 1180..1360)
  { x: 0, y: 1180, width: 1090, height: 180 },
  { x: 1310, y: 1180, width: 1090, height: 180 },
  // South-West & South-East Abyss flanks around South Treasure Crypt
  { x: 0, y: 1360, width: 840, height: 360 },
  { x: 1560, y: 1360, width: 840, height: 360 },
];

// ============================================================================
// Catalog Metadata (Weapons, Fusions, Classes, Perks, Boss Names)
// ============================================================================

export const ENEMY_DISPLAY_NAMES: Record<EnemyType, string> = {
  goblin_dagger: "SHADOW GOBLIN",
  cultist_mage: "ABYSS CULTIST",
  skeleton_archer: "BONE ARCHER",
  slime_splitter: "ACID SLIME",
  armored_golem: "OBSIDIAN GOLEM",
  kamikaze_imp: "HELLFIRE IMP",
  miniboss_warden: "EL GUARDIÁN DE HIERRO",
  boss_abyss_architect: "ARQUITECTO DEL ABISMO",
};

export const TACTICAL_COLORS: Array<{ id: string; label: string; hex: string }> = [
  { id: "amber", label: "AMBER", hex: "#F59E0B" },
  { id: "cyan", label: "CYAN", hex: "#06B6D4" },
  { id: "emerald", label: "EMERALD", hex: "#10B981" },
  { id: "crimson", label: "CRIMSON", hex: "#EF4444" },
  { id: "violet", label: "VIOLET", hex: "#8B5CF6" },
  { id: "cobalt", label: "COBALT", hex: "#3B82F6" },
];

export interface WeaponDisplayMeta {
  id: WeaponId;
  name: string;
  rarity: WeaponRarity;
  energyCost: number;
  isMelee: boolean;
  damage: number;
  cooldownMs: number;
  description: string;
}

export const WEAPON_META: Record<WeaponId, WeaponDisplayMeta> = {
  tactical_pistol: {
    id: "tactical_pistol",
    name: "TACTICAL PISTOL",
    rarity: "common",
    energyCost: 0,
    isMelee: false,
    damage: 19,
    cooldownMs: 225,
    description: "Zero-energy sidearm. Reliable semi-auto dungeon rounds.",
  },
  laser_katana: {
    id: "laser_katana",
    name: "LASER KATANA",
    rarity: "uncommon",
    energyCost: 0,
    isMelee: true,
    damage: 44,
    cooldownMs: 300,
    description: "0-energy wide plasma slash. Destroys enemy projectiles.",
  },
  plasma_smg: {
    id: "plasma_smg",
    name: "PLASMA SMG",
    rarity: "common",
    energyCost: 2,
    isMelee: false,
    damage: 15,
    cooldownMs: 115,
    description: "High-cadence superheated plasma submachine gun.",
  },
  combat_shotgun: {
    id: "combat_shotgun",
    name: "COMBAT SHOTGUN",
    rarity: "uncommon",
    energyCost: 5,
    isMelee: false,
    damage: 14,
    cooldownMs: 550,
    description: "6-pellet close-quarters buckshot spread.",
  },
  heavy_rifle: {
    id: "heavy_rifle",
    name: "HEAVY RIFLE",
    rarity: "rare",
    energyCost: 4,
    isMelee: false,
    damage: 35,
    cooldownMs: 235,
    description: "High-caliber tungsten rounds with piercing velocity.",
  },
  piercing_sniper: {
    id: "piercing_sniper",
    name: "PIERCING SNIPER",
    rarity: "rare",
    energyCost: 9,
    isMelee: false,
    damage: 92,
    cooldownMs: 750,
    description: "Railgun slug that pierces through entire corridor lines.",
  },
  hammer_seismic: {
    id: "hammer_seismic",
    name: "SEISMIC HAMMER",
    rarity: "rare",
    energyCost: 0,
    isMelee: true,
    damage: 78,
    cooldownMs: 610,
    description: "0-energy shockwave slam. Obliterates nearby enemy bullets.",
  },
  crystal_shotgun: {
    id: "crystal_shotgun",
    name: "CRYSTAL SHOTGUN",
    rarity: "epic",
    energyCost: 7,
    isMelee: false,
    damage: 19,
    cooldownMs: 520,
    description: "Fires 7 cryo-crystal shards that ricochet off dungeon walls.",
  },
  chain_lightning: {
    id: "chain_lightning",
    name: "CHAIN LIGHTNING",
    rarity: "epic",
    energyCost: 8,
    isMelee: false,
    damage: 46,
    cooldownMs: 410,
    description: "Discharges high-voltage arcs jumping across 4 hostiles.",
  },
  rocket_launcher: {
    id: "rocket_launcher",
    name: "ROCKET LAUNCHER",
    rarity: "epic",
    energyCost: 14,
    isMelee: false,
    damage: 112,
    cooldownMs: 850,
    description: "Explosive warhead with incendiary blast radius.",
  },
  black_hole_gun: {
    id: "black_hole_gun",
    name: "BLACK HOLE CANNON",
    rarity: "legendary",
    energyCost: 20,
    isMelee: false,
    damage: 30,
    cooldownMs: 1220,
    description: "Gravitational singularity orb that pulls & crushes hordes.",
  },
  flamethrower: {
    id: "flamethrower",
    name: "FLAMETHROWER",
    rarity: "rare",
    energyCost: 2,
    isMelee: false,
    damage: 12,
    cooldownMs: 85,
    description: "Stream of napalm fire. Detonates Chemist acid clouds.",
  },
  double_eagle: {
    id: "double_eagle",
    name: "DOUBLE EAGLE",
    rarity: "fused",
    energyCost: 3,
    isMelee: false,
    damage: 34,
    cooldownMs: 145,
    description: "FUSED: Twin golden magnums firing high-impact dual volleys.",
  },
  bayonet_saber: {
    id: "bayonet_saber",
    name: "BAYONET SABER",
    rarity: "fused",
    energyCost: 0,
    isMelee: true,
    damage: 68,
    cooldownMs: 280,
    description: "FUSED: 0-energy saber slash + piercing wave. Cuts bullets.",
  },
  glacial_mortar: {
    id: "glacial_mortar",
    name: "GLACIAL MORTAR",
    rarity: "fused",
    energyCost: 12,
    isMelee: false,
    damage: 98,
    cooldownMs: 680,
    description: "FUSED: Cryo-explosive shell bursting into ricochet shards.",
  },
  singular_storm: {
    id: "singular_storm",
    name: "SINGULAR STORM",
    rarity: "fused",
    energyCost: 16,
    isMelee: false,
    damage: 42,
    cooldownMs: 960,
    description: "FUSED: Storm singularity pulling foes while arcing lightning.",
  },
};

export const RARITY_COLORS: Record<
  WeaponRarity,
  { hex: string; label: string; borderClass: string; textClass: string; bgClass: string }
> = {
  common: {
    hex: "#94A3B8",
    label: "COMMON",
    borderClass: "border-slate-500",
    textClass: "text-slate-300",
    bgClass: "bg-slate-800/80",
  },
  uncommon: {
    hex: "#10B981",
    label: "UNCOMMON",
    borderClass: "border-emerald-500",
    textClass: "text-emerald-400",
    bgClass: "bg-emerald-950/50",
  },
  rare: {
    hex: "#3B82F6",
    label: "RARE",
    borderClass: "border-blue-500",
    textClass: "text-blue-400",
    bgClass: "bg-blue-950/50",
  },
  epic: {
    hex: "#A855F7",
    label: "EPIC",
    borderClass: "border-purple-500",
    textClass: "text-purple-400",
    bgClass: "bg-purple-950/50",
  },
  legendary: {
    hex: "#F59E0B",
    label: "LEGENDARY",
    borderClass: "border-amber-500",
    textClass: "text-amber-400",
    bgClass: "bg-amber-950/50",
  },
  fused: {
    hex: "#F43F5E",
    label: "FUSED",
    borderClass: "border-rose-500",
    textClass: "text-rose-400",
    bgClass: "bg-rose-950/60",
  },
};

export interface FusionRecipe {
  ingredients: [WeaponId, WeaponId];
  result: WeaponId;
}

export const FUSION_RECIPES: FusionRecipe[] = [
  { ingredients: ["tactical_pistol", "plasma_smg"], result: "double_eagle" },
  { ingredients: ["tactical_pistol", "heavy_rifle"], result: "double_eagle" },
  { ingredients: ["tactical_pistol", "combat_shotgun"], result: "double_eagle" },
  { ingredients: ["plasma_smg", "heavy_rifle"], result: "double_eagle" },
  { ingredients: ["laser_katana", "heavy_rifle"], result: "bayonet_saber" },
  { ingredients: ["laser_katana", "combat_shotgun"], result: "bayonet_saber" },
  { ingredients: ["laser_katana", "piercing_sniper"], result: "bayonet_saber" },
  { ingredients: ["laser_katana", "plasma_smg"], result: "bayonet_saber" },
  { ingredients: ["crystal_shotgun", "rocket_launcher"], result: "glacial_mortar" },
  { ingredients: ["hammer_seismic", "crystal_shotgun"], result: "glacial_mortar" },
  { ingredients: ["hammer_seismic", "rocket_launcher"], result: "glacial_mortar" },
  { ingredients: ["combat_shotgun", "rocket_launcher"], result: "glacial_mortar" },
  { ingredients: ["black_hole_gun", "chain_lightning"], result: "singular_storm" },
  { ingredients: ["flamethrower", "chain_lightning"], result: "singular_storm" },
  { ingredients: ["black_hole_gun", "piercing_sniper"], result: "singular_storm" },
  { ingredients: ["black_hole_gun", "flamethrower"], result: "singular_storm" },
];

export function findWeaponFusion(
  slotA: WeaponId | null | undefined,
  slotB: WeaponId | null | undefined
): WeaponId | null {
  if (!slotA || !slotB) return null;
  for (const recipe of FUSION_RECIPES) {
    const [a, b] = recipe.ingredients;
    if ((slotA === a && slotB === b) || (slotA === b && slotB === a)) {
      return recipe.result;
    }
  }
  return null;
}

export interface OperatorClassMeta {
  id: OperatorClass;
  code: string;
  name: string;
  skillName: string;
  cooldownSec: number;
  summary: string;
}

export const OPERATOR_CLASS_META: Record<OperatorClass, OperatorClassMeta> = {
  assault: {
    id: "assault",
    code: "OP-01",
    name: "ASSAULT",
    skillName: "DUAL OVERDRIVE",
    cooldownSec: 12,
    summary: "Duplicates active weapon volley for 5s with boosted cadence.",
  },
  recon: {
    id: "recon",
    code: "OP-02",
    name: "RECON",
    skillName: "PHANTOM CRIT",
    cooldownSec: 10,
    summary: "Extended phase dash + 100% guaranteed critical strikes for 3s.",
  },
  chemist: {
    id: "chemist",
    code: "OP-03",
    name: "CHEMIST",
    skillName: "VOLATILE ACID",
    cooldownSec: 9,
    summary: "Throws corrosive acid cloud that explodes if hit by fire.",
  },
  engineer: {
    id: "engineer",
    code: "OP-04",
    name: "ENGINEER",
    skillName: "SENTINEL TURRET",
    cooldownSec: 14,
    summary: "Deploys an autonomous plasma sentry turret for 15s.",
  },
};

export interface PerkMeta {
  id: PerkId;
  title: string;
  tag: string;
  description: string;
  accentHex: string;
}

export const PERK_META: Record<PerkId, PerkMeta> = {
  ricochet: {
    id: "ricochet",
    title: "BALLISTIC RICOCHET",
    tag: "BALLISTICS",
    description: "Projectiles bounce off dungeon walls and pillars for a second strike.",
    accentHex: "#38BDF8",
  },
  extra_projectile: {
    id: "extra_projectile",
    title: "SPLIT CHAMBER",
    tag: "FIREPOWER",
    description: "Every ranged attack fires +1 additional projectile per volley.",
    accentHex: "#F59E0B",
  },
  vampire: {
    id: "vampire",
    title: "SIPHON NANITES",
    tag: "SURVIVAL",
    description: "Eliminating hostiles restores +4 HP immediately (+25 on Bosses).",
    accentHex: "#F43F5E",
  },
  shock_shield: {
    id: "shock_shield",
    title: "CAPACITOR NOVA",
    tag: "DEFENSE",
    description: "Shield depletion releases an EMP shockwave damaging nearby foes.",
    accentHex: "#60A5FA",
  },
  orbital_drone: {
    id: "orbital_drone",
    title: "ORBITAL BLADE DRONE",
    tag: "TECH",
    description: "Autonomous plasma satellite orbits you and slices close enemies.",
    accentHex: "#A855F7",
  },
  incendiary_rounds: {
    id: "incendiary_rounds",
    title: "THERMITE ROUNDS",
    tag: "ELEMENTAL",
    description: "Shots ignite enemies over time and detonate Chemist acid pools.",
    accentHex: "#FB923C",
  },
  energy_magnet: {
    id: "energy_magnet",
    title: "FLUX MAGNETIZER",
    tag: "UTILITY",
    description: "2x loot pickup radius and +35% bonus Energy & Gold recovery.",
    accentHex: "#10B981",
  },
  vitality_boost: {
    id: "vitality_boost",
    title: "TITAN PLATING",
    tag: "ARMOR",
    description: "Grants +35 Max HP (with instant heal) and +20 Max Shield.",
    accentHex: "#FBBF24",
  },
};

export const DEFAULT_META_UPGRADES: MetaUpgrades = {
  maxHpLevel: 0,
  maxShieldLevel: 0,
  shieldRegenLevel: 0,
  starterWeaponLevel: 0,
  roboPetUnlocked: false,
};

import {
  FUSION_RECIPES,
  WEAPON_META,
  WeaponId,
  WeaponRarity,
  findWeaponFusion,
} from "../types";

export interface ServerWeaponSpec {
  id: WeaponId;
  name: string;
  rarity: WeaponRarity;
  energyCost: number;
  cooldownMs: number;
  damage: number;
  isMelee: boolean;
  // Ranged properties
  projectiles: number;
  spreadRad: number;
  bulletSpeed: number;
  bulletRadius: number;
  ttlMs: number;
  pierce: number;
  bounces: number;
  explosionRadius: number;
  isFlame?: boolean;
  isBlackHole?: boolean;
  isChainLightning?: boolean;
  chainTargets?: number;
  chainRange?: number;
  spawnsShardsOnBoom?: number;
  slowOnHitMs?: number;
  incendiary?: boolean;
  color: number;
  // Melee properties
  meleeRadius?: number;
  meleeArcRad?: number;
  firesWaveProjectile?: boolean;
}

export const WEAPON_CATALOG: Record<WeaponId, ServerWeaponSpec> = {
  tactical_pistol: {
    id: "tactical_pistol",
    name: WEAPON_META.tactical_pistol.name,
    rarity: "common",
    energyCost: 0,
    cooldownMs: 230,
    damage: 19,
    isMelee: false,
    projectiles: 1,
    spreadRad: 0.04,
    bulletSpeed: 760,
    bulletRadius: 5,
    ttlMs: 1350,
    pierce: 0,
    bounces: 0,
    explosionRadius: 0,
    color: 0xfbbf24,
  },
  laser_katana: {
    id: "laser_katana",
    name: WEAPON_META.laser_katana.name,
    rarity: "uncommon",
    energyCost: 0,
    cooldownMs: 300,
    damage: 44,
    isMelee: true,
    projectiles: 1,
    spreadRad: 0,
    bulletSpeed: 0,
    bulletRadius: 0,
    ttlMs: 140,
    pierce: 99,
    bounces: 0,
    explosionRadius: 0,
    meleeRadius: 96,
    meleeArcRad: Math.PI * 0.85,
    color: 0x38bdf8,
  },
  plasma_smg: {
    id: "plasma_smg",
    name: WEAPON_META.plasma_smg.name,
    rarity: "common",
    energyCost: 2,
    cooldownMs: 115,
    damage: 15,
    isMelee: false,
    projectiles: 1,
    spreadRad: 0.12,
    bulletSpeed: 800,
    bulletRadius: 4.5,
    ttlMs: 1150,
    pierce: 0,
    bounces: 0,
    explosionRadius: 0,
    color: 0x22d3ee,
  },
  combat_shotgun: {
    id: "combat_shotgun",
    name: WEAPON_META.combat_shotgun.name,
    rarity: "uncommon",
    energyCost: 5,
    cooldownMs: 560,
    damage: 14,
    isMelee: false,
    projectiles: 6,
    spreadRad: 0.42,
    bulletSpeed: 690,
    bulletRadius: 4.5,
    ttlMs: 720,
    pierce: 0,
    bounces: 0,
    explosionRadius: 0,
    color: 0xf59e0b,
  },
  heavy_rifle: {
    id: "heavy_rifle",
    name: WEAPON_META.heavy_rifle.name,
    rarity: "rare",
    energyCost: 4,
    cooldownMs: 235,
    damage: 35,
    isMelee: false,
    projectiles: 1,
    spreadRad: 0.03,
    bulletSpeed: 920,
    bulletRadius: 5.5,
    ttlMs: 1400,
    pierce: 1,
    bounces: 0,
    explosionRadius: 0,
    color: 0x60a5fa,
  },
  piercing_sniper: {
    id: "piercing_sniper",
    name: WEAPON_META.piercing_sniper.name,
    rarity: "rare",
    energyCost: 9,
    cooldownMs: 760,
    damage: 92,
    isMelee: false,
    projectiles: 1,
    spreadRad: 0.005,
    bulletSpeed: 1220,
    bulletRadius: 6,
    ttlMs: 1500,
    pierce: 6,
    bounces: 0,
    explosionRadius: 0,
    color: 0xa78bfa,
  },
  hammer_seismic: {
    id: "hammer_seismic",
    name: WEAPON_META.hammer_seismic.name,
    rarity: "rare",
    energyCost: 0,
    cooldownMs: 620,
    damage: 78,
    isMelee: true,
    projectiles: 1,
    spreadRad: 0,
    bulletSpeed: 0,
    bulletRadius: 0,
    ttlMs: 180,
    pierce: 99,
    bounces: 0,
    explosionRadius: 0,
    meleeRadius: 118,
    meleeArcRad: Math.PI * 1.45,
    slowOnHitMs: 1200,
    color: 0xf59e0b,
  },
  crystal_shotgun: {
    id: "crystal_shotgun",
    name: WEAPON_META.crystal_shotgun.name,
    rarity: "epic",
    energyCost: 7,
    cooldownMs: 520,
    damage: 19,
    isMelee: false,
    projectiles: 7,
    spreadRad: 0.48,
    bulletSpeed: 720,
    bulletRadius: 5,
    ttlMs: 1050,
    pierce: 0,
    bounces: 1,
    explosionRadius: 0,
    slowOnHitMs: 1500,
    color: 0x67e8f9,
  },
  chain_lightning: {
    id: "chain_lightning",
    name: WEAPON_META.chain_lightning.name,
    rarity: "epic",
    energyCost: 8,
    cooldownMs: 410,
    damage: 45,
    isMelee: false,
    projectiles: 1,
    spreadRad: 0,
    bulletSpeed: 980,
    bulletRadius: 6,
    ttlMs: 900,
    pierce: 0,
    bounces: 0,
    explosionRadius: 0,
    isChainLightning: true,
    chainTargets: 4,
    chainRange: 210,
    color: 0xc084fc,
  },
  rocket_launcher: {
    id: "rocket_launcher",
    name: WEAPON_META.rocket_launcher.name,
    rarity: "epic",
    energyCost: 14,
    cooldownMs: 860,
    damage: 110,
    isMelee: false,
    projectiles: 1,
    spreadRad: 0.02,
    bulletSpeed: 620,
    bulletRadius: 8,
    ttlMs: 1600,
    pierce: 0,
    bounces: 0,
    explosionRadius: 115,
    incendiary: true,
    color: 0xf97316,
  },
  black_hole_gun: {
    id: "black_hole_gun",
    name: WEAPON_META.black_hole_gun.name,
    rarity: "legendary",
    energyCost: 20,
    cooldownMs: 1250,
    damage: 28,
    isMelee: false,
    projectiles: 1,
    spreadRad: 0,
    bulletSpeed: 240,
    bulletRadius: 18,
    ttlMs: 2600,
    pierce: 99,
    bounces: 0,
    explosionRadius: 130,
    isBlackHole: true,
    color: 0x9333ea,
  },
  flamethrower: {
    id: "flamethrower",
    name: WEAPON_META.flamethrower.name,
    rarity: "rare",
    energyCost: 2,
    cooldownMs: 85,
    damage: 12,
    isMelee: false,
    projectiles: 2,
    spreadRad: 0.34,
    bulletSpeed: 440,
    bulletRadius: 8,
    ttlMs: 480,
    pierce: 2,
    bounces: 0,
    explosionRadius: 0,
    isFlame: true,
    incendiary: true,
    color: 0xfb923c,
  },

  // ==========================================================================
  // 4 FUSED WEAPONS
  // ==========================================================================
  double_eagle: {
    id: "double_eagle",
    name: WEAPON_META.double_eagle.name,
    rarity: "fused",
    energyCost: 3,
    cooldownMs: 145,
    damage: 33,
    isMelee: false,
    projectiles: 2,
    spreadRad: 0.08,
    bulletSpeed: 960,
    bulletRadius: 5.5,
    ttlMs: 1400,
    pierce: 1,
    bounces: 0,
    explosionRadius: 0,
    color: 0xfbbf24,
  },
  bayonet_saber: {
    id: "bayonet_saber",
    name: WEAPON_META.bayonet_saber.name,
    rarity: "fused",
    energyCost: 0,
    cooldownMs: 280,
    damage: 66,
    isMelee: true,
    projectiles: 1,
    spreadRad: 0,
    bulletSpeed: 880,
    bulletRadius: 9,
    ttlMs: 900,
    pierce: 3,
    bounces: 0,
    explosionRadius: 0,
    meleeRadius: 108,
    meleeArcRad: Math.PI * 0.95,
    firesWaveProjectile: true,
    color: 0xf43f5e,
  },
  glacial_mortar: {
    id: "glacial_mortar",
    name: WEAPON_META.glacial_mortar.name,
    rarity: "fused",
    energyCost: 12,
    cooldownMs: 680,
    damage: 98,
    isMelee: false,
    projectiles: 1,
    spreadRad: 0.02,
    bulletSpeed: 660,
    bulletRadius: 9,
    ttlMs: 1500,
    pierce: 0,
    bounces: 0,
    explosionRadius: 120,
    spawnsShardsOnBoom: 8,
    slowOnHitMs: 2200,
    color: 0x38bdf8,
  },
  singular_storm: {
    id: "singular_storm",
    name: WEAPON_META.singular_storm.name,
    rarity: "fused",
    energyCost: 16,
    cooldownMs: 960,
    damage: 38,
    isMelee: false,
    projectiles: 1,
    spreadRad: 0,
    bulletSpeed: 260,
    bulletRadius: 21,
    ttlMs: 2800,
    pierce: 99,
    bounces: 0,
    explosionRadius: 145,
    isBlackHole: true,
    isChainLightning: true,
    chainTargets: 4,
    chainRange: 220,
    color: 0xe879f9,
  },
};

export const BASE_DROPPABLE_WEAPONS: WeaponId[] = [
  "laser_katana",
  "plasma_smg",
  "combat_shotgun",
  "heavy_rifle",
  "piercing_sniper",
  "hammer_seismic",
  "crystal_shotgun",
  "chain_lightning",
  "rocket_launcher",
  "black_hole_gun",
  "flamethrower",
];

export function rollWeaponDrop(wave: number, eliteBonus = false): WeaponId {
  const weights: Array<{ id: WeaponId; w: number }> = [
    { id: "plasma_smg", w: eliteBonus ? 4 : 18 },
    { id: "laser_katana", w: eliteBonus ? 10 : 16 },
    { id: "combat_shotgun", w: eliteBonus ? 8 : 16 },
    { id: "heavy_rifle", w: 14 + wave * 1.2 },
    { id: "flamethrower", w: 12 + wave * 1.1 },
    { id: "piercing_sniper", w: 10 + wave * 1.1 },
    { id: "hammer_seismic", w: 10 + wave * 1.0 },
    { id: "crystal_shotgun", w: (eliteBonus ? 16 : 6) + wave * 1.4 },
    { id: "chain_lightning", w: (eliteBonus ? 16 : 6) + wave * 1.4 },
    { id: "rocket_launcher", w: (eliteBonus ? 15 : 5) + wave * 1.3 },
    { id: "black_hole_gun", w: (eliteBonus ? 12 : 2) + Math.max(0, wave - 2) * 1.2 },
  ];

  const total = weights.reduce((acc, item) => acc + item.w, 0);
  let r = Math.random() * total;
  for (const item of weights) {
    r -= item.w;
    if (r <= 0) return item.id;
  }
  return "heavy_rifle";
}

export function rollChestWeaponDrop(guaranteedEpicOrLegendary = false): WeaponId {
  const pool: Array<{ id: WeaponId; w: number }> = guaranteedEpicOrLegendary
    ? [
        { id: "crystal_shotgun", w: 26 },
        { id: "chain_lightning", w: 26 },
        { id: "rocket_launcher", w: 26 },
        { id: "black_hole_gun", w: 22 },
      ]
    : [
        { id: "heavy_rifle", w: 20 },
        { id: "piercing_sniper", w: 18 },
        { id: "hammer_seismic", w: 16 },
        { id: "flamethrower", w: 16 },
        { id: "crystal_shotgun", w: 10 },
        { id: "chain_lightning", w: 10 },
        { id: "rocket_launcher", w: 7 },
        { id: "black_hole_gun", w: 3 },
      ];

  const total = pool.reduce((s, i) => s + i.w, 0);
  let r = Math.random() * total;
  for (const item of pool) {
    r -= item.w;
    if (r <= 0) return item.id;
  }
  return "crystal_shotgun";
}

export function getStarterWeaponByLevel(level: number): WeaponId {
  if (level >= 3) return "heavy_rifle";
  if (level === 2) return "combat_shotgun";
  if (level === 1) return "plasma_smg";
  return "tactical_pistol";
}

export { FUSION_RECIPES, findWeaponFusion };

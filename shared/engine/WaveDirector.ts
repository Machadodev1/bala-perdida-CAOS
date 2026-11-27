import {
  EnemyRank,
  EnemyType,
  PERK_META,
  PerkId,
  WaveEvent,
} from "../types";

export interface EnemySpec {
  type: EnemyType;
  baseHp: number;
  speed: number;
  radius: number;
  contactDamage: number;
  goldDrop: number;
  isBoss: boolean;
  rangedCooldownMs?: number;
  rangedDamage?: number;
  rangedSpeed?: number;
  rangedProjectiles?: number;
  rangedSpread?: number;
  splitsOnDeath?: boolean;
  explodesOnDeath?: boolean;
  explosionRadius?: number;
  explosionDamage?: number;
}

export const ENEMY_SPECS: Record<EnemyType, EnemySpec> = {
  goblin_dagger: {
    type: "goblin_dagger",
    baseHp: 46,
    speed: 162,
    radius: 15,
    contactDamage: 14,
    goldDrop: 6,
    isBoss: false,
  },
  skeleton_archer: {
    type: "skeleton_archer",
    baseHp: 52,
    speed: 102,
    radius: 16,
    contactDamage: 11,
    goldDrop: 8,
    isBoss: false,
    rangedCooldownMs: 1950,
    rangedDamage: 15,
    rangedSpeed: 420,
    rangedProjectiles: 1,
    rangedSpread: 0.05,
  },
  slime_splitter: {
    type: "slime_splitter",
    baseHp: 68,
    speed: 112,
    radius: 19,
    contactDamage: 14,
    goldDrop: 7,
    isBoss: false,
    splitsOnDeath: true,
  },
  cultist_mage: {
    type: "cultist_mage",
    baseHp: 78,
    speed: 92,
    radius: 18,
    contactDamage: 13,
    goldDrop: 11,
    isBoss: false,
    rangedCooldownMs: 2450,
    rangedDamage: 16,
    rangedSpeed: 295,
    rangedProjectiles: 6,
    rangedSpread: Math.PI * 2, // Full 360-degree magic ring!
  },
  armored_golem: {
    type: "armored_golem",
    baseHp: 245,
    speed: 78,
    radius: 27,
    contactDamage: 28,
    goldDrop: 18,
    isBoss: false,
  },
  kamikaze_imp: {
    type: "kamikaze_imp",
    baseHp: 48,
    speed: 192,
    radius: 15,
    contactDamage: 26,
    goldDrop: 10,
    isBoss: false,
    explodesOnDeath: true,
    explosionRadius: 105,
    explosionDamage: 34,
  },
  miniboss_warden: {
    type: "miniboss_warden",
    baseHp: 1850,
    speed: 104,
    radius: 38,
    contactDamage: 32,
    goldDrop: 120,
    isBoss: true,
    rangedCooldownMs: 2500,
    rangedDamage: 19,
    rangedSpeed: 360,
    rangedProjectiles: 8,
    rangedSpread: Math.PI * 2,
  },
  boss_abyss_architect: {
    type: "boss_abyss_architect",
    baseHp: 3400,
    speed: 88,
    radius: 46,
    contactDamage: 38,
    goldDrop: 250,
    isBoss: true,
    rangedCooldownMs: 1600,
    rangedDamage: 20,
    rangedSpeed: 340,
    rangedProjectiles: 10,
    rangedSpread: Math.PI * 2,
  },
};

export interface SpawnEntry {
  type: EnemyType;
  rank: EnemyRank;
}

export interface ScheduledPortalBatch {
  portalIndex: number;
  entries: SpawnEntry[];
  warnAtMs: number;
  spawnAtMs: number;
  warned: boolean;
  spawned: boolean;
}

export interface WavePlan {
  batches: ScheduledPortalBatch[];
  sanctuaryBoss?: SpawnEntry;
  totalEnemies: number;
  waveEvent: WaveEvent;
}

export class WaveDirector {
  public static buildWavePlan(
    wave: number,
    playerCount: number,
    portalCount: number
  ): WavePlan {
    const clampedPlayers = Math.max(1, Math.min(4, playerCount));
    const playerMult = 1 + (clampedPlayers - 1) * 0.45;

    const entries: SpawnEntry[] = [];
    let sanctuaryBoss: SpawnEntry | undefined;

    // Special atmospheric wave events on non-boss waves
    let waveEvent: WaveEvent = "normal";
    if (wave % 5 !== 0 && wave >= 3 && wave % 3 === 0) {
      const pool: WaveEvent[] = ["blackout", "meteor_shower", "speed_frenzy"];
      waveEvent = pool[(Math.floor(wave / 3) - 1) % pool.length];
    }

    if (wave <= 2) {
      // WAVES 1–2: Basic dungeon scouting hordes
      const count = Math.round((8 + wave * 3) * playerMult);
      for (let i = 0; i < count; i++) {
        const r = Math.random();
        const type: EnemyType =
          r < 0.42
            ? "goblin_dagger"
            : r < 0.74
            ? "skeleton_archer"
            : "slime_splitter";
        entries.push({ type, rank: "normal" });
      }
    } else if (wave <= 4) {
      // WAVES 3–4: Cultist mages + first Elite Haste & Elite Shielders
      const count = Math.round((11 + wave * 3) * playerMult);
      for (let i = 0; i < count; i++) {
        const r = Math.random();
        const type: EnemyType =
          r < 0.28
            ? "cultist_mage"
            : r < 0.54
            ? "goblin_dagger"
            : r < 0.78
            ? "skeleton_archer"
            : "slime_splitter";

        let rank: EnemyRank = "normal";
        if (i % 5 === 0) {
          rank = Math.random() < 0.5 ? "elite_haste" : "elite_shielder";
        }
        entries.push({ type, rank });
      }
    } else if (wave === 5) {
      // WAVE 5: MINI-BOSS — THE IRON WARDEN in Central Sanctuary + escorts
      sanctuaryBoss = { type: "miniboss_warden", rank: "boss" };
      const escortCount = Math.round(10 * playerMult);
      for (let i = 0; i < escortCount; i++) {
        const type: EnemyType =
          i % 3 === 0
            ? "cultist_mage"
            : i % 2 === 0
            ? "skeleton_archer"
            : "goblin_dagger";
        const rank: EnemyRank = i === 0 ? "elite_shielder" : "normal";
        entries.push({ type, rank });
      }
    } else if (wave >= 6 && wave <= 9) {
      // WAVES 6–9: Dense hordes with Armored Golems, Kamikaze Imps & Elite Summoners!
      const count = Math.round((14 + (wave - 5) * 3.8) * playerMult);
      for (let i = 0; i < count; i++) {
        const r = Math.random();
        let type: EnemyType;
        if (r < 0.18) type = "armored_golem";
        else if (r < 0.38) type = "kamikaze_imp";
        else if (r < 0.58) type = "cultist_mage";
        else if (r < 0.78) type = "slime_splitter";
        else type = "skeleton_archer";

        let rank: EnemyRank = "normal";
        if (i % 6 === 0) {
          rank = "elite_summoner";
        } else if (i % 4 === 0) {
          rank = Math.random() < 0.5 ? "elite_haste" : "elite_shielder";
        }
        entries.push({ type, rank });
      }
    } else if (wave === 10) {
      // WAVE 10: FINAL BOSS — ARCHITECT OF THE ABYSS (2 Phases!)
      sanctuaryBoss = { type: "boss_abyss_architect", rank: "boss" };
      const acolytes = Math.round(8 * playerMult);
      for (let i = 0; i < acolytes; i++) {
        entries.push({
          type: i % 2 === 0 ? "cultist_mage" : "skeleton_archer",
          rank: i === 0 ? "elite_shielder" : "normal",
        });
      }
    } else {
      // WAVE 11+: INFINITE VICTORY LOOP (Exponential escalation!)
      if (wave % 10 === 0) {
        sanctuaryBoss = { type: "boss_abyss_architect", rank: "boss" };
      } else if (wave % 5 === 0) {
        sanctuaryBoss = { type: "miniboss_warden", rank: "boss" };
      }

      const count = Math.round((22 + (wave - 10) * 4) * playerMult);
      const pool: EnemyType[] = [
        "goblin_dagger",
        "cultist_mage",
        "skeleton_archer",
        "slime_splitter",
        "armored_golem",
        "kamikaze_imp",
      ];
      for (let i = 0; i < count; i++) {
        const type = pool[Math.floor(Math.random() * pool.length)];
        let rank: EnemyRank = "normal";
        const er = Math.random();
        if (er < 0.14) rank = "elite_summoner";
        else if (er < 0.28) rank = "elite_shielder";
        else if (er < 0.42) rank = "elite_haste";
        entries.push({ type, rank });
      }
    }

    // Group portal entries into staggered batches across the 6 Runic Portals
    const batches: ScheduledPortalBatch[] = [];
    const batchSize = Math.max(2, Math.min(5, Math.ceil(entries.length / 6)));
    let cursor = 0;
    let batchIdx = 0;

    while (cursor < entries.length) {
      const slice = entries.slice(cursor, cursor + batchSize);
      cursor += batchSize;
      const portalIndex = (batchIdx + Math.floor(Math.random() * 2)) % portalCount;
      const warnAtMs = 400 + batchIdx * 2000;
      const spawnAtMs = warnAtMs + 1500; // 1.5s runic portal warning

      batches.push({
        portalIndex,
        entries: slice,
        warnAtMs,
        spawnAtMs,
        warned: false,
        spawned: false,
      });
      batchIdx++;
    }

    return {
      batches,
      sanctuaryBoss,
      totalEnemies: entries.length + (sanctuaryBoss ? 1 : 0),
      waveEvent,
    };
  }

  public static computeScaledEnemyHp(
    type: EnemyType,
    rank: EnemyRank,
    wave: number,
    playerCount: number,
    isMini = false
  ): number {
    const spec = ENEMY_SPECS[type];
    const linearMult = 1 + Math.min(wave - 1, 9) * 0.16;
    const loopExpMult = wave > 10 ? Math.pow(1.22, wave - 10) : 1;
    const playerMult = spec.isBoss
      ? 1 + (Math.max(1, playerCount) - 1) * 0.55
      : 1 + (Math.max(1, playerCount) - 1) * 0.32;

    let rankMult = 1;
    if (rank === "elite_haste") rankMult = 1.55;
    else if (rank === "elite_shielder") rankMult = 1.75;
    else if (rank === "elite_summoner") rankMult = 1.85;

    const miniMult = isMini ? 0.42 : 1;
    return Math.max(
      12,
      Math.round(spec.baseHp * linearMult * loopExpMult * playerMult * rankMult * miniMult)
    );
  }

  public static rollPerkChoices(ownedPerks: PerkId[], count = 3): PerkId[] {
    const allPerks = Object.keys(PERK_META) as PerkId[];
    const nonStackable = new Set<PerkId>([
      "ricochet",
      "shock_shield",
      "orbital_drone",
      "incendiary_rounds",
      "energy_magnet",
    ]);

    const pool = allPerks.filter(
      (p) => !nonStackable.has(p) || !ownedPerks.includes(p)
    );
    const source = pool.length >= count ? [...pool] : [...allPerks];

    for (let i = source.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [source[i], source[j]] = [source[j], source[i]];
    }

    return source.slice(0, count);
  }
}

import {
  DungeonBiome,
  DungeonPropKind,
  DungeonPropState,
  RoomZoneState,
  SpawnPortalState,
} from "../types";

export interface GeneratedDungeon {
  biome: DungeonBiome;
  zones: RoomZoneState[];
  props: DungeonPropState[];
  portals: SpawnPortalState[];
  playerSpawns: Array<{ x: number; y: number }>;
}

let propSeq = 1;
function makeProp(
  kind: DungeonPropKind,
  x: number,
  y: number,
  overrides: Partial<DungeonPropState> = {}
): DungeonPropState {
  const id = `prop_${kind}_${propSeq++}`;
  switch (kind) {
    case "stone_pillar":
      return {
        id,
        kind,
        x,
        y,
        width: 68,
        height: 68,
        radius: 34,
        hp: 500,
        maxHp: 500,
        destructible: false,
        ...overrides,
      };
    case "ancient_urn":
      return {
        id,
        kind,
        x,
        y,
        width: 30,
        height: 30,
        radius: 15,
        hp: 22,
        maxHp: 22,
        destructible: true,
        ...overrides,
      };
    case "wooden_crate":
      return {
        id,
        kind,
        x,
        y,
        width: 42,
        height: 42,
        radius: 21,
        hp: 34,
        maxHp: 34,
        destructible: true,
        ...overrides,
      };
    case "iron_chest":
      return {
        id,
        kind,
        x,
        y,
        width: 48,
        height: 36,
        radius: 24,
        hp: 9999,
        maxHp: 9999,
        destructible: false,
        used: false,
        costGold: 35,
        ...overrides,
      };
    case "mimic_chest":
      return {
        id,
        kind,
        x,
        y,
        width: 48,
        height: 36,
        radius: 24,
        hp: 100,
        maxHp: 100,
        destructible: false,
        used: false,
        costGold: 35,
        ...overrides,
      };
    case "gunpowder_barrel":
      return {
        id,
        kind,
        x,
        y,
        width: 36,
        height: 36,
        radius: 18,
        hp: 28,
        maxHp: 28,
        destructible: true,
        ...overrides,
      };
    case "spike_trap":
      return {
        id,
        kind,
        x,
        y,
        width: 78,
        height: 78,
        radius: 39,
        hp: 9999,
        maxHp: 9999,
        destructible: false,
        active: false,
        ...overrides,
      };
    case "blood_altar":
      return {
        id,
        kind,
        x,
        y,
        width: 64,
        height: 64,
        radius: 32,
        hp: 9999,
        maxHp: 9999,
        destructible: false,
        used: false,
        ...overrides,
      };
    case "weapon_forge":
      return {
        id,
        kind,
        x,
        y,
        width: 72,
        height: 54,
        radius: 34,
        hp: 9999,
        maxHp: 9999,
        destructible: false,
        used: false,
        costGold: 50,
        ...overrides,
      };
    case "torch_brazier":
      return {
        id,
        kind,
        x,
        y,
        width: 26,
        height: 26,
        radius: 13,
        hp: 9999,
        maxHp: 9999,
        destructible: false,
        active: true,
        ...overrides,
      };
  }
}

export class DungeonGenerator {
  public static generate(biome: DungeonBiome): GeneratedDungeon {
    propSeq = 1;

    // 5 Interconnected Chambers across 2400x1800
    const zones: RoomZoneState[] = [
      {
        id: "zone_sanctuary",
        name: "SALÓN DEL SANTUARIO",
        x: 820,
        y: 620,
        width: 760,
        height: 560,
        unlocked: true,
      },
      {
        id: "zone_north_boss",
        name: "CÁMARA DEL JEFE",
        x: 800,
        y: 80,
        width: 800,
        height: 360,
        unlocked: true,
      },
      {
        id: "zone_east_armory",
        name: "ARMERÍA DE FORJA",
        x: 1780,
        y: 620,
        width: 540,
        height: 560,
        unlocked: true,
      },
      {
        id: "zone_west_ritual",
        name: "CÁMARA RITUAL",
        x: 80,
        y: 620,
        width: 540,
        height: 560,
        unlocked: true,
      },
      {
        id: "zone_south_crypt",
        name: "CRIPTA DE TESOROS",
        x: 840,
        y: 1360,
        width: 720,
        height: 360,
        unlocked: true,
      },
    ];

    // 6 Strategic Runic Invasion Portals surrounding the squad from all wings
    const portals: SpawnPortalState[] = [
      { id: "portal_nw", x: 950, y: 175, activeSpawn: false },
      { id: "portal_ne", x: 1450, y: 175, activeSpawn: false },
      { id: "portal_east", x: 2210, y: 900, activeSpawn: false },
      { id: "portal_west", x: 190, y: 900, activeSpawn: false },
      { id: "portal_sw", x: 980, y: 1620, activeSpawn: false },
      { id: "portal_se", x: 1420, y: 1620, activeSpawn: false },
    ];

    const playerSpawns = [
      { x: 1140, y: 860 },
      { x: 1260, y: 860 },
      { x: 1140, y: 945 },
      { x: 1260, y: 945 },
    ];

    const props: DungeonPropState[] = [
      // ======================================================================
      // CENTRAL SANCTUARY HALL (4 Carved Stone Pillars + Torches + Urns)
      // ======================================================================
      makeProp("stone_pillar", 990, 750),
      makeProp("stone_pillar", 1410, 750),
      makeProp("stone_pillar", 990, 1050),
      makeProp("stone_pillar", 1410, 1050),

      // Sanctuary Archway Torches
      makeProp("torch_brazier", 1055, 650),
      makeProp("torch_brazier", 1345, 650),
      makeProp("torch_brazier", 1055, 1150),
      makeProp("torch_brazier", 1345, 1150),
      makeProp("torch_brazier", 850, 755),
      makeProp("torch_brazier", 850, 1045),
      makeProp("torch_brazier", 1550, 755),
      makeProp("torch_brazier", 1550, 1045),

      // Breakable Sanctuary Urns & Crates
      makeProp("ancient_urn", 875, 675),
      makeProp("ancient_urn", 910, 668),
      makeProp("ancient_urn", 1525, 675),
      makeProp("wooden_crate", 880, 1125),
      makeProp("wooden_crate", 1520, 1125),
      makeProp("gunpowder_barrel", 1345, 735),
      makeProp("gunpowder_barrel", 1055, 1065),

      // ======================================================================
      // 4 CONNECTING CORRIDORS (Cyclic Spike Traps)
      // ======================================================================
      makeProp("spike_trap", 1200, 530),
      makeProp("spike_trap", 1200, 1270),
      makeProp("spike_trap", 720, 900),
      makeProp("spike_trap", 1680, 900),

      // ======================================================================
      // NORTH WING — BOSS SANCTUM
      // ======================================================================
      makeProp("stone_pillar", 980, 310),
      makeProp("stone_pillar", 1420, 310),
      makeProp("torch_brazier", 855, 130),
      makeProp("torch_brazier", 1545, 130),
      makeProp("torch_brazier", 1095, 410),
      makeProp("torch_brazier", 1305, 410),
      makeProp("gunpowder_barrel", 870, 360),
      makeProp("gunpowder_barrel", 1530, 360),
      makeProp("ancient_urn", 1165, 135),
      makeProp("ancient_urn", 1235, 135),

      // ======================================================================
      // EAST WING — WEAPON FORGE ARMORY
      // ======================================================================
      makeProp("weapon_forge", 2040, 820, { costGold: 50 }),
      makeProp("torch_brazier", 1835, 675),
      makeProp("torch_brazier", 2265, 675),
      makeProp("torch_brazier", 1835, 1125),
      makeProp("torch_brazier", 2265, 1125),
      makeProp("wooden_crate", 1860, 720),
      makeProp("wooden_crate", 1910, 720),
      makeProp("wooden_crate", 2060, 1090),
      makeProp("gunpowder_barrel", 2180, 740),
      makeProp("gunpowder_barrel", 2180, 1060),
      makeProp("ancient_urn", 2265, 780),
      makeProp("ancient_urn", 2265, 1020),

      // ======================================================================
      // WEST WING — BLOOD ALTAR RITUAL CHAMBER
      // ======================================================================
      makeProp("blood_altar", 350, 900),
      makeProp("stone_pillar", 260, 735),
      makeProp("stone_pillar", 260, 1065),
      makeProp("torch_brazier", 135, 675),
      makeProp("torch_brazier", 565, 675),
      makeProp("torch_brazier", 135, 1125),
      makeProp("torch_brazier", 565, 1125),
      makeProp("ancient_urn", 470, 700),
      makeProp("ancient_urn", 510, 710),
      makeProp("ancient_urn", 475, 1095),
      makeProp("gunpowder_barrel", 495, 1040),

      // ======================================================================
      // SOUTH WING — TREASURE CRYPT (Iron Chests + Disguised Mimic Chest!)
      // ======================================================================
      makeProp("iron_chest", 1045, 1525, { costGold: 35 }),
      makeProp("mimic_chest", 1200, 1565, { costGold: 35 }),
      makeProp("iron_chest", 1355, 1525, { costGold: 35 }),
      makeProp("torch_brazier", 895, 1415),
      makeProp("torch_brazier", 1505, 1415),
      makeProp("torch_brazier", 895, 1665),
      makeProp("torch_brazier", 1505, 1665),
      makeProp("wooden_crate", 915, 1520),
      makeProp("wooden_crate", 1485, 1520),
      makeProp("ancient_urn", 1120, 1665),
      makeProp("ancient_urn", 1280, 1665),
    ];

    // Extra Magma Foundry gunpowder barrels for explosive tactical play
    if (biome === "magma_foundry") {
      props.push(
        makeProp("gunpowder_barrel", 1200, 700),
        makeProp("gunpowder_barrel", 1920, 1060),
        makeProp("gunpowder_barrel", 360, 720)
      );
    }

    return {
      biome,
      zones,
      props,
      portals,
      playerSpawns,
    };
  }

  public static replenishIntermissionProps(
    props: DungeonPropState[],
    wave: number
  ): DungeonPropState[] {
    const additions: DungeonPropState[] = [];
    const breakableCount = props.filter(
      (p) => p.kind === "ancient_urn" || p.kind === "wooden_crate"
    ).length;

    if (breakableCount < 8) {
      additions.push(
        makeProp("ancient_urn", 885, 680),
        makeProp("wooden_crate", 1515, 1120),
        makeProp("ancient_urn", 1875, 1085),
        makeProp("ancient_urn", 485, 705)
      );
    }

    // Refresh Blood Altar every 2 waves and restock one South Crypt chest every 3 waves
    for (const p of props) {
      if (p.kind === "blood_altar" && wave % 2 === 0) {
        p.used = false;
      }
      if (p.kind === "iron_chest" && wave % 3 === 0 && p.used) {
        p.used = false;
      }
    }

    return additions;
  }
}

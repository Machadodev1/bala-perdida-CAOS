import {
  BiomeSelection,
  DEFAULT_META_UPGRADES,
  MetaUpgrades,
  OperatorClass,
  TACTICAL_COLORS,
} from "../../../shared/types";

const STORAGE_KEY = "bala_perdida_caos_profile_v2";

export interface StoredPlayerProfile {
  name: string;
  color: string;
  operatorClass: OperatorClass;
  biomeSelection: BiomeSelection;
  credits: number;
  metaUpgrades: MetaUpgrades;
}

export interface UpgradeConfigItem {
  key: keyof MetaUpgrades;
  title: string;
  subtitle: string;
  maxLevel: number;
  isBoolean?: boolean;
  getCost: (currentLevel: number) => number;
}

export const ARMORY_UPGRADES: UpgradeConfigItem[] = [
  {
    key: "maxHpLevel",
    title: "REINFORCED CHASSIS",
    subtitle: "+20 Base HP per tier",
    maxLevel: 5,
    getCost: (lv) => 45 + lv * 35,
  },
  {
    key: "maxShieldLevel",
    title: "AEGIS CAPACITOR",
    subtitle: "+15 Base Shield per tier",
    maxLevel: 5,
    getCost: (lv) => 45 + lv * 35,
  },
  {
    key: "shieldRegenLevel",
    title: "RAPID RECHARGE COIL",
    subtitle: "Faster Shield delay & regen",
    maxLevel: 5,
    getCost: (lv) => 50 + lv * 40,
  },
  {
    key: "starterWeaponLevel",
    title: "STARTER ARSENAL",
    subtitle: "Upgrades initial weapon +8% DMG",
    maxLevel: 3,
    getCost: (lv) => 75 + lv * 65,
  },
  {
    key: "roboPetUnlocked",
    title: "ROBO-PET DRONE",
    subtitle: "Autonomous dungeon companion",
    maxLevel: 1,
    isBoolean: true,
    getCost: () => 140,
  },
];

const DEFAULT_PROFILE: StoredPlayerProfile = {
  name: "VANGUARD",
  color: TACTICAL_COLORS[0].hex,
  operatorClass: "assault",
  biomeSelection: "ancient_catacombs",
  credits: 160,
  metaUpgrades: { ...DEFAULT_META_UPGRADES },
};

function sanitizeBiome(val: unknown): BiomeSelection {
  if (
    val === "ancient_catacombs" ||
    val === "magma_foundry" ||
    val === "random"
  ) {
    return val;
  }
  return "ancient_catacombs";
}

export function loadStoredProfile(): StoredPlayerProfile {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem("bala_perdida_caos_profile_v1");
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw) as Partial<StoredPlayerProfile>;
    return {
      name:
        typeof parsed.name === "string" && parsed.name.trim().length > 0
          ? parsed.name.slice(0, 16)
          : DEFAULT_PROFILE.name,
      color:
        typeof parsed.color === "string"
          ? parsed.color
          : DEFAULT_PROFILE.color,
      operatorClass: parsed.operatorClass || DEFAULT_PROFILE.operatorClass,
      biomeSelection: sanitizeBiome(parsed.biomeSelection),
      credits:
        typeof parsed.credits === "number" && Number.isFinite(parsed.credits)
          ? Math.max(0, Math.floor(parsed.credits))
          : DEFAULT_PROFILE.credits,
      metaUpgrades: {
        ...DEFAULT_META_UPGRADES,
        ...(parsed.metaUpgrades || {}),
      },
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveStoredProfile(profile: StoredPlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore quota errors
  }
}

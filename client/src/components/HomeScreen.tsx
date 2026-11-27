import React, { useMemo, useState } from "react";
import {
  BiomeSelection,
  OPERATOR_CLASS_META,
  OperatorClass,
  TACTICAL_COLORS,
  WEAPON_META,
  WeaponId,
} from "../../../shared/types";
import { soundManager } from "../audio/SoundManager";
import {
  ARMORY_UPGRADES,
  StoredPlayerProfile,
  UpgradeConfigItem,
} from "../storage/metaStorage";

interface HomeScreenProps {
  profile: StoredPlayerProfile;
  onUpdateProfile: (next: StoredPlayerProfile) => void;
  onDeployCreate: () => Promise<void>;
  onJoinCode: (code: string) => Promise<void>;
  connecting: boolean;
  errorMsg: string | null;
}

function getStarterWeaponId(level: number): WeaponId {
  if (level >= 3) return "heavy_rifle";
  if (level === 2) return "combat_shotgun";
  if (level === 1) return "plasma_smg";
  return "tactical_pistol";
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  profile,
  onUpdateProfile,
  onDeployCreate,
  onJoinCode,
  connecting,
  errorMsg,
}) => {
  const [joinCode, setJoinCode] = useState("");
  const [visorAngleDeg, setVisorAngleDeg] = useState(-18);
  const [muted, setMuted] = useState(() => soundManager.isMuted());

  const starterWeaponId = useMemo(
    () => getStarterWeaponId(profile.metaUpgrades.starterWeaponLevel),
    [profile.metaUpgrades.starterWeaponLevel]
  );
  const starterWeapon = WEAPON_META[starterWeaponId];

  const baseHpPreview = 100 + profile.metaUpgrades.maxHpLevel * 20;
  const baseShieldPreview = 50 + profile.metaUpgrades.maxShieldLevel * 15;

  const handleVisorMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rad = Math.atan2(e.clientY - cy, e.clientX - cx);
    setVisorAngleDeg((rad * 180) / Math.PI);
  };

  const handleBuyUpgrade = (item: UpgradeConfigItem) => {
    soundManager.init();
    const currentRaw = profile.metaUpgrades[item.key];
    const currentLevel =
      typeof currentRaw === "boolean" ? (currentRaw ? 1 : 0) : currentRaw;
    if (currentLevel >= item.maxLevel) return;

    const cost = item.getCost(currentLevel);
    if (profile.credits < cost) return;

    soundManager.play("pickup", 10);
    const nextUpgrades = { ...profile.metaUpgrades };
    if (item.isBoolean) {
      nextUpgrades.roboPetUnlocked = true;
    } else {
      (nextUpgrades[item.key] as number) = currentLevel + 1;
    }

    onUpdateProfile({
      ...profile,
      credits: profile.credits - cost,
      metaUpgrades: nextUpgrades,
    });
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || connecting) return;
    soundManager.init();
    soundManager.play("ability", 10);
    void onJoinCode(joinCode.trim().toUpperCase());
  };

  const handleDeployClick = () => {
    if (connecting) return;
    soundManager.init();
    soundManager.play("wave", 10);
    void onDeployCreate();
  };

  return (
    <div className="min-h-screen w-screen overflow-y-auto tactical-grid-bg text-slate-100 flex flex-col justify-between">
      {/* TOP COMMAND BAR */}
      <header className="w-full border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md px-5 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-lg bg-slate-900 border border-amber-500/50 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.18)]">
              <svg
                viewBox="0 0 40 40"
                className="w-7 h-7 text-amber-500"
                fill="none"
              >
                <circle
                  cx="20"
                  cy="20"
                  r="13"
                  stroke="currentColor"
                  strokeWidth="2.2"
                />
                <circle cx="20" cy="20" r="4" fill="currentColor" />
                <line
                  x1="20"
                  y1="2"
                  x2="20"
                  y2="10"
                  stroke="currentColor"
                  strokeWidth="2.2"
                />
                <line
                  x1="20"
                  y1="30"
                  x2="20"
                  y2="38"
                  stroke="currentColor"
                  strokeWidth="2.2"
                />
                <line
                  x1="2"
                  y1="20"
                  x2="10"
                  y2="20"
                  stroke="currentColor"
                  strokeWidth="2.2"
                />
                <line
                  x1="30"
                  y1="20"
                  x2="38"
                  y2="20"
                  stroke="currentColor"
                  strokeWidth="2.2"
                />
              </svg>
            </div>

            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-tactical text-2xl sm:text-3xl font-bold tracking-wider leading-none">
                  <span className="text-white">BALA PERDIDA:</span>{" "}
                  <span className="text-amber-500">CAOS</span>
                </h1>
                <span className="px-2 py-0.5 text-[10px] font-tactical font-bold tracking-widest uppercase rounded bg-amber-500/15 text-amber-400 border border-amber-500/40">
                  DUNGEON HORDE SURVIVAL
                </span>
              </div>
              <p className="text-xs text-slate-400 tracking-wide mt-0.5">
                MULTI-ROOM 2400×1800 CO-OP CRAWLER // FORGES • MIMICS • PHASED BOSSES
              </p>
            </div>
          </div>

          {/* Credits / Gems & Audio Controls */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5 bg-slate-900/95 border border-amber-500/40 rounded-lg px-3.5 py-2 shadow-inner">
              <div className="w-5 h-5 rounded-sm rotate-45 bg-amber-500 flex items-center justify-center shadow-[0_0_10px_rgba(245,158,11,0.6)]">
                <div className="w-2 h-2 bg-slate-950" />
              </div>
              <div className="leading-tight ml-1">
                <div className="text-[10px] font-tactical uppercase tracking-widest text-slate-400">
                  CREDITS / GEMS
                </div>
                <div className="font-tactical text-lg font-bold text-amber-400 tabular-nums">
                  {profile.credits.toLocaleString()} CR
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMuted(soundManager.toggleMute())}
              className="px-3 py-2.5 rounded-lg bg-slate-900/95 border border-slate-700/80 hover:border-amber-500/60 text-xs font-tactical font-semibold tracking-wider text-slate-300 transition"
              title="Toggle Tactical Audio"
            >
              {muted ? "SFX: OFF" : "SFX: ON"}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN TWO-COLUMN COMMAND DECK */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col justify-center">
        {errorMsg && (
          <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-950/80 border border-red-500/60 text-red-200 text-sm font-tactical tracking-wide flex items-center justify-between">
            <span>⚠ {errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* LEFT PANEL: // OPERATOR & LOADOUT */}
          <section className="lg:col-span-7 bg-slate-900/95 border border-slate-700/80 rounded-xl p-5 shadow-2xl flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h2 className="font-tactical text-sm font-bold tracking-widest text-amber-400 uppercase">
                // OPERATOR &amp; LOADOUT
              </h2>
              <span className="text-[11px] font-tactical text-slate-400 tracking-wider">
                HP {baseHpPreview} • SHIELD {baseShieldPreview} • EN 200
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div
                onMouseMove={handleVisorMouseMove}
                className="sm:col-span-5 visor-grid-bg border border-slate-700/90 rounded-lg p-3 relative overflow-hidden h-48 flex flex-col justify-between cursor-crosshair"
              >
                <div className="flex items-center justify-between text-[10px] font-tactical tracking-widest text-slate-400 z-10">
                  <span>TOP-DOWN VISOR</span>
                  <span className="text-amber-400">LIVE AIM</span>
                </div>

                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <svg viewBox="-90 -90 180 180" className="w-40 h-40">
                    <circle
                      cx="0"
                      cy="0"
                      r="66"
                      fill="none"
                      stroke="rgba(148,163,184,0.16)"
                      strokeDasharray="4 4"
                    />
                    <circle
                      cx="0"
                      cy="0"
                      r="42"
                      fill="none"
                      stroke="rgba(245,158,11,0.22)"
                    />

                    {profile.metaUpgrades.roboPetUnlocked && (
                      <g transform="translate(-44, -38)">
                        <circle
                          cx="0"
                          cy="0"
                          r="10"
                          fill="#0f172a"
                          stroke="#38bdf8"
                          strokeWidth="2"
                        />
                        <circle cx="0" cy="0" r="4" fill="#38bdf8" />
                        <line
                          x1="6"
                          y1="0"
                          x2="14"
                          y2="0"
                          stroke="#38bdf8"
                          strokeWidth="2.5"
                        />
                      </g>
                    )}

                    <g transform={`rotate(${visorAngleDeg})`}>
                      <line
                        x1="24"
                        y1="0"
                        x2="78"
                        y2="0"
                        stroke="rgba(245,158,11,0.35)"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                      />

                      <rect
                        x="16"
                        y="-4.5"
                        width={starterWeaponId === "heavy_rifle" ? "30" : "24"}
                        height="9"
                        rx="2"
                        fill="#334155"
                        stroke="#94a3b8"
                        strokeWidth="1.5"
                      />
                      <rect
                        x="32"
                        y="-2.2"
                        width="10"
                        height="4.4"
                        fill="#f59e0b"
                      />

                      <circle
                        cx="17"
                        cy="-12"
                        r="6.5"
                        fill={profile.color}
                        stroke="#020617"
                        strokeWidth="2.2"
                      />
                      <circle
                        cx="22"
                        cy="8"
                        r="6.5"
                        fill={profile.color}
                        stroke="#020617"
                        strokeWidth="2.2"
                      />

                      <circle
                        cx="0"
                        cy="0"
                        r="21"
                        fill={profile.color}
                        stroke="#020617"
                        strokeWidth="3.5"
                      />
                      <path
                        d="M 5 -13 A 15 15 0 0 1 5 13 L 13 9 A 12 12 0 0 0 13 -9 Z"
                        fill="#0f172a"
                      />
                      <path
                        d="M 8 -8 A 10 10 0 0 1 8 8"
                        stroke="#38bdf8"
                        strokeWidth="2.2"
                        fill="none"
                      />
                    </g>
                  </svg>
                </div>

                <div className="flex items-center justify-between text-[10px] font-tactical text-slate-400 z-10">
                  <span className="truncate text-slate-200 font-semibold">
                    {starterWeapon.name}
                  </span>
                  <span className="text-emerald-400">LV.1 READY</span>
                </div>
              </div>

              <div className="sm:col-span-7 flex flex-col gap-3.5">
                <div>
                  <label className="block text-[11px] font-tactical font-semibold tracking-widest text-slate-400 uppercase mb-1.5">
                    OPERATOR IDENTIFIER
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={profile.name}
                    onChange={(e) =>
                      onUpdateProfile({
                        ...profile,
                        name: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="ENTER CALLSIGN..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950/90 border border-slate-700/80 focus:border-amber-500 focus:outline-none font-tactical text-base font-bold tracking-wider text-white uppercase"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-tactical font-semibold tracking-widest text-slate-400 uppercase">
                      COLOR SPECIFICATION
                    </span>
                    <span className="text-[10px] font-tactical text-slate-400">
                      {
                        TACTICAL_COLORS.find((c) => c.hex === profile.color)
                          ?.label
                      }
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-2">
                    {TACTICAL_COLORS.map((c) => {
                      const active = profile.color === c.hex;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            soundManager.init();
                            soundManager.play("pickup", 15);
                            onUpdateProfile({ ...profile, color: c.hex });
                          }}
                          className={`h-9 rounded-lg border transition flex items-center justify-center ${
                            active
                              ? "border-amber-400 ring-2 ring-amber-500/40 scale-105 bg-slate-950"
                              : "border-slate-700/80 bg-slate-950/70 hover:border-slate-500"
                          }`}
                          title={c.label}
                        >
                          <span
                            className="w-5 h-5 rounded-full border border-black/40"
                            style={{ backgroundColor: c.hex }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-tactical font-semibold tracking-widest text-slate-400 uppercase">
                  OPERATOR CLASS
                </span>
                <span className="text-[10px] font-tactical text-slate-400">
                  SKILL TRIGGER: [RMB / E]
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(Object.keys(OPERATOR_CLASS_META) as OperatorClass[]).map(
                  (clsKey) => {
                    const meta = OPERATOR_CLASS_META[clsKey];
                    const selected = profile.operatorClass === clsKey;
                    return (
                      <button
                        key={clsKey}
                        type="button"
                        onClick={() => {
                          soundManager.init();
                          soundManager.play("pickup", 15);
                          onUpdateProfile({
                            ...profile,
                            operatorClass: clsKey,
                          });
                        }}
                        className={`text-left p-3 rounded-lg border transition relative ${
                          selected
                            ? "bg-amber-500/10 border-amber-500 shadow-[0_0_18px_rgba(245,158,11,0.14)]"
                            : "bg-slate-950/85 border-slate-800 hover:border-slate-600"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-tactical px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                              {meta.code}
                            </span>
                            <span
                              className={`font-tactical font-bold text-sm tracking-wider ${
                                selected ? "text-amber-400" : "text-slate-100"
                              }`}
                            >
                              {meta.name}
                            </span>
                          </div>
                          {selected ? (
                            <span className="px-1.5 py-0.5 text-[10px] font-tactical font-bold rounded bg-amber-500 text-slate-950">
                              ACTIVE
                            </span>
                          ) : (
                            <span className="text-[10px] font-tactical text-slate-500">
                              {meta.cooldownSec}s CD
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-tactical text-cyan-400 tracking-wide mb-0.5">
                          ⚡ {meta.skillName}
                        </div>
                        <p className="text-xs text-slate-400 leading-snug">
                          {meta.summary}
                        </p>
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          </section>

          {/* RIGHT PANEL: // DEPLOYMENT + // ARMORY & BASE UPGRADES */}
          <section className="lg:col-span-5 bg-slate-900/95 border border-slate-700/80 rounded-xl p-5 shadow-2xl flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-3.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <h2 className="font-tactical text-sm font-bold tracking-widest text-amber-400 uppercase">
                  // DEPLOYMENT
                </h2>
                <span className="text-[11px] font-tactical text-emerald-400 tracking-wider">
                  ● 5-CHAMBER DUNGEON (1–4 CO-OP)
                </span>
              </div>

              {/* DUNGEON BIOME SELECTOR */}
              <div>
                <label className="block text-[11px] font-tactical font-semibold tracking-widest text-slate-400 uppercase mb-1.5">
                  DUNGEON BIOME
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: "ancient_catacombs",
                        title: "CATACOMBS",
                        sub: "Crypts & Altars",
                      },
                      {
                        id: "magma_foundry",
                        title: "MAGMA FOUNDRY",
                        sub: "Lava & Forges",
                      },
                      {
                        id: "random",
                        title: "RANDOM",
                        sub: "Mystery Abyss",
                      },
                    ] as Array<{
                      id: BiomeSelection;
                      title: string;
                      sub: string;
                    }>
                  ).map((m) => {
                    const active = profile.biomeSelection === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          soundManager.init();
                          soundManager.play("pickup", 15);
                          onUpdateProfile({
                            ...profile,
                            biomeSelection: m.id,
                          });
                        }}
                        className={`p-2.5 rounded-lg border text-left transition ${
                          active
                            ? "bg-amber-500/15 border-amber-500 text-amber-300"
                            : "bg-slate-950/90 border-slate-800 text-slate-300 hover:border-slate-600"
                        }`}
                      >
                        <div className="font-tactical font-bold text-xs tracking-wide leading-tight">
                          {m.title}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                          {m.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                disabled={connecting}
                onClick={handleDeployClick}
                className="w-full py-3.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 active:translate-y-0.5 disabled:opacity-50 text-slate-950 font-tactical font-bold text-base tracking-wider border-b-4 border-amber-700 shadow-[0_0_25px_rgba(245,158,11,0.3)] transition flex items-center justify-center gap-2"
              >
                <span>
                  {connecting
                    ? "OPENING SANCTUARY PORTAL..."
                    : "▶ DEPLOY SOLO / CREATE ROOM"}
                </span>
              </button>

              <form
                onSubmit={handleJoinSubmit}
                className="bg-slate-950/90 border border-slate-800 rounded-lg p-3 flex items-center justify-between gap-2.5"
              >
                <div className="text-[11px] font-tactical font-semibold tracking-widest text-slate-400 uppercase shrink-0">
                  JOIN WITH CODE
                </div>
                <div className="flex items-center gap-2 flex-1 justify-end">
                  <input
                    type="text"
                    maxLength={4}
                    value={joinCode}
                    onChange={(e) =>
                      setJoinCode(
                        e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()
                      )
                    }
                    placeholder="K8P2"
                    className="w-24 px-2.5 py-1.5 text-center rounded bg-slate-900 border border-slate-700 focus:border-amber-500 focus:outline-none font-tactical font-bold text-sm tracking-[0.25em] text-amber-400 uppercase"
                  />
                  <button
                    type="submit"
                    disabled={connecting || joinCode.trim().length !== 4}
                    className="px-3.5 py-1.5 rounded bg-slate-800 hover:bg-amber-500 hover:text-slate-950 disabled:opacity-40 border border-slate-600 hover:border-amber-600 font-tactical font-bold text-xs tracking-wider text-slate-100 transition"
                  >
                    JOIN →
                  </button>
                </div>
              </form>
            </div>

            {/* // ARMORY & BASE UPGRADES */}
            <div className="border-t border-slate-800 pt-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h3 className="font-tactical text-xs font-bold tracking-widest text-amber-400 uppercase">
                  // ARMORY &amp; BASE UPGRADES
                </h3>
                <span className="text-[10px] font-tactical text-slate-400">
                  PERMANENT PROGRESSION
                </span>
              </div>

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {ARMORY_UPGRADES.map((u) => {
                  const rawVal = profile.metaUpgrades[u.key];
                  const level =
                    typeof rawVal === "boolean" ? (rawVal ? 1 : 0) : rawVal;
                  const isMax = level >= u.maxLevel;
                  const cost = u.getCost(level);
                  const canAfford = !isMax && profile.credits >= cost;

                  return (
                    <div
                      key={u.key}
                      className="flex items-center justify-between gap-2 bg-slate-950/90 border border-slate-800/90 rounded-lg px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-tactical font-bold text-xs text-slate-100 tracking-wide truncate">
                            {u.title}
                          </span>
                          <div className="flex items-center gap-0.5">
                            {Array.from({ length: u.maxLevel }).map((_, i) => (
                              <span
                                key={i}
                                className={`w-2 h-1.5 rounded-xs ${
                                  i < level ? "bg-amber-400" : "bg-slate-700"
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {u.subtitle}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isMax || !canAfford}
                        onClick={() => handleBuyUpgrade(u)}
                        className={`shrink-0 px-2.5 py-1.5 rounded font-tactical font-bold text-[11px] tracking-wider transition ${
                          isMax
                            ? "bg-emerald-950/60 text-emerald-400 border border-emerald-700/50 cursor-default"
                            : canAfford
                            ? "bg-amber-500 hover:bg-amber-400 text-slate-950 border-b-2 border-amber-700"
                            : "bg-slate-900 text-slate-500 border border-slate-800 cursor-not-allowed"
                        }`}
                      >
                        {isMax ? "MAXED" : `${cost} CR`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="w-full border-t border-slate-800/80 bg-slate-950/90 px-5 py-2.5 text-[11px] font-tactical text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <strong className="text-amber-400">[WASD]</strong> EXPLORE DUNGEON
            </span>
            <span>
              <strong className="text-amber-400">[LMB]</strong> FIRE
            </span>
            <span>
              <strong className="text-amber-400">[SPACE]</strong> DASH TRAPS &amp; BULLETS
            </span>
            <span>
              <strong className="text-amber-400">[RMB / E]</strong> CLASS SKILL
            </span>
            <span>
              <strong className="text-amber-400">[F]</strong> CHESTS / FORGE / BLOOD ALTAR
            </span>
            <span>
              <strong className="text-amber-400">[G]</strong> SHARE WEAPON
            </span>
          </div>
          <span className="text-slate-500">
            WAVE 5: IRON WARDEN • WAVE 10: ABYSS ARCHITECT
          </span>
        </div>
      </footer>
    </div>
  );
};

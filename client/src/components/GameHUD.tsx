import React, { useMemo, useState } from "react";
import {
  ChaosRoomState,
  ENEMY_DISPLAY_NAMES,
  GameOverPayload,
  OPERATOR_CLASS_META,
  PERK_META,
  PerkId,
  RARITY_COLORS,
  WEAPON_META,
  WaveEvent,
  findWeaponFusion,
} from "../../../shared/types";
import { soundManager } from "../audio/SoundManager";
import { DungeonMinimap } from "./DungeonMinimap";

export interface HudToast {
  id: number;
  text: string;
  tone: "amber" | "emerald" | "red" | "cyan" | "purple";
}

interface GameHUDProps {
  state: ChaosRoomState;
  localPlayerId: string;
  offeredPerks: PerkId[];
  toasts: HudToast[];
  gameOverSummary: GameOverPayload | null;
  onStartWave: () => void;
  onSelectPerk: (perk: PerkId) => void;
  onFuseWeapons: () => void;
  onSwitchWeapon: (slot: 0 | 1) => void;
  onDash: () => void;
  onAbility: () => void;
  onInteract: () => void;
  onDropWeapon: () => void;
  onRestartRun: () => void;
  onExitToMenu: () => void;
}

const EVENT_BADGE: Record<WaveEvent, { label: string; classes: string }> = {
  normal: {
    label: "DUNGEON CRAWL",
    classes: "bg-slate-800/90 text-slate-300 border-slate-600/80",
  },
  blackout: {
    label: "⚠ DARKNESS // TORCHLIGHT ONLY",
    classes: "bg-purple-950/90 text-purple-300 border-purple-500/80 animate-pulse",
  },
  meteor_shower: {
    label: "☄ FALLING BRIMSTONE",
    classes: "bg-red-950/90 text-red-300 border-red-500/80 animate-pulse",
  },
  speed_frenzy: {
    label: "⚡ FRENZY // +40% SPD & 2X GOLD",
    classes: "bg-amber-950/90 text-amber-300 border-amber-500/80 animate-pulse",
  },
  golden_wave: {
    label: "★ TREASURE VAULT",
    classes: "bg-yellow-950/90 text-yellow-300 border-yellow-400/90 animate-pulse",
  },
};

export const GameHUD: React.FC<GameHUDProps> = ({
  state,
  localPlayerId,
  offeredPerks,
  toasts,
  gameOverSummary,
  onStartWave,
  onSelectPerk,
  onFuseWeapons,
  onSwitchWeapon,
  onDash,
  onAbility,
  onInteract,
  onDropWeapon,
  onRestartRun,
  onExitToMenu,
}) => {
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(() => soundManager.isMuted());

  const me = state.players[localPlayerId];
  const playersList = useMemo(
    () => Object.values(state.players),
    [state.players]
  );

  // Active Boss Entity (Wave 5 Warden or Wave 10 Abyss Architect)
  const activeBoss = useMemo(() => {
    for (const en of Object.values(state.enemies)) {
      if (en.isBoss) return en;
    }
    return null;
  }, [state.enemies]);

  const fusionResult = useMemo(() => {
    if (!me) return null;
    return findWeaponFusion(me.weaponSlots[0], me.weaponSlots[1]);
  }, [me]);

  const contextPrompt = useMemo(() => {
    if (!me || !me.alive || me.isDowned) return null;

    for (const drop of state.lootDrops) {
      if (drop.kind === "weapon" && drop.weaponId) {
        if (Math.hypot(drop.x - me.x, drop.y - me.y) <= 80) {
          return `[F] EQUIPAR ${WEAPON_META[drop.weaponId].name}`;
        }
      }
    }

    for (const prop of state.props) {
      if (Math.hypot(prop.x - me.x, prop.y - me.y) > 98) continue;
      if (
        (prop.kind === "iron_chest" || prop.kind === "mimic_chest") &&
        !prop.used
      ) {
        return `[F] ABRIR COFRE DE HIERRO - ${prop.costGold ?? 35} ORO`;
      }
      if (prop.kind === "weapon_forge" && me.weaponLevel < 5) {
        return `[F] FORJAR ARMA (+20% DAÑO → NV.${me.weaponLevel + 1}) - ${
          prop.costGold ?? 50
        } ORO`;
      }
      if (prop.kind === "blood_altar" && !prop.used) {
        return "[F] ALTAR DE SANGRE - 25 HP (PERK INMEDIATO + 40 ORO)";
      }
    }

    if (state.status === "wave_intermission" && state.healingStation) {
      const st = state.healingStation;
      if (Math.hypot(st.x - me.x, st.y - me.y) <= 105) {
        const needsHeal = me.hp < me.maxHp || me.energy < me.maxEnergy - 20;
        if (needsHeal) {
          return `[F] SANTUARIO CURATIVO - ${st.healCost} ORO`;
        }
        if (!st.chestOpened) {
          return `[F] ABRIR COFRE DEL SANTUARIO - ${st.chestCost} ORO`;
        }
      }
    }

    return null;
  }, [me, state.lootDrops, state.props, state.status, state.healingStation]);

  const handleCopyCode = () => {
    if (!state.roomCode) return;
    void navigator.clipboard?.writeText(state.roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const eventInfo = EVENT_BADGE[state.waveEvent] || EVENT_BADGE.normal;

  return (
    <>
      {/* ATMOSPHERIC DUNGEON SCREEN VIGNETTE */}
      <div
        className="fixed inset-0 pointer-events-none z-10"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, transparent 56%, rgba(2, 6, 23, 0.72) 100%)",
        }}
      />

      <div className="fixed inset-0 pointer-events-none select-none z-20 flex flex-col justify-between p-3.5 sm:p-5">
        {/* TOP ROW: WAVE TELEMETRY + EPIC BOSS HEALTH BAR + MINIMAP & SQUAD */}
        <div className="flex items-start justify-between gap-3">
          {/* TOP-LEFT: WAVE, BIOME, PHASE & HOSTILES */}
          <div className="pointer-events-auto bg-slate-950/90 border border-slate-700/80 rounded-xl px-4 py-2.5 shadow-xl min-w-[230px]">
            <div className="flex items-baseline justify-between gap-4">
              <div className="font-tactical font-bold text-2xl text-white tracking-wider">
                {state.wave > 10 ? "LOOP " : "WAVE "}
                <span className="text-amber-400">
                  {String(Math.max(1, state.wave)).padStart(2, "0")}
                </span>
              </div>
              <div className="font-tactical font-bold text-xs tracking-widest text-rose-400">
                HOSTILES: {state.enemiesRemaining}
              </div>
            </div>

            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-tactical font-bold tracking-widest ${eventInfo.classes}`}
              >
                {state.wavePhase === "victory_loop"
                  ? "∞ INFINITE LOOP"
                  : eventInfo.label}
              </span>
              <span className="text-[10px] font-tactical text-slate-400 uppercase">
                {state.biome === "magma_foundry" ? "MAGMA" : "CATACOMBS"}
              </span>
            </div>
          </div>

          {/* TOP-CENTER: EPIC BOSS HEALTH BAR + LOBBY / INTERMISSION + TOASTS */}
          <div className="flex flex-col items-center gap-2 flex-1 max-w-xl px-2">
            {/* EPIC SEGMENTED BOSS HEALTH BAR */}
            {activeBoss && (
              <div className="w-full bg-slate-950/95 border-2 border-red-500/80 rounded-xl px-4 py-2.5 shadow-[0_0_32px_rgba(239,68,68,0.28)]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-red-600 text-[10px] font-tactical font-bold text-white tracking-widest">
                      {activeBoss.type === "boss_abyss_architect"
                        ? `FASE ${activeBoss.phase}`
                        : "MINI-JEFE"}
                    </span>
                    <span className="font-tactical font-bold text-sm sm:text-base text-amber-300 tracking-wider uppercase">
                      {ENEMY_DISPLAY_NAMES[activeBoss.type]}
                    </span>
                  </div>
                  <span className="font-tactical font-bold text-xs text-rose-300 tabular-nums">
                    {Math.max(0, activeBoss.hp)} / {activeBoss.maxHp}
                  </span>
                </div>

                {/* Boss Shield bar if active */}
                {activeBoss.shieldHp > 0 && (
                  <div className="h-1.5 w-full bg-slate-900 rounded overflow-hidden mb-1">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-100"
                      style={{
                        width: `${Math.min(100, (activeBoss.shieldHp / 200) * 100)}%`,
                      }}
                    />
                  </div>
                )}

                {/* Segmented Boss HP Bar */}
                <div className="relative h-3.5 w-full bg-slate-900 border border-slate-700 rounded overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      activeBoss.phase >= 2
                        ? "bg-gradient-to-r from-fuchsia-600 via-rose-500 to-amber-400"
                        : "bg-gradient-to-r from-red-700 via-red-500 to-amber-500"
                    }`}
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          (activeBoss.hp / Math.max(1, activeBoss.maxHp)) * 100
                        )
                      )}%`,
                    }}
                  />
                  {/* 10% Tactical Segments */}
                  <div className="absolute inset-0 grid grid-cols-10 pointer-events-none">
                    {Array.from({ length: 10 }).map((_, i) => (
                      <div
                        key={i}
                        className="border-r border-slate-950/60 last:border-none"
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {state.status === "waiting" && (
              <div className="pointer-events-auto bg-slate-950/95 border border-amber-500/70 rounded-xl px-5 py-3 shadow-[0_0_30px_rgba(245,158,11,0.2)] flex flex-col items-center gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] font-tactical tracking-widest text-slate-400">
                    SQUAD ROOM CODE:
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="px-2.5 py-0.5 rounded bg-slate-900 border border-amber-500/50 font-tactical font-bold text-base tracking-[0.25em] text-amber-400 hover:bg-slate-800 transition"
                  >
                    {state.roomCode}
                  </button>
                  <span className="text-[10px] font-tactical text-emerald-400">
                    {copied ? "COPIED!" : `(${playersList.length}/4)`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundManager.play("wave", 10);
                    onStartWave();
                  }}
                  className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-tactical font-bold text-sm tracking-wider border-b-4 border-amber-700 transition"
                >
                  ▶ BEGIN DUNGEON WAVE 01 [ENTER]
                </button>
              </div>
            )}

            {state.status === "wave_intermission" && (
              <div className="pointer-events-auto bg-slate-950/95 border border-emerald-500/60 rounded-xl px-5 py-2 shadow-xl flex items-center gap-4">
                <div>
                  <div className="text-[10px] font-tactical tracking-widest text-emerald-400 uppercase">
                    // EXPLORE FORGE, CRYPT &amp; ALTAR
                  </div>
                  <div className="font-tactical font-bold text-base text-white tabular-nums">
                    NEXT WAVE IN {(state.intermissionTimerMs / 1000).toFixed(1)}s
                  </div>
                </div>
                {offeredPerks.length === 0 && (
                  <button
                    type="button"
                    onClick={onStartWave}
                    className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-tactical font-bold text-xs tracking-wider border-b-2 border-emerald-700 transition"
                  >
                    READY →
                  </button>
                )}
              </div>
            )}

            {/* LIVE TACTICAL TOASTS */}
            <div className="flex flex-col items-center gap-1">
              {toasts.map((t) => (
                <div
                  key={t.id}
                  className={`px-3 py-1 rounded bg-slate-950/90 border text-xs font-tactical font-bold tracking-wider shadow-lg ${
                    t.tone === "emerald"
                      ? "border-emerald-500/60 text-emerald-300"
                      : t.tone === "red"
                      ? "border-red-500/60 text-red-300"
                      : t.tone === "cyan"
                      ? "border-cyan-500/60 text-cyan-300"
                      : t.tone === "purple"
                      ? "border-fuchsia-500/70 text-fuchsia-300"
                      : "border-amber-500/60 text-amber-300"
                  }`}
                >
                  {t.text}
                </div>
              ))}
            </div>
          </div>

          {/* TOP-RIGHT: GOLD + CONTROLS + TACTICAL MINIMAP + SQUAD */}
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <div className="flex items-center gap-1.5">
              <div className="bg-slate-950/90 border border-amber-500/50 rounded-xl px-3 py-1.5 flex items-center gap-2 shadow-xl">
                <span className="w-3 h-3 rounded-full bg-amber-400 border border-amber-200 shadow-[0_0_8px_rgba(251,191,36,0.8)]" />
                <div>
                  <div className="text-[8px] font-tactical tracking-widest text-slate-400 leading-none">
                    ORO
                  </div>
                  <div className="font-tactical font-bold text-sm text-amber-400 leading-tight tabular-nums">
                    {me ? me.gold : 0}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyCode}
                className="bg-slate-950/90 border border-slate-700/80 hover:border-amber-500/60 rounded-xl px-2.5 py-1.5 text-left transition"
              >
                <div className="text-[8px] font-tactical tracking-widest text-slate-400 leading-none">
                  CODE
                </div>
                <div className="font-tactical font-bold text-xs text-slate-200 tracking-widest leading-tight">
                  {copied ? "OK" : state.roomCode}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMuted(soundManager.toggleMute())}
                className="bg-slate-950/90 border border-slate-700/80 hover:border-slate-500 rounded-xl px-2 py-2 font-tactical font-bold text-[11px] text-slate-300 transition"
              >
                {muted ? "MUTE" : "SFX"}
              </button>

              <button
                type="button"
                onClick={onExitToMenu}
                className="bg-slate-950/90 border border-red-900/70 hover:border-red-500 rounded-xl px-2 py-2 font-tactical font-bold text-[11px] text-red-400 transition"
              >
                EXIT
              </button>
            </div>

            {/* TACTICAL CORNER MINIMAP */}
            <DungeonMinimap state={state} localPlayerId={localPlayerId} />

            {/* COMPACT SQUAD TELEMETRY */}
            {playersList.length > 1 && (
              <div className="flex flex-col gap-1 w-48">
                {playersList.map((p) => {
                  const hpPct = Math.max(
                    0,
                    Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100)
                  );
                  return (
                    <div
                      key={p.id}
                      className={`bg-slate-950/85 border rounded-lg px-2 py-1 ${
                        p.isDowned
                          ? "border-red-500 animate-pulse"
                          : "border-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-tactical">
                        <span className="font-bold text-slate-100 truncate">
                          {p.name}
                        </span>
                        <span className="text-amber-400">+{p.weaponLevel}</span>
                      </div>
                      <div className="h-1 bg-slate-800 rounded overflow-hidden mt-0.5">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${hpPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM-CENTER COMBAT DOCK */}
        {me && (
          <div className="flex flex-col items-center gap-2">
            {/* CONTEXTUAL PROMPT & WEAPON FUSION */}
            <div className="flex items-center gap-2.5 flex-wrap justify-center">
              {contextPrompt && (
                <button
                  type="button"
                  onClick={onInteract}
                  className="pointer-events-auto px-4 py-1.5 rounded-lg bg-slate-950/95 border border-amber-400 text-amber-300 font-tactical font-bold text-xs tracking-wider shadow-lg"
                >
                  {contextPrompt}
                </button>
              )}

              {fusionResult && (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.play("fuse", 20);
                    onFuseWeapons();
                  }}
                  disabled={
                    state.status !== "wave_intermission" &&
                    state.status !== "waiting"
                  }
                  className={`pointer-events-auto px-4 py-1.5 rounded-lg font-tactical font-bold text-xs tracking-wider border-b-2 shadow-lg transition ${
                    state.status === "wave_intermission" ||
                    state.status === "waiting"
                      ? "bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-700 shadow-[0_0_20px_rgba(245,158,11,0.5)]"
                      : "bg-slate-900/95 text-rose-300 border-rose-500/60 opacity-85"
                  }`}
                >
                  {state.status === "wave_intermission" ||
                  state.status === "waiting"
                    ? `⚡ FUSE WEAPONS → ${WEAPON_META[fusionResult].name}`
                    : `⚡ FUSION READY AT INTERMISSION (${WEAPON_META[fusionResult].name})`}
                </button>
              )}
            </div>

            {/* BUFFS & ACQUIRED PERKS STRIP */}
            {(me.activeBuffs.length > 0 || me.perks.length > 0) && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-3xl">
                {me.activeBuffs.map((buff) => (
                  <span
                    key={buff}
                    className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/60 text-[10px] font-tactical font-bold tracking-wider text-amber-300"
                  >
                    ★ {buff}
                  </span>
                ))}
                {me.perks.map((perkId, idx) => {
                  const pm = PERK_META[perkId];
                  return (
                    <span
                      key={`${perkId}-${idx}`}
                      className="px-2 py-0.5 rounded bg-slate-950/90 border border-slate-700/80 text-[10px] font-tactical font-semibold tracking-wider text-slate-200"
                      style={{ borderColor: `${pm.accentHex}66` }}
                    >
                      ◆ {pm.title}
                    </span>
                  );
                })}
              </div>
            )}

            {/* MAIN TACTICAL COMBAT DOCK */}
            <div className="pointer-events-auto bg-slate-950/95 border border-slate-700/90 rounded-2xl px-4 py-3 shadow-2xl flex flex-wrap items-center justify-center gap-4 max-w-4xl">
              {/* VITAL BARS: SHIELD, HP, ENERGY */}
              <div className="w-56 space-y-1.5">
                <div>
                  <div className="flex justify-between text-[10px] font-tactical font-bold tracking-wider text-cyan-300">
                    <span>SHIELD</span>
                    <span className="tabular-nums">
                      {me.shield} / {me.maxShield}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-900 border border-slate-800 rounded overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-100"
                      style={{
                        width: `${Math.min(
                          100,
                          (me.shield / Math.max(1, me.maxShield)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[10px] font-tactical font-bold tracking-wider text-emerald-300">
                    <span>VITALITY (HP)</span>
                    <span className="tabular-nums">
                      {me.hp} / {me.maxHp}
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-900 border border-slate-800 rounded overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-100"
                      style={{
                        width: `${Math.min(
                          100,
                          (me.hp / Math.max(1, me.maxHp)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[10px] font-tactical font-bold tracking-wider text-amber-300">
                    <span>ENERGY</span>
                    <span className="tabular-nums">
                      {me.energy} / {me.maxEnergy}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-900 border border-slate-800 rounded overflow-hidden">
                    <div
                      className="h-full bg-amber-500 transition-all duration-100"
                      style={{
                        width: `${Math.min(
                          100,
                          (me.energy / Math.max(1, me.maxEnergy)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* 2 WEAPON SLOTS WITH FORGE LEVEL (+1..+5) */}
              <div className="flex items-center gap-2.5">
                {([0, 1] as const).map((slotIdx) => {
                  const wid = me.weaponSlots[slotIdx];
                  const isSelected = me.activeSlot === slotIdx;
                  if (!wid) {
                    return (
                      <div
                        key={slotIdx}
                        className="w-40 h-16 rounded-xl border border-dashed border-slate-700/80 bg-slate-900/50 px-3 py-2 flex flex-col justify-between text-slate-500"
                      >
                        <div className="text-[10px] font-tactical font-bold">
                          [{slotIdx + 1}] EMPTY SLOT
                        </div>
                        <div className="text-[10px]">Press [F] on weapon</div>
                      </div>
                    );
                  }

                  const wMeta = WEAPON_META[wid];
                  const rStyle = RARITY_COLORS[wMeta.rarity];

                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      onClick={() => onSwitchWeapon(slotIdx)}
                      className={`w-44 h-16 rounded-xl border px-3 py-2 text-left flex flex-col justify-between transition ${
                        isSelected
                          ? `${rStyle.borderClass} ${rStyle.bgClass} ring-2 ring-amber-400/50 scale-[1.02]`
                          : "border-slate-700/80 bg-slate-900/80 hover:border-slate-500 opacity-80"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-tactical font-bold text-slate-300">
                          [{slotIdx + 1}]{" "}
                          <span className={rStyle.textClass}>
                            +{me.weaponLevel}
                          </span>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-950/80 text-[10px] font-tactical font-bold text-amber-300">
                          {wMeta.energyCost} EN
                        </span>
                      </div>
                      <div className="font-tactical font-bold text-xs text-white tracking-wide truncate">
                        {wMeta.name}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* COMBAT ACTION KEYS */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onDash}
                  className={`w-16 h-16 rounded-xl border px-1.5 py-1.5 flex flex-col items-center justify-between font-tactical transition ${
                    me.dashCooldownMs > 0
                      ? "bg-slate-900 border-slate-800 text-slate-500"
                      : "bg-slate-900/95 border-cyan-500/60 text-cyan-300 hover:bg-cyan-950/40"
                  }`}
                >
                  <span className="text-[9px] text-slate-400 font-bold">
                    SPACE
                  </span>
                  <span className="text-xs font-bold">
                    {me.dashCooldownMs > 0
                      ? `${(me.dashCooldownMs / 1000).toFixed(1)}s`
                      : "DASH"}
                  </span>
                  <span className="text-[9px] text-slate-400">DODGE</span>
                </button>

                <button
                  type="button"
                  onClick={onAbility}
                  className={`w-20 h-16 rounded-xl border px-1.5 py-1.5 flex flex-col items-center justify-between font-tactical transition ${
                    (me.abilityActiveMs || 0) > 0
                      ? "bg-amber-500/20 border-amber-400 text-amber-300 animate-pulse"
                      : me.abilityCooldownMs > 0
                      ? "bg-slate-900 border-slate-800 text-slate-500"
                      : "bg-slate-900/95 border-amber-500/60 text-amber-400 hover:bg-amber-950/40"
                  }`}
                >
                  <span className="text-[9px] text-slate-400 font-bold">
                    RMB / E
                  </span>
                  <span className="text-xs font-bold truncate max-w-full">
                    {me.abilityCooldownMs > 0
                      ? `${(me.abilityCooldownMs / 1000).toFixed(1)}s`
                      : "SKILL"}
                  </span>
                  <span className="text-[9px] text-slate-400 truncate max-w-full">
                    {OPERATOR_CLASS_META[me.operatorClass].name}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onInteract}
                  className="w-14 h-16 rounded-xl border border-slate-700/80 bg-slate-900/90 hover:border-amber-400 text-slate-200 px-1.5 py-1.5 flex flex-col items-center justify-between font-tactical transition"
                >
                  <span className="text-[9px] text-amber-400 font-bold">[F]</span>
                  <span className="text-[11px] font-bold">USE</span>
                  <span className="text-[9px] text-slate-400">PROP</span>
                </button>

                <button
                  type="button"
                  onClick={onDropWeapon}
                  disabled={!me.weaponSlots[1]}
                  className="w-14 h-16 rounded-xl border border-slate-700/80 bg-slate-900/90 hover:border-amber-400 disabled:opacity-35 text-slate-200 px-1.5 py-1.5 flex flex-col items-center justify-between font-tactical transition"
                >
                  <span className="text-[9px] text-amber-400 font-bold">[G]</span>
                  <span className="text-[11px] font-bold">DROP</span>
                  <span className="text-[9px] text-slate-400">SHARE</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL: 3 POWER-UP CARDS */}
        {offeredPerks.length > 0 && state.status === "wave_intermission" && (
          <div className="fixed inset-0 z-30 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 pointer-events-auto">
            <div className="bg-slate-900/95 border border-slate-700/90 rounded-2xl p-6 max-w-3xl w-full shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-5">
                <div>
                  <div className="text-xs font-tactical font-bold tracking-widest text-amber-400 uppercase">
                    // WAVE {String(state.wave).padStart(2, "0")} CLEARED — SANCTUARY BLESSING
                  </div>
                  <h2 className="font-tactical text-2xl font-bold text-white mt-0.5">
                    SELECT TACTICAL PERK UPGRADE
                  </h2>
                </div>
                <div className="font-tactical text-sm font-bold text-emerald-400 tabular-nums">
                  {(state.intermissionTimerMs / 1000).toFixed(1)}s REMAINING
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {offeredPerks.map((perkId, idx) => {
                  const pm = PERK_META[perkId];
                  return (
                    <button
                      key={perkId}
                      type="button"
                      onClick={() => {
                        soundManager.play("pickup", 10);
                        onSelectPerk(perkId);
                      }}
                      className="group text-left bg-slate-950/95 border-2 border-slate-700/80 hover:border-amber-500 rounded-xl p-4 flex flex-col justify-between gap-4 transition hover:-translate-y-1 shadow-lg"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span
                            className="px-2 py-0.5 rounded text-[10px] font-tactical font-bold tracking-widest uppercase"
                            style={{
                              backgroundColor: `${pm.accentHex}22`,
                              color: pm.accentHex,
                              border: `1px solid ${pm.accentHex}55`,
                            }}
                          >
                            {pm.tag}
                          </span>
                          <span className="text-xs font-tactical text-slate-500 group-hover:text-amber-400">
                            [{idx + 1}]
                          </span>
                        </div>

                        <h3 className="font-tactical font-bold text-lg text-white group-hover:text-amber-400 transition">
                          {pm.title}
                        </h3>
                        <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                          {pm.description}
                        </p>
                      </div>

                      <div className="w-full py-2 rounded-lg bg-slate-900 group-hover:bg-amber-500 group-hover:text-slate-950 text-center font-tactical font-bold text-xs tracking-wider text-amber-400 transition">
                        INSTALL AUGMENT →
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* MODAL: GAME OVER SUMMARY */}
        {state.status === "game_over" && (
          <div className="fixed inset-0 z-40 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 pointer-events-auto">
            <div className="bg-slate-900/95 border border-red-500/60 rounded-2xl p-6 max-w-lg w-full shadow-2xl">
              <div className="text-xs font-tactical font-bold tracking-widest text-red-400 uppercase">
                // EXPEDITION FALLEN IN THE DUNGEON
              </div>
              <h2 className="font-tactical text-3xl font-bold text-white mt-1">
                FALLEN AT WAVE{" "}
                <span className="text-amber-400">
                  {String(gameOverSummary?.waveReached ?? state.wave).padStart(
                    2,
                    "0"
                  )}
                </span>
              </h2>

              {gameOverSummary && (
                <div className="mt-4 space-y-3">
                  <div className="bg-amber-500/15 border border-amber-500/50 rounded-xl p-3.5 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] font-tactical tracking-widest text-amber-300 uppercase">
                        ARMORY REQUISITION EARNED
                      </div>
                      <div className="text-xs text-slate-300">
                        Saved to permanent Command Deck storage
                      </div>
                    </div>
                    <div className="font-tactical font-bold text-2xl text-amber-400">
                      +{gameOverSummary.creditsEarned} CR
                    </div>
                  </div>

                  <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 space-y-2">
                    <div className="text-[10px] font-tactical tracking-widest text-slate-400 uppercase">
                      SQUAD EXPEDITION REPORT
                    </div>
                    {gameOverSummary.players.map((sp) => (
                      <div
                        key={sp.id}
                        className="flex items-center justify-between text-xs font-tactical border-b border-slate-800/70 last:border-none pb-1.5 last:pb-0"
                      >
                        <span className="font-bold text-slate-100">
                          {sp.name}{" "}
                          <span className="text-slate-400">
                            [{sp.operatorClass.toUpperCase()}]
                          </span>
                        </span>
                        <span className="text-amber-400">
                          {sp.kills} KILLS • {sp.gold}G
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-6 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={onRestartRun}
                  className="py-3 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-tactical font-bold text-sm tracking-wider border-b-4 border-amber-700 transition"
                >
                  ▶ REDEPLOY SQUAD
                </button>
                <button
                  type="button"
                  onClick={onExitToMenu}
                  className="py-3 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-tactical font-bold text-sm tracking-wider border border-slate-600 transition"
                >
                  ← COMMAND DECK
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

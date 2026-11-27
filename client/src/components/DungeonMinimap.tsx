import React, { useMemo } from "react";
import {
  ChaosRoomState,
  DUNGEON_CORRIDORS,
} from "../../../shared/types";

interface DungeonMinimapProps {
  state: ChaosRoomState;
  localPlayerId: string;
}

export const DungeonMinimap: React.FC<DungeonMinimapProps> = ({
  state,
  localPlayerId,
}) => {
  const me = state.players[localPlayerId];

  const currentZoneName = useMemo(() => {
    if (!me) return "SANCTUARY";
    for (const z of state.zones) {
      if (
        me.x >= z.x &&
        me.x <= z.x + z.width &&
        me.y >= z.y &&
        me.y <= z.y + z.height
      ) {
        return z.name;
      }
    }
    return "PASILLO DE PIEDRA";
  }, [me, state.zones]);

  const enemies = useMemo(
    () => Object.values(state.enemies),
    [state.enemies]
  );
  const players = useMemo(
    () => Object.values(state.players),
    [state.players]
  );

  return (
    <div className="bg-slate-950/90 border border-slate-700/85 rounded-xl p-2 shadow-2xl w-48 backdrop-blur-xs">
      <div className="flex items-center justify-between text-[9px] font-tactical font-bold tracking-widest text-amber-400 mb-1 px-0.5">
        <span className="truncate">{currentZoneName}</span>
        <span className="text-slate-500 shrink-0">RADAR</span>
      </div>

      <svg
        viewBox={`0 0 ${state.mapWidth} ${state.mapHeight}`}
        className="w-full h-32 rounded-lg bg-slate-950 border border-slate-800/90"
      >
        {/* Connecting Corridors */}
        {DUNGEON_CORRIDORS.map((c, idx) => (
          <rect
            key={`cor_${idx}`}
            x={c.x}
            y={c.y}
            width={c.width}
            height={c.height}
            fill="#1e293b"
          />
        ))}

        {/* 5 Dungeon Chambers */}
        {state.zones.map((z) => (
          <rect
            key={z.id}
            x={z.x}
            y={z.y}
            width={z.width}
            height={z.height}
            rx={18}
            fill="#0f172a"
            stroke="#475569"
            strokeWidth={14}
          />
        ))}

        {/* Interactive Unused Props (Chests, Forge, Blood Altar) */}
        {state.props.map((pr) => {
          if (pr.used) return null;
          if (pr.kind === "iron_chest" || pr.kind === "mimic_chest") {
            return (
              <rect
                key={pr.id}
                x={pr.x - 24}
                y={pr.y - 24}
                width={48}
                height={48}
                fill="#fbbf24"
              />
            );
          }
          if (pr.kind === "weapon_forge") {
            return (
              <circle
                key={pr.id}
                cx={pr.x}
                cy={pr.y}
                r={34}
                fill="#f97316"
              />
            );
          }
          if (pr.kind === "blood_altar") {
            return (
              <circle
                key={pr.id}
                cx={pr.x}
                cy={pr.y}
                r={34}
                fill="#ef4444"
              />
            );
          }
          return null;
        })}

        {/* 6 Runic Portals */}
        {state.portals.map((pt) => (
          <circle
            key={pt.id}
            cx={pt.x}
            cy={pt.y}
            r={pt.activeSpawn ? 44 : 26}
            fill={pt.activeSpawn ? "#e879f9" : "#334155"}
            opacity={pt.activeSpawn ? 0.95 : 0.6}
          />
        ))}

        {/* Hostiles & Bosses */}
        {enemies.map((en) =>
          en.isBoss ? (
            <g key={en.id} transform={`translate(${en.x}, ${en.y})`}>
              <circle r={72} fill="#ef4444" opacity={0.35} />
              <polygon
                points="0,-58 50,28 -50,28"
                fill="#ef4444"
                stroke="#fef08a"
                strokeWidth={12}
              />
            </g>
          ) : (
            <circle
              key={en.id}
              cx={en.x}
              cy={en.y}
              r={en.rank !== "normal" ? 24 : 16}
              fill={en.rank !== "normal" ? "#f59e0b" : "#f43f5e"}
            />
          )
        )}

        {/* Squad Operators */}
        {players.map((p) => {
          if (!p.alive) return null;
          const isMe = p.id === localPlayerId;
          return (
            <g key={p.id}>
              {isMe && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={58}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth={10}
                  opacity={0.7}
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isMe ? 34 : 28}
                fill={p.isDowned ? "#ef4444" : p.color}
                stroke="#ffffff"
                strokeWidth={8}
              />
            </g>
          );
        })}
      </svg>

      <div className="mt-1 flex items-center justify-between text-[8px] font-tactical text-slate-400 px-0.5">
        <span>
          <span className="text-amber-400">■</span> CHEST/FORGE
        </span>
        <span>
          <span className="text-red-400">●</span> ALTAR
        </span>
        <span>
          <span className="text-fuchsia-400">●</span> PORTAL
        </span>
      </div>
    </div>
  );
};

import React, { useCallback, useRef, useState } from "react";
import {
  ChaosRoomState,
  GameOverPayload,
  PerkId,
  PlayerInputPayload,
  ServerVfxEvent,
} from "../../shared/types";
import { ArenaCanvas } from "./components/ArenaCanvas";
import { GameHUD, HudToast } from "./components/GameHUD";
import { HomeScreen } from "./components/HomeScreen";
import { ChaosNetworkClient } from "./network/ChaosNetworkClient";
import {
  StoredPlayerProfile,
  loadStoredProfile,
  saveStoredProfile,
} from "./storage/metaStorage";

export const App: React.FC = () => {
  const [profile, setProfile] = useState<StoredPlayerProfile>(() =>
    loadStoredProfile()
  );
  const [inMatch, setInMatch] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [roomState, setRoomState] = useState<ChaosRoomState | null>(null);
  const [vfxStream, setVfxStream] = useState<ServerVfxEvent[][]>([]);
  const [offeredPerks, setOfferedPerks] = useState<PerkId[]>([]);
  const [toasts, setToasts] = useState<HudToast[]>([]);
  const [gameOverSummary, setGameOverSummary] =
    useState<GameOverPayload | null>(null);

  const netRef = useRef<ChaosNetworkClient>(new ChaosNetworkClient());
  const toastSeqRef = useRef(1);

  const handleUpdateProfile = useCallback((next: StoredPlayerProfile) => {
    setProfile(next);
    saveStoredProfile(next);
  }, []);

  const addCredits = useCallback((delta: number) => {
    if (delta <= 0) return;
    setProfile((prev) => {
      const updated = { ...prev, credits: prev.credits + delta };
      saveStoredProfile(updated);
      return updated;
    });
  }, []);

  const pushToast = useCallback(
    (
      text: string,
      tone: "amber" | "emerald" | "red" | "cyan" | "purple" = "amber"
    ) => {
      const id = toastSeqRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2800);
    },
    []
  );

  const buildCallbacks = useCallback(
    () => ({
      onState: (snapshot: ChaosRoomState) => {
        setRoomState(snapshot);
        if (snapshot.status === "wave_active") {
          setOfferedPerks([]);
          setGameOverSummary(null);
        }
      },
      onVfx: (events: ServerVfxEvent[]) => {
        setVfxStream((prev) => [...prev.slice(-30), events]);
        for (const ev of events) {
          if (ev.kind === "toast") {
            pushToast(ev.text, ev.tone || "amber");
          }
        }
      },
      onPerkOffer: (offer: {
        wave: number;
        perks: PerkId[];
        waveCreditsBonus: number;
      }) => {
        setOfferedPerks(offer.perks);
        addCredits(offer.waveCreditsBonus);
      },
      onGameOver: (summary: GameOverPayload) => {
        setGameOverSummary(summary);
        addCredits(summary.creditsEarned);
      },
      onDisconnect: (reason?: string) => {
        setInMatch(false);
        setRoomState(null);
        setOfferedPerks([]);
        if (reason) {
          setErrorMsg(reason);
        }
      },
    }),
    [addCredits, pushToast]
  );

  const handleDeployCreate = useCallback(async () => {
    setConnecting(true);
    setErrorMsg(null);
    setGameOverSummary(null);
    setVfxStream([]);

    try {
      await netRef.current.createRoom(
        {
          name: profile.name || "OPERATOR",
          color: profile.color,
          operatorClass: profile.operatorClass,
          biome: profile.biomeSelection,
          metaUpgrades: profile.metaUpgrades,
        },
        buildCallbacks()
      );
      setInMatch(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to connect to Colyseus server (ws://localhost:2567)."
      );
    } finally {
      setConnecting(false);
    }
  }, [profile, buildCallbacks]);

  const handleJoinCode = useCallback(
    async (code: string) => {
      setConnecting(true);
      setErrorMsg(null);
      setGameOverSummary(null);
      setVfxStream([]);

      try {
        await netRef.current.joinByCode(
          code,
          {
            name: profile.name || "OPERATOR",
            color: profile.color,
            operatorClass: profile.operatorClass,
            roomCode: code,
            metaUpgrades: profile.metaUpgrades,
          },
          buildCallbacks()
        );
        setInMatch(true);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Could not join room with that code."
        );
      } finally {
        setConnecting(false);
      }
    },
    [profile, buildCallbacks]
  );

  const handleExitToMenu = useCallback(async () => {
    await netRef.current.leave();
    setInMatch(false);
    setRoomState(null);
    setOfferedPerks([]);
    setGameOverSummary(null);
  }, []);

  const handleSendInput = useCallback((input: PlayerInputPayload) => {
    netRef.current.sendInput(input);
  }, []);

  const handleDash = useCallback(() => {
    netRef.current.sendDash();
  }, []);

  const handleAbility = useCallback(() => {
    netRef.current.sendAbility();
  }, []);

  const handleSwitchWeapon = useCallback((slot?: 0 | 1) => {
    netRef.current.sendSwitchWeapon(slot);
  }, []);

  const handleInteract = useCallback(() => {
    netRef.current.sendInteract();
  }, []);

  const handleDropWeapon = useCallback(() => {
    netRef.current.sendDropWeapon();
  }, []);

  const handleFuseWeapons = useCallback(() => {
    netRef.current.sendFuseWeapons();
  }, []);

  const handleSelectPerk = useCallback((perk: PerkId) => {
    netRef.current.sendSelectPerk(perk);
    setOfferedPerks([]);
  }, []);

  const handleStartWave = useCallback(() => {
    netRef.current.sendStartWave();
  }, []);

  const handleRestartRun = useCallback(() => {
    setGameOverSummary(null);
    netRef.current.sendRestartRun();
  }, []);

  if (!inMatch) {
    return (
      <HomeScreen
        profile={profile}
        onUpdateProfile={handleUpdateProfile}
        onDeployCreate={handleDeployCreate}
        onJoinCode={handleJoinCode}
        connecting={connecting}
        errorMsg={errorMsg}
      />
    );
  }

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
      <ArenaCanvas
        state={roomState}
        localPlayerId={netRef.current.sessionId}
        vfxStream={vfxStream}
        offeredPerks={offeredPerks}
        onSendInput={handleSendInput}
        onDash={handleDash}
        onAbility={handleAbility}
        onSwitchWeapon={handleSwitchWeapon}
        onInteract={handleInteract}
        onDropWeapon={handleDropWeapon}
        onStartWave={handleStartWave}
        onSelectPerk={handleSelectPerk}
      />

      {roomState && (
        <GameHUD
          state={roomState}
          localPlayerId={netRef.current.sessionId}
          offeredPerks={offeredPerks}
          toasts={toasts}
          gameOverSummary={gameOverSummary}
          onStartWave={handleStartWave}
          onSelectPerk={handleSelectPerk}
          onFuseWeapons={handleFuseWeapons}
          onSwitchWeapon={(slot) => handleSwitchWeapon(slot)}
          onDash={handleDash}
          onAbility={handleAbility}
          onInteract={handleInteract}
          onDropWeapon={handleDropWeapon}
          onRestartRun={handleRestartRun}
          onExitToMenu={handleExitToMenu}
        />
      )}
    </div>
  );
};

import Matter from "matter-js";
import { Client, Room } from "colyseus";
import { DungeonSimulation } from "../../../shared/engine/DungeonSimulation";
import {
  JoinRoomOptions,
  MAX_PLAYERS,
  PerkId,
  PlayerInputPayload,
} from "../../../shared/types";
import { roomRegistry } from "./RoomRegistry";
import { ChaosMetaSchema } from "./schema/ChaosMetaSchema";

const TICK_MS = 33; // ~30 Hz authoritative server simulation

export class ChaosRoom extends Room<ChaosMetaSchema> {
  maxClients = MAX_PLAYERS;
  private sim!: DungeonSimulation;
  private roomCode = "";

  onCreate(options: Partial<JoinRoomOptions> = {}): void {
    this.roomCode = roomRegistry.generateUniqueCode();
    roomRegistry.register(this.roomCode, this.roomId);

    this.sim = new DungeonSimulation(Matter, this.roomCode, options, {
      onStateSnapshot: (snapshot) => {
        this.broadcast("state", snapshot);
      },
      onBroadcastVfx: (events) => {
        this.broadcast("vfx", events);
      },
      onPlayerVfx: (playerId, events) => {
        const client = this.clients.find((c) => c.sessionId === playerId);
        client?.send("vfx", events);
      },
      onPerkOffer: (playerId, offer) => {
        const client = this.clients.find((c) => c.sessionId === playerId);
        client?.send("perkOffer", offer);
      },
      onGameOver: (summary) => {
        this.broadcast("gameOver", summary);
      },
    });

    const meta = new ChaosMetaSchema();
    meta.roomCode = this.roomCode;
    meta.biome = this.sim.biome;
    meta.status = "waiting";
    meta.wavePhase = "preparing";
    this.setState(meta);

    this.setMetadata({
      roomCode: this.roomCode,
      biome: this.sim.biome,
    });

    this.registerMessageHandlers();
    this.setSimulationInterval((dt) => this.tick(dt), TICK_MS);
  }

  private registerMessageHandlers(): void {
    this.onMessage("input", (client, payload: PlayerInputPayload) => {
      this.sim.setPlayerInput(client.sessionId, payload);
    });

    this.onMessage("startWave", () => {
      this.sim.handleStartWave();
    });

    this.onMessage("restartRun", () => {
      this.sim.handleRestartRun();
    });

    this.onMessage("dash", (client) => {
      this.sim.handleDash(client.sessionId);
    });

    this.onMessage("ability", (client) => {
      this.sim.handleClassAbility(client.sessionId);
    });

    this.onMessage("switchWeapon", (client, slot?: 0 | 1) => {
      this.sim.handleSwitchWeapon(client.sessionId, slot);
    });

    this.onMessage("interact", (client) => {
      this.sim.handleInteract(client.sessionId);
    });

    this.onMessage("dropWeapon", (client) => {
      this.sim.handleDropWeapon(client.sessionId);
    });

    this.onMessage("fuseWeapons", (client) => {
      this.sim.handleFuseWeapons(client.sessionId);
    });

    this.onMessage("selectPerk", (client, perkId: PerkId) => {
      this.sim.handleSelectPerk(client.sessionId, perkId);
    });
  }

  onJoin(client: Client, options: Partial<JoinRoomOptions> = {}): void {
    const player = this.sim.addPlayer(client.sessionId, options);
    this.clock.setTimeout(() => {
      this.broadcast("vfx", [
        {
          kind: "toast",
          text: `${player.name} ENTERED THE SANCTUARY [${player.operatorClass.toUpperCase()}]`,
          tone: "amber",
        },
      ]);
    }, 60);
  }

  onLeave(client: Client): void {
    this.sim.removePlayer(client.sessionId);
    if (this.sim.getPlayerCount() === 0) {
      this.disconnect();
    }
  }

  onDispose(): void {
    roomRegistry.unregister(this.roomCode);
  }

  private tick(dtMs: number): void {
    this.sim.update(dtMs);
    this.state.status = this.sim.status;
    this.state.wave = this.sim.wave;
    this.state.wavePhase = this.sim.wavePhase;
    this.state.waveEvent = this.sim.waveEvent;
    this.state.bossActive = this.sim.isBossActive();
    this.state.intermissionTimerMs = Math.round(this.sim.intermissionTimerMs);
    this.state.enemiesRemaining = this.sim.getEnemiesRemaining();
  }
}

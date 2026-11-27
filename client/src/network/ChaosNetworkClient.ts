import * as Colyseus from "colyseus.js";
import Matter from "matter-js";
import { DungeonSimulation } from "../../../shared/engine/DungeonSimulation";
import {
  ChaosRoomState,
  GameOverPayload,
  JoinRoomOptions,
  PerkId,
  PlayerInputPayload,
  ServerVfxEvent,
} from "../../../shared/types";

export interface PerkOfferPayload {
  wave: number;
  perks: PerkId[];
  waveCreditsBonus: number;
}

export interface NetworkCallbacks {
  onState: (state: ChaosRoomState) => void;
  onVfx: (events: ServerVfxEvent[]) => void;
  onPerkOffer: (offer: PerkOfferPayload) => void;
  onGameOver: (summary: GameOverPayload) => void;
  onDisconnect: (reason?: string) => void;
}

function isPrivateOrLocalHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.startsWith("192.168.") ||
    hostname.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname)
  );
}

function resolveServerEndpoints(): {
  wsUrl: string | null;
  httpBase: string | null;
  hasExplicitRemote: boolean;
} {
  const rawWs = (import.meta.env.VITE_SERVER_WS_URL || "").trim();
  const rawHttp = (import.meta.env.VITE_SERVER_HTTP_URL || "").trim();
  const isHttpsPage =
    typeof window !== "undefined" && window.location.protocol === "https:";
  const hostname =
    typeof window !== "undefined" && window.location.hostname
      ? window.location.hostname
      : "localhost";

  if (rawWs) {
    let wsUrl = rawWs.replace(/\/+$/, "");
    if (isHttpsPage && wsUrl.startsWith("ws://") && !wsUrl.includes("localhost")) {
      wsUrl = wsUrl.replace(/^ws:\/\//, "wss://");
    }
    const derivedHttp = wsUrl
      .replace(/^wss:\/\//, "https://")
      .replace(/^ws:\/\//, "http://");
    const httpBase = (rawHttp || derivedHttp).replace(/\/+$/, "");
    return { wsUrl, httpBase, hasExplicitRemote: true };
  }

  // On localhost / LAN development, connect to local Colyseus server on :2567
  if (isPrivateOrLocalHost(hostname)) {
    const wsProto = isHttpsPage ? "wss" : "ws";
    const httpProto = isHttpsPage ? "https" : "http";
    return {
      wsUrl: `${wsProto}://${hostname}:2567`,
      httpBase: `${httpProto}://${hostname}:2567`,
      hasExplicitRemote: false,
    };
  }

  // Hosted on Vercel / public HTTPS without VITE_SERVER_WS_URL -> Serverless Local Engine!
  return { wsUrl: null, httpBase: null, hasExplicitRemote: false };
}

export class ChaosNetworkClient {
  private client: Colyseus.Client | null = null;
  private httpBase: string | null = null;
  private hasExplicitRemote = false;
  private room: Colyseus.Room | null = null;

  // Embedded Local Authoritative Engine for zero-backend Vercel deployments
  private localSim: DungeonSimulation | null = null;
  private localTimer: number | null = null;
  public sessionId = "";

  constructor() {
    const endpoints = resolveServerEndpoints();
    this.httpBase = endpoints.httpBase;
    this.hasExplicitRemote = endpoints.hasExplicitRemote;
    if (endpoints.wsUrl) {
      this.client = new Colyseus.Client(endpoints.wsUrl);
    }
  }

  private async isRemoteReachable(): Promise<boolean> {
    if (!this.client || !this.httpBase) return false;
    if (this.hasExplicitRemote) return true;

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1200);
    try {
      const res = await fetch(`${this.httpBase}/health`, {
        signal: controller.signal,
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  }

  public async createRoom(
    options: JoinRoomOptions,
    callbacks: NetworkCallbacks
  ): Promise<void> {
    await this.leave();

    if (this.client && (await this.isRemoteReachable())) {
      try {
        const room = await this.client.create("chaos_room", options);
        this.bindRoom(room, callbacks);
        return;
      } catch (err) {
        if (this.hasExplicitRemote) {
          throw err;
        }
      }
    }

    // Fallback to embedded 30Hz Authoritative Dungeon Simulation (100% playable on Vercel!)
    this.startLocalSimulation(options, callbacks);
  }

  private startLocalSimulation(
    options: JoinRoomOptions,
    callbacks: NetworkCallbacks
  ): void {
    const localId = "local_op_1";
    this.sessionId = localId;

    const sim = new DungeonSimulation(Matter, "SOLO", options, {
      onStateSnapshot: (snapshot) => callbacks.onState(snapshot),
      onBroadcastVfx: (events) => callbacks.onVfx(events),
      onPlayerVfx: (_pid, events) => callbacks.onVfx(events),
      onPerkOffer: (_pid, offer) => callbacks.onPerkOffer(offer),
      onGameOver: (summary) => callbacks.onGameOver(summary),
    });

    const player = sim.addPlayer(localId, options);
    this.localSim = sim;

    callbacks.onState(sim.serializeSnapshot());
    window.setTimeout(() => {
      callbacks.onVfx([
        {
          kind: "toast",
          text: `${player.name} DEPLOYED [SOLO DUNGEON MODE]`,
          tone: "amber",
        },
      ]);
    }, 80);

    let lastTick = performance.now();
    this.localTimer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(50, Math.max(16, now - lastTick));
      lastTick = now;
      sim.update(dt);
    }, 33);
  }

  public async joinByCode(
    code: string,
    options: JoinRoomOptions,
    callbacks: NetworkCallbacks
  ): Promise<void> {
    await this.leave();
    const normalized = code.trim().toUpperCase();
    if (normalized.length !== 4) {
      throw new Error("Enter a valid 4-character room code (e.g. K8P2).");
    }

    if (!this.client || !this.httpBase) {
      throw new Error(
        "Online Co-op requires VITE_SERVER_WS_URL configured in Vercel. Click 'DEPLOY SOLO' to play immediately!"
      );
    }

    const res = await fetch(
      `${this.httpBase}/api/room-by-code/${encodeURIComponent(normalized)}`
    );
    if (!res.ok) {
      throw new Error(`Squad room '${normalized}' not found or already closed.`);
    }
    const data = (await res.json()) as { roomId: string };
    const room = await this.client.joinById(data.roomId, options);
    this.bindRoom(room, callbacks);
  }

  private bindRoom(room: Colyseus.Room, callbacks: NetworkCallbacks): void {
    this.room = room;
    this.sessionId = room.sessionId;

    room.onMessage("state", (snapshot: ChaosRoomState) => {
      callbacks.onState(snapshot);
    });

    room.onMessage("vfx", (events: ServerVfxEvent[]) => {
      callbacks.onVfx(events);
    });

    room.onMessage("perkOffer", (offer: PerkOfferPayload) => {
      callbacks.onPerkOffer(offer);
    });

    room.onMessage("gameOver", (summary: GameOverPayload) => {
      callbacks.onGameOver(summary);
    });

    room.onLeave((code) => {
      this.room = null;
      if (code !== 1000) {
        callbacks.onDisconnect(`Connection closed (code ${code}).`);
      }
    });
  }

  public sendInput(payload: PlayerInputPayload): void {
    if (this.localSim) {
      this.localSim.setPlayerInput(this.sessionId, payload);
      return;
    }
    this.room?.send("input", payload);
  }

  public sendDash(): void {
    if (this.localSim) {
      this.localSim.handleDash(this.sessionId);
      return;
    }
    this.room?.send("dash");
  }

  public sendAbility(): void {
    if (this.localSim) {
      this.localSim.handleClassAbility(this.sessionId);
      return;
    }
    this.room?.send("ability");
  }

  public sendSwitchWeapon(slot?: 0 | 1): void {
    if (this.localSim) {
      this.localSim.handleSwitchWeapon(this.sessionId, slot);
      return;
    }
    this.room?.send("switchWeapon", slot);
  }

  public sendInteract(): void {
    if (this.localSim) {
      this.localSim.handleInteract(this.sessionId);
      return;
    }
    this.room?.send("interact");
  }

  public sendDropWeapon(): void {
    if (this.localSim) {
      this.localSim.handleDropWeapon(this.sessionId);
      return;
    }
    this.room?.send("dropWeapon");
  }

  public sendFuseWeapons(): void {
    if (this.localSim) {
      this.localSim.handleFuseWeapons(this.sessionId);
      return;
    }
    this.room?.send("fuseWeapons");
  }

  public sendSelectPerk(perkId: PerkId): void {
    if (this.localSim) {
      this.localSim.handleSelectPerk(this.sessionId, perkId);
      return;
    }
    this.room?.send("selectPerk", perkId);
  }

  public sendStartWave(): void {
    if (this.localSim) {
      this.localSim.handleStartWave();
      return;
    }
    this.room?.send("startWave");
  }

  public sendRestartRun(): void {
    if (this.localSim) {
      this.localSim.handleRestartRun();
      return;
    }
    this.room?.send("restartRun");
  }

  public async leave(): Promise<void> {
    if (this.localTimer !== null) {
      window.clearInterval(this.localTimer);
      this.localTimer = null;
    }
    this.localSim = null;

    if (this.room) {
      const r = this.room;
      this.room = null;
      try {
        await r.leave(true);
      } catch {
        // Ignore leave errors
      }
    }
  }
}

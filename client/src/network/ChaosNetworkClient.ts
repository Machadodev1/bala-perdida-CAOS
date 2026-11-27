import * as Colyseus from "colyseus.js";
import Matter from "matter-js";
import Peer, { DataConnection } from "peerjs";
import { DungeonSimulation } from "../../../shared/engine/DungeonSimulation";
import {
  ChaosRoomState,
  GameOverPayload,
  JoinRoomOptions,
  MAX_PLAYERS,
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

type P2PClientToHostMsg =
  | { type: "join"; guestId: string; options: JoinRoomOptions }
  | { type: "leave"; guestId: string }
  | { type: "input"; guestId: string; payload: PlayerInputPayload }
  | { type: "dash"; guestId: string }
  | { type: "ability"; guestId: string }
  | { type: "switchWeapon"; guestId: string; slot?: 0 | 1 }
  | { type: "interact"; guestId: string }
  | { type: "dropWeapon"; guestId: string }
  | { type: "fuseWeapons"; guestId: string }
  | { type: "selectPerk"; guestId: string; perkId: PerkId }
  | { type: "startWave"; guestId: string }
  | { type: "restartRun"; guestId: string };

type P2PHostToClientMsg =
  | {
      type: "welcome";
      seq?: number;
      targetGuestId: string;
      state: ChaosRoomState;
    }
  | { type: "full"; seq?: number; targetGuestId: string }
  | { type: "state"; seq?: number; state: ChaosRoomState }
  | {
      type: "vfx";
      seq?: number;
      targetGuestId?: string;
      events: ServerVfxEvent[];
    }
  | {
      type: "perkOffer";
      seq?: number;
      targetGuestId: string;
      offer: PerkOfferPayload;
    }
  | { type: "gameOver"; seq?: number; summary: GameOverPayload }
  | { type: "hostClosed"; seq?: number };

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PEER_ID_PREFIX = "bpc-room-v2-";
const BC_PREFIX = "bpc-bc-v2-";

const RTC_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:global.stun.twilio.com:3478" },
];

function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Creates a 30Hz interval timer backed by a Web Worker so background browser tabs
 * are never throttled by Chrome/Firefox while hosting a multiplayer room.
 */
function createUnthrottledInterval(
  callback: () => void,
  intervalMs: number
): () => void {
  try {
    const blob = new Blob(
      [
        `const id = setInterval(() => postMessage("t"), ${intervalMs});
         onmessage = () => clearInterval(id);`,
      ],
      { type: "application/javascript" }
    );
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    worker.onmessage = () => callback();
    return () => {
      worker.postMessage("stop");
      worker.terminate();
      URL.revokeObjectURL(url);
    };
  } catch {
    const id = window.setInterval(callback, intervalMs);
    return () => window.clearInterval(id);
  }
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
    if (
      isHttpsPage &&
      wsUrl.startsWith("ws://") &&
      !wsUrl.includes("localhost")
    ) {
      wsUrl = wsUrl.replace(/^ws:\/\//, "wss://");
    }
    const derivedHttp = wsUrl
      .replace(/^wss:\/\//, "https://")
      .replace(/^ws:\/\//, "http://");
    const httpBase = (rawHttp || derivedHttp).replace(/\/+$/, "");
    return { wsUrl, httpBase, hasExplicitRemote: true };
  }

  if (isPrivateOrLocalHost(hostname)) {
    const wsProto = isHttpsPage ? "wss" : "ws";
    const httpProto = isHttpsPage ? "https" : "http";
    return {
      wsUrl: `${wsProto}://${hostname}:2567`,
      httpBase: `${httpProto}://${hostname}:2567`,
      hasExplicitRemote: false,
    };
  }

  return { wsUrl: null, httpBase: null, hasExplicitRemote: false };
}

export class ChaosNetworkClient {
  private client: Colyseus.Client | null = null;
  private httpBase: string | null = null;
  private hasExplicitRemote = false;
  private room: Colyseus.Room | null = null;

  // P2P WebRTC + BroadcastChannel Authoritative Host / Guest State (Vercel Online Co-op)
  private localSim: DungeonSimulation | null = null;
  private stopSimClock: (() => void) | null = null;
  private hostPeer: Peer | null = null;
  private guestConnections = new Map<string, DataConnection>();
  private guestPeer: Peer | null = null;
  private guestConn: DataConnection | null = null;
  private broadcastChannel: BroadcastChannel | null = null;
  private isP2PGuest = false;

  public sessionId = "";

  constructor() {
    const endpoints = resolveServerEndpoints();
    this.httpBase = endpoints.httpBase;
    this.hasExplicitRemote = endpoints.hasExplicitRemote;
    if (endpoints.wsUrl) {
      this.client = new Colyseus.Client(endpoints.wsUrl);
    }
  }

  private async isColyseusReachable(): Promise<boolean> {
    if (!this.client || !this.httpBase) return false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1100);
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

    // 1. Use dedicated Colyseus Server if reachable
    if (this.client && (await this.isColyseusReachable())) {
      try {
        const room = await this.client.create("chaos_room", options);
        this.bindColyseusRoom(room, callbacks);
        return;
      } catch {
        // Fallback to P2P Online Host
      }
    }

    // 2. Vercel Online Co-op Host Mode (WebRTC PeerJS + BroadcastChannel + 30Hz Authoritative Engine)
    await this.startP2PHostRoom(options, callbacks);
  }

  private async startP2PHostRoom(
    options: JoinRoomOptions,
    callbacks: NetworkCallbacks
  ): Promise<void> {
    const hostPlayerId = `host_${Math.random().toString(36).slice(2, 8)}`;
    this.sessionId = hostPlayerId;
    this.isP2PGuest = false;

    const roomCode = await this.allocateHostPeerWithCode();
    let packetSeq = 1;

    const broadcastToGuests = (msg: P2PHostToClientMsg) => {
      const tagged = { ...msg, seq: packetSeq++ };
      for (const conn of this.guestConnections.values()) {
        if (conn.open) {
          try {
            conn.send(tagged);
          } catch {
            // Ignore transient send errors
          }
        }
      }
      if (this.broadcastChannel) {
        try {
          this.broadcastChannel.postMessage(tagged);
        } catch {
          // Ignore BC errors
        }
      }
    };

    const sim = new DungeonSimulation(Matter, roomCode, options, {
      onStateSnapshot: (snapshot) => {
        callbacks.onState(snapshot);
        broadcastToGuests({ type: "state", state: snapshot });
      },
      onBroadcastVfx: (events) => {
        callbacks.onVfx(events);
        broadcastToGuests({ type: "vfx", events });
      },
      onPlayerVfx: (playerId, events) => {
        if (playerId === hostPlayerId) {
          callbacks.onVfx(events);
        } else {
          broadcastToGuests({
            type: "vfx",
            targetGuestId: playerId,
            events,
          });
        }
      },
      onPerkOffer: (playerId, offer) => {
        if (playerId === hostPlayerId) {
          callbacks.onPerkOffer(offer);
        } else {
          broadcastToGuests({
            type: "perkOffer",
            targetGuestId: playerId,
            offer,
          });
        }
      },
      onGameOver: (summary) => {
        callbacks.onGameOver(summary);
        broadcastToGuests({ type: "gameOver", summary });
      },
    });

    const hostPlayer = sim.addPlayer(hostPlayerId, options);
    this.localSim = sim;

    const handleGuestMessage = (
      msg: P2PClientToHostMsg,
      replyFn: (resp: P2PHostToClientMsg) => void
    ) => {
      if (!this.localSim) return;

      switch (msg.type) {
        case "join": {
          const currentPlayers = this.localSim.serializeSnapshot().players;
          if (currentPlayers[msg.guestId]) {
            replyFn({
              type: "welcome",
              targetGuestId: msg.guestId,
              state: this.localSim.serializeSnapshot(),
            });
            return;
          }
          if (this.localSim.getPlayerCount() >= MAX_PLAYERS) {
            replyFn({ type: "full", targetGuestId: msg.guestId });
            return;
          }
          const gp = this.localSim.addPlayer(msg.guestId, msg.options);
          const snap = this.localSim.serializeSnapshot();
          replyFn({
            type: "welcome",
            targetGuestId: msg.guestId,
            state: snap,
          });
          const joinToast: ServerVfxEvent[] = [
            {
              kind: "toast",
              text: `${gp.name} JOINED SQUAD [${gp.operatorClass.toUpperCase()}]`,
              tone: "emerald",
            },
          ];
          callbacks.onVfx(joinToast);
          broadcastToGuests({ type: "vfx", events: joinToast });
          break;
        }
        case "leave": {
          this.localSim.removePlayer(msg.guestId);
          this.guestConnections.delete(msg.guestId);
          break;
        }
        case "input":
          this.localSim.setPlayerInput(msg.guestId, msg.payload);
          break;
        case "dash":
          this.localSim.handleDash(msg.guestId);
          break;
        case "ability":
          this.localSim.handleClassAbility(msg.guestId);
          break;
        case "switchWeapon":
          this.localSim.handleSwitchWeapon(msg.guestId, msg.slot);
          break;
        case "interact":
          this.localSim.handleInteract(msg.guestId);
          break;
        case "dropWeapon":
          this.localSim.handleDropWeapon(msg.guestId);
          break;
        case "fuseWeapons":
          this.localSim.handleFuseWeapons(msg.guestId);
          break;
        case "selectPerk":
          this.localSim.handleSelectPerk(msg.guestId, msg.perkId);
          break;
        case "startWave":
          this.localSim.handleStartWave();
          break;
        case "restartRun":
          this.localSim.handleRestartRun();
          break;
      }
    };

    // Wire WebRTC PeerJS incoming guest connections
    if (this.hostPeer) {
      this.hostPeer.on("connection", (conn) => {
        let boundGuestId = "";

        conn.on("data", (raw) => {
          const msg = raw as P2PClientToHostMsg;
          if (!msg || typeof msg !== "object" || !("type" in msg)) return;
          if (msg.type === "join") {
            boundGuestId = msg.guestId;
            this.guestConnections.set(boundGuestId, conn);
          }
          handleGuestMessage(msg, (resp) => {
            if (conn.open) conn.send(resp);
          });
        });

        conn.on("close", () => {
          if (boundGuestId && this.localSim) {
            this.localSim.removePlayer(boundGuestId);
            this.guestConnections.delete(boundGuestId);
          }
        });
      });
    }

    // Wire Same-Browser BroadcastChannel incoming guest connections
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel(`${BC_PREFIX}${roomCode}`);
      this.broadcastChannel = bc;
      bc.onmessage = (ev: MessageEvent<P2PClientToHostMsg>) => {
        const msg = ev.data;
        if (!msg || typeof msg !== "object" || !("type" in msg)) return;
        handleGuestMessage(msg, (resp) => {
          bc.postMessage(resp);
        });
      };
    }

    callbacks.onState(sim.serializeSnapshot());
    window.setTimeout(() => {
      callbacks.onVfx([
        {
          kind: "toast",
          text: `${hostPlayer.name} CREATED SQUAD ROOM [${roomCode}]`,
          tone: "amber",
        },
      ]);
    }, 80);

    let lastTick = performance.now();
    this.stopSimClock = createUnthrottledInterval(() => {
      const now = performance.now();
      const dt = Math.min(50, Math.max(16, now - lastTick));
      lastTick = now;
      sim.update(dt);
    }, 33);
  }

  private allocateHostPeerWithCode(): Promise<string> {
    return new Promise((resolve) => {
      let attempts = 0;

      const tryRegister = () => {
        attempts += 1;
        const code = generateRoomCode();
        try {
          const peer = new Peer(`${PEER_ID_PREFIX}${code}`, {
            config: { iceServers: RTC_ICE_SERVERS },
          });

          const timeout = window.setTimeout(() => {
            // Even if PeerServer cloud is slow/unreachable, resolve with code so BroadcastChannel & Solo work immediately
            this.hostPeer = peer;
            resolve(code);
          }, 2200);

          peer.on("open", () => {
            window.clearTimeout(timeout);
            this.hostPeer = peer;
            resolve(code);
          });

          peer.on("error", (err: { type?: string }) => {
            window.clearTimeout(timeout);
            if (err?.type === "unavailable-id" && attempts < 6) {
              peer.destroy();
              tryRegister();
            } else {
              this.hostPeer = peer;
              resolve(code);
            }
          });
        } catch {
          resolve(code);
        }
      };

      tryRegister();
    });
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

    // 1. Check dedicated Colyseus Server if reachable
    if (this.client && this.httpBase && (await this.isColyseusReachable())) {
      try {
        const res = await fetch(
          `${this.httpBase}/api/room-by-code/${encodeURIComponent(normalized)}`
        );
        if (res.ok) {
          const data = (await res.json()) as { roomId: string };
          const room = await this.client.joinById(data.roomId, options);
          this.bindColyseusRoom(room, callbacks);
          return;
        }
      } catch {
        // Proceed to P2P WebRTC / BroadcastChannel room lookup
      }
    }

    // 2. Join via WebRTC PeerJS (cross-device online!) + BroadcastChannel (same-browser fast path!)
    await this.joinP2PRoomByCode(normalized, options, callbacks);
  }

  private joinP2PRoomByCode(
    code: string,
    options: JoinRoomOptions,
    callbacks: NetworkCallbacks
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const guestId = `op_${Math.random().toString(36).slice(2, 9)}`;
      this.sessionId = guestId;
      this.isP2PGuest = true;
      let joined = false;
      const seenSeqs = new Set<number>();

      const handleHostPacket = (msg: P2PHostToClientMsg) => {
        if (!msg || typeof msg !== "object" || !("type" in msg)) return;
        if (msg.seq !== undefined && msg.type !== "state") {
          if (seenSeqs.has(msg.seq)) return;
          seenSeqs.add(msg.seq);
          if (seenSeqs.size > 400) {
            const first = seenSeqs.values().next().value;
            if (first !== undefined) seenSeqs.delete(first);
          }
        }

        switch (msg.type) {
          case "welcome": {
            if (msg.targetGuestId !== guestId || joined) return;
            joined = true;
            window.clearTimeout(joinTimeout);
            callbacks.onState(msg.state);
            resolve();
            break;
          }
          case "full": {
            if (msg.targetGuestId !== guestId || joined) return;
            window.clearTimeout(joinTimeout);
            void this.leave();
            reject(new Error(`Squad room '${code}' is full (4/4 operators).`));
            break;
          }
          case "state": {
            if (!joined) return;
            callbacks.onState(msg.state);
            break;
          }
          case "vfx": {
            if (!joined) return;
            if (!msg.targetGuestId || msg.targetGuestId === guestId) {
              callbacks.onVfx(msg.events);
            }
            break;
          }
          case "perkOffer": {
            if (!joined) return;
            if (msg.targetGuestId === guestId) {
              callbacks.onPerkOffer(msg.offer);
            }
            break;
          }
          case "gameOver": {
            if (!joined) return;
            callbacks.onGameOver(msg.summary);
            break;
          }
          case "hostClosed": {
            if (!joined) return;
            void this.leave();
            callbacks.onDisconnect("Host closed the squad room.");
            break;
          }
        }
      };

      // Fast Path A: Same-browser BroadcastChannel
      if (typeof BroadcastChannel !== "undefined") {
        const bc = new BroadcastChannel(`${BC_PREFIX}${code}`);
        this.broadcastChannel = bc;
        bc.onmessage = (ev: MessageEvent<P2PHostToClientMsg>) => {
          handleHostPacket(ev.data);
        };
        bc.postMessage({
          type: "join",
          guestId,
          options,
        } satisfies P2PClientToHostMsg);
      }

      // Path B: Cross-device Internet WebRTC via PeerJS
      try {
        const peer = new Peer({
          config: { iceServers: RTC_ICE_SERVERS },
        });
        this.guestPeer = peer;

        peer.on("open", () => {
          if (joined) return;
          const conn = peer.connect(`${PEER_ID_PREFIX}${code}`, {
            reliable: true,
          });
          this.guestConn = conn;

          conn.on("open", () => {
            if (joined) return;
            conn.send({
              type: "join",
              guestId,
              options,
            } satisfies P2PClientToHostMsg);
          });

          conn.on("data", (raw) => {
            handleHostPacket(raw as P2PHostToClientMsg);
          });

          conn.on("close", () => {
            if (joined && !this.broadcastChannel) {
              callbacks.onDisconnect("Disconnected from squad host.");
            }
          });
        });

        peer.on("error", () => {
          // Wait for timeout if BroadcastChannel also didn't resolve
        });
      } catch {
        // Fallback to BroadcastChannel or timeout
      }

      const joinTimeout = window.setTimeout(() => {
        if (!joined) {
          void this.leave();
          reject(
            new Error(
              `Squad room '${code}' not found. Make sure the Host has created the room and kept their tab open.`
            )
          );
        }
      }, 7500);
    });
  }

  private bindColyseusRoom(
    room: Colyseus.Room,
    callbacks: NetworkCallbacks
  ): void {
    this.room = room;
    this.sessionId = room.sessionId;
    this.isP2PGuest = false;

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

  private sendToP2PHost(msg: P2PClientToHostMsg): void {
    if (this.guestConn && this.guestConn.open) {
      try {
        this.guestConn.send(msg);
        return;
      } catch {
        // Fallback to BroadcastChannel
      }
    }
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(msg);
      } catch {
        // Ignore
      }
    }
  }

  public sendInput(payload: PlayerInputPayload): void {
    if (this.localSim) {
      this.localSim.setPlayerInput(this.sessionId, payload);
      return;
    }
    if (this.isP2PGuest) {
      this.sendToP2PHost({
        type: "input",
        guestId: this.sessionId,
        payload,
      });
      return;
    }
    this.room?.send("input", payload);
  }

  public sendDash(): void {
    if (this.localSim) {
      this.localSim.handleDash(this.sessionId);
      return;
    }
    if (this.isP2PGuest) {
      this.sendToP2PHost({ type: "dash", guestId: this.sessionId });
      return;
    }
    this.room?.send("dash");
  }

  public sendAbility(): void {
    if (this.localSim) {
      this.localSim.handleClassAbility(this.sessionId);
      return;
    }
    if (this.isP2PGuest) {
      this.sendToP2PHost({ type: "ability", guestId: this.sessionId });
      return;
    }
    this.room?.send("ability");
  }

  public sendSwitchWeapon(slot?: 0 | 1): void {
    if (this.localSim) {
      this.localSim.handleSwitchWeapon(this.sessionId, slot);
      return;
    }
    if (this.isP2PGuest) {
      this.sendToP2PHost({
        type: "switchWeapon",
        guestId: this.sessionId,
        slot,
      });
      return;
    }
    this.room?.send("switchWeapon", slot);
  }

  public sendInteract(): void {
    if (this.localSim) {
      this.localSim.handleInteract(this.sessionId);
      return;
    }
    if (this.isP2PGuest) {
      this.sendToP2PHost({ type: "interact", guestId: this.sessionId });
      return;
    }
    this.room?.send("interact");
  }

  public sendDropWeapon(): void {
    if (this.localSim) {
      this.localSim.handleDropWeapon(this.sessionId);
      return;
    }
    if (this.isP2PGuest) {
      this.sendToP2PHost({ type: "dropWeapon", guestId: this.sessionId });
      return;
    }
    this.room?.send("dropWeapon");
  }

  public sendFuseWeapons(): void {
    if (this.localSim) {
      this.localSim.handleFuseWeapons(this.sessionId);
      return;
    }
    if (this.isP2PGuest) {
      this.sendToP2PHost({ type: "fuseWeapons", guestId: this.sessionId });
      return;
    }
    this.room?.send("fuseWeapons");
  }

  public sendSelectPerk(perkId: PerkId): void {
    if (this.localSim) {
      this.localSim.handleSelectPerk(this.sessionId, perkId);
      return;
    }
    if (this.isP2PGuest) {
      this.sendToP2PHost({
        type: "selectPerk",
        guestId: this.sessionId,
        perkId,
      });
      return;
    }
    this.room?.send("selectPerk", perkId);
  }

  public sendStartWave(): void {
    if (this.localSim) {
      this.localSim.handleStartWave();
      return;
    }
    if (this.isP2PGuest) {
      this.sendToP2PHost({ type: "startWave", guestId: this.sessionId });
      return;
    }
    this.room?.send("startWave");
  }

  public sendRestartRun(): void {
    if (this.localSim) {
      this.localSim.handleRestartRun();
      return;
    }
    if (this.isP2PGuest) {
      this.sendToP2PHost({ type: "restartRun", guestId: this.sessionId });
      return;
    }
    this.room?.send("restartRun");
  }

  public async leave(): Promise<void> {
    if (this.stopSimClock) {
      this.stopSimClock();
      this.stopSimClock = null;
    }

    if (this.localSim) {
      // Notify connected guests that host closed the room
      const closeMsg: P2PHostToClientMsg = { type: "hostClosed" };
      for (const conn of this.guestConnections.values()) {
        if (conn.open) {
          try {
            conn.send(closeMsg);
            conn.close();
          } catch {
            // Ignore
          }
        }
      }
      this.guestConnections.clear();
      this.localSim = null;
    }

    if (this.isP2PGuest && this.sessionId) {
      this.sendToP2PHost({ type: "leave", guestId: this.sessionId });
      this.isP2PGuest = false;
    }

    if (this.guestConn) {
      try {
        this.guestConn.close();
      } catch {
        // Ignore
      }
      this.guestConn = null;
    }

    if (this.guestPeer) {
      try {
        this.guestPeer.destroy();
      } catch {
        // Ignore
      }
      this.guestPeer = null;
    }

    if (this.hostPeer) {
      try {
        this.hostPeer.destroy();
      } catch {
        // Ignore
      }
      this.hostPeer = null;
    }

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.close();
      } catch {
        // Ignore
      }
      this.broadcastChannel = null;
    }

    if (this.room) {
      const r = this.room;
      this.room = null;
      try {
        await r.leave(true);
      } catch {
        // Ignore
      }
    }
  }
}

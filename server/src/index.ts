import http from "http";
import cors from "cors";
import express from "express";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ChaosRoom } from "./rooms/ChaosRoom";
import { roomRegistry } from "./rooms/RoomRegistry";

const PORT = Number(process.env.PORT || 2567);
const HOST = process.env.HOST || "0.0.0.0";

const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const app = express();
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server, localhost, *.vercel.app previews, or configured origins
      if (
        !origin ||
        allowedOrigins.length === 0 ||
        allowedOrigins.includes("*") ||
        allowedOrigins.includes(origin) ||
        origin.endsWith(".vercel.app") ||
        origin.includes("localhost") ||
        origin.includes("127.0.0.1")
      ) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
  })
);
app.use(express.json());

app.get("/", (_req, res) => {
  res.json({
    service: "bala-perdida-caos-server",
    status: "online",
    room: "chaos_room",
  });
});

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "bala-perdida-caos-server",
    room: "chaos_room",
    uptimeSec: Math.round(process.uptime()),
  });
});

app.get("/api/room-by-code/:code", (req, res) => {
  const code = (req.params.code || "").trim().toUpperCase();
  const roomId = roomRegistry.resolve(code);
  if (!roomId) {
    res.status(404).json({ error: `Room code '${code}' not found.` });
    return;
  }
  res.json({ code, roomId });
});

const httpServer = http.createServer(app);

const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
  }),
});

gameServer.define("chaos_room", ChaosRoom);

httpServer.listen(PORT, HOST, () => {
  console.log(
    `[BALA PERDIDA: CAOS] Authoritative Server listening on ws://${HOST}:${PORT} (room: "chaos_room")`
  );
});

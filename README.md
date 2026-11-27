# BALA PERDIDA: CAOS

**Dungeon Horde Survival Cooperativo (1–4 Jugadores)** estilo *Soul Knight / Enter the Gungeon* con estética **Tactical Arcade (Dark Slate & Amber)**.

## Arquitectura del Monorepo

- `/shared`: Contratos compartidos (`types.ts`) y motor de simulación autoritativo compartido (`shared/engine/`).
- `/client`: Cliente web React + TypeScript + Vite + Tailwind CSS + PixiJS v8 + Colyseus.js + Howler.js.
- `/server`: Servidor multijugador autoritativo Node.js + TypeScript + Colyseus + Matter.js (`chaos_room`).

---

## Despliegue en Vercel

El repositorio incluye [vercel.json](vercel.json) en la raíz (y [client/vercel.json](client/vercel.json)) listo para importar directamente en **Vercel** sin configuración manual:

### Opción A — Despliegue Directo en Vercel (Modo Solo Inmediato, 0 servidores externos)
1. Sube este repositorio a GitHub/GitLab/Bitbucket o ejecuta `npx vercel` en la raíz del proyecto.
2. Importa el repositorio en Vercel (deja **Root Directory** vacío / `.`).
3. Haz clic en **Deploy**.
   - Al no requerir servidor externo, el cliente activa automáticamente el **Motor Autoritativo Local en el navegador** (30 Hz + Matter.js) para jugar toda la mazmorra `2400×1800` desde `*.vercel.app`.

### Opción B — Cooperativo Online (1–4 Jugadores en Internet)
Dado que Vercel es *serverless* y no mantiene salas WebSocket persistentes, para cooperativo online despliega `/server` en **Render**, **Railway** o **Docker** usando [render.yaml](render.yaml), [railway.json](railway.json) o [server/Dockerfile](server/Dockerfile) y añade en **Vercel → Settings → Environment Variables**:

```env
VITE_SERVER_WS_URL=wss://tu-servidor-colyseus.onrender.com
```
*(El servidor ya permite orígenes `*.vercel.app` por CORS automáticamente).*

---

## Desarrollo Local

```bash
# Terminal 1 — Servidor Colyseus (ws://localhost:2567)
cd server && npm install && npm run dev

# Terminal 2 — Cliente Vite (http://localhost:5173)
cd client && npm install && npm run dev
```

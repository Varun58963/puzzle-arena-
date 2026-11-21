# Puzzle Arena — College IT Competition Platform

**Puzzle Arena** is a full-stack, mobile-ready digital jigsaw puzzle competition platform designed for college IT Manager events. Organizers upload IT-related logos, configure grid difficulty (`4`, `9`, `16`, `25`, `36` pieces) and countdown timers (`30s`, `60s`, `90s`, `120s`, or custom), generate unique game codes, and control live rounds while participants compete independently on separate mobile phones or laptops.

---

## Tech Stack

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, React Router v7, Lucide React, Socket.IO Client
- **Backend**: Node.js, Express, TypeScript, Socket.IO, JWT (`jsonwebtoken`), `bcryptjs`, `multer`, Cloudinary (with automatic local `./uploads` fallback)
- **Database**: MongoDB + Mongoose (`Admin`, `Puzzle`, `Game`, `Participant`, `GameSession`, `Result` models & indexes), with automatic embedded MongoDB (`mongodb-memory-server`) and `.data/puzzle-arena-db.json` persistence when no external `MONGODB_URI` is provided.
- **Jigsaw Engine**: Custom HTML5 Canvas engine (`src/components/JigsawCanvas.tsx`) featuring authentic cubic-Bezier interlocking tabs and blanks, deterministic per-round edge cuts, independent per-participant scramble seeds, mouse and mobile touch pointer drag, snap-locking, and optional wrong-drop penalties.

---

## Installation & Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

Supported environment variables:
- `PORT`: HTTP + Socket.IO server port (defaults to `3000`).
- `MONGODB_URI`: MongoDB Atlas or self-hosted MongoDB connection string (optional in local mode; if omitted, the server automatically provisions a persistent embedded MongoDB instance in `.data/mongo`).
- `JWT_SECRET`: Strong random secret used to sign organizer and participant JWT tokens.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`: Optional Cloudinary credentials for cloud image storage and optimization transforms. When omitted, images are securely stored locally under `./uploads`.
- `APP_URL`: Public URL of the deployed instance (used for shareable join links when applicable).

---

## Running Frontend & Backend

### Development Mode (Unified Express + Vite Dev Middleware on Port 3000)
```bash
npm run dev
```
This executes `tsx server.ts`, starting the Express API, Socket.IO server, and Vite React frontend together at `http://localhost:3000`.

### Type-Check & Build
```bash
npm run lint
npm run build
```

### Production Mode
```bash
npm run build
NODE_ENV=production npm start
```
In production (`NODE_ENV=production`), `server.ts` serves the compiled static React SPA from `dist/` alongside `/api/*`, `/uploads/*`, and Socket.IO on port `3000` (or `process.env.PORT`).

---

## Creating the First Organizer Admin

Public administrator registration is strictly disabled once an organizer account exists.

1. Start the server (`npm run dev` or `npm start`).
2. Visit `/admin/setup` (or click **Organizer Portal** -> you will be routed to `/admin/setup` automatically when no admin accounts exist).
3. Enter the organizer's **Name**, **Email**, and **Password** (minimum 6 characters).
4. Submit to create the `superadmin` account in MongoDB and receive an authenticated JWT session.
5. Subsequent logins use `/admin/login`. Password updates can be performed anytime from `/admin/profile`.

---

## Event Competition Workflow

1. **Create Puzzles (`/admin/puzzles/create`)**: Drag and drop PNG, JPG, JPEG, or WebP IT logos (up to 5 MB; auto-optimized client-side & via Cloudinary), preview the jigsaw cut overlay, and set default piece count & timer.
2. **Create a Game Round (`/admin/games/create`)**: Choose a puzzle, difficulty (`4`, `9`, `16`, `25`, `36`), countdown timer (`30s`, `60s`, `90s`, `120s`, or custom), scoring base/speed/penalty settings, and save as `Draft` or `Open Lobby (Waiting)`.
3. **Share Join Code & Link**: Share the 6-character game code or direct `/join/:code` link with competitors.
4. **Participants Join (`/join`)**: Participants enter the game code, their full name, and their participant/roll ID on their phones and wait in `/play/:gameCode/waiting`.
5. **Control Live Round (`/admin/games/:gameId`)**: Start, Pause, Resume, End, Cancel, or Reset rounds in real time while monitoring every participant's live piece progress.
6. **Leaderboard & Export (`/leaderboard`, `/admin/results`)**: Standings rank competitors by highest score first, with faster completion time as the tie-breaker. Organizers can export results as CSV or reset event scores between sessions.

---

## Backup & Mid-Event Recovery Guidance

- **Participant Browser Refresh / Disconnect**: Participant puzzle piece positions and lock states are saved locally in `sessionStorage` keyed to the game code, participant ID, and round seed, while progress counts and JWT session tokens persist in MongoDB and `localStorage`. Refreshing the browser restores the exact board state.
- **Rejoining from Another Device**: Participants can rejoin an active round via `/join` using the **exact same Name and Participant ID** to resume their server-side session (`409 Conflict` blocks mismatched names for the same ID).
- **Temporary Wi-Fi Drop**: During active play, an offline banner notifies the competitor and queues piece updates in memory, automatically flushing synced progress to the server upon reconnection.
- **Database Backup**: When running with external MongoDB (`MONGODB_URI`), take standard `mongodump` snapshots before and after finals rounds. When running in local/embedded mode, back up `.data/` and `./uploads/`.

---

## Deployment Instructions

1. Provision a MongoDB Atlas cluster (`MONGODB_URI`) and optional Cloudinary account (`CLOUDINARY_*`).
2. Set `NODE_ENV=production`, `PORT=3000` (or platform-assigned port), `JWT_SECRET`, and `MONGODB_URI` in your host environment (Render, Railway, Fly.io, or Docker/VPS).
3. Run `npm install && npm run build`.
4. Start the unified server with `npm start` (`tsx server.ts`).
5. Ensure WebSockets are enabled on your reverse proxy (e.g., Nginx `Upgrade` / `Connection` headers) so Socket.IO stays connected alongside HTTP polling fallback.

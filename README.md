# FlowForge

Visual workflow automation and AI agent builder monorepo.

## Repository Structure

```plaintext
FlowForge/
├── frontend/               # React + Vite + Tailwind + React Flow UI
├── backend/                # Node.js + Express + PostgreSQL auth & core APIs
├── engine/                 # TypeScript workflow execution engine & Socket.IO auth
├── ai/                     # Gemini API + ChromaDB agent services
├── docs/                   # API contracts and design references
├── docker-compose.yml      # Local PostgreSQL, Redis, and ChromaDB services
└── .env.example            # Environment variable template
```

## Prerequisites & Local Infrastructure

1. Copy `.env.example` to `.env` (and configure `backend/.env` as needed):
   ```powershell
   copy .env.example .env
   ```
2. Start PostgreSQL (`5432`), Redis (`6379`), and ChromaDB (`8002`):
   ```powershell
   docker compose up -d
   docker compose ps
   ```

## Running Each Module

### Backend (`backend/`)
1. Initialize the PostgreSQL schema (ensure `flowforge_postgres` is healthy):
   ```powershell
   cd backend
   Get-Content .\db\init.sql | docker exec -i flowforge_postgres psql -U flowforge -d flowforge_db
   ```
2. Install dependencies and start the API server (default port `5000`):
   ```powershell
   npm install
   npm run dev
   ```

### Frontend (`frontend/`)
```powershell
cd frontend
npm install
npm run dev
```
Runs the Vite dev server on port `8443` (`http://localhost:8443`).

### Execution Engine (`engine/`)
```powershell
cd engine
npm install
npm run typecheck
npm test
npm run dev
```
Runs the BullMQ execution worker (`flowforge-workflow-executions` queue) alongside TypeScript validation and Vitest tests.

### AI Integration (`ai/`)
```powershell
cd ai
npm install
npm run typecheck
npm run build
npm test
```
Requires `GEMINI_API_KEY` and `CHROMA_URL=http://localhost:8002` in `.env` (or `ai/.env`) for live Gemini template ranking; deterministic heuristic ranking runs cleanly offline as fallback.

## Backend ↔ Execution Engine Auth Contract

- Backend `users.id` is a PostgreSQL `SERIAL` integer (`backend/db/init.sql`) and JWT payloads sign `{ id, email }` (`backend/utils/tokenHelper.js`).
- Execution Engine `ExecutionAuthContext` (`engine/src/types/authContext.ts`) and `socketAuthMiddleware` (`engine/src/socket/socketAuth.ts`) expect `userId` as a `string`.
- When passing authenticated user identity from Backend to Engine, always serialize `userId: String(req.user.id)`.

## Branching Workflow

- `main`: Release-ready branch.
- `dev`: Integration branch (all feature and fix PRs target `dev`).
- Create feature/fix branches off `dev` (e.g., `feat/...` or `fix/...`), test locally, and open a PR into `dev`.

## Deployment (Render + Vercel + UptimeRobot)

- **Backend + Execution Engine + PostgreSQL + Redis (`render.yaml`):** Deploy as a Render Blueprint (`npm run build:render` / `npm run start:render`). Idempotent DB schema bootstrap runs automatically on boot and exposes `GET /health` for Render health checks and UptimeRobot keep-alive pings.
- **Frontend (`Frontend/vercel.json`):** Import the repository in Vercel with **Root Directory** set to `Frontend`, build command `npm run build`, output directory `dist`, and environment variable `VITE_API_URL` pointing to your Render service URL (`https://<your-render-service>.onrender.com`).

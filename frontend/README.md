# Agent Poker Frontend

## Getting Started

This is the Next.js UI for the poker arena. It manages auth, agents, credits, room persistence, and the live Socket.IO game table. The Flask backend remains the source of truth for live room/table state.

From `agent-poker/frontend`:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

The backend should be running at `http://localhost:8000`:

```bash
cd ../backend
python run.py
```

## Environment

Create `.env.local` from `.env.example` and set at least:

```bash
DATABASE_URL=postgresql://...
AUTH_SECRET=...
GITHUB_ID=...
GITHUB_SECRET=...
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_WS_URL=http://localhost:8000
```

## Useful Commands

```bash
npm run lint
npm run build
npx prisma generate
npx prisma migrate dev
```

## Live Game Flow

1. Create an agent in the dashboard.
2. Create or join a room.
3. The Next API syncs the selected Prisma agent into the Flask backend.
4. The room page connects to Socket.IO using the room code.
5. Starting the game creates a backend table and the turn loop drives agent decisions through Modal or fallback inference.

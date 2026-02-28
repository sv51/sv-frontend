/**
 * ═══════════════════════════════════════════════════════════════
 * POKER BACKEND — Complete Server Example
 * ═══════════════════════════════════════════════════════════════
 * 
 * Wires together:
 *   1. Express REST API  → frontend queries game state + inference
 *   2. WebSocket Server  → real-time gameplay events
 *   3. Inference Bridge   → AI bot decision-making
 *   4. Player Stats       → opponent modeling
 * 
 * Architecture:
 * 
 *   ┌─────────────┐     ┌──────────────────┐
 *   │  Frontend    │────▶│  WebSocket (WS)  │
 *   │  (React)     │     │  Real-time play   │
 *   └──────┬──────┘     └───────┬──────────┘
 *          │                    │
 *          │  REST              │  Events
 *          ▼                    ▼
 *   ┌─────────────┐     ┌──────────────────┐
 *   │  Express API │     │  Poker Engine    │
 *   │  /api/v1/*   │     │  (Game Rules)    │
 *   └──────┬──────┘     └───────┬──────────┘
 *          │                    │
 *          ▼                    ▼
 *   ┌──────────────────────────────────────┐
 *   │       Engine-Inference Bridge        │
 *   │  (Translates state ↔ decisions)      │
 *   └──────────────────┬───────────────────┘
 *                      │
 *                      ▼
 *   ┌──────────────────────────────────────┐
 *   │       Inference Service (ML)         │
 *   │  (External: Python/TF/PyTorch)       │
 *   └─────────────────────────────────────┘
 */

import http from 'http';
import { PokerTable, BlindLevel } from './models/PokerTable';
import { PokerPlayer } from './models/PokerPlayer';
import { PokerEngine, GameEvent } from './engine/PokerEngine';
import { GameType } from './enums/GameType';
import { setupPokerWebSocket } from './PokerWebSocket';
import { setupApi, ApiServices } from './api/setup';
import { TableRegistry } from './api/routes/game.routes';
import { EngineInferenceBridge } from './api/bridge/EngineInferenceBridge';
import { InferenceClient } from './api/services/InferenceClient';
import { PlayerStatsService } from './api/services/PlayerStatsService';

// ═══════════════════════════════════════════════════════════════
// TABLE REGISTRY (shared between WS + REST)
// ═══════════════════════════════════════════════════════════════

const tables = new Map<string, PokerTable>();
const engines = new Map<string, PokerEngine>();
const bridges = new Map<string, EngineInferenceBridge>();

const registry: TableRegistry = {
	getTable: (id) => tables.get(id),
	getEngine: (id) => engines.get(id),
	getAllTableIds: () => Array.from(tables.keys()),
};

// ═══════════════════════════════════════════════════════════════
// SETUP
// ═══════════════════════════════════════════════════════════════

const PORT = parseInt(process.env.PORT || '3001', 10);
const WS_PORT = parseInt(process.env.WS_PORT || '3002', 10);

async function main() {
	// ─── 1. Setup Express API ──────────────────────────────────
	const { app, inferenceClient, statsService }: ApiServices = setupApi(registry, {
		port: PORT,
		corsOrigins: ['http://localhost:3000', 'http://localhost:5173'],
		inference: {
			baseUrl: process.env.INFERENCE_URL || 'http://localhost:8080',
			timeoutMs: 5000,
			debug: true,
		},
	});

	// ─── 2. Start HTTP + API Server ────────────────────────────
	const apiServer = http.createServer(app);
	apiServer.listen(PORT, () => {
		console.log(`[Server] REST API running on http://localhost:${PORT}`);
		console.log(`[Server] Inference API: POST http://localhost:${PORT}/api/v1/inference/decide`);
		console.log(`[Server] Game State:    GET  http://localhost:${PORT}/api/v1/game/tables`);
		console.log(`[Server] Health:        GET  http://localhost:${PORT}/api/health`);
	});

	// ─── 3. Start WebSocket Server ─────────────────────────────
	const wsServer = http.createServer();
	setupPokerWebSocket(wsServer);
	wsServer.listen(WS_PORT, () => {
		console.log(`[Server] WebSocket running on ws://localhost:${WS_PORT}`);
	});

	// ─── 4. Check Inference Service Health ─────────────────────
	const health = await inferenceClient.checkHealth();
	if (health.status === 'healthy') {
		console.log(`[Server] Inference service: HEALTHY (model: ${health.model_id})`);
	} else {
		console.log(`[Server] Inference service: ${health.status.toUpperCase()} — fallback strategy active`);
	}

	console.log('\n[Server] ✅ Poker backend ready!\n');
}

// ═══════════════════════════════════════════════════════════════
// EXAMPLE: Creating a table with AI players
// ═══════════════════════════════════════════════════════════════

/**
 * Example helper to create a table with human + AI players.
 * In production, this would be called by the WebSocket handlers.
 */
export function createTableWithAI(
	tableId: string,
	humanPlayers: { id: string; name: string; chips: number }[],
	aiPlayerCount: number,
	blindLevel: BlindLevel,
	inferenceClient: InferenceClient,
	statsService: PlayerStatsService,
): { table: PokerTable; engine: PokerEngine; bridge: EngineInferenceBridge } {

	const table = new PokerTable(tableId, GameType.CASH, blindLevel);

	// Add human players
	humanPlayers.forEach((hp, i) => {
		const player = new PokerPlayer(hp.id, hp.name, hp.chips, i);
		table.addPlayer(player);
	});

	// Add AI players
	const aiIds: string[] = [];
	const aiNames = ['AlphaBot', 'PokerMind', 'DeepStack', 'NashBot', 'StrategyAI'];
	for (let i = 0; i < aiPlayerCount; i++) {
		const aiId = `ai-${i}-${Date.now()}`;
		const aiName = aiNames[i % aiNames.length];
		const aiPlayer = new PokerPlayer(aiId, aiName, 1000, humanPlayers.length + i);
		table.addPlayer(aiPlayer);
		aiIds.push(aiId);
	}

	// Create bridge
	const bridge = new EngineInferenceBridge(
		table,
		null as any, // Engine not created yet
		inferenceClient,
		statsService,
		{ aiPlayerIds: new Set(aiIds), aiActionDelayMs: 1500 },
	);

	// Create engine with bridge-wrapped event handler
	const engine = new PokerEngine(table, bridge.createEventHandler((event: GameEvent) => {
		// This is where you'd broadcast to WebSocket clients
		// For now, just log
		if (event.type === 'HAND_STARTED') console.log(`[Table ${tableId}] Hand #${event.handNumber} started`);
		if (event.type === 'PLAYER_ACTION') console.log(`[Table ${tableId}] ${event.playerName}: ${event.action} ${event.amount ?? ''}`);
		if (event.type === 'HAND_WINNER') console.log(`[Table ${tableId}] Winner(s):`, event.winners?.map((w: any) => `${w.playerName} ($${w.amount})`).join(', '));
	}));

	// Register
	tables.set(tableId, table);
	engines.set(tableId, engine);
	bridges.set(tableId, bridge);

	return { table, engine, bridge };
}

// ═══════════════════════════════════════════════════════════════
// RUN
// ═══════════════════════════════════════════════════════════════

main().catch(err => {
	console.error('[Server] Fatal error:', err);
	process.exit(1);
});

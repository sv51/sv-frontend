import { Router, Request, Response } from 'express';
import { PokerTable } from '../../models/PokerTable';
import { PokerEngine } from '../../engine/PokerEngine';
import { PlayerStatsService } from '../services/PlayerStatsService';

// ═══════════════════════════════════════════════════════════════
// Table registry — shared between WS and REST layers
// ═══════════════════════════════════════════════════════════════

export interface TableRegistry {
	getTable(tableId: string): PokerTable | undefined;
	getEngine(tableId: string): PokerEngine | undefined;
	getAllTableIds(): string[];
}

// ═══════════════════════════════════════════════════════════════
// FACTORY
// ═══════════════════════════════════════════════════════════════

export function createGameRoutes(
	registry: TableRegistry,
	statsService: PlayerStatsService,
): Router {
	const router = Router();

	// ─── GET /tables ──────────────────────────────────────────
	// List all active tables
	router.get('/tables', (_req: Request, res: Response) => {
		const tableIds = registry.getAllTableIds();
		const tables = tableIds.map(id => {
			const table = registry.getTable(id);
			if (!table) return null;
			return {
				id: table.id,
				gameType: table.gameType,
				state: table.state,
				playerCount: table.players.size,
				blindLevel: table.blindLevel,
				handNumber: table.handNumber,
			};
		}).filter(Boolean);

		res.json({ success: true, data: { tables, count: tables.length } });
	});

	// ─── GET /tables/:tableId ─────────────────────────────────
	// Get public table state
	router.get('/tables/:tableId', (req: Request, res: Response) => {
		const engine = registry.getEngine(req.params.tableId);
		if (!engine) {
			res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Table not found' } });
			return;
		}
		res.json({ success: true, data: engine.getGameState() });
	});

	// ─── GET /tables/:tableId/players ─────────────────────────
	// List players at a table
	router.get('/tables/:tableId/players', (req: Request, res: Response) => {
		const table = registry.getTable(req.params.tableId);
		if (!table) {
			res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Table not found' } });
			return;
		}

		const players = Array.from(table.players.values()).map(p => p.toJSON());
		res.json({ success: true, data: { players } });
	});

	// ─── GET /tables/:tableId/players/:playerId ───────────────
	// Get a specific player's public info
	router.get('/tables/:tableId/players/:playerId', (req: Request, res: Response) => {
		const engine = registry.getEngine(req.params.tableId);
		if (!engine) {
			res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Table not found' } });
			return;
		}

		const playerState = engine.getPlayerState(req.params.playerId);
		if (!playerState) {
			res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Player not found' } });
			return;
		}

		// Only return private info if there's an auth mechanism checking ownership
		// For now, return public info only
		const { holeCards, ...publicInfo } = playerState;
		res.json({ success: true, data: publicInfo });
	});

	// ─── GET /tables/:tableId/actions ─────────────────────────
	// Get available actions for the current player
	router.get('/tables/:tableId/actions/:playerId', (req: Request, res: Response) => {
		const engine = registry.getEngine(req.params.tableId);
		if (!engine) {
			res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Table not found' } });
			return;
		}

		const actions = engine.getAvailableActions(req.params.playerId);
		const currentPlayerId = engine.getCurrentPlayerId();

		res.json({
			success: true,
			data: {
				isYourTurn: currentPlayerId === req.params.playerId,
				currentPlayerId,
				...actions,
			},
		});
	});

	// ─── GET /stats/:playerId ─────────────────────────────────
	// Player statistics
	router.get('/stats/:playerId', (req: Request, res: Response) => {
		const stats = statsService.getStats(req.params.playerId);
		if (!stats) {
			res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'No stats for player' } });
			return;
		}
		res.json({ success: true, data: { player_id: req.params.playerId, stats } });
	});

	return router;
}

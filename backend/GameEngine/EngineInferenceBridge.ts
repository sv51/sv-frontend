import { v4 as uuidv4 } from 'uuid';
import { PokerTable } from '../../models/PokerTable';
import { PokerEngine, GameEvent } from '../../engine/PokerEngine';
import { PlayerAction } from '../../enums/PlayerAction';
import { InferenceClient } from '../services/InferenceClient';
import { StateSerializer, ActionHistoryTracker, gameStateToStreet } from '../services/StateSerializer';
import { PlayerStatsService } from '../services/PlayerStatsService';
import { DecisionResponse, Street } from '../types/inference.types';

// ═══════════════════════════════════════════════════════════════
// BRIDGE CONFIGURATION
// ═══════════════════════════════════════════════════════════════

export interface BridgeConfig {
	/** Player IDs that should be controlled by the inference AI */
	aiPlayerIds: Set<string>;
	/** Delay before AI acts (ms) — adds realism */
	aiActionDelayMs: number;
	/** Whether to auto-report hand results to inference */
	autoReportResults: boolean;
	/** Whether to track and update opponent stats */
	trackOpponentStats: boolean;
}

const DEFAULT_BRIDGE_CONFIG: BridgeConfig = {
	aiPlayerIds: new Set(),
	aiActionDelayMs: 1500,
	autoReportResults: true,
	trackOpponentStats: true,
};

// ═══════════════════════════════════════════════════════════════
// ENGINE-INFERENCE BRIDGE
// ═══════════════════════════════════════════════════════════════

/**
 * Bridges the PokerEngine and the Inference API.
 * 
 * Responsibilities:
 * - Listens to engine events
 * - Tracks action history for each hand
 * - Requests AI decisions when it's an AI player's turn
 * - Translates inference decisions back into engine actions
 * - Reports hand results for training/modeling
 * 
 * Usage:
 *   const bridge = new EngineInferenceBridge(table, engine, inferenceClient, config);
 *   // Now the bridge automatically handles AI player decisions
 */
export class EngineInferenceBridge {
	private table: PokerTable;
	private engine: PokerEngine;
	private inferenceClient: InferenceClient;
	private config: BridgeConfig;
	private serializer: StateSerializer;
	private actionTracker: ActionHistoryTracker;
	private statsService: PlayerStatsService;

	private currentHandId: string = '';
	private handStartTime: number = 0;

	// Original event handler from the engine (we wrap it)
	private originalEventHandler: ((event: GameEvent) => void) | null = null;

	constructor(
		table: PokerTable,
		engine: PokerEngine,
		inferenceClient: InferenceClient,
		statsService: PlayerStatsService,
		config?: Partial<BridgeConfig>,
	) {
		this.table = table;
		this.engine = engine;
		this.inferenceClient = inferenceClient;
		this.statsService = statsService;
		this.config = { ...DEFAULT_BRIDGE_CONFIG, ...config };

		this.actionTracker = new ActionHistoryTracker();
		this.serializer = new StateSerializer(
			this.actionTracker,
			statsService.getLookup(),
		);
	}

	/**
	 * Create an event handler that wraps the original and adds inference logic.
	 * Use this as the eventHandler when constructing the PokerEngine.
	 */
	createEventHandler(originalHandler: (event: GameEvent) => void): (event: GameEvent) => void {
		this.originalEventHandler = originalHandler;

		return (event: GameEvent) => {
			// Pass through to original handler first (broadcasts to clients)
			originalHandler(event);

			// Then handle inference-related logic
			this.handleEvent(event);
		};
	}

	// ─── Event Handling ────────────────────────────────────────

	private async handleEvent(event: GameEvent): Promise<void> {
		switch (event.type) {
			case 'HAND_STARTED':
				this.onHandStarted(event);
				break;

			case 'PLAYER_ACTION':
				this.onPlayerAction(event);
				break;

			case 'ACTION_REQUIRED':
				await this.onActionRequired(event);
				break;

			case 'SHOWDOWN':
				this.onShowdown(event);
				break;

			case 'HAND_WINNER':
				this.onHandWinner(event);
				break;

			case 'HAND_COMPLETE':
				await this.onHandComplete(event);
				break;
		}
	}

	private onHandStarted(event: GameEvent): void {
		this.currentHandId = uuidv4();
		this.handStartTime = Date.now();
		this.actionTracker.startHand(this.currentHandId);
	}

	private onPlayerAction(event: GameEvent): void {
		if (!this.currentHandId) return;

		const street = gameStateToStreet(this.table.state);
		this.actionTracker.recordAction(
			this.currentHandId,
			event.playerId,
			event.action?.toLowerCase() ?? 'unknown',
			event.amount ?? 0,
			street,
		);
	}

	private async onActionRequired(event: GameEvent): Promise<void> {
		const playerId = event.playerId;

		// Only auto-act for AI players
		if (!this.config.aiPlayerIds.has(playerId)) return;

		try {
			// Build the decision request
			const request = this.serializer.buildDecisionRequest(
				this.table,
				playerId,
				this.currentHandId,
			);

			// Get the decision from inference
			const decision = await this.inferenceClient.getDecision(request);

			// Add realistic delay
			if (this.config.aiActionDelayMs > 0) {
				const jitter = Math.random() * this.config.aiActionDelayMs * 0.5;
				await this.sleep(this.config.aiActionDelayMs + jitter);
			}

			// Translate and execute the action
			this.executeDecision(playerId, decision);

		} catch (error) {
			console.error(`[Bridge] Failed to get AI decision for ${playerId}:`, error);
			// Emergency fallback: fold
			this.engine.processPlayerAction(playerId, PlayerAction.FOLD);
		}
	}

	private onShowdown(_event: GameEvent): void {
		// Could be used for additional logging or analysis
	}

	private onHandWinner(event: GameEvent): void {
		// Track winners for reporting
	}

	private async onHandComplete(event: GameEvent): Promise<void> {
		if (!this.config.autoReportResults || !this.currentHandId) return;

		try {
			const winners = event.tableState?.players
				?.filter((p: any) => p.chips > 0)
				?.map((p: any) => ({
					playerId: p.id,
					amount: 0, // Would need actual win amounts from HAND_WINNER event
				})) ?? [];

			const report = this.serializer.buildHandResult(
				this.table,
				this.currentHandId,
				winners,
			);
			report.duration_ms = Date.now() - this.handStartTime;

			// Fire and forget
			this.inferenceClient.reportHandResult(report).catch(() => {});

			// Update opponent stats
			if (this.config.trackOpponentStats) {
				this.updateOpponentStats();
			}

		} catch (error) {
			console.error('[Bridge] Failed to report hand result:', error);
		} finally {
			this.actionTracker.clearHand(this.currentHandId);
			this.currentHandId = '';
		}
	}

	// ─── Decision Translation ──────────────────────────────────

	private executeDecision(playerId: string, decision: DecisionResponse): void {
		const actionMap: Record<string, PlayerAction> = {
			'fold': PlayerAction.FOLD,
			'check': PlayerAction.CHECK,
			'call': PlayerAction.CALL,
			'raise': PlayerAction.RAISE,
			'all_in': PlayerAction.ALL_IN,
		};

		const engineAction = actionMap[decision.action.toLowerCase()];
		if (!engineAction) {
			console.error(`[Bridge] Unknown inference action: ${decision.action}, folding`);
			this.engine.processPlayerAction(playerId, PlayerAction.FOLD);
			return;
		}

		const result = this.engine.processPlayerAction(playerId, engineAction, decision.amount);

		if (!result.success) {
			console.error(`[Bridge] Action ${decision.action} failed: ${result.error}. Trying fallback...`);
			// Try simpler actions as fallback
			const fallbacks = [PlayerAction.CHECK, PlayerAction.CALL, PlayerAction.FOLD];
			for (const fb of fallbacks) {
				const fbResult = this.engine.processPlayerAction(playerId, fb);
				if (fbResult.success) break;
			}
		}
	}

	// ─── Opponent Stats Update ─────────────────────────────────

	private updateOpponentStats(): void {
		const history = this.actionTracker.getHistory(this.currentHandId);
		const playerIds = new Set(history.map(a => a.player_id));

		for (const playerId of playerIds) {
			const playerActions = history.filter(a => a.player_id === playerId);
			const preflopActions = playerActions.filter(a => a.street === 'preflop');
			const isVoluntary = preflopActions.some(a =>
				['call', 'raise', 'all_in'].includes(a.action)
			);
			const preflopRaised = preflopActions.some(a => a.action === 'raise');

			// Check if they went to showdown (they'd have actions on river or be in showdown)
			const wentToShowdown = playerActions.some(a => a.street === 'river') &&
				!playerActions.some(a => a.action === 'fold');

			this.statsService.recordHand(
				playerId,
				playerActions,
				wentToShowdown,
				isVoluntary,
				preflopRaised,
			);
		}
	}

	// ─── Public API ────────────────────────────────────────────

	/** Add a player ID to be controlled by AI */
	addAiPlayer(playerId: string): void {
		this.config.aiPlayerIds.add(playerId);
	}

	/** Remove a player from AI control */
	removeAiPlayer(playerId: string): void {
		this.config.aiPlayerIds.delete(playerId);
	}

	/** Check if a player is AI-controlled */
	isAiPlayer(playerId: string): boolean {
		return this.config.aiPlayerIds.has(playerId);
	}

	/** Get the action tracker (for use in other services) */
	getActionTracker(): ActionHistoryTracker {
		return this.actionTracker;
	}

	/** Get the state serializer */
	getSerializer(): StateSerializer {
		return this.serializer;
	}

	/** Get current hand ID */
	getCurrentHandId(): string {
		return this.currentHandId;
	}

	// ─── Helpers ───────────────────────────────────────────────

	private sleep(ms: number): Promise<void> {
		return new Promise(resolve => setTimeout(resolve, ms));
	}
}

import { v4 as uuidv4 } from 'uuid';
import { PokerTable } from '../../models/PokerTable';
import { PokerPlayer } from '../../models/PokerPlayer';
import { Card } from '../../models/Card';
import { GameState } from '../../enums/GameState';
import { PlayerAction } from '../../enums/PlayerAction';
import {
	DecisionRequest,
	Street,
	LegalAction,
	PublicState,
	PrivateState,
	BettingAction,
	StreetSummary,
	OpponentProfile,
	CardNotation,
	HandResultReport,
	HandWinner,
	ShowdownHand,
	SidePotInfo,
	RequestMeta,
} from '../types/inference.types';
import { HandEvaluator } from '../../engine/HandEvaluator';

// ─── Action History Tracker ────────────────────────────────────
// The engine doesn't persist a full action log by default, 
// so this service keeps track of it per-hand.

export class ActionHistoryTracker {
	private history: Map<string, BettingAction[]> = new Map(); // handId -> actions
	private sequence: Map<string, number> = new Map();         // handId -> counter

	startHand(handId: string): void {
		this.history.set(handId, []);
		this.sequence.set(handId, 0);
	}

	recordAction(handId: string, playerId: string, action: string, amount: number, street: Street): void {
		const actions = this.history.get(handId) ?? [];
		const seq = this.sequence.get(handId) ?? 0;
		actions.push({
			player_id: playerId,
			action,
			amount,
			street,
			timestamp: Date.now(),
			sequence: seq,
		});
		this.history.set(handId, actions);
		this.sequence.set(handId, seq + 1);
	}

	getHistory(handId: string): BettingAction[] {
		return this.history.get(handId) ?? [];
	}

	getStreetHistory(handId: string, street: Street): BettingAction[] {
		return this.getHistory(handId).filter(a => a.street === street);
	}

	clearHand(handId: string): void {
		this.history.delete(handId);
		this.sequence.delete(handId);
	}
}

// ─── Card Notation ─────────────────────────────────────────────

/** Convert engine Card to shorthand notation: "As", "Th", "2c" etc. */
export function cardToNotation(card: Card): CardNotation {
	const rankMap: Record<string, string> = {
		'2': '2', '3': '3', '4': '4', '5': '5', '6': '6',
		'7': '7', '8': '8', '9': '9', '10': 'T',
		'J': 'J', 'Q': 'Q', 'K': 'K', 'A': 'A',
	};
	const suitMap: Record<string, string> = {
		'hearts': 'h', 'diamonds': 'd', 'clubs': 'c', 'spades': 's',
	};
	return `${rankMap[card.rank]}${suitMap[card.suit]}`;
}

/** Convert multiple cards */
export function cardsToNotation(cards: Card[]): CardNotation[] {
	return cards.map(cardToNotation);
}

// ─── State → Street Mapping ────────────────────────────────────

export function gameStateToStreet(state: GameState): Street {
	switch (state) {
		case GameState.PRE_FLOP: return 'preflop';
		case GameState.FLOP: return 'flop';
		case GameState.TURN: return 'turn';
		case GameState.RIVER: return 'river';
		default: return 'preflop';
	}
}

// ─── Legal Actions Builder ─────────────────────────────────────

export function buildLegalActions(player: PokerPlayer, table: PokerTable): LegalAction[] {
	const available = player.getAvailableActions(table.currentBet, table.minRaise);
	const actions: LegalAction[] = [];

	for (const action of available) {
		switch (action) {
			case PlayerAction.FOLD:
				actions.push({ action: 'fold' });
				break;

			case PlayerAction.CHECK:
				actions.push({ action: 'check' });
				break;

			case PlayerAction.CALL: {
				const callAmount = Math.min(table.currentBet - player.currentBet, player.chips);
				actions.push({ action: 'call', amount: callAmount });
				break;
			}

			case PlayerAction.RAISE:
				if (table.currentBet === 0) {
					// Opening bet scenario
					actions.push({
						action: 'raise',
						min: Math.min(table.blindLevel.bigBlind, player.chips),
						max: player.chips,
					});
				} else {
					actions.push({
						action: 'raise',
						min: Math.min(table.minRaise, player.currentBet + player.chips),
						max: player.currentBet + player.chips,
					});
				}
				break;

			case PlayerAction.ALL_IN:
				actions.push({ action: 'all_in', amount: player.chips });
				break;
		}
	}

	return actions;
}

// ─── Public State Builder ──────────────────────────────────────

export function buildPublicState(
	table: PokerTable,
	handId: string,
	actionTracker: ActionHistoryTracker
): PublicState {
	const stacks: Record<string, number> = {};
	const positions: Record<string, number> = {};

	for (const [id, player] of table.players) {
		stacks[id] = player.chips;
		positions[id] = player.seatIndex;
	}

	const dealerId = table.seatOrder[table.dealerIndex] ?? '';
	const sbId = table.seatOrder[table.smallBlindIndex] ?? '';
	const bbId = table.seatOrder[table.bigBlindIndex] ?? '';

	const bettingHistory = actionTracker.getHistory(handId);
	const currentStreet = gameStateToStreet(table.state);

	// Build per-street summaries
	const streets: Street[] = ['preflop', 'flop', 'turn', 'river'];
	const streetSummaries: StreetSummary[] = [];
	let runningPot = 0;

	for (const street of streets) {
		const streetActions = bettingHistory.filter(a => a.street === street);
		if (streetActions.length === 0 && street !== currentStreet) continue;
		
		const streetTotal = streetActions.reduce((sum, a) => sum + a.amount, 0);
		runningPot += streetTotal;
		
		streetSummaries.push({
			street,
			actions: streetActions,
			pot_at_end: runningPot,
		});

		if (street === currentStreet) break;
	}

	// Build side pots
	const sidePots: SidePotInfo[] = table.sidePots.map(sp => ({
		amount: sp.amount,
		eligible_player_ids: sp.eligiblePlayerIds,
	}));

	// Calculate total pot including current bets
	let totalPot = table.pot;
	for (const player of table.players.values()) {
		totalPot += player.currentBet;
	}

	return {
		pot: totalPot,
		main_pot: table.pot,
		side_pots: sidePots,
		board: cardsToNotation(table.communityCards),
		stacks,
		positions,
		dealer_id: dealerId,
		sb_id: sbId,
		bb_id: bbId,
		big_blind: table.blindLevel.bigBlind,
		small_blind: table.blindLevel.smallBlind,
		ante: table.blindLevel.ante ?? 0,
		active_player_count: table.getActivePlayerCount(),
		total_player_count: table.players.size,
		betting_history: bettingHistory,
		street_summaries: streetSummaries,
		current_bet: table.currentBet,
		min_raise: table.minRaise,
	};
}

// ─── Private State Builder ─────────────────────────────────────

export function buildPrivateState(player: PokerPlayer, communityCards: Card[]): PrivateState {
	const holeNotation = cardsToNotation(player.holeCards);

	const privateState: PrivateState = {
		hole_cards: holeNotation,
	};

	// If there are community cards, compute hand strength
	if (communityCards.length >= 3) {
		try {
			const allCards = [...player.holeCards, ...communityCards];
			const handResult = HandEvaluator.evaluate(allCards);
			privateState.hand_strength = {
				current_hand: handResult.rankName,
				best_five: cardsToNotation(handResult.bestCards),
			};
		} catch {
			// Silently skip if evaluation fails
		}
	}

	return privateState;
}

// ─── Opponent Profiles Builder ─────────────────────────────────

/** 
 * Build opponent profiles. Stats come from an external tracker 
 * (PlayerStatsService), which is injected.
 */
export function buildOpponentProfiles(
	table: PokerTable,
	excludePlayerId: string,
	statsLookup?: (playerId: string) => OpponentProfile | undefined
): OpponentProfile[] {
	const opponents: OpponentProfile[] = [];

	for (const [id, player] of table.players) {
		if (id === excludePlayerId) continue;
		if (!player.isInHand()) continue;

		const profile: OpponentProfile = {
			player_id: id,
			display_name: player.name,
		};

		// Attach stats if available
		if (statsLookup) {
			const existing = statsLookup(id);
			if (existing?.stats) {
				profile.stats = existing.stats;
			}
		}

		opponents.push(profile);
	}

	return opponents;
}

// ═══════════════════════════════════════════════════════════════
// MAIN SERIALIZER — Builds the full DecisionRequest
// ═══════════════════════════════════════════════════════════════

export class StateSerializer {
	private actionTracker: ActionHistoryTracker;
	private statsLookup?: (playerId: string) => OpponentProfile | undefined;

	constructor(
		actionTracker: ActionHistoryTracker,
		statsLookup?: (playerId: string) => OpponentProfile | undefined
	) {
		this.actionTracker = actionTracker;
		this.statsLookup = statsLookup;
	}

	/**
	 * Build a full DecisionRequest from the current engine state.
	 * Call this when the engine emits ACTION_REQUIRED.
	 */
	buildDecisionRequest(
		table: PokerTable,
		playerId: string,
		handId: string,
	): DecisionRequest {
		const player = table.players.get(playerId);
		if (!player) throw new Error(`Player ${playerId} not found in table`);

		const street = gameStateToStreet(table.state);

		return {
			game_id: table.id,
			hand_id: handId,
			street,
			player_id: playerId,
			legal_actions: buildLegalActions(player, table),
			public_state: buildPublicState(table, handId, this.actionTracker),
			private_state: buildPrivateState(player, table.communityCards),
			opponents: buildOpponentProfiles(table, playerId, this.statsLookup),
			meta: {
				timestamp: Date.now(),
				request_id: uuidv4(),
				timeout_ms: table.actionTimeoutSeconds * 1000,
				game_type: table.gameType === 'TOURNAMENT' ? 'tournament' : 'cash',
				hand_number: table.handNumber,
			},
		};
	}

	/**
	 * Build a HandResultReport after a hand completes.
	 * Useful for training data / opponent modeling updates.
	 */
	buildHandResult(
		table: PokerTable,
		handId: string,
		winners: { playerId: string; amount: number; handRank?: string }[],
		showdownData?: { playerId: string; holeCards: Card[]; bestCards: Card[]; handRank: string }[]
	): HandResultReport {
		const handWinners: HandWinner[] = winners.map(w => ({
			player_id: w.playerId,
			amount_won: w.amount,
			hand_rank: w.handRank,
		}));

		let showdownHands: ShowdownHand[] | undefined;
		if (showdownData) {
			showdownHands = showdownData.map(s => ({
				player_id: s.playerId,
				hole_cards: cardsToNotation(s.holeCards),
				best_hand: cardsToNotation(s.bestCards),
				hand_rank: s.handRank,
			}));
		}

		return {
			game_id: table.id,
			hand_id: handId,
			winners: handWinners,
			showdown_hands: showdownHands,
			action_log: this.actionTracker.getHistory(handId),
			board: cardsToNotation(table.communityCards),
			total_pot: table.pot,
			duration_ms: 0, // Caller should set this
		};
	}
}

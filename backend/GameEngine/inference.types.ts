// ═══════════════════════════════════════════════════════════════
// POLICY INFERENCE API — Type Definitions
// Engine → Inference service communication protocol
// ═══════════════════════════════════════════════════════════════

// ─── Street / Round ────────────────────────────────────────────

export type Street = 'preflop' | 'flop' | 'turn' | 'river';

// ─── Legal Actions ─────────────────────────────────────────────

/**
 * Represents a legal action a player can take.
 * 
 * Examples:
 *   { action: 'fold' }
 *   { action: 'check' }
 *   { action: 'call', amount: 20 }
 *   { action: 'raise', min: 40, max: 500 }
 *   { action: 'all_in', amount: 350 }
 */
export interface LegalAction {
	action: 'fold' | 'check' | 'call' | 'raise' | 'all_in';
	amount?: number;       // Fixed amount (call, all_in)
	min?: number;          // Minimum amount (bet, raise)
	max?: number;          // Maximum amount (bet, raise)
}

// ─── Card Representation ───────────────────────────────────────

/** Shorthand card notation: e.g. "As" = Ace of spades, "Th" = Ten of hearts */
export type CardNotation = string;

// ─── Betting History ───────────────────────────────────────────

export interface BettingAction {
	player_id: string;
	action: string;        // fold, check, call, bet, raise, all_in
	amount: number;
	street: Street;
	timestamp: number;     // Unix ms
	sequence: number;      // Order within the hand (0-indexed)
}

// ─── Opponent Profile ──────────────────────────────────────────

export interface OpponentProfile {
	player_id: string;
	display_name?: string;
	/** Statistical profile (optional, populated over time) */
	stats?: OpponentStats;
}

export interface OpponentStats {
	vpip?: number;             // Voluntarily Put $ In Pot (0-1)
	pfr?: number;              // Pre-Flop Raise % (0-1)
	aggression_factor?: number; // (bets + raises) / calls
	wtsd?: number;             // Went To ShowDown % (0-1)
	hands_played?: number;     // Sample size
	three_bet_pct?: number;    // 3-bet % (0-1)
	fold_to_cbet?: number;     // Fold to continuation bet % (0-1)
	cbet_pct?: number;         // C-bet frequency (0-1)
}

// ─── Public State ──────────────────────────────────────────────

export interface PublicState {
	/** Current pot size (total across all pots) */
	pot: number;
	/** Main pot amount */
	main_pot: number;
	/** Side pots (if any all-in situations) */
	side_pots: SidePotInfo[];
	/** Community cards on the board (CardNotation[]) */
	board: CardNotation[];
	/** All player stack sizes: { player_id: chip_count } */
	stacks: Record<string, number>;
	/** Positions at table: { player_id: seat_index } */
	positions: Record<string, number>;
	/** Dealer button player_id */
	dealer_id: string;
	/** Small blind player_id */
	sb_id: string;
	/** Big blind player_id */
	bb_id: string;
	/** Current big blind amount */
	big_blind: number;
	/** Current small blind amount */
	small_blind: number;
	/** Ante amount (0 if none) */
	ante: number;
	/** Number of players still in the hand (not folded) */
	active_player_count: number;
	/** Total players at the table */
	total_player_count: number;
	/** Full betting history for this hand */
	betting_history: BettingAction[];
	/** Per-street betting summary */
	street_summaries: StreetSummary[];
	/** Current bet to match */
	current_bet: number;
	/** Minimum raise-to amount */
	min_raise: number;
}

export interface SidePotInfo {
	amount: number;
	eligible_player_ids: string[];
}

export interface StreetSummary {
	street: Street;
	actions: BettingAction[];
	pot_at_end: number;
}

// ─── Private State ─────────────────────────────────────────────

export interface PrivateState {
	/** Player's hole cards in CardNotation */
	hole_cards: CardNotation[];
	/** Pre-computed hand strength (optional, engine can provide) */
	hand_strength?: HandStrengthInfo;
}

export interface HandStrengthInfo {
	/** Current hand rank name (e.g., "One Pair", "Flush") */
	current_hand?: string;
	/** Best 5-card combo notation */
	best_five?: CardNotation[];
	/** Estimated equity vs random hands (0-1), if computed */
	equity_estimate?: number;
}

// ═══════════════════════════════════════════════════════════════
// DECISION REQUEST (Engine → Inference)
// ═══════════════════════════════════════════════════════════════

export interface DecisionRequest {
	/** Unique game/table identifier */
	game_id: string;
	/** Unique hand identifier */
	hand_id: string;
	/** Current street */
	street: Street;
	/** Player who needs to act */
	player_id: string;
	/** Actions the player is legally allowed to take */
	legal_actions: LegalAction[];
	/** All publicly visible game state */
	public_state: PublicState;
	/** Player's private information (hole cards) */
	private_state: PrivateState;
	/** Information about opponents */
	opponents: OpponentProfile[];
	/** Request metadata */
	meta: RequestMeta;
}

export interface RequestMeta {
	/** Timestamp of the request */
	timestamp: number;
	/** Request ID for tracing */
	request_id: string;
	/** Maximum response time in ms (for time-sensitive decisions) */
	timeout_ms?: number;
	/** Game type context */
	game_type: 'cash' | 'tournament';
	/** Hand number within the session */
	hand_number: number;
}

// ═══════════════════════════════════════════════════════════════
// DECISION RESPONSE (Inference → Engine)
// ═══════════════════════════════════════════════════════════════

export interface DecisionResponse {
	/** The chosen action */
	action: string;
	/** Amount (for bet/raise/call/all_in) */
	amount?: number;
	/** Confidence in the decision (0-1) */
	confidence: number;
	/** Full action probability distribution */
	action_probabilities: ActionProbability[];
	/** Reasoning chain (optional, for debugging/display) */
	reasoning?: string;
	/** Response metadata */
	meta: ResponseMeta;
}

export interface ActionProbability {
	action: string;
	amount?: number;
	probability: number;
}

export interface ResponseMeta {
	/** Echo back the request_id */
	request_id: string;
	/** Model/strategy identifier */
	model_id: string;
	/** Inference latency in ms */
	latency_ms: number;
	/** Model version */
	model_version?: string;
}

// ═══════════════════════════════════════════════════════════════
// BATCH / MULTI-HAND REQUESTS
// ═══════════════════════════════════════════════════════════════

export interface BatchDecisionRequest {
	requests: DecisionRequest[];
}

export interface BatchDecisionResponse {
	responses: DecisionResponse[];
}

// ═══════════════════════════════════════════════════════════════
// HAND RESULT REPORTING (Engine → Inference, for training)
// ═══════════════════════════════════════════════════════════════

export interface HandResultReport {
	game_id: string;
	hand_id: string;
	/** Winners and their payouts */
	winners: HandWinner[];
	/** All showdown hands (if showdown occurred) */
	showdown_hands?: ShowdownHand[];
	/** Complete action log */
	action_log: BettingAction[];
	/** Board cards */
	board: CardNotation[];
	/** Pot details */
	total_pot: number;
	/** Duration of the hand in ms */
	duration_ms: number;
}

export interface HandWinner {
	player_id: string;
	amount_won: number;
	hand_rank?: string;
	cards_shown?: CardNotation[];
}

export interface ShowdownHand {
	player_id: string;
	hole_cards: CardNotation[];
	best_hand: CardNotation[];
	hand_rank: string;
}

// ═══════════════════════════════════════════════════════════════
// OPPONENT MODELING UPDATE
// ═══════════════════════════════════════════════════════════════

export interface OpponentModelUpdate {
	player_id: string;
	game_id: string;
	/** Incremental stat updates */
	stats_delta: Partial<OpponentStats>;
	/** Recent notable actions for pattern detection */
	recent_actions: BettingAction[];
}

// ═══════════════════════════════════════════════════════════════
// HEALTH & STATUS
// ═══════════════════════════════════════════════════════════════

export interface InferenceHealthStatus {
	status: 'healthy' | 'degraded' | 'down';
	model_loaded: boolean;
	model_id: string;
	model_version: string;
	avg_latency_ms: number;
	uptime_seconds: number;
	requests_served: number;
}

// ═══════════════════════════════════════════════════════════════
// API ERROR
// ═══════════════════════════════════════════════════════════════

export interface ApiError {
	error: string;
	code: string;
	details?: any;
	request_id?: string;
}

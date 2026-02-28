import {
	DecisionRequest,
	DecisionResponse,
	BatchDecisionRequest,
	BatchDecisionResponse,
	HandResultReport,
	OpponentModelUpdate,
	InferenceHealthStatus,
	ActionProbability,
} from '../types/inference.types';

// ─── Configuration ─────────────────────────────────────────────

export interface InferenceClientConfig {
	/** Base URL of the inference service */
	baseUrl: string;
	/** Request timeout in ms */
	timeoutMs: number;
	/** Number of retries on failure */
	maxRetries: number;
	/** Retry delay in ms (exponential backoff base) */
	retryDelayMs: number;
	/** API key for authentication (optional) */
	apiKey?: string;
	/** Enable request/response logging */
	debug: boolean;
}

const DEFAULT_CONFIG: InferenceClientConfig = {
	baseUrl: process.env.INFERENCE_SERVICE_URL || 'http://localhost:8080',
	timeoutMs: 5000,
	maxRetries: 2,
	retryDelayMs: 200,
	debug: process.env.NODE_ENV === 'development',
};

// ─── Metrics Collector ─────────────────────────────────────────

interface InferenceMetrics {
	totalRequests: number;
	successfulRequests: number;
	failedRequests: number;
	fallbacksUsed: number;
	avgLatencyMs: number;
	p95LatencyMs: number;
	latencies: number[];
}

// ═══════════════════════════════════════════════════════════════
// INFERENCE CLIENT
// ═══════════════════════════════════════════════════════════════

export class InferenceClient {
	private config: InferenceClientConfig;
	private metrics: InferenceMetrics;
	private isServiceHealthy: boolean = true;
	private lastHealthCheck: number = 0;
	private healthCheckIntervalMs: number = 30000;

	constructor(config?: Partial<InferenceClientConfig>) {
		this.config = { ...DEFAULT_CONFIG, ...config };
		this.metrics = {
			totalRequests: 0,
			successfulRequests: 0,
			failedRequests: 0,
			fallbacksUsed: 0,
			avgLatencyMs: 0,
			p95LatencyMs: 0,
			latencies: [],
		};
	}

	// ─── Core Decision API ─────────────────────────────────────

	/**
	 * Request a decision from the inference service.
	 * Falls back to a rule-based strategy if the service is unavailable.
	 */
	async getDecision(request: DecisionRequest): Promise<DecisionResponse> {
		const startTime = Date.now();
		this.metrics.totalRequests++;

		try {
			// Try the inference service first
			if (this.isServiceHealthy) {
				const response = await this.postWithRetry<DecisionResponse>(
					'/api/v1/inference/decide',
					request,
					request.meta.timeout_ms ?? this.config.timeoutMs
				);

				this.recordLatency(Date.now() - startTime);
				this.metrics.successfulRequests++;
				return response;
			}
		} catch (error) {
			this.metrics.failedRequests++;
			if (this.config.debug) {
				console.error(`[InferenceClient] Service call failed:`, error);
			}
			// Mark as unhealthy, will re-check periodically
			this.isServiceHealthy = false;
		}

		// Fallback to rule-based strategy
		this.metrics.fallbacksUsed++;
		return this.getFallbackDecision(request, Date.now() - startTime);
	}

	/**
	 * Batch decision request (for multi-table / multi-agent scenarios).
	 */
	async getBatchDecisions(requests: DecisionRequest[]): Promise<DecisionResponse[]> {
		try {
			const batch: BatchDecisionRequest = { requests };
			const response = await this.postWithRetry<BatchDecisionResponse>(
				'/api/v1/inference/decide/batch',
				batch,
				this.config.timeoutMs * 2
			);
			return response.responses;
		} catch {
			// Fallback: process each individually
			return Promise.all(requests.map(r => this.getDecision(r)));
		}
	}

	// ─── Reporting / Training ──────────────────────────────────

	/**
	 * Report hand results to the inference service (for training/modeling).
	 * Fire-and-forget, non-blocking.
	 */
	async reportHandResult(report: HandResultReport): Promise<void> {
		try {
			await this.postWithRetry(
				'/api/v1/inference/report/hand',
				report,
				this.config.timeoutMs
			);
		} catch (error) {
			if (this.config.debug) {
				console.error(`[InferenceClient] Failed to report hand result:`, error);
			}
			// Non-critical — don't throw
		}
	}

	/**
	 * Update opponent model with new observations.
	 */
	async updateOpponentModel(update: OpponentModelUpdate): Promise<void> {
		try {
			await this.postWithRetry(
				'/api/v1/inference/opponents/update',
				update,
				this.config.timeoutMs
			);
		} catch (error) {
			if (this.config.debug) {
				console.error(`[InferenceClient] Failed to update opponent model:`, error);
			}
		}
	}

	// ─── Health Check ──────────────────────────────────────────

	async checkHealth(): Promise<InferenceHealthStatus> {
		try {
			const status = await this.getWithTimeout<InferenceHealthStatus>(
				'/api/v1/inference/health',
				3000
			);
			this.isServiceHealthy = status.status === 'healthy';
			this.lastHealthCheck = Date.now();
			return status;
		} catch {
			this.isServiceHealthy = false;
			return {
				status: 'down',
				model_loaded: false,
				model_id: 'unknown',
				model_version: 'unknown',
				avg_latency_ms: 0,
				uptime_seconds: 0,
				requests_served: 0,
			};
		}
	}

	/** Get collected metrics */
	getMetrics(): InferenceMetrics {
		return { ...this.metrics };
	}

	// ═══════════════════════════════════════════════════════════
	// FALLBACK STRATEGY (Rule-based)
	// ═══════════════════════════════════════════════════════════

	/**
	 * Simple rule-based fallback when the inference service is unavailable.
	 * Implements a tight-aggressive baseline strategy.
	 */
	private getFallbackDecision(request: DecisionRequest, elapsedMs: number): DecisionResponse {
		const { legal_actions, public_state, private_state, street } = request;
		const legalActionNames = legal_actions.map(a => a.action);

		let chosenAction = 'fold';
		let chosenAmount: number | undefined;
		let confidence = 0.3; // Low confidence for fallback

		const potOdds = this.calculatePotOdds(request);
		const positionStrength = this.getPositionStrength(request);
		const handCategory = this.categorizeHoleCards(private_state.hole_cards);

		// ── Pre-flop Strategy ──
		if (street === 'preflop') {
			if (handCategory === 'premium') {
				// AA, KK, QQ, AKs — raise or re-raise
				if (legalActionNames.includes('raise')) {
					chosenAction = 'raise';
					const raiseAction = legal_actions.find(a => a.action === 'raise')!;
					chosenAmount = Math.min((raiseAction.min ?? 0) * 2.5, raiseAction.max ?? Infinity);
					confidence = 0.85;
				} else if (legalActionNames.includes('call')) {
					chosenAction = 'call';
					confidence = 0.8;
				}
			} else if (handCategory === 'strong') {
				// JJ, TT, AK, AQs — raise or call
				if (public_state.current_bet <= public_state.big_blind * 3 && legalActionNames.includes('raise')) {
					chosenAction = 'raise';
					const raiseAction = legal_actions.find(a => a.action === 'raise')!;
					chosenAmount = raiseAction.min;
					confidence = 0.65;
				} else if (legalActionNames.includes('call')) {
					chosenAction = 'call';
					confidence = 0.6;
				}
			} else if (handCategory === 'playable') {
				// Suited connectors, medium pairs — call or check
				if (legalActionNames.includes('check')) {
					chosenAction = 'check';
					confidence = 0.5;
				} else if (public_state.current_bet <= public_state.big_blind * 2 && legalActionNames.includes('call')) {
					chosenAction = 'call';
					confidence = 0.4;
				}
			}
			// Everything else: fold (already default)
		}

		// ── Post-flop Strategy ──
		else {
			const hasHand = private_state.hand_strength?.current_hand;
			const strongHands = ['Four of a Kind', 'Full House', 'Flush', 'Straight', 'Three of a Kind'];
			const mediumHands = ['Two Pair', 'One Pair'];

			if (hasHand && strongHands.includes(hasHand)) {
				// Strong hand — raise
				if (legalActionNames.includes('raise')) {
					chosenAction = 'raise';
					const raiseAction = legal_actions.find(a => a.action === 'raise')!;
					if (public_state.current_bet === 0) {
						// Opening bet via raise
						chosenAmount = Math.floor(public_state.pot * 0.66);
						chosenAmount = Math.max(raiseAction.min ?? 0, Math.min(chosenAmount, raiseAction.max ?? Infinity));
					} else {
						chosenAmount = Math.floor(public_state.current_bet * 2.5);
						chosenAmount = Math.max(raiseAction.min ?? 0, Math.min(chosenAmount, raiseAction.max ?? Infinity));
					}
					confidence = 0.75;
				} else if (legalActionNames.includes('call')) {
					chosenAction = 'call';
					confidence = 0.7;
				}
			} else if (hasHand && mediumHands.includes(hasHand)) {
				// Medium hand — check/call, maybe bet
				if (legalActionNames.includes('check')) {
					chosenAction = 'check';
					confidence = 0.5;
				} else if (legalActionNames.includes('call') && potOdds > 0.3) {
					chosenAction = 'call';
					confidence = 0.45;
				}
			} else {
				// Weak hand — check or fold
				if (legalActionNames.includes('check')) {
					chosenAction = 'check';
					confidence = 0.4;
				}
				// else fold (default)
			}
		}

		// Build probability distribution
		const actionProbs: ActionProbability[] = legal_actions.map(la => ({
			action: la.action,
			amount: la.amount ?? la.min,
			probability: la.action === chosenAction ? confidence : (1 - confidence) / (legal_actions.length - 1),
		}));

		return {
			action: chosenAction,
			amount: chosenAmount ?? legal_actions.find(a => a.action === chosenAction)?.amount,
			confidence,
			action_probabilities: actionProbs,
			reasoning: `[Fallback] ${handCategory} hand, pot odds ${potOdds.toFixed(2)}, position ${positionStrength}`,
			meta: {
				request_id: request.meta.request_id,
				model_id: 'fallback-rule-based-v1',
				latency_ms: elapsedMs,
				model_version: '1.0.0',
			},
		};
	}

	// ─── Fallback Helpers ──────────────────────────────────────

	private categorizeHoleCards(holeCards: string[]): 'premium' | 'strong' | 'playable' | 'weak' {
		if (holeCards.length !== 2) return 'weak';

		const [c1, c2] = holeCards;
		const r1 = c1[0], r2 = c2[0];
		const s1 = c1[1], s2 = c2[1];
		const suited = s1 === s2;

		const rankOrder = '23456789TJQKA';
		const v1 = rankOrder.indexOf(r1);
		const v2 = rankOrder.indexOf(r2);
		const high = Math.max(v1, v2);
		const low = Math.min(v1, v2);
		const isPair = r1 === r2;
		const gap = high - low;

		// Premium: AA, KK, QQ, AKs
		if (isPair && high >= 10) return 'premium'; // QQ+
		if (high === 12 && low === 11 && suited) return 'premium'; // AKs

		// Strong: JJ, TT, AK, AQs, AJs, KQs
		if (isPair && high >= 8) return 'strong'; // TT+
		if (high === 12 && low === 11) return 'strong'; // AK offsuit
		if (high === 12 && low >= 9 && suited) return 'strong'; // AQs, AJs, ATs
		if (high === 11 && low === 10 && suited) return 'strong'; // KQs

		// Playable: medium pairs, suited connectors, broadway
		if (isPair && high >= 4) return 'playable'; // 66+
		if (suited && gap <= 2 && low >= 4) return 'playable'; // Suited connectors 56s+
		if (high >= 9 && low >= 8) return 'playable'; // Broadway combos

		return 'weak';
	}

	private calculatePotOdds(request: DecisionRequest): number {
		const callAction = request.legal_actions.find(a => a.action === 'call');
		if (!callAction?.amount) return 1;
		return callAction.amount / (request.public_state.pot + callAction.amount);
	}

	private getPositionStrength(request: DecisionRequest): 'early' | 'middle' | 'late' | 'blinds' {
		const { player_id, public_state } = request;
		if (player_id === public_state.sb_id || player_id === public_state.bb_id) return 'blinds';

		const positions = Object.entries(public_state.positions);
		const totalPlayers = positions.length;
		const playerSeat = public_state.positions[player_id] ?? 0;

		// Rough position estimate
		const dealerSeat = public_state.positions[public_state.dealer_id] ?? 0;
		const relativePos = (playerSeat - dealerSeat + totalPlayers) % totalPlayers;
		const posRatio = relativePos / totalPlayers;

		if (posRatio > 0.66) return 'late';
		if (posRatio > 0.33) return 'middle';
		return 'early';
	}

	// ═══════════════════════════════════════════════════════════
	// HTTP HELPERS
	// ═══════════════════════════════════════════════════════════

	private async postWithRetry<T>(path: string, body: any, timeoutMs: number): Promise<T> {
		let lastError: Error | null = null;

		for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
			try {
				return await this.post<T>(path, body, timeoutMs);
			} catch (err) {
				lastError = err instanceof Error ? err : new Error(String(err));
				if (attempt < this.config.maxRetries) {
					const delay = this.config.retryDelayMs * Math.pow(2, attempt);
					await this.sleep(delay);
				}
			}
		}

		throw lastError ?? new Error('Request failed after retries');
	}

	private async post<T>(path: string, body: any, timeoutMs: number): Promise<T> {
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), timeoutMs);

		try {
			const headers: Record<string, string> = {
				'Content-Type': 'application/json',
			};
			if (this.config.apiKey) {
				headers['Authorization'] = `Bearer ${this.config.apiKey}`;
			}

			const response = await fetch(`${this.config.baseUrl}${path}`, {
				method: 'POST',
				headers,
				body: JSON.stringify(body),
				signal: controller.signal,
			});

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}: ${response.statusText}`);
			}

			return await response.json() as T;
		} finally {
			clearTimeout(timeout);
		}
	}

	private async getWithTimeout<T>(path: string, timeoutMs: number): Promise<T> {
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), timeoutMs);

		try {
			const headers: Record<string, string> = {};
			if (this.config.apiKey) {
				headers['Authorization'] = `Bearer ${this.config.apiKey}`;
			}

			const response = await fetch(`${this.config.baseUrl}${path}`, {
				headers,
				signal: controller.signal,
			});

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}: ${response.statusText}`);
			}

			return await response.json() as T;
		} finally {
			clearTimeout(timeout);
		}
	}

	private recordLatency(ms: number): void {
		this.metrics.latencies.push(ms);
		// Keep only last 1000 measurements
		if (this.metrics.latencies.length > 1000) {
			this.metrics.latencies = this.metrics.latencies.slice(-1000);
		}
		// Recalculate
		const sorted = [...this.metrics.latencies].sort((a, b) => a - b);
		this.metrics.avgLatencyMs = sorted.reduce((s, v) => s + v, 0) / sorted.length;
		this.metrics.p95LatencyMs = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
	}

	private sleep(ms: number): Promise<void> {
		return new Promise(resolve => setTimeout(resolve, ms));
	}
}

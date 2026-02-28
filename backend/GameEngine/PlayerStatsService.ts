import { OpponentStats, OpponentProfile, BettingAction, Street } from '../types/inference.types';

/**
 * Tracks player statistics across hands for opponent modeling.
 * These stats feed into the inference service's opponent profiles.
 */
export class PlayerStatsService {
	private stats: Map<string, PlayerStatsAccumulator> = new Map();

	/** Get an opponent profile for a player */
	getProfile(playerId: string): OpponentProfile | undefined {
		const acc = this.stats.get(playerId);
		if (!acc) return undefined;
		return {
			player_id: playerId,
			stats: acc.compute(),
		};
	}

	/** Get raw stats for a player */
	getStats(playerId: string): OpponentStats | undefined {
		return this.stats.get(playerId)?.compute();
	}

	/** Record actions from a completed hand */
	recordHand(
		playerId: string,
		actions: BettingAction[],
		wentToShowdown: boolean,
		isVoluntary: boolean,
		preflopRaised: boolean,
	): void {
		let acc = this.stats.get(playerId);
		if (!acc) {
			acc = new PlayerStatsAccumulator();
			this.stats.set(playerId, acc);
		}
		acc.addHand(actions, wentToShowdown, isVoluntary, preflopRaised);
	}

	/** Get all tracked player IDs */
	getTrackedPlayerIds(): string[] {
		return Array.from(this.stats.keys());
	}

	/** Reset stats for a player */
	resetPlayer(playerId: string): void {
		this.stats.delete(playerId);
	}

	/** Get a lookup function compatible with StateSerializer */
	getLookup(): (playerId: string) => OpponentProfile | undefined {
		return (playerId: string) => this.getProfile(playerId);
	}
}

// ─── Stats Accumulator ─────────────────────────────────────────

class PlayerStatsAccumulator {
	private handsPlayed = 0;
	private voluntaryPutMoney = 0;  // VPIP
	private preflopRaises = 0;      // PFR
	private raises = 0;
	private calls = 0;
	private showdowns = 0;
	private threeBets = 0;
	private cbetOpportunities = 0;
	private cbets = 0;
	private foldToCbetOpportunities = 0;
	private foldsToCbet = 0;

	addHand(
		actions: BettingAction[],
		wentToShowdown: boolean,
		isVoluntary: boolean,
		preflopRaised: boolean,
	): void {
		this.handsPlayed++;

		if (isVoluntary) this.voluntaryPutMoney++;
		if (preflopRaised) this.preflopRaises++;
		if (wentToShowdown) this.showdowns++;

		// Count action types
		for (const action of actions) {
			switch (action.action) {
				case 'raise': this.raises++; break;
				case 'call': this.calls++; break;
			}
		}

		// Check for 3-bet (a raise after an initial raise pre-flop)
		const preflopActions = actions.filter(a => a.street === 'preflop');
		const raiseCount = preflopActions.filter(a => a.action === 'raise').length;
		if (raiseCount >= 2) this.threeBets++;

		// C-bet detection: if player raised preflop and bet on flop
		if (preflopRaised) {
			const flopActions = actions.filter(a => a.street === 'flop');
			if (flopActions.length > 0) {
				this.cbetOpportunities++;
				if (flopActions.some(a => a.action === 'raise')) {
					this.cbets++;
				}
			}
		}
	}

	compute(): OpponentStats {
		const hp = Math.max(this.handsPlayed, 1); // Avoid division by zero
		const totalCalls = Math.max(this.calls, 1);

		return {
			vpip: this.voluntaryPutMoney / hp,
			pfr: this.preflopRaises / hp,
			aggression_factor: this.raises / totalCalls,
			wtsd: this.showdowns / hp,
			hands_played: this.handsPlayed,
			three_bet_pct: this.threeBets / hp,
			cbet_pct: this.cbetOpportunities > 0 ? this.cbets / this.cbetOpportunities : undefined,
			fold_to_cbet: this.foldToCbetOpportunities > 0 ? this.foldsToCbet / this.foldToCbetOpportunities : undefined,
		};
	}
}

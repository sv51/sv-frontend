import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { InferenceClient } from '../services/InferenceClient';
import { PlayerStatsService } from '../services/PlayerStatsService';
import { validateDecisionRequest, validateHandResult, rateLimit } from '../middleware/validation';
import {
	DecisionRequest,
	DecisionResponse,
	HandResultReport,
	OpponentModelUpdate,
	InferenceHealthStatus,
} from '../types/inference.types';

// ═══════════════════════════════════════════════════════════════
// FACTORY: Creates the router with injected dependencies
// ═══════════════════════════════════════════════════════════════

export function createInferenceRouter(
	inferenceClient: InferenceClient,
	statsService: PlayerStatsService,
): Router {
	const router = Router();

	// ─── POST /decide ─────────────────────────────────────────
	// Main endpoint: Given a game state, return a recommended action
	router.post(
		'/decide',
		rateLimit(100, 60_000), // 100 req/min
		validateDecisionRequest,
		async (req: Request, res: Response) => {
			const startTime = Date.now();
			const request = req.body as DecisionRequest;

			try {
				const decision = await inferenceClient.getDecision(request);

				res.json({
					success: true,
					data: decision,
					meta: {
						timestamp: Date.now(),
						request_id: request.meta.request_id,
						latency_ms: Date.now() - startTime,
					},
				});
			} catch (error) {
				res.status(502).json({
					success: false,
					error: {
						code: 'INFERENCE_ERROR',
						message: error instanceof Error ? error.message : 'Inference service error',
						request_id: request.meta.request_id,
					},
				});
			}
		}
	);

	// ─── POST /decide/batch ───────────────────────────────────
	// Batch endpoint: multiple decisions in one request
	router.post(
		'/decide/batch',
		rateLimit(20, 60_000), // 20 req/min
		async (req: Request, res: Response) => {
			const { requests } = req.body as { requests: DecisionRequest[] };

			if (!Array.isArray(requests) || requests.length === 0) {
				res.status(400).json({
					success: false,
					error: { code: 'VALIDATION_ERROR', message: 'requests must be a non-empty array' },
				});
				return;
			}

			if (requests.length > 50) {
				res.status(400).json({
					success: false,
					error: { code: 'VALIDATION_ERROR', message: 'Maximum 50 requests per batch' },
				});
				return;
			}

			try {
				const decisions = await inferenceClient.getBatchDecisions(requests);
				res.json({
					success: true,
					data: { responses: decisions },
					meta: { timestamp: Date.now(), count: decisions.length },
				});
			} catch (error) {
				res.status(502).json({
					success: false,
					error: {
						code: 'INFERENCE_ERROR',
						message: error instanceof Error ? error.message : 'Batch inference failed',
					},
				});
			}
		}
	);

	// ─── POST /report/hand ────────────────────────────────────
	// Report hand results (for training data / opponent modeling)
	router.post(
		'/report/hand',
		validateHandResult,
		async (req: Request, res: Response) => {
			const report = req.body as HandResultReport;

			try {
				// Update player stats from the action log
				const playerActions = new Map<string, typeof report.action_log>();
				for (const action of report.action_log) {
					const existing = playerActions.get(action.player_id) ?? [];
					existing.push(action);
					playerActions.set(action.player_id, existing);
				}

				for (const [playerId, actions] of playerActions) {
					const preflopActions = actions.filter(a => a.street === 'preflop');
					const isVoluntary = preflopActions.some(a => ['call', 'raise', 'all_in'].includes(a.action));
					const preflopRaised = preflopActions.some(a => a.action === 'raise');
					const wentToShowdown = report.showdown_hands?.some(s => s.player_id === playerId) ?? false;

					statsService.recordHand(playerId, actions, wentToShowdown, isVoluntary, preflopRaised);
				}

				// Forward to inference service (non-blocking)
				inferenceClient.reportHandResult(report).catch(() => {});

				res.json({
					success: true,
					data: {
						hand_id: report.hand_id,
						players_updated: Array.from(playerActions.keys()),
					},
				});
			} catch (error) {
				res.status(500).json({
					success: false,
					error: {
						code: 'REPORT_ERROR',
						message: error instanceof Error ? error.message : 'Failed to process hand report',
					},
				});
			}
		}
	);

	// ─── POST /opponents/update ───────────────────────────────
	// Manual opponent model update
	router.post(
		'/opponents/update',
		async (req: Request, res: Response) => {
			const update = req.body as OpponentModelUpdate;

			if (!update.player_id) {
				res.status(400).json({
					success: false,
					error: { code: 'VALIDATION_ERROR', message: 'player_id is required' },
				});
				return;
			}

			try {
				// Forward to inference service
				await inferenceClient.updateOpponentModel(update);

				res.json({
					success: true,
					data: { player_id: update.player_id, updated: true },
				});
			} catch (error) {
				res.status(502).json({
					success: false,
					error: {
						code: 'UPDATE_ERROR',
						message: error instanceof Error ? error.message : 'Failed to update opponent model',
					},
				});
			}
		}
	);

	// ─── GET /opponents/:playerId/stats ───────────────────────
	// Retrieve tracked stats for a player
	router.get(
		'/opponents/:playerId/stats',
		(req: Request, res: Response) => {
			const { playerId } = req.params;
			const stats = statsService.getStats(playerId);

			if (!stats) {
				res.status(404).json({
					success: false,
					error: { code: 'NOT_FOUND', message: `No stats found for player ${playerId}` },
				});
				return;
			}

			res.json({
				success: true,
				data: { player_id: playerId, stats },
			});
		}
	);

	// ─── GET /opponents/:playerId/profile ─────────────────────
	// Full opponent profile
	router.get(
		'/opponents/:playerId/profile',
		(req: Request, res: Response) => {
			const { playerId } = req.params;
			const profile = statsService.getProfile(playerId);

			if (!profile) {
				res.status(404).json({
					success: false,
					error: { code: 'NOT_FOUND', message: `No profile found for player ${playerId}` },
				});
				return;
			}

			res.json({
				success: true,
				data: profile,
			});
		}
	);

	// ─── GET /health ──────────────────────────────────────────
	// Health check for the inference service
	router.get(
		'/health',
		async (_req: Request, res: Response) => {
			try {
				const health = await inferenceClient.checkHealth();
				const statusCode = health.status === 'healthy' ? 200 : health.status === 'degraded' ? 200 : 503;
				res.status(statusCode).json({
					success: true,
					data: health,
				});
			} catch {
				res.status(503).json({
					success: false,
					error: { code: 'HEALTH_CHECK_FAILED', message: 'Inference service health check failed' },
				});
			}
		}
	);

	// ─── GET /metrics ─────────────────────────────────────────
	// Client-side metrics (latency, request counts, etc.)
	router.get(
		'/metrics',
		(_req: Request, res: Response) => {
			res.json({
				success: true,
				data: inferenceClient.getMetrics(),
			});
		}
	);

	// ─── POST /simulate ───────────────────────────────────────
	// Simulate a decision without connecting to real inference (testing/debug)
	router.post(
		'/simulate',
		validateDecisionRequest,
		async (req: Request, res: Response) => {
			const request = req.body as DecisionRequest;
			const startTime = Date.now();

			// Force fallback (rule-based strategy)
			const client = new InferenceClient({ baseUrl: 'http://nowhere', maxRetries: 0, timeoutMs: 1, debug: false });
			const decision = await client.getDecision(request);

			res.json({
				success: true,
				data: decision,
				meta: {
					timestamp: Date.now(),
					request_id: request.meta.request_id,
					latency_ms: Date.now() - startTime,
					simulated: true,
				},
			});
		}
	);

	return router;
}

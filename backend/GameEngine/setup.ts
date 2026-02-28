import express, { Express } from 'express';
import cors from 'cors';
import { createInferenceRouter } from './routes/inference.routes';
import { createGameRoutes, TableRegistry } from './routes/game.routes';
import { InferenceClient, InferenceClientConfig } from './services/InferenceClient';
import { PlayerStatsService } from './services/PlayerStatsService';
import { apiKeyAuth, globalErrorHandler } from './middleware/validation';

// ═══════════════════════════════════════════════════════════════
// API CONFIGURATION
// ═══════════════════════════════════════════════════════════════

export interface ApiConfig {
	/** Port for the HTTP server (default: 3001) */
	port: number;
	/** CORS origins allowed */
	corsOrigins: string | string[];
	/** API key for inference endpoints (optional) */
	apiKey?: string;
	/** Inference service configuration */
	inference: Partial<InferenceClientConfig>;
}

const DEFAULT_API_CONFIG: ApiConfig = {
	port: parseInt(process.env.API_PORT || '3001', 10),
	corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000', 'http://localhost:5173'],
	apiKey: process.env.API_KEY,
	inference: {
		baseUrl: process.env.INFERENCE_SERVICE_URL || 'http://localhost:8080',
		timeoutMs: 5000,
		maxRetries: 2,
		debug: process.env.NODE_ENV === 'development',
	},
};

// ═══════════════════════════════════════════════════════════════
// API SETUP
// ═══════════════════════════════════════════════════════════════

export interface ApiServices {
	app: Express;
	inferenceClient: InferenceClient;
	statsService: PlayerStatsService;
}

/**
 * Create and configure the Express application with all routes.
 * 
 * @param registry - Provides access to active tables/engines (shared with WS layer)
 * @param config - API configuration overrides
 * @returns Configured Express app and services
 * 
 * @example
 * ```ts
 * const { app, inferenceClient, statsService } = setupApi(myTableRegistry);
 * app.listen(3001, () => console.log('API running on :3001'));
 * ```
 */
export function setupApi(
	registry: TableRegistry,
	config?: Partial<ApiConfig>,
): ApiServices {
	const cfg = { ...DEFAULT_API_CONFIG, ...config };
	const app = express();

	// ─── Middleware ─────────────────────────────────────────────
	app.use(cors({ origin: cfg.corsOrigins, credentials: true }));
	app.use(express.json({ limit: '1mb' }));

	// Request logging
	app.use((req, _res, next) => {
		if (process.env.NODE_ENV === 'development') {
			console.log(`[API] ${req.method} ${req.path}`);
		}
		next();
	});

	// ─── Services ──────────────────────────────────────────────
	const inferenceClient = new InferenceClient(cfg.inference);
	const statsService = new PlayerStatsService();

	// ─── Routes ────────────────────────────────────────────────

	// Health check (no auth)
	app.get('/api/health', (_req, res) => {
		res.json({ status: 'ok', timestamp: Date.now() });
	});

	// Inference routes (optionally auth-protected)
	const inferenceRouter = createInferenceRouter(inferenceClient, statsService);
	app.use('/api/v1/inference', apiKeyAuth(cfg.apiKey), inferenceRouter);

	// Game state routes
	const gameRouter = createGameRoutes(registry, statsService);
	app.use('/api/v1/game', gameRouter);

	// ─── Error Handling ────────────────────────────────────────
	app.use(globalErrorHandler);

	// ─── 404 ───────────────────────────────────────────────────
	app.use((_req, res) => {
		res.status(404).json({
			success: false,
			error: { code: 'NOT_FOUND', message: 'Endpoint not found' },
		});
	});

	return { app, inferenceClient, statsService };
}

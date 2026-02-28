import { Request, Response, NextFunction } from 'express';
import { DecisionRequest, HandResultReport, Street } from '../types/inference.types';

const VALID_STREETS: Street[] = ['preflop', 'flop', 'turn', 'river'];
const VALID_ACTIONS = ['fold', 'check', 'call', 'raise', 'all_in'];

// ─── Generic Error Response ────────────────────────────────────

function validationError(res: Response, message: string, details?: any): void {
	res.status(400).json({
		success: false,
		error: {
			code: 'VALIDATION_ERROR',
			message,
			details,
		},
	});
}

// ─── Decision Request Validator ────────────────────────────────

export function validateDecisionRequest(req: Request, res: Response, next: NextFunction): void {
	const body = req.body as Partial<DecisionRequest>;
	const errors: string[] = [];

	if (!body.game_id || typeof body.game_id !== 'string') {
		errors.push('game_id is required and must be a string');
	}
	if (!body.hand_id || typeof body.hand_id !== 'string') {
		errors.push('hand_id is required and must be a string');
	}
	if (!body.street || !VALID_STREETS.includes(body.street)) {
		errors.push(`street must be one of: ${VALID_STREETS.join(', ')}`);
	}
	if (!body.player_id || typeof body.player_id !== 'string') {
		errors.push('player_id is required and must be a string');
	}

	// Legal actions
	if (!Array.isArray(body.legal_actions) || body.legal_actions.length === 0) {
		errors.push('legal_actions must be a non-empty array');
	} else {
		for (let i = 0; i < body.legal_actions.length; i++) {
			const la = body.legal_actions[i];
			if (!la.action || !VALID_ACTIONS.includes(la.action)) {
				errors.push(`legal_actions[${i}].action must be one of: ${VALID_ACTIONS.join(', ')}`);
			}
			if (la.action === 'call' && (la.amount === undefined || la.amount < 0)) {
				errors.push(`legal_actions[${i}]: call requires a non-negative amount`);
			}
			if (la.action === 'raise') {
				if (la.min === undefined || la.min < 0) {
					errors.push(`legal_actions[${i}]: ${la.action} requires min >= 0`);
				}
				if (la.max === undefined || la.max < 0) {
					errors.push(`legal_actions[${i}]: ${la.action} requires max >= 0`);
				}
				if (la.min !== undefined && la.max !== undefined && la.min > la.max) {
					errors.push(`legal_actions[${i}]: min cannot be greater than max`);
				}
			}
		}
	}

	// Public state
	if (!body.public_state) {
		errors.push('public_state is required');
	} else {
		const ps = body.public_state;
		if (typeof ps.pot !== 'number' || ps.pot < 0) errors.push('public_state.pot must be a non-negative number');
		if (!Array.isArray(ps.board)) errors.push('public_state.board must be an array');
		if (typeof ps.stacks !== 'object') errors.push('public_state.stacks must be an object');
		if (typeof ps.big_blind !== 'number' || ps.big_blind <= 0) errors.push('public_state.big_blind must be positive');
		if (!Array.isArray(ps.betting_history)) errors.push('public_state.betting_history must be an array');
	}

	// Private state
	if (!body.private_state) {
		errors.push('private_state is required');
	} else {
		if (!Array.isArray(body.private_state.hole_cards) || body.private_state.hole_cards.length !== 2) {
			errors.push('private_state.hole_cards must contain exactly 2 cards');
		}
	}

	// Opponents
	if (!Array.isArray(body.opponents)) {
		errors.push('opponents must be an array');
	}

	// Meta
	if (!body.meta) {
		errors.push('meta is required');
	} else {
		if (typeof body.meta.timestamp !== 'number') errors.push('meta.timestamp is required');
		if (!body.meta.request_id) errors.push('meta.request_id is required');
		if (!body.meta.game_type || !['cash', 'tournament'].includes(body.meta.game_type)) {
			errors.push('meta.game_type must be "cash" or "tournament"');
		}
	}

	if (errors.length > 0) {
		validationError(res, 'Invalid DecisionRequest', errors);
		return;
	}

	next();
}

// ─── Hand Result Validator ─────────────────────────────────────

export function validateHandResult(req: Request, res: Response, next: NextFunction): void {
	const body = req.body as Partial<HandResultReport>;
	const errors: string[] = [];

	if (!body.game_id) errors.push('game_id is required');
	if (!body.hand_id) errors.push('hand_id is required');
	if (!Array.isArray(body.winners) || body.winners.length === 0) {
		errors.push('winners must be a non-empty array');
	}
	if (!Array.isArray(body.action_log)) errors.push('action_log must be an array');
	if (!Array.isArray(body.board)) errors.push('board must be an array');
	if (typeof body.total_pot !== 'number') errors.push('total_pot must be a number');

	if (errors.length > 0) {
		validationError(res, 'Invalid HandResultReport', errors);
		return;
	}

	next();
}

// ─── API Key Auth Middleware ───────────────────────────────────

export function apiKeyAuth(expectedKey?: string) {
	return (req: Request, res: Response, next: NextFunction): void => {
		// Skip auth if no key configured
		if (!expectedKey) {
			next();
			return;
		}

		const authHeader = req.headers.authorization;
		if (!authHeader || !authHeader.startsWith('Bearer ')) {
			res.status(401).json({
				success: false,
				error: { code: 'UNAUTHORIZED', message: 'Missing or invalid Authorization header' },
			});
			return;
		}

		const token = authHeader.slice(7);
		if (token !== expectedKey) {
			res.status(403).json({
				success: false,
				error: { code: 'FORBIDDEN', message: 'Invalid API key' },
			});
			return;
		}

		next();
	};
}

// ─── Rate Limiter (Simple In-Memory) ──────────────────────────

const rateLimitStore: Map<string, { count: number; resetAt: number }> = new Map();

export function rateLimit(maxRequests: number, windowMs: number) {
	return (req: Request, res: Response, next: NextFunction): void => {
		const key = req.ip || 'unknown';
		const now = Date.now();
		let entry = rateLimitStore.get(key);

		if (!entry || now > entry.resetAt) {
			entry = { count: 0, resetAt: now + windowMs };
			rateLimitStore.set(key, entry);
		}

		entry.count++;

		if (entry.count > maxRequests) {
			res.status(429).json({
				success: false,
				error: { code: 'RATE_LIMITED', message: 'Too many requests' },
			});
			return;
		}

		next();
	};
}

// ─── Global Error Handler ──────────────────────────────────────

export function globalErrorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
	console.error('[API Error]', err.message, err.stack);
	res.status(500).json({
		success: false,
		error: {
			code: 'INTERNAL_ERROR',
			message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
		},
	});
}

import type { LLMModel, PlayStyle } from "@/types";

// ---- LLM Model Options ----
export const LLM_MODELS: { value: LLMModel; label: string; description: string }[] = [
  { value: "gpt-4o-mini", label: "GPT-4o Mini", description: "Fast & capable (OpenAI)" },
  { value: "claude-haiku", label: "Claude Haiku", description: "Quick & efficient (Anthropic)" },
  { value: "gemma-2b", label: "Gemma 2B", description: "Lightweight open model (Google)" },
  { value: "phi-3-mini", label: "Phi-3 Mini", description: "Small but mighty (Microsoft)" },
  { value: "llama-3.1-8b", label: "Llama 3.1 8B", description: "Open-source powerhouse (Meta)" },
];

// ---- Play Style Options ----
export const PLAY_STYLES: { value: PlayStyle; label: string; description: string }[] = [
  {
    value: "tight-aggressive",
    label: "Tight-Aggressive (TAG)",
    description: "Plays few hands, bets aggressively when in",
  },
  {
    value: "loose-aggressive",
    label: "Loose-Aggressive (LAG)",
    description: "Plays many hands, applies constant pressure",
  },
  {
    value: "tight-passive",
    label: "Tight-Passive (Rock)",
    description: "Plays few hands, rarely raises",
  },
  {
    value: "loose-passive",
    label: "Loose-Passive (Calling Station)",
    description: "Plays many hands, mostly calls",
  },
];

// ---- Default Agent Values ----
export const DEFAULT_AGENT_VALUES = {
  name: "",
  riskTolerance: 50,
  deception: 30,
  personalityPrompt: "",
  baseLLM: "gpt-4o-mini" as LLMModel,
  playStyle: "tight-aggressive" as PlayStyle,
  opponentModelDepth: 2,
};

// ---- Game Constants ----
export const MAX_PLAYERS = 5;
export const STARTING_CHIPS = 1000;
export const SMALL_BLIND = 10;
export const BIG_BLIND = 20;
export const ROOM_CODE_LENGTH = 6;

// ---- API ----
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:8000";

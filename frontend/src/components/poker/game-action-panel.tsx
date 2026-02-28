"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Send, MessageSquare } from "lucide-react";
import type { PlayerState } from "@/types";

interface GameActionPanelProps {
  currentPlayer: PlayerState | null;
  canAct?: boolean;
  onFold?: () => void;
  onCheck?: () => void;
  onCall?: () => void;
  onRaise?: (amount: number) => void;
  onAllIn?: () => void;
  onAgentPrompt?: (prompt: string) => void;
  currentBet?: number;
}

export function GameActionPanel({
  currentPlayer,
  canAct = false,
  onFold,
  onCheck,
  onCall,
  onRaise,
  onAllIn,
  onAgentPrompt,
  currentBet = 0,
}: GameActionPanelProps) {
  const [agentPrompt, setAgentPrompt] = useState("");
  const [raiseAmount, setRaiseAmount] = useState(0);

  const handlePromptSubmit = () => {
    if (agentPrompt.trim() && onAgentPrompt) {
      onAgentPrompt(agentPrompt);
      setAgentPrompt("");
    }
  };

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Current player info */}
      {currentPlayer && (
        <Card className="bg-slate-900/80 border-emerald-600/30 p-3">
          <p className="text-xs text-slate-400 mb-1">Current Player</p>
          <p className="text-sm font-bold text-yellow-300">{currentPlayer.agentName}</p>
          <div className="text-xs text-slate-400 mt-1">
            💰 Chips: ${currentPlayer.chips}
          </div>
        </Card>
      )}

      {/* Action buttons */}
      {canAct && currentPlayer && (
        <Card className="bg-slate-900/80 border-amber-600/30 p-3 space-y-2">
          <p className="text-xs text-amber-300 font-semibold mb-2">Your Turn</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="destructive" onClick={onFold}>
              Fold
            </Button>
            {currentBet === 0 || currentPlayer.currentBet >= currentBet ? (
              <Button size="sm" variant="secondary" onClick={onCheck}>
                Check
              </Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={onCall}>
                Call ${currentBet - currentPlayer.currentBet}
              </Button>
            )}
          </div>
          <div className="flex gap-2 items-center">
            <input
              type="number"
              min={currentBet * 2 || 1}
              value={raiseAmount || ""}
              onChange={(e) => setRaiseAmount(Number(e.target.value))}
              placeholder="Raise to..."
              className="flex-1 bg-slate-800 border border-slate-600 text-white rounded px-2 py-1 text-sm focus:border-amber-500 focus:outline-none"
            />
            <Button
              size="sm"
              className="bg-amber-600 hover:bg-amber-700"
              onClick={() => raiseAmount > 0 && onRaise?.(raiseAmount)}
              disabled={raiseAmount <= 0}
            >
              Raise
            </Button>
          </div>
          <Button
            size="sm"
            className="w-full bg-red-700 hover:bg-red-800 text-white font-bold"
            onClick={onAllIn}
          >
            All In (${currentPlayer.chips})
          </Button>
        </Card>
      )}

      {/* Agent prompt intervention */}
      <Card className="bg-slate-900/80 border-purple-600/30 p-4 flex-1 flex flex-col">
        <div className="mb-3">
          <p className="text-sm font-bold text-purple-300 flex items-center gap-2">
            <MessageSquare className="w-4 h-4" />
            💬 Agent Personality Prompt
          </p>
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="space-y-3 flex-1 flex flex-col"
        >
          <textarea
            value={agentPrompt}
            onChange={(e) => setAgentPrompt(e.target.value)}
            placeholder="e.g., 'Play more aggressively' or 'Only bluff on weak hands'"
            className="flex-1 bg-slate-800 border border-purple-600/50 text-white placeholder-slate-400 rounded px-3 py-2 text-sm resize-none focus:border-purple-500 focus:outline-none"
          />
          <Button
            onClick={handlePromptSubmit}
            className="w-full gap-2 bg-purple-600 hover:bg-purple-700 text-white font-semibold"
            disabled={!agentPrompt.trim()}
          >
            <Send className="w-4 h-4" />
            Send Personality Prompt
          </Button>
        </motion.div>
      </Card>
    </div>
  );
}
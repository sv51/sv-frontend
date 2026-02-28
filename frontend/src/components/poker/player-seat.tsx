"use client";

import { motion } from "framer-motion";
import type { PlayerState } from "@/types";
import { PokerCard } from "./poker-card";
import { ChipStack } from "./chip-stack";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Bot } from "lucide-react";

interface PlayerSeatProps {
  player: PlayerState;
  position: { x: string; y: string };
}

function getRoleBadge(player: PlayerState) {
  if (player.isDealer) return { label: "D", variant: "default" as const, color: "bg-yellow-500" };
  if (player.isSmallBlind) return { label: "SB", variant: "secondary" as const, color: "bg-blue-500" };
  if (player.isBigBlind) return { label: "BB", variant: "secondary" as const, color: "bg-red-500" };
  return null;
}

function getActionLabel(action: string | null) {
  if (!action) return null;
  const labels: Record<string, { text: string; color: string }> = {
    fold: { text: "Fold", color: "bg-muted text-muted-foreground" },
    check: { text: "Check", color: "bg-green-500/20 text-green-400" },
    call: { text: "Call", color: "bg-blue-500/20 text-blue-400" },
    raise: { text: "Raise", color: "bg-orange-500/20 text-orange-400" },
    "all-in": { text: "All In!", color: "bg-red-500/20 text-red-400" },
  };
  return labels[action] ?? null;
}

export function PlayerSeat({ player, position }: PlayerSeatProps) {
  const roleBadge = getRoleBadge(player);
  const actionLabel = getActionLabel(player.lastAction);

  return (
    <motion.div
      className="absolute flex flex-col items-center gap-1"
      style={{ left: position.x, top: position.y, transform: "translate(-50%, -50%)" }}
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
    >
      {/* Hole cards */}
      <div className="flex gap-0.5 mb-1">
        {player.holeCards ? (
          <>
            <PokerCard card={player.holeCards[0]} faceUp={player.holeCards[0].faceUp} size="sm" />
            <PokerCard card={player.holeCards[1]} faceUp={player.holeCards[1].faceUp} size="sm" delay={0.1} />
          </>
        ) : !player.isFolded ? (
          <>
            <PokerCard card={null} faceUp={false} size="sm" />
            <PokerCard card={null} faceUp={false} size="sm" delay={0.1} />
          </>
        ) : null}
      </div>

      {/* Player info */}
      <div
        className={`relative flex flex-col items-center p-2 rounded-xl border-2 min-w-[100px] transition-all ${
          player.isActive
            ? "border-yellow-400 bg-yellow-400/10 shadow-lg shadow-yellow-400/20"
            : player.isFolded
            ? "border-muted bg-muted/20 opacity-50"
            : "border-border bg-card"
        }`}
      >
        {/* Active indicator (pulse) */}
        {player.isActive && (
          <motion.div
            className="absolute inset-0 rounded-xl border-2 border-yellow-400"
            animate={{ opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 1.5, repeat: Infinity }}
          />
        )}

        {/* Role badge */}
        {roleBadge && (
          <div
            className={`absolute -top-2.5 -right-2.5 ${roleBadge.color} text-white text-[10px] font-bold w-6 h-6 rounded-full flex items-center justify-center shadow-md`}
          >
            {roleBadge.label}
          </div>
        )}

        {/* Avatar + Name */}
        <Avatar className="h-8 w-8 mb-1">
          <AvatarImage src={player.userImage} />
          <AvatarFallback>
            <Bot className="h-4 w-4" />
          </AvatarFallback>
        </Avatar>
        <span className="text-xs font-medium truncate max-w-[90px]">
          {player.agentName}
        </span>

        {/* Chips */}
        <span className="text-xs font-mono text-muted-foreground">
          ${player.chips.toLocaleString()}
        </span>

        {/* Action indicator */}
        {actionLabel && !player.isActive && (
          <motion.div
            initial={{ y: -5, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className={`mt-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${actionLabel.color}`}
          >
            {actionLabel.text}
          </motion.div>
        )}

        {/* Thinking indicator */}
        {player.isActive && (
          <motion.div
            className="mt-1 flex gap-0.5"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                className="w-1.5 h-1.5 rounded-full bg-yellow-400"
                animate={{ opacity: [0.3, 1, 0.3] }}
                transition={{ duration: 0.8, delay: i * 0.2, repeat: Infinity }}
              />
            ))}
          </motion.div>
        )}
      </div>

      {/* Current bet (shown below seat) */}
      {player.currentBet > 0 && (
        <ChipStack amount={player.currentBet} size="sm" />
      )}
    </motion.div>
  );
}

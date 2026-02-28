"use client";

import { motion } from "framer-motion";
import type { Card as CardType } from "@/types";

interface PokerCardProps {
  card: CardType | null;
  faceUp?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  delay?: number;
}

const suitSymbols: Record<string, string> = {
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
  spades: "♠",
};

const suitColors: Record<string, string> = {
  hearts: "text-red-500",
  diamonds: "text-red-500",
  clubs: "text-foreground",
  spades: "text-foreground",
};

const sizeClasses = {
  sm: "w-10 h-14 text-xs",
  md: "w-14 h-20 text-sm",
  lg: "w-20 h-28 text-base",
};

export function PokerCard({ card, faceUp = true, size = "md", className = "", delay = 0 }: PokerCardProps) {
  const showFace = card && (card.faceUp || faceUp);

  return (
    <motion.div
      className={`relative ${sizeClasses[size]} ${className}`}
      initial={{ rotateY: 180, scale: 0.5, opacity: 0 }}
      animate={{ rotateY: showFace ? 0 : 180, scale: 1, opacity: 1 }}
      transition={{ duration: 0.5, delay, type: "spring", stiffness: 200 }}
      style={{ perspective: 1000, transformStyle: "preserve-3d" }}
    >
      {/* Front face */}
      <div
        className={`absolute inset-0 rounded-lg border bg-white shadow-md flex flex-col items-center justify-center backface-hidden ${
          showFace ? "" : "invisible"
        }`}
        style={{ backfaceVisibility: "hidden" }}
      >
        {card && (
          <>
            <div className={`font-bold leading-none ${suitColors[card.suit]} ${size === "lg" ? "text-xl" : ""}`}>
              {card.rank}
            </div>
            <div className={`${suitColors[card.suit]} ${size === "lg" ? "text-2xl" : "text-lg"} leading-none`}>
              {suitSymbols[card.suit]}
            </div>
          </>
        )}
      </div>

      {/* Back face */}
      <div
        className={`absolute inset-0 rounded-lg border shadow-md backface-hidden overflow-hidden ${
          showFace ? "invisible" : ""
        }`}
        style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
      >
        <div className="w-full h-full bg-gradient-to-br from-blue-600 via-blue-700 to-blue-900 rounded-lg flex items-center justify-center">
          <div className="w-[70%] h-[80%] border-2 border-blue-400/30 rounded-md flex items-center justify-center">
            <div className="text-blue-400/40 text-lg font-bold">♠</div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

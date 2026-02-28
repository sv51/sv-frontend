"use client";

import { motion, AnimatePresence } from "framer-motion";
import type { Card } from "@/types";
import { PokerCard } from "./poker-card";

interface CommunityCardsProps {
  cards: Card[];
}

export function CommunityCards({ cards }: CommunityCardsProps) {
  // Always show 5 card slots
  const slots = Array.from({ length: 5 }, (_, i) => cards[i] ?? null);

  return (
    <div className="flex gap-2 items-center justify-center">
      <AnimatePresence mode="popLayout">
        {slots.map((card, i) => (
          <motion.div
            key={i}
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: i * 0.15, duration: 0.3 }}
          >
            {card ? (
              <PokerCard card={card} faceUp={true} size="lg" delay={i * 0.1} />
            ) : (
              <div className="w-20 h-28 rounded-lg border-2 border-dashed border-muted-foreground/20 bg-muted/20" />
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

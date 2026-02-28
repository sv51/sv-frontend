"use client";

import { motion, AnimatePresence } from "framer-motion";

interface PotDisplayProps {
  amount: number;
}

export function PotDisplay({ amount }: PotDisplayProps) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="text-xs text-muted-foreground uppercase tracking-wider font-medium">
        Pot
      </div>
      <AnimatePresence mode="popLayout">
        <motion.div
          key={amount}
          initial={{ scale: 1.3, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.8, opacity: 0 }}
          className="bg-yellow-500/20 border border-yellow-500/30 rounded-full px-4 py-1.5"
        >
          <span className="text-lg font-bold font-mono text-yellow-400">
            ${amount.toLocaleString()}
          </span>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

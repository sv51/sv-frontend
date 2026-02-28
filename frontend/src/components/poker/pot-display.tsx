"use client";

import { motion, AnimatePresence } from "framer-motion";

interface PotDisplayProps {
  amount: number;
}

export function PotDisplay({ amount }: PotDisplayProps) {
  return (
    <motion.div
      className="flex flex-col items-center gap-3"
      initial={{ scale: 0 }}
      animate={{ scale: 1 }}
      transition={{ type: "spring", stiffness: 200 }}
    >
      <motion.div
        className="relative text-center"
        animate={{ scale: [1, 1.05, 1] }}
        transition={{ duration: 1, repeat: Infinity }}
      >
        <div className="text-emerald-300 text-xs font-semibold uppercase tracking-widest">
          💰 Pot 💰
        </div>
        <div className="text-5xl font-black text-yellow-400 drop-shadow-xl mt-1">
          ${amount.toLocaleString()}
        </div>
      </motion.div>

      {/* Decorative floating chips */}
      <motion.div
        className="flex gap-3 justify-center"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.3 }}
      >
        {[0, 1, 2].map((i) => (
          <motion.div
            key={i}
            className="w-8 h-8 rounded-full bg-gradient-to-b from-red-500 to-red-700 border-4 border-yellow-300 shadow-xl flex items-center justify-center font-bold select-none"
            animate={{ y: [0, -12, 0], rotate: [0, 360, 0] }}
            transition={{ duration: 2, delay: i * 0.2, repeat: Infinity }}
          >
            <span className="text-red-100">💎</span>
          </motion.div>
        ))}
      </motion.div>
    </motion.div>
  );
}

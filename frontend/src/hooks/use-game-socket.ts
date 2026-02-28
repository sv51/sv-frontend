"use client";

import { useEffect, useRef } from "react";
import { getSocket, connectSocket, disconnectSocket } from "@/lib/socket";
import { useGameStore } from "@/stores/game-store";
import type { GameState, Card, PlayerAction, HandResult } from "@/types";

export function useGameSocket(roomCode: string | null) {
  const socketRef = useRef(getSocket());
  const {
    setGameState,
    setPhase,
    setCommunityCards,
    setPot,
    updatePlayer,
    setActivePlayer,
    addActionLog,
    playerAction,
    setHandResult,
    setConnected,
    resetHand,
  } = useGameStore();

  useEffect(() => {
    if (!roomCode) return;

    const socket = connectSocket();
    socketRef.current = socket;

    socket.on("connect", () => {
      console.log("✅ Socket connected");
      setConnected(true);
      socket.emit("join-room", { roomCode });
    });

    socket.on("disconnect", () => {
      setConnected(false);
    });

    // Full game state snapshot (on join or reconnect)
    socket.on("game-started", (state: GameState) => {
      console.log("🎮 Game started:", state);
      setGameState(state);
    });

    socket.on("game-state", (state: GameState) => {
      console.log("📊 Game state updated:", state);
      setGameState(state);
    });

    // Cards dealt to players
    socket.on("cards-dealt", (data: { seatIndex: number; cards: [Card, Card] }) => {
      console.log("🃏 Cards dealt:", data);
      updatePlayer(data.seatIndex, { holeCards: data.cards });
    });

    // Player took an action
    socket.on(
      "player-action",
      (data: { seatIndex: number; action: PlayerAction; amount?: number; pot: number; nextActive: number }) => {
        console.log("♠️ Player action:", data);
        playerAction(data.seatIndex, data.action, data.amount);
        setPot(data.pot);
        setActivePlayer(data.nextActive);
        addActionLog({
          playerName: "", // backend should provide
          action: data.action,
          amount: data.amount,
          timestamp: new Date().toISOString(),
        });
      }
    );

    // Community cards revealed (flop/turn/river)
    socket.on("community-reveal", (data: { phase: GameState["phase"]; cards: Card[] }) => {
      console.log("🌊 Community cards revealed:", data);
      setPhase(data.phase);
      setCommunityCards(data.cards);
    });

    // Showdown
    socket.on("showdown", (result: HandResult) => {
      console.log("🏆 Showdown:", result);
      setPhase("showdown");
      setHandResult(result);
    });

    // New round
    socket.on("round-end", () => {
      console.log("🔄 Round ended, resetting...");
      // Give time for result modal, then reset
      setTimeout(() => {
        resetHand();
      }, 5000);
    });

    return () => {
      socket.emit("leave-room", { roomCode });
      socket.off("connect");
      socket.off("disconnect");
      socket.off("game-started");
      socket.off("game-state");
      socket.off("cards-dealt");
      socket.off("player-action");
      socket.off("community-reveal");
      socket.off("showdown");
      socket.off("round-end");
      disconnectSocket();
    };
  }, [roomCode, setGameState, setPhase, setCommunityCards, setPot, updatePlayer, setActivePlayer, addActionLog, playerAction, setHandResult, setConnected, resetHand]);

  return socketRef.current;
}

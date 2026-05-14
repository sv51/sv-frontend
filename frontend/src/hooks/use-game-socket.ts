"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { getSocket, connectSocket, disconnectSocket } from "@/lib/socket";
import { useGameStore } from "@/stores/game-store";
import type { GameState, Card, PlayerAction, HandResult, Room } from "@/types";

interface UseGameSocketOptions {
  roomCode: string | null;
  userId: string | null;
  /** Called whenever the lobby room state changes (player joined/left/ready) */
  onRoomUpdated?: (room: Room) => void;
}

export function useGameSocket({ roomCode, userId, onRoomUpdated }: UseGameSocketOptions) {
  const [socket] = useState(() => getSocket());
  const {
    setGameState,
    setPhase,
    setCommunityCards,
    setPot,
    updatePlayer,
    setActivePlayer,
    setPlayerThinking,
    addActionLog,
    playerAction,
    setHandResult,
    setConnected,
    applyCreditDeltas,
  } = useGameStore();

  // Keep callback ref stable
  const onRoomUpdatedRef = useRef(onRoomUpdated);
  useEffect(() => {
    onRoomUpdatedRef.current = onRoomUpdated;
  }, [onRoomUpdated]);

  useEffect(() => {
    if (!roomCode || !userId) return;

    const connectedSocket = socket;

    const handleConnect = () => {
      console.log("✅ Socket connected");
      setConnected(true);
      connectedSocket.emit("join-room", { roomCode, userId });
    };

    connectedSocket.on("connect", handleConnect);
    if (connectedSocket.connected) {
      handleConnect();
    } else {
      connectSocket();
    }

    connectedSocket.on("disconnect", () => {
      setConnected(false);
    });

    // ── Lobby events ─────────────────────────────────────────────

    connectedSocket.on("room-updated", (room: Room) => {
      onRoomUpdatedRef.current?.(room);
    });

    // ── Game events ──────────────────────────────────────────────

    // Full game state snapshot (on game start or reconnect)
    connectedSocket.on("game-started", (state: GameState) => {
      console.log("🎮 Game started:", state);
      setGameState(state);
      fetch(`/api/rooms/${roomCode}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      }).catch(() => {
        // Live Flask state is authoritative; Prisma status is best-effort.
      });
    });

    connectedSocket.on("game-state", (state: GameState) => {
      console.log("📊 Game state updated:", state);
      setGameState(state);
    });

    // Cards dealt to players
    connectedSocket.on("cards-dealt", (data: { seatIndex: number; cards: [Card, Card] }) => {
      console.log("🃏 Cards dealt:", data);
      updatePlayer(data.seatIndex, { holeCards: data.cards });
    });

    // Player took an action
    connectedSocket.on(
      "game:player_acted",
      (data: { seatIndex: number; action: PlayerAction; amount?: number; pot: number; nextActive: number; playerName?: string }) => {
        playerAction(data.seatIndex, data.action, data.amount);
        setPot(data.pot);
        setActivePlayer(data.nextActive);
        addActionLog({
          playerName: data.playerName ?? "",
          action: data.action,
          amount: data.amount,
          timestamp: new Date().toISOString(),
        });
      }
    );

    connectedSocket.on(
      "table-talk",
      (data: { agentName: string; message: string; action?: string; timestamp?: string }) => {
        addActionLog({
          playerName: data.agentName,
          action: data.action ? `${data.action}: "${data.message}"` : data.message,
          timestamp: data.timestamp || new Date().toISOString(),
        });
      }
    );

    // Player is thinking (before they take an action)
    connectedSocket.on("game:player_thinking", (data: { seatIndex: number; player_id: string }) => {
      console.log("💭 Player thinking:", data);
      setPlayerThinking(data.seatIndex);
    });

    // Phase changed
    connectedSocket.on("game:phase_changed", (data: { phase: GameState["phase"] }) => {
      console.log("📍 Phase changed:", data);
      setPhase(data.phase);
    });

    // Community cards revealed (flop/turn/river)
    connectedSocket.on("game:community_cards_revealed", (data: { phase: GameState["phase"]; cards: Card[] }) => {
      console.log("🌊 Community cards revealed:", data);
      setPhase(data.phase);
      setCommunityCards(data.cards);
    });

    // Full state sync (for recovery)
    connectedSocket.on("game:full_state_sync", (state: GameState) => {
      console.log("🔄 Full state sync:", state);
      setGameState(state);
    });

    // Hand result with chip changes
    connectedSocket.on("game:hand_result", (result: HandResult) => {
      console.log("🏆 Hand result:", result);
      setPhase("showdown");
      setHandResult(result);
      
      // Update credits if credit deltas are provided
      if (result.creditDeltas) {
        applyCreditDeltas(result.creditDeltas);
      }
    });

    // Legacy: Showdown (fallback)
    connectedSocket.on("showdown", (result: HandResult) => {
      console.log("🏆 Showdown:", result);
      setPhase("showdown");
      setHandResult(result);
    });

    // New round
    connectedSocket.on("round-end", () => {
      console.log("🔄 Round ended.");
      // The backend starts and broadcasts the next hand; avoid local-only resets.
    });

    // Error from backend
    connectedSocket.on("error", (data: { message: string }) => {
      console.error("[Socket] Error from server:", data.message);
    });

    return () => {
      connectedSocket.emit("leave-room", { roomCode });
      connectedSocket.off("connect", handleConnect);
      connectedSocket.off("disconnect");
      connectedSocket.off("room-updated");
      connectedSocket.off("game-started");
      connectedSocket.off("game-state");
      connectedSocket.off("cards-dealt");
      connectedSocket.off("game:player_acted");
      connectedSocket.off("table-talk");
      connectedSocket.off("game:player_thinking");
      connectedSocket.off("game:phase_changed");
      connectedSocket.off("game:community_cards_revealed");
      connectedSocket.off("game:full_state_sync");
      connectedSocket.off("game:hand_result");
      connectedSocket.off("showdown");
      connectedSocket.off("round-end");
      connectedSocket.off("error");
      disconnectSocket();
    };
  }, [
    addActionLog,
    applyCreditDeltas,
    playerAction,
    roomCode,
    setActivePlayer,
    setCommunityCards,
    setConnected,
    setGameState,
    setHandResult,
    setPhase,
    setPlayerThinking,
    setPot,
    socket,
    updatePlayer,
    userId,
  ]);

  // ── Actions the UI can emit ────────────────────────────────────

  const emitToggleReady = useCallback(() => {
    if (!roomCode || !userId) return;
    socket.emit("toggle-ready", { roomCode, userId });
  }, [roomCode, socket, userId]);

  const emitStartGame = useCallback(() => {
    if (!roomCode || !userId) return;
    socket.emit("start-game", { roomCode, userId });
  }, [roomCode, socket, userId]);

  const emitPlayerAction = useCallback(
    (seatIndex: number, action: string, amount?: number) => {
      if (!roomCode) return;
      socket.emit("player-action", {
        roomCode,
        seatIndex,
        action,
        amount,
      });
    },
    [roomCode, socket]
  );

  return {
    socket,
    emitToggleReady,
    emitStartGame,
    emitPlayerAction,
  };
}
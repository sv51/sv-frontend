"use client";

import { useParams } from "next/navigation";
import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { AuthGuard } from "@/components/auth/auth-guard";
import { Lobby } from "@/components/room/lobby";
import { PokerTable } from "@/components/poker/poker-table";
import { useGameStore } from "@/stores/game-store";
import { useGameSocket } from "@/hooks/use-game-socket";
import type { RoomPlayer, GameState } from "@/types";
import { Loader2 } from "lucide-react";

export default function RoomPage() {
  const params = useParams();
  const roomCode = (params.code as string) ?? "";
  const { data: session } = useSession();
  const gameState = useGameStore((s) => s.gameState);
  const handResult = useGameStore((s) => s.handResult);
  const setGameState = useGameStore((s) => s.setGameState);
  const resetHand = useGameStore((s) => s.resetHand);
  const addActionLog = useGameStore((s) => s.addActionLog);
  const playerAction = useGameStore((s) => s.playerAction);

  const [roomStatus, setRoomStatus] = useState<"lobby" | "playing">("lobby");
  const [lobbyPlayers, setLobbyPlayers] = useState<RoomPlayer[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [useMockData, setUseMockData] = useState(true); // Use mock data for now

  const currentUserId = session?.user?.id;

  // Set up WebSocket connection (only when not using mock data)
  const { socket } = useGameSocket(
    !useMockData && roomCode && roomStatus === "playing" ? roomCode : null
  );

  const fetchRoom = useCallback(async () => {
    try {
      const res = await fetch(`/api/rooms/${roomCode}`);
      if (!res.ok) return;
      const room = await res.json();

      setRoomStatus(room.status === "playing" ? "playing" : "lobby");
      setIsHost(room.hostId === currentUserId);

      const players: RoomPlayer[] = room.players.map((p: {
        userId: string;
        user: { id: string; name: string | null; image: string | null };
        agentId: string;
        ready: boolean;
        seat: number;
      }) => ({
        userId: p.userId,
        userName: p.user.name ?? "Player",
        userImage: p.user.image ?? "",
        agentId: p.agentId,
        agentName: "", // Agent name loaded separately if needed
        isReady: p.ready,
        isHost: p.userId === room.hostId,
      }));

      setLobbyPlayers(players);

      const me = room.players.find((p: { userId: string }) => p.userId === currentUserId);
      if (me) setIsReady(me.ready);
    } finally {
      setLoading(false);
    }
  }, [roomCode, currentUserId]);

  // Initial fetch on mount
  useEffect(() => {
    fetchRoom();
  }, [roomCode]); // Only rerun if roomCode changes

  // Polling while in lobby
  useEffect(() => {
    if (roomStatus !== "lobby") return;

    const interval = setInterval(() => {
      fetchRoom();
    }, 3000);
    return () => clearInterval(interval);
  }, [roomStatus, fetchRoom]);

  // Set up WebSocket listeners when game starts
  useEffect(() => {
    if (!socket || roomStatus !== "playing") return;

    // Listen for initial game state
    socket.on("game-started", (state) => {
      console.log("🎮 Game started, state received:", state);
      setGameState(state);
    });

    // Listen for game state updates
    socket.on("game-state", (state) => {
      console.log("📊 Game state updated:", state);
      setGameState(state);
    });

    // Listen for action log updates
    socket.on("actionLogged", (entry) => {
      console.log("📝 Action logged:", entry);
      addActionLog(entry);
    });

    // Listen for hand results
    socket.on("hand-result", (result) => {
      console.log("🏆 Hand result:", result);
      // Store in game store if needed
    });

    // Cleanup listeners
    return () => {
      socket.off("game-started");
      socket.off("game-state");
      socket.off("actionLogged");
      socket.off("hand-result");
    };
  }, [socket, roomStatus, setGameState, addActionLog]);

  const handleStart = async () => {
    try {
      console.log("🎮 Starting game...");
      
      // Mock game state for frontend testing
      const mockGameState: GameState = {
        roomCode: roomCode.toUpperCase(),
        phase: "pre-flop",
        handNumber: 1,
        communityCards: [],
        pot: 30,
        currentBet: 20,
        activePlayerIndex: 0,
        dealerIndex: 1,
        players: [
          {
            seatIndex: 0,
            userId: currentUserId || "player-1",
            agentName: lobbyPlayers[0]?.userName || "You",
            chips: 970,
            currentBet: 20,
            holeCards: [
              { suit: "hearts", rank: "K", faceUp: true },
              { suit: "diamonds", rank: "Q", faceUp: true },
            ],
            isFolded: false,
            isAllIn: false,
            isDealer: false,
            isSmallBlind: true,
            isBigBlind: false,
            isActive: true,
            lastAction: null,
            userImage: lobbyPlayers[0]?.userImage || "",
          },
          {
            seatIndex: 1,
            userId: lobbyPlayers[1]?.userId || "agent-1",
            agentName: lobbyPlayers[1]?.userName || "AI Opponent",
            chips: 980,
            currentBet: 20,
            holeCards: [
              { suit: "clubs", rank: "A", faceUp: false },
              { suit: "spades", rank: "K", faceUp: false },
            ],
            isFolded: false,
            isAllIn: false,
            isDealer: true,
            isSmallBlind: false,
            isBigBlind: true,
            isActive: false,
            lastAction: null,
            userImage: lobbyPlayers[1]?.userImage || "",
          },
        ],
        actionLog: [],
      };

      console.log("📦 Using mock game state:", mockGameState);

      // Set status to playing - this will activate WebSocket connection
      setRoomStatus("playing");
      
      // Set the game state immediately from the response
      setGameState(mockGameState);
    } catch (error) {
      console.error("Error starting game:", error);
    }
  };

  const handleReady = async () => {
    const action = isReady ? "unready" : "ready";
    await fetch(`/api/rooms/${roomCode}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    setIsReady(!isReady);
    await fetchRoom();
  };

  const handleNextHand = () => {
    resetHand();
  };

  // Action handlers for poker table
  const handleAction = useCallback((action: string, amount?: number) => {
    if (!socket || !gameState || !currentUserId) {
      console.error("Socket not connected, game state missing, or user not authenticated");
      return;
    }

    // Find the seat index for the current user
    const seatIndex = gameState.players.findIndex(p => p.userId === currentUserId);
    if (seatIndex === -1) {
      console.error("Current user not found in game state");
      return;
    }

    socket.emit("player-action", {
      roomCode,
      seatIndex,
      action,
      amount,
      timestamp: new Date().toISOString(),
    });
  }, [socket, gameState, roomCode, currentUserId]);

  const handleAgentPrompt = useCallback((prompt: string) => {
    if (!socket || !currentUserId) {
      console.error("Socket not connected or user not authenticated");
      return;
    }

    socket.emit("agent-prompt", {
      roomCode,
      userId: currentUserId,
      prompt,
      timestamp: new Date().toISOString(),
    });
  }, [socket, roomCode, currentUserId]);

  const allReady = lobbyPlayers.filter((p) => !p.isHost).every((p) => p.isReady);
  const enoughPlayers = lobbyPlayers.length >= 2;

  if (loading) {
    return (
      <AuthGuard>
        <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </AuthGuard>
    );
  }

  return (
    <AuthGuard>
      {roomStatus === "lobby" ? (
        <Lobby
          roomCode={roomCode}
          players={lobbyPlayers}
          isHost={isHost}
          canStart={allReady && enoughPlayers}
          onStart={handleStart}
          onReady={handleReady}
          isReady={isReady}
        />
      ) : gameState ? (
        <div className="h-[calc(100vh-4rem)] p-4">
          <PokerTable
            gameState={gameState}
            handResult={handResult}
            currentUserId={currentUserId}
            onAction={handleAction}
            onAgentPrompt={handleAgentPrompt}
            onNextHand={handleNextHand}
          />
        </div>
      ) : (
        <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      )}
    </AuthGuard>
  );
}

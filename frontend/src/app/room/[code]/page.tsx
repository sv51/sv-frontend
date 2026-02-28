"use client";

import { useParams } from "next/navigation";
import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { AuthGuard } from "@/components/auth/auth-guard";
import { Lobby } from "@/components/room/lobby";
import { PokerTable } from "@/components/poker/poker-table";
import { useGameStore } from "@/stores/game-store";
import type { RoomPlayer } from "@/types";
import { Loader2 } from "lucide-react";

export default function RoomPage() {
  const params = useParams();
  const roomCode = (params.code as string) ?? "";
  const { data: session } = useSession();
  const gameState = useGameStore((s) => s.gameState);
  const handResult = useGameStore((s) => s.handResult);
  const setGameState = useGameStore((s) => s.setGameState);
  const resetHand = useGameStore((s) => s.resetHand);

  const [roomStatus, setRoomStatus] = useState<"lobby" | "playing">("lobby");
  const [lobbyPlayers, setLobbyPlayers] = useState<RoomPlayer[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [loading, setLoading] = useState(true);

  const currentUserId = session?.user?.id;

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

  useEffect(() => {
    fetchRoom();
    // Poll for updates every 3 seconds while in lobby
    const interval = setInterval(() => {
      if (roomStatus === "lobby") fetchRoom();
    }, 3000);
    return () => clearInterval(interval);
  }, [fetchRoom, roomStatus]);

  const handleStart = async () => {
    await fetch(`/api/rooms/${roomCode}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start" }),
    });
    await fetchRoom();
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

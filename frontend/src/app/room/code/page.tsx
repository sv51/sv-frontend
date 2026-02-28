"use client";

import { useParams } from "next/navigation";
import { useState, useEffect } from "react";
import { AuthGuard } from "@/components/auth/auth-guard";
import { Lobby } from "@/components/room/lobby";
import { PokerTable } from "@/components/poker/poker-table";
import { useGameStore } from "@/stores/game-store";
import type { RoomPlayer, GameState, Card as CardType } from "@/types";
import { STARTING_CHIPS, SMALL_BLIND, BIG_BLIND } from "@/lib/constants";

// ---- Mock data for development ----
function createMockPlayers(): RoomPlayer[] {
  return [
    {
      userId: "1",
      userName: "You",
      userImage: "",
      agentId: "a1",
      agentName: "The Shark",
      isReady: true,
      isHost: true,
    },
    {
      userId: "2",
      userName: "Alice",
      userImage: "",
      agentId: "a2",
      agentName: "Bluff Master",
      isReady: true,
      isHost: false,
    },
    {
      userId: "3",
      userName: "Bob",
      userImage: "",
      agentId: "a3",
      agentName: "The Rock",
      isReady: false,
      isHost: false,
    },
  ];
}

function createMockGameState(roomCode: string): GameState {
  const mockCard = (rank: CardType["rank"], suit: CardType["suit"], faceUp = true): CardType => ({
    rank,
    suit,
    faceUp,
  });

  return {
    roomCode,
    phase: "flop",
    communityCards: [
      mockCard("A", "hearts"),
      mockCard("K", "spades"),
      mockCard("10", "diamonds"),
    ],
    pot: 450,
    currentBet: 100,
    dealerIndex: 0,
    activePlayerIndex: 1,
    handNumber: 3,
    actionLog: [
      { playerName: "The Shark", action: "raise", amount: 100, timestamp: new Date().toISOString() },
      { playerName: "Bluff Master", action: "call", amount: 100, timestamp: new Date().toISOString() },
      { playerName: "The Rock", action: "fold", timestamp: new Date().toISOString() },
      { playerName: "Cool Cat", action: "call", amount: 100, timestamp: new Date().toISOString() },
    ],
    players: [
      {
        seatIndex: 0,
        userId: "1",
        agentName: "The Shark",
        userImage: "",
        chips: STARTING_CHIPS - 150,
        currentBet: 100,
        holeCards: [mockCard("A", "spades", false), mockCard("K", "hearts", false)],
        isFolded: false,
        isAllIn: false,
        isDealer: true,
        isSmallBlind: false,
        isBigBlind: false,
        isActive: false,
        lastAction: "raise",
      },
      {
        seatIndex: 1,
        userId: "2",
        agentName: "Bluff Master",
        userImage: "",
        chips: STARTING_CHIPS - 100,
        currentBet: 100,
        holeCards: [mockCard("Q", "hearts", false), mockCard("J", "hearts", false)],
        isFolded: false,
        isAllIn: false,
        isDealer: false,
        isSmallBlind: true,
        isBigBlind: false,
        isActive: true,
        lastAction: "call",
      },
      {
        seatIndex: 2,
        userId: "3",
        agentName: "The Rock",
        userImage: "",
        chips: STARTING_CHIPS - 50,
        currentBet: 0,
        holeCards: null,
        isFolded: true,
        isAllIn: false,
        isDealer: false,
        isSmallBlind: false,
        isBigBlind: true,
        isActive: false,
        lastAction: "fold",
      },
      {
        seatIndex: 3,
        userId: "4",
        agentName: "Cool Cat",
        userImage: "",
        chips: STARTING_CHIPS - 100,
        currentBet: 100,
        holeCards: [mockCard("9", "clubs", false), mockCard("9", "diamonds", false)],
        isFolded: false,
        isAllIn: false,
        isDealer: false,
        isSmallBlind: false,
        isBigBlind: false,
        isActive: false,
        lastAction: "call",
      },
      {
        seatIndex: 4,
        userId: "5",
        agentName: "Wild One",
        userImage: "",
        chips: STARTING_CHIPS - 200,
        currentBet: 0,
        holeCards: [mockCard("7", "spades", false), mockCard("8", "spades", false)],
        isFolded: false,
        isAllIn: false,
        isDealer: false,
        isSmallBlind: false,
        isBigBlind: false,
        isActive: false,
        lastAction: null,
      },
    ],
  };
}
// ---- End mock data ----

export default function RoomPage() {
  const params = useParams();
  const roomCode = (params.code as string) ?? "";
  const gameState = useGameStore((s) => s.gameState);
  const handResult = useGameStore((s) => s.handResult);
  const setGameState = useGameStore((s) => s.setGameState);
  const resetHand = useGameStore((s) => s.resetHand);

  const [roomStatus, setRoomStatus] = useState<"lobby" | "playing">("lobby");
  const [lobbyPlayers, setLobbyPlayers] = useState<RoomPlayer[]>(createMockPlayers);
  const [isReady, setIsReady] = useState(false);

  const handleStart = () => {
    // In production, emit socket event
    setRoomStatus("playing");
    setGameState(createMockGameState(roomCode));
  };

  const handleReady = () => {
    setIsReady(!isReady);
  };

  const handleNextHand = () => {
    resetHand();
  };

  const allReady = lobbyPlayers.filter((p) => !p.isHost).every((p) => p.isReady);
  const enoughPlayers = lobbyPlayers.length >= 2;

  return (
    <AuthGuard>
      {roomStatus === "lobby" ? (
        <Lobby
          roomCode={roomCode}
          players={lobbyPlayers}
          isHost={true}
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
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      )}
    </AuthGuard>
  );
}

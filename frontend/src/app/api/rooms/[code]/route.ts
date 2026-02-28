import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUserId, unauthorized, notFound, badRequest } from "@/lib/api-helpers";
import { STARTING_CHIPS, MAX_PLAYERS } from "@/lib/constants";

interface Params {
  params: Promise<{ code: string }>;
}

// GET /api/rooms/[code] — get room details
export async function GET(_request: Request, { params }: Params) {
  const userId = await getAuthUserId();
  if (!userId) return unauthorized();

  const { code } = await params;
  const room = await prisma.room.findUnique({
    where: { code },
    include: {
      host: { select: { id: true, name: true, image: true } },
      players: {
        include: {
          user: { select: { id: true, name: true, image: true } },
        },
        orderBy: { seat: "asc" },
      },
    },
  });

  if (!room) return notFound("Room not found");
  return NextResponse.json(room);
}

// POST /api/rooms/[code]/join — join a room
export async function POST(request: Request, { params }: Params) {
  const userId = await getAuthUserId();
  if (!userId) return unauthorized();

  const { code } = await params;
  const body = await request.json();
  const { agentId } = body as { agentId?: string };
  if (!agentId) return badRequest("agentId is required");

  // Verify agent belongs to user
  const agent = await prisma.agent.findFirst({
    where: { id: agentId, userId },
  });
  if (!agent) return badRequest("Agent not found");

  const room = await prisma.room.findUnique({
    where: { code },
    include: { players: true },
  });

  if (!room) return notFound("Room not found");
  if (room.status !== "waiting") return badRequest("Room is not accepting players");
  if (room.players.length >= MAX_PLAYERS) return badRequest("Room is full");

  // Already in room?
  const alreadyJoined = room.players.find((p) => p.userId === userId);
  if (alreadyJoined) {
    return NextResponse.json({ message: "Already in room", room });
  }

  // Find next available seat
  const takenSeats = new Set(room.players.map((p) => p.seat));
  let nextSeat = 0;
  while (takenSeats.has(nextSeat)) nextSeat++;

  await prisma.roomPlayer.create({
    data: {
      userId,
      agentId,
      roomId: room.id,
      seat: nextSeat,
      chips: STARTING_CHIPS,
    },
  });

  const updatedRoom = await prisma.room.findUnique({
    where: { code },
    include: {
      host: { select: { id: true, name: true, image: true } },
      players: {
        include: {
          user: { select: { id: true, name: true, image: true } },
        },
        orderBy: { seat: "asc" },
      },
    },
  });

  return NextResponse.json(updatedRoom);
}

// PATCH /api/rooms/[code] — update room (ready status, start game)
export async function PATCH(request: Request, { params }: Params) {
  const userId = await getAuthUserId();
  if (!userId) return unauthorized();

  const { code } = await params;
  const body = await request.json();
  const { action } = body as { action: "ready" | "unready" | "start" };

  const room = await prisma.room.findUnique({
    where: { code },
    include: { players: true },
  });

  if (!room) return notFound("Room not found");

  if (action === "ready" || action === "unready") {
    await prisma.roomPlayer.updateMany({
      where: { roomId: room.id, userId },
      data: { ready: action === "ready" },
    });
  }

  if (action === "start") {
    if (room.hostId !== userId) return badRequest("Only the host can start the game");
    if (room.players.length < 2) return badRequest("Need at least 2 players");

    await prisma.room.update({
      where: { code },
      data: { status: "playing" },
    });
  }

  const updatedRoom = await prisma.room.findUnique({
    where: { code },
    include: {
      host: { select: { id: true, name: true, image: true } },
      players: {
        include: {
          user: { select: { id: true, name: true, image: true } },
        },
        orderBy: { seat: "asc" },
      },
    },
  });

  return NextResponse.json(updatedRoom);
}

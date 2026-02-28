import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUserId, unauthorized, badRequest } from "@/lib/api-helpers";
import { ROOM_CODE_LENGTH, MAX_PLAYERS, STARTING_CHIPS } from "@/lib/constants";

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// POST /api/rooms — create a new room
export async function POST(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return unauthorized();

  const body = await request.json();
  const { agentId } = body as { agentId?: string };

  if (!agentId) return badRequest("agentId is required");

  // Verify the agent belongs to this user
  const agent = await prisma.agent.findFirst({
    where: { id: agentId, userId },
  });
  if (!agent) return badRequest("Agent not found");

  // Generate unique room code
  let code = generateRoomCode();
  let attempts = 0;
  while (await prisma.room.findUnique({ where: { code } })) {
    code = generateRoomCode();
    attempts++;
    if (attempts > 10) return badRequest("Could not generate unique room code");
  }

  // Create room + host as first player (seat 0)
  const room = await prisma.room.create({
    data: {
      code,
      hostId: userId,
      players: {
        create: {
          userId,
          agentId,
          seat: 0,
          chips: STARTING_CHIPS,
          ready: true,
        },
      },
    },
    include: {
      players: {
        include: { user: true },
      },
    },
  });

  return NextResponse.json(room, { status: 201 });
}

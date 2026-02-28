import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUserId, unauthorized, badRequest } from "@/lib/api-helpers";
import { agentConfigSchema } from "@/lib/validators";

// GET /api/agents — list current user's agents
export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return unauthorized();

  const agents = await prisma.agent.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(agents);
}

// POST /api/agents — create a new agent
export async function POST(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return unauthorized();

  const body = await request.json();
  const parsed = agentConfigSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? "Invalid input");
  }

  const agent = await prisma.agent.create({
    data: {
      userId,
      name: parsed.data.name,
      playStyle: parsed.data.playStyle,
      riskTolerance: parsed.data.riskTolerance,
      deception: parsed.data.deception,
      personalityPrompt: parsed.data.personalityPrompt,
      baseLLM: parsed.data.baseLLM,
      opponentModelDepth: parsed.data.opponentModelDepth,
    },
  });

  return NextResponse.json(agent, { status: 201 });
}

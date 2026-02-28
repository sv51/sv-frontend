import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUserId, unauthorized, notFound, badRequest } from "@/lib/api-helpers";
import { agentConfigSchema } from "@/lib/validators";

interface Params {
  params: Promise<{ id: string }>;
}

// GET /api/agents/[id]
export async function GET(_request: Request, { params }: Params) {
  const userId = await getAuthUserId();
  if (!userId) return unauthorized();

  const { id } = await params;
  const agent = await prisma.agent.findFirst({
    where: { id, userId },
  });

  if (!agent) return notFound("Agent not found");
  return NextResponse.json(agent);
}

// PUT /api/agents/[id]
export async function PUT(request: Request, { params }: Params) {
  const userId = await getAuthUserId();
  if (!userId) return unauthorized();

  const { id } = await params;
  const existing = await prisma.agent.findFirst({ where: { id, userId } });
  if (!existing) return notFound("Agent not found");

  const body = await request.json();
  const parsed = agentConfigSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? "Invalid input");
  }

  const updated = await prisma.agent.update({
    where: { id },
    data: {
      name: parsed.data.name,
      playStyle: parsed.data.playStyle,
      riskTolerance: parsed.data.riskTolerance,
      deception: parsed.data.deception,
      personalityPrompt: parsed.data.personalityPrompt,
      baseLLM: parsed.data.baseLLM,
      opponentModelDepth: parsed.data.opponentModelDepth,
    },
  });

  return NextResponse.json(updated);
}

// DELETE /api/agents/[id]
export async function DELETE(_request: Request, { params }: Params) {
  const userId = await getAuthUserId();
  if (!userId) return unauthorized();

  const { id } = await params;
  const existing = await prisma.agent.findFirst({ where: { id, userId } });
  if (!existing) return notFound("Agent not found");

  await prisma.agent.delete({ where: { id } });
  return NextResponse.json({ success: true });
}

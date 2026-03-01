import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUserId, unauthorized } from "@/lib/api-helpers";

// GET /api/credits — return the current user's credit balance
export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return unauthorized();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { credits: true },
  });

  return NextResponse.json({ credits: user?.credits ?? 0 });
}

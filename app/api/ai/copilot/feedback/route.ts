import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const feedbackSchema = z.object({
  workspaceId: z.string().min(1),
  messageId: z.string().optional(),
  accepted: z.boolean(),
});

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }

  const { workspaceId, accepted } = parsed.data;

  const member = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: { workspaceId, userId: session.user.id },
    },
    select: { id: true },
  });
  if (!member) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const latestLog = await prisma.aIGenerationLog.findFirst({
    where: {
      workspaceId,
      userId: session.user.id,
      feature: "workspace_copilot",
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  if (latestLog) {
    await prisma.aIGenerationLog.update({
      where: { id: latestLog.id },
      data: { accepted },
    });
  }

  return NextResponse.json({
    success: true,
    updated: Boolean(latestLog),
    logId: latestLog?.id ?? null,
    accepted,
  });
}

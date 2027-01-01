import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const feedbackSchema = z.object({
  workspaceId: z.string().min(1),
  messageId: z.string().min(1).optional(),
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

  const { workspaceId, messageId, accepted } = parsed.data;

  const member = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: { workspaceId, userId: session.user.id },
    },
    select: { id: true },
  });
  if (!member) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let targetLog: { id: string } | null = null;

  if (messageId) {
    const message = await prisma.copilotMessage.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        conversation: {
          select: {
            userId: true,
            workspaceId: true,
          },
        },
      },
    });

    if (
      !message ||
      message.conversation.userId !== session.user.id ||
      message.conversation.workspaceId !== workspaceId
    ) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    targetLog = await prisma.aIGenerationLog.findFirst({
      where: {
        workspaceId,
        userId: session.user.id,
        feature: "workspace_copilot",
        entityCreated: messageId,
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
  } else {
    targetLog = await prisma.aIGenerationLog.findFirst({
      where: {
        workspaceId,
        userId: session.user.id,
        feature: "workspace_copilot",
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
  }

  if (targetLog) {
    await prisma.aIGenerationLog.update({
      where: { id: targetLog.id },
      data: { accepted },
    });
  }

  return NextResponse.json({
    success: true,
    updated: Boolean(targetLog),
    logId: targetLog?.id ?? null,
    accepted,
  });
}

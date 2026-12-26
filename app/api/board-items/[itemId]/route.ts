import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// Validate color as a CSS hex value only — prevents CSS injection via style attributes
const hexColor = z.string().regex(/^#[0-9a-fA-F]{3,8}$/).nullable().optional();

const patchSchema = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  label: z.string().max(200).optional(),
  color: hexColor,
  // Linking fields — allow null to unlink
  linkedGoalId: z.string().nullable().optional(),
  linkedMilestoneId: z.string().nullable().optional(),
  linkedTaskId: z.string().nullable().optional(),
});

// Full entity shapes needed by BoardCanvas & CardDetailPanel so PATCH saves
// never strip fields (objective, targetDate, keyResults, description, storyPoints, etc.)
const BOARD_ITEM_INCLUDE = {
  linkedGoal: {
    select: {
      id: true,
      title: true,
      objective: true,
      status: true,
      healthScore: true,
      targetDate: true,
      keyResults: true,
    },
  },
  linkedMilestone: {
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      goalId: true,
      startDate: true,
      targetDate: true,
      tasks: {
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          storyPoints: true,
          dueDate: true,
          assignees: {
            select: {
              userId: true,
              role: true,
              assignedById: true,
              assignedBy: { select: { id: true, name: true, image: true } },
            },
          },
        },
      },
    },
  },
} as const;

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ itemId: string }> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { itemId } = await params;
  const body = await request.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  // Single query for item lookup + workspace membership check
  const item = await prisma.boardItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      workspaceId: true,
      workspace: {
        select: {
          members: {
            where: { userId: session.user.id },
            select: { userId: true },
          },
        },
      },
    },
  });
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (item.workspace.members.length === 0) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // SECURITY (HIGH-3 follow-up): Validate any re-linking targets belong to this
  // workspace before writing. Without this check a member of Workspace A could
  // PATCH a board item to point at a goal from Workspace B and receive that
  // goal's data in the response via the BOARD_ITEM_INCLUDE eager-load.
  const { linkedGoalId, linkedMilestoneId, linkedTaskId } = parsed.data;
  const workspaceId = item.workspaceId;

  if (linkedGoalId != null) {
    const goal = await prisma.goal.findFirst({ where: { id: linkedGoalId, workspaceId } });
    if (!goal) return NextResponse.json({ error: "Linked goal not found in this workspace." }, { status: 403 });
  }
  if (linkedMilestoneId != null) {
    const milestone = await prisma.milestone.findFirst({
      where: { id: linkedMilestoneId, goal: { workspaceId } },
    });
    if (!milestone) return NextResponse.json({ error: "Linked milestone not found in this workspace." }, { status: 403 });
  }
  if (linkedTaskId != null) {
    const task = await prisma.task.findFirst({ where: { id: linkedTaskId, workspaceId } });
    if (!task) return NextResponse.json({ error: "Linked task not found in this workspace." }, { status: 403 });
  }

  const updated = await prisma.boardItem.update({
    where: { id: itemId },
    data: parsed.data,
    include: BOARD_ITEM_INCLUDE,
  });
  return NextResponse.json({ boardItem: updated });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ itemId: string }> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { itemId } = await params;

  const item = await prisma.boardItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      workspaceId: true,
      workspace: {
        select: {
          members: {
            where: { userId: session.user.id },
            select: { userId: true },
          },
        },
      },
    },
  });
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (item.workspace.members.length === 0) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  await prisma.boardItem.delete({ where: { id: itemId } });
  return NextResponse.json({ success: true });
}

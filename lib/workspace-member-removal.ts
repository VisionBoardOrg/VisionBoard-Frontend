import "server-only";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { invalidateAuthCache } from "@/lib/auth";
import { invalidateWorkspaceDataCache } from "@/lib/workspace-data";
import { dispatchTaskAssignmentNotification } from "@/lib/notifications";
import { resolveActorName } from "@/lib/task-assignments";

/**
 * Remove an active member from a workspace with role/ownership safeguards,
 * task-owner invariant preservation, goal owner cleanup, cache invalidation,
 * and audit logging.
 */
export async function removeWorkspaceMember(params: {
  workspaceId: string;
  actorUserId: string;
  targetUserId: string;
}): Promise<NextResponse> {
  const { workspaceId, actorUserId, targetUserId } = params;

  if (!targetUserId || typeof targetUserId !== "string") {
    return NextResponse.json({ error: "userId is required." }, { status: 400 });
  }

  if (targetUserId === actorUserId) {
    return NextResponse.json(
      { error: "Use the Leave Workspace action to remove yourself." },
      { status: 400 }
    );
  }

  const requesterMember = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: actorUserId } },
    include: {
      workspace: { select: { id: true, name: true, ownerId: true } },
      user: { select: { name: true, email: true } },
    },
  });

  if (!requesterMember) {
    return NextResponse.json({ error: "Workspace not found or access denied." }, { status: 404 });
  }

  const isOwner = requesterMember.workspace.ownerId === actorUserId;
  const isAdmin = requesterMember.role === "admin";

  if (!isOwner && !isAdmin) {
    return NextResponse.json(
      { error: "Only workspace owners and admins can remove members." },
      { status: 403 }
    );
  }

  if (targetUserId === requesterMember.workspace.ownerId) {
    return NextResponse.json(
      { error: "The workspace owner cannot be removed." },
      { status: 403 }
    );
  }

  const targetMember = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  if (!targetMember) {
    return NextResponse.json(
      { error: "Target user is not a member of this workspace." },
      { status: 404 }
    );
  }

  // Non-owner admins cannot remove other admins (matches PATCH /members/role).
  if (targetMember.role === "admin" && !isOwner) {
    return NextResponse.json(
      { error: "Only the workspace owner can remove an admin." },
      { status: 403 }
    );
  }

  // Find tasks in this workspace where targetUserId is assigned so we preserve
  // the ">= 1 owner" invariant on any task that still has remaining contributors.
  const affectedTasks = await prisma.task.findMany({
    where: {
      workspaceId,
      assignees: { some: { userId: targetUserId } },
    },
    select: {
      id: true,
      title: true,
      assignees: {
        select: { userId: true, role: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const promotions: Array<{ taskId: string; taskTitle: string; userId: string }> = [];
  for (const t of affectedTasks) {
    const remaining = t.assignees.filter((a) => a.userId !== targetUserId);
    if (remaining.length > 0 && !remaining.some((a) => a.role === "owner")) {
      promotions.push({ taskId: t.id, taskTitle: t.title, userId: remaining[0].userId });
    }
  }

  await prisma.$transaction([
    ...promotions.map((p) =>
      prisma.taskAssignment.update({
        where: { taskId_userId: { taskId: p.taskId, userId: p.userId } },
        data: { role: "owner", assignedById: actorUserId },
      })
    ),
    prisma.taskAssignment.deleteMany({
      where: {
        userId: targetUserId,
        task: { workspaceId },
      },
    }),
    prisma.goal.updateMany({
      where: { workspaceId, ownerId: targetUserId },
      data: { ownerId: requesterMember.workspace.ownerId },
    }),
    prisma.workspaceMember.delete({
      where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    }),
    prisma.activityLog.create({
      data: {
        workspaceId,
        userId: actorUserId,
        entityType: "workspace",
        entityId: workspaceId,
        action: "member_removed",
        diff: {
          removedUserId: targetUserId,
          removedEmail: targetMember.user.email,
          removedRole: targetMember.role,
        },
      },
    }),
  ]);

  invalidateWorkspaceDataCache({ workspaceId, userId: targetUserId });
  invalidateAuthCache(targetUserId);

  // Notify promoted task owners — never the actor (consistent with setTaskAssignments).
  if (promotions.length > 0) {
    const assignerName = resolveActorName(
      requesterMember.user?.name,
      requesterMember.user?.email
    );
    for (const p of promotions) {
      if (p.userId === actorUserId) continue;
      dispatchTaskAssignmentNotification({
        assigneeId: p.userId,
        assignerId: actorUserId,
        assignerName,
        taskId: p.taskId,
        taskTitle: p.taskTitle,
        workspaceId,
        role: "owner",
        promoted: true,
      }).catch((err) =>
        console.error(
          "[workspace-member-removal] Promotion notification failed:",
          err
        )
      );
    }
  }

  return NextResponse.json({ success: true });
}

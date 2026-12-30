import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { resolveMentions } from "@/lib/mentions";
import sanitizeHtml from "sanitize-html";
import {
  dispatchMentionNotification,
  dispatchCommentNotification,
} from "@/lib/notifications";
import { ownerIdsOf } from "@/lib/task-assignments";

/**
 * SECURITY (HIGH-4): Sanitize comment body before storage to prevent stored XSS.
 * Allow a small allowlist of safe inline formatting tags; strip everything else.
 *
 * SECURITY (H-4 / CVE-2026-44990):
 *   - disallowedTagsMode is set to "escape" to neutralize the default-discard
 *     path bug in sanitize-html ≤ 2.17.4 where <xmp>/<textarea> disallowed
 *     tags could leak raw script content into stored HTML.
 *   - allowedSchemes is explicitly enumerated (already was; kept for clarity).
 *   - Force all <a> links through noopener + no-referrer (tabnabbing).
 */
function sanitizeCommentBody(raw: string): string {
  return sanitizeHtml(raw, {
    allowedTags: ["b", "i", "em", "strong", "u", "s", "code", "a", "br"],
    allowedAttributes: {
      a: ["href", "target", "rel"],
    },
    allowedSchemes: ["https", "http", "mailto"],
    disallowedTagsMode: "escape",
    transformTags: {
      // Force all links to open in a new tab with noopener for safety
      a: (_tagName, attribs) => ({
        tagName: "a",
        attribs: { ...attribs, target: "_blank", rel: "noopener noreferrer" },
      }),
    },
  });
}

const createSchema = z.object({
  body: z.string().min(1).max(2000),
  entityType: z.enum(["goal", "milestone", "task", "document"]),
  goalId: z.string().optional(),
  milestoneId: z.string().optional(),
  taskId: z.string().optional(),
  documentId: z.string().optional(),
}).refine(
  (data) => data.goalId || data.milestoneId || data.taskId || data.documentId,
  {
    message: "At least one entity reference is required (goalId, milestoneId, taskId, or documentId)",
    // Point at the first entity field so the error is easy to surface in client validation
    path: ["goalId"],
  }
);

/**
 * Resolve the workspaceId for the entity being commented on.
 * Uses targeted select queries — only fetches the workspaceId field.
 * Returns null if the entity does not exist.
 */
async function resolveWorkspaceId(
  entityType: string,
  goalId?: string,
  milestoneId?: string,
  taskId?: string,
  documentId?: string,
): Promise<string | null> {
  try {
    if (entityType === "goal" && goalId) {
      const goal = await prisma.goal.findUnique({
        where: { id: goalId },
        select: { workspaceId: true },
      });
      return goal?.workspaceId ?? null;
    }
    if (entityType === "milestone" && milestoneId) {
      const ms = await prisma.milestone.findUnique({
        where: { id: milestoneId },
        select: { goal: { select: { workspaceId: true } } },
      });
      return ms?.goal?.workspaceId ?? null;
    }
    if (entityType === "task" && taskId) {
      const task = await prisma.task.findUnique({
        where: { id: taskId },
        select: { milestone: { select: { goal: { select: { workspaceId: true } } } } },
      });
      return task?.milestone?.goal?.workspaceId ?? null;
    }
    if (entityType === "document" && documentId) {
      const doc = await prisma.document.findUnique({
        where: { id: documentId },
        select: { workspaceId: true },
      });
      return doc?.workspaceId ?? null;
    }
  } catch {
    // Swallow — returns null below, treated as 404
  }
  return null;
}

const entityTypeSchema = z.enum(["goal", "milestone", "task", "document"]);

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const parsedType = entityTypeSchema.safeParse(searchParams.get("entityType"));
  const entityId = searchParams.get("entityId") ?? "";

  if (!parsedType.success || !entityId) {
    return NextResponse.json({ error: "Valid entityType and entityId are required" }, { status: 400 });
  }
  const entityType = parsedType.data;

  const workspaceId = await resolveWorkspaceId(
    entityType,
    entityType === "goal" ? entityId : undefined,
    entityType === "milestone" ? entityId : undefined,
    entityType === "task" ? entityId : undefined,
    entityType === "document" ? entityId : undefined
  );
  if (!workspaceId) return NextResponse.json({ error: "Entity not found" }, { status: 404 });

  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: session.user.id } },
  });
  if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const entityFilter =
    entityType === "goal"
      ? { goalId: entityId }
      : entityType === "milestone"
      ? { milestoneId: entityId }
      : entityType === "task"
      ? { taskId: entityId }
      : { documentId: entityId };

  const comments = await prisma.comment.findMany({
    where: { entityType, ...entityFilter },
    include: { author: { select: { id: true, name: true, image: true } } },
    orderBy: { createdAt: "asc" },
    take: 200,
    relationLoadStrategy: "join",
  });

  return NextResponse.json({ comments });
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const { entityType, goalId, milestoneId, taskId, documentId } = parsed.data;

  const workspaceId = await resolveWorkspaceId(entityType, goalId, milestoneId, taskId, documentId);
  if (!workspaceId) return NextResponse.json({ error: "Entity not found" }, { status: 404 });

  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: session.user.id } },
  });
  if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Resolve any @mentions present in the comment body
  const mentions = await resolveMentions(parsed.data.body, workspaceId);
  const mentionedUserIds = mentions.map((m) => m.user.id);
  const entityId = goalId ?? milestoneId ?? taskId ?? documentId;
  const resolvedEntityId = entityId!;

  // Sanitize body before storage — strip disallowed HTML to prevent stored XSS
  const sanitizedBody = sanitizeCommentBody(parsed.data.body);

  // Create comment + activity log in a single transaction
  const [comment] = await prisma.$transaction([
    prisma.comment.create({
      data: {
        body: sanitizedBody,
        authorId: session.user.id,
        entityType: parsed.data.entityType,
        goalId: goalId ?? null,
        milestoneId: milestoneId ?? null,
        taskId: taskId ?? null,
        documentId: documentId ?? null,
      },
      include: { author: { select: { id: true, name: true, image: true } } },
    }),
    prisma.activityLog.create({
      data: {
        workspaceId,
        userId: session.user.id,
        entityType,
        entityId: resolvedEntityId,
        action: "commented",
        diff: {
          mentionedUserIds,
          mentionsCount: mentions.length,
          handles: mentions.map((m) => m.handle),
        },
      },
    }),
  ]);

  // Dispatch real-time and persistent notifications (fire-and-forget)
  const authorName = session.user.name || "A team member";

  // 1. Mention notifications
  if (mentionedUserIds.length > 0) {
    dispatchMentionNotification({
      mentionedUserIds,
      authorId: session.user.id,
      authorName,
      workspaceId,
      entityType: parsed.data.entityType,
      entityId: resolvedEntityId,
      commentBody: parsed.data.body,
    }).catch((err) => console.error("[comments/route] Mention notification failed:", err));
  }

  // 2. Entity owner/assignee comment notification
  (async () => {
    try {
      let targetUserIds: string[] = [];
      let entityTitle: string | undefined;

      if (entityType === "task" && taskId) {
        const task = await prisma.task.findUnique({
          where: { id: taskId },
          select: { title: true, assignees: { select: { userId: true, role: true } } },
        });
        targetUserIds = task ? ownerIdsOf(task.assignees) : [];
        entityTitle = task?.title;
      } else if (entityType === "goal" && goalId) {
        const goal = await prisma.goal.findUnique({
          where: { id: goalId },
          select: { ownerId: true, title: true },
        });
        targetUserIds = goal?.ownerId ? [goal.ownerId] : [];
        entityTitle = goal?.title;
      } else if (entityType === "document" && documentId) {
        const doc = await prisma.document.findUnique({
          where: { id: documentId },
          select: { authorId: true, title: true },
        });
        targetUserIds = doc?.authorId ? [doc.authorId] : [];
        entityTitle = doc?.title;
      }

      // Notify accountable owners only; skip self and anyone already mentioned.
      for (const targetUserId of targetUserIds) {
        if (targetUserId === session.user.id) continue;
        if (mentionedUserIds.includes(targetUserId)) continue;
        await dispatchCommentNotification({
          targetUserId,
          authorId: session.user.id,
          authorName,
          workspaceId,
          entityType: parsed.data.entityType,
          entityId: resolvedEntityId,
          entityTitle,
          commentBody: parsed.data.body,
        });
      }
    } catch (err) {
      console.error("[comments/route] Comment notification failed:", err);
    }
  })();

  return NextResponse.json({ comment, mentions }, { status: 201 });
}

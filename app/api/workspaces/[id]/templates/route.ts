import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { TEMPLATES, TemplateName } from "@/lib/templates";
import { invalidateWorkspaceDataCache } from "@/lib/workspace-data";
import { z } from "zod";

const customTaskSchema = z.object({
  title: z.string().min(1).max(255),
  status: z.enum(["todo", "in_progress", "in_review", "blocked", "done"]).default("todo"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  storyPoints: z.number().int().min(0).max(100).nullable().optional(),
  order: z.number().int().default(0),
});

const customMilestoneSchema = z.object({
  title: z.string().min(1).max(255),
  description: z.string().max(1000).default(""),
  status: z.enum(["planned", "in_progress", "completed", "delayed"]).default("planned"),
  order: z.number().int().default(0),
  tasks: z.array(customTaskSchema).max(50).default([]),
});

const customGoalSchema = z.object({
  title: z.string().min(1).max(255),
  objective: z.string().max(2000).default(""),
  status: z.enum(["draft", "active", "completed", "cancelled"]).default("active"),
  keyResults: z.array(z.unknown()).default([]),
  milestones: z.array(customMilestoneSchema).max(30).default([]),
});

const schema = z.object({
  template: z.enum(["blank", "okr_board", "product_roadmap", "quarterly_plan", "custom"] as const),
  customData: z
    .object({
      name: z.string().min(1).max(120).optional(),
      goals: z.array(customGoalSchema).min(1).max(20),
    })
    .optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: workspaceId } = await params;

  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: session.user.id } },
    include: { workspace: { select: { ownerId: true } } },
  });

  if (!member) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });

  const isOwner = member.workspace.ownerId === session.user.id;
  if (!isOwner && member.role !== "admin" && member.role !== "pm") {
    return NextResponse.json(
      { error: "Only admins and PMs can apply templates." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  let tmpl: {
    goals: Array<{
      title: string;
      objective: string;
      status: "draft" | "active" | "completed" | "cancelled";
      targetDate?: Date;
      keyResults: unknown[];
      milestones: Array<{
        title: string;
        description: string;
        status: "planned" | "in_progress" | "completed" | "delayed";
        targetDate?: Date;
        order: number;
        tasks: Array<{
          title: string;
          status: "todo" | "in_progress" | "in_review" | "blocked" | "done";
          priority: "low" | "medium" | "high" | "urgent";
          storyPoints?: number | null;
          order: number;
        }>;
      }>;
    }>;
  };

  if (parsed.data.template === "custom") {
    if (!parsed.data.customData) {
      return NextResponse.json({ error: "Custom template payload required" }, { status: 400 });
    }
    const defaultTarget = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    tmpl = {
      goals: parsed.data.customData.goals.map((g) => ({
        ...g,
        targetDate: defaultTarget,
        milestones: g.milestones.map((m, idx) => ({
          ...m,
          targetDate: new Date(Date.now() + (idx + 2) * 7 * 24 * 60 * 60 * 1000),
          tasks: m.tasks,
        })),
      })),
    };
  } else {
    const tmplDef = TEMPLATES[parsed.data.template as TemplateName];
    if (!tmplDef) return NextResponse.json({ error: "Unknown template" }, { status: 400 });
    tmpl = tmplDef.data as unknown as typeof tmpl;
  }

  // Apply template in a transaction
  await prisma.$transaction(async (tx) => {
    // Create goals with milestones and tasks
    for (const goal of tmpl.goals) {
      await tx.goal.create({
        data: {
          workspaceId,
          title: goal.title,
          objective: goal.objective,
          status: goal.status,
          targetDate: goal.targetDate,
          keyResults: goal.keyResults as never,
          healthScore: 0,
          milestones: {
            create: goal.milestones.map((ms) => ({
              title: ms.title,
              description: ms.description,
              status: ms.status,
              targetDate: ms.targetDate,
              order: ms.order,
              tasks: {
                create: ms.tasks.map((t) => ({
                  title: t.title,
                  status: t.status,
                  priority: t.priority,
                  storyPoints: t.storyPoints,
                  order: t.order,
                  dueDate: ms.targetDate ?? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                  workspaceId,
                })),
              },
            })),
          },
        },
      });
    }
  });

  await prisma.activityLog.create({
    data: {
      workspaceId,
      userId: session.user.id,
      entityType: "workspace",
      entityId: workspaceId,
      action: "template_applied",
      diff: { template: parsed.data.template } as never,
    },
  });

  invalidateWorkspaceDataCache({ workspaceId });

  return NextResponse.json({ success: true, template: parsed.data.template });
}

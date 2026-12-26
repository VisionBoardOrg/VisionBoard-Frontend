import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { TEMPLATES, TemplateName } from "@/lib/templates";
import {
  TemplatesGridClient,
  type TemplateCardItem,
  type TemplatePreviewGoal,
} from "@/components/workspace/TemplatesGridClient";
import { getSlimWorkspaceMembership, getWorkspaceName } from "@/lib/workspace-data";

interface TemplatesPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: TemplatesPageProps) {
  const { id } = await params;
  const workspace = await getWorkspaceName(id);
  return { title: `Templates — ${workspace?.name ?? "Workspace"}` };
}

export default async function TemplatesPage({ params }: TemplatesPageProps) {
  const session = await auth();
  if (!session) redirect("/auth/login");
  const { id } = await params;

  const [member, workspaceInfo, currentGoals] = await Promise.all([
    getSlimWorkspaceMembership(id, session.user.id),
    getWorkspaceName(id),
    prisma.goal.findMany({
      where: { workspaceId: id },
      select: {
        title: true,
        objective: true,
        status: true,
        keyResults: true,
        milestones: {
          orderBy: { order: "asc" },
          select: {
            title: true,
            description: true,
            status: true,
            order: true,
            tasks: {
              orderBy: { order: "asc" },
              select: {
                title: true,
                status: true,
                priority: true,
                storyPoints: true,
                order: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 20,
    }),
  ]);

  if (!member) redirect("/dashboard");

  const canApply =
    member.workspace.ownerId === session.user.id ||
    member.role === "admin" ||
    member.role === "pm";

  const builtInTemplates: TemplateCardItem[] = Object.entries(TEMPLATES)
    .filter(([key]) => key !== "blank")
    .map(([key, value]) => ({
      id: key as TemplateName,
      name: value.name,
      description: value.description,
      icon: value.icon,
      goals: value.data.goals.map((g) => ({
        title: g.title,
        objective: g.objective,
        status: g.status,
        keyResults: g.keyResults,
        milestones: g.milestones.map((m) => ({
          title: m.title,
          description: m.description,
          status: m.status,
          order: m.order,
          tasks: m.tasks.map((t) => ({
            title: t.title,
            status: t.status,
            priority: t.priority,
            storyPoints: t.storyPoints,
            order: t.order,
          })),
        })),
      })),
    }));

  const currentWorkspaceGoals: TemplatePreviewGoal[] = currentGoals.map((g) => ({
    title: g.title,
    objective: g.objective,
    status: g.status,
    keyResults: Array.isArray(g.keyResults)
      ? (g.keyResults as TemplatePreviewGoal["keyResults"])
      : [],
    milestones: g.milestones.map((m) => ({
      title: m.title,
      description: m.description ?? "",
      status: m.status,
      order: m.order,
      tasks: m.tasks.map((t) => ({
        title: t.title,
        status: t.status,
        priority: t.priority,
        storyPoints: t.storyPoints,
        order: t.order,
      })),
    })),
  }));

  return (
    <TemplatesGridClient
      workspaceId={id}
      workspaceName={workspaceInfo?.name ?? "Workspace"}
      canApply={canApply}
      builtInTemplates={builtInTemplates}
      currentWorkspaceGoals={currentWorkspaceGoals}
    />
  );
}

import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { RoadmapView } from "@/components/roadmap/RoadmapView";
import { checkPlanLimit } from "@/lib/plan-limits";
import {
  getSlimWorkspaceMembership,
  getWorkspaceName,
} from "@/lib/workspace-data";

interface RoadmapPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ milestoneId?: string; new?: string }>;
}

export async function generateMetadata({ params }: RoadmapPageProps) {
  const { id } = await params;
  const workspace = await getWorkspaceName(id);
  return { title: `Roadmap — ${workspace?.name ?? "VisionBoard"}` };
}

export default async function RoadmapPage({ params, searchParams }: RoadmapPageProps) {
  const session = await auth();
  if (!session) redirect("/auth/login");

  const [{ id }, { milestoneId, new: openNew }] = await Promise.all([params, searchParams]);

  // getSlimWorkspaceMembership is shared with WorkspaceLayout via React.cache()
  // — zero duplicate DB round-trips, and includes workspace.owner.plan.
  const [member, goals] = await Promise.all([
    getSlimWorkspaceMembership(id, session.user.id),
    prisma.goal.findMany({
      relationLoadStrategy: "join",
      where: { workspaceId: id },
      include: {
        milestones: {
          include: {
            tasks: {
              select: {
                id: true,
                title: true,
                status: true,
                dueDate: true,
              },
            },
          },
          orderBy: { order: "asc" },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 100,
    }),
  ]);

  if (!member) redirect("/dashboard");

  // Workspace plan limits always follow the workspace owner's plan, never the viewer's plan.
  const plan = member.workspace.owner.plan;
  const limit = checkPlanLimit(
    { plan, currentAiCredits: 0, currentMemberCount: 0, currentDocumentCount: 0, currentWorkspaceCount: 0 },
    "timeline_gantt"
  );
  const isGated = !limit.allowed;

  return (
    <RoadmapView
      workspaceId={id}
      goals={goals as never}
      isGated={isGated}
      upgradePrompt={limit.reason}
      userRole={member.role}
      initialSelectedMilestoneId={milestoneId}
      initialOpenNewMilestone={openNew === "1"}
    />
  );
}

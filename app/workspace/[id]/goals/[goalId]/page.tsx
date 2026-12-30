import { cache } from "react";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { GoalDetail } from "@/components/goals/GoalDetail";
import { getSlimWorkspaceMembership, getWorkspaceName } from "@/lib/workspace-data";

interface GoalPageProps {
  params: Promise<{ id: string; goalId: string }>;
}

const getGoalDetail = cache(async (goalId: string) =>
  prisma.goal.findUnique({
    relationLoadStrategy: "join",
    where: { id: goalId },
    include: {
      owner: { select: { id: true, name: true, image: true } },
      milestones: {
        include: { tasks: { orderBy: { order: "asc" } } },
        orderBy: { order: "asc" },
      },
      // Only fetch document metadata on the detail page — the content JSONB
      // blob is only needed inside the editor, not in the goal detail sidebar.
      documents: {
        select: {
          id: true,
          title: true,
          updatedAt: true,
          linkedGoalId: true,
          linkedMilestoneId: true,
          linkedTaskId: true,
          author: { select: { id: true, name: true } },
        },
      },
      comments: {
        include: { author: { select: { id: true, name: true, image: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  })
);

export async function generateMetadata({ params }: GoalPageProps) {
  const { id, goalId } = await params;
  const [workspace, goal] = await Promise.all([
    getWorkspaceName(id),
    getGoalDetail(goalId),
  ]);
  const title = goal && goal.workspaceId === id ? goal.title : "Goal";
  return { title: `${title} — ${workspace?.name ?? "VisionBoard"}` };
}

export default async function GoalPage({ params }: GoalPageProps) {
  const session = await auth();
  if (!session) redirect("/auth/login");
  const { id, goalId } = await params;

  // getSlimWorkspaceMembership is deduplicated with WorkspaceLayout via React.cache().
  // getGoalDetail is deduplicated with generateMetadata via React.cache().
  const [member, goal, rawMembers, workspaceDocs] = await Promise.all([
    getSlimWorkspaceMembership(id, session.user.id),
    getGoalDetail(goalId),
    prisma.workspaceMember.findMany({
      relationLoadStrategy: "join",
      where: { workspaceId: id },
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.document.findMany({
      relationLoadStrategy: "join",
      where: { workspaceId: id },
      select: { id: true, title: true, linkedGoalId: true, author: { select: { name: true } } },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
  ]);

  if (!member) redirect("/dashboard");
  if (!goal || goal.workspaceId !== id) redirect(`/workspace/${id}/goals`);

  const canEdit = member.role === "admin" || member.role === "pm";
  const members = rawMembers.map((m) => ({
    id: m.user.id,
    name: m.user.name,
    email: m.user.email,
    image: m.user.image,
  }));

  return (
    <GoalDetail
      goal={goal as never}
      workspaceId={id}
      userId={session.user.id}
      canEdit={canEdit}
      members={members}
      availableDocs={workspaceDocs}
    />
  );
}

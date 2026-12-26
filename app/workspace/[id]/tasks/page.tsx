import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { TasksFilteredList, type MilestoneOption } from "@/components/tasks/TasksFilteredList";
import { getSlimWorkspaceMembership, getWorkspaceName } from "@/lib/workspace-data";
import { assigneesInclude } from "@/lib/task-assignments";

interface TasksPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    taskId?: string;
    milestoneId?: string;
    goalId?: string;
    filter?: string;
    scope?: string;
  }>;
}

const PRIORITY_WEIGHT: Record<string, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const TASK_LIMIT = 200;

export async function generateMetadata({ params }: TasksPageProps) {
  const { id } = await params;
  const workspace = await getWorkspaceName(id);
  return { title: `My Tasks — ${workspace?.name ?? "VisionBoard"}` };
}

export default async function TasksPage({ params, searchParams }: TasksPageProps) {
  const session = await auth();
  if (!session) redirect("/auth/login");

  const [{ id }, query] = await Promise.all([params, searchParams]);

  const [member, rawTasks, rawMilestones, rawMembers] = await Promise.all([
    getSlimWorkspaceMembership(id, session.user.id),
    prisma.task.findMany({
      where: { workspaceId: id },
      include: {
        ...assigneesInclude,
        milestone: {
          select: {
            id: true,
            title: true,
            goal: { select: { id: true, title: true } },
          },
        },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      take: TASK_LIMIT,
    }),
    prisma.milestone.findMany({
      where: { goal: { workspaceId: id } },
      select: {
        id: true,
        title: true,
        goalId: true,
        goal: { select: { title: true } },
      },
      orderBy: { order: "asc" },
      take: 100,
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId: id },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { joinedAt: "asc" },
    }),
  ]);

  if (!member) redirect("/dashboard");

  const tasks = rawTasks.toSorted((a, b) => {
    const wDiff = (PRIORITY_WEIGHT[b.priority] ?? 2) - (PRIORITY_WEIGHT[a.priority] ?? 2);
    if (wDiff !== 0) return wDiff;
    const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
    const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
    return aDue - bDue;
  });

  const milestones: MilestoneOption[] = rawMilestones.map((m) => ({
    id: m.id,
    title: m.title,
    goalId: m.goalId,
    goalTitle: m.goal.title,
  }));

  const members = rawMembers.map((m) => ({
    id: m.user.id,
    name: m.user.name,
    email: m.user.email,
    image: m.user.image,
  }));

  const canDelete = member.role === "admin" || member.role === "pm";

  return (
    <TasksFilteredList
      tasks={tasks}
      workspaceId={id}
      currentUserId={session.user.id}
      milestones={milestones}
      members={members}
      canDelete={canDelete}
      highlightedTaskId={query.taskId ?? null}
      initialMilestoneId={query.milestoneId ?? null}
      initialGoalId={query.goalId ?? null}
      initialOverdueOnly={query.filter === "overdue"}
      initialScope={query.scope === "all" ? "all" : undefined}
      truncated={rawTasks.length >= TASK_LIMIT}
    />
  );
}

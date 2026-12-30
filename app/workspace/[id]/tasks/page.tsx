import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TasksFilteredList } from "@/components/tasks/TasksFilteredList";
import {
  getSlimWorkspaceMembership,
  getWorkspaceName,
  getWorkspaceTasksPageData,
} from "@/lib/workspace-data";

interface TasksPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    taskId?: string;
    milestoneId?: string;
    goalId?: string;
    filter?: string;
    scope?: string;
    new?: string;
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
  const [session, { id }, query] = await Promise.all([
    auth(),
    params,
    searchParams,
  ]);
  if (!session) redirect("/auth/login");

  const [member, { tasks: rawTasks, milestones, members }] = await Promise.all([
    getSlimWorkspaceMembership(id, session.user.id),
    getWorkspaceTasksPageData(id, TASK_LIMIT),
  ]);

  if (!member) redirect("/dashboard");

  const tasks = rawTasks.toSorted((a, b) => {
    const wDiff = (PRIORITY_WEIGHT[b.priority] ?? 2) - (PRIORITY_WEIGHT[a.priority] ?? 2);
    if (wDiff !== 0) return wDiff;
    const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
    const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
    return aDue - bDue;
  });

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
      initialOpenNew={query.new === "1"}
      truncated={rawTasks.length >= TASK_LIMIT}
    />
  );
}

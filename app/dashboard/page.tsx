import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import Link from "next/link";
import {
  Building2,
  ArrowRight,
  Kanban,
  Plus,
  Crown,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Calendar,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PLAN_LIMITS } from "@/lib/plan-limits";
import { formatRoleLabel } from "@/lib/roles";
import { UserSummaryCards } from "@/components/dashboard/UserSummaryCards";
import { AppShell } from "@/components/layout/AppShell";
import { getUserPlanAndCredits } from "@/lib/workspace-data";
import { getSafeCallbackUrl } from "@/lib/safe-redirect";
import { formatAppDate } from "@/lib/format-date";

export const metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

const PLAN_LABELS: Record<string, string> = {
  free: "Free",
  startup: "Startup",
  growth: "Growth",
  enterprise: "Enterprise",
};

const PRIORITY_BADGE: Record<string, string> = {
  urgent: "bg-red-50 text-danger border-red-200",
  high: "bg-amber-50 text-amber-700 border-amber-200",
  medium: "bg-blue-faint text-blue border-blue-light",
  low: "bg-slate-100 text-slate-600 border-border",
};

const STATUS_LABEL: Record<string, string> = {
  todo: "To do",
  in_progress: "In progress",
  in_review: "In review",
  blocked: "Blocked",
  done: "Done",
};

export default async function DashboardPage() {
  const session = await auth();
  if (!session) redirect("/auth/login");

  const [user, userMemberships, taskStatusGroups, upcomingAssignedTasks] = await Promise.all([
    getUserPlanAndCredits(session.user.id),
    prisma.workspaceMember.findMany({
      relationLoadStrategy: "join",
      where: { userId: session.user.id },
      include: {
        workspace: {
          select: {
            id: true,
            name: true,
            ownerId: true,
            owner: { select: { plan: true } },
            _count: { select: { members: true, goals: true, documents: true } },
          },
        },
      },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.$queryRaw<Array<{ status: string; count: number }>>`
      SELECT t."status"::text AS status, COUNT(*)::int AS count
      FROM "Task" t
      INNER JOIN "TaskAssignment" ta ON ta."taskId" = t."id"
      WHERE ta."userId" = ${session.user.id}
      GROUP BY t."status"
    `,
    prisma.task.findMany({
      relationLoadStrategy: "join",
      where: {
        assignees: { some: { userId: session.user.id } },
        status: { not: "done" },
      },
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        dueDate: true,
        workspaceId: true,
        milestone: {
          select: {
            title: true,
            goal: { select: { title: true } },
          },
        },
      },
      orderBy: [{ dueDate: "asc" }, { updatedAt: "desc" }],
      take: 8,
    }),
  ]);

  if (userMemberships.length === 0) {
    const cookieStore = await cookies();
    const pendingInvite = getSafeCallbackUrl(
      cookieStore.get("vb_pending_invite")?.value,
      ""
    );
    if (pendingInvite.startsWith("/invite/")) {
      redirect(pendingInvite);
    }
    redirect("/onboarding");
  }

  const primaryWorkspace = userMemberships[0].workspace;
  const activeTasksWorkspaceId =
    upcomingAssignedTasks[0]?.workspaceId ?? primaryWorkspace.id;
  const workspaceNameMap = new Map(
    userMemberships.map((m) => [m.workspace.id, m.workspace.name])
  );
  const plan = user?.plan ?? "free";

  const totalWorkspaces = userMemberships.length;
  let totalAssigned = 0;
  let totalDone = 0;
  for (const group of taskStatusGroups) {
    const count = Number(group.count) || 0;
    totalAssigned += count;
    if (group.status === "done") {
      totalDone += count;
    }
  }
  const activeAssignedCount = Math.max(0, totalAssigned - totalDone);
  const completionRate = totalAssigned > 0 ? (totalDone / totalAssigned) * 100 : 0;

  const userDisplayName =
    (session.user.name?.trim() || "") !== "" ? session.user.name! : session.user.email ?? "";
  const firstName = session.user.name?.trim().split(/\s+/)[0] || userDisplayName;
  const nowMs = Date.now();

  return (
    <AppShell
      workspaceId={null}
      workspaces={userMemberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
      }))}
      role={session.user.role}
      plan={plan}
      aiCreditsUsed={user?.aiCreditsUsed ?? 0}
      aiCreditsMax={PLAN_LIMITS[plan].aiCreditsPerMonth ?? -1}
      userId={session.user.id}
      userName={session.user.name}
      userEmail={session.user.email}
      userImage={session.user.image}
      emailVerified={session.user.emailVerified}
      isOwner={primaryWorkspace.ownerId === session.user.id}
    >
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Welcome Section */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-ink">
              Welcome back, {firstName}
            </h1>
            <p className="text-slate text-sm mt-1">
              Here&apos;s an overview of your workspaces and active assigned tasks.
            </p>
          </div>
          <Link
            href="/workspaces?new=1"
            className="self-start sm:self-auto inline-flex items-center gap-2 bg-blue text-white rounded-xl px-4 py-2.5 text-sm font-semibold hover:bg-blue-mid transition-colors"
          >
            <Plus size={15} aria-hidden="true" /> New workspace
          </Link>
        </div>

        {/* Clickable Aggregate KPI Cards (no duplicate profile card) */}
        <UserSummaryCards
          workspaceCount={totalWorkspaces}
          assignedTaskCount={totalAssigned}
          activeAssignedCount={activeAssignedCount}
          completionRate={completionRate}
          tasksHref={
            upcomingAssignedTasks.length > 0
              ? "#assigned-tasks"
              : `/workspace/${primaryWorkspace.id}/tasks`
          }
          completedTasksHref={`/workspace/${activeTasksWorkspaceId}/tasks`}
        />

        {/* Workspaces Section */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-ink">Your Workspaces</h2>
            <div className="flex items-center gap-3">
              <Link
                href="/workspaces?new=1"
                className="text-xs font-semibold text-slate hover:text-ink inline-flex items-center gap-1"
              >
                <Plus size={12} aria-hidden="true" /> Create
              </Link>
              <Link
                href="/workspaces"
                className="text-xs font-semibold text-blue hover:underline"
              >
                Manage all
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {userMemberships.map((m) => {
              const isWsOwner = m.workspace.ownerId === session.user.id;
              const isAdminRole = m.role === "admin";
              return (
                <div
                  key={m.workspace.id}
                  className="relative bg-white rounded-2xl border border-border p-5 flex flex-col justify-between space-y-4 hover:border-blue/40 hover:shadow-sm transition-all group"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-faint flex items-center justify-center text-blue shrink-0 font-bold">
                      <Building2 size={20} aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-ink group-hover:text-blue transition-colors truncate">
                        <Link
                          href={`/workspace/${m.workspace.id}/workspace`}
                          className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:underline"
                        >
                          {m.workspace.name}
                        </Link>
                      </h3>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          {PLAN_LABELS[m.workspace.owner.plan] ?? m.workspace.owner.plan}
                        </span>
                        {isWsOwner ? (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                            <Crown size={9} aria-hidden="true" /> Owner
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                            {isAdminRole ? "Admin" : "Member"}
                          </span>
                        )}
                        {!isAdminRole && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-blue-faint text-blue">
                            View: {formatRoleLabel(m.role)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-border/60 text-xs text-slate">
                    <span>
                      {m.workspace._count.members} member{m.workspace._count.members !== 1 ? "s" : ""} · {m.workspace._count.goals} goal{m.workspace._count.goals !== 1 ? "s" : ""}
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      <Link
                        href={`/workspace/${m.workspace.id}/board`}
                        className="relative z-10 inline-flex items-center gap-1 text-slate hover:text-blue font-medium transition-colors"
                      >
                        <Kanban size={12} aria-hidden="true" />
                        Board
                      </Link>
                      <span className="font-semibold text-blue inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform" aria-hidden="true">
                        Overview <ArrowRight size={13} />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Assigned Tasks Preview List */}
        <section id="assigned-tasks" className="space-y-4 scroll-mt-20">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-ink">Your Active Tasks</h2>
              <p className="text-xs text-muted mt-0.5">
                {activeAssignedCount === 0
                  ? "You're all caught up across every workspace."
                  : `Showing ${upcomingAssignedTasks.length} of ${activeAssignedCount} open task${activeAssignedCount !== 1 ? "s" : ""} assigned to you`}
              </p>
            </div>
            <Link
              href={`/workspace/${activeTasksWorkspaceId}/tasks`}
              className="text-xs font-semibold text-blue hover:underline inline-flex items-center gap-1"
            >
              Open Tasks <ArrowRight size={12} aria-hidden="true" />
            </Link>
          </div>

          {upcomingAssignedTasks.length === 0 ? (
            <div className="bg-white rounded-2xl border border-border p-8 text-center">
              <CheckCircle2 size={30} className="text-emerald-500 mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-semibold text-ink">No open tasks assigned to you</p>
              <p className="text-xs text-slate mt-1">
                Completed {totalDone} task{totalDone !== 1 ? "s" : ""} across your workspaces.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-border divide-y divide-border overflow-hidden">
              {upcomingAssignedTasks.map((task) => {
                const wsName = workspaceNameMap.get(task.workspaceId) ?? "Workspace";
                const isOverdue = Boolean(
                  task.dueDate && new Date(task.dueDate).getTime() < nowMs
                );
                return (
                  <Link
                    key={task.id}
                    href={`/workspace/${task.workspaceId}/tasks?taskId=${task.id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3.5 hover:bg-offwhite/70 transition-colors group"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {task.status === "blocked" ? (
                          <AlertTriangle size={14} className="text-danger shrink-0" aria-hidden="true" />
                        ) : (
                          <Clock size={14} className="text-blue shrink-0" aria-hidden="true" />
                        )}
                        <span className="text-sm font-semibold text-ink truncate group-hover:text-blue transition-colors">
                          {task.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted mt-1 flex-wrap pl-5">
                        <span className="font-medium text-slate">{wsName}</span>
                        {task.milestone?.title && (
                          <>
                            <span>·</span>
                            <span className="truncate max-w-[220px]">
                              {task.milestone.goal?.title
                                ? `${task.milestone.goal.title} → ${task.milestone.title}`
                                : task.milestone.title}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pl-5 sm:pl-0 flex-wrap">
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border capitalize ${
                          PRIORITY_BADGE[task.priority] ?? "bg-slate-100 text-slate-600 border-border"
                        }`}
                      >
                        {task.priority}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-offwhite text-slate border border-border">
                        {STATUS_LABEL[task.status] ?? task.status}
                      </span>
                      {task.dueDate && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${
                            isOverdue
                              ? "bg-red-50 text-danger border border-red-200"
                              : "text-muted"
                          }`}
                        >
                          <Calendar size={11} aria-hidden="true" />
                          {isOverdue ? "Overdue · " : "Due "}
                          {formatAppDate(task.dueDate)}
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

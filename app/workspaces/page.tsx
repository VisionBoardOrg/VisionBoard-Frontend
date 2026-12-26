import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PLAN_LIMITS } from "@/lib/plan-limits";
import { getUserPlanAndCredits } from "@/lib/workspace-data";
import { WorkspacesClient } from "@/components/workspace/WorkspacesClient";
import { AppShell } from "@/components/layout/AppShell";

export const metadata = {
  title: "Your Workspaces",
  robots: { index: false, follow: false },
};

interface WorkspacesPageProps {
  searchParams?: Promise<{ new?: string }>;
}

export default async function WorkspacesPage({ searchParams }: WorkspacesPageProps) {
  const session = await auth();
  if (!session) redirect("/auth/login");
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const initialOpenNew = resolvedSearchParams.new === "1";

  // Get user (shared via cached getUserPlanAndCredits) and all workspaces the user is a member of
  const [user, memberships] = await Promise.all([
    getUserPlanAndCredits(session.user.id),
    prisma.workspaceMember.findMany({
      relationLoadStrategy: "join",
      where: { userId: session.user.id },
      select: {
        role: true,
        joinedAt: true,
        workspace: {
          select: {
            id: true,
            name: true,
            slug: true,
            ownerId: true,
            owner: { select: { id: true, name: true, email: true, plan: true } },
            _count: { select: { members: true, goals: true, documents: true } },
          },
        },
      },
      orderBy: { joinedAt: "asc" },
    }),
  ]);

  // Owned workspace count for plan limit checks
  const ownedCount = memberships.filter(
    (m) => m.workspace.ownerId === session.user.id
  ).length;

  // Active workspace id for shell context
  const activeWorkspaceId = session.user.workspaceId ?? memberships[0]?.workspace.id ?? null;
  const activeMembership = memberships.find((m) => m.workspace.id === activeWorkspaceId);
  const activeWorkspace = activeMembership?.workspace;

  // Use the user's account plan
  const plan = user?.plan ?? "free";
  const limits = PLAN_LIMITS[plan];

  const workspaces = memberships.map((m) => ({
    id: m.workspace.id,
    name: m.workspace.name,
    slug: m.workspace.slug,
    plan: m.workspace.owner.plan ?? "free",
    role: m.role,
    isOwner: m.workspace.ownerId === session.user.id,
    ownerName: m.workspace.owner.name ?? m.workspace.owner.email,
    memberCount: m.workspace._count.members,
    goalCount: m.workspace._count.goals,
    docCount: m.workspace._count.documents,
    joinedAt: m.joinedAt.toISOString(),
  }));

  const workspaceLimit =
    limits.workspaces === null || (limits.workspaces as number) < 0
      ? null
      : (limits.workspaces as number);

  return (
    <AppShell
      workspaceId={null}
      workspaces={workspaces.map((w) => ({ id: w.id, name: w.name }))}
      role={activeMembership?.role ?? session.user.role}
      plan={plan}
      aiCreditsUsed={user?.aiCreditsUsed ?? 0}
      aiCreditsMax={PLAN_LIMITS[plan].aiCreditsPerMonth ?? -1}
      userId={session.user.id}
      userName={session.user.name}
      userEmail={session.user.email}
      userImage={session.user.image}
      emailVerified={session.user.emailVerified}
      isOwner={activeWorkspace?.ownerId === session.user.id}
    >
      <WorkspacesClient
        workspaces={workspaces}
        ownedCount={ownedCount}
        workspaceLimit={workspaceLimit}
        plan={plan}
        userId={session.user.id}
        inAppShell
        initialOpenNew={initialOpenNew}
      />
    </AppShell>
  );
}

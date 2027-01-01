import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { GoalsList } from "@/components/goals/GoalsList";
import { getSlimWorkspaceMembership, getWorkspaceName } from "@/lib/workspace-data";

interface GoalsPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string; health?: string; q?: string }>;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const workspace = await getWorkspaceName(id);
  return { title: `Goals — ${workspace?.name ?? "VisionBoard"}` };
}

export default async function GoalsPage({ params, searchParams }: GoalsPageProps) {
  const session = await auth();
  if (!session) redirect("/auth/login");
  const [{ id }, queryParams] = await Promise.all([params, searchParams]);

  const [member, goals] = await Promise.all([
    getSlimWorkspaceMembership(id, session.user.id),
    prisma.goal.findMany({
      relationLoadStrategy: "join",
      where: { workspaceId: id },
      include: {
        owner: { select: { id: true, name: true, email: true, image: true } },
        milestones: {
          include: {
            tasks: { select: { id: true, status: true, storyPoints: true, dueDate: true } },
          },
          orderBy: { order: "asc" },
        },
        _count: { select: { documents: true, comments: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  if (!member) redirect("/dashboard");

  const canCreate = member.role === "admin" || member.role === "pm";
  const canDelete = member.role === "admin" || member.role === "pm";

  return (
    <GoalsList
      workspaceId={id}
      goals={goals}
      canCreate={canCreate}
      canDelete={canDelete}
      initialOpenNew={queryParams.new === "1" && canCreate}
      initialHealthFilter={queryParams.health}
      initialSearch={queryParams.q ?? ""}
    />
  );
}

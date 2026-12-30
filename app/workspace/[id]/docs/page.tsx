import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocsListClient } from "@/components/docs/DocsListClient";
import { getSlimWorkspaceMembership, getWorkspaceName } from "@/lib/workspace-data";

interface DocsPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; filter?: string }>;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const workspace = await getWorkspaceName(id);
  return { title: `Docs — ${workspace?.name ?? "VisionBoard"}` };
}

export default async function DocsPage({ params, searchParams }: DocsPageProps) {
  const session = await auth();
  if (!session) redirect("/auth/login");
  const [{ id }, { q, filter }] = await Promise.all([params, searchParams]);

  const [member, docs, totalCount] = await Promise.all([
    getSlimWorkspaceMembership(id, session.user.id),
    prisma.document.findMany({
      relationLoadStrategy: "join",
      where: { workspaceId: id },
      select: {
        id: true,
        title: true,
        authorId: true,
        workspaceId: true,
        createdAt: true,
        updatedAt: true,
        linkedGoalId: true,
        linkedMilestoneId: true,
        linkedTaskId: true,
        linkedGoal: { select: { id: true, title: true } },
        linkedMilestone: { select: { id: true, title: true } },
        linkedTask: { select: { id: true, title: true } },
        author: { select: { id: true, name: true, image: true } },
        _count: { select: { comments: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
    }),
    prisma.document.count({ where: { workspaceId: id } }),
  ]);

  if (!member) redirect("/dashboard");

  const serializedDocs = docs.map((d) => ({
    id: d.id,
    title: d.title,
    authorId: d.authorId,
    workspaceId: d.workspaceId,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
    linkedGoalId: d.linkedGoalId,
    linkedMilestoneId: d.linkedMilestoneId,
    linkedTaskId: d.linkedTaskId,
    linkedGoal: d.linkedGoal,
    linkedMilestone: d.linkedMilestone,
    linkedTask: d.linkedTask,
    author: d.author,
    commentCount: d._count.comments,
  }));

  return (
    <DocsListClient
      workspaceId={id}
      initialDocs={serializedDocs}
      totalCount={totalCount}
      initialQuery={(q ?? "").trim()}
      initialFilter={filter ?? "all"}
      currentUserId={session.user.id}
      isAdmin={member.role === "admin"}
    />
  );
}

import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { BoardCanvas } from "@/components/board/BoardCanvas";
import type { BoardLayoutMode } from "@/components/board/BoardLayoutSidePanel";
import {
  getSlimWorkspaceMembership,
  getUserPlanAndCredits,
  getWorkspaceBoardPageData,
  getWorkspaceName,
} from "@/lib/workspace-data";

interface BoardPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: BoardPageProps) {
  const { id } = await params;
  const workspace = await getWorkspaceName(id);
  return { title: `Board — ${workspace?.name ?? "VisionBoard"}` };
}

export default async function BoardPage({ params }: BoardPageProps) {
  const session = await auth();
  if (!session) redirect("/auth/login");

  const { id } = await params;

  // getSlimWorkspaceMembership and getUserPlanAndCredits are already populated
  // by WorkspaceLayout (React.cache within request → 0 extra DB round-trips),
  // and run in parallel with all board data fetches (single wave, no waterfall).
  const [memberCheck, currentUser, { boardItems, goals, milestones, members }] = await Promise.all([
    getSlimWorkspaceMembership(id, session.user.id),
    getUserPlanAndCredits(session.user.id),
    getWorkspaceBoardPageData(id),
  ]);

  if (!memberCheck || !currentUser) redirect("/dashboard");

  const now = new Date();
  const updatedMilestones = milestones.map((m) => {
    if (m.status === "planned" || m.status === "in_progress") {
      if (m.targetDate && new Date(m.targetDate) < now) {
        return { ...m, status: "delayed" as const };
      }
    }
    return m;
  });

  const cookieStore = await cookies();
  const savedLayout = cookieStore.get("vb_board_layout")?.value;
  const initialLayoutMode: BoardLayoutMode =
    savedLayout === "kanban" ? "kanban" : "canvas";

  return (
    <BoardCanvas
      workspaceId={id}
      initialItems={boardItems as never}
      goals={goals as never}
      milestones={updatedMilestones as never}
      members={members.map((m) => m.user)}
      initialLayoutMode={initialLayoutMode}
      currentUser={{
        id: session.user.id,
        name: session.user.name,
        image: session.user.image,
      }}
    />
  );
}

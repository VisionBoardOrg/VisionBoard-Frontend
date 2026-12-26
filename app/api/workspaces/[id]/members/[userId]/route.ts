import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { removeWorkspaceMember } from "@/lib/workspace-member-removal";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; userId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id: workspaceId, userId } = await params;
    return await removeWorkspaceMember({
      workspaceId,
      actorUserId: session.user.id,
      targetUserId: userId,
    });
  } catch (err) {
    console.error("[DELETE /api/workspaces/[id]/members/[userId]]", err);
    return NextResponse.json({ error: "Failed to remove workspace member." }, { status: 500 });
  }
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, AlertTriangle, Loader2, LogOut, Trash2, X } from "lucide-react";
import { useConfirm } from "@/context/ConfirmContext";
import { DeleteWorkspaceDialog } from "@/components/workspace/DeleteWorkspaceDialog";

interface WorkspaceDangerZoneProps {
  workspaceId: string;
  workspaceName: string;
  isOwner: boolean;
  memberCount: number;
  otherWorkspaceCount: number;
}

/**
 * Danger Zone section for /workspace/[id]/settings.
 *
 * - Owners can permanently delete the workspace via the type-to-confirm DeleteWorkspaceDialog.
 * - Non-owners can leave the workspace after an accessible confirmation prompt.
 */
export function WorkspaceDangerZone({
  workspaceId,
  workspaceName,
  isOwner,
  memberCount,
  otherWorkspaceCount,
}: WorkspaceDangerZoneProps) {
  const router = useRouter();
  const { confirm } = useConfirm();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");

  function handleExited() {
    setDeleteOpen(false);
    router.push(otherWorkspaceCount > 0 ? "/workspaces" : "/onboarding");
    router.refresh();
  }

  async function handleLeave() {
    if (leaving) return;
    const ok = await confirm({
      title: `Leave "${workspaceName}"?`,
      description:
        "You'll lose access to this workspace's board, goals, and docs. An admin can re-invite you later.",
      confirmLabel: "Leave workspace",
      danger: true,
    });
    if (!ok) return;

    setLeaving(true);
    setError("");
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/members/leave`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to leave workspace. Please try again.");
        return;
      }
      handleExited();
    } catch {
      setError("Network error while leaving workspace. Please try again.");
    } finally {
      setLeaving(false);
    }
  }

  const otherMemberCount = Math.max(0, memberCount - 1);

  return (
    <section
      aria-labelledby="danger-zone-heading"
      className="bg-white rounded-2xl border border-red-200 p-6"
    >
      <div className="flex items-center gap-2 mb-4">
        <AlertTriangle size={18} className="text-danger" aria-hidden="true" />
        <h2 id="danger-zone-heading" className="font-semibold text-red-700">
          Danger Zone
        </h2>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs"
        >
          <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
            className="text-red-400 hover:text-red-700"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {isOwner ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-red-50 border border-red-200">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-red-700">Delete this workspace</p>
            <p className="text-xs text-red-700/90 mt-0.5">
              Permanently delete <strong className="break-words">{workspaceName}</strong> along with all goals, milestones, tasks, and documents.
              {otherMemberCount > 0 && (
                <>
                  {" "}{otherMemberCount} other {otherMemberCount === 1 ? "member" : "members"} will lose access immediately.
                </>
              )}{" "}
              Export your data above before proceeding.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setError("");
              setDeleteOpen(true);
            }}
            className="min-h-10 flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-danger text-white hover:bg-red-700 transition-colors shrink-0"
          >
            <Trash2 size={14} aria-hidden="true" />
            Delete workspace
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-offwhite border border-border">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Leave this workspace</p>
            <p className="text-xs text-muted mt-0.5">
              You&apos;ll lose access to <strong className="break-words">{workspaceName}</strong>&apos;s board, goals, and docs. An admin can re-invite you later.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLeave}
            disabled={leaving}
            className="min-h-10 flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border border-red-200 text-danger hover:bg-red-50 transition-colors shrink-0 disabled:opacity-60"
          >
            {leaving ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <LogOut size={14} aria-hidden="true" />
            )}
            {leaving ? "Leaving…" : "Leave workspace"}
          </button>
        </div>
      )}

      {isOwner && (
        <DeleteWorkspaceDialog
          open={deleteOpen}
          workspaceId={workspaceId}
          workspaceName={workspaceName}
          memberCount={memberCount}
          onClose={() => setDeleteOpen(false)}
          onDeleted={handleExited}
        />
      )}
    </section>
  );
}

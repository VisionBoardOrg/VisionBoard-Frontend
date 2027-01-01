"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Copy,
  Crown,
  History,
  Loader2,
  AlertCircle,
  ArrowRightLeft,
} from "lucide-react";
import { useConfirm } from "@/context/ConfirmContext";
import { useToast } from "@/context/ToastContext";
import { formatAppDateTime } from "@/lib/format-date";
import type { TemplatePreviewGoal } from "@/components/workspace/TemplatesGridClient";

export interface ActivityLogEntry {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
  userName: string;
}

interface TransferCandidate {
  userId: string;
  name: string;
  email: string;
  role: string;
}

interface WorkspaceGovernanceSectionProps {
  workspaceId: string;
  workspaceName: string;
  isOwner: boolean;
  canDuplicate: boolean;
  transferCandidates: TransferCandidate[];
  workspaceGoalsForDuplicate: TemplatePreviewGoal[];
  recentActivity: ActivityLogEntry[];
}

export function WorkspaceGovernanceSection({
  workspaceId,
  workspaceName,
  isOwner,
  canDuplicate,
  transferCandidates,
  workspaceGoalsForDuplicate,
  recentActivity,
}: WorkspaceGovernanceSectionProps) {
  const router = useRouter();
  const { confirm: confirmDialog } = useConfirm();
  const { toast } = useToast();

  const [duplicating, setDuplicating] = useState(false);
  const [selectedNewOwnerId, setSelectedNewOwnerId] = useState(
    transferCandidates[0]?.userId ?? ""
  );
  const [transferring, setTransferring] = useState(false);
  const [error, setError] = useState("");

  const hasExcessGoals = workspaceGoalsForDuplicate.length > 20;

  async function handleDuplicateWorkspace() {
    if (duplicating) return;
    const copyName = `${workspaceName} (Copy)`.slice(0, 80);
    const excessNote = hasExcessGoals
      ? ` Note: This workspace has ${workspaceGoalsForDuplicate.length} goals; only the first 20 goals can be copied.`
      : "";
    const ok = await confirmDialog({
      title: `Duplicate "${workspaceName}"?`,
      description: `Creates a new workspace "${copyName}" seeded with this workspace's goals, milestones, and tasks structure.${excessNote}`,
      confirmLabel: "Duplicate workspace",
    });
    if (!ok) return;

    setDuplicating(true);
    setError("");
    try {
      const createRes = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: copyName, role: "admin", template: "blank" }),
      });
      const createData = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createData.workspace?.id) {
        setError(createData.error ?? "Failed to create duplicate workspace.");
        return;
      }

      const newWsId = createData.workspace.id as string;
      if (workspaceGoalsForDuplicate.length > 0) {
        const goalsToSeed = workspaceGoalsForDuplicate.slice(0, 20);
        const seedRes = await fetch(`/api/workspaces/${newWsId}/templates`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            template: "custom",
            customData: {
              name: copyName,
              goals: goalsToSeed,
            },
          }),
        });
        if (!seedRes.ok) {
          const seedData = await seedRes.json().catch(() => ({}));
          const msg =
            seedData.error ??
            `Created "${copyName}", but seeding its goals and milestones failed. Please open the new workspace or try again.`;
          setError(msg);
          toast({
            title: "Workspace seeding failed",
            description: msg,
            type: "error",
          });
          return;
        }
      }

      toast({
        title: `Created "${copyName}"`,
        description: hasExcessGoals
          ? `Copied the first 20 of ${workspaceGoalsForDuplicate.length} goals.`
          : undefined,
        type: "success",
      });
      router.push(`/workspace/${newWsId}/workspace`);
      router.refresh();
    } catch {
      setError("Network error while duplicating workspace.");
    } finally {
      setDuplicating(false);
    }
  }

  async function handleTransferOwnership() {
    if (!selectedNewOwnerId || transferring) return;
    const target = transferCandidates.find((c) => c.userId === selectedNewOwnerId);
    if (!target) return;

    const ok = await confirmDialog({
      title: `Transfer ownership to ${target.name}?`,
      description: `${target.name} (${target.email}) will become the Workspace Owner with billing and deletion control. You will remain an Admin.`,
      confirmLabel: "Transfer ownership",
      danger: true,
    });
    if (!ok) return;

    setTransferring(true);
    setError("");
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/transfer-ownership`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newOwnerId: selectedNewOwnerId,
          previousOwnerRole: "admin",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Failed to transfer ownership.");
        return;
      }
      toast({ title: `Ownership transferred to ${target.name}`, type: "success" });
      router.refresh();
    } catch {
      setError("Network error transferring ownership.");
    } finally {
      setTransferring(false);
    }
  }

  return (
    <>
      {/* ── Workspace Actions: Duplicate & Ownership Transfer ── */}
      {(canDuplicate || (isOwner && transferCandidates.length > 0)) && (
        <section className="bg-white rounded-2xl border border-border p-6 space-y-5">
          <div className="flex items-center gap-2">
            <ArrowRightLeft size={18} className="text-blue" aria-hidden="true" />
            <h2 className="font-semibold text-ink">Workspace Governance</h2>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {canDuplicate && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-offwhite border border-border">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">Duplicate workspace structure</p>
                <p className="text-xs text-muted mt-0.5">
                  Clone {workspaceName}&apos;s goals, milestones, and tasks into a fresh workspace.
                  {hasExcessGoals && (
                    <span className="block text-amber-700 mt-1">
                      This workspace has {workspaceGoalsForDuplicate.length} goals — duplication copies up to 20 goals.
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={duplicating}
                onClick={() => void handleDuplicateWorkspace()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border border-border bg-white text-ink hover:bg-offwhite transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {duplicating ? (
                  <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Copy size={13} aria-hidden="true" />
                )}
                {duplicating ? "Duplicating…" : "Duplicate workspace"}
              </button>
            </div>
          )}

          {isOwner && transferCandidates.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-3">
              <div className="flex items-start gap-2.5">
                <Crown size={16} className="text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-ink">Transfer Workspace Ownership</p>
                  <p className="text-xs text-slate mt-0.5">
                    Assign another workspace member as Owner. You&apos;ll stay in the workspace as an
                    Admin.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <select
                  aria-label="Select new workspace owner"
                  value={selectedNewOwnerId}
                  onChange={(e) => setSelectedNewOwnerId(e.target.value)}
                  className="flex-1 bg-white border border-border rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-blue cursor-pointer"
                >
                  {transferCandidates.map((c) => (
                    <option key={c.userId} value={c.userId}>
                      {c.name} ({c.email})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedNewOwnerId || transferring}
                  onClick={() => void handleTransferOwnership()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {transferring && (
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  )}
                  {transferring ? "Transferring…" : "Transfer ownership"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ── Workspace Activity Log ── */}
      <section className="bg-white rounded-2xl border border-border p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History size={18} className="text-blue" aria-hidden="true" />
            <h2 className="font-semibold text-ink">Recent Activity Log</h2>
          </div>
          <span className="text-xs text-muted">Latest {recentActivity.length} events</span>
        </div>

        {recentActivity.length === 0 ? (
          <p className="text-xs text-muted py-2">No workspace activity recorded yet.</p>
        ) : (
          <div className="divide-y divide-border/70 max-h-72 overflow-y-auto pr-1">
            {recentActivity.map((item) => (
              <div
                key={item.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
              >
                <div className="text-ink">
                  <strong className="font-semibold">{item.userName}</strong>{" "}
                  <span className="text-slate">
                    {item.action.replace(/_/g, " ")} {item.entityType.replace(/_/g, " ")}
                  </span>
                </div>
                <time dateTime={item.createdAt} className="text-[11px] text-muted shrink-0">
                  {formatAppDateTime(item.createdAt)}
                </time>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

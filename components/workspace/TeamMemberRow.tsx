"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ChevronRight, Crown, Loader2, UserMinus } from "lucide-react";
import { RoleSwitcher, type MemberRole } from "./RoleSwitcher";
import { ROLE_LABELS } from "@/lib/roles";
import { useConfirm } from "@/context/ConfirmContext";
import { useToast } from "@/context/ToastContext";

const ROLE_COLORS: Record<MemberRole, string> = {
  pm: "bg-blue-faint text-blue",
  exec: "bg-violet-50 text-violet-700",
  eng: "bg-cyan-50 text-cyan-700",
  marketing: "bg-amber-50 text-amber-600",
  admin: "bg-emerald-50 text-emerald-600",
};

interface TeamMemberRowProps {
  workspaceId: string;
  member: {
    userId: string;
    role: string;
    user: {
      id?: string;
      name: string | null;
      email: string;
      image?: string | null;
    };
  };
  currentUserId: string;
  workspaceOwnerId: string;
  viewerIsAdmin: boolean;
  viewerIsOwner: boolean;
}

export function TeamMemberRow({
  workspaceId,
  member,
  currentUserId,
  workspaceOwnerId,
  viewerIsAdmin,
  viewerIsOwner,
}: TeamMemberRowProps) {
  const router = useRouter();
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const [removing, setRemoving] = useState(false);
  const [imgError, setImgError] = useState(false);

  const memberRole = (member.role as MemberRole) || "pm";
  const isSelf = member.userId === currentUserId;
  const isMemberOwner = member.userId === workspaceOwnerId;

  const canEditRole = (viewerIsOwner || viewerIsAdmin) && !isSelf && !isMemberOwner;
  const canRemove =
    !isSelf &&
    !isMemberOwner &&
    (viewerIsOwner || (viewerIsAdmin && memberRole !== "admin"));

  const displayName = member.user.name || member.user.email;
  const initial = (displayName[0] ?? "?").toUpperCase();

  async function handleRemove() {
    if (!canRemove || removing) return;
    const ok = await confirm({
      title: `Remove ${displayName}?`,
      description: `${displayName} will lose access to this workspace and be unassigned from workspace tasks.`,
      confirmLabel: "Remove member",
      danger: true,
    });
    if (!ok) return;

    setRemoving(true);
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/members/${encodeURIComponent(member.userId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          type: "error",
          title: "Could not remove member",
          description: data.error ?? "Please try again.",
        });
        return;
      }
      toast({
        type: "success",
        title: "Member removed",
        description: `${displayName} was removed from the workspace.`,
      });
      router.refresh();
    } catch {
      toast({
        type: "error",
        title: "Network error",
        description: "Could not remove member. Please try again.",
      });
    } finally {
      setRemoving(false);
    }
  }

  const avatar =
    member.user.image && !imgError ? (
      <Image
        src={member.user.image}
        alt={displayName}
        width={32}
        height={32}
        unoptimized
        onError={() => setImgError(true)}
        className="w-8 h-8 rounded-full object-cover shrink-0 border border-border"
      />
    ) : (
      <div className="w-8 h-8 rounded-full bg-blue-light flex items-center justify-center text-blue font-bold text-sm uppercase shrink-0">
        {initial}
      </div>
    );

  if (!canEditRole && !canRemove) {
    return (
      <div className="flex items-center gap-3 p-3.5 rounded-xl border border-border bg-offwhite/40">
        {avatar}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-ink truncate">
            {member.user.name || member.user.email}
            {isSelf && <span className="text-muted font-normal ml-1">(you)</span>}
          </div>
          <div className="text-xs text-muted truncate">{member.user.email}</div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {isMemberOwner && (
            <span className="inline-flex items-center gap-1 text-xs text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full font-medium">
              <Crown size={11} aria-hidden="true" /> Owner
            </span>
          )}
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-medium ${
              ROLE_COLORS[memberRole] ?? "bg-slate-100 text-slate-600"
            }`}
          >
            {ROLE_LABELS[memberRole] ?? memberRole}
          </span>
        </div>
      </div>
    );
  }

  if (!canEditRole) {
    return (
      <div className="flex items-center gap-3 p-3.5 rounded-xl border border-border bg-white">
        {avatar}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-ink truncate">
            {member.user.name || member.user.email}
          </div>
          <div className="text-xs text-muted truncate">{member.user.email}</div>
        </div>
        <span
          className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${
            ROLE_COLORS[memberRole] ?? "bg-slate-100 text-slate-600"
          }`}
        >
          {ROLE_LABELS[memberRole] ?? memberRole}
        </span>
        {canRemove && (
          <button
            type="button"
            disabled={removing}
            onClick={() => void handleRemove()}
            aria-label={`Remove ${displayName} from workspace`}
            title={`Remove ${displayName}`}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-danger hover:bg-red-50 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
          >
            {removing ? (
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
            ) : (
              <UserMinus size={12} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Remove</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative rounded-xl border border-border overflow-hidden bg-white">
      <details className="group">
        <summary
          className={`flex items-center gap-3 p-3.5 cursor-pointer hover:bg-offwhite transition-colors list-none ${
            canRemove ? "pr-14 sm:pr-24" : ""
          }`}
        >
          {avatar}
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-ink truncate">
              {member.user.name || member.user.email}
            </div>
            <div className="text-xs text-muted truncate">{member.user.email}</div>
          </div>
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${
              ROLE_COLORS[memberRole] ?? "bg-slate-100 text-slate-600"
            }`}
          >
            {ROLE_LABELS[memberRole] ?? memberRole}
          </span>
          <ChevronRight
            size={14}
            className="text-muted group-open:rotate-90 transition-transform ml-0.5 shrink-0"
            aria-hidden="true"
          />
        </summary>
        <div className="border-t border-border px-4 py-4 bg-offwhite/40">
          <RoleSwitcher
            workspaceId={workspaceId}
            currentRole={memberRole}
            isAdmin={viewerIsAdmin}
            isOwner={viewerIsOwner}
            userId={currentUserId}
            targetUserId={member.userId}
            targetName={displayName}
          />
        </div>
      </details>
      {canRemove && (
        <button
          type="button"
          disabled={removing}
          onClick={() => void handleRemove()}
          aria-label={`Remove ${displayName} from workspace`}
          title={`Remove ${displayName}`}
          className="absolute right-3 top-4 inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-danger hover:bg-red-50 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          {removing ? (
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
          ) : (
            <UserMinus size={12} aria-hidden="true" />
          )}
          <span className="hidden sm:inline">Remove</span>
        </button>
      )}
    </div>
  );
}

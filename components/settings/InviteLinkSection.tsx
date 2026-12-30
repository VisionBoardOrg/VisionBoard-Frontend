"use client";

import { useState, useEffect } from "react";
import { Link2, Copy, Check, RefreshCw, Trash2, Loader2, AlertCircle } from "lucide-react";
import { useConfirm } from "@/context/ConfirmContext";
import { useClipboard } from "@/hooks/useClipboard";

interface InviteLinkSectionProps {
  workspaceId: string;
  initialToken: string | null;
  canManageInviteLink?: boolean;
  /** Backwards-compatible aliases */
  canManage?: boolean;
  canAdmin?: boolean;
}

export function InviteLinkSection({
  workspaceId,
  initialToken,
  canManageInviteLink,
  canManage,
  canAdmin,
}: InviteLinkSectionProps) {
  const canOperate = canManageInviteLink ?? canAdmin ?? canManage ?? false;
  const { confirm: confirmDialog } = useConfirm();
  const { copied, copyError, statusMessage, copy } = useClipboard();
  const [token, setToken] = useState<string | null>(initialToken);
  const [loading, setLoading] = useState<"generate" | "regenerate" | "revoke" | null>(null);
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const inviteUrl = token ? (origin ? `${origin}/invite/${token}` : `/invite/${token}`) : null;

  async function handleGenerate() {
    setLoading("generate");
    setError("");
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/invite-link`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error ?? "Failed to generate link."); return; }
      setToken(data.token);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(null);
    }
  }

  async function handleRegenerate() {
    const ok = await confirmDialog({
      title: "Regenerate the invite link?",
      description: "The old link will stop working immediately. Anyone you've already sent it to will need the new one.",
      confirmLabel: "Regenerate",
      danger: true,
    });
    if (!ok) return;
    setLoading("regenerate");
    setError("");
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/invite-link`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error ?? "Failed to regenerate link."); return; }
      setToken(data.token);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(null);
    }
  }

  async function handleRevoke() {
    const ok = await confirmDialog({
      title: "Disable the invite link?",
      description: "Anyone with the old link won't be able to join. You can generate a new link at any time.",
      confirmLabel: "Disable link",
      danger: true,
    });
    if (!ok) return;
    setLoading("revoke");
    setError("");
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/invite-link`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? "Failed to revoke link.");
        return;
      }
      setToken(null);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(null);
    }
  }

  function handleCopy() {
    if (!token) return;
    const fullUrl = origin
      ? `${origin}/invite/${token}`
      : typeof window !== "undefined"
      ? `${window.location.origin}/invite/${token}`
      : `/invite/${token}`;
    void copy(fullUrl);
  }

  const displayedError = error || copyError;

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-ink">Invite link</p>
          <p className="text-xs text-muted mt-0.5">
            Anyone with this link can join the workspace as a member.
          </p>
        </div>
        {token && canOperate && (
          <button
            type="button"
            onClick={handleRevoke}
            disabled={loading === "revoke"}
            title="Disable invite link"
            className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-700 hover:bg-red-50 px-2.5 py-1.5 rounded-lg transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {loading === "revoke"
              ? <Loader2 size={13} className="animate-spin" aria-hidden="true" />
              : <Trash2 size={13} aria-hidden="true" />}
            Disable
          </button>
        )}
      </div>

      {displayedError && (
        <div role="alert" className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-xl">
          <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
          <span>{displayedError}</span>
        </div>
      )}

      {token && canOperate ? (
        <div className="space-y-2">
          {/* Link display + copy */}
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 bg-offwhite border border-border rounded-xl px-3 py-2.5 min-w-0">
              <Link2 size={14} className="text-muted shrink-0" aria-hidden="true" />
              <span className="text-xs font-mono text-slate truncate">{inviteUrl}</span>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              data-copied={copied ? "" : undefined}
              data-failed={copyError ? "" : undefined}
              className="flex items-center gap-1.5 px-3 py-2.5 bg-blue text-white rounded-xl text-xs font-semibold hover:bg-blue-mid transition-colors shrink-0 cursor-pointer"
            >
              {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
              <span>Copy</span>
            </button>
            <span
              role="status"
              className={`text-xs font-semibold transition-opacity ${
                statusMessage ? "opacity-100 text-emerald-700" : "opacity-0 sr-only"
              }`}
            >
              {statusMessage}
            </span>
          </div>

          {/* Regenerate — admin/owner only */}
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={loading === "regenerate"}
            className="flex items-center gap-1.5 text-xs text-muted hover:text-ink transition-colors disabled:opacity-50 cursor-pointer"
          >
            {loading === "regenerate"
              ? <Loader2 size={13} className="animate-spin" aria-hidden="true" />
              : <RefreshCw size={13} aria-hidden="true" />}
            Regenerate link
          </button>
        </div>
      ) : canOperate ? (
        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading === "generate"}
          className="w-full flex items-center justify-center gap-2 border border-dashed border-border text-sm text-muted hover:border-blue/40 hover:text-blue py-2.5 rounded-xl transition-colors font-medium disabled:opacity-50 cursor-pointer"
        >
          {loading === "generate"
            ? <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            : <Link2 size={15} aria-hidden="true" />}
          Generate invite link
        </button>
      ) : (
        <p className="text-xs text-muted">Only workspace admins can manage invite links.</p>
      )}
    </div>
  );
}

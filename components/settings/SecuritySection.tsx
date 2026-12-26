"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Shield,
  KeyRound,
  Eye,
  EyeOff,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Monitor,
  LogOut,
  Link2,
} from "lucide-react";
import { useConfirm } from "@/context/ConfirmContext";

interface SecuritySectionProps {
  hasPassword: boolean;
  connectedProviders: string[];
  otherSessionCount: number;
}

const PROVIDER_LABELS: Record<string, string> = {
  google: "Google",
  github: "GitHub",
  azure: "Microsoft Entra ID",
  okta: "Okta",
};

export function SecuritySection({
  hasPassword: initialHasPassword,
  connectedProviders,
  otherSessionCount: initialOtherSessions,
}: SecuritySectionProps) {
  const router = useRouter();
  const { confirm: confirmDialog } = useConfirm();

  const [hasPassword, setHasPassword] = useState(initialHasPassword);
  const [showForm, setShowForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");

  const [otherSessions, setOtherSessions] = useState(initialOtherSessions);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [sessionNotice, setSessionNotice] = useState("");

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPwError("");
    setPwSuccess("");

    if (newPassword !== confirmPassword) {
      setPwError("New password and confirmation do not match.");
      return;
    }

    setSavingPw(true);
    try {
      const res = await fetch("/api/user/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(hasPassword ? { currentPassword } : {}),
          newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPwError(data.error ?? "Failed to update password.");
        return;
      }
      setHasPassword(true);
      setShowForm(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwSuccess(hasPassword ? "Password changed successfully." : "Account password set.");
      router.refresh();
    } catch {
      setPwError("Network error updating password.");
    } finally {
      setSavingPw(false);
    }
  }

  async function handleRevokeOtherSessions() {
    const ok = await confirmDialog({
      title: "Sign out other sessions?",
      description:
        "Any other active browser or device sessions stored for your account will be revoked immediately.",
      confirmLabel: "Sign out other sessions",
      danger: true,
    });
    if (!ok) return;

    setRevokingSessions(true);
    setSessionNotice("");
    try {
      const res = await fetch("/api/user/sessions", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSessionNotice(data.error ?? "Failed to revoke sessions.");
        return;
      }
      setOtherSessions(0);
      setSessionNotice("Signed out other sessions and refreshed security credentials.");
    } catch {
      setSessionNotice("Network error revoking sessions.");
    } finally {
      setRevokingSessions(false);
    }
  }

  return (
    <section className="bg-white rounded-2xl border border-border p-6 space-y-6">
      <div className="flex items-center gap-2">
        <Shield size={18} className="text-blue" aria-hidden="true" />
        <h2 className="font-semibold text-ink">Security &amp; Sign-In</h2>
      </div>

      {/* 1. Password Management */}
      <div className="rounded-xl border border-border p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-blue-faint text-blue shrink-0">
              <KeyRound size={16} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-ink">
                {hasPassword ? "Account Password" : "Set an Account Password"}
              </h3>
              <p className="text-xs text-muted mt-0.5">
                {hasPassword
                  ? "Use a strong 12+ character password to protect your account."
                  : "You currently sign in via OAuth. Add a password if you also want email/password login."}
              </p>
            </div>
          </div>

          {!showForm && (
            <button
              type="button"
              onClick={() => {
                setShowForm(true);
                setPwError("");
                setPwSuccess("");
              }}
              className="self-start sm:self-auto shrink-0 px-3.5 py-2 rounded-xl border border-border text-xs font-semibold text-ink hover:bg-offwhite transition-colors cursor-pointer"
            >
              {hasPassword ? "Change password" : "Set password"}
            </button>
          )}
        </div>

        {pwSuccess && (
          <div
            role="status"
            className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2"
          >
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>{pwSuccess}</span>
          </div>
        )}

        {showForm && (
          <form onSubmit={handlePasswordSubmit} className="pt-3 border-t border-border space-y-3 max-w-md">
            {pwError && (
              <div
                role="alert"
                className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3"
              >
                <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>{pwError}</span>
              </div>
            )}

            {hasPassword && (
              <div>
                <label
                  htmlFor="sec-current-password"
                  className="block text-xs font-semibold text-ink mb-1"
                >
                  Current password
                </label>
                <input
                  id="sec-current-password"
                  type={showPasswords ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-border text-sm text-ink focus:outline-none focus:border-blue"
                />
              </div>
            )}

            <div>
              <label htmlFor="sec-new-password" className="block text-xs font-semibold text-ink mb-1">
                New password
              </label>
              <div className="relative">
                <input
                  id="sec-new-password"
                  type={showPasswords ? "text" : "password"}
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 12 characters with a number or symbol"
                  className="w-full px-3.5 py-2 pr-10 rounded-xl border border-border text-sm text-ink focus:outline-none focus:border-blue"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                >
                  {showPasswords ? (
                    <EyeOff size={15} aria-hidden="true" />
                  ) : (
                    <Eye size={15} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="sec-confirm-password"
                className="block text-xs font-semibold text-ink mb-1"
              >
                Confirm new password
              </label>
              <input
                id="sec-confirm-password"
                type={showPasswords ? "text" : "password"}
                required
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-border text-sm text-ink focus:outline-none focus:border-blue"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={savingPw || !newPassword || !confirmPassword}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue text-white text-xs font-semibold rounded-xl hover:bg-blue-mid disabled:opacity-50 cursor-pointer"
              >
                {savingPw && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
                {savingPw ? "Updating…" : "Save password"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setPwError("");
                  setCurrentPassword("");
                  setNewPassword("");
                  setConfirmPassword("");
                }}
                className="px-3.5 py-2 text-xs font-semibold text-slate hover:bg-offwhite rounded-xl cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 2. Connected Sign-In Providers */}
      <div className="rounded-xl border border-border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-offwhite text-slate shrink-0">
            <Link2 size={16} aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">Connected OAuth Accounts</h3>
            <p className="text-xs text-muted mt-0.5">
              {connectedProviders.length > 0
                ? "Single sign-on identity providers linked to your VisionBoard account."
                : "No external OAuth providers linked to this account."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {connectedProviders.length > 0 ? (
            connectedProviders.map((p) => (
              <span
                key={p}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize"
              >
                <CheckCircle2 size={12} aria-hidden="true" />
                {PROVIDER_LABELS[p.toLowerCase()] ?? p}
              </span>
            ))
          ) : (
            <span className="text-xs text-muted px-2.5 py-1 rounded-full bg-offwhite border border-border">
              Email &amp; Password only
            </span>
          )}
        </div>
      </div>

      {/* 3. Active Sessions */}
      <div className="rounded-xl border border-border p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-offwhite text-slate shrink-0">
              <Monitor size={16} aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-ink">Active Sessions</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Current browser active
                </span>
              </div>
              <p className="text-xs text-muted mt-0.5">
                {otherSessions > 0
                  ? `${otherSessions} other stored session${otherSessions !== 1 ? "s" : ""} found.`
                  : "Sign out any other browsers or devices where you may still be logged in."}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={revokingSessions}
            onClick={() => void handleRevokeOtherSessions()}
            className="self-start sm:self-auto shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border text-xs font-semibold text-slate hover:text-danger hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50"
          >
            {revokingSessions ? (
              <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            ) : (
              <LogOut size={13} aria-hidden="true" />
            )}
            Sign out other sessions
          </button>
        </div>

        {sessionNotice && (
          <p role="status" className="text-xs text-emerald-700 font-medium">
            {sessionNotice}
          </p>
        )}
      </div>
    </section>
  );
}

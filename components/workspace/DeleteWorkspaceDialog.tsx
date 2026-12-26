"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { useModalA11y } from "@/hooks/useModalA11y";

interface DeleteWorkspaceDialogProps {
  open: boolean;
  workspaceId: string;
  workspaceName: string;
  memberCount?: number;
  onClose: () => void;
  onDeleted: () => void;
}

/**
 * Accessible native modal <dialog> requiring exact workspace-name confirmation
 * before permanently deleting a workspace.
 *
 * - Native showModal() with closedby="any" (+ bounding-box fallback via useModalA11y)
 * - Safe initial focus on Cancel
 * - Persistent label + hint above input; error message linked via aria-describedby only when shown
 * - Validates on blur (after interaction) and submit; clears errors on input
 * - Submit button stays enabled until a valid request is in flight (preventing double-posts)
 */
export function DeleteWorkspaceDialog(props: DeleteWorkspaceDialogProps) {
  if (!props.open) return null;
  // Keyed by workspaceId so opening or switching target workspaces starts with clean form state
  return <DeleteWorkspaceDialogContent key={props.workspaceId} {...props} />;
}

function DeleteWorkspaceDialogContent({
  workspaceId,
  workspaceName,
  memberCount = 1,
  onClose,
  onDeleted,
}: Omit<DeleteWorkspaceDialogProps, "open">) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const hasTypedRef = useRef(false);
  const announceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reactId = useId();
  const titleId = `${reactId}-title`;
  const descId = `${reactId}-desc`;
  const inputId = `${reactId}-confirm-name`;
  const hintId = `${reactId}-hint`;
  const errorId = `${reactId}-error`;

  const [confirmValue, setConfirmValue] = useState("");
  const [validationError, setValidationError] = useState("");
  const [apiError, setApiError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  useEffect(() => {
    return () => {
      if (announceTimerRef.current) {
        clearTimeout(announceTimerRef.current);
        announceTimerRef.current = null;
      }
    };
  }, []);

  useModalA11y(
    dialogRef,
    () => {
      if (!deleting) onClose();
    },
    true,
    { initialFocusRef: cancelRef }
  );

  function getMismatchMessage(raw: string): string {
    if (!raw.trim()) {
      return `Please enter "${workspaceName}" to confirm deletion.`;
    }
    if (raw.trim() !== workspaceName.trim()) {
      return `Workspace name does not match "${workspaceName}".`;
    }
    return "";
  }

  function schedulePoliteAnnouncement(message: string) {
    if (announceTimerRef.current) {
      clearTimeout(announceTimerRef.current);
    }
    setLiveAnnouncement("");
    if (!message) return;
    announceTimerRef.current = setTimeout(() => {
      setLiveAnnouncement(message);
    }, 500);
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const next = e.target.value;
    setConfirmValue(next);
    if (next.length > 0) hasTypedRef.current = true;
    // Clear custom validity & errors as the user edits (forms §4)
    e.target.setCustomValidity("");
    if (validationError) {
      setValidationError("");
      schedulePoliteAnnouncement("");
    }
    if (apiError) setApiError("");
  }

  function handleBlur(e: React.FocusEvent<HTMLInputElement>) {
    if (!hasTypedRef.current) return;
    const msg = getMismatchMessage(e.target.value);
    e.target.setCustomValidity(msg);
    setValidationError(msg);
    if (msg) {
      schedulePoliteAnnouncement(`Confirm workspace name: ${msg}`);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229)) {
      e.preventDefault();
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (deleting) return;

    const msg = getMismatchMessage(confirmValue);
    if (msg) {
      if (inputRef.current) {
        inputRef.current.setCustomValidity(msg);
        inputRef.current.focus();
      }
      setValidationError(msg);
      // Focus moving to the invalid input announces its error, so clear any queued live announcement
      schedulePoliteAnnouncement("");
      return;
    }

    setApiError("");
    setDeleting(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setApiError(data.error || "Failed to delete workspace. Please try again.");
        return;
      }
      onDeleted();
    } catch {
      setApiError("Network error while deleting workspace. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  const otherMemberCount = Math.max(0, memberCount - 1);
  const showFieldError = Boolean(validationError);
  const describedByIds = showFieldError ? `${hintId} ${errorId}` : hintId;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      aria-labelledby={titleId}
      aria-describedby={descId}
      className="m-auto bg-white rounded-2xl border border-border shadow-2xl w-[calc(100%-2rem)] max-w-md p-0 overflow-hidden backdrop:bg-ink/40 backdrop:backdrop-blur-xs"
    >
      <div className="flex items-center justify-between px-6 py-4 border-b border-border">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-100 flex items-center justify-center shrink-0">
            <Trash2 size={16} className="text-danger" aria-hidden="true" />
          </div>
          <h1 id={titleId} className="font-bold text-ink text-base truncate">
            Delete workspace?
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!deleting) onClose();
          }}
          disabled={deleting}
          aria-label="Close"
          className="min-w-8 min-h-8 flex items-center justify-center text-slate hover:text-ink rounded-lg hover:bg-offwhite transition-colors shrink-0 disabled:opacity-50"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <form
        noValidate
        onSubmit={handleSubmit}
        aria-labelledby={titleId}
        className="p-6 space-y-4"
      >
        <div
          id={descId}
          className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs leading-relaxed"
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-danger" aria-hidden="true" />
          <div className="space-y-1 min-w-0">
            <p>
              This will permanently delete <strong className="break-words">{workspaceName}</strong> and all of its goals, milestones, tasks, and documents. <strong>This cannot be undone.</strong>
            </p>
            {otherMemberCount > 0 && (
              <p>
                {otherMemberCount} other {otherMemberCount === 1 ? "member" : "members"} will immediately lose access.
              </p>
            )}
          </div>
        </div>

        {apiError && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 text-xs text-red-700"
          >
            {apiError}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor={inputId} className="block text-xs font-semibold text-ink">
            Confirm workspace name <span aria-hidden="true" className="text-danger">*</span>
          </label>
          <p id={hintId} className="text-xs text-muted">
            Type <span className="font-mono font-semibold text-ink break-all">{workspaceName}</span> exactly to confirm.
          </p>
          <input
            ref={inputRef}
            id={inputId}
            name="workspaceNameConfirm"
            type="text"
            required
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            value={confirmValue}
            onChange={handleChange}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            disabled={deleting}
            aria-invalid={showFieldError ? "true" : "false"}
            aria-describedby={describedByIds}
            placeholder={workspaceName}
            className="w-full min-h-11 border border-border rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500 aria-invalid:border-red-500 aria-invalid:bg-red-50/40 disabled:opacity-60 transition-colors"
          />
          {showFieldError && (
            <p id={errorId} className="text-xs font-medium text-danger mt-1">
              {validationError}
            </p>
          )}
        </div>

        {/* Single polite live region for blur validation announcements (delayed so it doesn't collide with focus) */}
        <div
          aria-live="polite"
          className="sr-only"
        >
          {liveAnnouncement}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            ref={cancelRef}
            type="button"
            autoFocus
            onClick={onClose}
            disabled={deleting}
            className="min-h-10 px-4 py-2 text-sm font-medium border border-border text-slate hover:bg-offwhite rounded-xl transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={deleting}
            className="min-h-10 flex items-center justify-center gap-2 px-4 py-2 bg-danger text-white rounded-xl text-sm font-semibold hover:bg-red-700 transition-colors disabled:opacity-60"
          >
            {deleting && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
            {deleting ? "Deleting…" : "Delete workspace"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

"use client";

import { useState, useRef, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  X,
  Trash2,
  Loader2,
  Calendar,
  AlertTriangle,
  UserPlus,
  Check,
  Crown,
  MessageCircle,
  FileText,
  ChevronRight,
} from "lucide-react";
import { useModalA11y } from "@/hooks/useModalA11y";
import { useConfirm } from "@/context/ConfirmContext";
import { useToast } from "@/context/ToastContext";
import { MentionInput, renderMentionedBody } from "@/components/ui/MentionInput";
import type { TaskStatus } from "./TaskStatusDropdown";

export interface WorkspaceMemberOption {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
}

export interface TaskAssigneeDetail {
  userId: string;
  role: "owner" | "contributor" | string;
  assignedById?: string | null;
  user?: { id: string; name: string | null; image: string | null } | null;
  assignedBy?: { id: string; name: string | null; image: string | null } | null;
}

export interface EditableTask {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  priority: string;
  storyPoints: number | null;
  dueDate?: Date | string | null;
  blockedReason?: string | null;
  assignees?: TaskAssigneeDetail[];
  milestone: {
    id: string;
    title: string;
    goal: { id: string; title: string };
  };
}

export interface TaskMilestoneChoice {
  id: string;
  title: string;
  goalId: string;
  goalTitle: string;
}

interface TaskDetailModalProps {
  task: EditableTask | null;
  milestones: TaskMilestoneChoice[];
  members: WorkspaceMemberOption[];
  canDelete: boolean;
  onClose: () => void;
  onSaved: (updated: EditableTask) => void;
  onDeleted: (taskId: string) => void;
}

function toDateInputValue(raw: Date | string | null | undefined): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (isNaN(d.getTime())) return "";
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

interface TaskCommentItem {
  id: string;
  body: string;
  author: { id: string; name: string | null; image: string | null };
  createdAt: Date | string;
}

interface LinkedDocItem {
  id: string;
  title: string;
  linkedTaskId?: string | null;
  author?: { id: string; name: string | null } | null;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatCommentTimestamp(raw: Date | string): string {
  const d = new Date(raw);
  if (isNaN(d.getTime())) return "";
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()} · ${hh}:${mm} UTC`;
}

export function TaskDetailModal({
  task,
  milestones,
  members,
  canDelete,
  onClose,
  onSaved,
  onDeleted,
}: TaskDetailModalProps) {
  const params = useParams<{ id: string }>();
  const workspaceId = typeof params?.id === "string" ? params.id : "";
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const { confirm } = useConfirm();
  const { toast } = useToast();

  useModalA11y(dialogRef, onClose, Boolean(task), { initialFocusRef: titleInputRef });

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [priority, setPriority] = useState("medium");
  const [storyPoints, setStoryPoints] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [blockedReason, setBlockedReason] = useState("");
  const [milestoneId, setMilestoneId] = useState("");
  const [assignees, setAssignees] = useState<TaskAssigneeDetail[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  // Comments & Linked Docs state
  const [comments, setComments] = useState<TaskCommentItem[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [commentError, setCommentError] = useState("");
  const [linkedDocs, setLinkedDocs] = useState<LinkedDocItem[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDescription(task.description ?? "");
    setStatus((task.status as TaskStatus) || "todo");
    setPriority(task.priority || "medium");
    setStoryPoints(task.storyPoints != null ? String(task.storyPoints) : "");
    setDueDate(toDateInputValue(task.dueDate));
    setBlockedReason(task.blockedReason ?? "");
    setMilestoneId(task.milestone.id);
    setAssignees(task.assignees ?? []);
    setError("");
    setCommentBody("");
    setCommentError("");
  }, [task]);

  useEffect(() => {
    if (!task) return;
    let cancelled = false;
    setCommentsLoading(true);
    fetch(`/api/comments?entityType=task&entityId=${encodeURIComponent(task.id)}`)
      .then((res) => (res.ok ? res.json() : { comments: [] }))
      .then((data) => {
        if (!cancelled) {
          setComments(Array.isArray(data.comments) ? data.comments : []);
        }
      })
      .catch(() => {
        if (!cancelled) setComments([]);
      })
      .finally(() => {
        if (!cancelled) setCommentsLoading(false);
      });

    if (workspaceId) {
      setDocsLoading(true);
      fetch(`/api/documents?workspaceId=${encodeURIComponent(workspaceId)}&limit=100`)
        .then((res) => (res.ok ? res.json() : { documents: [] }))
        .then((data) => {
          if (!cancelled) {
            const docs = Array.isArray(data.documents) ? (data.documents as LinkedDocItem[]) : [];
            setLinkedDocs(docs.filter((d) => d.linkedTaskId === task.id));
          }
        })
        .catch(() => {
          if (!cancelled) setLinkedDocs([]);
        })
        .finally(() => {
          if (!cancelled) setDocsLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [task, workspaceId]);

  if (!task) return null;

  async function handlePostComment() {
    if (!task || !commentBody.trim() || postingComment) return;
    setPostingComment(true);
    setCommentError("");
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: commentBody.trim(),
          entityType: "task",
          taskId: task.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.comment) {
        setComments((prev) => [...prev, data.comment]);
        setCommentBody("");
      } else {
        setCommentError(data.error ?? "Failed to post comment.");
      }
    } catch {
      setCommentError("Network error while posting comment.");
    } finally {
      setPostingComment(false);
    }
  }

  function toggleMemberAssignment(member: WorkspaceMemberOption) {
    setAssignees((prev) => {
      const exists = prev.find((a) => a.userId === member.id);
      if (exists) {
        const remaining = prev.filter((a) => a.userId !== member.id);
        if (remaining.length > 0 && !remaining.some((a) => a.role === "owner")) {
          return remaining.map((a, idx) => (idx === 0 ? { ...a, role: "owner" } : a));
        }
        return remaining;
      }
      const nextRole = prev.some((a) => a.role === "owner") ? "contributor" : "owner";
      return [
        ...prev,
        {
          userId: member.id,
          role: nextRole,
          user: { id: member.id, name: member.name, image: member.image },
        },
      ];
    });
  }

  function toggleAssigneeRole(userId: string) {
    setAssignees((prev) => {
      const target = prev.find((a) => a.userId === userId);
      if (!target) return prev;
      const nextRole = target.role === "owner" ? "contributor" : "owner";
      const candidate = prev.map((a) => (a.userId === userId ? { ...a, role: nextRole } : a));
      if (!candidate.some((a) => a.role === "owner")) {
        // At least one owner is required — promote another assignee or keep owner
        const other = candidate.find((a) => a.userId !== userId);
        if (!other) return prev;
        return candidate.map((a) => (a.userId === other.userId ? { ...a, role: "owner" } : a));
      }
      return candidate;
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!task || saving || !title.trim()) return;

    setSaving(true);
    setError("");

    const parsedPoints =
      storyPoints.trim() === "" ? null : Math.max(0, Math.min(100, parseInt(storyPoints, 10) || 0));

    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          status,
          priority,
          storyPoints: parsedPoints,
          milestoneId,
          dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`).toISOString() : null,
          blockedReason: status === "blocked" ? blockedReason.trim() || null : null,
          assignees: assignees.map((a) => ({
            userId: a.userId,
            role: a.role === "contributor" ? "contributor" : "owner",
          })),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not save task changes.");
        return;
      }

      const chosenMs = milestones.find((m) => m.id === milestoneId);
      const updatedTask: EditableTask = {
        ...task,
        title: data.task?.title ?? title.trim(),
        description: data.task?.description ?? (description.trim() || null),
        status: data.task?.status ?? status,
        priority: data.task?.priority ?? priority,
        storyPoints: data.task?.storyPoints ?? parsedPoints,
        dueDate: data.task?.dueDate ?? (dueDate ? `${dueDate}T00:00:00.000Z` : null),
        blockedReason:
          (data.task?.status ?? status) === "blocked"
            ? (data.task?.blockedReason ?? (blockedReason.trim() || null))
            : null,
        assignees: data.task?.assignees ?? assignees,
        milestone: chosenMs
          ? {
              id: chosenMs.id,
              title: chosenMs.title,
              goal: { id: chosenMs.goalId, title: chosenMs.goalTitle },
            }
          : task.milestone,
      };

      onSaved(updatedTask);
      toast({ type: "success", title: "Task updated" });
      onClose();
    } catch {
      setError("Network error while saving task.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!task || deleting) return;
    const ok = await confirm({
      title: `Delete "${task.title}"?`,
      description: "This task will be permanently removed from its milestone.",
      confirmLabel: "Delete task",
      danger: true,
    });
    if (!ok) return;

    setDeleting(true);
    setError("");
    try {
      const res = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not delete task.");
        return;
      }
      onDeleted(task.id);
      toast({ type: "success", title: "Task deleted" });
      onClose();
    } catch {
      setError("Network error while deleting task.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, unknown>)}
      aria-labelledby="task-detail-dialog-title"
      className="m-auto w-full max-w-xl rounded-2xl border border-border bg-white p-0 text-ink shadow-xl backdrop:bg-ink/40"
    >
      <form onSubmit={handleSave} className="flex max-h-[88vh] flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-6 py-4">
          <h2 id="task-detail-dialog-title" className="text-base font-bold text-ink">
            Task Details
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task details"
            className="rounded-lg p-1.5 text-muted hover:bg-offwhite hover:text-ink transition-colors cursor-pointer"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-danger"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="task-edit-title" className="block text-xs font-semibold text-slate mb-1">
              Title
            </label>
            <input
              ref={titleInputRef}
              id="task-edit-title"
              type="text"
              required
              maxLength={300}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-border px-3.5 py-2 text-sm text-ink focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25"
            />
          </div>

          <div>
            <label htmlFor="task-edit-desc" className="block text-xs font-semibold text-slate mb-1">
              Description
            </label>
            <textarea
              id="task-edit-desc"
              rows={3}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add implementation notes, acceptance criteria, or context…"
              className="w-full rounded-xl border border-border px-3.5 py-2 text-sm text-ink placeholder:text-muted focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25 resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-edit-status" className="block text-xs font-semibold text-slate mb-1">
                Status
              </label>
              <select
                id="task-edit-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs font-medium text-ink focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25"
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="in_review">In Review</option>
                <option value="blocked">Blocked</option>
                <option value="done">Done</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-edit-priority" className="block text-xs font-semibold text-slate mb-1">
                Priority
              </label>
              <select
                id="task-edit-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs font-medium text-ink focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25"
              >
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-edit-due" className="block text-xs font-semibold text-slate mb-1">
                <span className="inline-flex items-center gap-1">
                  <Calendar size={12} aria-hidden="true" /> Due Date
                </span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="task-edit-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="flex-1 rounded-xl border border-border bg-white px-3 py-2 text-xs text-ink focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25"
                />
                {dueDate && (
                  <button
                    type="button"
                    onClick={() => setDueDate("")}
                    className="text-[11px] text-muted hover:text-ink px-2 py-1 rounded-lg border border-border cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="task-edit-points" className="block text-xs font-semibold text-slate mb-1">
                Story Points
              </label>
              <input
                id="task-edit-points"
                type="number"
                min={0}
                max={100}
                value={storyPoints}
                onChange={(e) => setStoryPoints(e.target.value)}
                placeholder="Optional (0–100)"
                className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25"
              />
            </div>
          </div>

          {milestones.length > 0 && (
            <div>
              <label htmlFor="task-edit-milestone" className="block text-xs font-semibold text-slate mb-1">
                Goal &amp; Milestone
              </label>
              <select
                id="task-edit-milestone"
                value={milestoneId}
                onChange={(e) => setMilestoneId(e.target.value)}
                className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs text-ink focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25"
              >
                {milestones.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.goalTitle} → {m.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {status === "blocked" && (
            <div>
              <label htmlFor="task-edit-blocked" className="block text-xs font-semibold text-danger mb-1">
                <span className="inline-flex items-center gap-1">
                  <AlertTriangle size={12} aria-hidden="true" /> Blocked Reason
                </span>
              </label>
              <input
                id="task-edit-blocked"
                type="text"
                maxLength={500}
                value={blockedReason}
                onChange={(e) => setBlockedReason(e.target.value)}
                placeholder="What is blocking this task?"
                className="w-full rounded-xl border border-red-200 bg-red-50/40 px-3.5 py-2 text-xs text-ink placeholder:text-muted focus:border-danger focus:outline-none"
              />
            </div>
          )}

          {/* Assignees + Assigner provenance */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate inline-flex items-center gap-1">
                <UserPlus size={12} aria-hidden="true" /> Assignees ({assignees.length})
              </span>
              {assignees.length > 0 && (
                <span className="text-[11px] text-muted">Click role pill to toggle Owner / Contributor</span>
              )}
            </div>

            {assignees.length > 0 && (
              <div className="mb-2.5 space-y-1.5">
                {assignees.map((a) => {
                  const memberMeta = members.find((m) => m.id === a.userId);
                  const displayName = a.user?.name || memberMeta?.name || memberMeta?.email || "Member";
                  const assignerName = a.assignedBy?.name;
                  return (
                    <div
                      key={a.userId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-offwhite/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-medium text-ink truncate block">{displayName}</span>
                        {assignerName && (
                          <span className="text-[11px] text-muted block">
                            Assigned by {assignerName}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleAssigneeRole(a.userId)}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border cursor-pointer ${
                            a.role === "owner"
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-white text-slate border-border"
                          }`}
                        >
                          {a.role === "owner" && <Crown size={10} aria-hidden="true" />}
                          {a.role === "owner" ? "Owner" : "Contributor"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {members.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {members.map((m) => {
                  const isAssigned = assignees.some((a) => a.userId === m.id);
                  const label = m.name || m.email;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={isAssigned}
                      onClick={() => toggleMemberAssignment(m)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                        isAssigned
                          ? "border-blue bg-blue-faint text-blue font-semibold"
                          : "border-border bg-white text-slate hover:border-blue/40 hover:text-ink"
                      }`}
                    >
                      {m.image ? (
                        <Image
                          src={m.image}
                          alt=""
                          width={16}
                          height={16}
                          className="h-4 w-4 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-light text-[9px] font-bold text-blue uppercase">
                          {(label[0] ?? "?").toUpperCase()}
                        </span>
                      )}
                      <span className="max-w-[130px] truncate">{label}</span>
                      {isAssigned && <Check size={11} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Linked Docs */}
          {workspaceId && (
            <div className="pt-3 border-t border-border space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate inline-flex items-center gap-1.5">
                  <FileText size={13} className="text-blue" aria-hidden="true" />
                  Linked Docs ({linkedDocs.length})
                </span>
                <Link
                  href={`/workspace/${workspaceId}/docs/new?linkedTaskId=${task.id}`}
                  className="text-xs font-semibold text-blue hover:underline inline-flex items-center gap-1"
                >
                  <FileText size={12} aria-hidden="true" /> New Doc
                </Link>
              </div>
              {docsLoading ? (
                <p className="text-xs text-muted">Loading linked docs…</p>
              ) : linkedDocs.length === 0 ? (
                <p className="text-xs text-muted italic">No docs linked to this task yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {linkedDocs.map((doc) => (
                    <Link
                      key={doc.id}
                      href={`/workspace/${workspaceId}/docs/${doc.id}`}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-border bg-offwhite/50 hover:bg-offwhite hover:border-blue/40 transition-colors"
                    >
                      <FileText size={13} className="text-blue shrink-0" aria-hidden="true" />
                      <span className="text-xs font-medium text-ink flex-1 truncate">{doc.title}</span>
                      {doc.author?.name && (
                        <span className="text-[11px] text-muted shrink-0">{doc.author.name}</span>
                      )}
                      <ChevronRight size={13} className="text-muted shrink-0" aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Comments */}
          <div className="pt-3 border-t border-border space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate inline-flex items-center gap-1.5">
                <MessageCircle size={13} className="text-blue" aria-hidden="true" />
                Comments ({comments.length})
              </span>
            </div>

            {commentError && (
              <p
                role="alert"
                className="text-xs text-danger bg-red-50 border border-red-200 rounded-lg px-3 py-1.5"
              >
                {commentError}
              </p>
            )}

            {commentsLoading ? (
              <p className="text-xs text-muted">Loading comments…</p>
            ) : comments.length === 0 ? (
              <p className="text-xs text-muted italic">No comments yet.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {comments.map((c) => (
                  <div key={c.id} className="flex gap-2.5">
                    {c.author.image ? (
                      <Image
                        src={c.author.image}
                        alt={c.author.name ?? "Author"}
                        width={24}
                        height={24}
                        className="w-6 h-6 rounded-full object-cover shrink-0 mt-0.5"
                      />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-blue-light flex items-center justify-center text-blue text-[10px] font-bold uppercase shrink-0 mt-0.5">
                        {c.author.name?.[0] ?? "?"}
                      </div>
                    )}
                    <div className="flex-1 bg-offwhite rounded-xl px-3 py-2 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium text-ink">
                          {c.author.name || "Teammate"}
                        </span>
                        {c.createdAt && (
                          <time
                            dateTime={new Date(c.createdAt).toISOString()}
                            className="text-[10px] text-muted"
                          >
                            {formatCommentTimestamp(c.createdAt)}
                          </time>
                        )}
                      </div>
                      <p className="text-xs text-slate mt-0.5 whitespace-pre-wrap break-words">
                        {renderMentionedBody(c.body)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2 items-center">
              {workspaceId ? (
                <MentionInput
                  value={commentBody}
                  onChange={setCommentBody}
                  onSubmit={() => void handlePostComment()}
                  workspaceId={workspaceId}
                  placeholder="Add a comment… (Type @ to mention)"
                  className="w-full rounded-xl border border-border px-3 py-1.5 text-xs text-ink placeholder:text-muted focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25"
                />
              ) : (
                <input
                  type="text"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handlePostComment();
                    }
                  }}
                  placeholder="Add a comment…"
                  className="flex-1 rounded-xl border border-border px-3 py-1.5 text-xs text-ink placeholder:text-muted focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25"
                />
              )}
              <button
                type="button"
                disabled={!commentBody.trim() || postingComment}
                onClick={() => void handlePostComment()}
                className="bg-blue text-white rounded-xl px-3 py-1.5 text-xs font-semibold hover:bg-blue-mid transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
              >
                {postingComment ? "Sending…" : "Send"}
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-border bg-offwhite/40 px-6 py-3.5">
          {canDelete ? (
            <button
              type="button"
              disabled={deleting || saving}
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-danger hover:bg-red-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {deleting ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Trash2 size={13} aria-hidden="true" />}
              {deleting ? "Deleting…" : "Delete Task"}
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border bg-white px-3.5 py-1.5 text-xs font-semibold text-slate hover:bg-offwhite transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-mid disabled:opacity-50 transition-colors cursor-pointer"
            >
              {saving && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
              {saving ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

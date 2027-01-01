"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  FileText,
  Plus,
  Search,
  X,
  LayoutGrid,
  List as ListIcon,
  MoreHorizontal,
  Pencil,
  Copy,
  Link2,
  Trash2,
  MessageCircle,
  Loader2,
  ExternalLink,
} from "lucide-react";
import { ImportDocButton } from "@/components/docs/ImportDocButton";
import { motion } from "motion/react";
import { MOTION_SPRING } from "@/lib/motion";
import { useConfirm } from "@/context/ConfirmContext";
import { useToast } from "@/context/ToastContext";
import { useModalA11y } from "@/hooks/useModalA11y";
import { formatAppDate } from "@/lib/format-date";

export interface DocListItem {
  id: string;
  title: string;
  authorId: string | null;
  workspaceId: string;
  createdAt: string;
  updatedAt: string;
  linkedGoalId: string | null;
  linkedMilestoneId: string | null;
  linkedTaskId: string | null;
  linkedGoal: { id: string; title: string } | null;
  linkedMilestone: { id: string; title: string } | null;
  linkedTask: { id: string; title: string } | null;
  author: { id: string; name: string | null; image?: string | null } | null;
  commentCount: number;
}

type FilterTab = "all" | "goal" | "milestone" | "task" | "unlinked";
type SortBy = "updated_desc" | "created_desc" | "title_asc" | "title_desc";

interface DocsListClientProps {
  workspaceId: string;
  initialDocs: DocListItem[];
  totalCount: number;
  initialQuery?: string;
  initialFilter?: string;
  currentUserId: string;
  isAdmin: boolean;
}

export function DocsListClient({
  workspaceId,
  initialDocs,
  totalCount,
  initialQuery = "",
  initialFilter = "all",
  currentUserId,
  isAdmin,
}: DocsListClientProps) {
  const router = useRouter();
  const { confirm: confirmDialog } = useConfirm();
  const { toast } = useToast();

  const [docs, setDocs] = useState<DocListItem[]>(initialDocs);
  const [query, setQuery] = useState(initialQuery);
  const [activeFilter, setActiveFilter] = useState<FilterTab>(
    (["all", "goal", "milestone", "task", "unlinked"].includes(initialFilter)
      ? initialFilter
      : "all") as FilterTab
  );
  const [sortBy, setSortBy] = useState<SortBy>("updated_desc");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  // Rename dialog state
  const [renamingDoc, setRenamingDoc] = useState<DocListItem | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renamingSaving, setRenamingSaving] = useState(false);
  const renameDialogRef = useRef<HTMLDialogElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useModalA11y(
    renameDialogRef,
    () => {
      if (!renamingSaving) setRenamingDoc(null);
    },
    Boolean(renamingDoc),
    { initialFocusRef: renameInputRef }
  );

  useEffect(() => {
    setDocs(initialDocs);
  }, [initialDocs]);

  // Close quick-actions menu on outside click or Escape
  useEffect(() => {
    if (!openMenuId) return;
    function onPointerDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-doc-menu]")) {
        setOpenMenuId(null);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenMenuId(null);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuId]);

  const queryMatchedDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter((d) => {
      return (
        d.title.toLowerCase().includes(q) ||
        (d.author?.name?.toLowerCase().includes(q) ?? false) ||
        (d.linkedGoal?.title.toLowerCase().includes(q) ?? false) ||
        (d.linkedMilestone?.title.toLowerCase().includes(q) ?? false) ||
        (d.linkedTask?.title.toLowerCase().includes(q) ?? false)
      );
    });
  }, [docs, query]);

  const counts = useMemo(() => {
    return {
      all: queryMatchedDocs.length,
      goal: queryMatchedDocs.filter((d) => Boolean(d.linkedGoalId)).length,
      milestone: queryMatchedDocs.filter((d) => Boolean(d.linkedMilestoneId)).length,
      task: queryMatchedDocs.filter((d) => Boolean(d.linkedTaskId)).length,
      unlinked: queryMatchedDocs.filter(
        (d) => !d.linkedGoalId && !d.linkedMilestoneId && !d.linkedTaskId
      ).length,
    };
  }, [queryMatchedDocs]);

  const filteredAndSorted = useMemo(() => {
    const list = queryMatchedDocs.filter((d) => {
      if (activeFilter === "goal") return Boolean(d.linkedGoalId);
      if (activeFilter === "milestone") return Boolean(d.linkedMilestoneId);
      if (activeFilter === "task") return Boolean(d.linkedTaskId);
      if (activeFilter === "unlinked") {
        return !d.linkedGoalId && !d.linkedMilestoneId && !d.linkedTaskId;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "title_asc") return a.title.localeCompare(b.title);
      if (sortBy === "title_desc") return b.title.localeCompare(a.title);
      if (sortBy === "created_desc") {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [queryMatchedDocs, activeFilter, sortBy]);

  const filterTabs: { id: FilterTab; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "goal", label: "Linked to Goal", count: counts.goal },
    { id: "milestone", label: "Linked to Milestone", count: counts.milestone },
    { id: "task", label: "Linked to Task", count: counts.task },
    { id: "unlinked", label: "Unlinked", count: counts.unlinked },
  ];

  const hasActiveFilters = Boolean(query.trim() || activeFilter !== "all");

  async function handleCopyLink(doc: DocListItem) {
    setOpenMenuId(null);
    const url = `${window.location.origin}/workspace/${workspaceId}/docs/${doc.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Document link copied", type: "success", duration: 2200 });
    } catch {
      toast({ title: "Could not copy link", type: "error" });
    }
  }

  async function handleDuplicate(doc: DocListItem) {
    setOpenMenuId(null);
    setBusyDocId(doc.id);
    try {
      const detailRes = await fetch(`/api/documents/${doc.id}`);
      const detailData = await detailRes.json().catch(() => ({}));
      if (!detailRes.ok || !detailData.document) {
        toast({ title: detailData.error ?? "Failed to load document to duplicate", type: "error" });
        return;
      }

      const createRes = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: `${doc.title} (Copy)`.slice(0, 255),
          content: detailData.document.content,
          linkedGoalId: doc.linkedGoalId,
          linkedMilestoneId: doc.linkedMilestoneId,
          linkedTaskId: doc.linkedTaskId,
        }),
      });
      const createData = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createData.document) {
        toast({ title: createData.error ?? "Failed to duplicate document", type: "error" });
        return;
      }

      const created: DocListItem = {
        id: createData.document.id,
        title: createData.document.title,
        authorId: createData.document.authorId,
        workspaceId,
        createdAt: createData.document.createdAt,
        updatedAt: createData.document.updatedAt,
        linkedGoalId: doc.linkedGoalId,
        linkedMilestoneId: doc.linkedMilestoneId,
        linkedTaskId: doc.linkedTaskId,
        linkedGoal: doc.linkedGoal,
        linkedMilestone: doc.linkedMilestone,
        linkedTask: doc.linkedTask,
        author: createData.document.author ?? doc.author,
        commentCount: 0,
      };
      setDocs((prev) => [created, ...prev]);
      toast({ title: "Document duplicated", type: "success" });
      router.refresh();
    } catch {
      toast({ title: "Network error duplicating document", type: "error" });
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!renamingDoc || !renameValue.trim() || renamingSaving) return;
    setRenamingSaving(true);
    try {
      const res = await fetch(`/api/documents/${renamingDoc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: renameValue.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: data.error ?? "Failed to rename document", type: "error" });
        return;
      }
      setDocs((prev) =>
        prev.map((d) =>
          d.id === renamingDoc.id
            ? { ...d, title: renameValue.trim(), updatedAt: new Date().toISOString() }
            : d
        )
      );
      setRenamingDoc(null);
      toast({ title: "Document renamed", type: "success", duration: 2200 });
      router.refresh();
    } catch {
      toast({ title: "Network error renaming document", type: "error" });
    } finally {
      setRenamingSaving(false);
    }
  }

  async function handleDelete(doc: DocListItem) {
    setOpenMenuId(null);
    const ok = await confirmDialog({
      title: `Delete "${doc.title}"?`,
      description:
        "This document and all of its comments will be permanently deleted. This cannot be undone.",
      confirmLabel: "Delete document",
      danger: true,
    });
    if (!ok) return;

    setBusyDocId(doc.id);
    try {
      const res = await fetch(`/api/documents/${doc.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: data.error ?? "Failed to delete document", type: "error" });
        return;
      }
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      toast({ title: "Document deleted", type: "success" });
      router.refresh();
    } catch {
      toast({ title: "Network error deleting document", type: "error" });
    } finally {
      setBusyDocId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Connected Docs</h1>
          <p className="text-slate text-sm mt-1">
            {docs.length} document{docs.length !== 1 ? "s" : ""} · Rich-text specs, briefs, and notes linked to goals, milestones, and tasks
          </p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <ImportDocButton workspaceId={workspaceId} />
            <Link
              href={`/workspace/${workspaceId}/docs/new`}
              className="flex items-center gap-2 bg-blue text-white rounded-xl px-4 py-2.5 text-sm font-semibold hover:bg-blue-mid transition-colors"
            >
              <Plus size={15} aria-hidden="true" /> New doc
            </Link>
          </div>
          <p className="text-[11px] text-muted">
            Import accepts .pdf, .docx, .xlsx, .csv, .md, .txt, .html, .json, .rtf (max 15 MB)
          </p>
        </div>
      </div>

      {/* Live Search, Sort & View Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            size={14}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search documents"
            placeholder="Search by title, author, or linked goal/task…"
            className="w-full pl-9 pr-9 py-2 text-sm bg-white border border-border rounded-xl text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue/25 focus:border-blue"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search query"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-muted hover:text-ink hover:bg-offwhite transition-colors cursor-pointer"
            >
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label htmlFor="docs-sort-select" className="sr-only">
            Sort documents
          </label>
          <select
            id="docs-sort-select"
            aria-label="Sort documents"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className="text-xs font-medium bg-white border border-border rounded-xl px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-blue/25 focus:border-blue cursor-pointer"
          >
            <option value="updated_desc">Sort: Recently updated</option>
            <option value="created_desc">Sort: Newest created</option>
            <option value="title_asc">Sort: Title A–Z</option>
            <option value="title_desc">Sort: Title Z–A</option>
          </select>

          <div
            role="group"
            aria-label="Document layout view"
            className="inline-flex items-center bg-white border border-border rounded-xl p-0.5"
          >
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-pressed={viewMode === "grid"}
              aria-label="Grid view"
              title="Grid view"
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === "grid"
                  ? "bg-blue-faint text-blue"
                  : "text-slate hover:text-ink"
              }`}
            >
              <LayoutGrid size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-pressed={viewMode === "list"}
              aria-label="List view"
              title="List view"
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === "list"
                  ? "bg-blue-faint text-blue"
                  : "text-slate hover:text-ink"
              }`}
            >
              <ListIcon size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Filter Tabs with Count Badges */}
      <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Filter documents by link type">
        {filterTabs.map((tab) => {
          const isActive = activeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              data-pill-tab=""
              aria-selected={isActive}
              onClick={() => setActiveFilter(tab.id)}
              className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                isActive
                  ? "text-white"
                  : "bg-white border border-border text-slate hover:bg-offwhite"
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="docs-filter-active-pill"
                  transition={MOTION_SPRING.snappy}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg bg-blue shadow-xs"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
              <span
                className={`relative z-10 text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  isActive ? "bg-white/20 text-white" : "bg-offwhite text-muted"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setActiveFilter("all");
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink rounded-lg transition-colors cursor-pointer"
          >
            <X size={12} aria-hidden="true" /> Reset
          </button>
        )}
      </div>

      {totalCount > 200 && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl px-4 py-2.5"
        >
          Showing the 200 most recently updated documents out of {totalCount}.
        </div>
      )}

      {/* Empty State */}
      {filteredAndSorted.length === 0 ? (
        <div className="bg-white rounded-2xl border border-border p-12 text-center">
          <FileText size={40} className="text-muted mx-auto mb-4" aria-hidden="true" />
          <h2 className="font-semibold text-ink text-base">
            {hasActiveFilters ? "No matching documents" : "No documents yet"}
          </h2>
          <p className="text-sm text-slate mt-1 mb-5">
            {hasActiveFilters
              ? "Try a different search term or reset your active filter."
              : "Create a document and link it to any goal, milestone, or task."}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveFilter("all");
              }}
              className="inline-flex items-center gap-2 bg-white border border-border text-ink rounded-xl px-5 py-2.5 text-sm font-semibold hover:bg-offwhite transition-colors cursor-pointer"
            >
              Reset filters
            </button>
          ) : (
            <div className="flex items-center justify-center gap-3 flex-wrap">
              <Link
                href={`/workspace/${workspaceId}/docs/new`}
                className="inline-flex items-center gap-2 bg-blue text-white rounded-xl px-5 py-2.5 text-sm font-semibold hover:bg-blue-mid transition-colors"
              >
                <Plus size={14} aria-hidden="true" /> Create first doc
              </Link>
              <ImportDocButton workspaceId={workspaceId} />
            </div>
          )}
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAndSorted.map((doc) => {
            const canDelete = isAdmin || doc.authorId === currentUserId;
            const isBusy = busyDocId === doc.id;
            return (
              <div
                key={doc.id}
                className="relative bg-white rounded-2xl border border-border p-5 hover:border-blue/40 hover:shadow-sm transition-all flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <Link
                      href={`/workspace/${workspaceId}/docs/${doc.id}`}
                      className="flex items-start gap-3 min-w-0 flex-1 focus-visible:outline-none focus-visible:underline"
                    >
                      <div className="w-8 h-8 rounded-lg bg-blue-faint flex items-center justify-center shrink-0">
                        <FileText size={15} className="text-blue" aria-hidden="true" />
                      </div>
                      <h2 className="font-semibold text-ink text-sm leading-snug line-clamp-2 group-hover:text-blue transition-colors">
                        {doc.title}
                      </h2>
                    </Link>

                    {/* Quick Actions Menu */}
                    <div className="relative shrink-0" data-doc-menu>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setOpenMenuId((prev) => (prev === doc.id ? null : doc.id))
                        }
                        aria-label={`Actions for ${doc.title}`}
                        aria-expanded={openMenuId === doc.id}
                        className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-offwhite transition-colors cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <MoreHorizontal size={15} aria-hidden="true" />
                        )}
                      </button>

                      {openMenuId === doc.id && (
                        <DocQuickMenu
                          workspaceId={workspaceId}
                          doc={doc}
                          canDelete={canDelete}
                          onClose={() => setOpenMenuId(null)}
                          onRename={() => {
                            setOpenMenuId(null);
                            setRenamingDoc(doc);
                            setRenameValue(doc.title);
                          }}
                          onDuplicate={() => void handleDuplicate(doc)}
                          onCopyLink={() => void handleCopyLink(doc)}
                          onDelete={() => void handleDelete(doc)}
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-muted">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {doc.author?.image ? (
                        <Image
                          src={doc.author.image}
                          alt={doc.author.name ?? "Author"}
                          width={18}
                          height={18}
                          unoptimized
                          className="w-4.5 h-4.5 rounded-full object-cover border border-border shrink-0"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="w-4.5 h-4.5 rounded-full bg-blue-faint text-blue text-[10px] font-bold flex items-center justify-center shrink-0 uppercase"
                        >
                          {(doc.author?.name ?? "U")[0]}
                        </span>
                      )}
                      <span className="truncate">{doc.author?.name ?? "Unknown"}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {doc.commentCount > 0 && (
                        <span
                          aria-label={`${doc.commentCount} comment${doc.commentCount !== 1 ? "s" : ""}`}
                          title={`${doc.commentCount} comment${doc.commentCount !== 1 ? "s" : ""}`}
                          className="inline-flex items-center gap-1 text-slate"
                        >
                          <MessageCircle size={11} aria-hidden="true" />
                          {doc.commentCount}
                        </span>
                      )}
                      <span>{formatAppDate(doc.updatedAt)}</span>
                    </div>
                  </div>
                </div>

                {(doc.linkedGoal || doc.linkedMilestone || doc.linkedTask) && (
                  <div className="mt-3 pt-2.5 border-t border-border/60 flex gap-1.5 flex-wrap">
                    {doc.linkedGoal && (
                      <span
                        title={`Goal: ${doc.linkedGoal.title}`}
                        className="text-[10px] font-medium px-2 py-0.5 bg-blue-faint text-blue rounded-full max-w-full truncate"
                      >
                        Goal: {doc.linkedGoal.title}
                      </span>
                    )}
                    {doc.linkedMilestone && (
                      <span
                        title={`Milestone: ${doc.linkedMilestone.title}`}
                        className="text-[10px] font-medium px-2 py-0.5 bg-violet-50 text-violet-700 rounded-full max-w-full truncate"
                      >
                        Milestone: {doc.linkedMilestone.title}
                      </span>
                    )}
                    {doc.linkedTask && (
                      <span
                        title={`Task: ${doc.linkedTask.title}`}
                        className="text-[10px] font-medium px-2 py-0.5 bg-cyan/10 text-cyan rounded-full max-w-full truncate"
                      >
                        Task: {doc.linkedTask.title}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* List view */
        <div className="bg-white rounded-2xl border border-border divide-y divide-border overflow-visible">
          {filteredAndSorted.map((doc) => {
            const canDelete = isAdmin || doc.authorId === currentUserId;
            const isBusy = busyDocId === doc.id;
            return (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-offwhite/60 transition-colors"
              >
                <Link
                  href={`/workspace/${workspaceId}/docs/${doc.id}`}
                  className="flex items-center gap-3 min-w-0 flex-1 group"
                >
                  <div className="w-8 h-8 rounded-lg bg-blue-faint flex items-center justify-center shrink-0">
                    <FileText size={15} className="text-blue" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-ink truncate group-hover:text-blue transition-colors">
                      {doc.title}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted mt-0.5 flex-wrap">
                      <span>{doc.author?.name ?? "Unknown"}</span>
                      <span>·</span>
                      <span>Updated {formatAppDate(doc.updatedAt)}</span>
                      {doc.linkedGoal && (
                        <span className="text-[10px] font-medium px-2 py-0.2 bg-blue-faint text-blue rounded-full truncate max-w-[180px]">
                          Goal: {doc.linkedGoal.title}
                        </span>
                      )}
                      {doc.linkedMilestone && (
                        <span className="text-[10px] font-medium px-2 py-0.2 bg-violet-50 text-violet-700 rounded-full truncate max-w-[180px]">
                          Milestone: {doc.linkedMilestone.title}
                        </span>
                      )}
                      {doc.linkedTask && (
                        <span className="text-[10px] font-medium px-2 py-0.2 bg-cyan/10 text-cyan rounded-full truncate max-w-[180px]">
                          Task: {doc.linkedTask.title}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>

                <div className="flex items-center gap-2 shrink-0">
                  {doc.commentCount > 0 && (
                    <span
                      aria-label={`${doc.commentCount} comment${doc.commentCount !== 1 ? "s" : ""}`}
                      className="inline-flex items-center gap-1 text-xs text-slate px-2 py-1 rounded-lg bg-offwhite"
                    >
                      <MessageCircle size={12} aria-hidden="true" />
                      {doc.commentCount}
                    </span>
                  )}
                  <div className="relative" data-doc-menu>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setOpenMenuId((prev) => (prev === doc.id ? null : doc.id))
                      }
                      aria-label={`Actions for ${doc.title}`}
                      aria-expanded={openMenuId === doc.id}
                      className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-offwhite transition-colors cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <MoreHorizontal size={15} aria-hidden="true" />
                      )}
                    </button>

                    {openMenuId === doc.id && (
                      <DocQuickMenu
                        workspaceId={workspaceId}
                        doc={doc}
                        canDelete={canDelete}
                        onClose={() => setOpenMenuId(null)}
                        onRename={() => {
                          setOpenMenuId(null);
                          setRenamingDoc(doc);
                          setRenameValue(doc.title);
                        }}
                        onDuplicate={() => void handleDuplicate(doc)}
                        onCopyLink={() => void handleCopyLink(doc)}
                        onDelete={() => void handleDelete(doc)}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Rename Modal */}
      {renamingDoc && (
        <dialog
          ref={renameDialogRef}
          closedby="any"
          aria-labelledby="rename-doc-title"
          className="m-auto bg-white rounded-2xl border border-border shadow-2xl w-[calc(100%-2rem)] max-w-md p-0 overflow-hidden backdrop:bg-black/40 backdrop:backdrop-blur-sm"
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <h2 id="rename-doc-title" className="font-bold text-ink text-base">
              Rename document
            </h2>
            <button
              type="button"
              onClick={() => setRenamingDoc(null)}
              aria-label="Close"
              className="text-muted hover:text-ink cursor-pointer"
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
          <form onSubmit={handleRenameSubmit} className="p-5 space-y-4">
            <div>
              <label
                htmlFor="rename-doc-input"
                className="block text-xs font-semibold text-ink mb-1.5"
              >
                Title
              </label>
              <input
                ref={renameInputRef}
                id="rename-doc-input"
                type="text"
                required
                maxLength={255}
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="w-full border border-border rounded-xl px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-blue/30 focus:border-blue"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingDoc(null)}
                disabled={renamingSaving}
                className="px-4 py-2 text-sm text-slate hover:bg-offwhite rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={renamingSaving || !renameValue.trim()}
                className="flex items-center gap-2 px-4 py-2 bg-blue text-white text-sm font-semibold rounded-xl hover:bg-blue-mid transition-colors disabled:opacity-50 cursor-pointer"
              >
                {renamingSaving && (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                )}
                Save
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}

function DocQuickMenu({
  workspaceId,
  doc,
  canDelete,
  onClose,
  onRename,
  onDuplicate,
  onCopyLink,
  onDelete,
}: {
  workspaceId: string;
  doc: DocListItem;
  canDelete: boolean;
  onClose: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      role="menu"
      className="absolute right-0 top-full mt-1 w-44 bg-white border border-border rounded-xl shadow-lg py-1 z-30 text-xs"
    >
      <Link
        href={`/workspace/${workspaceId}/docs/${doc.id}`}
        role="menuitem"
        onClick={onClose}
        className="w-full flex items-center gap-2 px-3 py-2 text-ink hover:bg-offwhite transition-colors"
      >
        <ExternalLink size={13} className="text-muted" aria-hidden="true" />
        Open document
      </Link>
      <button
        type="button"
        role="menuitem"
        onClick={onRename}
        className="w-full flex items-center gap-2 px-3 py-2 text-ink hover:bg-offwhite transition-colors cursor-pointer text-left"
      >
        <Pencil size={13} className="text-muted" aria-hidden="true" />
        Rename
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={onDuplicate}
        className="w-full flex items-center gap-2 px-3 py-2 text-ink hover:bg-offwhite transition-colors cursor-pointer text-left"
      >
        <Copy size={13} className="text-muted" aria-hidden="true" />
        Duplicate
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={onCopyLink}
        className="w-full flex items-center gap-2 px-3 py-2 text-ink hover:bg-offwhite transition-colors cursor-pointer text-left"
      >
        <Link2 size={13} className="text-muted" aria-hidden="true" />
        Copy link
      </button>
      {canDelete && (
        <>
          <div className="my-1 border-t border-border/70" />
          <button
            type="button"
            role="menuitem"
            onClick={onDelete}
            className="w-full flex items-center gap-2 px-3 py-2 text-danger hover:bg-red-50 transition-colors cursor-pointer text-left"
          >
            <Trash2 size={13} aria-hidden="true" />
            Delete
          </button>
        </>
      )}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Logo from "@/components/reusables/Logo";
import { useConfirm } from "@/context/ConfirmContext";
import { useModalA11y } from "@/hooks/useModalA11y";
import {
  dashboardViewCookieName,
  formatRoleLabel,
  type DashboardView,
} from "@/lib/roles";
import {
  Building2,
  Plus,
  X,
  Loader2,
  Users,
  Target,
  FileText,
  Crown,
  ArrowRight,
  ChevronRight,
  AlertTriangle,
  LogOut,
  AlertCircle,
  Search,
  Kanban,
  ShieldCheck,
} from "lucide-react";

interface WorkspaceItem {
  id: string;
  name: string;
  slug: string;
  plan: string;
  role: string;
  isOwner: boolean;
  ownerName: string;
  memberCount: number;
  goalCount: number;
  docCount: number;
  joinedAt: string;
}

interface WorkspacesClientProps {
  workspaces: WorkspaceItem[];
  ownedCount: number;
  workspaceLimit: number | null;
  plan: string;
  userId: string;
  inAppShell?: boolean;
  initialOpenNew?: boolean;
}

const PLAN_COLORS: Record<string, string> = {
  free: "bg-slate-100 text-slate-600",
  startup: "bg-cyan-50 text-cyan-700 border border-cyan-200",
  growth: "bg-blue-faint text-blue border border-blue-light",
  enterprise: "bg-violet-50 text-violet-700 border border-violet-200",
};
const PLAN_NAMES: Record<string, string> = {
  free: "Free",
  startup: "Startup",
  growth: "Growth",
  enterprise: "Enterprise",
};

const DASHBOARD_VIEW_PREVIEWS: Record<DashboardView, string> = {
  pm: "Highlights Goal Health, milestone delivery timelines, and cross-functional blockers on Overview.",
  exec: "Surfaces strategic OKR progress, portfolio risk scores, and high-level executive summaries.",
  eng: "Focuses on active implementation tasks, sprint throughput, blocked items, and technical docs.",
  marketing: "Emphasizes launch milestones, campaign deliverables, and go-to-market timelines.",
};

const TEMPLATE_PREVIEWS: Record<
  "blank" | "okr_board" | "product_roadmap" | "quarterly_plan",
  { summary: string; counts: string; sampleGoals: string[] }
> = {
  blank: {
    summary: "Starts completely empty so you can structure goals, milestones, and docs from scratch.",
    counts: "0 goals · 0 milestones · 0 tasks",
    sampleGoals: [],
  },
  okr_board: {
    summary: "Pre-seeded quarterly Objective & Key Results framework with discovery and launch milestones.",
    counts: "1 goal · 3 key results · 3 milestones · 9 tasks",
    sampleGoals: ["Q3 Growth OKR (User Research, Feature Prioritization, Q3 Launch)"],
  },
  product_roadmap: {
    summary: "End-to-end product delivery roadmap linking customer feedback to beta and GA launches.",
    counts: "1 goal · 3 key results · 4 milestones · 13 tasks",
    sampleGoals: ["Product Roadmap H2 (Feedback Mapping, Core Platform v2, Beta, GA Launch)"],
  },
  quarterly_plan: {
    summary: "Multi-team quarterly execution plan spanning Engineering reliability and Marketing growth.",
    counts: "2 goals · 6 key results · 3 milestones · 9 tasks",
    sampleGoals: ["Q3 Engineering Goals", "Q3 Marketing Goals"],
  },
};

type RoleFilter = "all" | "owner" | "admin" | "member";
type SortOption = "recent" | "name_asc" | "goals_desc" | "members_desc";

export function WorkspacesClient({
  workspaces: initialWorkspaces,
  ownedCount: initialOwnedCount,
  workspaceLimit,
  plan,
  inAppShell = false,
  initialOpenNew = false,
}: WorkspacesClientProps) {
  const router = useRouter();
  const { confirm: confirmDialog } = useConfirm();
  const newModalRef = useRef<HTMLDialogElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [workspaces, setWorkspaces] = useState(initialWorkspaces);
  const ownedCount = initialOwnedCount;
  const [actionError, setActionError] = useState("");

  // Search, Filter & Sort
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("recent");

  // ── New workspace modal ──
  const atLimit = workspaceLimit !== null && ownedCount >= workspaceLimit;
  const [showNew, setShowNew] = useState(Boolean(initialOpenNew && !atLimit));
  const [newName, setNewName] = useState("");
  const [newView, setNewView] = useState<DashboardView>("pm");
  const [newTemplate, setNewTemplate] = useState<
    "blank" | "okr_board" | "product_roadmap" | "quarterly_plan"
  >("blank");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // ── Leave state ──
  const [leavingId, setLeavingId] = useState<string | null>(null);

  // Keep the local list in sync when the server component re-renders with fresh data.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mirror the server prop into local list state
    setWorkspaces(initialWorkspaces);
  }, [initialWorkspaces]);

  // Also honor client-side navigation to /workspaces?new=1.
  // Uses a ref to detect the change so the modal only opens when the flag flips on
  // (not merely when atLimit changes), matching the previous behavior.
  const prevInitialOpenNewRef = useRef(initialOpenNew);
  useEffect(() => {
    if (prevInitialOpenNewRef.current === initialOpenNew) return;
    prevInitialOpenNewRef.current = initialOpenNew;
    if (initialOpenNew && !atLimit) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- open the modal in response to a prop/URL change
      setShowNew(true);
    }
  }, [initialOpenNew, atLimit]);

  useModalA11y(
    newModalRef,
    () => {
      if (!creating) setShowNew(false);
    },
    showNew,
    { initialFocusRef: nameInputRef }
  );

  const filteredWorkspaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = workspaces.filter((ws) => {
      if (roleFilter === "owner" && !ws.isOwner) return false;
      if (roleFilter === "admin" && !ws.isOwner && ws.role !== "admin") return false;
      if (roleFilter === "member" && (ws.isOwner || ws.role === "admin")) return false;
      if (!q) return true;
      return (
        ws.name.toLowerCase().includes(q) ||
        ws.slug.toLowerCase().includes(q) ||
        ws.ownerName.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "name_asc") return a.name.localeCompare(b.name);
      if (sortBy === "goals_desc") return b.goalCount - a.goalCount;
      if (sortBy === "members_desc") return b.memberCount - a.memberCount;
      return new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime();
    });
  }, [workspaces, searchQuery, roleFilter, sortBy]);

  // ── Create workspace ──
  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || creating) return;
    setCreating(true);
    setCreateError("");
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), role: newView, template: newTemplate }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreateError(data.error || "Failed to create workspace.");
      } else if (data?.workspace?.id) {
        document.cookie = `${dashboardViewCookieName(data.workspace.id)}=${newView}; path=/; max-age=31536000; SameSite=Lax`;
        router.push(`/workspace/${data.workspace.id}/workspace`);
      }
    } catch {
      setCreateError("Network error. Please try again.");
    } finally {
      setCreating(false);
    }
  }

  // ── Leave workspace ──
  async function handleLeave(ws: WorkspaceItem) {
    if (leavingId) return;
    const ok = await confirmDialog({
      title: `Leave "${ws.name}"?`,
      description:
        "You'll lose access to this workspace's board, goals, and docs. An admin can re-invite you later.",
      confirmLabel: "Leave workspace",
      danger: true,
    });
    if (!ok) return;

    setLeavingId(ws.id);
    setActionError("");
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/members/leave`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || "Failed to leave workspace. Please try again.");
        return;
      }
      setWorkspaces((prev) => prev.filter((w) => w.id !== ws.id));
      router.refresh();
    } catch {
      setActionError("Network error while leaving workspace. Please try again.");
    } finally {
      setLeavingId(null);
    }
  }

  const selectedTemplateInfo = TEMPLATE_PREVIEWS[newTemplate];

  return (
    <div className={inAppShell ? "max-w-4xl mx-auto space-y-6" : "min-h-screen bg-offwhite"}>
      {/* Top nav — only rendered when outside AppShell */}
      {!inAppShell && (
        <header className="h-14 border-b border-border bg-white flex items-center px-6 gap-4">
          <nav aria-label="Breadcrumbs">
            <ol className="breadcrumb-list">
              <li>
                <Link href="/dashboard" aria-label="Dashboard">
                  <Logo markSize={28} textSize={16} />
                </Link>
              </li>
              <li>
                <Link href="/workspaces" aria-current="page" className="text-sm font-semibold text-ink">
                  Your Workspaces
                </Link>
              </li>
            </ol>
          </nav>
          <div className="flex-1" />
          <Link
            href="/dashboard"
            className="text-sm text-slate hover:text-ink transition-colors flex items-center gap-1.5"
          >
            <ChevronRight size={14} className="rotate-180" aria-hidden="true" /> Dashboard
          </Link>
        </header>
      )}

      <div className={inAppShell ? "space-y-6" : "max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6"}>
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-ink">Your Workspaces</h1>
            <p className="text-slate text-sm mt-1">
              {workspaceLimit
                ? `${ownedCount} of ${workspaceLimit} owned workspaces used on the ${PLAN_NAMES[plan] ?? plan} plan.`
                : `${workspaces.length} workspace${workspaces.length !== 1 ? "s" : ""}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (atLimit) return;
              setShowNew(true);
              setCreateError("");
              setNewName("");
            }}
            disabled={atLimit}
            className="flex items-center justify-center gap-2 bg-blue text-white rounded-xl px-4 py-2.5 text-sm font-semibold hover:bg-blue-mid transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer self-start sm:self-auto shrink-0"
          >
            <Plus size={15} aria-hidden="true" /> New workspace
          </button>
        </div>

        {/* Search, Filter & Sort Controls */}
        {workspaces.length > 0 && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search
                size={14}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search workspaces"
                placeholder="Search workspaces by name or owner…"
                className="w-full pl-9 pr-9 py-2 text-sm bg-white border border-border rounded-xl text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue/25 focus:border-blue"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-muted hover:text-ink hover:bg-offwhite cursor-pointer"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                aria-label="Filter workspaces by access role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
                className="text-xs font-medium bg-white border border-border rounded-xl px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-blue/25 focus:border-blue cursor-pointer"
              >
                <option value="all">Role: All ({workspaces.length})</option>
                <option value="owner">Owned by me</option>
                <option value="admin">Admin access</option>
                <option value="member">Member access</option>
              </select>

              <select
                aria-label="Sort workspaces"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="text-xs font-medium bg-white border border-border rounded-xl px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-blue/25 focus:border-blue cursor-pointer"
              >
                <option value="recent">Sort: Recently joined</option>
                <option value="name_asc">Sort: Name A–Z</option>
                <option value="goals_desc">Sort: Most goals</option>
                <option value="members_desc">Sort: Most members</option>
              </select>
            </div>
          </div>
        )}

        {/* Action error banner */}
        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700"
          >
            <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span className="flex-1">{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError("")}
              aria-label="Dismiss error"
              className="text-red-400 hover:text-red-700 cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Plan limit warning */}
        {atLimit && (
          <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-500" aria-hidden="true" />
            <div>
              You&apos;ve reached the {workspaceLimit}-workspace limit on the {PLAN_NAMES[plan] ?? plan} plan.{" "}
              <Link href="/pricing" className="font-semibold underline hover:no-underline">
                Upgrade your plan
              </Link>{" "}
              to create more.
            </div>
          </div>
        )}

        {/* Workspace grid */}
        {workspaces.length === 0 ? (
          <div className="bg-white rounded-2xl border border-border p-12 text-center">
            <Building2 size={40} className="text-muted mx-auto mb-4" aria-hidden="true" />
            <h2 className="font-semibold text-ink">No workspaces yet</h2>
            <p className="text-sm text-slate mt-1 mb-5">Create your first workspace to get started.</p>
            <button
              type="button"
              onClick={() => setShowNew(true)}
              className="inline-flex items-center gap-2 bg-blue text-white rounded-xl px-5 py-2.5 text-sm font-semibold hover:bg-blue-mid transition-colors cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" /> Create workspace
            </button>
          </div>
        ) : filteredWorkspaces.length === 0 ? (
          <div className="bg-white rounded-2xl border border-border p-10 text-center">
            <Building2 size={34} className="text-muted mx-auto mb-3" aria-hidden="true" />
            <h2 className="font-semibold text-ink">No matching workspaces</h2>
            <p className="text-sm text-slate mt-1 mb-4">
              Try clearing your search or switching the role filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setRoleFilter("all");
              }}
              className="px-4 py-2 text-xs font-semibold bg-white border border-border rounded-xl text-ink hover:bg-offwhite cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredWorkspaces.map((ws) => {
              const isAdminAccess = ws.isOwner || ws.role === "admin";
              return (
                <div
                  key={ws.id}
                  className="bg-white rounded-2xl border border-border p-5 flex flex-col gap-4 hover:border-blue/30 transition-all"
                >
                  {/* Card header — clearly separates Plan, Access Role, and Dashboard View */}
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-faint flex items-center justify-center shrink-0">
                      <Building2 size={18} className="text-blue" aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h2 className="font-semibold text-ink truncate">{ws.name}</h2>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            PLAN_COLORS[ws.plan] ?? "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {PLAN_NAMES[ws.plan] ?? ws.plan}
                        </span>
                        {ws.isOwner ? (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                            <Crown size={9} aria-hidden="true" /> Owner
                          </span>
                        ) : (
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              isAdminAccess
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {isAdminAccess ? "Admin" : "Member"}
                          </span>
                        )}
                        {ws.role !== "admin" && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-blue-faint text-blue">
                            View: {formatRoleLabel(ws.role)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Stats */}
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { icon: Users, label: "Members", value: ws.memberCount },
                      { icon: Target, label: "Goals", value: ws.goalCount },
                      { icon: FileText, label: "Docs", value: ws.docCount },
                    ].map(({ icon: Icon, label, value }) => (
                      <div key={label} className="bg-offwhite rounded-xl px-3 py-2 text-center">
                        <div className="flex items-center justify-center gap-1 text-muted mb-0.5">
                          <Icon size={11} aria-hidden="true" />
                          <span className="text-[10px]">{label}</span>
                        </div>
                        <div className="text-sm font-bold text-ink">{value}</div>
                      </div>
                    ))}
                  </div>

                  {/* Actions — internal ArrowRight icon + direct Board button */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
                    <Link
                      href={`/workspace/${ws.id}/workspace`}
                      className="flex-1 min-w-[100px] flex items-center justify-center gap-1.5 bg-blue text-white rounded-xl py-2 px-3 text-xs font-semibold hover:bg-blue-mid transition-colors"
                    >
                      Open <ArrowRight size={12} aria-hidden="true" />
                    </Link>
                    <Link
                      href={`/workspace/${ws.id}/board`}
                      className="flex items-center justify-center gap-1.5 border border-border text-ink rounded-xl py-2 px-3 text-xs font-semibold hover:bg-offwhite transition-colors"
                    >
                      <Kanban size={12} className="text-blue" aria-hidden="true" /> Board
                    </Link>
                    <Link
                      href={`/workspace/${ws.id}/settings`}
                      className="flex items-center justify-center gap-1.5 border border-border text-slate rounded-xl py-2 px-3 text-xs font-semibold hover:bg-offwhite transition-colors"
                    >
                      Settings
                    </Link>
                    {!ws.isOwner && (
                      <button
                        type="button"
                        disabled={leavingId === ws.id}
                        onClick={() => void handleLeave(ws)}
                        title="Leave workspace"
                        aria-label={`Leave ${ws.name}`}
                        className="min-w-8 min-h-8 flex items-center justify-center rounded-xl text-muted hover:text-amber-700 hover:bg-amber-50 border border-border transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {leavingId === ws.id ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <LogOut size={14} aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── New workspace modal ── */}
      {showNew && (
        <dialog
          ref={newModalRef}
          closedby="any"
          aria-labelledby="new-workspace-title"
          className="m-auto bg-white rounded-2xl border border-border shadow-2xl w-[calc(100%-2rem)] max-w-md p-0 overflow-hidden backdrop:bg-black/40 backdrop:backdrop-blur-sm"
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-border">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-blue-faint text-blue">
                <Plus size={16} aria-hidden="true" />
              </div>
              <div>
                <h2 id="new-workspace-title" className="font-bold text-ink text-base">
                  New Workspace
                </h2>
                <p className="text-xs text-muted">Set up your team&apos;s new workspace.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowNew(false)}
              aria-label="Close"
              className="text-muted hover:text-ink transition-colors cursor-pointer"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleCreate} className="p-6 space-y-4">
            {createError && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-danger"
              >
                {createError}
              </div>
            )}

            <div className="flex items-center gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-800">
              <ShieldCheck size={14} className="shrink-0 text-emerald-600" aria-hidden="true" />
              <span>
                You&apos;ll be the <strong>Workspace Owner &amp; Admin</strong> with full permissions.
              </span>
            </div>

            <div>
              <label htmlFor="new-ws-name" className="block text-xs font-semibold text-ink mb-1.5">
                Workspace name
              </label>
              <input
                ref={nameInputRef}
                id="new-ws-name"
                type="text"
                required
                maxLength={80}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Acme Corp"
                className="w-full border border-border rounded-xl px-4 py-2.5 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue/30 focus:border-blue transition-colors"
              />
            </div>

            <div>
              <label htmlFor="new-ws-view" className="block text-xs font-semibold text-ink mb-1.5">
                Default dashboard view
              </label>
              <select
                id="new-ws-view"
                value={newView}
                onChange={(e) => setNewView(e.target.value as DashboardView)}
                className="w-full border border-border rounded-xl px-4 py-2.5 text-sm text-ink bg-white focus:outline-none focus:ring-2 focus:ring-blue/30 focus:border-blue cursor-pointer"
              >
                <option value="pm">Product Manager</option>
                <option value="exec">Executive / Strategy</option>
                <option value="eng">Engineering / Ops</option>
                <option value="marketing">Marketing / Growth</option>
              </select>
              <p className="text-[11px] text-slate mt-1.5 leading-relaxed">
                {DASHBOARD_VIEW_PREVIEWS[newView]}
              </p>
            </div>

            <div>
              <label htmlFor="new-ws-template" className="block text-xs font-semibold text-ink mb-1.5">
                Starting template
              </label>
              <select
                id="new-ws-template"
                value={newTemplate}
                onChange={(e) => setNewTemplate(e.target.value as typeof newTemplate)}
                className="w-full border border-border rounded-xl px-4 py-2.5 text-sm text-ink bg-white focus:outline-none focus:ring-2 focus:ring-blue/30 focus:border-blue cursor-pointer"
              >
                <option value="blank">Blank (empty workspace)</option>
                <option value="okr_board">OKR Board</option>
                <option value="product_roadmap">Product Roadmap</option>
                <option value="quarterly_plan">Quarterly Plan</option>
              </select>

              {/* Template preview summary */}
              <div className="mt-2 rounded-xl bg-offwhite border border-border px-3.5 py-2.5 space-y-1">
                <div className="text-[11px] font-semibold text-ink">
                  {selectedTemplateInfo.counts}
                </div>
                <p className="text-[11px] text-slate leading-relaxed">
                  {selectedTemplateInfo.summary}
                </p>
                {selectedTemplateInfo.sampleGoals.length > 0 && (
                  <p className="text-[10px] text-muted pt-0.5">
                    Includes: {selectedTemplateInfo.sampleGoals.join(" · ")}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowNew(false)}
                disabled={creating}
                className="px-4 py-2 text-sm text-slate hover:bg-offwhite rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="flex items-center gap-2 px-5 py-2.5 bg-blue text-white rounded-xl text-sm font-semibold hover:bg-blue-mid transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {creating && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                {creating ? "Creating…" : "Create workspace"}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}

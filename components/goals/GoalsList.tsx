"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { motion } from "motion/react";
import { MOTION_SPRING } from "@/lib/motion";
import {
  Target,
  Plus,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Circle,
  ChevronRight,
  FileText,
  MessageCircle,
  Search,
  X,
  MoreHorizontal,
  Map as MapIcon,
  Kanban,
  Trash2,
  ExternalLink,
  Calendar,
  User as UserIcon,
} from "lucide-react";
import { NewGoalModal } from "@/components/goals/NewGoalModal";
import { GoalsWebMCPTools } from "@/components/webmcp/GoalsWebMCPTools";
import { GoalHealthScore } from "@/components/dashboard/GoalHealthScore";
import { useConfirm } from "@/context/ConfirmContext";
import { useToast } from "@/context/ToastContext";
import { formatAppDate } from "@/lib/format-date";

interface Task {
  id: string;
  status: string;
  storyPoints: number | null;
  dueDate?: Date | string | null;
}
interface Milestone {
  id: string;
  title: string;
  status: string;
  targetDate: Date | string | null;
  tasks: Task[];
}
interface Goal {
  id: string;
  title: string;
  objective: string;
  status: string;
  healthScore: number;
  targetDate: Date | string | null;
  keyResults: unknown;
  owner?: {
    id: string;
    name: string | null;
    email?: string | null;
    image: string | null;
  } | null;
  milestones: Milestone[];
  _count: { documents: number; comments: number };
}

interface GoalsListProps {
  workspaceId: string;
  goals: Goal[];
  canCreate: boolean;
  canDelete?: boolean;
  initialOpenNew?: boolean;
  initialHealthFilter?: string;
  initialSearch?: string;
}

const STATUS_COLOR: Record<string, string> = {
  draft: "bg-border text-muted",
  active: "bg-blue-faint text-blue",
  completed: "bg-green-100 text-success",
  cancelled: "bg-red-50 text-danger",
};

const STATUS_ICON: Record<string, React.ReactNode> = {
  completed: <CheckCircle2 size={13} className="text-success" aria-hidden="true" />,
  active: <Clock size={13} className="text-blue" aria-hidden="true" />,
  draft: <Circle size={13} className="text-muted" aria-hidden="true" />,
  cancelled: <AlertTriangle size={13} className="text-danger" aria-hidden="true" />,
};

type HealthFilter = "all" | "at_risk" | "needs_attention" | "on_track";
type GoalSort =
  | "newest"
  | "health_asc"
  | "health_desc"
  | "target_date"
  | "progress_desc"
  | "title_asc";

export function GoalsList({
  workspaceId,
  goals: initialGoals,
  canCreate,
  canDelete = false,
  initialOpenNew = false,
  initialHealthFilter,
  initialSearch = "",
}: GoalsListProps) {
  const router = useRouter();
  const { confirm: confirmDialog } = useConfirm();
  const { toast } = useToast();

  const [goals, setGoals] = useState<Goal[]>(initialGoals);
  const [showCreate, setShowCreate] = useState(initialOpenNew);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [healthFilter, setHealthFilter] = useState<HealthFilter>(
    (["all", "at_risk", "needs_attention", "on_track"].includes(initialHealthFilter ?? "")
      ? initialHealthFilter
      : "all") as HealthFilter
  );
  const [sortBy, setSortBy] = useState<GoalSort>("newest");
  const [openMenuGoalId, setOpenMenuGoalId] = useState<string | null>(null);

  useEffect(() => {
    setGoals(initialGoals);
  }, [initialGoals]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1" && canCreate) {
      setShowCreate(true);
    }
  }, [canCreate]);

  useEffect(() => {
    if (!openMenuGoalId) return;
    function onDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-goal-menu]")) {
        setOpenMenuGoalId(null);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenMenuGoalId(null);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenuGoalId]);

  const statusFilter = ["all", "active", "draft", "completed", "cancelled"] as const;
  const [filter, setFilter] = useState<"all" | "active" | "draft" | "completed" | "cancelled">(
    "all"
  );
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % statusFilter.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + statusFilter.length) % statusFilter.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = statusFilter.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      setFilter(statusFilter[nextIdx]);
      const nextBtn = tabRefs.current[nextIdx];
      nextBtn?.focus();
      nextBtn?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  // Search + health matched goals (used for tab counts so tab counts reflect active search/health filters)
  const searchAndHealthMatched = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return goals.filter((g) => {
      if (healthFilter === "at_risk" && g.healthScore >= 50) return false;
      if (
        healthFilter === "needs_attention" &&
        (g.healthScore < 50 || g.healthScore >= 80)
      )
        return false;
      if (healthFilter === "on_track" && g.healthScore < 80) return false;

      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.objective.toLowerCase().includes(q) ||
        (g.owner?.name?.toLowerCase().includes(q) ?? false) ||
        (g.owner?.email?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [goals, searchQuery, healthFilter]);

  const tabCounts = useMemo(() => {
    return {
      all: searchAndHealthMatched.length,
      active: searchAndHealthMatched.filter((g) => g.status === "active").length,
      draft: searchAndHealthMatched.filter((g) => g.status === "draft").length,
      completed: searchAndHealthMatched.filter((g) => g.status === "completed").length,
      cancelled: searchAndHealthMatched.filter((g) => g.status === "cancelled").length,
    };
  }, [searchAndHealthMatched]);

  const filtered = useMemo(() => {
    const list =
      filter === "all"
        ? searchAndHealthMatched
        : searchAndHealthMatched.filter((g) => g.status === filter);

    const progressOf = (g: Goal) => {
      const total = g.milestones.reduce((s, m) => s + (m.tasks ?? []).length, 0);
      if (total === 0) return 0;
      const done = g.milestones.reduce(
        (s, m) => s + (m.tasks ?? []).filter((t) => t.status === "done").length,
        0
      );
      return done / total;
    };

    return [...list].sort((a, b) => {
      if (sortBy === "health_asc") return a.healthScore - b.healthScore;
      if (sortBy === "health_desc") return b.healthScore - a.healthScore;
      if (sortBy === "title_asc") return a.title.localeCompare(b.title);
      if (sortBy === "progress_desc") return progressOf(b) - progressOf(a);
      if (sortBy === "target_date") {
        const aMs = a.targetDate ? new Date(a.targetDate).getTime() : Number.MAX_SAFE_INTEGER;
        const bMs = b.targetDate ? new Date(b.targetDate).getTime() : Number.MAX_SAFE_INTEGER;
        return aMs - bMs;
      }
      return 0;
    });
  }, [searchAndHealthMatched, filter, sortBy]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || healthFilter !== "all" || filter !== "all"
  );

  async function handleDeleteGoal(goal: Goal) {
    setOpenMenuGoalId(null);
    const ok = await confirmDialog({
      title: `Delete "${goal.title}"?`,
      description:
        "This will permanently delete the goal along with its milestones and tasks. This cannot be undone.",
      confirmLabel: "Delete goal",
      danger: true,
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/goals/${goal.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast({ title: data.error ?? "Failed to delete goal", type: "error" });
        return;
      }
      setGoals((prev) => prev.filter((g) => g.id !== goal.id));
      toast({ title: "Goal deleted", type: "success" });
      router.refresh();
    } catch {
      toast({ title: "Network error deleting goal", type: "error" });
    }
  }

  const nowMs = Date.now();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Goals</h1>
          <p className="text-slate text-sm mt-1">
            {goals.length} goal{goals.length !== 1 ? "s" : ""} · Strategic objectives for this workspace
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="self-start flex items-center gap-2 bg-blue text-white rounded-xl px-4 py-2.5 text-sm font-semibold hover:bg-blue-mid transition-colors cursor-pointer"
          >
            <Plus size={15} aria-hidden="true" /> New goal
          </button>
        )}
      </div>

      {/* Search, Health Filter & Sort Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
            aria-label="Search goals"
            placeholder="Search goals by title, objective, or owner…"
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
            aria-label="Filter goals by health status"
            value={healthFilter}
            onChange={(e) => setHealthFilter(e.target.value as HealthFilter)}
            className="text-xs font-medium bg-white border border-border rounded-xl px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-blue/25 focus:border-blue cursor-pointer"
          >
            <option value="all">Health: All</option>
            <option value="at_risk">At risk (&lt;50)</option>
            <option value="needs_attention">Needs attention (50–79)</option>
            <option value="on_track">On track (80+)</option>
          </select>

          <select
            aria-label="Sort goals"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as GoalSort)}
            className="text-xs font-medium bg-white border border-border rounded-xl px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-blue/25 focus:border-blue cursor-pointer"
          >
            <option value="newest">Sort: Newest</option>
            <option value="health_asc">Sort: Health (At risk first)</option>
            <option value="health_desc">Sort: Health (Highest first)</option>
            <option value="target_date">Sort: Target date</option>
            <option value="progress_desc">Sort: Task completion</option>
            <option value="title_asc">Sort: Title A–Z</option>
          </select>
        </div>
      </div>

      {/* Status filter tabs with count badges */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div
          role="tablist"
          aria-label="Filter goals by status"
          className="tablist-scroller flex gap-1.5"
        >
          {statusFilter.map((s, idx) => {
            const isActive = filter === s;
            const count = tabCounts[s];
            return (
              <button
                key={s}
                id={`goals-tab-${s}`}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                data-pill-tab=""
                aria-selected={isActive}
                aria-controls="goals-tabpanel"
                tabIndex={isActive ? 0 : -1}
                onClick={() => {
                  setFilter(s);
                  tabRefs.current[idx]?.scrollIntoView({ block: "nearest", inline: "nearest" });
                }}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold capitalize whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? "text-white"
                    : "bg-white border border-border text-slate hover:bg-offwhite"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="goals-filter-active-pill"
                    transition={MOTION_SPRING.snappy}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg bg-blue shadow-xs"
                  />
                )}
                <span className="relative z-10">{s}</span>
                <span
                  className={`relative z-10 text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                    isActive ? "bg-white/20 text-white" : "bg-offwhite text-muted"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setHealthFilter("all");
              setFilter("all");
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-ink px-2.5 py-1.5 rounded-lg cursor-pointer"
          >
            <X size={12} aria-hidden="true" /> Reset filters
          </button>
        )}
      </div>

      {/* New Goal modal */}
      {showCreate && (
        <NewGoalModal
          workspaceId={workspaceId}
          extended
          onClose={() => setShowCreate(false)}
          onCreated={(newGoal) => {
            setGoals((prev) => [newGoal as unknown as Goal, ...prev]);
            router.refresh();
          }}
        />
      )}

      {/* Goals tabpanel */}
      <div id="goals-tabpanel" role="tabpanel" aria-labelledby={`goals-tab-${filter}`}>
        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-border p-12 text-center">
            <Target size={40} className="text-muted mx-auto mb-4" aria-hidden="true" />
            <h2 className="font-semibold text-ink text-base">
              {hasActiveFilters ? "No matching goals" : "No goals yet"}
            </h2>
            <p className="text-sm text-slate mt-1 mb-5">
              {hasActiveFilters
                ? "Try clearing your search or adjusting the status and health filters."
                : "Create your first goal to start aligning your team."}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setHealthFilter("all");
                  setFilter("all");
                }}
                className="inline-flex items-center gap-2 bg-white border border-border text-ink rounded-xl px-5 py-2.5 text-sm font-semibold hover:bg-offwhite transition-colors cursor-pointer"
              >
                Reset filters
              </button>
            ) : (
              canCreate && (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="inline-flex items-center gap-2 bg-blue text-white rounded-xl px-5 py-2.5 text-sm font-semibold hover:bg-blue-mid transition-colors cursor-pointer"
                >
                  <Plus size={14} aria-hidden="true" /> Create first goal
                </button>
              )
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filtered.map((goal) => {
              const health = goal.healthScore;
              const allTasks = goal.milestones.flatMap((m) => m.tasks ?? []);
              const totalTasks = allTasks.length;
              const doneTasks = allTasks.filter((t) => t.status === "done").length;
              const blockedTasks = allTasks.filter((t) => t.status === "blocked").length;
              const overdueTasks = allTasks.filter(
                (t) =>
                  t.status !== "done" &&
                  t.dueDate &&
                  new Date(t.dueDate).getTime() < nowMs
              ).length;
              const overdueMilestones = goal.milestones.filter(
                (m) =>
                  m.status !== "completed" &&
                  m.targetDate &&
                  new Date(m.targetDate).getTime() < nowMs
              ).length;
              const isGoalOverdue = Boolean(
                goal.status !== "completed" &&
                  goal.status !== "cancelled" &&
                  goal.targetDate &&
                  new Date(goal.targetDate).getTime() < nowMs
              );
              const ownerDisplay =
                goal.owner?.name?.trim() || goal.owner?.email?.split("@")[0] || null;

              return (
                <div
                  key={goal.id}
                  className="relative bg-white rounded-2xl border border-border p-6 hover:border-blue/40 hover:shadow-sm transition-all flex flex-col justify-between gap-4 group"
                >
                  {/* Top row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-2 flex-wrap">
                        {STATUS_ICON[goal.status]}
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full capitalize ${
                            STATUS_COLOR[goal.status]
                          }`}
                        >
                          {goal.status}
                        </span>
                        {goal.targetDate && (
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full ${
                              isGoalOverdue
                                ? "bg-red-50 text-danger border border-red-200"
                                : "bg-offwhite text-slate"
                            }`}
                          >
                            <Calendar size={10} aria-hidden="true" />
                            {isGoalOverdue ? "Overdue · " : "Due "}
                            {formatAppDate(goal.targetDate)}
                          </span>
                        )}
                      </div>

                      <Link
                        href={`/workspace/${workspaceId}/goals/${goal.id}`}
                        className="block focus-visible:outline-none focus-visible:underline"
                      >
                        <h2 className="font-semibold text-ink leading-snug group-hover:text-blue transition-colors">
                          {goal.title}
                        </h2>
                        <p className="text-sm text-slate mt-1 line-clamp-2">{goal.objective}</p>
                      </Link>
                    </div>

                    <div className="flex items-start gap-1.5 shrink-0">
                      <GoalHealthScore
                        score={health}
                        label="Health"
                        size="sm"
                        breakdown={{
                          doneTasks,
                          totalTasks,
                          blockedTasks,
                          overdueTasks,
                          overdueMilestones,
                          targetDate: goal.targetDate,
                          goalStatus: goal.status,
                        }}
                      />

                      {/* Quick actions menu */}
                      <div className="relative" data-goal-menu>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenuGoalId((prev) => (prev === goal.id ? null : goal.id))
                          }
                          aria-label={`Actions for ${goal.title}`}
                          aria-expanded={openMenuGoalId === goal.id}
                          className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-offwhite transition-colors cursor-pointer"
                        >
                          <MoreHorizontal size={15} aria-hidden="true" />
                        </button>

                        {openMenuGoalId === goal.id && (
                          <div
                            role="menu"
                            className="absolute right-0 top-full mt-1 w-44 bg-white border border-border rounded-xl shadow-lg py-1 z-30 text-xs"
                          >
                            <Link
                              href={`/workspace/${workspaceId}/goals/${goal.id}`}
                              role="menuitem"
                              onClick={() => setOpenMenuGoalId(null)}
                              className="w-full flex items-center gap-2 px-3 py-2 text-ink hover:bg-offwhite transition-colors"
                            >
                              <ExternalLink size={13} className="text-muted" aria-hidden="true" />
                              Open goal
                            </Link>
                            <Link
                              href={`/workspace/${workspaceId}/roadmap`}
                              role="menuitem"
                              onClick={() => setOpenMenuGoalId(null)}
                              className="w-full flex items-center gap-2 px-3 py-2 text-ink hover:bg-offwhite transition-colors"
                            >
                              <MapIcon size={13} className="text-muted" aria-hidden="true" />
                              View on Roadmap
                            </Link>
                            <Link
                              href={`/workspace/${workspaceId}/board`}
                              role="menuitem"
                              onClick={() => setOpenMenuGoalId(null)}
                              className="w-full flex items-center gap-2 px-3 py-2 text-ink hover:bg-offwhite transition-colors"
                            >
                              <Kanban size={13} className="text-muted" aria-hidden="true" />
                              View on Board
                            </Link>
                            {canDelete && (
                              <>
                                <div className="my-1 border-t border-border/70" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => void handleDeleteGoal(goal)}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-danger hover:bg-red-50 transition-colors cursor-pointer text-left"
                                >
                                  <Trash2 size={13} aria-hidden="true" />
                                  Delete goal
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Clearly labeled Task Completion bar */}
                  {totalTasks > 0 && (
                    <div>
                      <div className="flex justify-between text-xs text-muted mb-1">
                        <span>
                          {doneTasks}/{totalTasks} tasks done
                        </span>
                        <span className="font-medium text-slate">
                          {Math.round((doneTasks / totalTasks) * 100)}% tasks done
                        </span>
                      </div>
                      <progress
                        aria-label={`${goal.title} task completion`}
                        value={doneTasks}
                        max={totalTasks}
                        className="styled-progress h-1.5 w-full block"
                      />
                    </div>
                  )}

                  {/* Footer: Owner + Milestones + Accessible Doc/Comment badges */}
                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-border">
                    <div className="flex items-center gap-3 text-xs text-muted flex-wrap min-w-0">
                      {/* Owner badge */}
                      {ownerDisplay ? (
                        <span
                          title={`Owner: ${ownerDisplay}`}
                          className="inline-flex items-center gap-1.5 text-slate font-medium max-w-[140px]"
                        >
                          {goal.owner?.image ? (
                            <Image
                              src={goal.owner.image}
                              alt={ownerDisplay}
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
                              {ownerDisplay[0]}
                            </span>
                          )}
                          <span className="truncate">{ownerDisplay}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-muted">
                          <UserIcon size={11} aria-hidden="true" />
                          <span>No owner</span>
                        </span>
                      )}

                      <span>
                        {goal.milestones.length} milestone{goal.milestones.length !== 1 ? "s" : ""}
                      </span>

                      {goal._count.documents > 0 && (
                        <span
                          className="inline-flex items-center gap-1"
                          aria-label={`${goal._count.documents} linked document${
                            goal._count.documents !== 1 ? "s" : ""
                          }`}
                          title={`${goal._count.documents} linked document${
                            goal._count.documents !== 1 ? "s" : ""
                          }`}
                        >
                          <FileText size={11} aria-hidden="true" /> {goal._count.documents}
                        </span>
                      )}
                      {goal._count.comments > 0 && (
                        <span
                          className="inline-flex items-center gap-1"
                          aria-label={`${goal._count.comments} comment${
                            goal._count.comments !== 1 ? "s" : ""
                          }`}
                          title={`${goal._count.comments} comment${
                            goal._count.comments !== 1 ? "s" : ""
                          }`}
                        >
                          <MessageCircle size={11} aria-hidden="true" /> {goal._count.comments}
                        </span>
                      )}
                    </div>
                    <Link
                      href={`/workspace/${workspaceId}/goals/${goal.id}`}
                      aria-label={`Open ${goal.title}`}
                      className="p-1 rounded-lg text-muted hover:text-blue transition-colors"
                    >
                      <ChevronRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* WebMCP: make goal tools available to browser AI agents */}
      <GoalsWebMCPTools workspaceId={workspaceId} canCreate={canCreate} />
    </div>
  );
}

"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { MOTION_DURATION, MOTION_EASE, MOTION_SPRING } from "@/lib/motion";
import {
  CheckCircle2,
  Circle,
  Clock,
  AlertTriangle,
  ChevronRight,
  Flame,
  ArrowUp,
  ArrowDown,
  Minus,
  Calendar,
  Search,
  Plus,
  ListTodo,
  X,
  Loader2,
  LayoutGrid,
  ArrowUpDown,
  Pencil,
} from "lucide-react";
import { TaskStatusDropdown, type TaskStatus } from "./TaskStatusDropdown";
import {
  TaskDetailModal,
  type EditableTask,
  type TaskAssigneeDetail,
  type WorkspaceMemberOption,
} from "./TaskDetailModal";
import { useToast } from "@/context/ToastContext";

const STATUS_META: Record<TaskStatus, { label: string; icon: React.ReactNode; color: string }> = {
  todo:        { label: "To Do",       icon: <Circle        size={13} className="text-muted"   aria-hidden="true" />, color: "bg-slate-100 text-slate-600" },
  in_progress: { label: "In Progress", icon: <Clock         size={13} className="text-blue"    aria-hidden="true" />, color: "bg-blue-faint text-blue"     },
  in_review:   { label: "In Review",   icon: <Clock         size={13} className="text-cyan"    aria-hidden="true" />, color: "bg-cyan-50 text-cyan-700"    },
  blocked:     { label: "Blocked",     icon: <AlertTriangle size={13} className="text-danger"  aria-hidden="true" />, color: "bg-red-50 text-danger"       },
  done:        { label: "Done",        icon: <CheckCircle2  size={13} className="text-success" aria-hidden="true" />, color: "bg-green-50 text-success"    },
};

const PRIORITY_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  urgent: { label: "Urgent", icon: <Flame     size={12} aria-hidden="true" />, color: "text-danger"  },
  high:   { label: "High",   icon: <ArrowUp   size={12} aria-hidden="true" />, color: "text-warning" },
  medium: { label: "Medium", icon: <Minus     size={12} aria-hidden="true" />, color: "text-slate"   },
  low:    { label: "Low",    icon: <ArrowDown size={12} aria-hidden="true" />, color: "text-muted"   },
};

const PRIORITY_WEIGHT: Record<string, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const STATUS_WEIGHT: Record<string, number> = {
  in_progress: 0,
  blocked: 1,
  in_review: 2,
  todo: 3,
  done: 4,
};

const STATUS_ORDER: TaskStatus[] = ["in_progress", "blocked", "in_review", "todo", "done"];

const FILTER_TABS: { key: TaskStatus | "all"; label: string }[] = [
  { key: "all",         label: "All"         },
  { key: "in_progress", label: "In Progress" },
  { key: "blocked",     label: "Blocked"     },
  { key: "in_review",   label: "In Review"   },
  { key: "todo",        label: "To Do"       },
  { key: "done",        label: "Done"        },
];

type SortOption = "priority_due" | "due_asc" | "due_desc" | "title_asc" | "status";

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Deterministic date formatter (UTC YYYY-MM-DD → "Nov 21, 2026") to avoid SSR/client hydration mismatches. */
function formatDeterministicDate(dateInput: Date | string): string {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "";
  return `${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

export interface TaskData {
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

export interface MilestoneOption {
  id: string;
  title: string;
  goalId: string;
  goalTitle: string;
}

interface Props {
  tasks: TaskData[];
  workspaceId: string;
  currentUserId: string;
  milestones?: MilestoneOption[];
  members?: WorkspaceMemberOption[];
  canDelete?: boolean;
  highlightedTaskId?: string | null;
  initialMilestoneId?: string | null;
  initialGoalId?: string | null;
  initialOverdueOnly?: boolean;
  initialScope?: "my" | "all";
  initialOpenNew?: boolean;
  truncated?: boolean;
}

export function TasksFilteredList({
  tasks: initialTasks,
  workspaceId,
  currentUserId,
  milestones = [],
  members = [],
  canDelete = false,
  highlightedTaskId = null,
  initialMilestoneId = null,
  initialGoalId = null,
  initialOverdueOnly = false,
  initialScope,
  initialOpenNew = false,
  truncated = false,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [tasks, setTasks] = useState<TaskData[]>(initialTasks);
  const [scope, setScope] = useState<"my" | "all">(() => {
    if (initialScope) return initialScope;
    if (initialMilestoneId || initialGoalId) return "all";
    if (highlightedTaskId) {
      const target = initialTasks.find((t) => t.id === highlightedTaskId);
      if (target && !target.assignees?.some((a) => a.userId === currentUserId)) {
        return "all";
      }
    }
    return "my";
  });
  const [activeFilter, setActiveFilter] = useState<TaskStatus | "all">("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [milestoneFilter, setMilestoneFilter] = useState<string>(() => {
    if (initialMilestoneId) return `ms:${initialMilestoneId}`;
    if (initialGoalId) return `goal:${initialGoalId}`;
    return "all";
  });
  const [assigneeFilter, setAssigneeFilter] = useState<string>("all");
  const [overdueOnly, setOverdueOnly] = useState<boolean>(initialOverdueOnly);
  const [sortBy, setSortBy] = useState<SortOption>("priority_due");
  const [searchQuery, setSearchQuery] = useState("");
  const [todayStartMs, setTodayStartMs] = useState<number | null>(null);

  // Task detail/edit modal state (auto-opens when ?taskId= deep link is provided)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(highlightedTaskId);

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkUpdating, setBulkUpdating] = useState(false);

  // Tasks playing the brief spring checkmark + strikethrough beat right before FLIP-moving to Done
  const [pendingDoneIds, setPendingDoneIds] = useState<Set<string>>(new Set());
  const completionTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const timers = completionTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  /**
   * Coordinates status transitions with spring checkmark + strikethrough beat
   * before FLIP-moving the task into its destination status section.
   */
  function scheduleTaskStatusMove(
    taskId: string,
    nextStatus: TaskStatus,
    nextBlockedReason: string | null
  ) {
    const existingTimer = completionTimersRef.current.get(taskId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      completionTimersRef.current.delete(taskId);
    }

    if (nextStatus === "done") {
      // Play spring checkmark + strikethrough sweep in place first, then FLIP-move to Completed
      setPendingDoneIds((prev) => {
        const next = new Set(prev);
        next.add(taskId);
        return next;
      });
      const timer = setTimeout(() => {
        completionTimersRef.current.delete(taskId);
        setPendingDoneIds((prev) => {
          if (!prev.has(taskId)) return prev;
          const next = new Set(prev);
          next.delete(taskId);
          return next;
        });
        setTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? { ...t, status: nextStatus, blockedReason: nextBlockedReason }
              : t
          )
        );
      }, 260);
      completionTimersRef.current.set(taskId, timer);
      return;
    }

    setPendingDoneIds((prev) => {
      if (!prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.delete(taskId);
      return next;
    });
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? { ...t, status: nextStatus, blockedReason: nextBlockedReason }
          : t
      )
    );
  }

  async function handleQuickToggleComplete(task: TaskData) {
    const isCurrentlyDone = task.status === "done" || pendingDoneIds.has(task.id);
    const prevStatus = task.status as TaskStatus;
    const prevReason = task.blockedReason ?? null;
    const nextStatus: TaskStatus = isCurrentlyDone ? "todo" : "done";

    scheduleTaskStatusMove(task.id, nextStatus, null);

    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, blockedReason: null }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        scheduleTaskStatusMove(task.id, prevStatus, prevReason);
        toast({
          type: "error",
          title: "Could not update task status",
          description: errData.error ?? "Status change failed and was reverted.",
        });
        return;
      }

      router.refresh();
    } catch {
      scheduleTaskStatusMove(task.id, prevStatus, prevReason);
      toast({
        type: "error",
        title: "Connection error",
        description: "Could not reach the server. Status change was reverted.",
      });
    }
  }

  // Quick new task form state
  const [showNewTaskForm, setShowNewTaskForm] = useState(initialOpenNew);
  const [newTitle, setNewTitle] = useState("");
  const [newMilestoneId, setNewMilestoneId] = useState(
    initialMilestoneId || milestones[0]?.id || ""
  );
  const [newPriority, setNewPriority] = useState<"low" | "medium" | "high" | "urgent">("medium");
  const [newDueDate, setNewDueDate] = useState("");
  const [assignToMe, setAssignToMe] = useState(true);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (initialOpenNew) {
      setShowNewTaskForm(true);
    }
  }, [initialOpenNew]);

  const highlightedRef = useRef<HTMLDivElement>(null);
  const filterTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setTasks(initialTasks);
  }, [initialTasks]);

  // Open detail modal whenever highlightedTaskId changes via navigation
  useEffect(() => {
    if (highlightedTaskId) {
      setEditingTaskId(highlightedTaskId);
      const target = initialTasks.find((t) => t.id === highlightedTaskId);
      if (target && !target.assignees?.some((a) => a.userId === currentUserId)) {
        setScope("all");
      }
    }
  }, [highlightedTaskId, initialTasks, currentUserId]);

  useEffect(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    setTodayStartMs(now.getTime());
  }, []);

  useEffect(() => {
    if (highlightedTaskId && highlightedRef.current) {
      highlightedRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightedTaskId, scope]);

  function handleFilterTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % FILTER_TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + FILTER_TABS.length) % FILTER_TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = FILTER_TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      setActiveFilter(FILTER_TABS[nextIdx].key);
      const nextBtn = filterTabRefs.current[nextIdx];
      nextBtn?.focus();
      nextBtn?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  function isTaskOverdue(task: TaskData): boolean {
    if (!task.dueDate || task.status === "done" || todayStartMs === null) return false;
    const due = new Date(task.dueDate);
    if (isNaN(due.getTime())) return false;
    const dueDayStart = new Date(
      due.getUTCFullYear(),
      due.getUTCMonth(),
      due.getUTCDate()
    ).getTime();
    return dueDayStart < todayStartMs;
  }

  const uniqueGoals = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of milestones) {
      if (!map.has(m.goalId)) map.set(m.goalId, m.goalTitle);
    }
    for (const t of tasks) {
      if (!map.has(t.milestone.goal.id)) map.set(t.milestone.goal.id, t.milestone.goal.title);
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [milestones, tasks]);

  // Scope filter: My Tasks vs All Workspace Tasks
  const scopedTasks = useMemo(() => {
    if (scope === "all") return tasks;
    return tasks.filter((t) => t.assignees?.some((a) => a.userId === currentUserId));
  }, [tasks, scope, currentUserId]);

  // Accurate client-side active/done counters reflecting the selected scope
  const activeCount = useMemo(
    () => scopedTasks.filter((t) => t.status !== "done").length,
    [scopedTasks]
  );
  const doneCount = useMemo(
    () => scopedTasks.filter((t) => t.status === "done").length,
    [scopedTasks]
  );

  // Search + filters + sort
  const searchedAndPrioritized = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTasks
      .filter((t) => {
        if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
        if (milestoneFilter.startsWith("goal:")) {
          const gid = milestoneFilter.slice(5);
          if (t.milestone.goal.id !== gid) return false;
        } else if (milestoneFilter.startsWith("ms:")) {
          const mid = milestoneFilter.slice(3);
          if (t.milestone.id !== mid) return false;
        }
        if (assigneeFilter === "unassigned") {
          if (t.assignees && t.assignees.length > 0) return false;
        } else if (assigneeFilter !== "all") {
          if (!t.assignees?.some((a) => a.userId === assigneeFilter)) return false;
        }
        if (overdueOnly && !isTaskOverdue(t)) return false;
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          (t.description ?? "").toLowerCase().includes(q) ||
          t.milestone.title.toLowerCase().includes(q) ||
          t.milestone.goal.title.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === "due_asc") {
          const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
          const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
          return aDue - bDue;
        }
        if (sortBy === "due_desc") {
          const aDue = a.dueDate ? new Date(a.dueDate).getTime() : -Infinity;
          const bDue = b.dueDate ? new Date(b.dueDate).getTime() : -Infinity;
          return bDue - aDue;
        }
        if (sortBy === "title_asc") {
          return a.title.localeCompare(b.title);
        }
        if (sortBy === "status") {
          const sDiff = (STATUS_WEIGHT[a.status] ?? 9) - (STATUS_WEIGHT[b.status] ?? 9);
          if (sDiff !== 0) return sDiff;
        }
        const wDiff = (PRIORITY_WEIGHT[b.priority] ?? 2) - (PRIORITY_WEIGHT[a.priority] ?? 2);
        if (wDiff !== 0) return wDiff;
        const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
        const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
        return aDue - bDue;
      });
  }, [scopedTasks, searchQuery, priorityFilter, milestoneFilter, assigneeFilter, overdueOnly, sortBy, todayStartMs]);

  const counts = useMemo(
    () =>
      searchedAndPrioritized.reduce<Record<string, number>>((acc, t) => {
        acc[t.status] = (acc[t.status] ?? 0) + 1;
        return acc;
      }, {}),
    [searchedAndPrioritized]
  );

  const filtered = useMemo(
    () =>
      activeFilter === "all"
        ? searchedAndPrioritized
        : searchedAndPrioritized.filter((t) => t.status === activeFilter),
    [searchedAndPrioritized, activeFilter]
  );

  const grouped = useMemo(
    () =>
      STATUS_ORDER.reduce<Record<TaskStatus, TaskData[]>>(
        (acc, s) => {
          acc[s] = filtered.filter((t) => t.status === s);
          return acc;
        },
        { in_progress: [], blocked: [], in_review: [], todo: [], done: [] }
      ),
    [filtered]
  );

  const myTaskCount = useMemo(
    () => tasks.filter((t) => t.assignees?.some((a) => a.userId === currentUserId)).length,
    [tasks, currentUserId]
  );

  const activeEditingTask = useMemo(
    () => (editingTaskId ? tasks.find((t) => t.id === editingTaskId) ?? null : null),
    [editingTaskId, tasks]
  );

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    const targetMilestoneId = newMilestoneId || milestones[0]?.id;
    if (!title || !targetMilestoneId || creating) return;

    setCreating(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          milestoneId: targetMilestoneId,
          title,
          priority: newPriority,
          dueDate: newDueDate ? new Date(`${newDueDate}T00:00:00.000Z`).toISOString() : undefined,
          assignees: assignToMe ? [{ userId: currentUserId, role: "owner" }] : undefined,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        toast({
          type: "error",
          title: "Could not create task",
          description: errData.error ?? "Failed to create task. Please try again.",
        });
        return;
      }

      const data = await res.json();
      const msMeta = milestones.find((m) => m.id === targetMilestoneId);
      const created: TaskData = {
        id: data.task.id,
        title: data.task.title,
        description: data.task.description ?? null,
        status: data.task.status ?? "todo",
        priority: data.task.priority ?? newPriority,
        storyPoints: data.task.storyPoints ?? null,
        dueDate: data.task.dueDate ?? null,
        blockedReason: null,
        assignees: data.task.assignees ?? (assignToMe ? [{ userId: currentUserId, role: "owner" }] : []),
        milestone: {
          id: targetMilestoneId,
          title: msMeta?.title ?? "Milestone",
          goal: {
            id: msMeta?.goalId ?? "",
            title: msMeta?.goalTitle ?? "Goal",
          },
        },
      };

      setTasks((prev) => [created, ...prev]);
      setNewTitle("");
      setNewDueDate("");
      setNewPriority("medium");
      setShowNewTaskForm(false);
      if (!assignToMe && scope === "my") {
        setScope("all");
      }
      toast({
        type: "success",
        title: "Task created",
        description: `Added “${created.title}”.`,
      });
      router.refresh();
    } catch {
      toast({
        type: "error",
        title: "Connection error",
        description: "Could not create task. Check your network and try again.",
      });
    } finally {
      setCreating(false);
    }
  }

  function toggleTaskSelection(taskId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }

  async function handleBulkStatusChange(nextStatus: TaskStatus) {
    if (selectedIds.size === 0 || bulkUpdating) return;
    const ids = Array.from(selectedIds);
    setBulkUpdating(true);
    try {
      await Promise.all(
        ids.map((id) =>
          fetch(`/api/tasks/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: nextStatus }),
          })
        )
      );
      setTasks((prev) =>
        prev.map((t) =>
          selectedIds.has(t.id)
            ? { ...t, status: nextStatus, blockedReason: nextStatus === "blocked" ? t.blockedReason : null }
            : t
        )
      );
      setSelectedIds(new Set());
      toast({
        type: "success",
        title: "Tasks updated",
        description: `Updated ${ids.length} task${ids.length === 1 ? "" : "s"} to ${STATUS_META[nextStatus].label}.`,
      });
      router.refresh();
    } catch {
      toast({
        type: "error",
        title: "Bulk update failed",
        description: "Some tasks could not be updated.",
      });
    } finally {
      setBulkUpdating(false);
    }
  }

  function resetAllFilters() {
    setActiveFilter("all");
    setPriorityFilter("all");
    setMilestoneFilter("all");
    setAssigneeFilter("all");
    setOverdueOnly(false);
    setSearchQuery("");
  }

  const hasActiveFilters =
    activeFilter !== "all" ||
    priorityFilter !== "all" ||
    milestoneFilter !== "all" ||
    assigneeFilter !== "all" ||
    overdueOnly ||
    searchQuery.trim() !== "";

  return (
    <div className="space-y-6">
      {/* Header with scope-synced active & done counters */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">
            {scope === "my" ? "My Tasks" : "Workspace Tasks"}
          </h1>
          <p className="text-slate text-sm mt-1">
            Click any task to inspect or edit details, assignees, due dates, and blockers
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <span className="bg-blue-faint text-blue font-semibold px-3 py-1 rounded-full text-xs">
            {activeCount} active
          </span>
          <span className="bg-green-50 text-success font-semibold px-3 py-1 rounded-full text-xs">
            {doneCount} done
          </span>
          <Link
            href={`/workspace/${workspaceId}/board`}
            className="inline-flex items-center gap-1.5 border border-border bg-white text-ink rounded-xl px-3 py-1.5 text-xs font-semibold hover:bg-offwhite transition-colors"
          >
            <LayoutGrid size={13} aria-hidden="true" />
            Open Board
          </Link>
        </div>
      </div>

      {/* Truncation notice when hitting 200-task query limit */}
      {truncated && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center justify-between gap-3">
          <span>
            Showing the first 200 tasks in this workspace. Use the search bar or view a specific Goal to inspect older tasks.
          </span>
        </div>
      )}

      {/* Controls Row: Scope toggle, Search, Filters, Sort, New Task */}
      <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* My Tasks / All Tasks segmented toggle */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-border">
            <button
              type="button"
              aria-pressed={scope === "my"}
              onClick={() => setScope("my")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                scope === "my"
                  ? "bg-white text-ink shadow-xs"
                  : "text-slate hover:text-ink"
              }`}
            >
              My Tasks ({myTaskCount})
            </button>
            <button
              type="button"
              aria-pressed={scope === "all"}
              onClick={() => setScope("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                scope === "all"
                  ? "bg-white text-ink shadow-xs"
                  : "text-slate hover:text-ink"
              }`}
            >
              All Workspace ({tasks.length})
            </button>
          </div>

          {/* Search input */}
          <div className="relative flex-1 sm:flex-initial sm:w-56 min-w-[170px]">
            <Search
              size={14}
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks, goals…"
              aria-label="Search tasks"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="w-full pl-8 pr-7 py-2 text-xs bg-white border border-border rounded-xl text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue/30"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Priority filter */}
          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="text-xs bg-white border border-border rounded-xl px-2.5 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-blue/30 cursor-pointer"
          >
            <option value="all">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          {/* Goal / Milestone filter */}
          {(uniqueGoals.length > 0 || milestones.length > 0) && (
            <select
              aria-label="Filter by goal or milestone"
              value={milestoneFilter}
              onChange={(e) => setMilestoneFilter(e.target.value)}
              className="text-xs bg-white border border-border rounded-xl px-2.5 py-2 text-ink max-w-[190px] focus:outline-none focus:ring-2 focus:ring-blue/30 cursor-pointer"
            >
              <option value="all">All goals &amp; milestones</option>
              {uniqueGoals.length > 0 && (
                <optgroup label="Goals">
                  {uniqueGoals.map((g) => (
                    <option key={`goal:${g.id}`} value={`goal:${g.id}`}>
                      Goal: {g.title}
                    </option>
                  ))}
                </optgroup>
              )}
              {milestones.length > 0 && (
                <optgroup label="Milestones">
                  {milestones.map((m) => (
                    <option key={`ms:${m.id}`} value={`ms:${m.id}`}>
                      {m.goalTitle} → {m.title}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          )}

          {/* Assignee filter */}
          {members.length > 0 && (
            <select
              aria-label="Filter by assignee"
              value={assigneeFilter}
              onChange={(e) => {
                const val = e.target.value;
                setAssigneeFilter(val);
                if (val !== "all" && val !== currentUserId && scope === "my") {
                  setScope("all");
                }
              }}
              className="text-xs bg-white border border-border rounded-xl px-2.5 py-2 text-ink max-w-[165px] focus:outline-none focus:ring-2 focus:ring-blue/30 cursor-pointer"
            >
              <option value="all">All assignees</option>
              <option value="unassigned">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name || m.email}
                </option>
              ))}
            </select>
          )}

          {/* Overdue quick filter */}
          <button
            type="button"
            aria-pressed={overdueOnly}
            onClick={() => setOverdueOnly((v) => !v)}
            className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-2 rounded-xl border transition-colors cursor-pointer ${
              overdueOnly
                ? "bg-red-50 text-danger border-red-200"
                : "bg-white text-slate border-border hover:border-red-200 hover:text-danger"
            }`}
          >
            <AlertTriangle size={12} aria-hidden="true" />
            Overdue
          </button>

          {/* Sort */}
          <div className="inline-flex items-center gap-1 bg-white border border-border rounded-xl px-2.5 py-1.5">
            <ArrowUpDown size={12} className="text-muted shrink-0" aria-hidden="true" />
            <select
              aria-label="Sort tasks"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="text-xs bg-transparent text-ink focus:outline-none cursor-pointer"
            >
              <option value="priority_due">Sort: Priority &amp; Due</option>
              <option value="due_asc">Sort: Earliest Due</option>
              <option value="due_desc">Sort: Latest Due</option>
              <option value="status">Sort: Status</option>
              <option value="title_asc">Sort: Title (A–Z)</option>
            </select>
          </div>
        </div>

        {/* New Task trigger */}
        <div className="flex items-center gap-2 shrink-0">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="text-xs text-slate hover:text-blue font-medium px-2 py-1.5 cursor-pointer"
            >
              Clear filters
            </button>
          )}
          {milestones.length > 0 ? (
            <button
              type="button"
              onClick={() => setShowNewTaskForm((v) => !v)}
              className="inline-flex items-center gap-1.5 bg-blue text-white text-xs font-semibold px-3.5 py-2 rounded-xl hover:bg-blue-mid transition-colors cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              New Task
            </button>
          ) : (
            <Link
              href={`/workspace/${workspaceId}/goals?new=1`}
              className="inline-flex items-center gap-1.5 border border-blue/30 bg-blue-faint text-blue text-xs font-semibold px-3.5 py-2 rounded-xl hover:bg-blue hover:text-white transition-colors"
            >
              <Plus size={14} aria-hidden="true" />
              Create Goal &amp; Milestone
            </Link>
          )}
        </div>
      </div>

      {/* Bulk actions bar */}
      {selectedIds.size > 0 && (
        <div
          role="region"
          aria-label="Bulk task actions"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-light bg-blue-faint px-4 py-2.5 text-xs"
        >
          <span className="font-semibold text-blue">
            {selectedIds.size} task{selectedIds.size === 1 ? "" : "s"} selected
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["todo", "in_progress", "in_review", "done"] as TaskStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                disabled={bulkUpdating}
                onClick={() => void handleBulkStatusChange(st)}
                className="rounded-lg border border-border bg-white px-2.5 py-1 font-semibold text-ink hover:border-blue hover:text-blue disabled:opacity-50 transition-colors cursor-pointer"
              >
                Mark {STATUS_META[st].label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2 py-1 text-slate hover:text-ink cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Helpful CTA when trying to create a task with zero milestones */}
      {showNewTaskForm && milestones.length === 0 && (
        <div className="bg-white rounded-2xl border border-blue/30 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate">Create a Milestone First</h2>
            <p className="text-xs text-slate mt-1">
              Tasks belong to a milestone. Add a goal and milestone to start creating tasks in this workspace.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href={`/workspace/${workspaceId}/goals?new=1`}
              className="inline-flex items-center gap-1.5 bg-blue text-white text-xs font-semibold px-3.5 py-2 rounded-xl hover:bg-blue-mid transition-colors"
            >
              <Plus size={13} aria-hidden="true" />
              New Goal
            </Link>
            <Link
              href={`/workspace/${workspaceId}/roadmap?new=1`}
              className="inline-flex items-center gap-1.5 border border-border bg-white text-ink text-xs font-semibold px-3 py-2 rounded-xl hover:bg-offwhite transition-colors"
            >
              New Milestone
            </Link>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setShowNewTaskForm(false)}
              className="text-muted hover:text-ink p-1 rounded-lg cursor-pointer"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Inline Quick New Task Form */}
      {showNewTaskForm && milestones.length > 0 && (
        <form
          onSubmit={handleCreateTask}
          className="bg-white rounded-2xl border border-blue/30 shadow-sm p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate">New Task</h2>
            <button
              type="button"
              aria-label="Close new task form"
              onClick={() => setShowNewTaskForm(false)}
              className="text-muted hover:text-ink p-1 rounded-lg cursor-pointer"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Task title…"
              required
              autoFocus
              className="sm:col-span-2 text-sm border border-border rounded-xl px-3 py-2 text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue/30"
            />
            <select
              aria-label="Milestone"
              value={newMilestoneId || milestones[0]?.id || ""}
              onChange={(e) => setNewMilestoneId(e.target.value)}
              className="text-xs border border-border rounded-xl px-3 py-2 bg-white text-ink focus:outline-none focus:ring-2 focus:ring-blue/30"
            >
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.goalTitle} → {m.title}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <select
                aria-label="Priority"
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as "low" | "medium" | "high" | "urgent")}
                className="flex-1 text-xs border border-border rounded-xl px-2.5 py-2 bg-white text-ink focus:outline-none focus:ring-2 focus:ring-blue/30"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
              <input
                type="date"
                aria-label="Due date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="flex-1 text-xs border border-border rounded-xl px-2.5 py-2 bg-white text-ink focus:outline-none focus:ring-2 focus:ring-blue/30"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate cursor-pointer">
              <input
                type="checkbox"
                checked={assignToMe}
                onChange={(e) => setAssignToMe(e.target.checked)}
                className="rounded border-border text-blue focus:ring-blue/30"
              />
              Assign to me
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNewTaskForm(false)}
                className="text-xs px-3 py-1.5 rounded-xl border border-border text-slate hover:bg-offwhite transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !newTitle.trim()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-1.5 rounded-xl bg-blue text-white hover:bg-blue-mid disabled:opacity-50 transition-colors cursor-pointer"
              >
                {creating && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
                {creating ? "Creating…" : "Create Task"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Status Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter tasks by status"
        className="tablist-scroller flex items-center gap-1.5"
      >
        {FILTER_TABS.map(({ key, label }, idx) => {
          const count = key === "all" ? searchedAndPrioritized.length : (counts[key] ?? 0);
          const isActive = activeFilter === key;

          return (
            <button
              key={key}
              id={`tasks-tab-${key}`}
              ref={(el) => { filterTabRefs.current[idx] = el; }}
              type="button"
              role="tab"
              data-pill-tab=""
              aria-selected={isActive}
              aria-controls="tasks-tabpanel"
              tabIndex={isActive ? 0 : -1}
              onClick={() => {
                setActiveFilter(key);
                filterTabRefs.current[idx]?.scrollIntoView({ block: "nearest", inline: "nearest" });
              }}
              onKeyDown={(e) => handleFilterTabKeyDown(e, idx)}
              className={`relative inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border whitespace-nowrap transition-colors cursor-pointer
                ${
                  isActive
                    ? "text-white border-transparent"
                    : "bg-white text-slate border-border hover:border-blue/40 hover:text-ink"
                }`}
            >
              {isActive && (
                <motion.span
                  layoutId="tasks-filter-active-pill"
                  transition={MOTION_SPRING.snappy}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-blue shadow-sm"
                />
              )}
              <span className="relative z-10">{label}</span>
              <span
                className={`relative z-10 text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center
                  ${isActive ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"}`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tasks Tabpanel */}
      <div id="tasks-tabpanel" role="tabpanel" aria-labelledby={`tasks-tab-${activeFilter}`}>
        {filtered.length === 0 ? (
          <motion.div
            key={`empty-${activeFilter}-${scope}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: MOTION_DURATION.base, ease: MOTION_EASE.out }}
            className="bg-white rounded-2xl border border-border p-10 text-center"
          >
            <ListTodo size={36} className="text-muted mx-auto mb-3" aria-hidden="true" />
            <h3 className="font-semibold text-ink text-sm">
              {hasActiveFilters
                ? "No tasks match your current filters"
                : scope === "my"
                ? "No tasks assigned to you"
                : "No tasks in this workspace yet"}
            </h3>
            <p className="text-xs text-slate mt-1 mb-5">
              {hasActiveFilters
                ? "Try clearing your search, priority, assignee, or status filter."
                : scope === "my" && tasks.length > 0
                ? `There are ${tasks.length} task${tasks.length === 1 ? "" : "s"} across the workspace.`
                : "Create a task above or add milestones on the board to get started."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1.5 bg-blue text-white rounded-xl px-4 py-2 text-xs font-semibold hover:bg-blue-mid transition-colors cursor-pointer"
                >
                  Show all tasks
                </button>
              )}
              {scope === "my" && tasks.length > 0 && !hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className="inline-flex items-center gap-1.5 bg-blue text-white rounded-xl px-4 py-2 text-xs font-semibold hover:bg-blue-mid transition-colors cursor-pointer"
                >
                  View all workspace tasks
                </button>
              )}
              <Link
                href={`/workspace/${workspaceId}/board`}
                className="inline-flex items-center gap-1.5 border border-border bg-white text-ink rounded-xl px-4 py-2 text-xs font-semibold hover:bg-offwhite transition-colors"
              >
                <LayoutGrid size={13} aria-hidden="true" />
                Open Board
              </Link>
            </div>
          </motion.div>
        ) : (
          <LayoutGroup id="tasks-status-groups">
            <div key={`list-${activeFilter}-${scope}`} className="space-y-6">
              {STATUS_ORDER.map((status, groupIdx) => {
                const group = grouped[status];
                if (group.length === 0) return null;
                const meta = STATUS_META[status];
                const priorCount = STATUS_ORDER.slice(0, groupIdx).reduce(
                  (sum, prevStatus) => sum + grouped[prevStatus].length,
                  0
                );

                return (
                  <motion.section
                    key={status}
                    layout="position"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      opacity: {
                        duration: MOTION_DURATION.base,
                        delay: Math.min(groupIdx, 4) * 0.04,
                        ease: MOTION_EASE.out,
                      },
                      y: {
                        duration: MOTION_DURATION.base,
                        delay: Math.min(groupIdx, 4) * 0.04,
                        ease: MOTION_EASE.out,
                      },
                      layout: MOTION_SPRING.gentle,
                    }}
                  >
                    <div className="flex items-center gap-2 mb-3">
                      {meta.icon}
                      <h2 className="text-sm font-semibold text-ink">{meta.label}</h2>
                      <span className="text-xs text-muted">({group.length})</span>
                    </div>

                    <div className="space-y-2">
                      <AnimatePresence mode="popLayout" initial={false}>
                        {group.map((task, idx) => {
                          const staggerIndex = priorCount + idx;
                          const pm = PRIORITY_META[task.priority] ?? PRIORITY_META.medium;
                          const isHighlighted = highlightedTaskId === task.id;
                          const isSelected = selectedIds.has(task.id);
                          const isVisuallyDone =
                            task.status === "done" || pendingDoneIds.has(task.id);

                          let dueState: "overdue" | "today" | "upcoming" = "upcoming";
                          if (task.dueDate && task.status !== "done" && todayStartMs !== null) {
                            const due = new Date(task.dueDate);
                            if (!isNaN(due.getTime())) {
                              const dueDayStart = new Date(
                                due.getUTCFullYear(),
                                due.getUTCMonth(),
                                due.getUTCDate()
                              ).getTime();
                              if (dueDayStart < todayStartMs) {
                                dueState = "overdue";
                              } else if (dueDayStart === todayStartMs) {
                                dueState = "today";
                              }
                            }
                          }

                          // Assigner attribution for current user (or first assigner)
                          const myAssignment = task.assignees?.find((a) => a.userId === currentUserId);
                          const assignerName =
                            myAssignment?.assignedBy?.name ??
                            task.assignees?.find((a) => a.assignedBy?.name)?.assignedBy?.name ??
                            null;

                          return (
                            <motion.div
                              key={task.id}
                              layout
                              layoutId={`task-card-${task.id}`}
                              initial={{ opacity: 0, y: 12 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{
                                opacity: 0,
                                scale: 0.96,
                                y: -6,
                                transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.exit },
                              }}
                              transition={{
                                opacity: {
                                  duration: MOTION_DURATION.base,
                                  delay: Math.min(staggerIndex, 14) * 0.035,
                                  ease: MOTION_EASE.out,
                                },
                                y: {
                                  duration: 0.28,
                                  delay: Math.min(staggerIndex, 14) * 0.035,
                                  ease: MOTION_EASE.out,
                                },
                                layout: MOTION_SPRING.gentle,
                              }}
                              ref={isHighlighted ? highlightedRef : undefined}
                              onClick={(e) => {
                                const target = e.target as HTMLElement;
                                if (target.closest("button, a, input, select, [role='listbox'], [role='menu']")) {
                                  return;
                                }
                                setEditingTaskId(task.id);
                              }}
                              className={`bg-white rounded-2xl border px-4 sm:px-5 py-4 flex items-start gap-3 transition-colors cursor-pointer ${
                                isHighlighted
                                  ? "border-blue ring-2 ring-blue/25 bg-blue-faint/20"
                                  : isSelected
                                  ? "border-blue bg-blue-faint/10"
                                  : "border-border hover:border-blue/35"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleTaskSelection(task.id)}
                                aria-label={`Select ${task.title}`}
                                className="mt-1 rounded border-border text-blue focus:ring-blue/30 cursor-pointer shrink-0"
                              />

                              {/* Spring Checkmark Quick-Complete Toggle */}
                              <motion.button
                                type="button"
                                onClick={() => void handleQuickToggleComplete(task)}
                                aria-label={
                                  isVisuallyDone
                                    ? `Mark "${task.title}" as incomplete`
                                    : `Mark "${task.title}" as complete`
                                }
                                aria-pressed={isVisuallyDone}
                                whileTap={{ scale: 0.86 }}
                                animate={
                                  isVisuallyDone
                                    ? { scale: [0.85, 1.15, 1] }
                                    : { scale: 1 }
                                }
                                transition={MOTION_SPRING.snappy}
                                className={`relative mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                  isVisuallyDone
                                    ? "bg-emerald-500 border-emerald-500 text-white shadow-xs"
                                    : "bg-white border-slate-300 hover:border-emerald-500 text-transparent"
                                }`}
                              >
                                <AnimatePresence>
                                  {isVisuallyDone && (
                                    <motion.span
                                      key="pulse"
                                      initial={{ scale: 0.7, opacity: 0.6 }}
                                      animate={{ scale: 1.55, opacity: 0 }}
                                      exit={{ opacity: 0 }}
                                      transition={{ duration: 0.36, ease: MOTION_EASE.out }}
                                      aria-hidden="true"
                                      className="absolute inset-0 rounded-full border-2 border-emerald-400 pointer-events-none"
                                    />
                                  )}
                                </AnimatePresence>
                                <svg
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth={3}
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  className="w-3 h-3"
                                  aria-hidden="true"
                                >
                                  <motion.path
                                    d="M5 12.5l4.2 4.2L19 7"
                                    initial={false}
                                    animate={{
                                      pathLength: isVisuallyDone ? 1 : 0,
                                      opacity: isVisuallyDone ? 1 : 0,
                                    }}
                                    transition={MOTION_SPRING.snappy}
                                  />
                                </svg>
                              </motion.button>

                              <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-3">
                                  <button
                                    type="button"
                                    onClick={() => setEditingTaskId(task.id)}
                                    className={`text-left text-sm font-medium leading-snug hover:text-blue transition-colors group inline-flex items-center gap-1.5 cursor-pointer ${
                                      isVisuallyDone ? "text-muted" : "text-ink"
                                    }`}
                                  >
                                    <span className="relative inline-block">
                                      <span>{task.title}</span>
                                      <motion.span
                                        aria-hidden="true"
                                        initial={false}
                                        animate={{ scaleX: isVisuallyDone ? 1 : 0 }}
                                        transition={{
                                          duration: 0.24,
                                          ease: MOTION_EASE.out,
                                        }}
                                        style={{ transformOrigin: "left center" }}
                                        className="absolute left-0 right-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-muted/85 rounded-full pointer-events-none"
                                      />
                                    </span>
                                    <Pencil
                                      size={11}
                                      aria-hidden="true"
                                      className="text-muted opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                                    />
                                  </button>
                                  <div className={`flex items-center gap-1 text-xs shrink-0 ${pm.color}`}>
                                    {pm.icon}
                                    <span className="hidden sm:inline">{pm.label}</span>
                                  </div>
                                </div>

                                {task.description && (
                                  <p className="mt-1 text-xs text-slate line-clamp-1">
                                    {task.description}
                                  </p>
                                )}

                                {/* Blocked reason */}
                                {task.status === "blocked" && task.blockedReason && (
                                  <div className="mt-2 flex items-start gap-1.5 bg-red-50 border border-red-100 rounded-lg px-3 py-2 text-xs text-danger">
                                    <AlertTriangle size={11} className="mt-0.5 shrink-0" aria-hidden="true" />
                                    <span className="leading-relaxed">{task.blockedReason}</span>
                                  </div>
                                )}

                                <div className="flex items-center gap-2.5 mt-2.5 flex-wrap text-xs text-muted">
                                  <TaskStatusDropdown
                                    taskId={task.id}
                                    initialStatus={task.status as TaskStatus}
                                    initialBlockedReason={task.blockedReason}
                                    onStatusUpdated={(nextStatus, nextBlockedReason) => {
                                      scheduleTaskStatusMove(task.id, nextStatus, nextBlockedReason);
                                    }}
                                  />

                              <Link
                                href={`/workspace/${workspaceId}/goals/${task.milestone.goal.id}`}
                                className="flex items-center gap-1 hover:text-blue transition-colors"
                              >
                                <span className="truncate max-w-[140px]">
                                  {task.milestone.goal.title}
                                </span>
                                <ChevronRight size={10} aria-hidden="true" />
                                <span className="truncate max-w-[120px]">
                                  {task.milestone.title}
                                </span>
                              </Link>

                              {/* Assignee avatars */}
                              {task.assignees && task.assignees.length > 0 && (
                                <div className="inline-flex items-center gap-1.5 bg-offwhite border border-border px-2 py-0.5 rounded-full">
                                  <div className="flex -space-x-1">
                                    {task.assignees.slice(0, 3).map((a) => {
                                      const memberMeta = members.find((m) => m.id === a.userId);
                                      const name = a.user?.name || memberMeta?.name || "Member";
                                      const img = a.user?.image ?? memberMeta?.image;
                                      return img ? (
                                        <Image
                                          key={a.userId}
                                          src={img}
                                          alt={name}
                                          title={name}
                                          width={16}
                                          height={16}
                                          className="w-4 h-4 rounded-full object-cover ring-1 ring-white"
                                        />
                                      ) : (
                                        <span
                                          key={a.userId}
                                          title={name}
                                          className="w-4 h-4 rounded-full bg-blue-light text-blue text-[9px] font-bold flex items-center justify-center uppercase ring-1 ring-white"
                                        >
                                          {(name[0] ?? "?").toUpperCase()}
                                        </span>
                                      );
                                    })}
                                  </div>
                                  <span className="text-[11px] text-slate truncate max-w-[100px]">
                                    {task.assignees.length === 1
                                      ? (task.assignees[0].user?.name ||
                                          members.find((m) => m.id === task.assignees?.[0].userId)?.name ||
                                          "1 assignee")
                                      : `${task.assignees.length} assignees`}
                                  </span>
                                </div>
                              )}

                              {/* Assigner provenance (Item 1) */}
                              {assignerName && (
                                <span className="text-[11px] text-muted">
                                  Assigned by <strong className="font-medium text-slate">{assignerName}</strong>
                                </span>
                              )}

                              {task.storyPoints != null && (
                                <span className="bg-offwhite border border-border px-2 py-0.5 rounded-full">
                                  {task.storyPoints} pts
                                </span>
                              )}

                              {task.dueDate && (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] ${
                                    dueState === "overdue"
                                      ? "bg-red-50 text-danger border-red-200 font-semibold"
                                      : dueState === "today"
                                      ? "bg-amber-50 text-amber-700 border-amber-200 font-semibold"
                                      : "bg-offwhite border-border text-slate"
                                  }`}
                                >
                                  <Calendar
                                    size={10}
                                    aria-hidden="true"
                                    className={
                                      dueState === "overdue"
                                        ? "text-danger"
                                        : dueState === "today"
                                        ? "text-amber-600"
                                        : "text-muted"
                                    }
                                  />
                                  {dueState === "overdue"
                                    ? `Overdue · ${formatDeterministicDate(task.dueDate)}`
                                    : dueState === "today"
                                    ? "Due today"
                                    : `Due ${formatDeterministicDate(task.dueDate)}`}
                                </span>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                      </AnimatePresence>
                    </div>
                  </motion.section>
                );
              })}
            </div>
          </LayoutGroup>
        )}
      </div>

      {/* Task Detail / Edit Modal */}
      <TaskDetailModal
        task={activeEditingTask as EditableTask | null}
        milestones={milestones}
        members={members}
        canDelete={canDelete}
        onClose={() => setEditingTaskId(null)}
        onSaved={(updated) => {
          setTasks((prev) =>
            prev.map((t) => (t.id === updated.id ? (updated as TaskData) : t))
          );
          router.refresh();
        }}
        onDeleted={(deletedId) => {
          setTasks((prev) => prev.filter((t) => t.id !== deletedId));
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(deletedId);
            return next;
          });
          router.refresh();
        }}
      />
    </div>
  );
}

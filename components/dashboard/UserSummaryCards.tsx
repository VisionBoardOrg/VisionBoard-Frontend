"use client";

import Link from "next/link";
import { CheckCircle2, Briefcase, ListTodo, ArrowUpRight } from "lucide-react";

interface UserSummaryCardsProps {
  workspaceCount: number;
  assignedTaskCount: number;
  activeAssignedCount?: number;
  completionRate: number;
  tasksHref?: string;
  completedTasksHref?: string;
}

export function UserSummaryCards({
  workspaceCount,
  assignedTaskCount,
  activeAssignedCount,
  completionRate,
  tasksHref = "#assigned-tasks",
  completedTasksHref = "#assigned-tasks",
}: UserSummaryCardsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      {/* Workspace count — clickable */}
      <Link
        href="/workspaces"
        className="group bg-white rounded-2xl border border-border p-5 hover:border-blue/40 hover:shadow-sm transition-all flex flex-col justify-between"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
            <Briefcase size={18} aria-hidden="true" />
          </div>
          <ArrowUpRight
            size={15}
            className="text-muted group-hover:text-blue transition-colors"
            aria-hidden="true"
          />
        </div>
        <div>
          <div className="text-2xl font-bold text-ink group-hover:text-blue transition-colors">
            {workspaceCount}
          </div>
          <div className="text-xs text-muted mt-0.5">
            Workspace{workspaceCount !== 1 ? "s" : ""} · Manage all
          </div>
        </div>
      </Link>

      {/* Assigned tasks — clickable */}
      <Link
        href={tasksHref}
        className="group bg-white rounded-2xl border border-border p-5 hover:border-blue/40 hover:shadow-sm transition-all flex flex-col justify-between"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <ListTodo size={18} aria-hidden="true" />
          </div>
          <ArrowUpRight
            size={15}
            className="text-muted group-hover:text-blue transition-colors"
            aria-hidden="true"
          />
        </div>
        <div>
          <div className="text-2xl font-bold text-ink group-hover:text-blue transition-colors">
            {assignedTaskCount}
          </div>
          <div className="text-xs text-muted mt-0.5">
            Assigned Tasks
            {typeof activeAssignedCount === "number"
              ? ` (${activeAssignedCount} open)`
              : ""}
          </div>
        </div>
      </Link>

      {/* Completion rate — clickable */}
      <Link
        href={completedTasksHref}
        className="group bg-white rounded-2xl border border-border p-5 hover:border-blue/40 hover:shadow-sm transition-all flex flex-col justify-between"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 size={18} aria-hidden="true" />
          </div>
          <ArrowUpRight
            size={15}
            className="text-muted group-hover:text-blue transition-colors"
            aria-hidden="true"
          />
        </div>
        <div>
          <div className="text-2xl font-bold text-ink group-hover:text-blue transition-colors">
            {completionRate.toFixed(1)}%
          </div>
          <div className="text-xs text-muted mt-0.5">Task Completion</div>
          <progress
            aria-label="Task completion rate"
            value={Math.min(100, Math.round(completionRate))}
            max={100}
            style={{ "--progress-bar-fill": "#10b981" } as React.CSSProperties}
            className="styled-progress mt-2 h-1.5 w-full block"
          />
        </div>
      </Link>
    </div>
  );
}

"use client";

import { useState } from "react";
import { Sparkles, Wrench, Zap } from "lucide-react";
import type { ChangelogCategory, ChangelogEntry } from "@/lib/changelog";

type FilterValue = "all" | ChangelogCategory;

const FILTER_OPTIONS: { value: FilterValue; label: string }[] = [
  { value: "all", label: "All updates" },
  { value: "new", label: "New" },
  { value: "improved", label: "Improved" },
  { value: "fixed", label: "Fixed" },
];

const CATEGORY_META: Record<
  ChangelogCategory,
  { label: string; className: string; Icon: typeof Sparkles }
> = {
  new: {
    label: "New",
    className: "bg-blue-faint text-blue border-blue-light",
    Icon: Sparkles,
  },
  improved: {
    label: "Improved",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Icon: Zap,
  },
  fixed: {
    label: "Fixed",
    className: "bg-amber-50 text-amber-800 border-amber-200",
    Icon: Wrench,
  },
};

interface ChangelogClientProps {
  entries: ChangelogEntry[];
}

export default function ChangelogClient({ entries }: ChangelogClientProps) {
  const [filter, setFilter] = useState<FilterValue>("all");

  const filteredEntries = entries
    .map((entry) => ({
      ...entry,
      items:
        filter === "all"
          ? entry.items
          : entry.items.filter((item) => item.category === filter),
    }))
    .filter((entry) => entry.items.length > 0);

  return (
    <div className="space-y-10">
      {/* Filter Pills */}
      <div
        role="group"
        aria-label="Filter changelog updates"
        className="flex flex-wrap items-center justify-center gap-2"
      >
        {FILTER_OPTIONS.map((option) => {
          const isActive = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isActive}
              onClick={() => setFilter(option.value)}
              className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                isActive
                  ? "bg-blue text-white border-blue shadow-xs"
                  : "bg-white text-slate border-border hover:border-blue-light hover:text-blue"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {/* Release Timeline */}
      {filteredEntries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-border p-10 text-center text-slate text-sm">
          No updates match this filter yet.
        </div>
      ) : (
        <div className="space-y-10">
          {filteredEntries.map((entry) => (
            <article
              key={entry.id}
              id={entry.id}
              className="grid grid-cols-1 md:grid-cols-[190px_1fr] gap-4 md:gap-8 items-start"
            >
              {/* Date column */}
              <div className="md:sticky md:top-6 pt-1 space-y-1.5">
                <time
                  dateTime={entry.date}
                  className="block text-sm font-semibold text-ink"
                >
                  {entry.displayDate}
                </time>
                {entry.version && (
                  <span className="inline-block text-xs font-medium text-muted bg-white border border-border rounded-full px-2.5 py-0.5">
                    {entry.version}
                  </span>
                )}
              </div>

              {/* Release card */}
              <div className="bg-white rounded-2xl border border-border p-6 sm:p-8 shadow-xs space-y-6">
                <header className="space-y-2">
                  <h2 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
                    <a
                      href={`#${entry.id}`}
                      className="hover:text-blue transition-colors"
                    >
                      {entry.title}
                    </a>
                  </h2>
                  <p className="text-slate text-sm sm:text-[15px] leading-relaxed">
                    {entry.summary}
                  </p>
                </header>

                <ul className="space-y-4 border-t border-border pt-6">
                  {entry.items.map((item) => {
                    const { label, className, Icon } = CATEGORY_META[item.category];
                    return (
                      <li
                        key={`${entry.id}-${item.title}`}
                        className="flex flex-col sm:flex-row sm:items-start gap-2.5 sm:gap-4"
                      >
                        <span
                          className={`inline-flex items-center gap-1.5 self-start shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full border ${className}`}
                        >
                          <Icon size={12} aria-hidden="true" />
                          {label}
                        </span>
                        <div className="space-y-1 min-w-0">
                          <h3 className="text-sm font-semibold text-ink">
                            {item.title}
                          </h3>
                          <p className="text-sm text-slate leading-relaxed">
                            {item.description}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

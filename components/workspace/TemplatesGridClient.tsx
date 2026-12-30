"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  Target,
  Map as MapIcon,
  ClipboardList,
  Zap,
  LayoutTemplate,
  Package,
  Eye,
  BookmarkPlus,
  X,
  CheckCircle2,
  Trash2,
  Loader2,
  ArrowRight,
  type LucideIcon,
} from "lucide-react";
import { TemplateApplyButton } from "@/components/workspace/TemplateApplyButton";
import { useModalA11y } from "@/hooks/useModalA11y";
import { useConfirm } from "@/context/ConfirmContext";
import { useToast } from "@/context/ToastContext";

export interface TemplatePreviewGoal {
  title: string;
  objective: string;
  status: string;
  keyResults: Array<{ id?: string; title: string; target?: number; current?: number; unit?: string }>;
  milestones: Array<{
    title: string;
    description: string;
    status: string;
    order: number;
    tasks: Array<{
      title: string;
      status: string;
      priority: string;
      storyPoints: number | null;
      order: number;
    }>;
  }>;
}

export interface TemplateCardItem {
  id: string;
  name: string;
  description: string;
  icon: string;
  isCustom?: boolean;
  goals: TemplatePreviewGoal[];
}

interface TemplatesGridClientProps {
  workspaceId: string;
  workspaceName: string;
  canApply: boolean;
  builtInTemplates: TemplateCardItem[];
  currentWorkspaceGoals: TemplatePreviewGoal[];
}

const ICON_MAP: Record<string, LucideIcon> = {
  LayoutTemplate,
  Target,
  Map: MapIcon,
  ClipboardList,
  Zap,
};

const STORAGE_KEY = "vb_custom_templates_v1";
const STORAGE_SYNC_EVENT = "vb:custom-templates-updated";
const EMPTY_CUSTOM_TEMPLATES: TemplateCardItem[] = [];

let cachedTemplatesRaw: string | null = null;
let cachedTemplatesSnapshot: TemplateCardItem[] = EMPTY_CUSTOM_TEMPLATES;

function subscribeToCustomTemplates(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(STORAGE_SYNC_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(STORAGE_SYNC_EVENT, onStoreChange);
  };
}

function getCustomTemplatesSnapshot(): TemplateCardItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedTemplatesRaw) return cachedTemplatesSnapshot;
    cachedTemplatesRaw = raw;
    if (!raw) {
      cachedTemplatesSnapshot = EMPTY_CUSTOM_TEMPLATES;
      return cachedTemplatesSnapshot;
    }
    const parsed = JSON.parse(raw) as TemplateCardItem[];
    cachedTemplatesSnapshot = Array.isArray(parsed) ? parsed : EMPTY_CUSTOM_TEMPLATES;
    return cachedTemplatesSnapshot;
  } catch {
    return EMPTY_CUSTOM_TEMPLATES;
  }
}

function getCustomTemplatesServerSnapshot(): TemplateCardItem[] {
  return EMPTY_CUSTOM_TEMPLATES;
}

function persistCustomTemplates(next: TemplateCardItem[]) {
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedTemplatesRaw = serialized;
    cachedTemplatesSnapshot = next;
  } catch {
    cachedTemplatesSnapshot = next;
  }
  window.dispatchEvent(new Event(STORAGE_SYNC_EVENT));
}

function createCustomTemplateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `custom_${crypto.randomUUID()}`;
  }
  return `custom_${Date.now()}`;
}

export function TemplatesGridClient({
  workspaceId,
  workspaceName,
  canApply,
  builtInTemplates,
  currentWorkspaceGoals,
}: TemplatesGridClientProps) {
  const router = useRouter();
  const { confirm: confirmDialog } = useConfirm();
  const { toast } = useToast();

  const customTemplates = useSyncExternalStore(
    subscribeToCustomTemplates,
    getCustomTemplatesSnapshot,
    getCustomTemplatesServerSnapshot
  );
  const [previewTemplate, setPreviewTemplate] = useState<TemplateCardItem | null>(null);
  const [applyingCustomId, setApplyingCustomId] = useState<string | null>(null);

  // Save current workspace as template modal
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customDesc, setCustomDesc] = useState("");

  const previewDialogRef = useRef<HTMLDialogElement>(null);
  const saveDialogRef = useRef<HTMLDialogElement>(null);
  const saveNameInputRef = useRef<HTMLInputElement>(null);

  useModalA11y(previewDialogRef, () => setPreviewTemplate(null), Boolean(previewTemplate));
  useModalA11y(saveDialogRef, () => setSaveModalOpen(false), saveModalOpen, {
    initialFocusRef: saveNameInputRef,
  });

  function handleSaveCurrentAsTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!customName.trim()) return;
    if (currentWorkspaceGoals.length === 0) {
      toast({
        title: "No goals to save",
        description: "Create at least one goal in this workspace before saving it as a template.",
        type: "error",
      });
      return;
    }

    const newTmpl: TemplateCardItem = {
      id: createCustomTemplateId(),
      name: customName.trim(),
      description:
        customDesc.trim() ||
        `Saved framework from ${workspaceName} (${currentWorkspaceGoals.length} goal${currentWorkspaceGoals.length !== 1 ? "s" : ""
        }).`,
      icon: "Zap",
      isCustom: true,
      goals: currentWorkspaceGoals,
    };
    persistCustomTemplates([newTmpl, ...customTemplates]);
    setSaveModalOpen(false);
    setCustomName("");
    setCustomDesc("");
    toast({ title: "Saved as custom template", type: "success" });
  }

  async function handleDeleteCustomTemplate(tmpl: TemplateCardItem) {
    const ok = await confirmDialog({
      title: `Remove "${tmpl.name}"?`,
      description: "This custom template will be removed from your saved templates.",
      confirmLabel: "Remove template",
      danger: true,
    });
    if (!ok) return;
    persistCustomTemplates(customTemplates.filter((t) => t.id !== tmpl.id));
    if (previewTemplate?.id === tmpl.id) setPreviewTemplate(null);
    toast({ title: "Custom template removed", type: "success" });
  }

  async function handleApplyCustomTemplate(tmpl: TemplateCardItem) {
    if (!canApply || applyingCustomId) return;
    const ok = await confirmDialog({
      title: `Apply "${tmpl.name}"?`,
      description:
        "This will add the template's goals, milestones, and tasks to your current workspace without deleting existing data.",
      confirmLabel: "Apply template",
    });
    if (!ok) return;

    setApplyingCustomId(tmpl.id);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/templates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template: "custom",
          customData: {
            name: tmpl.name,
            goals: tmpl.goals,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: data.error ?? "Failed to apply custom template", type: "error" });
        return;
      }
      setPreviewTemplate(null);
      toast({ title: "Template applied — opening Board…", type: "success" });
      router.push(`/workspace/${workspaceId}/board`);
      router.refresh();
    } catch {
      toast({ title: "Network error applying template", type: "error" });
    } finally {
      setApplyingCustomId(null);
    }
  }

  const allTemplates = [...builtInTemplates, ...customTemplates];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Workspace Templates</h1>
          <p className="text-slate text-sm mt-1">
            Pre-built frameworks for product, engineering, and leadership teams. Applying a template
            adds goals, milestones, and tasks — it never deletes existing data.
          </p>
        </div>

        {currentWorkspaceGoals.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setCustomName(`${workspaceName} Framework`);
              setCustomDesc("");
              setSaveModalOpen(true);
            }}
            className="self-start shrink-0 inline-flex items-center gap-2 bg-white border border-border text-ink rounded-xl px-4 py-2.5 text-xs font-semibold hover:bg-offwhite transition-colors cursor-pointer"
          >
            <BookmarkPlus size={15} className="text-blue" aria-hidden="true" />
            Save workspace as template
          </button>
        )}
      </div>

      {/* Balanced 3-Column Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {allTemplates.map((tmpl) => {
          const Icon = ICON_MAP[tmpl.icon] ?? Package;
          const goalCount = tmpl.goals.length;
          const milestoneCount = tmpl.goals.reduce((s, g) => s + g.milestones.length, 0);
          const taskCount = tmpl.goals.reduce(
            (s, g) => s + g.milestones.reduce((ms, m) => ms + m.tasks.length, 0),
            0
          );

          return (
            <div
              key={tmpl.id}
              className="bg-white rounded-2xl border border-border p-6 flex flex-col justify-between hover:border-blue/40 transition-all shadow-sm group"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue/10 text-blue flex items-center justify-center shrink-0 group-hover:bg-blue group-hover:text-white transition-colors">
                      <Icon size={20} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-semibold text-ink text-base truncate">{tmpl.name}</h2>
                      {tmpl.isCustom && (
                        <span className="inline-block text-[10px] font-semibold px-2 py-0.2 rounded-full bg-violet-50 text-violet-700 border border-violet-200 mt-0.5">
                          Custom
                        </span>
                      )}
                    </div>
                  </div>

                  {tmpl.isCustom && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteCustomTemplate(tmpl)}
                      aria-label={`Remove ${tmpl.name}`}
                      title="Remove custom template"
                      className="p-1.5 rounded-lg text-muted hover:text-danger hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>

                <p className="text-sm text-slate leading-relaxed mb-4">{tmpl.description}</p>

                <div className="flex flex-wrap gap-1.5 text-xs text-muted mb-4">
                  <span className="bg-offwhite border border-border rounded-full px-2.5 py-0.5 font-medium text-slate">
                    {goalCount} goal{goalCount !== 1 ? "s" : ""}
                  </span>
                  <span className="bg-offwhite border border-border rounded-full px-2.5 py-0.5 font-medium text-slate">
                    {milestoneCount} milestone{milestoneCount !== 1 ? "s" : ""}
                  </span>
                  <span className="bg-offwhite border border-border rounded-full px-2.5 py-0.5 font-medium text-slate">
                    {taskCount} task{taskCount !== 1 ? "s" : ""}
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-border space-y-3">
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(tmpl)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-offwhite/70 hover:bg-offwhite text-xs font-semibold text-ink transition-colors cursor-pointer"
                >
                  <Eye size={13} className="text-blue" aria-hidden="true" />
                  Preview template
                </button>

                {tmpl.isCustom ? (
                  canApply ? (
                    <button
                      type="button"
                      disabled={applyingCustomId === tmpl.id}
                      onClick={() => void handleApplyCustomTemplate(tmpl)}
                      className="flex items-center gap-1.5 text-sm font-semibold text-blue hover:text-blue-mid transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {applyingCustomId === tmpl.id ? (
                        <>
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          Applying…
                        </>
                      ) : (
                        <>
                          Apply template <ArrowRight size={14} aria-hidden="true" />
                        </>
                      )}
                    </button>
                  ) : (
                    <p className="text-xs text-muted">Only admins and PMs can apply templates</p>
                  )
                ) : (
                  <TemplateApplyButton
                    workspaceId={workspaceId}
                    templateId={tmpl.id}
                    templateName={tmpl.name}
                    canApply={canApply}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Preview Template Modal ── */}
      {previewTemplate && (
        <dialog
          ref={previewDialogRef}
          closedby="any"
          aria-labelledby="template-preview-title"
          className="genie-dialog m-auto bg-white rounded-2xl border border-border shadow-2xl w-[calc(100%-2rem)] max-w-2xl p-0 overflow-hidden backdrop:bg-black/40 backdrop:backdrop-blur-sm"
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-offwhite/60">
            <div>
              <h2 id="template-preview-title" className="font-bold text-ink text-base">
                {previewTemplate.name} — Preview
              </h2>
              <p className="text-xs text-slate mt-0.5">{previewTemplate.description}</p>
            </div>
            <button
              type="button"
              onClick={() => setPreviewTemplate(null)}
              aria-label="Close preview"
              className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-white transition-colors cursor-pointer"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="p-6 max-h-[65vh] overflow-y-auto space-y-5">
            {previewTemplate.goals.map((goal, gIdx) => (
              <div
                key={`${goal.title}-${gIdx}`}
                className="rounded-xl border border-border bg-offwhite/40 p-4 space-y-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Target size={15} className="text-blue shrink-0" aria-hidden="true" />
                    <h3 className="font-bold text-ink text-sm">{goal.title}</h3>
                  </div>
                  {goal.objective && (
                    <p className="text-xs text-slate mt-1 pl-6">{goal.objective}</p>
                  )}
                </div>

                {goal.keyResults.length > 0 && (
                  <div className="pl-6 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Key Results ({goal.keyResults.length})
                    </div>
                    <ul className="space-y-1">
                      {goal.keyResults.map((kr, kIdx) => (
                        <li
                          key={kr.id ?? kIdx}
                          className="text-xs text-ink flex items-center gap-1.5"
                        >
                          <CheckCircle2 size={12} className="text-emerald-600 shrink-0" aria-hidden="true" />
                          <span>{kr.title}</span>
                          {typeof kr.target === "number" && (
                            <span className="text-[11px] text-muted">
                              (target: {kr.target} {kr.unit ?? ""})
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="pl-6 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Milestones ({goal.milestones.length})
                  </div>
                  {goal.milestones.map((ms, mIdx) => (
                    <div
                      key={`${ms.title}-${mIdx}`}
                      className="rounded-xl bg-white border border-border p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">{ms.title}</span>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-offwhite text-slate capitalize">
                          {ms.status.replace("_", " ")}
                        </span>
                      </div>
                      {ms.description && (
                        <p className="text-[11px] text-muted">{ms.description}</p>
                      )}
                      {ms.tasks.length > 0 && (
                        <ul className="pt-1 border-t border-border/60 space-y-1">
                          {ms.tasks.map((t, tIdx) => (
                            <li
                              key={`${t.title}-${tIdx}`}
                              className="text-[11px] text-slate flex items-center justify-between gap-2"
                            >
                              <span className="truncate">• {t.title}</span>
                              <span className="text-[10px] text-muted capitalize shrink-0">
                                {t.priority}
                                {t.storyPoints ? ` · ${t.storyPoints} pts` : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="px-6 py-4 border-t border-border bg-offwhite/50 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setPreviewTemplate(null)}
              className="px-4 py-2 text-xs font-semibold text-slate hover:text-ink rounded-xl hover:bg-white transition-colors cursor-pointer"
            >
              Close
            </button>
            {previewTemplate.isCustom ? (
              canApply && (
                <button
                  type="button"
                  disabled={applyingCustomId === previewTemplate.id}
                  onClick={() => void handleApplyCustomTemplate(previewTemplate)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue text-white text-xs font-semibold rounded-xl hover:bg-blue-mid transition-colors cursor-pointer disabled:opacity-50"
                >
                  {applyingCustomId === previewTemplate.id ? "Applying…" : "Apply template"}
                </button>
              )
            ) : (
              <TemplateApplyButton
                workspaceId={workspaceId}
                templateId={previewTemplate.id}
                templateName={previewTemplate.name}
                canApply={canApply}
              />
            )}
          </div>
        </dialog>
      )}

      {/* ── Save Current Workspace as Template Modal ── */}
      {saveModalOpen && (
        <dialog
          ref={saveDialogRef}
          closedby="any"
          aria-labelledby="save-template-title"
          className="m-auto bg-white rounded-2xl border border-border shadow-2xl w-[calc(100%-2rem)] max-w-md p-0 overflow-hidden backdrop:bg-black/40 backdrop:backdrop-blur-sm"
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-border">
            <h2 id="save-template-title" className="font-bold text-ink text-base">
              Save Workspace as Template
            </h2>
            <button
              type="button"
              onClick={() => setSaveModalOpen(false)}
              aria-label="Close"
              className="text-muted hover:text-ink cursor-pointer"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <form onSubmit={handleSaveCurrentAsTemplate} className="p-6 space-y-4">
            <div>
              <label
                htmlFor="custom-template-name"
                className="block text-xs font-semibold text-ink mb-1.5"
              >
                Template name
              </label>
              <input
                ref={saveNameInputRef}
                id="custom-template-name"
                type="text"
                required
                maxLength={80}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. SaaS Launch Playbook"
                className="w-full border border-border rounded-xl px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-blue/30 focus:border-blue"
              />
            </div>
            <div>
              <label
                htmlFor="custom-template-desc"
                className="block text-xs font-semibold text-ink mb-1.5"
              >
                Description (optional)
              </label>
              <textarea
                id="custom-template-desc"
                rows={2}
                maxLength={240}
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                placeholder="Describe when your team should apply this template…"
                className="w-full border border-border rounded-xl px-3.5 py-2 text-sm text-ink resize-none focus:outline-none focus:ring-2 focus:ring-blue/30 focus:border-blue"
              />
            </div>
            <p className="text-[11px] text-muted">
              Captures {currentWorkspaceGoals.length} goal
              {currentWorkspaceGoals.length !== 1 ? "s" : ""},{" "}
              {currentWorkspaceGoals.reduce((s, g) => s + g.milestones.length, 0)} milestones, and{" "}
              {currentWorkspaceGoals.reduce(
                (s, g) => s + g.milestones.reduce((ms, m) => ms + m.tasks.length, 0),
                0
              )}{" "}
              tasks from <strong>{workspaceName}</strong>.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate hover:bg-offwhite rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!customName.trim()}
                className="px-4 py-2 bg-blue text-white text-xs font-semibold rounded-xl hover:bg-blue-mid disabled:opacity-50 cursor-pointer"
              >
                Save template
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}

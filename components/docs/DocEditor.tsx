"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Image from "@tiptap/extension-image";
import NextImage from "next/image";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Code,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Minus,
  Save,
  ArrowLeft,
  Loader2,
  ImagePlus,
  Upload,
  Trash2,
  Undo2,
  Redo2,
  Link2,
  Unlink,
  CheckCircle2,
  Circle,
  Download,
  Printer,
  MoreHorizontal,
  Copy,
  MessageCircle,
  Send,
  Pencil,
} from "lucide-react";
import { ImportDocButton } from "@/components/docs/ImportDocButton";
import { MentionInput, renderMentionedBody } from "@/components/ui/MentionInput";
import { useConfirm } from "@/context/ConfirmContext";
import { useToast } from "@/context/ToastContext";
import { formatAppDateTime } from "@/lib/format-date";

export interface DocCommentItem {
  id: string;
  body: string;
  createdAt: string;
  author: {
    id: string;
    name: string | null;
    image: string | null;
  };
}

export interface DocEditorProps {
  workspaceId: string;
  currentUserId?: string;
  isAdmin?: boolean;
  initialData?: {
    id?: string;
    title: string;
    content: unknown;
    linkedGoalId?: string | null;
    linkedMilestoneId?: string | null;
    linkedTaskId?: string | null;
  };
  initialComments?: DocCommentItem[];
  goals?: { id: string; title: string }[];
  milestones?: { id: string; title: string; goalTitle?: string | null }[];
  tasks?: { id: string; title: string }[];
}

interface TiptapJsonNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  content?: TiptapJsonNode[];
}

function tiptapNodeToMarkdown(node: TiptapJsonNode, listDepth = 0): string {
  const children = node.content ?? [];
  switch (node.type) {
    case "doc":
      return children.map((c) => tiptapNodeToMarkdown(c)).filter(Boolean).join("\n\n");
    case "paragraph":
      return children.map((c) => tiptapNodeToMarkdown(c)).join("");
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1)));
      return `${"#".repeat(level)} ${children.map((c) => tiptapNodeToMarkdown(c)).join("")}`;
    }
    case "bulletList":
      return children
        .map((item) => {
          const indent = "  ".repeat(listDepth);
          const body = (item.content ?? [])
            .map((c) => tiptapNodeToMarkdown(c, listDepth + 1))
            .join("\n");
          return `${indent}- ${body}`;
        })
        .join("\n");
    case "orderedList":
      return children
        .map((item, idx) => {
          const indent = "  ".repeat(listDepth);
          const body = (item.content ?? [])
            .map((c) => tiptapNodeToMarkdown(c, listDepth + 1))
            .join("\n");
          return `${indent}${idx + 1}. ${body}`;
        })
        .join("\n");
    case "listItem":
      return children.map((c) => tiptapNodeToMarkdown(c, listDepth)).join("\n");
    case "blockquote":
      return children
        .map((c) => tiptapNodeToMarkdown(c))
        .join("\n\n")
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    case "codeBlock": {
      const lang = typeof node.attrs?.language === "string" ? node.attrs.language : "";
      const code = children.map((c) => c.text ?? "").join("");
      return `\`\`\`${lang}\n${code}\n\`\`\``;
    }
    case "horizontalRule":
      return "---";
    case "hardBreak":
      return "  \n";
    case "image": {
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "Image";
      const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
      if (src.startsWith("data:")) return `![${alt}](embedded-image)`;
      return `![${alt}](${src})`;
    }
    case "text": {
      let text = node.text ?? "";
      for (const mark of node.marks ?? []) {
        if (mark.type === "code") text = `\`${text}\``;
        if (mark.type === "bold") text = `**${text}**`;
        if (mark.type === "italic") text = `*${text}*`;
        if (mark.type === "strike") text = `~~${text}~~`;
        if (mark.type === "underline") text = `<u>${text}</u>`;
        if (mark.type === "link" && typeof mark.attrs?.href === "string") {
          text = `[${text}](${mark.attrs.href})`;
        }
      }
      return text;
    }
    default:
      return children.map((c) => tiptapNodeToMarkdown(c, listDepth)).join("");
  }
}

export function DocEditor({
  workspaceId,
  currentUserId,
  isAdmin = false,
  initialData,
  initialComments = [],
  goals = [],
  milestones = [],
  tasks = [],
}: DocEditorProps) {
  const router = useRouter();
  const { confirm: confirmDialog } = useConfirm();
  const { toast } = useToast();

  const [docId, setDocId] = useState<string | undefined>(initialData?.id);
  const [title, setTitle] = useState(initialData?.title ?? "");
  const [linkedGoalId, setLinkedGoalId] = useState<string>(initialData?.linkedGoalId ?? "");
  const [linkedMilestoneId, setLinkedMilestoneId] = useState<string>(
    initialData?.linkedMilestoneId ?? ""
  );
  const [linkedTaskId, setLinkedTaskId] = useState<string>(initialData?.linkedTaskId ?? "");
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "unsaved">("idle");
  const [error, setError] = useState("");
  const [imgUploading, setImgUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [textSnapshot, setTextSnapshot] = useState("");

  // Comments state
  const [comments, setComments] = useState<DocCommentItem[]>(initialComments);
  const [newComment, setNewComment] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentBody, setEditingCommentBody] = useState("");
  const [savingCommentEdit, setSavingCommentEdit] = useState(false);

  // Inline link editor popover state
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSavingRef = useRef(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false },
      }),
      Placeholder.configure({ placeholder: "Start writing your document…" }),
      Image.configure({ inline: false, allowBase64: true }),
    ],
    content: (initialData?.content as object) ?? "",
    editorProps: {
      attributes: {
        class:
          "prose prose-sm max-w-none focus:outline-none min-h-[300px] text-ink leading-relaxed p-4 " +
          "[&_img]:rounded-xl [&_img]:max-w-full [&_img]:my-3 [&_img]:border [&_img]:border-border",
      },
    },
    onCreate: ({ editor: ed }) => {
      setTextSnapshot(ed.getText());
    },
    onUpdate: ({ editor: ed }) => {
      setTextSnapshot(ed.getText());
      setIsDirty(true);
      setSaveState("unsaved");
    },
  });

  const wordStats = useMemo(() => {
    const trimmed = textSnapshot.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = textSnapshot.length;
    const readMin = Math.max(1, Math.ceil(words / 200));
    return { words, chars, readMin };
  }, [textSnapshot]);

  // Close More menu on outside click / Escape
  useEffect(() => {
    if (!moreMenuOpen) return;
    function onDown(e: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMoreMenuOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreMenuOpen]);

  const performSave = useCallback(
    async (opts?: { silent?: boolean }) => {
      const trimmedTitle = title.trim();
      if (!trimmedTitle) {
        if (!opts?.silent) {
          setError("Please enter a title for the document.");
        }
        return;
      }
      if (isSavingRef.current) return;

      isSavingRef.current = true;
      setSaving(true);
      setSaveState("saving");
      setError("");

      const jsonContent = editor?.getJSON();
      const isEditing = Boolean(docId);
      const url = isEditing ? `/api/documents/${docId}` : "/api/documents";
      const method = isEditing ? "PATCH" : "POST";

      try {
        const res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId,
            title: trimmedTitle,
            content: jsonContent,
            linkedGoalId: linkedGoalId || null,
            linkedMilestoneId: linkedMilestoneId || null,
            linkedTaskId: linkedTaskId || null,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error || "Failed to save document.");
          setSaveState("unsaved");
        } else {
          setIsDirty(false);
          setSaveState("saved");
          if (!isEditing && data.document?.id) {
            setDocId(data.document.id);
            router.replace(`/workspace/${workspaceId}/docs/${data.document.id}`);
          }
          if (!opts?.silent) {
            toast({
              title: isEditing ? "Document saved" : "Document created",
              type: "success",
              duration: 2500,
            });
          }
        }
      } catch {
        setError("Network error while saving.");
        setSaveState("unsaved");
      } finally {
        isSavingRef.current = false;
        setSaving(false);
      }
    },
    [title, docId, editor, workspaceId, linkedGoalId, linkedMilestoneId, linkedTaskId, router, toast]
  );

  // Debounced autosave (2.5s after last edit for existing docs with a non-empty title)
  useEffect(() => {
    if (!isDirty || !docId || !title.trim()) return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      void performSave({ silent: true });
    }, 2500);
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [isDirty, docId, title, linkedGoalId, linkedMilestoneId, linkedTaskId, performSave]);

  // Cmd/Ctrl+S keyboard shortcut
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
        void performSave();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [performSave]);

  // Warn browser tab close/reload when dirty
  useEffect(() => {
    if (!isDirty) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  async function handleBackToDocs() {
    if (isDirty) {
      const leave = await confirmDialog({
        title: "Leave with unsaved changes?",
        description: "You have unsaved edits in this document. Leave anyway and discard them?",
        confirmLabel: "Leave & discard",
        cancelLabel: "Stay in editor",
        danger: true,
      });
      if (!leave) return;
    }
    router.push(`/workspace/${workspaceId}/docs`);
  }

  async function handleCopyLink() {
    if (!docId) return;
    const url = `${window.location.origin}/workspace/${workspaceId}/docs/${docId}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Document link copied", type: "success", duration: 2200 });
    } catch {
      toast({ title: "Failed to copy link", type: "error" });
    }
  }

  function handleExportMarkdown() {
    setMoreMenuOpen(false);
    if (!editor) return;
    const docTitle = title.trim() || "Untitled Document";
    const bodyMd = tiptapNodeToMarkdown(editor.getJSON() as TiptapJsonNode);
    const fullMd = `# ${docTitle}\n\n${bodyMd}\n`;
    const slug =
      docTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || "document";
    const blob = new Blob([fullMd], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Exported Markdown (.md)", type: "success", duration: 2200 });
  }

  function handlePrintPdf() {
    setMoreMenuOpen(false);
    window.print();
  }

  async function handleDuplicateDoc() {
    setMoreMenuOpen(false);
    if (!editor || duplicating) return;
    setDuplicating(true);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: `${title.trim() || "Untitled Document"} (Copy)`.slice(0, 255),
          content: editor.getJSON(),
          linkedGoalId: linkedGoalId || null,
          linkedMilestoneId: linkedMilestoneId || null,
          linkedTaskId: linkedTaskId || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.document?.id) {
        setError(data.error || "Failed to duplicate document.");
        return;
      }
      toast({ title: "Document duplicated", type: "success" });
      router.push(`/workspace/${workspaceId}/docs/${data.document.id}`);
    } catch {
      setError("Network error duplicating document.");
    } finally {
      setDuplicating(false);
    }
  }

  // ── Image insertion ──
  function triggerImagePicker() {
    fileInputRef.current?.click();
  }

  const IMAGE_MAX_DIMENSION = 1600;
  const IMAGE_TARGET_BYTES = 300 * 1024;

  async function downscaleToDataUrl(file: File): Promise<string> {
    const originalDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    if (file.type === "image/svg+xml" || originalDataUrl.length <= IMAGE_TARGET_BYTES) {
      return originalDataUrl;
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = originalDataUrl;
    });

    const scale = Math.min(1, IMAGE_MAX_DIMENSION / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return originalDataUrl;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    for (let quality = 0.85; quality >= 0.6; quality -= 0.1) {
      const out = canvas.toDataURL("image/webp", quality);
      if (out.length <= IMAGE_TARGET_BYTES) return out;
    }
    return canvas.toDataURL("image/webp", 0.6);
  }

  async function handleImageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !editor) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file (JPEG, PNG, GIF, WebP).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be smaller than 5 MB.");
      return;
    }

    setImgUploading(true);
    setError("");

    try {
      const dataUrl = await downscaleToDataUrl(file);
      editor.chain().focus().setImage({ src: dataUrl, alt: file.name }).run();
    } catch {
      setError("Failed to load image. Please try again.");
    } finally {
      setImgUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleOpenLinkPopover() {
    if (!editor) return;
    const currentHref = (editor.getAttributes("link").href as string | undefined) ?? "";
    setLinkUrlInput(currentHref);
    setLinkPopoverOpen((prev) => !prev);
  }

  function handleApplyLink(e: React.FormEvent) {
    e.preventDefault();
    if (!editor) return;
    const raw = linkUrlInput.trim();
    if (!raw) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkPopoverOpen(false);
      return;
    }
    const safeUrl =
      raw.startsWith("http://") ||
      raw.startsWith("https://") ||
      raw.startsWith("mailto:") ||
      raw.startsWith("/")
        ? raw
        : `https://${raw}`;
    editor.chain().focus().extendMarkRange("link").setLink({ href: safeUrl }).run();
    setLinkPopoverOpen(false);
  }

  async function handleDelete() {
    setMoreMenuOpen(false);
    if (!docId || deleting) return;
    const ok = await confirmDialog({
      title: `Delete "${title || "Untitled Document"}"?`,
      description:
        "This document will be permanently deleted along with all its comments. This cannot be undone.",
      confirmLabel: "Delete document",
      danger: true,
    });
    if (!ok) return;

    setDeleting(true);
    setError("");
    try {
      const res = await fetch(`/api/documents/${docId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Failed to delete document.");
      } else {
        setIsDirty(false);
        toast({ title: "Document deleted", type: "success" });
        router.push(`/workspace/${workspaceId}/docs`);
        router.refresh();
      }
    } catch {
      setError("Network error while deleting.");
    } finally {
      setDeleting(false);
    }
  }

  // ── Document Comments & @Mentions ──
  async function handlePostComment() {
    if (!docId || !newComment.trim() || postingComment) return;
    setPostingComment(true);
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: newComment.trim(),
          entityType: "document",
          documentId: docId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.comment) {
        toast({ title: data.error ?? "Failed to post comment", type: "error" });
        return;
      }
      setComments((prev) => [
        ...prev,
        {
          id: data.comment.id,
          body: data.comment.body,
          createdAt: data.comment.createdAt,
          author: data.comment.author,
        },
      ]);
      setNewComment("");
    } catch {
      toast({ title: "Network error posting comment", type: "error" });
    } finally {
      setPostingComment(false);
    }
  }

  async function handleSaveCommentEdit(commentId: string) {
    if (!editingCommentBody.trim() || savingCommentEdit) return;
    setSavingCommentEdit(true);
    try {
      const res = await fetch(`/api/comments/${commentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: editingCommentBody.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.comment) {
        toast({ title: data.error ?? "Failed to update comment", type: "error" });
        return;
      }
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, body: data.comment.body } : c))
      );
      setEditingCommentId(null);
      setEditingCommentBody("");
    } catch {
      toast({ title: "Network error updating comment", type: "error" });
    } finally {
      setSavingCommentEdit(false);
    }
  }

  async function handleDeleteComment(commentId: string) {
    const ok = await confirmDialog({
      title: "Delete comment?",
      description: "This comment will be permanently removed.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/comments/${commentId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast({ title: data.error ?? "Failed to delete comment", type: "error" });
        return;
      }
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch {
      toast({ title: "Network error deleting comment", type: "error" });
    }
  }

  if (!editor) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading document editor"
        className="max-w-4xl mx-auto bg-white border border-border rounded-2xl p-6 min-h-[420px] animate-pulse space-y-4"
      >
        <div className="h-7 w-1/3 rounded-lg bg-border/70" />
        <div className="h-9 w-full rounded-lg bg-border/40" />
        <div className="space-y-3 pt-4">
          <div className="h-3 w-full rounded bg-border/40" />
          <div className="h-3 w-11/12 rounded bg-border/40" />
          <div className="h-3 w-4/5 rounded bg-border/40" />
        </div>
      </div>
    );
  }

  const supportsUnderline = typeof editor.commands.toggleUnderline === "function";

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Top controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={() => void handleBackToDocs()}
          className="flex items-center gap-1.5 text-sm text-slate hover:text-ink transition-colors cursor-pointer"
        >
          <ArrowLeft size={16} aria-hidden="true" /> Back to docs
        </button>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Save status badge */}
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${
              saveState === "saving"
                ? "bg-blue-faint text-blue border-blue-light"
                : saveState === "unsaved" || isDirty
                ? "bg-amber-50 text-amber-700 border-amber-200"
                : "bg-emerald-50 text-emerald-700 border-emerald-200"
            }`}
          >
            {saveState === "saving" ? (
              <>
                <Loader2 size={11} className="animate-spin" aria-hidden="true" /> Saving…
              </>
            ) : saveState === "unsaved" || isDirty ? (
              <>
                <Circle size={8} className="fill-amber-500 text-amber-500" aria-hidden="true" />
                Unsaved changes
              </>
            ) : (
              <>
                <CheckCircle2 size={11} aria-hidden="true" /> Saved
              </>
            )}
          </span>

          {/* Copy link */}
          {docId && (
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              title="Copy document link"
              className="flex items-center gap-1.5 text-xs font-semibold text-ink bg-white border border-border hover:bg-offwhite rounded-xl px-3 py-2 transition-colors cursor-pointer"
            >
              <Link2 size={13} aria-hidden="true" /> Copy link
            </button>
          )}

          {/* Export Markdown */}
          <button
            type="button"
            onClick={handleExportMarkdown}
            title="Export as Markdown (.md)"
            className="flex items-center gap-1.5 text-xs font-semibold text-ink bg-white border border-border hover:bg-offwhite rounded-xl px-3 py-2 transition-colors cursor-pointer"
          >
            <Download size={13} aria-hidden="true" /> Export .md
          </button>

          {/* Secondary actions menu (Print/PDF, Duplicate, and separated Delete) */}
          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => setMoreMenuOpen((prev) => !prev)}
              aria-label="More document actions"
              aria-expanded={moreMenuOpen}
              className="p-2 rounded-xl bg-white border border-border text-slate hover:text-ink hover:bg-offwhite transition-colors cursor-pointer"
            >
              <MoreHorizontal size={16} aria-hidden="true" />
            </button>

            {moreMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1.5 w-48 bg-white border border-border rounded-xl shadow-lg py-1 z-30 text-xs"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handlePrintPdf}
                  className="w-full flex items-center gap-2 px-3 py-2 text-ink hover:bg-offwhite transition-colors cursor-pointer text-left"
                >
                  <Printer size={13} className="text-muted" aria-hidden="true" />
                  Print / Save as PDF
                </button>
                {docId && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={duplicating}
                    onClick={() => void handleDuplicateDoc()}
                    className="w-full flex items-center gap-2 px-3 py-2 text-ink hover:bg-offwhite transition-colors cursor-pointer text-left disabled:opacity-50"
                  >
                    <Copy size={13} className="text-muted" aria-hidden="true" />
                    {duplicating ? "Duplicating…" : "Duplicate document"}
                  </button>
                )}
                {docId && (
                  <>
                    <div className="my-1 border-t border-border/70" />
                    <button
                      type="button"
                      role="menuitem"
                      disabled={deleting}
                      onClick={() => void handleDelete()}
                      className="w-full flex items-center gap-2 px-3 py-2 text-danger hover:bg-red-50 transition-colors cursor-pointer text-left disabled:opacity-50"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      {deleting ? "Deleting…" : "Delete document"}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
              void performSave();
            }}
            disabled={saving}
            className="flex items-center gap-2 bg-blue text-white rounded-xl px-5 py-2 text-sm font-semibold hover:bg-blue-mid transition-colors disabled:opacity-50 cursor-pointer"
          >
            {saving ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Save size={14} aria-hidden="true" />
            )}
            {docId ? "Save" : "Create document"}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 text-danger text-sm p-3 rounded-xl"
        >
          {error}
        </div>
      )}

      {/* Document container */}
      <div className="bg-white rounded-2xl border border-border overflow-hidden shadow-sm">
        {/* Entity linking toolbar — uniform select widths */}
        <div className="p-4 border-b border-border bg-offwhite flex flex-wrap gap-3 sm:gap-4 items-center print:hidden">
          <div className="flex items-center gap-2 min-w-0 max-w-full">
            <label
              htmlFor="doc-link-goal"
              className="text-xs font-medium text-slate shrink-0"
            >
              Link to Goal:
            </label>
            <select
              id="doc-link-goal"
              value={linkedGoalId}
              onChange={(e) => {
                setLinkedGoalId(e.target.value);
                setIsDirty(true);
                setSaveState("unsaved");
              }}
              className="w-44 sm:w-52 text-xs bg-white border border-border rounded-lg px-2.5 py-1.5 text-ink focus:outline-none focus:ring-2 focus:ring-blue/25 focus:border-blue cursor-pointer truncate"
            >
              <option value="">None</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 min-w-0 max-w-full">
            <label
              htmlFor="doc-link-milestone"
              className="text-xs font-medium text-slate shrink-0"
            >
              Link to Milestone:
            </label>
            <select
              id="doc-link-milestone"
              value={linkedMilestoneId}
              onChange={(e) => {
                setLinkedMilestoneId(e.target.value);
                setIsDirty(true);
                setSaveState("unsaved");
              }}
              className="w-44 sm:w-52 text-xs bg-white border border-border rounded-lg px-2.5 py-1.5 text-ink focus:outline-none focus:ring-2 focus:ring-blue/25 focus:border-blue cursor-pointer truncate"
            >
              <option value="">None</option>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.goalTitle ? `${m.title} (${m.goalTitle})` : m.title}
                </option>
              ))}
            </select>
          </div>

          {tasks.length > 0 && (
            <div className="flex items-center gap-2 min-w-0 max-w-full">
              <label
                htmlFor="doc-link-task"
                className="text-xs font-medium text-slate shrink-0"
              >
                Link to Task:
              </label>
              <select
                id="doc-link-task"
                value={linkedTaskId}
                onChange={(e) => {
                  setLinkedTaskId(e.target.value);
                  setIsDirty(true);
                  setSaveState("unsaved");
                }}
                className="w-44 sm:w-52 text-xs bg-white border border-border rounded-lg px-2.5 py-1.5 text-ink focus:outline-none focus:ring-2 focus:ring-blue/25 focus:border-blue cursor-pointer truncate"
              >
                <option value="">None</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Title */}
        <div className="px-6 pt-6 pb-2">
          <input
            type="text"
            aria-label="Document title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setIsDirty(true);
              setSaveState("unsaved");
            }}
            placeholder="Untitled Document"
            className="w-full text-2xl font-bold text-ink placeholder:text-muted focus:outline-none"
          />
        </div>

        {/* Formatting toolbar */}
        <div
          role="toolbar"
          aria-label="Document formatting"
          className="px-6 py-2 border-b border-border flex flex-wrap items-center gap-0.5 relative print:hidden"
        >
          <ToolbarBtn
            toggle={false}
            disabled={!editor.can().undo()}
            onClick={() => editor.chain().focus().undo().run()}
            title="Undo"
          >
            <Undo2 size={15} aria-hidden="true" />
          </ToolbarBtn>
          <ToolbarBtn
            toggle={false}
            disabled={!editor.can().redo()}
            onClick={() => editor.chain().focus().redo().run()}
            title="Redo"
          >
            <Redo2 size={15} aria-hidden="true" />
          </ToolbarBtn>

          <span role="separator" aria-orientation="vertical" className="w-px h-4 bg-border mx-1" />

          <ToolbarBtn
            active={editor.isActive("bold")}
            onClick={() => editor.chain().focus().toggleBold().run()}
            title="Bold"
          >
            <Bold size={15} aria-hidden="true" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive("italic")}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            title="Italic"
          >
            <Italic size={15} aria-hidden="true" />
          </ToolbarBtn>
          {supportsUnderline && (
            <ToolbarBtn
              active={editor.isActive("underline")}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              title="Underline"
            >
              <UnderlineIcon size={15} aria-hidden="true" />
            </ToolbarBtn>
          )}
          <ToolbarBtn
            active={editor.isActive("strike")}
            onClick={() => editor.chain().focus().toggleStrike().run()}
            title="Strikethrough"
          >
            <Strikethrough size={15} aria-hidden="true" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive("code")}
            onClick={() => editor.chain().focus().toggleCode().run()}
            title="Inline code"
          >
            <Code size={15} aria-hidden="true" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive("codeBlock")}
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            title="Code block"
          >
            <FileCode2 size={15} aria-hidden="true" />
          </ToolbarBtn>

          <span role="separator" aria-orientation="vertical" className="w-px h-4 bg-border mx-1" />

          <ToolbarBtn
            active={editor.isActive("heading", { level: 1 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            title="Heading 1"
          >
            <Heading1 size={15} aria-hidden="true" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive("heading", { level: 2 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            title="Heading 2"
          >
            <Heading2 size={15} aria-hidden="true" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive("heading", { level: 3 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            title="Heading 3"
          >
            <Heading3 size={15} aria-hidden="true" />
          </ToolbarBtn>

          <span role="separator" aria-orientation="vertical" className="w-px h-4 bg-border mx-1" />

          <ToolbarBtn
            active={editor.isActive("bulletList")}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            title="Bullet list"
          >
            <List size={15} aria-hidden="true" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive("orderedList")}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            title="Numbered list"
          >
            <ListOrdered size={15} aria-hidden="true" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive("blockquote")}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            title="Quote"
          >
            <Quote size={15} aria-hidden="true" />
          </ToolbarBtn>
          <ToolbarBtn
            toggle={false}
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
            title="Horizontal divider"
          >
            <Minus size={15} aria-hidden="true" />
          </ToolbarBtn>

          <span role="separator" aria-orientation="vertical" className="w-px h-4 bg-border mx-1" />

          <ToolbarBtn
            active={editor.isActive("link") || linkPopoverOpen}
            onClick={handleOpenLinkPopover}
            title="Insert or edit link"
          >
            <Link2 size={15} aria-hidden="true" />
          </ToolbarBtn>
          {editor.isActive("link") && (
            <ToolbarBtn
              toggle={false}
              onClick={() => editor.chain().focus().unsetLink().run()}
              title="Remove link"
            >
              <Unlink size={15} aria-hidden="true" />
            </ToolbarBtn>
          )}

          {/* Image insert button */}
          <ToolbarBtn
            toggle={false}
            onClick={triggerImagePicker}
            title="Insert image from device"
            loading={imgUploading}
          >
            {imgUploading ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <ImagePlus size={15} aria-hidden="true" />
            )}
          </ToolbarBtn>

          <span role="separator" aria-orientation="vertical" className="w-px h-4 bg-border mx-1" />

          {/* Import doc button */}
          <ImportDocButton
            workspaceId={workspaceId}
            variant="toolbar"
            onError={setError}
            onBeforeImport={async () => {
              if (!isDirty) return true;
              return confirmDialog({
                title: "Import a new document?",
                description:
                  "Importing will open a new document and discard unsaved changes in this editor.",
                confirmLabel: "Continue to import",
                cancelLabel: "Stay here",
                danger: true,
              });
            }}
          />

          {/* Inline link URL editor */}
          {linkPopoverOpen && (
            <form
              onSubmit={handleApplyLink}
              className="w-full mt-2 pt-2 border-t border-border/60 flex flex-wrap items-center gap-2"
            >
              <input
                type="url"
                value={linkUrlInput}
                onChange={(e) => setLinkUrlInput(e.target.value)}
                placeholder="https://example.com"
                aria-label="Link URL"
                autoFocus
                className="flex-1 min-w-[200px] text-xs border border-border rounded-lg px-2.5 py-1.5 text-ink focus:outline-none focus:border-blue"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-blue text-white text-xs font-semibold rounded-lg hover:bg-blue-mid cursor-pointer"
              >
                Apply link
              </button>
              <button
                type="button"
                onClick={() => setLinkPopoverOpen(false)}
                className="px-2.5 py-1.5 text-xs text-muted hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
            </form>
          )}
        </div>

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label="Upload image"
          onChange={handleImageFile}
        />

        {/* Editor content */}
        <div className="px-2 py-4">
          <EditorContent editor={editor} />
        </div>

        {/* Footer: Word Count & Hints */}
        <div className="px-6 py-3.5 border-t border-border/70 bg-offwhite/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 print:hidden">
          <div className="text-xs font-medium text-slate flex items-center gap-2 flex-wrap">
            <span>{wordStats.words.toLocaleString()} word{wordStats.words !== 1 ? "s" : ""}</span>
            <span>·</span>
            <span>{wordStats.chars.toLocaleString()} character{wordStats.chars !== 1 ? "s" : ""}</span>
            <span>·</span>
            <span>~{wordStats.readMin} min read</span>
          </div>
          <p className="text-[11px] text-muted">
            <kbd className="px-1 py-0.5 bg-white border border-border rounded text-[10px]">Ctrl/Cmd + S</kbd> saves immediately · Autosave active ·{" "}
            <ImagePlus size={10} className="inline" aria-hidden="true" /> images up to 5 MB ·{" "}
            <Upload size={10} className="inline" aria-hidden="true" /> imports .pdf, .docx, .xlsx, .csv, .md, .txt
          </p>
        </div>
      </div>

      {/* Document Comments & @Mentions */}
      {docId && (
        <section
          aria-labelledby="doc-comments-heading"
          className="bg-white rounded-2xl border border-border p-6 space-y-4 shadow-sm print:hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="doc-comments-heading"
              className="text-sm font-bold text-ink flex items-center gap-2"
            >
              <MessageCircle size={16} className="text-blue" aria-hidden="true" />
              Comments ({comments.length})
            </h2>
            <span className="text-xs text-muted">Type @ to mention teammates</span>
          </div>

          {comments.length === 0 ? (
            <p className="text-xs text-muted py-2">
              No comments on this document yet. Start a discussion or @mention a teammate below.
            </p>
          ) : (
            <div className="space-y-3">
              {comments.map((c) => {
                const canEdit = currentUserId === c.author.id;
                const canRemove = canEdit || isAdmin;
                const isEditingThis = editingCommentId === c.id;
                return (
                  <div
                    key={c.id}
                    className="rounded-xl border border-border/80 bg-offwhite/50 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {c.author.image ? (
                          <NextImage
                            src={c.author.image}
                            alt={c.author.name ?? "Author"}
                            width={22}
                            height={22}
                            unoptimized
                            className="w-5.5 h-5.5 rounded-full object-cover border border-border shrink-0"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="w-5.5 h-5.5 rounded-full bg-blue-faint text-blue text-[10px] font-bold flex items-center justify-center shrink-0 uppercase"
                          >
                            {(c.author.name ?? "U")[0]}
                          </span>
                        )}
                        <span className="text-xs font-semibold text-ink truncate">
                          {c.author.name ?? "Teammate"}
                        </span>
                        <time
                          dateTime={c.createdAt}
                          className="text-[11px] text-muted shrink-0"
                        >
                          {formatAppDateTime(c.createdAt)}
                        </time>
                      </div>

                      {(canEdit || canRemove) && !isEditingThis && (
                        <div className="flex items-center gap-1 shrink-0">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCommentId(c.id);
                                setEditingCommentBody(c.body);
                              }}
                              aria-label="Edit comment"
                              className="p-1 rounded-md text-muted hover:text-ink hover:bg-white transition-colors cursor-pointer"
                            >
                              <Pencil size={12} aria-hidden="true" />
                            </button>
                          )}
                          {canRemove && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteComment(c.id)}
                              aria-label="Delete comment"
                              className="p-1 rounded-md text-muted hover:text-danger hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 size={12} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isEditingThis ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editingCommentBody}
                          onChange={(e) => setEditingCommentBody(e.target.value)}
                          aria-label="Edit comment text"
                          className="flex-1 text-xs bg-white border border-border rounded-lg px-3 py-1.5 text-ink focus:outline-none focus:border-blue"
                        />
                        <button
                          type="button"
                          disabled={savingCommentEdit || !editingCommentBody.trim()}
                          onClick={() => void handleSaveCommentEdit(c.id)}
                          className="px-3 py-1.5 bg-blue text-white text-xs font-semibold rounded-lg hover:bg-blue-mid disabled:opacity-50 cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCommentId(null);
                            setEditingCommentBody("");
                          }}
                          className="px-2.5 py-1.5 text-xs text-slate hover:text-ink cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm text-ink leading-relaxed break-words">
                        {renderMentionedBody(c.body)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <MentionInput
              value={newComment}
              onChange={setNewComment}
              onSubmit={() => void handlePostComment()}
              workspaceId={workspaceId}
              placeholder="Add a comment on this doc… (Type @ to mention someone)"
              disabled={postingComment}
            />
            <button
              type="button"
              disabled={postingComment || !newComment.trim()}
              onClick={() => void handlePostComment()}
              className="inline-flex items-center gap-1.5 bg-blue text-white rounded-xl px-4 py-2 text-sm font-semibold hover:bg-blue-mid transition-colors disabled:opacity-50 cursor-pointer shrink-0"
            >
              {postingComment ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Send size={14} aria-hidden="true" />
              )}
              Comment
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function ToolbarBtn({
  active = false,
  toggle = true,
  onClick,
  title,
  children,
  loading,
  disabled,
}: {
  active?: boolean;
  toggle?: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      {...(toggle ? { "aria-pressed": active } : {})}
      disabled={loading || disabled}
      className={`min-w-7 min-h-7 p-1.5 rounded-md text-slate hover:text-ink hover:bg-offwhite transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        active ? "bg-blue-faint text-blue" : ""
      }`}
    >
      {children}
    </button>
  );
}

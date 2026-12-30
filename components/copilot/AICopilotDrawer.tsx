"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Sparkles,
  X,
  Send,
  Loader2,
  Bot,
  User as UserIcon,
  RefreshCw,
  FileText,
  Copy,
  Check,
  Zap,
  TrendingUp,
  ListTodo,
  Database,
  ThumbsUp,
  ThumbsDown,
  Layers,
  FileCheck,
  Rocket,
  ExternalLink,
  AlertCircle,
  Square,
  MessageSquarePlus,
  History,
  Trash2,
  MessageSquare,
} from "lucide-react";
import { CitationBadge } from "./CitationBadge";
import { MarkdownContent } from "./MarkdownContent";
import { BoardActionReceipts } from "./BoardActionReceipts";
import type { ExecutedBoardAction } from "@/lib/ai/board-action-executor";
import type { TaskAssigneeSimple } from "@/types/board";
import { useBoardStore } from "@/store/board-store";
import { useModalA11y } from "@/hooks/useModalA11y";
import { useClipboard } from "@/hooks/useClipboard";
import { AnimatePresence, motion } from "motion/react";
import { MOTION_DURATION, MOTION_EASE, MOTION_SPRING } from "@/lib/motion";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface AICopilotDrawerProps {
  workspaceId: string;
  plan?: string | null;
  aiCreditsUsed?: number;
  aiCreditsMax?: number;
  isOpen?: boolean;
  showFloatingTrigger?: boolean;
  onClose?: () => void;
  onOpen?: () => void;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Array<{
    id?: string;
    entityType: string;
    entityId: string;
    title: string;
    snippet?: string;
    url?: string;
  }>;
  boardActions?: ExecutedBoardAction[];
  createdAt?: string;
}

interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  _count?: { messages: number };
}

interface IndexStats {
  documentsCount: number;
  goalsCount: number;
  milestonesCount: number;
  tasksCount: number;
  totalChunks: number;
  lastIndexedAt: string | null;
}

type CopilotTab = "chat" | "executive" | "standup" | "knowledge" | "roadmap";

interface GoalOption {
  id: string;
  title: string;
}

interface RoadmapMilestone {
  title: string;
  description: string;
  targetDate: string;
  suggestedTasks?: string[];
  tasks?: unknown[];
  suggested_tasks?: unknown[];
  dependsOn?: number[];
}

interface TabError {
  message: string;
  isUpgrade?: boolean;
}

function parseInlineMarkdownToTiptap(text: string): Array<Record<string, unknown>> {
  const cleaned = text.replace(
    /\[\[cite:(?:document|goal|milestone|task|comment):[^:]+:([^\]]+)\]\]/gi,
    "$1"
  );
  const nodes: Array<Record<string, unknown>> = [];
  const regex = /(\*\*[^*]+\*\*)|(`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    if (match.index > lastIdx) {
      nodes.push({ type: "text", text: cleaned.slice(lastIdx, match.index) });
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push({ type: "text", text: token.slice(2, -2), marks: [{ type: "bold" }] });
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push({ type: "text", text: token.slice(1, -1), marks: [{ type: "code" }] });
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < cleaned.length) {
    nodes.push({ type: "text", text: cleaned.slice(lastIdx) });
  }
  return nodes.length > 0 ? nodes : [{ type: "text", text: " " }];
}

function markdownToTiptapDoc(markdown: string) {
  const lines = markdown.split(/\r?\n/);
  const content: Array<Record<string, unknown>> = [];
  let bulletItems: Array<Record<string, unknown>> = [];

  const flushBullets = () => {
    if (bulletItems.length > 0) {
      content.push({ type: "bulletList", content: bulletItems });
      bulletItems = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushBullets();
      continue;
    }
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      flushBullets();
      content.push({
        type: "heading",
        attrs: { level: headingMatch[1].length },
        content: parseInlineMarkdownToTiptap(headingMatch[2]),
      });
      continue;
    }
    const bulletMatch = /^[-*•]\s+(.+)$/.exec(line);
    if (bulletMatch) {
      bulletItems.push({
        type: "listItem",
        content: [{ type: "paragraph", content: parseInlineMarkdownToTiptap(bulletMatch[1]) }],
      });
      continue;
    }
    flushBullets();
    content.push({
      type: "paragraph",
      content: parseInlineMarkdownToTiptap(line),
    });
  }

  flushBullets();
  return {
    type: "doc",
    content: content.length > 0 ? content : [{ type: "paragraph", content: [{ type: "text", text: "" }] }],
  };
}

function ProgressiveStepIndicator({
  steps,
  intervalMs = 1800,
}: {
  steps: string[];
  intervalMs?: number;
}) {
  const [currentStep, setCurrentStep] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentStep((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, intervalMs);
    return () => clearInterval(timer);
  }, [steps.length, intervalMs]);

  return (
    <div className="py-8 flex flex-col items-center justify-center text-center space-y-3.5 animate-in fade-in duration-200">
      <div className="w-10 h-10 rounded-2xl bg-blue/10 flex items-center justify-center text-blue">
        <Sparkles size={20} className="animate-spin text-blue" style={{ animationDuration: "3s" }} />
      </div>
      <div className="space-y-1.5 max-w-70">
        <p className="text-xs font-medium text-slate-700 transition-all duration-300">
          {steps[currentStep]}
        </p>
        <div className="flex justify-center gap-1.5 pt-1">
          {steps.map((_, i) => (
            <div
              key={i}
              className={`h-1 rounded-full transition-all duration-500 ${
                i === currentStep
                  ? "w-6 bg-blue"
                  : i < currentStep
                  ? "w-2 bg-blue/50"
                  : "w-2 bg-slate-200"
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function applyBoardActionsToStore(actions: ExecutedBoardAction[]) {
  try {
    const store = useBoardStore.getState();
    for (const act of actions) {
      if (!act.success) continue;

      if (act.action === "delete_milestone") {
        const milestoneId = act.entityId;
        const items = store.getAllItems();
        const linkedItem = items.find(
          (i) => i.linkedMilestoneId === milestoneId || i.linkedMilestone?.id === milestoneId
        );
        if (linkedItem) {
          store.removeItem(linkedItem.id);
        }
      } else if (act.action === "delete_task") {
        const taskId = act.entityId;
        const items = store.getAllItems();
        for (const item of items) {
          if (item.linkedMilestone?.tasks?.some((t) => t.id === taskId)) {
            store.removeTaskFromMilestone(item.linkedMilestone.id, taskId);
          }
        }
      } else if (act.action === "assign_task") {
        const taskId = act.entityId;
        const milestoneId = String(act.details?.milestoneId || "");
        const assignees = (act.details?.assignees as TaskAssigneeSimple[] | undefined) ?? [];
        if (milestoneId) {
          store.updateTaskInMilestone(milestoneId, taskId, { assignees });
        } else {
          const items = store.getAllItems();
          for (const item of items) {
            if (item.linkedMilestone?.tasks?.some((t) => t.id === taskId)) {
              store.updateTaskInMilestone(item.linkedMilestone.id, taskId, { assignees });
            }
          }
        }
      } else if (act.action === "update_task") {
        const taskId = act.entityId;
        const milestoneId = String(act.details?.milestoneId || "");
        const updates = (act.details?.updates as Record<string, unknown>) || {};
        if (milestoneId) {
          store.updateTaskInMilestone(milestoneId, taskId, updates as never);
        } else {
          const items = store.getAllItems();
          for (const item of items) {
            if (item.linkedMilestone?.tasks?.some((t) => t.id === taskId)) {
              store.updateTaskInMilestone(item.linkedMilestone.id, taskId, updates as never);
            }
          }
        }
      } else if (act.action === "create_task") {
        const taskId = act.entityId;
        const milestoneId = String(act.details?.milestoneId || "");
        if (milestoneId && taskId) {
          store.addTaskToMilestone(milestoneId, {
            id: taskId,
            title: act.entityTitle,
            status: "todo",
            priority: String(act.details?.priority || "medium"),
            storyPoints: null,
            assignees: (act.details?.assignees as TaskAssigneeSimple[] | undefined) ?? [],
            dueDate: null,
          });
        }
      }
    }
  } catch (err) {
    console.error("[applyBoardActionsToStore] Failed to update board store:", err);
  }
}

export function AICopilotDrawer({
  workspaceId,
  plan = "free",
  aiCreditsUsed = 0,
  aiCreditsMax = 10,
  isOpen: externalIsOpen,
  showFloatingTrigger = true,
  onClose: externalOnClose,
  onOpen: externalOnOpen,
}: AICopilotDrawerProps) {
  const router = useRouter();
  const [isMac, setIsMac] = useState(false);

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      const platform = navigator.platform || navigator.userAgent || "";
      setIsMac(/mac|iphone|ipad|ipod/i.test(platform));
    }
  }, []);
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = externalIsOpen !== undefined;
  const isOpen = isControlled ? externalIsOpen : internalOpen;

  const handleOpen = useCallback(() => {
    if (isControlled) {
      externalOnOpen?.();
    } else {
      setInternalOpen(true);
    }
  }, [isControlled, externalOnOpen]);

  const handleClose = useCallback(() => {
    if (isControlled) {
      externalOnClose?.();
    } else {
      setInternalOpen(false);
    }
  }, [isControlled, externalOnClose]);

  const toggleOpen = useCallback(() => {
    if (isOpen) {
      handleClose();
    } else {
      handleOpen();
    }
  }, [isOpen, handleClose, handleOpen]);

  const handleUndoSuccess = useCallback(
    (action: ExecutedBoardAction) => {
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("visionboard:board-updated", { detail: { action, undone: true } })
        );
      }
      router.refresh();
    },
    [router]
  );

  const [activeTab, setActiveTab] = useState<CopilotTab>("chat");
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { statusMessage: copyStatusMessage, copy: copyText } = useClipboard();
  const copilotTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const copilotPanelRefs = useRef<Record<CopilotTab, HTMLDivElement | null>>({
    chat: null,
    executive: null,
    standup: null,
    knowledge: null,
    roadmap: null,
  });
  const [feedbackByMsg, setFeedbackByMsg] = useState<Record<string, "up" | "down">>({});
  const [chatError, setChatError] = useState<TabError | null>(null);

  // Conversation History State
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [loadingConversationId, setLoadingConversationId] = useState<string | null>(null);
  const [deletingConversationId, setDeletingConversationId] = useState<string | null>(null);

  // Executive Summary State
  const [execSummary, setExecSummary] = useState<string>("");
  const [execLoading, setExecLoading] = useState(false);
  const [execError, setExecError] = useState<TabError | null>(null);
  const [execSavedDocId, setExecSavedDocId] = useState<string | null>(null);
  const [savingDoc, setSavingDoc] = useState(false);

  // Standup State
  const [standupText, setStandupText] = useState<string>("");
  const [standupLoading, setStandupLoading] = useState(false);
  const [standupError, setStandupError] = useState<TabError | null>(null);

  // Knowledge Index Stats
  const [indexStats, setIndexStats] = useState<IndexStats | null>(null);
  const [indexLoading, setIndexLoading] = useState(false);
  const [indexError, setIndexError] = useState<TabError | null>(null);
  const [isSyncingKnowledge, setIsSyncingKnowledge] = useState(false);
  const [syncSuccess, setSyncSuccess] = useState(false);
  const [syncError, setSyncError] = useState<TabError | null>(null);

  // Roadmap Generator State
  const [roadmapInput, setRoadmapInput] = useState("");
  const [roadmapLoading, setRoadmapLoading] = useState(false);
  const [roadmapError, setRoadmapError] = useState("");
  const [roadmapIsUpgrade, setRoadmapIsUpgrade] = useState(false);
  const [roadmapResult, setRoadmapResult] = useState<{
    goalTitle?: string;
    goalObjective?: string;
    milestones: RoadmapMilestone[];
    generationId: string;
  } | null>(null);
  const [roadmapCommitGoalId, setRoadmapCommitGoalId] = useState<string | null>(null);
  const [roadmapCommitLoading, setRoadmapCommitLoading] = useState(false);
  const [roadmapAppliedGoal, setRoadmapAppliedGoal] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [workspaceGoals, setWorkspaceGoals] = useState<GoalOption[]>([]);
  const [goalsLoading, setGoalsLoading] = useState(false);

  // Credits (synced with server prop updates)
  const [creditsUsed, setCreditsUsed] = useState(aiCreditsUsed);
  useEffect(() => {
    setCreditsUsed(aiCreditsUsed);
  }, [aiCreditsUsed]);

  const isUnlimitedCredits = aiCreditsMax < 0;
  const isCreditsExhausted = !isUnlimitedCredits && aiCreditsMax > 0 && creditsUsed >= aiCreditsMax;
  const isCreditsLow =
    !isUnlimitedCredits && aiCreditsMax > 0 && !isCreditsExhausted && creditsUsed / aiCreditsMax >= 0.8;

  const drawerRef = useRef<HTMLDivElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const appliedActionIdsRef = useRef<Set<string>>(new Set());

  const chatAbortRef = useRef<AbortController | null>(null);
  const execAbortRef = useRef<AbortController | null>(null);
  const standupAbortRef = useRef<AbortController | null>(null);
  const roadmapAbortRef = useRef<AbortController | null>(null);

  // Accessible Escape close + initial focus (trapFocus: false so desktop users can Tab back to the board per dialog Rule 2)
  useModalA11y(drawerRef, handleClose, isOpen, {
    initialFocusRef: activeTab === "chat" ? inputRef : undefined,
    lockScroll: false,
    trapFocus: false,
  });

  // Keyboard shortcut listener (Ctrl+J or Cmd+J only; Escape handled by useModalA11y)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggleOpen();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleOpen]);

  // Abort active requests on unmount
  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
      execAbortRef.current?.abort();
      standupAbortRef.current?.abort();
      roadmapAbortRef.current?.abort();
    };
  }, []);

  // Track whether user is near the bottom so streaming doesn't hijack scroll
  const handleMessagesScroll = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    shouldAutoScrollRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
  };

  // Scroll to bottom on new message only when near bottom
  useEffect(() => {
    if (activeTab === "chat" && shouldAutoScrollRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, activeTab]);

  // Reset conversation ("New Chat")
  const handleNewChat = () => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsStreaming(false);
    setMessages([]);
    setConversationId(undefined);
    setChatError(null);
    setFeedbackByMsg({});
    setShowHistory(false);
    shouldAutoScrollRef.current = true;
    inputRef.current?.focus();
  };

  // Fetch recent conversation history for this workspace
  const fetchConversations = useCallback(async () => {
    setConversationsLoading(true);
    try {
      const res = await fetch(
        `/api/ai/copilot/conversations?workspaceId=${encodeURIComponent(workspaceId)}`
      );
      if (res.ok) {
        const data = await res.json();
        setConversations(Array.isArray(data.conversations) ? data.conversations : []);
      }
    } catch {
      // Non-fatal
    } finally {
      setConversationsLoading(false);
    }
  }, [workspaceId]);

  // Resume a past conversation
  const handleSelectConversation = async (id: string) => {
    if (loadingConversationId) return;
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsStreaming(false);
    setLoadingConversationId(id);
    setChatError(null);
    try {
      const res = await fetch(
        `/api/ai/copilot/conversations?workspaceId=${encodeURIComponent(workspaceId)}&id=${encodeURIComponent(id)}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.conversation) {
        setChatError({ message: data.error || "Failed to load conversation." });
        return;
      }
      const rawMessages = Array.isArray(data.conversation.messages)
        ? data.conversation.messages
        : [];
      const loadedMessages: Message[] = rawMessages
        .filter((m: { role?: string }) => m.role === "user" || m.role === "assistant")
        .map(
          (m: {
            id: string;
            role: "user" | "assistant";
            content: string;
            citations?: Message["citations"];
            createdAt?: string;
          }) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            citations: Array.isArray(m.citations) ? m.citations : undefined,
            createdAt: m.createdAt,
          })
        );
      setConversationId(data.conversation.id);
      setMessages(loadedMessages);
      setFeedbackByMsg({});
      setShowHistory(false);
      shouldAutoScrollRef.current = true;
    } catch {
      setChatError({ message: "Network error while loading conversation." });
    } finally {
      setLoadingConversationId(null);
    }
  };

  // Delete a past conversation
  const handleDeleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (deletingConversationId) return;
    setDeletingConversationId(id);
    try {
      const res = await fetch(
        `/api/ai/copilot/conversations?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (conversationId === id) {
          handleNewChat();
        }
      }
    } catch {
      // Non-fatal
    } finally {
      setDeletingConversationId(null);
    }
  };

  // Persist thumbs-up / thumbs-down feedback on assistant responses
  const handleFeedback = async (msgId: string, rating: "up" | "down") => {
    setFeedbackByMsg((prev) => ({ ...prev, [msgId]: rating }));
    try {
      await fetch("/api/ai/copilot/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          messageId: msgId,
          accepted: rating === "up",
        }),
      });
    } catch {
      // Keep optimistic state on transient network failure
    }
  };

  // Fetch index stats when drawer opens or knowledge tab is clicked
  const fetchIndexStats = useCallback(async () => {
    setIndexLoading(true);
    setIndexError(null);
    try {
      const res = await fetch(`/api/ai/copilot/index?workspaceId=${workspaceId}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setIndexStats(data.stats);
      } else {
        setIndexError({
          message: data.error || "Failed to load knowledge index statistics.",
          isUpgrade: res.status === 403,
        });
      }
    } catch {
      setIndexError({ message: "Network error while loading knowledge index statistics." });
    } finally {
      setIndexLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (isOpen) {
      fetchIndexStats();
      fetchConversations();
    }
  }, [isOpen, fetchIndexStats, fetchConversations]);

  // Re-index Workspace Knowledge
  const handleSyncKnowledge = async () => {
    setIsSyncingKnowledge(true);
    setSyncSuccess(false);
    setSyncError(null);
    try {
      const res = await fetch("/api/ai/copilot/index", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setIndexStats(data.stats);
        setIndexError(null);
        setSyncSuccess(true);
        setTimeout(() => setSyncSuccess(false), 3500);
      } else {
        setSyncError({
          message: data.error || "Failed to re-index workspace knowledge.",
          isUpgrade: res.status === 403,
        });
      }
    } catch {
      setSyncError({ message: "Network error while synchronizing workspace knowledge." });
    } finally {
      setIsSyncingKnowledge(false);
    }
  };

  const applyBoardActionsDeduped = useCallback(
    (actions: ExecutedBoardAction[]) => {
      const fresh = actions.filter((a) => {
        if (!a.id) return true;
        if (appliedActionIdsRef.current.has(a.id)) return false;
        appliedActionIdsRef.current.add(a.id);
        return true;
      });
      if (fresh.length === 0) return;
      applyBoardActionsToStore(fresh);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("visionboard:board-updated", { detail: { actions: fresh } })
        );
      }
      router.refresh();
    },
    [router]
  );

  // Stop streaming chat generation
  const handleStopChat = () => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsStreaming(false);
  };

  // Submit chat message
  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputValue).trim();
    if (!text || isStreaming) return;

    setInputValue("");
    setChatError(null);
    shouldAutoScrollRef.current = true;
    const userMsgId = `user-${Date.now()}`;
    const assistantMsgId = `asst-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: text },
      { id: assistantMsgId, role: "assistant", content: "", citations: [] },
    ]);

    setIsStreaming(true);
    const controller = new AbortController();
    chatAbortRef.current = controller;

    try {
      const res = await fetch("/api/ai/copilot/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          message: text,
          conversationId,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const errMessage = errJson.error || "Failed to reach AI Copilot. Please try again.";
        setChatError({ message: errMessage, isUpgrade: res.status === 403 });
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        setIsStreaming(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body stream.");

      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      let accumulatedText = "";
      let activeCitations: Array<{
        id?: string;
        entityType: string;
        entityId: string;
        title: string;
        snippet?: string;
        url?: string;
      }> = [];
      let activeBoardActions: ExecutedBoardAction[] = [];

      setCreditsUsed((c) => c + 1);

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.type === "start") {
                if (data.conversationId) setConversationId(data.conversationId);
                if (data.citations) {
                  activeCitations = data.citations;
                  setMessages((prev) =>
                    prev.map((m) => (m.id === assistantMsgId ? { ...m, citations: activeCitations } : m))
                  );
                }
              } else if (data.type === "chunk") {
                accumulatedText += data.text;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, content: accumulatedText, citations: activeCitations }
                      : m
                  )
                );
              } else if (data.type === "board_actions") {
                activeBoardActions = data.actions || [];
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, boardActions: activeBoardActions }
                      : m
                  )
                );
                applyBoardActionsDeduped(activeBoardActions);
              } else if (data.type === "done") {
                if (data.conversationId) setConversationId(data.conversationId);
                void fetchConversations();
                if (data.boardActions && data.boardActions.length > 0) {
                  activeBoardActions = data.boardActions;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, boardActions: activeBoardActions }
                        : m
                    )
                  );
                  applyBoardActionsDeduped(activeBoardActions);
                }
              } else if (data.type === "error") {
                accumulatedText += `\n\n⚠️ ${data.error}`;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, content: accumulatedText }
                      : m
                  )
                );
              }
            } catch {}
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId && !m.content
              ? { ...m, content: "_Generation stopped._" }
              : m
          )
        );
      } else {
        setChatError({ message: "Network connection interrupted. Please try again." });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId && !m.content
              ? { ...m, content: "⚠️ Network connection interrupted. Please try again." }
              : m
          )
        );
      }
    } finally {
      chatAbortRef.current = null;
      setIsStreaming(false);
    }
  };

  // Generate Executive Summary
  const handleGenerateExecutiveSummary = async () => {
    setExecLoading(true);
    setExecSavedDocId(null);
    setExecError(null);
    const controller = new AbortController();
    execAbortRef.current = controller;
    try {
      const res = await fetch("/api/ai/copilot/executive-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setExecSummary(data.summary);
        setCreditsUsed((c) => c + 1);
      } else {
        setExecError({
          message: data.error || "Failed to generate executive briefing.",
          isUpgrade: res.status === 403,
        });
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setExecError({ message: "Network error while generating executive briefing." });
      }
    } finally {
      execAbortRef.current = null;
      setExecLoading(false);
    }
  };

  // Save already-generated Executive Summary directly to POST /api/documents (0 extra AI credits!)
  const handleSaveExecToDoc = async () => {
    if (!execSummary || savingDoc) return;
    setSavingDoc(true);
    setExecError(null);
    try {
      const docTitle = `Executive Briefing — ${new Date().toISOString().split("T")[0]}`;
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: docTitle,
          content: markdownToTiptapDoc(execSummary),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.document?.id) {
        setExecSavedDocId(data.document.id);
      } else {
        setExecError({
          message: data.error || "Failed to save briefing to Docs.",
          isUpgrade: res.status === 403,
        });
      }
    } catch {
      setExecError({ message: "Network error while saving briefing to Docs." });
    } finally {
      setSavingDoc(false);
    }
  };

  // Generate Standup
  const handleGenerateStandup = async () => {
    setStandupLoading(true);
    setStandupError(null);
    const controller = new AbortController();
    standupAbortRef.current = controller;
    try {
      const res = await fetch("/api/ai/copilot/standup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setStandupText(data.standup);
        setCreditsUsed((c) => c + 1);
      } else {
        setStandupError({
          message: data.error || "Failed to generate daily standup.",
          isUpgrade: res.status === 403,
        });
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setStandupError({ message: "Network error while generating daily standup." });
      }
    } finally {
      standupAbortRef.current = null;
      setStandupLoading(false);
    }
  };

  const copyToClipboard = async (text: string, id: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const COPILOT_TABS: CopilotTab[] = ["chat", "executive", "standup", "knowledge", "roadmap"];

  const selectCopilotTab = useCallback((tab: CopilotTab, idx?: number, focus = false) => {
    setActiveTab(tab);
    const targetIdx = idx ?? COPILOT_TABS.indexOf(tab);
    const btn = copilotTabRefs.current[targetIdx];
    if (btn) {
      if (focus) btn.focus();
      btn.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, []);

  const handleCopilotTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % COPILOT_TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + COPILOT_TABS.length) % COPILOT_TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = COPILOT_TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      selectCopilotTab(COPILOT_TABS[nextIdx], nextIdx, true);
    }
  };

  // Support hidden="until-found" beforematch so browser Find-in-Page switches to matching tab
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    for (const tab of COPILOT_TABS) {
      const panel = copilotPanelRefs.current[tab];
      if (!panel) continue;
      if (activeTab === tab) {
        panel.removeAttribute("hidden");
      } else {
        panel.setAttribute("hidden", "until-found");
      }
      const onBeforeMatch = () => {
        selectCopilotTab(tab);
      };
      panel.addEventListener("beforematch", onBeforeMatch);
      cleanups.push(() => panel.removeEventListener("beforematch", onBeforeMatch));
    }
    return () => cleanups.forEach((fn) => fn());
  }, [activeTab, selectCopilotTab]);

  // ── Roadmap Generator Handlers ──

  const fetchWorkspaceGoals = useCallback(async () => {
    setGoalsLoading(true);
    try {
      const res = await fetch(`/api/goals?workspaceId=${workspaceId}`);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : data.goals ?? [];
        setWorkspaceGoals(
          list
            .filter((g: { id?: string; title?: string }) => g.id && g.title)
            .map((g: { id: string; title: string }) => ({ id: g.id, title: g.title }))
        );
      }
    } catch {
    } finally {
      setGoalsLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (isOpen && activeTab === "roadmap") {
      fetchWorkspaceGoals();
    }
  }, [isOpen, activeTab, fetchWorkspaceGoals]);

  const handleGenerateRoadmap = async () => {
    const description = roadmapInput.trim();
    if (!description || description.length < 20 || roadmapLoading) return;

    setRoadmapLoading(true);
    setRoadmapError("");
    setRoadmapIsUpgrade(false);
    setRoadmapAppliedGoal(null);
    setRoadmapResult(null);

    const controller = new AbortController();
    roadmapAbortRef.current = controller;

    try {
      const res = await fetch("/api/ai/roadmap-generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, text: description }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRoadmapError(data.error ?? "Failed to generate roadmap.");
        setRoadmapIsUpgrade(res.status === 403);
      } else {
        setRoadmapResult({
          goalTitle: data.goalTitle,
          goalObjective: data.goalObjective,
          milestones: data.milestones ?? [],
          generationId: data.generationId,
        });
        setCreditsUsed((c) => c + 1);
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setRoadmapError("Network error while generating roadmap.");
      }
    } finally {
      roadmapAbortRef.current = null;
      setRoadmapLoading(false);
    }
  };

  const handleCommitRoadmap = async (opts?: { resume?: boolean }) => {
    if (!roadmapResult || roadmapCommitLoading) return;
    setRoadmapCommitLoading(true);
    setRoadmapError("");
    const resume = Boolean(opts?.resume);
    try {
      const payload: Record<string, unknown> = {
        generationId: roadmapResult.generationId,
        milestones: roadmapResult.milestones,
      };
      if (resume) {
        payload.resume = true;
      } else if (roadmapCommitGoalId && roadmapCommitGoalId !== "new") {
        payload.goalId = roadmapCommitGoalId;
      } else {
        payload.newGoal = {
          title: roadmapResult.goalTitle ?? "New Roadmap Goal",
          objective: roadmapResult.goalObjective,
          status: "active",
        };
      }

      const res = await fetch("/api/ai/roadmap-generator/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && data.resumable && !resume) {
          setRoadmapError(
            data.error +
              ` (${data.appliedCount ?? 0}/${data.totalMilestones} milestones applied). You can resume to add the remaining ones.`
          );
          if (data.existingGoalId) setRoadmapCommitGoalId(data.existingGoalId);
        } else if (res.status === 409 && data.skippedAll) {
          setRoadmapError(data.error);
          if (data.goal) {
            setRoadmapAppliedGoal({ id: data.goal.id, title: data.goal.title });
          }
        } else {
          setRoadmapError(data.error ?? "Failed to apply roadmap to board.");
        }
      } else {
        setRoadmapAppliedGoal({
          id: data.goal.id,
          title: data.goal.title,
        });
        if (data.resumed) {
          router.refresh();
        } else {
          router.refresh();
        }
      }
    } catch {
      setRoadmapError("Network error while applying roadmap.");
    } finally {
      setRoadmapCommitLoading(false);
    }
  };

  const QUICK_PROMPTS = [
    "What are our most critical open blockers?",
    "Summarize all active OKRs & goals",
    "Draft a PRD based on workspace docs",
    "Which milestones are at risk of delay?",
  ];

  return (
    <>
      {/* ── Floating Launcher Button (only rendered when parent doesn't host a header button) ── */}
      <AnimatePresence>
        {showFloatingTrigger && !isOpen && (
          <motion.button
            initial={{ opacity: 0, scale: 0.9, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 8 }}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            transition={{ duration: MOTION_DURATION.base, ease: MOTION_EASE.out }}
            onClick={handleOpen}
            className="fixed bottom-6 right-6 z-40 flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-full shadow-lg hover:shadow-xl cursor-pointer group"
            title={`Open AI Copilot (${isMac ? "⌘J" : "Ctrl+J"})`}
          >
            <div className="relative">
              <Sparkles size={18} className="animate-pulse" aria-hidden="true" />
              <span className="absolute -top-1 -right-1 w-2 h-2 bg-emerald-400 rounded-full ring-2 ring-blue-600" />
            </div>
            <span className="text-xs font-semibold tracking-wide">AI Copilot</span>
            <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded font-mono hidden sm:inline">
              {isMac ? "⌘J" : "Ctrl+J"}
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* ── Backdrop for mobile ── */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: MOTION_DURATION.base, ease: MOTION_EASE.out }}
            className="fixed inset-0 z-40 bg-black/30 backdrop-blur-xs md:hidden"
            onClick={handleClose}
          />
        )}
      </AnimatePresence>

      {/* ── Slide-Over Drawer (non-modal on desktop per dialog Rule 2) ── */}
      <div
        ref={drawerRef}
        role="dialog"
        aria-label="AI Copilot"
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={`fixed top-0 right-0 bottom-0 z-50 w-full sm:w-[460px] md:w-[500px] bg-white border-l border-border shadow-2xl flex flex-col transform transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* ── Header ── */}
        <div className="p-4 border-b border-border bg-gradient-to-r from-blue-50/70 via-indigo-50/40 to-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue to-indigo-600 flex items-center justify-center text-white shadow-sm shadow-blue/30">
              <Bot size={18} aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-ink">VisionBoard Copilot</h2>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-blue-100 text-blue">
                  RAG Active
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                    isCreditsExhausted
                      ? "bg-red-50 text-danger border-red-200"
                      : isCreditsLow
                      ? "bg-amber-50 text-amber-700 border-amber-200"
                      : "bg-offwhite text-slate-600 border-border"
                  }`}
                >
                  <Zap size={10} className="text-amber-500" aria-hidden="true" />
                  {isUnlimitedCredits ? "Unlimited credits" : `${creditsUsed}/${aiCreditsMax}`}
                </span>
              </div>
              <p className="text-[11px] text-slate">
                Semantic multi-document workspace intelligence
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {activeTab === "chat" && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowHistory((prev) => {
                      const next = !prev;
                      if (next) void fetchConversations();
                      return next;
                    });
                  }}
                  aria-expanded={showHistory}
                  aria-label="Toggle chat history"
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    showHistory
                      ? "bg-blue-100 text-blue"
                      : "text-slate hover:text-blue hover:bg-blue-50/70"
                  }`}
                  title="Past conversations"
                >
                  <History size={14} aria-hidden="true" />
                  <span className="hidden sm:inline">History</span>
                  {conversations.length > 0 && (
                    <span className="text-[10px] bg-blue/10 text-blue px-1 rounded-full tabular-nums">
                      {conversations.length}
                    </span>
                  )}
                </button>
                {(messages.length > 0 || conversationId || showHistory) && (
                  <button
                    type="button"
                    onClick={handleNewChat}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate hover:text-blue hover:bg-blue-50/70 transition-colors cursor-pointer"
                    title="Start a new chat conversation"
                  >
                    <MessageSquarePlus size={14} aria-hidden="true" />
                    <span className="hidden sm:inline">New Chat</span>
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close AI Copilot"
              className="p-1.5 rounded-lg text-slate-400 hover:text-ink hover:bg-black/5 transition-colors cursor-pointer"
              title="Close Copilot (Esc)"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* ── Navigation Tabs — full width so all 5 tabs fit without clipping or horizontal scrollbar ── */}
        <div className="px-3 py-2 bg-offwhite border-b border-border/80 shrink-0">
          <div
            role="tablist"
            aria-label="Copilot tools"
            className="grid grid-cols-5 gap-1"
          >
            {([
              { id: "chat" as const, label: "Chat", Icon: Bot },
              { id: "executive" as const, label: "Brief", Icon: TrendingUp },
              { id: "standup" as const, label: "Standup", Icon: ListTodo },
              { id: "knowledge" as const, label: "Sync", Icon: Database },
              { id: "roadmap" as const, label: "Roadmap", Icon: Rocket },
            ]).map(({ id, label, Icon }, idx) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  ref={(el) => { copilotTabRefs.current[idx] = el; }}
                  id={`copilot-tab-${id}`}
                  type="button"
                  role="tab"
                  data-pill-tab=""
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => selectCopilotTab(id, idx)}
                  onKeyDown={(e) => handleCopilotTabKeyDown(e, idx)}
                  className={`relative px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
                    isActive
                      ? "text-white"
                      : "text-slate hover:text-ink hover:bg-slate-200/60"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="copilot-tab-active-pill"
                      transition={MOTION_SPRING.snappy}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-lg bg-blue shadow-xs"
                    />
                  )}
                  <Icon size={12} className="relative z-10" aria-hidden="true" />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
          {(isCreditsLow || isCreditsExhausted) && (
            <div className="mt-1.5 text-right text-[11px]">
              <Link
                href={`/workspace/${workspaceId}/settings`}
                className="font-semibold text-blue hover:underline"
              >
                Upgrade plan for more AI credits →
              </Link>
            </div>
          )}
        </div>

        {/* ── Tab Content (kept in DOM with hidden="until-found" for Find-in-Page) ── */}
        <span role="status" className="sr-only">
          {copyStatusMessage}
        </span>

        {/* TAB 1: Chat & Q&A (no padding/bg on panel itself so hidden="until-found" renders no empty strip per tabs guide) */}
        <div
          ref={(el) => { copilotPanelRefs.current.chat = el; }}
          role="tabpanel"
          aria-labelledby="copilot-tab-chat"
          {...(activeTab !== "chat" ? ({ hidden: "until-found" } as unknown as React.HTMLAttributes<HTMLDivElement>) : {})}
          className={activeTab === "chat" ? "flex-1 flex flex-col min-h-0" : ""}
        >
          <div className="flex-1 flex flex-col min-h-0 bg-white">
            {/* Collapsible Conversation History Panel */}
            {showHistory && (
              <div className="border-b border-border bg-offwhite/80 px-3 py-2.5 max-h-64 overflow-y-auto shrink-0 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Recent Conversations
                  </span>
                  <button
                    type="button"
                    onClick={handleNewChat}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue hover:underline cursor-pointer"
                  >
                    <MessageSquarePlus size={12} aria-hidden="true" />
                    New Chat
                  </button>
                </div>

                {conversationsLoading && conversations.length === 0 ? (
                  <div className="flex items-center gap-2 py-3 text-xs text-slate">
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                    <span>Loading conversations…</span>
                  </div>
                ) : conversations.length === 0 ? (
                  <p className="text-xs text-slate py-2">
                    No past conversations yet. Start a chat below!
                  </p>
                ) : (
                  <div className="space-y-1">
                    {conversations.map((conv) => {
                      const isCurrent = conv.id === conversationId;
                      const isLoadingThis = loadingConversationId === conv.id;
                      const isDeletingThis = deletingConversationId === conv.id;
                      return (
                        <div
                          key={conv.id}
                          onClick={() => void handleSelectConversation(conv.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              void handleSelectConversation(conv.id);
                            }
                          }}
                          className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                            isCurrent
                              ? "bg-blue-50 border-blue/40 text-blue"
                              : "bg-white border-border/70 text-ink hover:border-blue/40 hover:bg-blue-50/40"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {isLoadingThis ? (
                              <Loader2 size={13} className="animate-spin shrink-0 text-blue" aria-hidden="true" />
                            ) : (
                              <MessageSquare size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium truncate">
                                {conv.title || "Untitled Chat"}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {conv._count?.messages ?? 0} messages
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Delete conversation ${conv.title || "Untitled Chat"}`}
                            disabled={isDeletingThis}
                            onClick={(e) => void handleDeleteConversation(conv.id, e)}
                            className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0 cursor-pointer disabled:opacity-40"
                            title="Delete conversation"
                          >
                            {isDeletingThis ? (
                              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <Trash2 size={12} aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Message History */}
            <div
              ref={messagesScrollRef}
              onScroll={handleMessagesScroll}
              className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar"
            >
              {messages.length === 0 && (
                <div className="h-full flex flex-col justify-center items-center text-center p-6 space-y-4 my-auto">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue shadow-inner shrink-0">
                    <Sparkles size={22} aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-ink">
                      Ask anything about this workspace
                    </h3>
                    <p className="text-xs text-slate mt-1 max-w-xs leading-relaxed">
                      I have vectorized all PRDs, OKRs, milestone roadmaps, tasks, and discussions across this workspace.
                    </p>
                  </div>

                  <div className="w-full pt-2 space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 text-left">
                      Suggested Questions
                    </p>
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        onClick={() => handleSendMessage(prompt)}
                        className="w-full text-left text-xs p-2.5 rounded-xl border border-border/80 hover:border-blue/50 hover:bg-blue-50/50 text-slate-700 hover:text-blue transition-all cursor-pointer flex items-center justify-between group"
                      >
                        <span>{prompt}</span>
                        <Zap size={12} className="opacity-0 group-hover:opacity-100 text-blue shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-3 text-xs leading-relaxed ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  {msg.role === "assistant" && (
                    <div className="w-7 h-7 rounded-xl bg-blue-50 border border-blue-200 text-blue flex items-center justify-center shrink-0 mt-0.5">
                      <Bot size={14} />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${
                      msg.role === "user"
                        ? "bg-blue text-white rounded-br-xs"
                        : "bg-offwhite border border-border/80 text-ink rounded-bl-xs"
                    }`}
                  >
                    {/* Assistant message content with citation badges */}
                    {msg.role === "assistant" ? (
                      <div className="space-y-2">
                        {msg.content ? (
                          <MarkdownContent content={msg.content} workspaceId={workspaceId} />
                        ) : (
                          <div className="flex flex-col gap-2 py-1 min-w-[200px]">
                            <div className="flex items-center gap-2 text-slate-600">
                              <div className="flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-blue animate-pulse" />
                                <span className="w-1.5 h-1.5 rounded-full bg-blue animate-pulse [animation-delay:150ms]" />
                                <span className="w-1.5 h-1.5 rounded-full bg-blue animate-pulse [animation-delay:300ms]" />
                              </div>
                              <span className="text-[11px] font-medium text-slate-500">
                                Thinking and synthesizing…
                              </span>
                            </div>
                            <div className="space-y-1.5 pt-0.5">
                              <div className="h-2 w-3/4 bg-slate-200/70 rounded-full animate-pulse" />
                              <div className="h-2 w-1/2 bg-slate-200/50 rounded-full animate-pulse [animation-delay:200ms]" />
                            </div>
                          </div>
                        )}

                        {/* Board Action Receipts */}
                        {msg.boardActions && msg.boardActions.length > 0 && (
                          <BoardActionReceipts
                            actions={msg.boardActions}
                            workspaceId={workspaceId}
                            onUndoSuccess={handleUndoSuccess}
                          />
                        )}

                        {/* Citations Footer */}
                        {msg.citations && msg.citations.length > 0 && (
                          <div className="pt-2 mt-2 border-t border-border/60">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                              <Layers size={10} />
                              <span>Referenced Sources ({msg.citations.length})</span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {msg.citations.map((c, i) => (
                                <CitationBadge
                                  key={c.id || i}
                                  entityType={c.entityType}
                                  entityId={c.entityId}
                                  title={c.title}
                                  snippet={c.snippet}
                                  url={c.url}
                                  workspaceId={workspaceId}
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Actions bar for assistant message */}
                        {msg.content && (
                          <div className="flex items-center justify-between pt-1 border-t border-border/40 text-[10px] text-slate-400">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                aria-label="Copy assistant response"
                                onClick={() => void copyToClipboard(msg.content, msg.id)}
                                className="flex items-center gap-1 hover:text-ink transition-colors cursor-pointer"
                              >
                                {copiedId === msg.id ? (
                                  <>
                                    <Check size={11} className="text-emerald-600" />
                                    <span className="text-emerald-600">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={11} />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <div className="flex items-center gap-1">
                              {feedbackByMsg[msg.id] ? (
                                <span className="text-[10px] text-emerald-600 font-medium">
                                  Thanks for the feedback
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    title="Helpful"
                                    aria-label="Mark response as helpful"
                                    onClick={() => void handleFeedback(msg.id, "up")}
                                    className="p-1 hover:text-blue hover:bg-blue-50 rounded transition-colors cursor-pointer"
                                  >
                                    <ThumbsUp size={11} aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Not helpful"
                                    aria-label="Mark response as not helpful"
                                    onClick={() => void handleFeedback(msg.id, "down")}
                                    className="p-1 hover:text-red-500 hover:bg-red-50 rounded transition-colors cursor-pointer"
                                  >
                                    <ThumbsDown size={11} aria-hidden="true" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    )}
                  </div>

                  {msg.role === "user" && (
                    <div className="w-7 h-7 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                      <UserIcon size={14} />
                    </div>
                  )}
                </div>
              ))}

              {chatError && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start justify-between gap-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{chatError.message}</span>
                  </div>
                  {chatError.isUpgrade && (
                    <Link
                      href={`/workspace/${workspaceId}/settings`}
                      className="font-semibold text-blue hover:underline shrink-0"
                    >
                      Upgrade →
                    </Link>
                  )}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <div className="p-3 border-t border-border bg-offwhite shrink-0">
              {isStreaming && (
                <div className="flex justify-center mb-2">
                  <button
                    type="button"
                    onClick={handleStopChat}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-border text-xs font-medium text-ink hover:bg-red-50 hover:text-danger hover:border-red-200 rounded-full shadow-2xs transition-colors cursor-pointer"
                  >
                    <Square size={10} className="fill-current" aria-hidden="true" />
                    Stop generating
                  </button>
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="relative bg-white border border-border rounded-xl shadow-2xs focus-within:border-blue focus-within:ring-1 focus-within:ring-blue transition-all"
              >
                <textarea
                  ref={inputRef}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
                      handleSendMessage();
                    }
                  }}
                  placeholder="Ask a question or request a spec (e.g. 'Draft PRD for auth')..."
                  rows={2}
                  className="w-full text-xs text-ink placeholder:text-slate-400 p-2.5 pr-10 resize-none focus:outline-none rounded-xl"
                />
                <button
                  type="submit"
                  disabled={!inputValue.trim() || isStreaming}
                  aria-label="Send message"
                  className="absolute bottom-2 right-2 p-1.5 bg-blue text-white rounded-lg hover:bg-blue-mid disabled:opacity-40 disabled:hover:bg-blue transition-colors cursor-pointer"
                  title="Send message (Enter)"
                >
                  {isStreaming ? (
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Send size={13} aria-hidden="true" />
                  )}
                </button>
              </form>
              <div className="flex justify-between items-center mt-1.5 px-1 text-[10px] text-slate-400">
                <span>Enter to send, Shift+Enter for new line</span>
                <span>Grounds responses in workspace docs</span>
              </div>
            </div>
          </div>
        </div>

        {/* TAB 2: Executive Summary */}
        <div
          ref={(el) => { copilotPanelRefs.current.executive = el; }}
          role="tabpanel"
          aria-labelledby="copilot-tab-executive"
          {...(activeTab !== "executive" ? ({ hidden: "until-found" } as unknown as React.HTMLAttributes<HTMLDivElement>) : {})}
          className={activeTab === "executive" ? "flex-1 overflow-y-auto no-scrollbar" : ""}
        >
          <div className="p-4 space-y-4 bg-white">
            <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-100 flex items-start gap-3">
              <TrendingUp size={20} className="text-blue shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="text-xs font-bold text-ink">Weekly Executive Briefing</h3>
                <p className="text-[11px] text-slate mt-0.5">
                  Synthesizes active OKRs, milestone delivery forecasts, velocity, and blocker radar into an executive-ready briefing.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateExecutiveSummary}
                disabled={execLoading}
                className="flex-1 flex items-center justify-center gap-2 bg-blue text-white text-xs font-semibold py-2.5 px-4 rounded-xl hover:bg-blue-mid transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {execLoading ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles size={14} aria-hidden="true" />
                )}
                {execSummary ? "Regenerate Briefing" : "Generate Executive Briefing"}
              </button>

              {execLoading && (
                <button
                  type="button"
                  onClick={() => execAbortRef.current?.abort()}
                  className="flex items-center gap-1.5 border border-border px-3 py-2.5 rounded-xl text-xs font-medium text-danger hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <Square size={11} className="fill-current" aria-hidden="true" /> Stop
                </button>
              )}

              {execSummary && !execLoading && (
                <button
                  type="button"
                  onClick={() => copyToClipboard(execSummary, "exec")}
                  aria-label="Copy briefing to clipboard"
                  className="flex items-center gap-1.5 border border-border px-3 py-2.5 rounded-xl text-xs text-slate hover:text-ink hover:bg-offwhite transition-colors cursor-pointer"
                  title="Copy to Clipboard"
                >
                  {copiedId === "exec" ? (
                    <Check size={14} className="text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy size={14} aria-hidden="true" />
                  )}
                </button>
              )}
            </div>

            {execError && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start justify-between gap-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{execError.message}</span>
                </div>
                {execError.isUpgrade && (
                  <Link
                    href={`/workspace/${workspaceId}/settings`}
                    className="font-semibold text-blue hover:underline shrink-0"
                  >
                    Upgrade →
                  </Link>
                )}
              </div>
            )}

            {execLoading && (
              <ProgressiveStepIndicator
                steps={[
                  "Gathering active OKRs and recent milestones…",
                  "Analyzing milestone delivery forecasts & velocity…",
                  "Evaluating blocker radar & risk factors…",
                  "Synthesizing executive briefing…",
                ]}
              />
            )}

            {execSummary && !execLoading && (
              <div className="space-y-4">
                <div className="p-4 bg-offwhite border border-border rounded-2xl text-xs leading-relaxed">
                  <MarkdownContent content={execSummary} workspaceId={workspaceId} />
                </div>

                {/* Save as Document Action */}
                <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-blue">
                    <FileText size={16} aria-hidden="true" />
                    <span className="font-medium">Save report directly to Docs (0 credits)</span>
                  </div>

                  {execSavedDocId ? (
                    <Link
                      href={`/workspace/${workspaceId}/docs/${execSavedDocId}`}
                      className="flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline shrink-0"
                    >
                      <FileCheck size={14} aria-hidden="true" /> View Doc →
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSaveExecToDoc}
                      disabled={savingDoc}
                      className="flex items-center gap-1 text-xs font-semibold bg-blue text-white px-3 py-1.5 rounded-lg hover:bg-blue-mid transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {savingDoc ? (
                        <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <FileText size={12} aria-hidden="true" />
                      )}
                      Save to PRD / Docs
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* TAB 3: Daily Standup */}
        <div
          ref={(el) => { copilotPanelRefs.current.standup = el; }}
          role="tabpanel"
          aria-labelledby="copilot-tab-standup"
          {...(activeTab !== "standup" ? ({ hidden: "until-found" } as unknown as React.HTMLAttributes<HTMLDivElement>) : {})}
          className={activeTab === "standup" ? "flex-1 overflow-y-auto no-scrollbar" : ""}
        >
          <div className="p-4 space-y-4 bg-white">
            <div className="p-4 rounded-2xl bg-linear-to-r from-emerald-50 to-teal-50 border border-emerald-100 flex items-start gap-3">
              <ListTodo size={20} className="text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="text-xs font-bold text-ink">Daily Team Standup & Blocker Digest</h3>
                <p className="text-[11px] text-slate mt-0.5">
                  Extracts completed items from the last 48 hours, today’s in-flight work, and active impediments requiring triage.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateStandup}
                disabled={standupLoading}
                className="flex-1 flex items-center justify-center gap-2 bg-emerald-600 text-white text-xs font-semibold py-2.5 px-4 rounded-xl hover:bg-emerald-700 transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {standupLoading ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles size={14} aria-hidden="true" />
                )}
                {standupText ? "Regenerate Standup" : "Generate Daily Standup"}
              </button>

              {standupLoading && (
                <button
                  type="button"
                  onClick={() => standupAbortRef.current?.abort()}
                  className="flex items-center gap-1.5 border border-border px-3 py-2.5 rounded-xl text-xs font-medium text-danger hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <Square size={11} className="fill-current" aria-hidden="true" /> Stop
                </button>
              )}

              {standupText && !standupLoading && (
                <button
                  type="button"
                  onClick={() => copyToClipboard(standupText, "standup")}
                  aria-label="Copy standup to clipboard"
                  className="flex items-center gap-1.5 border border-border px-3 py-2.5 rounded-xl text-xs text-slate hover:text-ink hover:bg-offwhite transition-colors cursor-pointer"
                  title="Copy to Clipboard (for Slack / Teams)"
                >
                  {copiedId === "standup" ? (
                    <Check size={14} className="text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy size={14} aria-hidden="true" />
                  )}
                </button>
              )}
            </div>

            {standupError && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start justify-between gap-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{standupError.message}</span>
                </div>
                {standupError.isUpgrade && (
                  <Link
                    href={`/workspace/${workspaceId}/settings`}
                    className="font-semibold text-blue hover:underline shrink-0"
                  >
                    Upgrade →
                  </Link>
                )}
              </div>
            )}

            {standupLoading && (
              <ProgressiveStepIndicator
                steps={[
                  "Scanning today's completed and in-progress tasks…",
                  "Identifying blocked items and missing updates…",
                  "Structuring team daily digest…",
                ]}
              />
            )}

            {standupText && !standupLoading && (
              <div className="p-4 bg-offwhite border border-border rounded-2xl text-xs leading-relaxed">
                <MarkdownContent content={standupText} workspaceId={workspaceId} />
              </div>
            )}
          </div>
        </div>

        {/* TAB 4: Knowledge Base Sync */}
        <div
          ref={(el) => { copilotPanelRefs.current.knowledge = el; }}
          role="tabpanel"
          aria-labelledby="copilot-tab-knowledge"
          {...(activeTab !== "knowledge" ? ({ hidden: "until-found" } as unknown as React.HTMLAttributes<HTMLDivElement>) : {})}
          className={activeTab === "knowledge" ? "flex-1 overflow-y-auto no-scrollbar" : ""}
        >
          <div className="p-4 space-y-4 bg-white">
            <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-100 flex items-start gap-3">
              <Database size={20} className="text-purple-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="text-xs font-bold text-ink">Workspace Knowledge Index</h3>
                <p className="text-[11px] text-slate mt-0.5">
                  Semantic vector representations of your workspace PRDs, goals, roadmaps, and tasks.
                </p>
              </div>
            </div>

            {indexError ? (
              <div
                role="alert"
                className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 space-y-2.5"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="flex-1">{indexError.message}</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void fetchIndexStats()}
                    disabled={indexLoading}
                    className="inline-flex items-center gap-1.5 bg-white border border-red-200 text-red-700 font-semibold px-3 py-1.5 rounded-lg hover:bg-red-100/50 transition-colors cursor-pointer"
                  >
                    <RefreshCw size={12} className={indexLoading ? "animate-spin" : ""} aria-hidden="true" />
                    Retry
                  </button>
                  {indexError.isUpgrade && (
                    <Link
                      href={`/workspace/${workspaceId}/settings`}
                      className="font-semibold text-blue hover:underline"
                    >
                      Upgrade plan →
                    </Link>
                  )}
                </div>
              </div>
            ) : indexLoading && !indexStats ? (
              <div className="grid grid-cols-2 gap-3 animate-pulse">
                {[0, 1, 2, 3].map((k) => (
                  <div key={k} className="p-3 bg-offwhite border border-border rounded-xl h-16" />
                ))}
              </div>
            ) : (
              <>
                {/* Stats Breakdown */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 bg-offwhite border border-border rounded-xl">
                    <div className="text-[11px] text-slate">Documents & PRDs</div>
                    <div className="text-lg font-bold text-ink mt-0.5">
                      {indexStats?.documentsCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3 bg-offwhite border border-border rounded-xl">
                    <div className="text-[11px] text-slate">Goals & OKRs</div>
                    <div className="text-lg font-bold text-ink mt-0.5">
                      {indexStats?.goalsCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3 bg-offwhite border border-border rounded-xl">
                    <div className="text-[11px] text-slate">Milestones</div>
                    <div className="text-lg font-bold text-ink mt-0.5">
                      {indexStats?.milestonesCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3 bg-offwhite border border-border rounded-xl">
                    <div className="text-[11px] text-slate">Tasks & Comments</div>
                    <div className="text-lg font-bold text-ink mt-0.5">
                      {indexStats?.tasksCount ?? 0}
                    </div>
                  </div>
                </div>

                {/* Total Chunks Card */}
                <div className="p-4 bg-purple-50/50 border border-purple-100 rounded-2xl flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-purple-900">
                      Vector Chunks in Database
                    </div>
                    <div className="text-[11px] text-purple-700 mt-0.5">
                      {indexStats?.totalChunks ?? 0} embedded vector slices
                    </div>
                  </div>
                  <div className="text-xl font-bold text-purple-700">
                    {indexStats?.totalChunks ?? 0}
                  </div>
                </div>

                {/* Last Synced */}
                {indexStats?.lastIndexedAt && (
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5 px-1">
                    <div className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span>
                      Last indexed:{" "}
                      {new Date(indexStats.lastIndexedAt).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "numeric",
                      })}
                    </span>
                  </div>
                )}
              </>
            )}

            {/* Sync Action */}
            <button
              type="button"
              onClick={handleSyncKnowledge}
              disabled={isSyncingKnowledge}
              className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-xs font-semibold py-3 px-4 rounded-xl hover:from-purple-700 hover:to-indigo-700 transition-all disabled:opacity-50 cursor-pointer shadow-xs"
            >
              <RefreshCw
                size={14}
                className={isSyncingKnowledge ? "animate-spin" : ""}
                aria-hidden="true"
              />
              {isSyncingKnowledge ? "Vectorizing Workspace Knowledge…" : "Re-index Workspace Knowledge"}
            </button>

            {syncError && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start justify-between gap-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{syncError.message}</span>
                </div>
                {syncError.isUpgrade && (
                  <Link
                    href={`/workspace/${workspaceId}/settings`}
                    className="font-semibold text-blue hover:underline shrink-0"
                  >
                    Upgrade →
                  </Link>
                )}
              </div>
            )}

            {syncSuccess && (
              <div
                role="status"
                className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700 flex items-center gap-2"
              >
                <Check size={14} className="shrink-0" aria-hidden="true" />
                <span>Knowledge base synchronized and vectorized successfully!</span>
              </div>
            )}
          </div>
        </div>

        {/* TAB 5: Roadmap Generator */}
        <div
          ref={(el) => { copilotPanelRefs.current.roadmap = el; }}
          role="tabpanel"
          aria-labelledby="copilot-tab-roadmap"
          {...(activeTab !== "roadmap" ? ({ hidden: "until-found" } as unknown as React.HTMLAttributes<HTMLDivElement>) : {})}
          className={activeTab === "roadmap" ? "flex-1 overflow-y-auto no-scrollbar" : ""}
        >
          <div className="p-4 space-y-4 bg-white">
            {/* Roadmap Header Card */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-100 flex items-start gap-3">
              <Rocket size={20} className="text-orange shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-bold text-ink">AI Roadmap Synthesizer</h3>
                <p className="text-[11px] text-slate mt-0.5 leading-relaxed">
                  Describe any project, product idea, or initiative — the AI will generate a structured goal with milestones, tasks, and target dates you can apply directly to your board.
                </p>
              </div>
            </div>

            {/* Generation Input */}
            {!roadmapResult && (
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5 block">
                    Project / Initiative Description
                  </label>
                  <textarea
                    value={roadmapInput}
                    onChange={(e) => setRoadmapInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        handleGenerateRoadmap();
                      }
                    }}
                    placeholder="Describe the project or goal you want to plan. Include scope, audience, and rough timeline. e.g. 'Launch a mobile companion app for our SaaS platform with push notifications and offline support by Q1 2026...'"
                    rows={6}
                    className="w-full text-xs text-ink placeholder:text-slate-400 p-3 border border-border rounded-xl bg-white shadow-2xs focus:outline-none focus:border-orange focus:ring-1 focus:ring-orange/40 resize-none"
                  />
                  <div className="flex items-center justify-between gap-2 text-[10px] mt-1 px-1">
                    <span
                      className={
                        roadmapInput.trim().length > 0 && roadmapInput.trim().length < 20
                          ? "text-amber-600 font-medium"
                          : "text-slate-400"
                      }
                    >
                      {roadmapInput.trim().length < 20
                        ? `Enter at least 20 characters to generate a roadmap (${roadmapInput.trim().length}/20)`
                        : "Ctrl+Enter to generate"}
                    </span>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {roadmapInput.length}/2000
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGenerateRoadmap}
                    disabled={roadmapLoading || roadmapInput.trim().length < 20}
                    className="flex-1 flex items-center justify-center gap-2 bg-gradient-to-r from-orange-500 to-amber-500 text-white text-xs font-semibold py-3 px-4 rounded-xl hover:from-orange-600 hover:to-amber-600 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-xs"
                  >
                    {roadmapLoading ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles size={14} aria-hidden="true" />
                    )}
                    {roadmapLoading
                      ? "Synthesizing Roadmap with AI…"
                      : "Generate Structured Roadmap"}
                  </button>
                  {roadmapLoading && (
                    <button
                      type="button"
                      onClick={() => roadmapAbortRef.current?.abort()}
                      className="flex items-center gap-1.5 border border-border px-3 py-3 rounded-xl text-xs font-medium text-danger hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Square size={11} className="fill-current" aria-hidden="true" /> Stop
                    </button>
                  )}
                </div>

                {roadmapLoading && (
                  <ProgressiveStepIndicator
                    steps={[
                      "Parsing project objectives and scope…",
                      "Structuring sequential milestones & dependencies…",
                      "Estimating story points and target dates…",
                      "Finalizing roadmap proposal…",
                    ]}
                  />
                )}

                {roadmapError && !roadmapResult && (
                  <div
                    role="alert"
                    className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start justify-between gap-2"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{roadmapError}</span>
                    </div>
                    {roadmapIsUpgrade && (
                      <Link
                        href={`/workspace/${workspaceId}/settings`}
                        className="font-semibold text-blue hover:underline shrink-0"
                      >
                        Upgrade →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Generated Roadmap Preview */}
            {roadmapResult && (
              <div className="space-y-4">
                {/* Goal Preview Card */}
                <div className="p-3.5 rounded-2xl border border-border bg-offwhite/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600 flex items-center gap-1">
                      <FileCheck size={11} />
                      Proposed Goal
                    </div>
                    <button
                      onClick={() => {
                        setRoadmapResult(null);
                        setRoadmapError("");
                        setRoadmapAppliedGoal(null);
                      }}
                      className="text-[10px] text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                  <input
                    value={roadmapResult.goalTitle ?? ""}
                    onChange={(e) =>
                      setRoadmapResult((prev) =>
                        prev ? { ...prev, goalTitle: e.target.value } : prev
                      )
                    }
                    className="w-full text-sm font-bold text-ink p-2 border border-border/70 rounded-lg bg-white focus:outline-none focus:border-blue/60"
                  />
                  <textarea
                    value={roadmapResult.goalObjective ?? ""}
                    onChange={(e) =>
                      setRoadmapResult((prev) =>
                        prev ? { ...prev, goalObjective: e.target.value } : prev
                      )
                    }
                    rows={2}
                    className="w-full text-xs text-slate-700 p-2 border border-border/70 rounded-lg bg-white focus:outline-none focus:border-blue/60 resize-none"
                  />
                </div>

                {/* Milestones List */}
                <div className="space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-1 flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Layers size={11} />
                      Milestones & Breakdown
                    </span>
                    <span className="text-slate-400 font-normal normal-case">
                      {roadmapResult.milestones.length} milestones
                    </span>
                  </div>
                  {roadmapResult.milestones.map((ms, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl border border-border bg-white hover:border-blue/40 transition-colors space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0 w-5 h-5 rounded-full bg-gradient-to-br from-indigo-500 to-blue-500 text-white text-[10px] font-bold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <input
                            value={ms.title}
                            onChange={(e) =>
                              setRoadmapResult((prev) => {
                                if (!prev) return prev;
                                const next = [...prev.milestones];
                                next[idx] = { ...next[idx], title: e.target.value };
                                return { ...prev, milestones: next };
                              })
                            }
                            className="min-w-0 flex-1 text-xs font-semibold text-ink p-1 border border-transparent hover:border-border/70 focus:border-blue/50 rounded focus:outline-none bg-transparent"
                          />
                        </div>
                        <input
                          type="date"
                          value={ms.targetDate ? ms.targetDate.slice(0, 10) : ""}
                          onChange={(e) =>
                            setRoadmapResult((prev) => {
                              if (!prev) return prev;
                              const next = [...prev.milestones];
                              next[idx] = { ...next[idx], targetDate: e.target.value };
                              return { ...prev, milestones: next };
                            })
                          }
                          className="shrink-0 text-[10px] text-slate-600 p-1 border border-border/70 rounded bg-white focus:outline-none focus:border-blue/50"
                        />
                      </div>
                      <textarea
                        value={ms.description ?? ""}
                        onChange={(e) =>
                          setRoadmapResult((prev) => {
                            if (!prev) return prev;
                            const next = [...prev.milestones];
                            next[idx] = { ...next[idx], description: e.target.value };
                            return { ...prev, milestones: next };
                          })
                        }
                        rows={1}
                        className="w-full text-[11px] text-slate-600 p-1 border border-transparent hover:border-border/70 focus:border-blue/50 rounded focus:outline-none bg-transparent resize-none"
                      />
                      {ms.suggestedTasks && ms.suggestedTasks.length > 0 && (
                        <div className="pt-1 flex flex-wrap gap-1">
                          {ms.suggestedTasks.map((t, ti) => (
                            <span
                              key={ti}
                              className="text-[10px] px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-100 rounded-full"
                            >
                              ✓ {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Goal Target */}
                <div className="space-y-2">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-1 flex items-center gap-1">
                    <FileText size={11} />
                    Apply to Goal
                  </label>
                  <select
                    value={roadmapCommitGoalId ?? "new"}
                    onChange={(e) => setRoadmapCommitGoalId(e.target.value)}
                    disabled={roadmapCommitLoading}
                    className="w-full text-xs p-2.5 border border-border rounded-xl bg-white focus:outline-none focus:border-blue/50 disabled:opacity-60 cursor-pointer"
                  >
                    <option value="new">✨ Create a new Goal from the proposal above</option>
                    <optgroup label="Existing Goals">
                      {goalsLoading && (
                        <option disabled>Loading goals…</option>
                      )}
                      {!goalsLoading && workspaceGoals.length === 0 && (
                        <option disabled>No existing goals</option>
                      )}
                      {workspaceGoals.map((g) => (
                        <option key={g.id} value={g.id}>
                          📎 {g.title}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                {/* Success Banner */}
                {roadmapAppliedGoal && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs space-y-1.5">
                    <div className="flex items-center gap-2 text-emerald-700 font-semibold">
                      <Check size={14} />
                      Roadmap applied to board successfully
                    </div>
                    <Link
                      href={`/workspace/${workspaceId}/goals/${roadmapAppliedGoal.id}`}
                      className="text-emerald-700 hover:text-emerald-800 underline underline-offset-2 flex items-center gap-1"
                    >
                      Open Goal: {roadmapAppliedGoal.title}
                      <ExternalLink size={11} aria-hidden="true" />
                    </Link>
                  </div>
                )}

                {/* Error Banner */}
                {roadmapError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle size={14} className="shrink-0 mt-0.5" />
                      <span className="flex-1">{roadmapError}</span>
                    </div>
                    {roadmapError.includes("You can resume") && (
                      <button
                        onClick={() => handleCommitRoadmap({ resume: true })}
                        disabled={roadmapCommitLoading}
                        className="w-full flex items-center justify-center gap-1.5 bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-[11px] font-semibold py-2 px-3 rounded-lg hover:from-emerald-600 hover:to-teal-600 transition-all disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw size={12} />
                        Continue from where stopped (apply remaining milestones)
                      </button>
                    )}
                  </div>
                )}

                {/* Action Buttons */}
                <div className="space-y-2 pt-2">
                  <button
                    onClick={() => handleCommitRoadmap()}
                    disabled={roadmapCommitLoading}
                    className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-xs font-semibold py-3 px-4 rounded-xl hover:from-indigo-700 hover:to-blue-700 transition-all disabled:opacity-50 cursor-pointer shadow-xs"
                  >
                    {roadmapCommitLoading ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Rocket size={14} />
                    )}
                    {roadmapCommitLoading
                      ? "Populating the board…"
                      : "Populate Board with this Roadmap"}
                  </button>
                  <button
                    onClick={() => {
                      setRoadmapResult(null);
                      setRoadmapError("");
                      setRoadmapAppliedGoal(null);
                    }}
                    disabled={roadmapCommitLoading}
                    className="w-full text-xs text-slate-500 hover:text-ink py-2 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    ← Generate a different roadmap
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

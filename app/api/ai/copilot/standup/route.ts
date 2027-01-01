import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PLAN_LIMITS } from "@/lib/plan-limits";
import { z } from "zod";
import { createHash } from "crypto";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  openrouter,
  buildOpenRouterModelParams,
  DEFAULT_OPENROUTER_TIMEOUT_MS,
  isOpenRouterTimeoutError,
  type OpenRouterChatParamsNonStreaming,
} from "@/lib/ai/call-openrouter";

const schema = z.object({
  workspaceId: z.string(),
});

function hashPrompt(input: string): string {
  return `sha256:${createHash("sha256").update(input).digest("hex")}`;
}

/** Join every assigned person's display name for prompt labels. */
function assigneeNames(
  t: { assignees: Array<{ user: { name: string | null } | null }> },
  fallback = "Unassigned"
): string {
  const names = t.assignees
    .map((a) => a.user?.name)
    .filter((n): n is string => Boolean(n && n.trim()));
  return names.length > 0 ? names.join(", ") : fallback;
}

export async function POST(request: NextRequest) {
  // Rate limit: AI generation route (LLM call per request)
  const rateLimit = await checkRateLimit(request, "ai-copilot-standup", {
    windowMs: 15 * 60 * 1000,
    max: 10,
  });
  if (!rateLimit.allowed && rateLimit.response) {
    return rateLimit.response;
  }

  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { workspaceId } = parsed.data;

  const [member, user] = await Promise.all([
    prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: session.user.id } },
    }),
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, plan: true, aiCreditsUsed: true },
    }),
  ]);

  if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  // ── Atomic credit debit ────────────────────────────────────────────────────
  const creditLimit = PLAN_LIMITS[user.plan].aiCreditsPerMonth;
  const isUnlimited = creditLimit === null || creditLimit === -1;

  if (!isUnlimited) {
    const debited = await prisma.user.updateMany({
      where: { id: session.user.id, aiCreditsUsed: { lt: creditLimit as number } },
      data: { aiCreditsUsed: { increment: 1 } },
    });
    if (debited.count === 0) {
      return NextResponse.json(
        {
          error: `You've used all ${creditLimit} AI credits this month on your ${user.plan} plan.`,
          upgradePrompt: "Upgrade your account to unlock more AI credits.",
        },
        { status: 403 }
      );
    }
  } else {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { aiCreditsUsed: { increment: 1 } },
    });
  }
  // ───────────────────────────────────────────────────────────────────────────

  const twoDaysAgo = new Date();
  twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);

  const [recentDone, inProgress, blocked] = await Promise.all([
    prisma.task.findMany({
      relationLoadStrategy: "join",
      where: {
        workspaceId,
        status: "done",
        updatedAt: { gte: twoDaysAgo },
      },
      select: { id: true, title: true, assignees: { select: { user: { select: { name: true } } } }, milestone: { select: { title: true } } },
      take: 100,
    }),
    prisma.task.findMany({
      relationLoadStrategy: "join",
      where: {
        workspaceId,
        status: { in: ["in_progress", "in_review"] },
      },
      select: { id: true, title: true, status: true, assignees: { select: { user: { select: { name: true } } } }, milestone: { select: { title: true } } },
      take: 100,
    }),
    prisma.task.findMany({
      relationLoadStrategy: "join",
      where: {
        workspaceId,
        status: "blocked",
      },
      select: { id: true, title: true, blockedReason: true, assignees: { select: { user: { select: { name: true } } } }, milestone: { select: { title: true } } },
      take: 100,
    }),
  ]);

  const promptInput = `
Recently Completed Tasks (Last 48h):
${recentDone.map((t) => `- "${t.title}" (Assignee: ${assigneeNames(t, "Team")}, Milestone: ${t.milestone.title})`).join("\n") || "None"}

Tasks In Progress / In Review:
${inProgress.map((t) => `- "${t.title}" [${t.status}] (Assignee: ${assigneeNames(t)}, Milestone: ${t.milestone.title})`).join("\n") || "None"}

Blocked Tasks:
${blocked.map((t) => `- "${t.title}" (Assignee: ${assigneeNames(t)}, Blocker: ${t.blockedReason || "None specified"})`).join("\n") || "None"}
`;

  const systemPrompt = `You are an agile Scrum Master and Engineering Lead.
Generate a concise, crisp Daily Standup Digest from the provided task activity.
Structure with:
### 🟢 Completed (Last 48h)
### 🟡 In Flight (Today's Focus)
### 🔴 Blockers & Escalations (Action Required)

Use bullet points, mention assignees, and format task citations as [[cite:task:id:Title]].`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DEFAULT_OPENROUTER_TIMEOUT_MS);
  const handleClientAbort = () => controller.abort();
  request.signal.addEventListener("abort", handleClientAbort, { once: true });

  try {
    const params: OpenRouterChatParamsNonStreaming = {
      ...buildOpenRouterModelParams(),
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: promptInput },
      ],
      max_tokens: 1500,
    };
    const response = await openrouter.chat.completions.create(params, {
      signal: controller.signal,
    });

    const standupText = response.choices[0]?.message?.content || "";

    // Audit log
    prisma.aIGenerationLog.create({
      data: {
        workspaceId,
        userId: session.user.id,
        feature: "workspace_copilot",
        promptInput: hashPrompt(promptInput),
        modelOutput: hashPrompt(standupText),
        tokensUsed: (response.usage?.prompt_tokens ?? 0) + (response.usage?.completion_tokens ?? 0),
        accepted: true,
      },
    }).catch(() => {});

    return NextResponse.json({ standup: standupText, generatedAt: new Date().toISOString() });
  } catch (err) {
    const isTimeout = isOpenRouterTimeoutError(err);
    console.error("[standup]", isTimeout ? "Request timed out" : "Error:", isTimeout ? "" : err);
    await prisma.user.update({
      where: { id: session.user.id },
      data: { aiCreditsUsed: { decrement: 1 } },
    }).catch(() => {});

    return NextResponse.json(
      { error: isTimeout ? "AI request timed out. Please try again." : "Failed to generate standup digest." },
      { status: isTimeout ? 504 : 500 }
    );
  } finally {
    clearTimeout(timeoutId);
    request.signal.removeEventListener("abort", handleClientAbort);
  }
}

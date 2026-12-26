import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
    workspaceMember: {
      findUnique: vi.fn(),
      count: vi.fn(),
      delete: vi.fn(),
    },
    task: {
      findMany: vi.fn(),
    },
    taskAssignment: {
      findMany: vi.fn(),
      createMany: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    goal: {
      updateMany: vi.fn(),
    },
    activityLog: {
      create: vi.fn(),
    },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  },
}));

vi.mock("@/lib/notifications", () => ({
  dispatchTaskAssignmentNotification: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/auth", () => ({
  invalidateAuthCache: vi.fn(),
}));

vi.mock("@/lib/workspace-data", () => ({
  invalidateWorkspaceDataCache: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { dispatchTaskAssignmentNotification } from "@/lib/notifications";
import { invalidateAuthCache } from "@/lib/auth";
import { invalidateWorkspaceDataCache } from "@/lib/workspace-data";
import { resolveActorName, setTaskAssignments } from "@/lib/task-assignments";
import { removeWorkspaceMember } from "@/lib/workspace-member-removal";
import { formatAppDate } from "@/lib/format-date";

describe("Task Assignment Assigner Tracking & Promotions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falls back cleanly from missing name to actor email or 'A teammate'", () => {
    expect(resolveActorName("Ariyo Aresa", "ariyo@example.com")).toBe("Ariyo Aresa");
    expect(resolveActorName("", "ariyo@example.com")).toBe("ariyo@example.com");
    expect(resolveActorName("A team member", "ariyo@example.com")).toBe("ariyo@example.com");
    expect(resolveActorName(null, null)).toBe("A teammate");
  });

  it("records assignedById and notifies contributors promoted to owner", async () => {
    vi.mocked(prisma.taskAssignment.findMany).mockResolvedValue([
      { userId: "usr-contrib", role: "contributor" } as never,
    ]);

    const res = await setTaskAssignments({
      taskId: "task-1",
      workspaceId: "ws-1",
      taskTitle: "Ship v2 API",
      actorId: "usr-admin",
      actorName: null,
      actorEmail: "admin@visionboard.io",
      assignees: [
        { userId: "usr-contrib", role: "owner" },
        { userId: "usr-new", role: "contributor" },
      ],
    });

    expect(res.added).toEqual(["usr-new"]);
    expect(res.roleChanged).toEqual(["usr-contrib"]);

    expect(prisma.taskAssignment.createMany).toHaveBeenCalledWith({
      data: [
        {
          taskId: "task-1",
          userId: "usr-new",
          assignedById: "usr-admin",
          role: "contributor",
        },
      ],
      skipDuplicates: true,
    });

    expect(prisma.taskAssignment.update).toHaveBeenCalledWith({
      where: { taskId_userId: { taskId: "task-1", userId: "usr-contrib" } },
      data: { role: "owner", assignedById: "usr-admin" },
    });

    expect(dispatchTaskAssignmentNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        assigneeId: "usr-new",
        assignerName: "admin@visionboard.io",
        role: "contributor",
      })
    );
    expect(dispatchTaskAssignmentNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        assigneeId: "usr-contrib",
        assignerName: "admin@visionboard.io",
        role: "owner",
        promoted: true,
      })
    );
  });
});

describe("Workspace Member Removal Safeguards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks self-removal through admin endpoint", async () => {
    const res = await removeWorkspaceMember({
      workspaceId: "ws-1",
      actorUserId: "usr-1",
      targetUserId: "usr-1",
    });
    expect(res.status).toBe(400);
  });

  it("blocks removing the workspace owner", async () => {
    vi.mocked(prisma.workspaceMember.findUnique).mockResolvedValueOnce({
      userId: "usr-admin",
      role: "admin",
      workspace: { id: "ws-1", name: "Acme", ownerId: "usr-owner" },
    } as never);

    const res = await removeWorkspaceMember({
      workspaceId: "ws-1",
      actorUserId: "usr-admin",
      targetUserId: "usr-owner",
    });
    expect(res.status).toBe(403);
  });

  it("blocks a non-owner admin from removing another admin", async () => {
    vi.mocked(prisma.workspaceMember.findUnique)
      .mockResolvedValueOnce({
        userId: "usr-admin-1",
        role: "admin",
        workspace: { id: "ws-1", name: "Acme", ownerId: "usr-owner" },
      } as never)
      .mockResolvedValueOnce({
        userId: "usr-admin-2",
        role: "admin",
        user: { id: "usr-admin-2", name: "Bob", email: "bob@example.com" },
      } as never);

    const res = await removeWorkspaceMember({
      workspaceId: "ws-1",
      actorUserId: "usr-admin-1",
      targetUserId: "usr-admin-2",
    });
    expect(res.status).toBe(403);
  });

  it("removes member, promotes remaining contributor on orphaned-owner tasks, logs activity, and invalidates caches", async () => {
    vi.mocked(prisma.workspaceMember.findUnique)
      .mockResolvedValueOnce({
        userId: "usr-owner",
        role: "admin",
        workspace: { id: "ws-1", name: "Acme", ownerId: "usr-owner" },
      } as never)
      .mockResolvedValueOnce({
        userId: "usr-pm",
        role: "pm",
        user: { id: "usr-pm", name: "Alice", email: "alice@example.com" },
      } as never);

    vi.mocked(prisma.task.findMany).mockResolvedValue([
      {
        id: "task-sole-owner",
        assignees: [
          { userId: "usr-pm", role: "owner" },
          { userId: "usr-eng", role: "contributor" },
        ],
      } as never,
    ]);

    const res = await removeWorkspaceMember({
      workspaceId: "ws-1",
      actorUserId: "usr-owner",
      targetUserId: "usr-pm",
    });

    expect(res.status).toBe(200);
    expect(prisma.taskAssignment.update).toHaveBeenCalledWith({
      where: { taskId_userId: { taskId: "task-sole-owner", userId: "usr-eng" } },
      data: { role: "owner", assignedById: "usr-owner" },
    });
    expect(prisma.workspaceMember.delete).toHaveBeenCalledWith({
      where: { workspaceId_userId: { workspaceId: "ws-1", userId: "usr-pm" } },
    });
    expect(prisma.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "member_removed" }),
      })
    );
    expect(invalidateWorkspaceDataCache).toHaveBeenCalledWith({
      workspaceId: "ws-1",
      userId: "usr-pm",
    });
    expect(invalidateAuthCache).toHaveBeenCalledWith("usr-pm");
  });
});

describe("Standardized Date Formatting", () => {
  it("formats dates deterministically across user preferences", () => {
    expect(formatAppDate("2026-08-30T00:00:00.000Z")).toBe("Aug 30, 2026");
    expect(formatAppDate("2026-08-30T00:00:00.000Z", { format: "DD MMM YYYY" })).toBe(
      "30 Aug 2026"
    );
    expect(formatAppDate("2026-08-30T00:00:00.000Z", { format: "YYYY-MM-DD" })).toBe(
      "2026-08-30"
    );
  });
});

# Future Implementations

Items identified during product/codebase review to implement in future iterations.

---

## 1. Track & Display Who Assigned a Task

**Current behavior:**
- `TaskAssignment` (`prisma/schema.prisma`) only stores `taskId`, `userId`, `role`, and `createdAt`.
- Assignees only see who assigned the task in the in-app notification / email dispatched by `dispatchTaskAssignmentNotification` (`lib/notifications.ts`) via `setTaskAssignments` (`lib/task-assignments.ts`).
- The Tasks view (`components/tasks/TasksFilteredList.tsx`) and `assigneesInclude` (`lib/task-assignments.ts`) do not show an assigner, and once a notification is dismissed/deleted, that information is no longer visible.
- `setTaskAssignments` only notifies `added` users, not `roleChanged` users (e.g., promoting a `contributor` to `owner`), and falls back to `"A team member"` when the actor's `user.name` is empty.

**To implement:**
- [ ] Add `assignedById` (nullable `String?`, relation to `User` with `onDelete: SetNull`) to `TaskAssignment` in `prisma/schema.prisma` and populate it in `setTaskAssignments` (`lib/task-assignments.ts`).
- [ ] Include `assignedBy` (`id`, `name`, `image`) in `assigneesInclude` (`lib/task-assignments.ts`) and task page queries (`app/workspace/[id]/tasks/page.tsx`).
- [ ] Display `"Assigned by <name>"` on task cards / detail views (`components/tasks/TasksFilteredList.tsx`, `components/board/CardDetailPanel.tsx`).
- [ ] Notify `roleChanged` users in `setTaskAssignments` when promoted from `contributor` to `owner`.
- [ ] Fall back to the actor's email (or `"A teammate"`) cleanly when `session.user.name` is missing.

---

## 2. Allow Admins / Owners to Remove Members from a Workspace

**Current behavior:**
- `DELETE /api/workspaces/[id]/members` (`app/api/workspaces/[id]/members/route.ts`) only cancels pending `WorkspaceInvite` records (`?inviteId=...`).
- Active `WorkspaceMember` deletion only exists in `POST /api/workspaces/[id]/members/leave` (`app/api/workspaces/[id]/members/leave/route.ts`), which only lets a non-owner member remove themselves.
- Workspace settings (`app/workspace/[id]/settings/page.tsx`) and the team roster (`app/workspace/[id]/workspace/page.tsx`) have no UI for removing active members.

**To implement:**
- [ ] Add a member-removal endpoint (e.g., `DELETE /api/workspaces/[id]/members` supporting `userId`, or `DELETE /api/workspaces/[id]/members/[userId]`) restricted to workspace `owner` and `admin`.
- [ ] Enforce safeguards:
  - Prevent removing the workspace `owner` (`workspace.ownerId`).
  - Prevent non-owner `admin` from removing another `admin` (or restrict admin removal to the `owner`, matching `PATCH /api/workspaces/[id]/members/role`).
  - Prevent self-removal through the admin action (or route self-removal through `/leave`).
- [ ] Clean up or reassign workspace-scoped references as needed (e.g., `TaskAssignment` rows on tasks in that workspace), call `invalidateWorkspaceDataCache({ workspaceId, userId })` and `invalidateAuthCache(userId)`, and record an `ActivityLog` entry.
- [ ] Add a "Remove member" action with confirmation dialog in `app/workspace/[id]/settings/page.tsx` and/or `app/workspace/[id]/workspace/page.tsx`.

---

## 3. Invite-Link & Onboarding Redirect Edge Cases

**Current behavior:**
- Unauthenticated users opening `/invite/[token]` (`app/invite/[token]/page.tsx`) are redirected to `/auth/register?callbackUrl=/invite/<rawToken>` and normally skip `/onboarding`.
- However, `GET /api/auth/verify-email` (`app/api/auth/verify-email/route.ts`) always redirects to `/dashboard?verified=true`, and `proxy.ts` redirects already-authenticated requests to `/auth/login` or `/auth/register` straight to `/dashboard` without honoring `callbackUrl`. If the user hasn't finished `/invite/[token]` yet, `app/dashboard/page.tsx` sees zero memberships and redirects to `/onboarding`.

**To implement:**
- [ ] Honor safe `callbackUrl` in `proxy.ts` when redirecting authenticated users away from `AUTH_ROUTES` (`/auth/login`, `/auth/register`).
- [ ] Preserve pending invite `callbackUrl` (e.g., via cookie or query param) across email verification (`app/api/auth/verify-email/route.ts`) so verifying email before accepting an invite still lands the user back on `/invite/[token]` instead of `/onboarding`.

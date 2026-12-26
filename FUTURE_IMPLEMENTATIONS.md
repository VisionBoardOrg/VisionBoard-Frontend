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
- [x] Add `assignedById` (nullable `String?`, relation to `User` with `onDelete: SetNull`) to `TaskAssignment` in `prisma/schema.prisma` and populate it in `setTaskAssignments` (`lib/task-assignments.ts`).
- [x] Include `assignedBy` (`id`, `name`, `image`) in `assigneesInclude` (`lib/task-assignments.ts`) and task page queries (`app/workspace/[id]/tasks/page.tsx`).
- [x] Display `"Assigned by <name>"` on task cards / detail views (`components/tasks/TasksFilteredList.tsx`, `components/board/CardDetailPanel.tsx`).
- [x] Notify `roleChanged` users in `setTaskAssignments` when promoted from `contributor` to `owner`.
- [x] Fall back to the actor's email (or `"A teammate"`) cleanly when `session.user.name` is missing.

---

## 2. Allow Admins / Owners to Remove Members from a Workspace

**Current behavior:**
- `DELETE /api/workspaces/[id]/members` (`app/api/workspaces/[id]/members/route.ts`) only cancels pending `WorkspaceInvite` records (`?inviteId=...`).
- Active `WorkspaceMember` deletion only exists in `POST /api/workspaces/[id]/members/leave` (`app/api/workspaces/[id]/members/leave/route.ts`), which only lets a non-owner member remove themselves.
- Workspace settings (`app/workspace/[id]/settings/page.tsx`) and the team roster (`app/workspace/[id]/workspace/page.tsx`) have no UI for removing active members.

**To implement:**
- [x] Add a member-removal endpoint (e.g., `DELETE /api/workspaces/[id]/members` supporting `userId`, or `DELETE /api/workspaces/[id]/members/[userId]`) restricted to workspace `owner` and `admin`.
- [x] Enforce safeguards:
  - Prevent removing the workspace `owner` (`workspace.ownerId`).
  - Prevent non-owner `admin` from removing another `admin` (or restrict admin removal to the `owner`, matching `PATCH /api/workspaces/[id]/members/role`).
  - Prevent self-removal through the admin action (or route self-removal through `/leave`).
- [x] Clean up or reassign workspace-scoped references as needed (e.g., `TaskAssignment` rows on tasks in that workspace), call `invalidateWorkspaceDataCache({ workspaceId, userId })` and `invalidateAuthCache(userId)`, and record an `ActivityLog` entry.
- [x] Add a "Remove member" action with confirmation dialog in `app/workspace/[id]/settings/page.tsx` and/or `app/workspace/[id]/workspace/page.tsx`.

---

## 3. Invite-Link & Onboarding Redirect Edge Cases

**Current behavior:**
- Unauthenticated users opening `/invite/[token]` (`app/invite/[token]/page.tsx`) are redirected to `/auth/register?callbackUrl=/invite/<rawToken>` and normally skip `/onboarding`.
- However, `GET /api/auth/verify-email` (`app/api/auth/verify-email/route.ts`) always redirects to `/dashboard?verified=true`, and `proxy.ts` redirects already-authenticated requests to `/auth/login` or `/auth/register` straight to `/dashboard` without honoring `callbackUrl`. If the user hasn't finished `/invite/[token]` yet, `app/dashboard/page.tsx` sees zero memberships and redirects to `/onboarding`.

**To implement:**
- [x] Honor safe `callbackUrl` in `proxy.ts` when redirecting authenticated users away from `AUTH_ROUTES` (`/auth/login`, `/auth/register`).
- [x] Preserve pending invite `callbackUrl` (e.g., via cookie or query param) across email verification (`app/api/auth/verify-email/route.ts`) so verifying email before accepting an invite still lands the user back on `/invite/[token]` instead of `/onboarding`.

---

## 4. `/tasks` Detail/Edit Panel, Deep-Link Opening, Accurate Counts & Filters

**Current behavior:**
- Clicking a task row on `/workspace/[id]/tasks` (`components/tasks/TasksFilteredList.tsx`) only allows status changes—there is no way to edit title, description, priority, due date, assignees, or delete a task (unlike the Board milestone inspector).
- Deep links to `/tasks?taskId=...` (used by `components/goals/GoalDetail.tsx`, `components/layout/CommandPalette.tsx`, and `components/copilot/CitationBadge.tsx`) only switch scope to `"all"` and call `scrollIntoView` without opening a task detail/edit view.
- Header pills (`activeCount` / `doneCount`) in `app/workspace/[id]/tasks/page.tsx` are computed server-side from `myTasks` only, so they remain stuck on personal counts when toggling to `All Workspace`.
- The query in `app/workspace/[id]/tasks/page.tsx` only selects `assignees: { select: { userId: true, role: true } }`, so `All Workspace` cannot display assignee avatars/names or filter by assignee.
- Missing sort controls, Goal/Milestone filter, Overdue quick filter, and bulk actions.

**To implement:**
- [x] Add a task detail/edit drawer or modal opened by clicking a task row on `/tasks` (edit title, description, priority, due date, assignees, blocked reason, and delete).
- [x] Automatically open/focus the task detail view when `?taskId=...` is present in the URL.
- [x] Compute header `active` / `done` pills client-side from the active scope (`My Tasks` vs `All Workspace`).
- [x] Include assignee user info (`name`, `image`) in `app/workspace/[id]/tasks/page.tsx`, render assignee avatars on rows, and add an Assignee filter.
- [x] Add Sort (due date, priority, status, title), Goal/Milestone filter, and an Overdue quick filter (plus optional bulk actions).

---

## 5. Consolidate Team Member Management (Overview vs Settings)

**Current behavior:**
- `Team — Manage Roles` (role dropdown) lives only on `app/workspace/[id]/workspace/page.tsx` with no Invite button.
- `Team Members` (invite modal, pending invites, invite link) lives on `app/workspace/[id]/settings/page.tsx` with static role badges and no role editor (and no member removal; see item #2).
- On Overview (`/workspace/[id]/workspace`), the full 4-card Dashboard view switcher uses permission-sounding descriptions under a note claiming it does not alter permissions, and the `Workspace Owner` card duplicates the owner listed in `Team — Manage Roles`.

**To implement:**
- [x] Unify member listing, role editing, invitations, pending invites, invite links, and member removal into a single canonical Team section (or clearly cross-link Overview and Settings with consistent controls).
- [x] Remove the duplicate `Workspace Owner` card where already shown in the team list.
- [x] Tighten Dashboard view switcher copy so it clearly describes layout/focus rather than permissions.

---

## 6. Board Goal & Milestone Inspector Improvements

**Current behavior:**
- Selecting a Goal card on `/board` shows `"Click to edit · Drag to move"`, but the Goal inspector in `components/board/CardDetailPanel.tsx` is read-only (no edit controls, no linked milestones list, and no link to `/goals/[id]`).
- The Goal inspector renders `healthScore` with a hardcoded `from-blue-400 to-emerald-400` bar instead of `GoalHealthScore` (`components/dashboard/GoalHealthScore.tsx`), so a `40%` At-risk goal appears healthy (unlike red on Overview and `/goals`).
- The Milestone inspector omits the milestone due date and overdue badge, replaces inline title editing with a milestone-swap dropdown, and pins the `WORKSPACE MEMBERS` footer so tasks are pushed below the fold.
- `CardDetailPanel.tsx` handles `entityType === "task"`, but `BoardToolbar.tsx` does not offer adding a task card directly.
- Goal cards on the canvas lack summary metrics (progress bar, health badge, milestone count), and the inspector trash button (`"Delete or remove card"`) sits right next to Close `×`.

**To implement:**
- [x] Make the Goal inspector editable (status, target date, objective/title) and add a link to `/workspace/[id]/goals/[goalId]` plus a linked milestones summary.
- [x] Reuse `GoalHealthScore` (or risk-based color bands + label) in the Board Goal inspector so health status matches Overview and `/goals`.
- [x] Show milestone due date / overdue badge in the Milestone inspector, allow inline title editing, and make the members footer collapsible or non-fixed so tasks stay visible on open.
- [x] Add Goal summary metrics (health badge, progress, milestone count) directly on Goal canvas cards.
- [x] Clarify destructive delete placement and wording (separate `"Remove from board"` vs `"Delete entity"` clearly away from Close `×`).

---

## 7. Goal Detail: Link Existing Docs, Filter Overflow Tasks & Show Comment Timestamps

**Current behavior:**
- `Connected Docs` in `components/goals/GoalDetail.tsx` only offers `Add doc` (create new), with no way to link an existing workspace doc.
- The milestone `+N more` chip link in `components/goals/GoalDetail.tsx` links to unfiltered `/workspace/[id]/tasks` instead of expanding inline or filtering to that milestone.
- Comments receive `createdAt` in props (`components/goals/GoalDetail.tsx`) but never render timestamps.
- Milestone cards lack an inline `+ Add task` button, and Goal Detail has no Goal owner selector.
- Red `Delete Goal` sits directly next to navigation links (`Roadmap` / `Board`), and the empty `Target date` input shows duplicate calendar icons.

**To implement:**
- [x] Add a `"Link existing doc"` picker under `Connected Docs` in `components/goals/GoalDetail.tsx`.
- [x] Expand overflow milestone tasks inline or link to `/workspace/[id]/tasks?milestoneId=...` (and support `milestoneId` filtering on `/tasks`).
- [x] Render formatted relative/absolute timestamps on Goal comments.
- [x] Add an inline `+ Add task` action inside milestone cards and a Goal owner selector.
- [x] Move `Delete Goal` into a secondary menu or footer away from `Roadmap` / `Board` nav links, and fix the duplicate calendar icon on the target date input.

---

## 8. Workspace Switcher & Command Palette (`Ctrl/Cmd+K`) Enhancements

**Current behavior:**
- The workspace switcher dropdown in `components/layout/AppShell.tsx` always links to `/workspace/${ws.id}/workspace`, resetting users off their active sub-page (e.g., `/board`, `/tasks`, `/roadmap`), and has no `+ Create workspace` shortcut.
- `components/layout/CommandPalette.tsx` does not fetch or search workspaces when opened outside a workspace (`/workspaces`, `/dashboard`, `/account`)—typing a workspace name yields `"No matches"`.
- Inside a workspace, `CommandPalette.tsx` lacks quick-create actions (`New goal`, `New task`, `New milestone`, `New doc`, `Invite member`) and workspace-switching commands.
- The search modal lacks a Clear (`×`) button inside the input (the `×` next to `ESC` closes the whole modal).

**To implement:**
- [x] Preserve the current sub-route (when valid) when switching workspaces in `components/layout/AppShell.tsx`, and add a `+ Create workspace` action in the switcher footer.
- [x] Include searchable workspaces in `components/layout/CommandPalette.tsx` both inside and outside workspace routes.
- [x] Add quick-create actions (`New goal`, `New milestone`, `New task`, `New doc`, `Invite member`) and a Clear (`×`) button inside the search input.
- [x] Ensure the `"No matches"` empty state is announced/exposed cleanly to assistive tech.

---

## 9. Board Canvas Navigation, Safety & Layout Controls

**Current behavior:**
- `components/board/BoardToolbar.tsx` only exposes zoom in/out/reset, add card, sync, layout panel, and AI Edit:
  - No **Fit to screen / Fit all cards** control (opening `/board` at `100%` clips cards off-screen).
  - No **Undo / Redo** controls for card moves, deletes, or AI edits.
  - No **Duplicate card**, **Change color**, **Auto-arrange / Snap-to-grid**, **Hand vs Select tool**, **Minimap**, **Fullscreen / Zen mode**, **Board Search/Filter**, **Export (PNG/SVG/PDF)**, or **Keyboard shortcuts (`?`)** legend.
- Clicking `Canvas` opens a full-height drawer (`components/board/BoardLayoutSidePanel.tsx`) just to toggle between 2 modes (`Canvas` vs `Kanban`).
- `Add card` labels (`Goal card ▾`, `Milestone card ▾`) sit below `New goal…` / `New milestone…` without clarifying they link existing records; missing Doc, Task, Link/Image/Embed, and Section/Frame card types.
- `AI Board Edit` shows hardcoded unrelated example prompts and jargon button label (`"Parse intent"`).

**To implement:**
- [x] Add **Fit to screen** (and optionally auto-fit on initial load when cards exceed viewport bounds).
- [x] Add **Undo / Redo** stack for board actions (moves, edits, removals, AI edits).
- [x] Replace the heavy layout drawer with a compact segmented toggle/popover for `Canvas` / `Kanban` (keeping the drawer only if Kanban column customization is added).
- [x] Add **Duplicate card**, board-level **Filter/Search**, **Export (PNG/SVG/PDF)**, and a **Keyboard shortcuts (`?`)** popover.
- [x] Clarify `Add card` copy (`"Link existing goal…"` / `"Link existing milestone…"`) and consider adding Task, Doc, and Section/Frame card types.
- [x] Replace hardcoded AI Edit example prompts with workspace-relevant hints and friendlier CTA copy (e.g., `"Preview changes"` instead of `"Parse intent"`).

---

## 10. Align Doc Comments / Notification Copy & Improve Docs UX

**Current behavior:**
- `components/settings/NotificationPreferencesSection.tsx` advertises `"Direct @mentions in task/goal comments and docs"`, yet `components/docs/DocEditor.tsx` has no comments UI.
- `/workspace/[id]/docs` lacks sort, grid/list toggle, tab counts, quick actions (`⋯` rename/duplicate/delete/link), live search (requires clicking a separate `Search` button, title-only), and accepted file types hint next to `Import doc` (`components/docs/ImportDocButton.tsx`)—that hint only appears in the editor footer.
- `components/docs/DocEditor.tsx` lacks Export (Markdown/PDF/Print), Share/Copy link, word count, version history, and H3 / underline / highlight / table / checklist formatting buttons; red `Delete` sits right next to `Save`.

**To implement:**
- [x] Either implement doc comments / `@mentions` in `components/docs/DocEditor.tsx` or update the description in `components/settings/NotificationPreferencesSection.tsx` so copy matches functionality.
- [x] Add live search, sort, tab counts, grid/list toggle, quick actions (`⋯`), and accepted file types hint next to `Import doc`.
- [x] Add Export (Markdown/Print/PDF), Copy link, word count, and richer editor formatting controls; move `Delete` out of the `Save` button cluster.

---

## 11. Dashboard, Workspaces & Goals List Quick Wins

**Current behavior:**
- `/dashboard` displays `"39 Assigned Tasks"` as a non-clickable KPI card with no assigned-tasks list, no `+ New workspace` button, and duplicates the sidebar profile card.
- `/workspaces` (`components/workspace/WorkspacesClient.tsx`) has no search, filter, or sort controls and no direct `Board` shortcut (unlike `/dashboard`).
- `/workspaces` and `/dashboard` cards mix role badges (`Admin`) with dashboard-view badges (`Executive / Strategy`) in the same slot.
- `New Workspace` modal has no description/preview for `Default dashboard view` or `Starting template`, shows mismatched helper copy (`"You'll always be an Admin..."` under dashboard view), uses `<h1>`, and focuses Close (`×`) instead of the name input.
- `/workspace/[id]/goals` (`components/goals/GoalsList.tsx`) lacks search, sort, `At risk` health filter, tab counts, quick actions (`⋯`), due date, and owner; the Health tooltip shows generic boilerplate instead of explaining the score breakdown (e.g., why `82%` tasks done scores `40/100`).

**To implement:**
- [x] Make Dashboard KPI cards clickable (linking to relevant views/filters), add an assigned-tasks preview list and `+ New workspace` button, and remove the duplicate profile card.
- [x] Add search, filter, sort, and a direct `Board` link to `/workspaces`, and separate role badges from dashboard-view badges consistently.
- [x] Fix `New Workspace` modal autofocus (name input), heading level (`<h2>`), helper copy alignment, and add brief descriptions/previews for dashboard views and templates.
- [x] Add search, sort, Health filter, tab counts, due date, owner, and score-breakdown tooltip to `/goals` (`components/goals/GoalsList.tsx`).

---

## 12. Roadmap & Templates Polish

**Current behavior:**
- `/workspace/[id]/roadmap` (`components/roadmap/RoadmapView.tsx`, `components/roadmap/InteractiveGantt.tsx`):
  - Left `GOAL / MILESTONE` column cannot be resized, truncating most titles.
  - `TODAY` badge clips to `"TOD"` under the `Dec` column, and header buttons wrap jaggedly onto 2 rows.
  - Missing `Quarter` / `Year` zoom, `"Fit all milestones"`, Collapse/Expand all, status dot legend, Export (PNG/PDF/CSV), and timestamp for when the baseline `Snapshot` was last saved.
  - Minor a11y/grammar issues: `"(1 days, Completed)"` aria-label and unlabeled `All Statuses` select.
- `/workspace/[id]/templates`:
  - No `"Preview template"` modal before clicking `Apply template →` (only shows counts).
  - No `"Save as template"` / custom templates, and the 2-column grid orphans `Quarterly Plan` on row 2.

**To implement:**
- [x] Make the Roadmap left column resizable (or wider with full tooltip), fix the clipped `TODAY` badge and header button wrapping, and add zoom levels, `"Fit all"`, Collapse/Expand all, status legend, snapshot timestamp, and Export.
- [x] Fix singular/plural `"1 day"` aria-label and add an accessible label to the `All Statuses` select.
- [x] Add a template preview modal on `/templates` (and consider custom/saved templates and balanced grid layout).

---

## 13. Account, Billing & Workspace Settings Completeness

**Current behavior:**
- `/account`:
  - No avatar upload/change in `components/settings/ProfileSection.tsx`.
  - No Security section (change password, active sessions / sign out all devices, 2FA, connected OAuth providers), even though Edit Profile mentions `"Changing your email requires your current password."`
  - No theme (light/dark) or timezone / date-format preferences.
  - Email notifications lack digest frequency (instant/daily/weekly) and in-app notification prefs; the Notifications popover also lacks a link to preferences, an `"Unread only"` filter, and a `"Mark all as read"` state control.
  - `components/settings/ApiKeysSection.tsx` has no hide/filter/delete for revoked keys, no scopes/expiry info, and no API docs link.
- `components/settings/BillingSection.tsx` (also duplicated identically on both `/account` and `/workspace/[id]/settings`):
  - Shows `STORAGE: 1000 MB` without current usage.
  - No billing history / invoices / payment portal link.
  - Lists `"Integrations"` and `"90-day Activity Log"` as included while all 5 integrations say `"Coming soon"` and no Activity Log view exists.
  - Overview upsell card tells a Growth user with `Unlimited credits` to `"Unlock more AI credits, unlimited members..."`.
  - `Export Workspace Data` mentions `"sprints"`, though no Sprints view exists.
- `/workspace/[id]/settings`: no workspace icon/avatar/description, duplicate/archive workspace, or transfer ownership controls.

**To implement:**
- [x] Add avatar upload and a Security section (password change, sessions, OAuth connections) on `/account`, plus timezone/date-format (and optional theme) settings.
- [x] Add notification digest frequency, in-app notification prefs, and a Settings shortcut + `"Unread only"` filter in the Notifications popover.
- [x] Add filter/cleanup for revoked API keys (plus scopes/expiry and docs link).
- [x] Show actual storage usage and billing history/invoices in `BillingSection.tsx`; reconcile plan feature copy, Overview upsell gating, and `"sprints"` export copy with shipped features.
- [x] Consider workspace avatar/description, archive/duplicate, and ownership transfer in `/workspace/[id]/settings`.

---

## 14. Responsive Layout, Overlay & Cross-Page Consistency Fixes

**Current behavior:**
- **Sidebar clipping:** At standard laptop viewport height, `Roadmap`, `Docs`, `Templates`, and `Workspace Settings` scroll below the fold behind the `AI Credits` box in `components/layout/AppShell.tsx`.
- **Board inspector overlap:** Open `CardDetailPanel.tsx` overlaps and clips `Canvas` / `AI Edit` buttons in the bottom toolbar.
- **AI Copilot drawer (`components/copilot/AICopilotDrawer.tsx`) & FAB:** Tab bar overflows horizontally and clips `Roadmap` (`"Ro..."`); floating FAB overlaps content on every workspace page (including Settings/Templates and Board inspector members footer) and displays Mac `⌘J` on Windows (while header search shows `Ctrl K` and palette shows `Ctrl+J`).
- **Metric & date inconsistencies:** Same goal shows `40%` (health) on `/workspace`, `82%` (tasks done) on `/goals`, and `25%` (milestones, unlabeled) on `/roadmap`. Dates mix `8/29/2026`, `9/8/2026`, `Due Aug 30, 2026`, and `Sep 22, 2026`. Avatars mix initial `"A"` (`/workspace`) with Google photo (`/dashboard`, Board).
- **Document `<title>` issues:** `/dashboard`, `/workspaces`, `/account` duplicate `| VisionBoard`, while `/docs/[id]`, `/templates`, and `/settings` fall back to the marketing homepage title.
- **Copy/icon/a11y polish:** `"My Workspaces"` vs `"Your Workspaces"`; external-link `"Open ↗"` icon for internal `/workspaces` route; sidebar `"My Tasks"` vs heading `"Tasks"`; thick focus rings touching container edges on Search / AI Edit inputs; ragged select widths in Doc editor link controls; Goal Detail inline-edit aria names appending `✎` with no space; unlabeled comment count icon on `/goals`.
- **Console errors:** CSP violation blocking `https://va.vercel-scripts.com/v1/script.debug.js` and `Permissions-Policy` warning for unrecognized `'browsing-topics'` on navigated pages.

**To implement:**
- [x] Keep workspace sidebar compact or pin `AI Credits` cleanly without clipping primary nav items at laptop heights.
- [x] Offset the Board bottom toolbar when `CardDetailPanel.tsx` is open so buttons stay clickable.
- [x] Fix horizontal overflow in `AICopilotDrawer.tsx` tabs, hide or reposition the Copilot FAB on narrow/conflicting views (or move trigger into the header), and use platform-aware shortcut hints (`Ctrl+J` vs `⌘J`).
- [x] Label every progress percentage clearly (health vs tasks vs milestones) and standardize date formatting and avatar rendering across views.
- [x] Fix duplicated/missing Next.js `generateMetadata` titles across app routes.
- [x] Clean up minor copy, icon, select-width, focus-ring, and aria-label inconsistencies, plus update CSP / `Permissions-Policy` headers to eliminate the Vercel script and `browsing-topics` warnings.

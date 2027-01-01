export type ChangelogCategory = "new" | "improved" | "fixed";

export interface ChangelogItem {
  category: ChangelogCategory;
  title: string;
  description: string;
}

export interface ChangelogEntry {
  id: string;
  date: string; // ISO YYYY-MM-DD
  displayDate: string;
  version?: string;
  title: string;
  summary: string;
  items: ChangelogItem[];
}

/**
 * Curated product updates shown on /changelog.
 * Add new releases at the top of this array so entries stay newest-first.
 */
export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    id: "2026-12-workspace-workflows-and-motion-polish",
    date: "2026-12-29",
    displayDate: "December 29, 2026",
    title: "Copilot history, inline collaboration & motion polish",
    summary:
      "A broad workspace upgrade bringing conversation history to AI Copilot, inline comments and linked docs on tasks and milestones, smoother animations across the app, and faster, more consistent everyday workflows.",
    items: [
      {
        category: "new",
        title: "AI Copilot history & response feedback",
        description:
          "Browse, resume, or delete past conversations directly inside the AI Copilot drawer, and submit thumbs-up or thumbs-down feedback on assistant responses.",
      },
      {
        category: "new",
        title: "Inline comments, linked docs & quick milestone tasks",
        description:
          "Read and post @mention comments and inspect linked documents right from the task modal and milestone drawer, plus create new tasks directly inside a milestone.",
      },
      {
        category: "improved",
        title: "Smoother motion, Genie modals & task transitions",
        description:
          "Refined animations across the landing page and workspace — including spring tabs and toggles, tactile buttons, GPU-accelerated Genie modal transitions, and spring checkmark and FLIP status animations on task lists — while respecting reduced-motion preferences.",
      },
      {
        category: "improved",
        title: "Clickable dashboards, role-aware roadmaps & workspace polish",
        description:
          "Dashboard KPI cards, goals, and milestones now link straight to their views, roadmap editing controls adapt to workspace roles, team members can be removed directly from settings, and workspace pages load faster.",
      },
      {
        category: "fixed",
        title: "Notification preferences, board layout & accessibility",
        description:
          "Ensured in-app notification toggles and email digest settings are consistently respected, refined the 4-column Kanban grid and board toolbar fit, improved keyboard navigation on board cards, and added timezone-aware timestamps.",
      },
    ],
  },
  {
    id: "2026-12-task-tracking-and-ai-reliability",
    date: "2026-12-26",
    displayDate: "December 26, 2026",
    title: "Task assignment tracking & more reliable AI",
    summary:
      "Clearer visibility into who owns work, finer-grained notification settings, and steadier AI generation when upstream providers slow down.",
    items: [
      {
        category: "new",
        title: "Task assignment tracking & notification controls",
        description:
          "Track task assignments more clearly across boards and tune which workspace notifications you receive from settings.",
      },
      {
        category: "new",
        title: "Workspace danger zone",
        description:
          "Added a dedicated workspace management section for high-impact actions so destructive controls stay clearly separated.",
      },
      {
        category: "improved",
        title: "AI fallbacks & timeout handling",
        description:
          "Added automatic OpenRouter fallback models and request timeouts so roadmap and copilot actions recover gracefully under load.",
      },
      {
        category: "improved",
        title: "Module performance & indexing",
        description:
          "Streamlined internal data loading and index consistency for snappier board and workspace navigation.",
      },
    ],
  },
  {
    id: "2026-11-instant-dashboard-and-accessibility",
    date: "2026-11-28",
    displayDate: "November 28, 2026",
    title: "Instant dashboard switching, role-based assignments & accessibility upgrades",
    summary:
      "A major polish pass across the dashboard, task model, and core UI components—making VisionBoard faster to navigate and easier to use with a keyboard or screen reader.",
    items: [
      {
        category: "new",
        title: "Instant dashboard view switching",
        description:
          "Switch between dashboard views immediately without waiting on redundant reloads.",
      },
      {
        category: "new",
        title: "Role-based task assignments",
        description:
          "Assign multiple team members to a single task with explicit roles instead of a single flat assignee field.",
      },
      {
        category: "improved",
        title: "Native dialogs & keyboard accessibility",
        description:
          "Migrated modals to native HTML dialogs with proper focus handling, improved semantic markup, and added accessible reveals for truncated single-line text.",
      },
      {
        category: "improved",
        title: "Fewer redundant database queries",
        description:
          "Trimmed duplicate fetches and simplified dashboard components to speed up page loads.",
      },
      {
        category: "fixed",
        title: "Touch & scroll handling on boards",
        description:
          "Removed blocking touch handlers and added proper touch-cancel handling so mobile scrolling on Kanban boards feels natural.",
      },
    ],
  },
  {
    id: "2026-10-api-keys-and-reliability",
    date: "2026-10-06",
    displayDate: "October 6, 2026",
    title: "Hardened API keys & workspace performance",
    summary:
      "Tighter controls around API keys and scheduled endpoints alongside broad cleanup and performance improvements.",
    items: [
      {
        category: "improved",
        title: "Safer API key management",
        description:
          "Improved API key metadata, masked key suffixes for easier identification, and accurate revoked-key checks.",
      },
      {
        category: "improved",
        title: "Performance & cleanup pass",
        description:
          "Reduced database overhead and streamlined shared server utilities across core routes.",
      },
    ],
  },
  {
    id: "2026-09-ai-roadmaps-and-undo",
    date: "2026-09-27",
    displayDate: "September 27, 2026",
    title: "AI roadmap resume, board undo & blank templates",
    summary:
      "Better control over generated roadmaps and everyday board edits, plus email notification preferences and stronger account protection.",
    items: [
      {
        category: "new",
        title: "AI roadmap generator with resume support",
        description:
          "Resume in-progress AI roadmap generations without losing work if a request is interrupted.",
      },
      {
        category: "new",
        title: "Board undo & blank workspace template",
        description:
          "Undo accidental edits right on the board, or start from a clean slate with the new blank template option.",
      },
      {
        category: "new",
        title: "Email notifications & preferences",
        description:
          "Choose which workspace updates arrive in your inbox directly from your account preferences.",
      },
      {
        category: "improved",
        title: "Account lockout & rate limiting",
        description:
          "Strengthened sign-in protection with automatic lockout safeguards and improved rate limits on sensitive endpoints.",
      },
      {
        category: "fixed",
        title: "OAuth profile editing",
        description:
          "Corrected profile edit restrictions for users who sign in with Google OAuth.",
      },
    ],
  },
  {
    id: "2026-09-mcp-integrations",
    date: "2026-09-01",
    displayDate: "September 1, 2026",
    title: "MCP & WebMCP agent integrations",
    summary:
      "Connect VisionBoard directly to AI tools and browser agents using the Model Context Protocol.",
    items: [
      {
        category: "new",
        title: "Model Context Protocol (MCP) support",
        description:
          "Exposed structured MCP integration points so external AI clients can work alongside your VisionBoard workspace.",
      },
      {
        category: "new",
        title: "WebMCP browser tooling",
        description:
          "Added WebMCP support so compatible browser AI agents can interact cleanly with workspace actions.",
      },
    ],
  },
];

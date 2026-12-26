import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/layout/AppShell";
import { ProfileSection } from "@/components/settings/ProfileSection";
import { SecuritySection } from "@/components/settings/SecuritySection";
import { DataPrivacySection } from "@/components/settings/DataPrivacySection";
import { BillingSection } from "@/components/settings/BillingSection";
import { ApiKeysSection } from "@/components/settings/ApiKeysSection";
import { NotificationPreferencesSection } from "@/components/settings/NotificationPreferencesSection";
import { PLAN_LIMITS } from "@/lib/plan-limits";

export const metadata = {
  title: "Account Settings",
  description: "Manage your personal profile, security, notifications, plan, and data.",
  robots: { index: false, follow: false },
};

export default async function AccountPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");

  const now = new Date();
  const [user, memberships, ownedStorageRows] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        hashedPassword: true,
        createdAt: true,
        plan: true,
        aiCreditsUsed: true,
        stripeCustomerId: true,
        stripeCurrentPeriodEnd: true,
        stripeCancelAtPeriodEnd: true,
        accounts: { select: { provider: true } },
        sessions: { where: { expires: { gt: now } }, select: { id: true } },
      },
    }),
    prisma.workspaceMember.findMany({
      where: { userId: session.user.id },
      include: {
        workspace: {
          select: { id: true, name: true, ownerId: true },
        },
      },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.workspace.findMany({
      where: { ownerId: session.user.id },
      select: { storageUsedBytes: true },
    }),
  ]);

  if (!user) redirect("/auth/login");

  const primaryMembership = memberships[0] ?? null;
  const isOwner = primaryMembership
    ? primaryMembership.workspace.ownerId === session.user.id
    : false;
  const plan = user.plan;
  const limits = PLAN_LIMITS[plan];

  const totalStorageUsedBytes = ownedStorageRows.reduce(
    (sum, row) => sum + Number(row.storageUsedBytes ?? 0),
    0
  );
  const connectedProviders = Array.from(new Set(user.accounts.map((a) => a.provider)));

  return (
    <AppShell
      workspaceId={null}
      workspaces={memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
      }))}
      role={session.user.role}
      plan={plan}
      aiCreditsUsed={user.aiCreditsUsed}
      aiCreditsMax={PLAN_LIMITS[plan].aiCreditsPerMonth ?? -1}
      userId={session.user.id}
      userName={user.name}
      userEmail={user.email}
      userImage={user.image}
      emailVerified={session.user.emailVerified}
      isOwner={isOwner}
    >
      <div className="max-w-2xl mx-auto space-y-8">
        {/* ── Header ── */}
        <div>
          <h1 className="text-2xl font-bold text-ink">Account Settings</h1>
          <p className="text-slate text-sm mt-1">
            Manage your personal profile, security, notifications, plan, and data.
          </p>
        </div>

        {/* ── Profile & Regional Preferences ── */}
        <ProfileSection
          initialName={user.name}
          initialEmail={user.email}
          initialImage={user.image}
          isOAuthUser={user.hashedPassword === null}
        />

        {/* ── Security & Sign-In ── */}
        <SecuritySection
          hasPassword={user.hashedPassword !== null}
          connectedProviders={connectedProviders}
          otherSessionCount={Math.max(0, user.sessions.length - 1)}
        />

        {/* ── Plan & Billing ── */}
        <BillingSection
          plan={plan}
          limits={limits}
          isOwnerOrAdmin={true}
          stripeCustomerId={user.stripeCustomerId ?? null}
          stripeCurrentPeriodEnd={user.stripeCurrentPeriodEnd?.toISOString() ?? null}
          stripeCancelAtPeriodEnd={user.stripeCancelAtPeriodEnd}
          aiCreditsUsed={user.aiCreditsUsed}
          storageUsedBytes={totalStorageUsedBytes}
        />

        {/* ── Email & In-App Notifications Preferences ── */}
        <NotificationPreferencesSection />

        {/* ── API Keys ── */}
        <ApiKeysSection />

        {/* ── Data & Privacy ── */}
        <DataPrivacySection userEmail={user.email} />
      </div>
    </AppShell>
  );
}

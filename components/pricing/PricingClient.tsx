"use client";

import { useEffect, useState } from "react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import PricingHero from "@/components/pricing/PricingHero";
import PricingCards from "@/components/pricing/PricingCards";
import PricingComparisonTable from "@/components/pricing/PricingComparisonTable";
import PricingFAQ from "@/components/pricing/PricingFAQ";
import PricingCTA from "@/components/pricing/PricingCTA";

interface PricingClientProps {
  isAuthenticated?: boolean;
  workspaceId?: string;
  currentPlan?: string;
}

export default function PricingClient({
  isAuthenticated = false,
  workspaceId: initialWorkspaceId,
  currentPlan: initialPlan,
}: PricingClientProps) {
  const [isAnnual, setIsAnnual] = useState(false);
  const [workspaceId, setWorkspaceId] = useState(initialWorkspaceId);
  const [currentPlan, setCurrentPlan] = useState(initialPlan);

  // Refresh plan/workspace in the background after paint so SSR stays instant
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.user) return;
        if (typeof data.user.plan === "string") {
          setCurrentPlan(data.user.plan);
        }
        const firstWorkspaceId = data.user.memberships?.[0]?.workspace?.id;
        if (typeof firstWorkspaceId === "string" && firstWorkspaceId) {
          setWorkspaceId(firstWorkspaceId);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  return (
    <div className="min-h-screen bg-offwhite text-ink font-sans flex flex-col justify-between">
      <div>
        <Header isAuthenticated={isAuthenticated} />
        <main id="main-content" tabIndex={-1} className="space-y-4">
          <PricingHero isAnnual={isAnnual} setIsAnnual={setIsAnnual} />
          <PricingCards
            isAnnual={isAnnual}
            isAuthenticated={isAuthenticated}
            workspaceId={workspaceId}
            currentPlan={currentPlan}
          />
          <PricingComparisonTable />
          <PricingFAQ />
          <PricingCTA />
        </main>
      </div>
      <Footer />
    </div>
  );
}

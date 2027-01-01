import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import BottomCTA from "@/components/BottomCTA";
import JsonLd from "@/components/seo/JsonLd";
import ChangelogClient from "@/components/changelog/ChangelogClient";
import { CHANGELOG_ENTRIES } from "@/lib/changelog";
import { leanAuth } from "@/lib/auth/lean";

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || "https://vision-board.tech";

export const metadata: Metadata = {
  title: "Changelog — Product Updates & Release Notes",
  description:
    "Follow the latest VisionBoard releases, new features, performance improvements, and bug fixes as we ship.",
  openGraph: {
    title: "VisionBoard Changelog — Product Updates & Release Notes",
    description:
      "See what's new in VisionBoard: AI roadmap updates, board improvements, accessibility upgrades, and more.",
    url: `${siteUrl}/changelog`,
    siteName: "VisionBoard",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: `${siteUrl}/opengraph-image`,
        width: 1200,
        height: 630,
        alt: "VisionBoard Changelog — Product Updates & Release Notes",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@ariyoaresa",
    creator: "@ariyoaresa",
    title: "VisionBoard Changelog — Product Updates & Release Notes",
    description:
      "See what's new in VisionBoard: AI roadmap updates, board improvements, accessibility upgrades, and more.",
    images: [`${siteUrl}/twitter-image`],
  },
  alternates: {
    canonical: `${siteUrl}/changelog`,
  },
};

export default async function ChangelogPage() {
  const session = await leanAuth().catch(() => null);
  const isAuthenticated = Boolean(session?.user?.id);

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: siteUrl,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Changelog",
        item: `${siteUrl}/changelog`,
      },
    ],
  };

  return (
    <div className="min-h-screen bg-offwhite flex flex-col">
      <JsonLd data={breadcrumbJsonLd} />
      <Header isAuthenticated={isAuthenticated} />

      <main
        id="main-content"
        className="flex-1 max-w-5xl mx-auto w-full px-6 py-14 sm:py-16 space-y-12"
      >
        {/* Hero */}
        <section className="text-center max-w-2xl mx-auto space-y-4">
          <span className="inline-block text-xs font-bold tracking-wider text-blue uppercase bg-blue-faint px-3 py-1 rounded-full border border-blue-light">
            Changelog
          </span>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-ink tracking-tight">
            Product updates &amp; release notes
          </h1>
          <p className="text-slate text-base sm:text-lg leading-relaxed">
            A running log of new features, improvements, and fixes shipped to
            VisionBoard.
          </p>
        </section>

        <ChangelogClient entries={CHANGELOG_ENTRIES} />
      </main>

      <BottomCTA />
      <Footer />
    </div>
  );
}

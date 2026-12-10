import type { Metadata } from "next";

import { SITE_URL } from "#lib/config/site";

import DailyProfileOverlay from "@/app/components/DailyProfileOverlay";
import { SeascapeCanvas } from "@/components/seascape-canvas";

export const revalidate = 3600;

// Canonical lives here rather than in the root layout so it isn't inherited by
// routes that don't set their own (404s, the noindex /variations page).
export const metadata: Metadata = {
  alternates: {
    canonical: "/",
    types: { "application/rss+xml": `${SITE_URL}/feed.xml` },
  },
};

export default function Home() {
  return (
    <section className="home-seascape" aria-label="Jason Makes animated home">
      <SeascapeCanvas />
      <DailyProfileOverlay />
    </section>
  );
}

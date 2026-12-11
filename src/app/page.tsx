import type { Metadata } from "next";

import { SITE_URL } from "#lib/config/site";
import { getLatestWork } from "#lib/data/home";

import DailyCurrent from "@/app/components/DailyCurrent";
import HomeIntro from "@/app/components/HomeIntro";
import LatestWork from "@/app/components/LatestWork";
import SeaBackdrop from "@/components/SeaBackdrop";

export const revalidate = 3600;

// Canonical lives here rather than in the root layout so it isn't inherited by
// routes that don't set their own (404s, the noindex /variations page).
export const metadata: Metadata = {
  alternates: {
    canonical: "/",
    types: { "application/rss+xml": `${SITE_URL}/feed.xml` },
  },
};

/**
 * The page sits on the inner pages' gradient; the animated sea is only seen
 * through the round window (DailyCurrent → HomeWindow). globals.css lays the
 * three parts on the 12-column grid ("Homepage").
 */
export default async function Home() {
  const latest = await getLatestWork();

  return (
    <main className="home">
      <SeaBackdrop />
      <div className="home__intro">
        <HomeIntro />
      </div>
      <div className="home__window">
        <DailyCurrent />
      </div>
      <div className="home__latest">
        <LatestWork items={latest} />
      </div>
    </main>
  );
}

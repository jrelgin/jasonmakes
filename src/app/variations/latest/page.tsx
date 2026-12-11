import type { Metadata } from "next";
import Link from "next/link";

import DailyCurrent from "@/app/components/DailyCurrent";
import HomeIntro from "@/app/components/HomeIntro";
import SeaBackdrop from "@/components/SeaBackdrop";

import LatestVariant, { type Variant } from "./LatestVariant";
import { getVariantItems } from "./data";
import styles from "./latest-variants.module.css";

export const metadata: Metadata = {
  title: "Latest Variations | Jason Makes",
  description:
    "Scratch page for comparing treatments of the homepage's latest list.",
  robots: { index: false, follow: false },
};

const VARIANTS: { id: Variant; label: string }[] = [
  { id: "now", label: "Now" },
  { id: "marks", label: "Marks" },
  { id: "frames", label: "Frames" },
  { id: "emblems", label: "Emblems" },
];

/**
 * /variations/latest — the real homepage with the "Latest" list swapped for a
 * variant, picked with ?v=. URL-only and noindex, like /variations. Nothing
 * here changes the live homepage.
 */
export default async function LatestVariationsPage({
  searchParams,
}: {
  searchParams: Promise<{ v?: string }>;
}) {
  const { v } = await searchParams;
  const variant: Variant = VARIANTS.some((x) => x.id === v)
    ? (v as Variant)
    : "marks";
  const items = await getVariantItems();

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
        <LatestVariant items={items} variant={variant} />
      </div>
      <nav className={styles.switcher} aria-label="Variant">
        {VARIANTS.map(({ id, label }) => (
          <Link
            key={id}
            href={`/variations/latest?v=${id}`}
            aria-current={id === variant ? "page" : undefined}
            scroll={false}
          >
            {label}
          </Link>
        ))}
      </nav>
    </main>
  );
}

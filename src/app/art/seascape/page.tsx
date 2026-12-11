import type { Metadata } from "next";
import Link from "next/link";

import { SeascapeCanvas } from "@/components/seascape-canvas";

import { buildContentMetadata } from "../../../../lib/config/site";

export const metadata: Metadata = buildContentMetadata({
  title: "Seascape",
  description:
    "A living ukiyo-e seascape: seigaiha waves under a dotted sun by day, and a sea beast under a crescent moon by night.",
  path: "/art/seascape",
  image: "/images/hobby-projects/seascape/heroImage.png",
  imageDimensions: { width: 1600, height: 900 },
});

/**
 * The seascape as a standalone piece, at full strength ("vivid"): white sky,
 * a sun whose rings sweep the whole sky, full-contrast foam lines. The night
 * scene (sea beast included) follows the site's day/night switch.
 */
export default function SeascapeArtPage() {
  return (
    <section
      className="home-seascape"
      aria-label="Seascape, an animated artwork"
    >
      <SeascapeCanvas look="vivid" />
      <div className="art-caption home-glass">
        <h1 className="art-caption__title">Seascape</h1>
        <p className="art-caption__sub">
          Switch to night to see what lives under the waves.{" "}
          <Link href="/hobbies/seascape" className="art-caption__more">
            About this piece
          </Link>
        </p>
      </div>
    </section>
  );
}

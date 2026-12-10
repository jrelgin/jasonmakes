import type { ReactNode } from "react";

import SeaBackdrop from "@/components/SeaBackdrop";
import SiteFooter, { type FooterWidth } from "@/components/SiteFooter";

/**
 * PageShell — wraps an inner page in the "Undertow" atmosphere. The homepage
 * keeps its full animated canvas; every other page renders this calmer
 * gradient ground with content set straight on it and the waves as its footer.
 */
export default function PageShell({
  children,
  width,
}: {
  children: ReactNode;
  /** The page's content max-width, so the footer lines up with it. */
  width?: FooterWidth;
}) {
  return (
    <div className="page-shell">
      <SeaBackdrop />
      <div className="page-shell__content">{children}</div>
      <SiteFooter width={width} />
    </div>
  );
}

import type { ReactNode } from "react";

import BackLink from "./BackLink";
import DriftingWave from "./DriftingWave";

type DetailPageHeaderProps = {
  backHref: string;
  backLabel: string;
  meta?: ReactNode;
  title: string;
  children?: ReactNode;
};

/**
 * DetailPageHeader — the shared masthead for article, case-study, and hobby
 * detail pages: a back link, the Gloock title, an optional meta line below it,
 * and the drifting-wave flourish. Nothing else sits above the title — see
 * docs/eyebrows.md. `children` holds any per-section extras (action buttons,
 * MetaGrid, KeyPointsList).
 */
export default function DetailPageHeader({
  backHref,
  backLabel,
  meta,
  title,
  children,
}: DetailPageHeaderProps) {
  return (
    <header className="u-rise">
      <BackLink href={backHref} label={backLabel} />
      <h1 className="u-title mt-5 text-4xl md:text-5xl lg:text-6xl">{title}</h1>
      {meta ? <p className="u-meta mt-4 text-sm">{meta}</p> : null}
      <DriftingWave className="mt-8" />
      {children}
    </header>
  );
}

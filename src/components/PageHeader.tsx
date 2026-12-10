import type { ReactNode } from "react";

import DriftingWave from "@/components/DriftingWave";

type PageHeaderProps = {
  title: ReactNode;
  subtitle?: ReactNode;
};

/**
 * PageHeader — the shared masthead for inner pages: a Gloock display title, an
 * optional lede, and the drifting-wave flourish. No eyebrow — see
 * docs/eyebrows.md.
 */
export default function PageHeader({ title, subtitle }: PageHeaderProps) {
  return (
    <header className="u-rise">
      <h1 className="u-title text-5xl md:text-6xl lg:text-7xl">{title}</h1>
      {subtitle ? (
        <p className="u-lede mt-5 max-w-2xl text-xl md:text-2xl">{subtitle}</p>
      ) : null}
      <DriftingWave className="mt-8" />
    </header>
  );
}

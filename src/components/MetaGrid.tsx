import KeyPointsList from "./KeyPointsList";

type MetaGridItem = {
  label: string;
  value: string;
};

type MetaGridProps = {
  items: MetaGridItem[];
  /** A full-width last row: case-study outcomes or hobby highlights. */
  points?: { label: string; items: string[] };
};

/**
 * MetaGrid — the frosted definition-list panel used to summarize a piece of
 * work (role/scope/industry, or type/status/built-with) on detail pages. Key
 * points, when given, take the full width below the short facts.
 */
export default function MetaGrid({ items, points }: MetaGridProps) {
  const hasPoints = Boolean(points && points.items.length > 0);

  if (items.length === 0 && !hasPoints) {
    return null;
  }

  return (
    <dl className="frost-panel mt-8 grid gap-5 p-6 text-sm sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="u-label text-sm">{item.label}</dt>
          <dd className="mt-1.5 text-[var(--u-ink-strong)]">{item.value}</dd>
        </div>
      ))}
      {points && hasPoints ? (
        <div className="col-span-full">
          <dt className="u-label text-sm">{points.label}</dt>
          <dd className="mt-2">
            <KeyPointsList items={points.items} />
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

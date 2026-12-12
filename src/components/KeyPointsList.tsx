import { cn } from "#lib/utils/cn";

type KeyPointsListProps = {
  items: string[];
  className?: string;
};

/**
 * KeyPointsList — case-study outcomes and hobby highlights, set as a plain
 * list: body-size text, a short accent tick, wrapped lines hanging under the
 * text. Deliberately not a left rule per item, which is the blockquote style
 * (see docs/conventions.md). It sits as the last row of MetaGrid on detail
 * pages and never on listing cards.
 */
export default function KeyPointsList({
  items,
  className,
}: KeyPointsListProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <ul className={cn("key-points", className)}>
      {items.map((point) => (
        <li key={point}>{point}</li>
      ))}
    </ul>
  );
}

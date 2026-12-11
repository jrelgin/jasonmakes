import Image from "next/image";
import Link from "next/link";

import type { VariantItem } from "./data";
import { KindMark } from "./icons";
import styles from "./latest-variants.module.css";

export type Variant = "now" | "marks" | "frames" | "emblems";

const LABEL: Record<VariantItem["kind"], string> = {
  article: "Article",
  "case-study": "Case study",
  hobby: "Hobby project",
};

/**
 * The homepage "Latest" list with one idea applied per variant. Same rows,
 * same rules, same place on the page; only the tile and meta line change.
 *
 * - now: the live list, for comparison
 * - marks: an inked mark per kind in the meta line, plus a richer meta line
 * - frames: the photo is mounted differently per kind (logbook page, chart
 *   neatline, specimen card)
 * - emblems: the screenshot is replaced by the kind's inked mark on the
 *   wave tile
 */
export default function LatestVariant({
  items,
  variant,
}: {
  items: VariantItem[];
  variant: Variant;
}) {
  return (
    <nav className="home-latest" aria-labelledby="home-latest-title">
      <h2 id="home-latest-title" className="home-latest__heading">
        Latest
      </h2>
      <ul className="home-latest__list">
        {items.map((item) => (
          <li key={item.kind}>
            <Link href={item.href} className="home-latest__item" prefetch>
              <Media item={item} variant={variant} />
              <span className="home-latest__text">
                <span className="home-latest__title">{item.title}</span>
                <Meta item={item} variant={variant} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Meta({ item, variant }: { item: VariantItem; variant: Variant }) {
  if (variant === "now") {
    return <span className="home-latest__meta">{item.meta}</span>;
  }

  const parts = [LABEL[item.kind], item.detail, item.date].filter(Boolean);

  return (
    <span className={`home-latest__meta ${styles.meta}`}>
      {variant === "marks" ? (
        <KindMark kind={item.kind} className={styles.metaMark} />
      ) : null}
      <span>{parts.join(" · ")}</span>
    </span>
  );
}

function Picture({ item }: { item: VariantItem }) {
  if (!item.image) {
    return <span className="home-latest__wave" />;
  }
  return (
    <Image
      src={item.image}
      alt=""
      fill
      sizes="(max-width: 767px) 72px, 112px"
      className="home-latest__image"
    />
  );
}

function Media({ item, variant }: { item: VariantItem; variant: Variant }) {
  if (variant === "emblems") {
    return (
      <span
        className={`home-latest__media ${styles.emblem}`}
        data-kind={item.kind}
        aria-hidden="true"
      >
        <KindMark kind={item.kind} className={styles.emblemMark} />
      </span>
    );
  }

  if (variant === "frames") {
    return (
      <span
        className={`home-latest__media ${styles.frame}`}
        data-kind={item.kind}
        aria-hidden="true"
      >
        <span className={styles.pic}>
          <Picture item={item} />
        </span>
        {item.kind === "article" ? <span className={styles.corners} /> : null}
        {item.kind === "hobby" && item.number ? (
          <span className={styles.tag}>No. {item.number}</span>
        ) : null}
      </span>
    );
  }

  return (
    <span className="home-latest__media" aria-hidden="true">
      <Picture item={item} />
    </span>
  );
}

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";

import type { LatestItem } from "#lib/data/home";

/** The first row's beat in the homepage load sequence (docs/motion.md). */
const FIRST_BEAT = 4;

type LatestWorkProps = {
  items: LatestItem[];
};

/**
 * The three newest articles (topped up with hobby projects while there are
 * fewer than three), as ruled rows with a small feature image. Entries without an image get a wave-pattern tile so
 * the rows still line up. The "Latest" heading is for screen readers. The rows
 * rise in after the intro.
 */
export default function LatestWork({ items }: LatestWorkProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <nav className="home-latest" aria-labelledby="home-latest-title">
      <h2 id="home-latest-title" className="home-latest__heading">
        Latest
      </h2>
      <ul className="home-latest__list">
        {items.map((item, index) => (
          <li
            key={item.href}
            className="u-rise"
            style={{ "--rise": FIRST_BEAT + index } as CSSProperties}
          >
            <Link href={item.href} className="home-latest__item" prefetch>
              <span className="home-latest__media" aria-hidden="true">
                {item.image ? (
                  <Image
                    src={item.image}
                    alt=""
                    fill
                    sizes="(max-width: 767px) 72px, 112px"
                    className="home-latest__image"
                  />
                ) : (
                  <span
                    className="home-latest__wave"
                    data-testid="latest-wave-tile"
                  />
                )}
              </span>
              <span className="home-latest__text">
                <span className="home-latest__title">{item.title}</span>
                <span className="home-latest__meta">{item.meta}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

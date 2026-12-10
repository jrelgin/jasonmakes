import Image from "next/image";
import Link from "next/link";

import type { LatestItem } from "#lib/data/home";

type LatestWorkProps = {
  items: LatestItem[];
};

/**
 * The newest article, hobby project and case study. Wide screens show each
 * with its feature image; phones show a plain list. Entries without an image
 * get a wave-pattern tile so the row still lines up.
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
        {items.map((item) => (
          <li key={item.kind}>
            <Link href={item.href} className="home-latest__item" prefetch>
              <span className="home-latest__media" aria-hidden="true">
                {item.image ? (
                  <Image
                    src={item.image}
                    alt=""
                    fill
                    sizes="(max-width: 767px) 1px, (max-width: 1023px) 30vw, (max-width: 1440px) 240px, 17vw"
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

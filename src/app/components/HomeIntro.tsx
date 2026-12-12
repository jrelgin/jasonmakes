import Link from "next/link";
import type { CSSProperties } from "react";

/** Load-sequence beat (docs/motion.md): the lines rise one after another. */
function beat(index: number): CSSProperties {
  return { "--rise": index } as CSSProperties;
}

/**
 * Homepage intro: who I am, set as the page's headline in three designed
 * lines. The type is sized to its column so the longest line always fits.
 * Beats 0–3 of the homepage load sequence.
 */
export default function HomeIntro() {
  return (
    <section className="home-intro" aria-labelledby="home-intro-title">
      <h1 id="home-intro-title" className="home-intro__title">
        <span className="u-rise" style={beat(0)}>
          I&rsquo;m Jason Elgin.
        </span>{" "}
        <span className="u-rise" style={beat(1)}>
          I lead product at
        </span>{" "}
        <span className="u-rise" style={beat(2)}>
          Standard Education.
        </span>
      </h1>
      <p className="home-intro__sub u-rise" style={beat(3)}>
        I also make games, tools, and small systems.{" "}
        <Link href="/about" className="home-intro__more">
          More about me
        </Link>
      </p>
    </section>
  );
}

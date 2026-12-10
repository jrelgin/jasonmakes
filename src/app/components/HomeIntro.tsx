import Link from "next/link";

/**
 * Homepage intro: who I am, set as the page's headline. The line breaks are
 * designed per width: wide screens break after "I lead product"; phones set it
 * in three lines. Each <br> shows only at its breakpoint (see globals.css).
 */
export default function HomeIntro() {
  return (
    <section
      className="home-intro home-glass"
      aria-labelledby="home-intro-title"
    >
      <h1 id="home-intro-title" className="home-intro__title">
        I&rsquo;m Jason Elgin.
        <br className="br-narrow" /> I lead product
        <br className="br-wide" /> at
        <br className="br-narrow" /> Standard Education.
      </h1>
      <p className="home-intro__sub">
        I also make games, tools, and small systems.{" "}
        <Link href="/about" className="home-intro__more">
          More about me
        </Link>
      </p>
    </section>
  );
}

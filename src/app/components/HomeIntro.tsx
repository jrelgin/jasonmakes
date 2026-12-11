import Link from "next/link";

/**
 * Homepage intro: who I am, set as the page's headline in three designed
 * lines. The type is sized to its column so the longest line always fits.
 */
export default function HomeIntro() {
  return (
    <section className="home-intro" aria-labelledby="home-intro-title">
      <h1 id="home-intro-title" className="home-intro__title">
        <span>I&rsquo;m Jason Elgin.</span> <span>I lead product at</span>{" "}
        <span>Standard Education.</span>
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

import DriftingWave from "@/components/DriftingWave";
import FeatureImage from "@/components/FeatureImage";
import PageShell from "@/components/PageShell";
import MarkdocContent from "@/components/markdoc/MarkdocContent";
import { buildListingMetadata } from "../../../lib/config/site";
import { getAboutContent, getSiteSettings } from "../../../lib/data/settings";

export const metadata = buildListingMetadata({
  title: "About | Jason Makes",
  description:
    "I'm Jason Elgin, Head of Product at Standard Education, with over 15 years of turning messy problems into software that works.",
  path: "/about",
});

export default async function AboutPage() {
  const [about, settings] = await Promise.all([
    getAboutContent(),
    getSiteSettings(),
  ]);

  return (
    <PageShell>
      <section className="container mx-auto max-w-4xl px-4 py-16 md:py-24">
        <div className="read-veil">
          <div className="u-rise max-w-3xl">
            <h1 className="u-title text-5xl md:text-6xl lg:text-7xl">
              {settings.authorName}
            </h1>
            <p className="u-lede mt-5 text-2xl">{about.lede}</p>
            <DriftingWave className="mt-8" />
          </div>

          <FeatureImage
            src="/images/about/jason-elgin.jpg"
            alt={`Portrait of ${settings.authorName}`}
            aspect="natural"
          />

          {about.body && (
            <div className="ink-prose u-rise u-rise-1 mt-10 max-w-2xl">
              <MarkdocContent content={about.body} />
            </div>
          )}
        </div>
      </section>
    </PageShell>
  );
}

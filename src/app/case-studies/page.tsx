import EmptyState from "@/components/EmptyState";
import FeatureCard from "@/components/FeatureCard";
import IndexRow from "@/components/IndexRow";
import PageHeader from "@/components/PageHeader";
import PageShell from "@/components/PageShell";
import { buildListingMetadata } from "../../../lib/config/site";
import { listCaseStudies } from "../../../lib/data/content";

export const metadata = buildListingMetadata({
  title: "Case Studies | Jason Makes",
  description:
    "How I've led product and design at Standard Education, Glass, and FullStory: the problem, the decisions, and what changed.",
  path: "/case-studies",
});

export const dynamic = "force-static";

export default async function CaseStudiesPage() {
  const caseStudies = await listCaseStudies();
  const [featured, ...rest] = caseStudies;

  return (
    <PageShell width="5xl">
      <section className="container mx-auto max-w-5xl px-4 py-16 md:py-24">
        <div className="read-veil">
          <PageHeader
            title="Case Studies"
            subtitle="Product strategy, UX systems, and interface design for teams building complex software."
          />

          {caseStudies.length === 0 ? (
            <EmptyState>No case studies yet — check back soon.</EmptyState>
          ) : (
            <>
              <div className="u-rise u-rise-1 mt-14">
                <FeatureCard
                  href={`/case-studies/${featured.slug}`}
                  image={
                    featured.heroImage
                      ? { src: featured.heroImage, alt: featured.title }
                      : undefined
                  }
                  meta={[featured.client, featured.role]
                    .filter(Boolean)
                    .join(" · ")}
                  title={featured.title}
                  excerpt={featured.excerpt}
                  points={featured.outcomes}
                  cta="Read case study"
                />
              </div>

              {rest.length > 0 && (
                <ul className="u-rise u-rise-2 mt-16 border-t border-[var(--u-hairline)]">
                  {rest.map((caseStudy, index) => (
                    <IndexRow
                      key={caseStudy.slug}
                      href={`/case-studies/${caseStudy.slug}`}
                      displayNumber={index + 2}
                      meta={[caseStudy.client, caseStudy.role]
                        .filter(Boolean)
                        .join(" · ")}
                      title={caseStudy.title}
                      excerpt={caseStudy.excerpt}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </section>
    </PageShell>
  );
}

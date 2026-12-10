import { formatShortDate } from "../../src/lib/date";
import {
  type CaseStudy,
  type HobbyProject,
  listArticles,
  listCaseStudies,
  listHobbyProjects,
  resolveArticleFeatureImage,
  resolveHobbyFeatureImage,
} from "./content";

export type LatestKind = "article" | "hobby" | "case-study";

export type LatestItem = {
  kind: LatestKind;
  href: string;
  title: string;
  /** Type and date, shown under the title, e.g. "Article · Dec 7". */
  meta: string;
  /** Feature image path, or null when the entry has none (case studies). */
  image: string | null;
};

/**
 * Newest first by publish date. Case studies and hobby projects come back from
 * their list helpers in curated (sortOrder) order, so re-sort them here. Many
 * hobby projects share a date, so ties fall back to sortOrder, then title.
 */
function newest<
  T extends { publishDate: string; title: string; sortOrder?: number | null },
>(items: T[]): T | undefined {
  return [...items].sort((a, b) => {
    if (a.publishDate !== b.publishDate) {
      return a.publishDate > b.publishDate ? -1 : 1;
    }
    const aOrder = a.sortOrder ?? Number.POSITIVE_INFINITY;
    const bOrder = b.sortOrder ?? Number.POSITIVE_INFINITY;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return a.title.localeCompare(b.title);
  })[0];
}

function meta(label: string, publishDate: string): string {
  const date = formatShortDate(publishDate);
  return date ? `${label} · ${date}` : label;
}

/** The newest article, hobby project and case study, in that order. */
export async function getLatestWork(): Promise<LatestItem[]> {
  const [articles, projects, caseStudies] = await Promise.all([
    listArticles(),
    listHobbyProjects(),
    listCaseStudies(),
  ]);

  const items: LatestItem[] = [];

  const article = newest(articles);
  if (article) {
    items.push({
      kind: "article",
      href: `/articles/${article.slug}`,
      title: article.title,
      meta: meta("Article", article.publishDate),
      image: resolveArticleFeatureImage(article),
    });
  }

  const project = newest<HobbyProject>(projects);
  if (project) {
    items.push({
      kind: "hobby",
      href: `/hobbies/${project.slug}`,
      title: project.title,
      meta: meta("Hobby project", project.publishDate),
      image: resolveHobbyFeatureImage(project),
    });
  }

  const caseStudy = newest<CaseStudy>(caseStudies);
  if (caseStudy) {
    items.push({
      kind: "case-study",
      href: `/case-studies/${caseStudy.slug}`,
      title: caseStudy.title,
      meta: meta("Case study", caseStudy.publishDate),
      image: caseStudy.heroImage,
    });
  }

  return items;
}

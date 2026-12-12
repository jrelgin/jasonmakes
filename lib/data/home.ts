import { formatShortDate } from "../../src/lib/date";
import {
  type Article,
  type HobbyProject,
  listArticles,
  listHobbyProjects,
  resolveArticleFeatureImage,
  resolveHobbyFeatureImage,
} from "./content";

export type LatestKind = "article" | "hobby";

export type LatestItem = {
  kind: LatestKind;
  href: string;
  title: string;
  /** Type and date, shown under the title, e.g. "Article · Dec 7". */
  meta: string;
  /** Feature image path, or null when the entry has none. */
  image: string | null;
};

/**
 * Newest first by publish date. Many hobby projects share a date, so ties
 * fall back to sortOrder, then title.
 */
function byNewest<
  T extends { publishDate: string; title: string; sortOrder?: number | null },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.publishDate !== b.publishDate) {
      return a.publishDate > b.publishDate ? -1 : 1;
    }
    const aOrder = a.sortOrder ?? Number.POSITIVE_INFINITY;
    const bOrder = b.sortOrder ?? Number.POSITIVE_INFINITY;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return a.title.localeCompare(b.title);
  });
}

function meta(label: string, publishDate: string): string {
  const date = formatShortDate(publishDate);
  return date ? `${label} · ${date}` : label;
}

const LATEST_COUNT = 3;

function articleItem(article: Article): LatestItem {
  return {
    kind: "article",
    href: `/articles/${article.slug}`,
    title: article.title,
    meta: meta("Article", article.publishDate),
    image: resolveArticleFeatureImage(article),
  };
}

function hobbyItem(project: HobbyProject): LatestItem {
  return {
    kind: "hobby",
    href: `/hobbies/${project.slug}`,
    title: project.title,
    meta: meta("Hobby project", project.publishDate),
    image: resolveHobbyFeatureImage(project),
  };
}

/**
 * The homepage list: the three newest articles. While there are fewer than
 * three, the featured hobby project (the one pinned first on /hobbies) fills
 * the next slot, then the newest other hobby projects.
 */
export async function getLatestWork(): Promise<LatestItem[]> {
  const articles = byNewest(await listArticles());
  const items = articles.slice(0, LATEST_COUNT).map(articleItem);

  if (items.length >= LATEST_COUNT) {
    return items;
  }

  const projects = await listHobbyProjects();
  const [featured, ...others] = projects;
  const fill = featured ? [featured, ...byNewest(others)] : [];

  for (const project of fill) {
    if (items.length >= LATEST_COUNT) break;
    items.push(hobbyItem(project));
  }

  return items;
}

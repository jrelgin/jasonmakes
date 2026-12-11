import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  listArticles,
  listCaseStudies,
  listHobbyProjects,
} from "#lib/data/content";
import { type LatestItem, getLatestWork } from "#lib/data/home";

import { formatShortDate } from "@/lib/date";

/**
 * The live "Latest" rows, plus the detail each variant's meta line needs:
 * reading time for the article, client for the case study, project type and
 * catalogue number for the hobby project. Scratch code for /variations/latest.
 */
export type VariantItem = LatestItem & {
  /** Second meta fact, between the type and the date. */
  detail: string | null;
  date: string | null;
  /** Hobby projects only: how many there are, so the newest reads "No. 14". */
  number: number | null;
};

const WORDS_PER_MINUTE = 230;

async function readingMinutes(slug: string): Promise<number | null> {
  try {
    const raw = await readFile(
      path.join(process.cwd(), "content/articles", `${slug}.mdoc`),
      "utf8",
    );
    const body = raw.replace(/^---[\s\S]*?---/, "");
    const words = body.split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
  } catch {
    return null;
  }
}

export async function getVariantItems(): Promise<VariantItem[]> {
  const [latest, articles, caseStudies, projects] = await Promise.all([
    getLatestWork(),
    listArticles(),
    listCaseStudies(),
    listHobbyProjects(),
  ]);

  return Promise.all(
    latest.map(async (item): Promise<VariantItem> => {
      const slug = item.href.split("/").pop() ?? "";

      if (item.kind === "article") {
        const entry = articles.find((a) => a.slug === slug);
        const minutes = await readingMinutes(slug);
        return {
          ...item,
          detail: minutes ? `${minutes} min read` : null,
          date: formatShortDate(entry?.publishDate ?? ""),
          number: null,
        };
      }

      if (item.kind === "case-study") {
        const entry = caseStudies.find((c) => c.slug === slug);
        return {
          ...item,
          detail: entry?.client || null,
          date: formatShortDate(entry?.publishDate ?? ""),
          number: null,
        };
      }

      const entry = projects.find((p) => p.slug === slug);
      return {
        ...item,
        detail: entry?.projectType || null,
        date: formatShortDate(entry?.publishDate ?? ""),
        number: projects.length,
      };
    }),
  );
}

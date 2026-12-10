import { describe, expect, it } from "vitest";

import {
  listArticles,
  listCaseStudies,
  listHobbyProjects,
} from "../../../lib/data/content";
import { getLatestWork } from "../../../lib/data/home";

const newestDate = (items: { publishDate: string }[]) =>
  items
    .map((item) => item.publishDate)
    .sort()
    .at(-1);

describe("getLatestWork", () => {
  it("returns the newest article, hobby project and case study, in that order", async () => {
    const [latest, articles, projects, caseStudies] = await Promise.all([
      getLatestWork(),
      listArticles(),
      listHobbyProjects(),
      listCaseStudies(),
    ]);

    expect(latest.map((item) => item.kind)).toEqual([
      "article",
      "hobby",
      "case-study",
    ]);

    const [article, project, caseStudy] = latest;
    const byHref = (prefix: string, slug: string) => `${prefix}/${slug}`;

    const newestArticle = articles.find(
      (a) => byHref("/articles", a.slug) === article.href,
    );
    const newestProject = projects.find(
      (p) => byHref("/hobbies", p.slug) === project.href,
    );
    const newestCaseStudy = caseStudies.find(
      (c) => byHref("/case-studies", c.slug) === caseStudy.href,
    );

    expect(newestArticle?.publishDate).toBe(newestDate(articles));
    expect(newestProject?.publishDate).toBe(newestDate(projects));
    expect(newestCaseStudy?.publishDate).toBe(newestDate(caseStudies));
  });

  it("labels each item with its type and short date", async () => {
    const latest = await getLatestWork();

    expect(latest[0].meta).toMatch(/^Article · [A-Z][a-z]{2} \d{1,2}$/);
    expect(latest[1].meta).toMatch(/^Hobby project · [A-Z][a-z]{2} \d{1,2}$/);
    expect(latest[2].meta).toMatch(/^Case study · [A-Z][a-z]{2} \d{1,2}$/);
  });

  it("gives articles and hobby projects an image and case studies only their hero", async () => {
    const [latest, caseStudies] = await Promise.all([
      getLatestWork(),
      listCaseStudies(),
    ]);
    const caseStudy = caseStudies.find(
      (c) => `/case-studies/${c.slug}` === latest[2].href,
    );

    expect(latest[0].image).toBeTruthy();
    expect(latest[1].image).toBeTruthy();
    expect(latest[2].image).toBe(caseStudy?.heroImage ?? null);
  });
});

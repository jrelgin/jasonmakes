import { describe, expect, it } from "vitest";

import {
  getArticle,
  getCaseStudy,
  getHobbyProject,
  listArticles,
  listCaseStudies,
  listHobbyProjects,
} from "../../../lib/data/content";

describe("Keystatic content loader", () => {
  it("lists articles sorted by publish date", async () => {
    const articles = await listArticles();
    expect(articles.length).toBeGreaterThan(0);
    const dates = articles.map((article) => article.publishDate);
    const sorted = [...dates].sort((a, b) => (a > b ? -1 : 1));
    expect(dates).toEqual(sorted);
  });

  it("derives URL-safe slugs from the entry key, not the slug source name", async () => {
    const articles = await listArticles();
    for (const article of articles) {
      expect(article.slug).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it("reads a specific article by slug", async () => {
    const article = await getArticle(
      "i-built-the-perfect-automated-planner-i-hate-it",
    );
    expect(article).not.toBeNull();
    expect(article?.title).toBe(
      "I built the perfect automated planner and I hate it.",
    );
    // `content` is now a transformed Markdoc tree, not a raw string.
    expect(JSON.stringify(article?.content)).toContain("paper planner person");
  });

  it("lists real case studies by sort order", async () => {
    const caseStudies = await listCaseStudies();
    expect(caseStudies.map((caseStudy) => caseStudy.slug)).toEqual([
      "standard-education-fte-optimizer",
      "standard-education-scale",
      "glass-exports",
      "fullstory-at-mentions",
    ]);
  });

  it("reads case study metadata", async () => {
    const caseStudy = await getCaseStudy("standard-education-scale");
    expect(caseStudy).not.toBeNull();
    expect(caseStudy?.client).toBe("Standard Education");
    expect(caseStudy?.role).toContain("Principal Product Designer");
    expect(caseStudy?.outcomes.length).toBeGreaterThan(0);
  });

  it("lists hobby projects by sort order, then newest first", async () => {
    const hobbyProjects = await listHobbyProjects();
    expect(hobbyProjects.length).toBeGreaterThan(0);

    for (let i = 1; i < hobbyProjects.length; i++) {
      const prev = hobbyProjects[i - 1];
      const next = hobbyProjects[i];

      if (prev.sortOrder !== null && next.sortOrder !== null) {
        expect(prev.sortOrder).toBeLessThanOrEqual(next.sortOrder);
      } else if (prev.sortOrder === null) {
        // Unordered items only ever follow other unordered items.
        expect(next.sortOrder).toBeNull();
        expect(prev.publishDate >= next.publishDate).toBe(true);
      }
    }
  });

  it("reads hobby project metadata", async () => {
    const hobbyProject = await getHobbyProject("paper-route");
    expect(hobbyProject).not.toBeNull();
    expect(hobbyProject?.projectType).toBe("Reading system");
    expect(hobbyProject?.liveUrl).toBe("https://paper.jasonmakes.co");
    expect(hobbyProject?.highlights.length).toBeGreaterThan(0);
  });
});

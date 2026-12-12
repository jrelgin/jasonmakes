import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Article, HobbyProject } from "../../../lib/data/content";

const content = vi.hoisted(() => ({
  articles: [] as Article[],
  projects: [] as HobbyProject[],
}));

vi.mock("../../../lib/data/content", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/data/content")>()),
  listArticles: async () => content.articles,
  // Already in /hobbies order: the featured (pinned) project first.
  listHobbyProjects: async () => content.projects,
}));

const { getLatestWork } = await import("../../../lib/data/home");

function article(slug: string, publishDate: string): Article {
  return {
    slug,
    title: slug,
    excerpt: "",
    publishDate,
    heroImage: null,
    tags: [],
    content: null,
  };
}

function project(
  slug: string,
  publishDate: string,
  sortOrder: number,
): HobbyProject {
  return {
    ...article(slug, publishDate),
    projectType: "",
    projectStatus: "",
    builtWith: [],
    highlights: [],
    liveUrl: "",
    repoUrl: "",
    sortOrder,
  };
}

const hrefs = async () => (await getLatestWork()).map((item) => item.href);

describe("getLatestWork", () => {
  beforeEach(() => {
    content.articles = [];
    content.projects = [
      project("featured", "2026-11-18", 1),
      project("older", "2026-06-01", 2),
      project("newest", "2026-12-06", 3),
    ];
  });

  it("shows only the three newest articles once there are three", async () => {
    content.articles = [
      article("a", "2026-06-19"),
      article("b", "2026-12-07"),
      article("c", "2026-12-18"),
      article("d", "2026-01-02"),
    ];

    expect(await hrefs()).toEqual([
      "/articles/c",
      "/articles/b",
      "/articles/a",
    ]);
  });

  it("fills the last slot with the featured hobby project", async () => {
    content.articles = [article("a", "2026-06-19"), article("b", "2026-12-07")];

    expect(await hrefs()).toEqual([
      "/articles/b",
      "/articles/a",
      "/hobbies/featured",
    ]);
  });

  it("then falls back to the newest other hobby projects", async () => {
    content.articles = [article("a", "2026-06-19")];

    expect(await hrefs()).toEqual([
      "/articles/a",
      "/hobbies/featured",
      "/hobbies/newest",
    ]);
  });

  it("returns what it has when there is not enough content", async () => {
    content.articles = [article("a", "2026-06-19")];
    content.projects = [];

    expect(await hrefs()).toEqual(["/articles/a"]);
  });

  it("labels each item with its type and short date", async () => {
    content.articles = [article("a", "2026-12-07")];
    content.projects = [project("featured", "2026-11-18", 1)];

    const [first, second] = await getLatestWork();

    expect(first).toMatchObject({ kind: "article", meta: "Article · Dec 7" });
    expect(first.image).toBe("/images/articles/a/generated.webp");
    expect(second).toMatchObject({
      kind: "hobby",
      meta: "Hobby project · Nov 18",
    });
  });
});

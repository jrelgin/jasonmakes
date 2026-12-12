import { describe, expect, it } from "vitest";

import {
  KEY_POINTS,
  emDashChanges,
  frontmatter,
  frontmatterList,
  frontmatterValue,
  runChecks,
  stripComments,
} from "../../scripts/check-conventions.mjs";

describe("check-conventions helpers", () => {
  const doc = [
    "---",
    'title: "A title"',
    "heroImage: /images/x.webp",
    "highlights:",
    '  - "Quoted, with a \\"quote\\""',
    "  - plain item",
    "  - >-",
    "    folded item that",
    "    spans two lines",
    "sortOrder: 2",
    "---",
    "Body",
  ].join("\n");

  it("reads Keystatic-style frontmatter lists", () => {
    expect(frontmatterList(frontmatter(doc), "highlights")).toEqual([
      'Quoted, with a "quote"',
      "plain item",
      "folded item that spans two lines",
    ]);
    expect(frontmatterList(frontmatter(doc), "outcomes")).toEqual([]);
  });

  it("reads scalar frontmatter values", () => {
    expect(frontmatterValue(frontmatter(doc), "heroImage")).toBe(
      "/images/x.webp",
    );
  });

  it("strips comments but keeps URLs and line numbers", () => {
    const src = 'a(); // gone\n/* also\ngone */ "https://x.co/y"';
    const out = stripComments(src);
    expect(out).not.toContain("gone");
    expect(out).toContain('"https://x.co/y"');
    expect(out.split("\n").length).toBe(3);
  });

  it("keeps key points to the documented limits", () => {
    expect(KEY_POINTS).toEqual({ maxItems: 3, maxWords: 16 });
  });
});

describe("em dash rules", () => {
  const dash = "\u2014";

  it("flags an em dash a change adds", () => {
    const diff = `@@ -3,0 +4 @@\n+New copy ${dash} with a dash.`;
    const { added, removed, text } = emDashChanges(diff);
    expect(added).toEqual([4]);
    expect(removed).toEqual([]);
    expect(text[4]).toBe(`New copy ${dash} with a dash.`);
  });

  it("flags an existing em dash a change removes", () => {
    const diff = `@@ -7 +7 @@\n-Old copy ${dash} here.\n+Old copy, here.`;
    const { added, removed } = emDashChanges(diff);
    expect(added).toEqual([]);
    expect(removed).toEqual([7]);
  });

  it("allows rewording a line that keeps its em dash", () => {
    const diff = `@@ -2 +2 @@\n-Teh copy ${dash} here.\n+The copy ${dash} here.`;
    const { added, removed } = emDashChanges(diff);
    expect(added).toEqual([]);
    expect(removed).toEqual([]);
  });

  it("ignores em dashes in code comments", () => {
    const diff = `@@ -0,0 +1,2 @@\n+// a note ${dash} fine\n+ * also ${dash} fine`;
    const { added, removed } = emDashChanges(diff, { isSource: true });
    expect(added).toEqual([]);
    expect(removed).toEqual([]);
  });
});

describe("check-conventions on the repo's code", () => {
  it("finds no problems in components, pages or styles", () => {
    // Content is checked by `pnpm check:conventions`; this guards the code.
    const files = [
      "src/components/KeyPointsList.tsx",
      "src/components/MetaGrid.tsx",
      "src/components/FeatureCard.tsx",
      "src/app/case-studies/page.tsx",
      "src/app/hobbies/page.tsx",
      "src/styles/pages.css",
      "src/app/globals.css",
    ];
    expect(runChecks(files)).toEqual([]);
  });
});

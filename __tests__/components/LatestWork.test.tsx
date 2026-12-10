import { render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { LatestItem } from "../../lib/data/home";
import LatestWork from "../../src/app/components/LatestWork";

const items: LatestItem[] = [
  {
    kind: "article",
    href: "/articles/duet",
    title: "Duet's interface, Dots' judgment",
    meta: "Article · Dec 7",
    image: "/images/articles/duet/generated.webp",
  },
  {
    kind: "hobby",
    href: "/hobbies/title-card",
    title: "Title Card",
    meta: "Hobby project · Dec 6",
    image: "/images/hobby-projects/title-card/generated.webp",
  },
  {
    kind: "case-study",
    href: "/case-studies/standard-education-scale",
    title: "Designing for Scale at Standard Education",
    meta: "Case study · May 31",
    image: null,
  },
];

describe("LatestWork", () => {
  it("renders a labelled nav with one link per item", () => {
    const { container } = render(<LatestWork items={items} />);
    const view = within(container);

    expect(view.getByRole("navigation", { name: "Latest" })).toBeTruthy();
    const links = view.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/articles/duet",
      "/hobbies/title-card",
      "/case-studies/standard-education-scale",
    ]);
    expect(view.getByText("Case study · May 31")).toBeTruthy();
  });

  it("shows the wave tile only for items without an image", () => {
    const { container } = render(<LatestWork items={items} />);

    expect(within(container).getAllByTestId("latest-wave-tile")).toHaveLength(
      1,
    );
  });

  it("renders nothing when there is no content", () => {
    const { container } = render(<LatestWork items={[]} />);
    expect(container.firstChild).toBeNull();
  });
});

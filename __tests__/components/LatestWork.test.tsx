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
    kind: "article",
    href: "/articles/planner",
    title: "I built the perfect automated planner and I hate it.",
    meta: "Article · Jun 19",
    image: null,
  },
  {
    kind: "hobby",
    href: "/hobbies/night-shift",
    title: "Night Shift",
    meta: "Hobby project · Nov 18",
    image: "/images/hobby-projects/night-shift/generated.webp",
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
      "/articles/planner",
      "/hobbies/night-shift",
    ]);
    expect(view.getByText("Hobby project · Nov 18")).toBeTruthy();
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

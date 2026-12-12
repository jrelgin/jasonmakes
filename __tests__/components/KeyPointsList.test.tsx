import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import KeyPointsList from "../../src/components/KeyPointsList";

describe("KeyPointsList", () => {
  it("renders one list item per point with the list style", () => {
    const { container } = render(<KeyPointsList items={["a", "b"]} />);

    expect(container.querySelector("ul")?.className).toContain("key-points");
    expect(container.querySelectorAll("li").length).toBe(2);
  });

  it("does not use the blockquote-style left rule", () => {
    const { container } = render(<KeyPointsList items={["a"]} />);
    expect(container.innerHTML).not.toContain("border-l");
  });

  it("renders nothing when there are no items", () => {
    const { container } = render(<KeyPointsList items={[]} />);
    expect(container.querySelector("ul")).toBeNull();
  });
});

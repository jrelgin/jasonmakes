import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import MetaGrid from "../../src/components/MetaGrid";

describe("MetaGrid", () => {
  it("renders a term and description for each item", () => {
    const { container } = render(
      <MetaGrid
        items={[
          { label: "Role", value: "Lead" },
          { label: "Scope", value: "UX" },
        ]}
      />,
    );

    expect(container.querySelectorAll("dt").length).toBe(2);
    expect(container.querySelectorAll("dd").length).toBe(2);
    expect(screen.getByText("Role")).toBeTruthy();
    expect(screen.getByText("Lead")).toBeTruthy();
  });

  it("adds key points as a full-width last row", () => {
    const { container } = render(
      <MetaGrid
        items={[{ label: "Role", value: "Lead" }]}
        points={{ label: "Outcomes", items: ["One", "Two"] }}
      />,
    );

    const rows = container.querySelectorAll("dl > div");
    expect(rows.length).toBe(2);
    expect(rows[1].className).toContain("col-span-full");
    expect(screen.getByText("Outcomes")).toBeTruthy();
    expect(rows[1].querySelectorAll("li").length).toBe(2);
  });

  it("renders the points row alone when there are no other facts", () => {
    const { container } = render(
      <MetaGrid items={[]} points={{ label: "Highlights", items: ["One"] }} />,
    );
    expect(container.querySelector("dl")).not.toBeNull();
  });

  it("renders nothing when there are no items", () => {
    const { container } = render(<MetaGrid items={[]} />);
    expect(container.querySelector("dl")).toBeNull();
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import DetailPageHeader from "../../src/components/DetailPageHeader";

describe("DetailPageHeader", () => {
  it("renders the back link, the title with its meta line below, and children", () => {
    render(
      <DetailPageHeader
        backHref="/hobbies"
        backLabel="Hobbies"
        meta="Plugin"
        title="My Project"
      >
        <p>child content</p>
      </DetailPageHeader>,
    );

    const back = screen.getByRole("link", { name: "Hobbies" });
    expect(back.getAttribute("href")).toBe("/hobbies");
    expect(back.textContent).toContain("←");

    const heading = screen.getByRole("heading", {
      level: 1,
      name: "My Project",
    });
    expect(heading).toBeTruthy();

    const meta = screen.getByText("Plugin");
    // Meta sits below the title, never above it (docs/eyebrows.md).
    expect(
      heading.compareDocumentPosition(meta) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText("child content")).toBeTruthy();
  });
});

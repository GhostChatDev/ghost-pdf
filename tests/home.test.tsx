import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import Home from "../app/page";

describe("Ghost PDF home", () => {
  it("offers a local PDF picker and explains what the guide receives", () => {
    const html = renderToStaticMarkup(<Home />);
    expect(html).toContain('type="file"');
    expect(html).toContain('accept="application/pdf,.pdf"');
    expect(html).toContain("Only your question and current page text are sent.");
  });

  it("shows the guide and disables page navigation before a document opens", () => {
    const html = renderToStaticMarkup(<Home />);
    expect(html).toContain("AI guide");
    expect(html).toMatch(/aria-label="Previous page"[^>]*disabled/);
    expect(html).toMatch(/aria-label="Next page"[^>]*disabled/);
  });
});

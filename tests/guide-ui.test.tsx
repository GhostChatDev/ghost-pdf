import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import Home from "../app/page";

describe("Ask guide button notes", () => {
  const html = renderToStaticMarkup(<Home />);
  it("shows Free next to Ask guide", () => {
    expect(html).toMatch(/Ask guide <strong class="price-tag">Free<\/strong>/);
  });
  it("says exactly what leaves the phone", () => {
    expect(html).toContain("Only this page&#x27;s text and your question.");
  });
  it("states the daily cap in plain numbers", () => {
    expect(html).toContain("20 questions a day");
    expect(html).toContain("Resets at midnight UTC.");
  });
});

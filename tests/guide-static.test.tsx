import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import Home from "../app/page";

describe("static copy (GitHub Pages) has no server route", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("says Ask guide is unavailable and disables the button", () => {
    vi.stubEnv("NEXT_PUBLIC_STATIC", "1");
    const html = renderToStaticMarkup(<Home />);
    expect(html).toContain("Ask guide is not available on this copy");
    expect(html).toMatch(/<button class="button primary send" disabled=""/);
  });

  it("shows no such notice on the full server version", () => {
    vi.stubEnv("NEXT_PUBLIC_STATIC", "");
    const html = renderToStaticMarkup(<Home />);
    expect(html).not.toContain("not available on this copy");
  });
});

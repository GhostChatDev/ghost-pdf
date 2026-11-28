import { describe, expect, it, vi } from "vitest";
import { extractPageText } from "../lib/pdf-text";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";

function documentWith(items: object[], pages = 2): PDFDocumentProxy {
  const getTextContent = vi.fn(async () => ({ items }));
  const getPage = vi.fn(async () => ({ getTextContent }));
  return { numPages: pages, getPage } as unknown as PDFDocumentProxy;
}

describe("extractPageText", () => {
  it("requests the selected page and keeps its lines separate", async () => {
    const document = documentWith([
      { str: "A quiet", transform: [1, 0, 0, 1, 20, 700], width: 35 },
      { str: "reader", transform: [1, 0, 0, 1, 60, 700], width: 30 },
      { str: "Second line", transform: [1, 0, 0, 1, 20, 680], width: 55 },
    ]);
    await expect(extractPageText(document, 2)).resolves.toBe("A quiet reader\nSecond line");
    expect(document.getPage).toHaveBeenCalledWith(2);
  });

  it("returns empty text for a scanned page and rejects invalid pages", async () => {
    const document = documentWith([]);
    await expect(extractPageText(document, 1)).resolves.toBe("");
    await expect(extractPageText(document, 0)).rejects.toThrow(RangeError);
    await expect(extractPageText(document, 3)).rejects.toThrow(RangeError);
    expect(document.getPage).toHaveBeenCalledTimes(1);
  });
});

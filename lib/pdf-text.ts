import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";

/** Extract only the selected page's readable text, in PDF reading order. */
export async function extractPageText(document: PDFDocumentProxy, pageNumber: number): Promise<string> {
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > document.numPages) {
    throw new RangeError("Page number is outside this document.");
  }
  const page = await document.getPage(pageNumber);
  const content = await page.getTextContent();
  const lines: string[] = [];
  let line = "";
  let previousY: number | undefined;
  let previousEndX: number | undefined;

  for (const item of content.items) {
    if (!("str" in item) || !item.str) continue;
    const x = Number(item.transform[4]);
    const y = Number(item.transform[5]);
    const itemWidth = Number(item.width) || 0;
    if (previousY !== undefined && Math.abs(y - previousY) > 2 && line) {
      lines.push(line.trim());
      line = "";
    }
    const needsSpace = line && previousEndX !== undefined && x > previousEndX + 0.5
      && !/[\s\-/]$/.test(line) && !/^[\s.,;:!?)\]}]/.test(item.str);
    line += `${needsSpace ? " " : ""}${item.str}`;
    previousY = y;
    previousEndX = x + itemWidth;
  }
  if (line.trim()) lines.push(line.trim());
  return lines.join("\n").trim();
}

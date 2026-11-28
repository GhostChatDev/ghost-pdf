# Ghost PDF — Design system

## Direction
Quiet when reading. Powerful when creating. The audience is anyone who wants to read, mark up, and understand a PDF without a cluttered toolbox. The primary action is opening a document; the AI guide is secondary and only answers questions about the selected document or PDF work.

## Colors
- Background: `#F3F1E8`
- Surface / paper: `#FAF9F4`
- Panel / khaki: `#D5CFB5`
- Border: `#DEDed2`
- Text / ink: `#203833`
- Muted text: `#59665C`
- Accent teal: `#087F78`
- Accent aqua: `#80E0D1`
- Success: `#236B4E`
- Danger: `#A33D34`

Use dark ink on light surfaces. Aqua is a selected-state accent with dark text. Never use color as the only state cue.

## Typography
System UI stack: `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`. Body 15px / 1.5, small labels 13px, section headings 18px, page title 24px, display heading 32px. Use tabular numerals for page numbers and zoom values. Keep dynamic document text wrapping; truncate filenames only when the full name remains available to assistive technology.

## Spacing and shape
Spacing scale: 4, 8, 12, 16, 24, 32px. Card padding 16px. Controls have at least 44px touch height. Use 10px control radius and 16px panel radius; thin borders, restrained shadows, no glass or neon effects.

## Components
App header, document picker, page navigation, PDF canvas, zoom controls, reading status, AI guide panel, chat question field, message list, error/loading/empty states, and primary/secondary buttons. Every control has hover, focus-visible, pressed, and disabled states. Motion is 120–180ms and removed for reduced-motion preferences.

## Layout and review
Desktop uses a compact left page rail, central paper canvas, and right AI guide. At narrow widths, the canvas stays primary and the guide becomes a separate collapsible panel. Review at 390px, 820px, and 1280px; prevent horizontal page overflow and preserve 44px targets.

## Scope and privacy
The first release reads user-selected PDFs locally and renders them in the browser. AI requests send only extracted text for the current document and the user's submitted question to the server route. The server-side Anthropic key is never bundled in browser code. AI is a guide for the PDF project, not a substitute for the original document; identify unsupported or unavailable content plainly.

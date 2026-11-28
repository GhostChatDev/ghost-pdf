import { WorkerMessageHandler } from "pdfjs-dist/legacy/build/pdf.worker.min.mjs";

// Expose the worker entry point as a classic worker for browsers that cannot
// resolve package imports from a public asset.
self.postMessage({ ready: true });
export { WorkerMessageHandler };

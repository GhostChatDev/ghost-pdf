"use client";

import React, { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist/types/src/display/api";
import { extractPageText } from "../lib/pdf-text";
import { DAILY_QUESTIONS } from "../lib/guide-daily";

type ChatLine = { role: "user" | "assistant"; text: string };
type Mode = "read" | "design" | "draw";

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const oscillatorsRef = useRef<OscillatorNode[]>([]);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageText, setPageText] = useState("");
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState("");
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [asking, setAsking] = useState(false);
  const [musicOn, setMusicOn] = useState(false);
  const [guideOpen, setGuideOpen] = useState(true);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [paidNext, setPaidNext] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [mode, setMode] = useState<Mode>("read");
  const renderTaskRef = useRef<RenderTask | null>(null);
  const renderGenerationRef = useRef(0);
  const textGenerationRef = useRef(0);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);

  useEffect(() => {
    pdfRef.current = pdf;
    if (!pdf) return;
    const generation = ++textGenerationRef.current;
    setPageText("");
    void extractPageText(pdf, pageNumber).then((text) => {
      if (generation === textGenerationRef.current) setPageText(text);
    }).catch(() => {
      if (generation === textGenerationRef.current) {
        setPageText("");
        setError("This page's text could not be read. The guide can still help with PDF questions.");
      }
    });
  }, [pdf, pageNumber]);

  useEffect(() => {
    if (pdf) void renderPage(pdf, pageNumber);
  }, [pdf, pageNumber]);

  useEffect(() => {
    if (!pdf) return;
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => void renderPage(pdf, pageNumber));
    };
    window.addEventListener("resize", onResize);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", onResize); };
  }, [pdf, pageNumber]);

  useEffect(() => {
    return () => {
      stopMusic();
      renderTaskRef.current?.cancel();
      void pdfRef.current?.destroy();
    };
  }, []);

  async function renderPage(doc: PDFDocumentProxy, page: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const generation = ++renderGenerationRef.current;
    renderTaskRef.current?.cancel();
    setLoading(true);
    setError("");
    try {
      const pdfPage = await doc.getPage(page);
      if (generation !== renderGenerationRef.current) return;
      const viewport = pdfPage.getViewport({ scale: Math.min(1.6, Math.max(0.4, (window.innerWidth - (window.innerWidth <= 760 ? 32 : 380)) / 600)) });
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas is unavailable in this browser.");
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      const task = pdfPage.render({ canvas, canvasContext: context, viewport, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined });
      renderTaskRef.current = task;
      await task.promise;
    } catch (cause) {
      if (generation === renderGenerationRef.current && !(cause instanceof Error && cause.name === "RenderingCancelledException")) {
        setError(cause instanceof Error ? cause.message : "Could not render this PDF page.");
      }
    } finally {
      if (generation === renderGenerationRef.current) {
        renderTaskRef.current = null;
        setLoading(false);
      }
    }
  }

  async function openPdf(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(""); setLoading(true); setChat([]);
    try {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/pdf.worker.min.mjs`;
      const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      setPdf(doc); setPageNumber(1); setFileName(file.name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "This PDF could not be opened.");
      setPdf(null);
    } finally { setLoading(false); event.target.value = ""; }
  }

  const staticCopy = process.env.NEXT_PUBLIC_STATIC === "1";

  async function askGuide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (staticCopy) return;
    const prompt = question.trim();
    if (!prompt || asking) return;
    setChat((lines) => [...lines, { role: "user", text: prompt }]);
    setQuestion(""); setAsking(true);
    try {
      const response = await fetch("/api/guide", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: prompt, pageNumber, pageText, documentName: fileName || undefined, ...(paidNext ? { acceptedPriceTenthCents: 4 } : {}) }),
      });
      if (!response.headers.get("content-type")?.includes("application/json")) {
        throw new Error("The AI guide is not available yet. Please try again when it is configured.");
      }
      const data = await response.json() as { answer?: string; error?: string; remaining?: number; free?: boolean; needsSignIn?: boolean };
      if (typeof data.remaining === "number") setRemaining(data.remaining);
      if (data.free === true || data.needsSignIn) setPaidNext(true);
      setNeedsSignIn(Boolean(data.needsSignIn));
      if (!response.ok) throw new Error(data.error || "The guide is unavailable right now.");
      setChat((lines) => [...lines, { role: "assistant", text: data.answer || "I could not form an answer. Try asking another way." }]);
    } catch (cause) {
      setChat((lines) => [...lines, { role: "assistant", text: cause instanceof Error ? cause.message : "The guide is unavailable. Please try again." }]);
    } finally { setAsking(false); }
  }

  async function startMusic() {
    try {
      const ctx = audioRef.current ?? new AudioContext(); audioRef.current = ctx;
      await ctx.resume();
      const master = ctx.createGain(); master.gain.value = 0.035; master.connect(ctx.destination);
      oscillatorsRef.current = [174.61, 220, 261.63].map((frequency, index) => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain(); oscillator.type = "sine"; oscillator.frequency.value = frequency;
        gain.gain.value = [0.55, 0.32, 0.2][index]; oscillator.connect(gain).connect(master); oscillator.start(); return oscillator;
      });
      setMusicOn(true);
    } catch { setError("Ambient audio could not start. Check your browser audio settings."); }
  }
  function stopMusic() {
    oscillatorsRef.current.forEach((oscillator) => { try { oscillator.stop(); } catch { /* already stopped */ } });
    oscillatorsRef.current = [];
    void audioRef.current?.close(); audioRef.current = null; setMusicOn(false);
  }

  return <main className="shell">
    <header className="topbar">
      <a className="brand" href="#home" aria-label="Ghost PDF home"><span className="brand-mark">G</span> Ghost <span className="brand-light">PDF</span></a>
      <div className="document-title">{fileName || "A quieter place to work"}<span>{pdf ? `${pdf.numPages} pages · In memory for this session` : "Open a PDF to begin · Your file stays in this browser"}</span></div>
      <div className="top-actions">
        <label className="button primary upload">{pdf ? "Open another PDF" : "Open a PDF"}<input type="file" accept="application/pdf,.pdf" onChange={openPdf} /></label>
        <button className="button" onClick={() => musicOn ? stopMusic() : void startMusic()} aria-pressed={musicOn}>{musicOn ? "♫ Music on · Stop" : "♫ Relaxing music"}</button>
      </div>
    </header>
    <div className={`workspace ${guideOpen ? "with-guide" : "guide-hidden"}`}>
      <aside className="pages-panel" aria-label="Document pages">
        <div className="panel-heading"><span>Pages</span><span className="count">{pdf ? String(pageNumber).padStart(2, "0") : "—"}</span></div>
        {pdf ? <button className="page-tile selected" onClick={() => setPageNumber(pageNumber)} aria-label={`Current page ${pageNumber}`}><span className="page-thumbnail"><span className="thumb-line wide"/><span className="thumb-line"/><span className="thumb-line"/><span className="thumb-art"/></span><span className="page-caption">Page {pageNumber} of {pdf.numPages}</span></button>
          : <div className="empty-pages"><span className="paper-icon" aria-hidden="true">▤</span><p>Your pages will appear here.</p><label className="text-link">Choose a PDF<input type="file" accept="application/pdf,.pdf" onChange={openPdf}/></label></div>}
        <div className="privacy-note"><strong>Private by design</strong><p>Your PDF is rendered on your device. Only the current page's extracted text and your question are sent when you ask the guide.</p></div>
      </aside>
      <section className="reader" aria-label="PDF reader">
        <div className="toolbar">
          <div className="mode-label"><span className="live-dot"/> Reading room</div>
          <div className="reader-controls">
            <button className="icon-button" aria-label="Previous page" disabled={!pdf || pageNumber <= 1} onClick={() => setPageNumber((n) => Math.max(1, n - 1))}>‹</button>
            <span className="page-indicator">{pdf ? `${pageNumber} / ${pdf.numPages}` : "— / —"}</span>
            <button className="icon-button" aria-label="Next page" disabled={!pdf || pageNumber >= (pdf?.numPages ?? 0)} onClick={() => setPageNumber((n) => Math.min(pdf?.numPages ?? n, n + 1))}>›</button>
            <span className="toolbar-divider"/><button className="button compact" onClick={() => window.print()} disabled={!pdf}>Print</button>
            <button className="button compact guide-toggle" onClick={() => setGuideOpen((open) => !open)} aria-expanded={guideOpen}>{guideOpen ? "Hide guide" : "Ask guide"}</button>
          </div>
        </div>
        <div className="paper-area">
          {loading && <div className="state-card" role="status">Opening your page…</div>}
          {error && <div className="state-card error" role="alert">{error}</div>}
          {!pdf && !loading && <div className="welcome-card"><span className="welcome-kicker">GHOST PDF · READER & GUIDE</span><h1>Quiet when reading.<br/><em>Powerful when creating.</em></h1><p>Open a PDF to read it here. Ask the guide to explain a page, find an idea, or help you make the most of your document.</p><label className="button primary upload large">Choose a PDF<input type="file" accept="application/pdf,.pdf" onChange={openPdf}/></label><span className="local-note">Your PDF stays on your device unless you ask the guide a question.</span></div>}
          <canvas ref={canvasRef} className="pdf-canvas" hidden={!pdf} aria-label={pdf ? `PDF page ${pageNumber}` : "PDF page preview"}/>
        </div>
        <div className="reader-footer"><span>{pdf ? `Page ${pageNumber} · Text is selectable in the original PDF` : "A calm space for your documents"}</span><span>Ghost PDF</span></div>
      </section>
      {guideOpen && <aside className="guide-panel" aria-label="AI PDF guide">
        <div className="guide-head"><div><span className="eyebrow">YOUR PDF COMPANION</span><h2>AI guide</h2></div><span className="guide-badge">Here to help</span></div>
        <div className="guide-context">{pdf ? <><span className="context-dot"/> Using page {pageNumber} text from <strong>{fileName}</strong></> : <><span className="context-dot muted-dot"/> Open a PDF to ground answers in its text</>}</div>
        <div className="chat-log" aria-live="polite">
          {!chat.length && <div className="guide-welcome"><div className="spark-icon" aria-hidden="true">✳</div><h3>What would you like to understand?</h3><p>I can explain this page, summarize its main idea, or help with your PDF workflow.</p><div className="suggestions">{["Explain this page simply", "What are the key points?", "Help me study this"].map((text) => <button key={text} className="suggestion" onClick={() => setQuestion(text)}>{text}<span>↗</span></button>)}</div></div>}
          {chat.map((line, index) => <article key={`${index}-${line.role}`} className={`message ${line.role}`}><span className="message-name">{line.role === "user" ? "You" : "Ghost guide"}</span><p>{line.text}</p></article>)}
          {asking && <div className="message assistant" role="status"><span className="message-name">Ghost guide</span><p>Thinking about your page…</p></div>}
        </div>
        <form className="ask-form" onSubmit={askGuide}><label htmlFor="question">Ask about your PDF</label><textarea id="question" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What can I help you understand?" rows={3} maxLength={2000}/><div className="ask-bottom"><span className="sr-only">Only your question and current page text are sent.</span><button className="button primary send" disabled={!question.trim() || asking || staticCopy}>{asking ? "Sending…" : <>Ask guide <strong className="price-tag">{paidNext ? "0.4 cents" : "Free"}</strong> ↗</>}</button></div><p className="ask-note">Only this page's text and your question.</p><p className="ask-note" aria-live="polite">{DAILY_QUESTIONS} questions a day{remaining !== null ? ` · ${remaining} left today` : ""}. Resets at midnight UTC.</p>{needsSignIn && <p className="ask-note" role="status">Your free question is used. Sign in with Ghost Chat to ask more at 0.4 cents a question.</p>}{staticCopy && <p className="ask-note" role="status">Ask guide is not available on this copy of Ghost PDF. Reading works; the guide needs the server version.</p>}</form>
        <div className="guide-disclaimer">The guide can make mistakes. Check important details against the original PDF.</div>
      </aside>}
    </div>
    <footer className="app-footer"><span>Designed for a little more focus.</span><span>{musicOn ? "Ambient tones are playing · generated in your browser" : "Music is off until you choose to play it"}</span></footer>
  </main>;
}

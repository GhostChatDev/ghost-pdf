import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "Ghost PDF — Quiet reader, creative workspace",
  description: "Read, annotate, and get a helpful guide for your PDF.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}

import "server-only";
import { extractText, getDocumentProxy } from "unpdf";
import { readPdfWithAi } from "./ai";

/**
 * The text of an uploaded PDF, for the AI knowledge base. Text PDFs are read
 * directly; if a PDF has (almost) no text layer — a scanned paper — Gemini
 * reads the page images instead.
 */
export async function pdfToText(bytes: Uint8Array, fileName: string): Promise<{ text: string; pages: number; via: "text" | "ai" | "none" }> {
  let text = "";
  let pages = 0;
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    pages = pdf.numPages;
    const out = await extractText(pdf, { mergePages: false });
    text = (out.text as string[]).map((p) => p.replace(/[ \t]+/g, " ").trim()).filter(Boolean).join("\n\n");
  } catch (e) {
    console.error("pdf text extraction failed", e);
  }
  // Fewer than ~150 characters a page means it's mostly scanned images.
  if (text.length >= Math.max(300, pages * 150)) return { text, pages, via: "text" };
  const viaAi = await readPdfWithAi(bytes, fileName);
  if (viaAi.length > text.length) return { text: viaAi, pages, via: "ai" };
  return { text, pages, via: text ? "text" : "none" };
}

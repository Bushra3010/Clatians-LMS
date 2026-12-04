"use client";

import { useRef, useState } from "react";
import AiText from "../AiText";

/**
 * The text editor for admin and teacher forms. It's a normal form field
 * (`name`), so it drops into any <form action={…}>. Toolbar buttons add
 * formatting (bold, italic, headings, lists, quote, link) as Markdown, and
 * Preview shows exactly how students will see it.
 */
export default function RichTextEditor({ name, defaultValue = "", placeholder = "Write here…", rows = 8, required = false }: {
  name: string; defaultValue?: string; placeholder?: string; rows?: number; required?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [preview, setPreview] = useState(false);

  /** Wrap the selection (or insert a sample) with before/after text. */
  const wrap = (before: string, after = before, sample = "text") => {
    const el = ref.current; if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const picked = value.slice(a, b) || sample;
    const next = value.slice(0, a) + before + picked + after + value.slice(b);
    setValue(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + before.length, a + before.length + picked.length); });
  };

  /** Prefix every selected line (headings, lists, quotes). */
  const prefix = (make: (i: number) => string) => {
    const el = ref.current; if (!el) return;
    const a = value.lastIndexOf("\n", el.selectionStart - 1) + 1;
    let b = value.indexOf("\n", el.selectionEnd); if (b < 0) b = value.length;
    const lines = value.slice(a, b).split("\n").map((l, i) => make(i) + l.replace(/^(#{1,6}\s+|\s*[-*•]\s+|\s*\d+[.)]\s+|\s*>\s?)/, ""));
    const block = lines.join("\n");
    // Lists and quotes need a blank line around them to render as a block.
    const pre = a > 0 && value[a - 2] !== "\n" ? "\n" : "";
    const next = value.slice(0, a) + pre + block + value.slice(b);
    setValue(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + pre.length, a + pre.length + block.length); });
  };

  const link = () => {
    const url = window.prompt("Link address (https://…)", "https://");
    if (url && /^https?:\/\//i.test(url)) wrap("[", `](${url})`, "link text");
  };

  const apply = (kind: Tool["kind"]) => {
    if (kind === "bold") wrap("**");
    else if (kind === "italic") wrap("*");
    else if (kind === "h1") prefix(() => "# ");
    else if (kind === "h2") prefix(() => "## ");
    else if (kind === "h3") prefix(() => "### ");
    else if (kind === "ul") prefix(() => "- ");
    else if (kind === "ol") prefix((i) => `${i + 1}. `);
    else if (kind === "quote") prefix(() => "> ");
    else link();
  };

  return (
    <div className="rounded-lg border border-slate-300 bg-white overflow-hidden focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 px-2 py-1.5">
        {TOOLS.map((t) => (
          <button key={t.kind} type="button" title={t.title} onClick={() => apply(t.kind)} disabled={preview}
            className="rounded px-2 py-1 text-xs text-slate-700 hover:bg-slate-200 disabled:opacity-40" style={t.style}>{t.label}</button>
        ))}
        <span className="ml-auto flex rounded-md border border-slate-200 bg-white text-xs">
          <button type="button" onClick={() => setPreview(false)} className={`px-2.5 py-1 rounded-l-md ${!preview ? "bg-blue-600 text-white" : "text-slate-600"}`}>Write</button>
          <button type="button" onClick={() => setPreview(true)} className={`px-2.5 py-1 rounded-r-md ${preview ? "bg-blue-600 text-white" : "text-slate-600"}`}>Preview</button>
        </span>
      </div>
      {/* The textarea stays in the form (hidden in preview) so the value is always submitted. */}
      <textarea ref={ref} name={name} value={value} onChange={(e) => setValue(e.target.value)} rows={rows} required={required}
        placeholder={placeholder} className={`w-full px-3 py-2 text-sm text-slate-900 outline-none resize-y font-mono ${preview ? "hidden" : ""}`} />
      {preview && (
        <div className="px-4 py-3 text-sm text-slate-800 min-h-[120px]" style={{ lineHeight: 1.6 }}>
          {value.trim() ? <AiText text={value} /> : <span className="text-slate-400">Nothing to preview yet.</span>}
        </div>
      )}
    </div>
  );
}

type Tool = { kind: "bold" | "italic" | "h1" | "h2" | "h3" | "ul" | "ol" | "quote" | "link"; label: string; title: string; style?: React.CSSProperties };
const TOOLS: Tool[] = [
  { kind: "bold", label: "B", title: "Bold", style: { fontWeight: 800 } },
  { kind: "italic", label: "I", title: "Italic", style: { fontStyle: "italic" } },
  { kind: "h1", label: "H1", title: "Big heading" },
  { kind: "h2", label: "H2", title: "Heading" },
  { kind: "h3", label: "H3", title: "Small heading" },
  { kind: "ul", label: "• List", title: "Bullet list" },
  { kind: "ol", label: "1. List", title: "Numbered list" },
  { kind: "quote", label: "“ Quote", title: "Quote" },
  { kind: "link", label: "Link", title: "Add a link" },
];

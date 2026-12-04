"use client";

import type { ReactElement, ReactNode } from "react";

/**
 * Renders formatted text safely — what the admin / teacher text editor saves
 * and what the AI writes. Supports:
 *   # / ## / ### headings, **bold**, *italic* or _italic_, [links](https://…),
 *   - bullet lists, 1. numbered lists, > quotes and plain paragraphs.
 * No raw HTML is ever injected; links only open http(s) addresses.
 */
export default function AiText({ text }: { text: string }): ReactElement {
  return <>{blocks(text ?? "")}</>;
}

/** Same renderer under the name the content screens use. */
export const RichText = AiText;

const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;

function blocks(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  text.replace(/\r\n/g, "\n").split(/\n{2,}/).forEach((block, i) => {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    if (!lines.length) return;

    if (lines.every((l) => BULLET.test(l))) {
      out.push(<ul key={i} style={{ margin: "6px 0", paddingLeft: 20, listStyleType: "disc" }}>{lines.map((l, j) => <li key={j} style={{ margin: "3px 0" }}>{inline(l.replace(BULLET, ""))}</li>)}</ul>);
      return;
    }
    if (lines.every((l) => NUMBER.test(l))) {
      out.push(<ol key={i} style={{ margin: "6px 0", paddingLeft: 22, listStyleType: "decimal" }}>{lines.map((l, j) => <li key={j} style={{ margin: "3px 0" }}>{inline(l.replace(NUMBER, ""))}</li>)}</ol>);
      return;
    }
    if (lines.every((l) => /^\s*>\s?/.test(l))) {
      out.push(
        <blockquote key={i} style={{ margin: "8px 0", padding: "6px 12px", borderLeft: "3px solid var(--blue)", background: "var(--blue-tint)", borderRadius: "0 8px 8px 0" }}>
          {inline(lines.map((l) => l.replace(/^\s*>\s?/, "")).join("\n"))}
        </blockquote>
      );
      return;
    }
    const h = lines.length === 1 && lines[0].match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const size = h[1].length === 1 ? 17 : h[1].length === 2 ? 15 : 13.5;
      out.push(<p key={i} style={{ margin: "10px 0 4px", fontWeight: 800, fontSize: size, color: "var(--ink)" }}>{inline(h[2])}</p>);
      return;
    }
    out.push(<p key={i} style={{ margin: "6px 0", whiteSpace: "pre-wrap" }}>{inline(block)}</p>);
  });
  return out;
}

/** Bold, italic and links inside a line. */
function inline(s: string): ReactNode[] {
  const parts = s.split(/(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)|\*[^*\n]+\*|_[^_\n]+_)/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    const link = p.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (link) {
      return /^https?:\/\//i.test(link[2])
        ? <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer" style={{ color: "var(--blue)", fontWeight: 600 }}>{link[1]}</a>
        : <span key={i}>{link[1]}</span>;
    }
    if (((p.startsWith("*") && p.endsWith("*")) || (p.startsWith("_") && p.endsWith("_"))) && p.length > 2) return <em key={i}>{p.slice(1, -1)}</em>;
    return <span key={i}>{p}</span>;
  });
}

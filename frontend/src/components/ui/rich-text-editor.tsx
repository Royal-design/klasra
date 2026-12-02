"use client";

import * as React from "react";
import {
  Bold,
  Code,
  Eye,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Pencil,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Renders lightweight Markdown (headings, bold, italic, inline code,
 * bullet & numbered lists, paragraphs) as pure React elements — zero HTML
 * injection / XSS risk.
 */
function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push(
        <strong key={key++} className="font-semibold text-foreground">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      tokens.push(
        <em key={key++} className="italic">
          {raw.slice(1, -1)}
        </em>
      );
    } else if (raw.startsWith("`") && raw.endsWith("`")) {
      tokens.push(
        <code
          key={key++}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground"
        >
          {raw.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export function FormattedText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  if (!text || !text.trim()) return null;

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let idx = 0;

  while (idx < lines.length) {
    const line = lines[idx];
    const trimmed = line.trim();

    if (!trimmed) {
      idx += 1;
      continue;
    }

    // Headings
    if (trimmed.startsWith("### ")) {
      blocks.push(
        <h4
          key={idx}
          className="pt-1 font-display text-sm font-bold text-foreground"
        >
          {renderInline(trimmed.slice(4))}
        </h4>
      );
      idx += 1;
      continue;
    }
    if (trimmed.startsWith("## ") || trimmed.startsWith("# ")) {
      const content = trimmed.startsWith("## ")
        ? trimmed.slice(3)
        : trimmed.slice(2);
      blocks.push(
        <h3
          key={idx}
          className="pt-1.5 font-display text-base font-bold text-foreground"
        >
          {renderInline(content)}
        </h3>
      );
      idx += 1;
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      const start = idx;
      while (idx < lines.length && /^[-*•]\s+/.test(lines[idx].trim())) {
        items.push(lines[idx].trim().replace(/^[-*•]\s+/, ""));
        idx += 1;
      }
      blocks.push(
        <ul
          key={start}
          className="list-disc space-y-1 pl-5 text-sm text-foreground/90"
        >
          {items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      const start = idx;
      while (idx < lines.length && /^\d+[.)]\s+/.test(lines[idx].trim())) {
        items.push(lines[idx].trim().replace(/^\d+[.)]\s+/, ""));
        idx += 1;
      }
      blocks.push(
        <ol
          key={start}
          className="list-decimal space-y-1 pl-5 text-sm text-foreground/90"
        >
          {items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Regular paragraph (group consecutive non-special lines)
    const paraLines: string[] = [];
    const start = idx;
    while (
      idx < lines.length &&
      lines[idx].trim() &&
      !lines[idx].trim().startsWith("#") &&
      !/^[-*•]\s+/.test(lines[idx].trim()) &&
      !/^\d+[.)]\s+/.test(lines[idx].trim())
    ) {
      paraLines.push(lines[idx]);
      idx += 1;
    }
    blocks.push(
      <p key={start} className="whitespace-pre-wrap leading-relaxed text-foreground/90">
        {paraLines.map((pl, pIdx) => (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInline(pl)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className={cn("space-y-2 text-sm", className)}>{blocks}</div>;
}

export interface RichTextEditorProps {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  required?: boolean;
  draftKey?: string;
}

export function RichTextEditor({
  id,
  value,
  onChange,
  placeholder,
  rows = 6,
  required = false,
  draftKey,
}: RichTextEditorProps) {
  const [mode, setMode] = React.useState<"write" | "preview">("write");
  const [draftSaved, setDraftSaved] = React.useState(false);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  // Save draft to localStorage when draftKey is provided
  React.useEffect(() => {
    if (!draftKey || typeof window === "undefined") return;
    if (!value.trim()) {
      window.localStorage.removeItem(draftKey);
      setDraftSaved(false);
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(draftKey, value);
        setDraftSaved(true);
      } catch {
        // Ignore storage quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draftKey, value]);

  const wordCount = React.useMemo(() => {
    const trimmed = value.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [value]);

  const applyFormat = (
    prefix: string,
    suffix = "",
    fallbackPlaceholder = "text"
  ) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${prefix}${fallbackPlaceholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallbackPlaceholder;
    const next =
      value.slice(0, start) + prefix + selected + suffix + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const applyLinePrefix = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${value && !value.endsWith("\n") ? "\n" : ""}${prefix}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const selectedBlock = value.slice(lineStart, end);
    const updatedBlock = selectedBlock
      ? selectedBlock
          .split("\n")
          .map((line, i) =>
            prefix === "1. " ? `${i + 1}. ${line}` : `${prefix}${line}`
          )
          .join("\n")
      : prefix;
    const next = value.slice(0, lineStart) + updatedBlock + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = lineStart + updatedBlock.length;
      el.setSelectionRange(pos, pos);
    });
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            title="Bold"
            disabled={mode === "preview"}
            onClick={() => applyFormat("**", "**", "bold text")}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Italic"
            disabled={mode === "preview"}
            onClick={() => applyFormat("*", "*", "italic text")}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Heading"
            disabled={mode === "preview"}
            onClick={() => applyLinePrefix("## ")}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer"
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Bullet list"
            disabled={mode === "preview"}
            onClick={() => applyLinePrefix("- ")}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Numbered list"
            disabled={mode === "preview"}
            onClick={() => applyLinePrefix("1. ")}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer"
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Inline code or formula"
            disabled={mode === "preview"}
            onClick={() => applyFormat("`", "`", "F = ma")}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer"
          >
            <Code className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-background/70 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setMode("write")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium cursor-pointer transition-colors",
              mode === "write"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Pencil className="h-3 w-3" />
            Write
          </button>
          <button
            type="button"
            onClick={() => setMode("preview")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium cursor-pointer transition-colors",
              mode === "preview"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Eye className="h-3 w-3" />
            Preview
          </button>
        </div>
      </div>

      {/* Body */}
      {mode === "write" ? (
        <textarea
          ref={textareaRef}
          id={id}
          required={required}
          rows={rows}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="block w-full resize-y bg-transparent px-3.5 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      ) : (
        <div className="min-h-[140px] max-h-80 overflow-y-auto px-4 py-3">
          {value.trim() ? (
            <FormattedText text={value} />
          ) : (
            <p className="text-xs italic text-muted-foreground">
              Nothing to preview yet. Switch back to Write to type or paste text.
            </p>
          )}
        </div>
      )}

      {/* Footer status bar */}
      <div className="flex items-center justify-between border-t border-border/70 bg-muted/25 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="font-mono">
          {wordCount} {wordCount === 1 ? "word" : "words"} · {value.length} chars
        </span>
        {draftKey && draftSaved && (
          <span className="text-primary font-medium">Draft auto-saved</span>
        )}
      </div>
    </div>
  );
}

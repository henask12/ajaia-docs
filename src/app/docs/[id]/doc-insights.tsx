"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import clsx from "clsx";
import { ListTree } from "lucide-react";

type Heading = { level: number; text: string; pos: number };

/** Headings + word count, recomputed from the editor state (cheap for documents of this size). */
function useDocStats(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const headings: Heading[] = [];
      e.state.doc.descendants((node, pos) => {
        if (node.type.name === "heading" && node.textContent.trim()) {
          headings.push({ level: node.attrs.level as number, text: node.textContent.trim(), pos });
        }
        return node.isBlock && node.type.name !== "heading";
      });
      const text = e.state.doc.textBetween(0, e.state.doc.content.size, " ", " ");
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      return { headings, words, chars: text.replace(/\s/g, "").length };
    },
  });
}

function scrollToPos(editor: Editor, pos: number) {
  const dom = editor.view.nodeDOM(pos);
  if (dom instanceof HTMLElement) dom.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** Clickable document outline (Google Docs' left rail). Only rendered on wide screens. */
export function Outline({ editor }: { editor: Editor }) {
  const { headings } = useDocStats(editor);
  return (
    <nav aria-label="Document outline" className="text-sm">
      <p className="mb-3 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-faint">
        <ListTree className="size-3.5" /> Outline
      </p>
      {headings.length === 0 ? (
        <p className="text-xs leading-relaxed text-faint">Headings you add will appear here.</p>
      ) : (
        <ul className="space-y-0.5 border-l border-line">
          {headings.map((h, i) => (
            <li key={`${h.pos}-${i}`}>
              <button
                onClick={() => scrollToPos(editor, h.pos)}
                className={clsx(
                  "focus-ring -ml-px block w-full truncate border-l border-transparent py-1 text-left text-muted transition hover:border-violet-400 hover:text-strong",
                  h.level === 1 && "pl-3 font-medium text-fg",
                  h.level === 2 && "pl-5",
                  h.level === 3 && "pl-7 text-xs",
                )}
                title={h.text}
              >
                {h.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}

/** "245 words · 1,312 characters · 2 min read" */
export function WordCount({ editor }: { editor: Editor }) {
  const { words, chars } = useDocStats(editor);
  const minutes = Math.max(1, Math.round(words / 230));
  return (
    <span className="font-mono text-[11px] text-faint">
      {words.toLocaleString()} {words === 1 ? "word" : "words"} · {chars.toLocaleString()} characters · {words ? `${minutes} min read` : "empty"}
    </span>
  );
}

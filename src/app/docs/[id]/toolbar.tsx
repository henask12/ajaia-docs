"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import clsx from "clsx";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  Highlighter,
  Italic,
  MessageSquarePlus,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";

type Block = "paragraph" | "h1" | "h2" | "h3";

export function Toolbar({ editor, onComment }: { editor: Editor; onComment: () => void }) {
  // Subscribe only to the bits the toolbar renders, so typing stays cheap.
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      highlight: e.isActive("highlight"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      code: e.isActive("codeBlock"),
      link: e.isActive("link"),
      left: e.isActive({ textAlign: "left" }),
      center: e.isActive({ textAlign: "center" }),
      right: e.isActive({ textAlign: "right" }),
      block: (e.isActive("heading", { level: 1 })
        ? "h1"
        : e.isActive("heading", { level: 2 })
          ? "h2"
          : e.isActive("heading", { level: 3 })
            ? "h3"
            : "paragraph") as Block,
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const chain = () => editor.chain().focus();

  function setBlock(b: Block) {
    if (b === "paragraph") chain().setParagraph().run();
    else chain().setHeading({ level: Number(b[1]) as 1 | 2 | 3 }).run();
  }

  function toggleLink() {
    if (s.link) return chain().extendMarkRange("link").unsetLink().run();
    const url = window.prompt("Link URL", "https://");
    if (!url || url === "https://") return;
    chain().extendMarkRange("link").setLink({ href: url }).run();
  }

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&>*]:shrink-0"
    >
      <Btn icon={Undo2} label="Undo (Ctrl+Z)" onClick={() => chain().undo().run()} disabled={!s.canUndo} />
      <Btn icon={Redo2} label="Redo (Ctrl+Shift+Z)" onClick={() => chain().redo().run()} disabled={!s.canRedo} />
      <Sep />
      <div className="flex rounded-lg bg-overlay/[0.03] p-0.5 ring-1 ring-line" role="group" aria-label="Text style">
        {(
          [
            ["paragraph", "Text"],
            ["h1", "H1"],
            ["h2", "H2"],
            ["h3", "H3"],
          ] as const
        ).map(([b, label]) => (
          <button
            key={b}
            onClick={() => setBlock(b)}
            aria-pressed={s.block === b}
            title={b === "paragraph" ? "Normal text" : `Heading ${b[1]}`}
            className={clsx(
              "focus-ring rounded-md px-2.5 py-1 font-mono text-[11.5px] transition",
              s.block === b ? "bg-gradient-to-br from-violet-500/40 to-cyan-500/30 text-strong" : "text-muted hover:text-fg",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <Sep />
      <Btn icon={Bold} label="Bold (Ctrl+B)" active={s.bold} onClick={() => chain().toggleBold().run()} />
      <Btn icon={Italic} label="Italic (Ctrl+I)" active={s.italic} onClick={() => chain().toggleItalic().run()} />
      <Btn icon={Underline} label="Underline (Ctrl+U)" active={s.underline} onClick={() => chain().toggleUnderline().run()} />
      <Btn icon={Strikethrough} label="Strikethrough" active={s.strike} onClick={() => chain().toggleStrike().run()} />
      <Btn icon={Highlighter} label="Highlight (Ctrl+Shift+H)" active={s.highlight} onClick={() => chain().toggleHighlight().run()} />
      <Btn icon={Link2} label={s.link ? "Remove link" : "Add link"} active={s.link} onClick={toggleLink} />
      <Sep />
      <Btn icon={List} label="Bulleted list" active={s.bullet} onClick={() => chain().toggleBulletList().run()} />
      <Btn icon={ListOrdered} label="Numbered list" active={s.ordered} onClick={() => chain().toggleOrderedList().run()} />
      <Btn icon={Quote} label="Quote" active={s.quote} onClick={() => chain().toggleBlockquote().run()} />
      <Btn icon={Code2} label="Code block" active={s.code} onClick={() => chain().toggleCodeBlock().run()} />
      <Btn icon={Minus} label="Divider" onClick={() => chain().setHorizontalRule().run()} />
      <Sep />
      <Btn icon={AlignLeft} label="Align left" active={s.left} onClick={() => chain().setTextAlign("left").run()} />
      <Btn icon={AlignCenter} label="Align center" active={s.center} onClick={() => chain().setTextAlign("center").run()} />
      <Btn icon={AlignRight} label="Align right" active={s.right} onClick={() => chain().setTextAlign("right").run()} />
      <Sep />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onComment}
        title="Comment on selection (Ctrl+Alt+M)"
        className="focus-ring flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-amber-200 transition hover:bg-amber-400/10"
      >
        <MessageSquarePlus className="size-4" /> Comment
      </button>
    </div>
  );
}

function Btn({
  icon: Icon,
  label,
  onClick,
  active,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={clsx(
        "focus-ring grid size-8 place-items-center rounded-lg transition disabled:opacity-30",
        active
          ? "bg-violet-500/20 text-violet-100 shadow-[inset_0_0_0_1px_rgba(167,139,250,0.4),0_0_16px_-4px_rgba(139,92,246,0.7)]"
          : "text-muted hover:bg-overlay/5 hover:text-fg",
      )}
    >
      <Icon className="size-4" />
    </button>
  );
}

function Sep() {
  return <span className="mx-1 h-5 w-px bg-line" aria-hidden />;
}

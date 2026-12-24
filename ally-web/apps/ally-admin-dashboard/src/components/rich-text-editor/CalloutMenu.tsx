import { FC, useEffect, useRef, useState } from "react";

import { type Editor, useEditorState } from "@tiptap/react";

import { Button } from "@ally-ui-mono/design-system";

import {
  CALLOUT_KINDS,
  CALLOUT_NODE,
  CALLOUT_STYLES,
  CalloutKind,
  isCalloutKind,
} from "./calloutNode";

/** The small round icon each kind of box carries, here and in the box itself. */
export const CalloutIcon: FC<{ kind: CalloutKind }> = ({ kind }) => (
  <span
    aria-hidden="true"
    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ds-type-caption font-bold leading-none text-white"
    style={{ backgroundColor: CALLOUT_STYLES[kind].iconBackground }}
  >
    {CALLOUT_STYLES[kind].glyph}
  </span>
);

/**
 * "Highlight box ▾": puts the selected paragraphs in a Try saying / Good to
 * know / Watch out box. With the cursor inside a box, the same menu shows
 * which kind it is, switches it to another, or removes it.
 */
export const CalloutMenu: FC<{ editor: Editor }> = ({ editor }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // The editor does not re-render its toolbar on every transaction, so read
  // "is the cursor in a box?" straight from the editor's state.
  const activeKind = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current?.isActive(CALLOUT_NODE)) return null;
      const kind = current.getAttributes(CALLOUT_NODE).kind;
      return isCalloutKind(kind) ? kind : null;
    },
  });

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as globalThis.Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const choose = (kind: CalloutKind) => {
    editor.chain().focus().setCallout(kind).run();
    setOpen(false);
  };

  const remove = () => {
    editor.chain().focus().unsetCallout().run();
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <Button
        variant={activeKind ? "secondary" : "ghost"}
        size="sm"
        onClick={() => setOpen(value => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Highlight box"
        icon={activeKind ? <CalloutIcon kind={activeKind} /> : undefined}
      >
        Highlight box
        <span aria-hidden="true">▾</span>
      </Button>
      {open && (
        <div
          role="menu"
          aria-label="Highlight box"
          className="absolute left-0 top-full z-20 mt-1 flex min-w-[210px] flex-col rounded-md border border-border-light bg-white py-1 shadow-lg"
        >
          {CALLOUT_KINDS.map(kind => (
            <Button
              key={kind}
              variant="ghost"
              size="sm"
              role="menuitemradio"
              aria-checked={activeKind === kind}
              onClick={() => choose(kind)}
            >
              <span className="flex w-full items-center gap-ds-2 text-left">
                <CalloutIcon kind={kind} />
                <span className="flex-1">{CALLOUT_STYLES[kind].title}</span>
                {activeKind === kind && (
                  <span aria-hidden="true" className="text-ds-accent">
                    ✓
                  </span>
                )}
              </span>
            </Button>
          ))}
          {activeKind && (
            <>
              <div className="my-1 h-px bg-border-light" />
              <Button variant="ghost" size="sm" role="menuitem" onClick={remove}>
                <span className="w-full text-left text-ds-danger">Remove box (keep the text)</span>
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

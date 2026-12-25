import { FC, KeyboardEvent, ReactNode, useState } from "react";

import { X } from "lucide-react";

import { Button as DsButton, Input } from "@ally-ui-mono/design-system";

import { addTags } from "./todoListView";

interface TagInputProps {
  id: string;
  label: string;
  /** Sits right after the label, e.g. a help tooltip. */
  labelAddon?: ReactNode;
  placeholder: string;
  removeLabel: (tag: string) => string;
  tags: string[];
  /** Tags already used on other tasks, offered while typing. */
  suggestions: string[];
  onChange: (tags: string[]) => void;
}

/**
 * Tags as removable chips with a text box after them. Enter or a comma turns what was typed into
 * a chip (normalised as the server stores it), Backspace in an empty box removes the last one, and
 * the tags already in use are offered as suggestions.
 */
export const TagInput: FC<TagInputProps> = ({
  id,
  label,
  labelAddon,
  placeholder,
  removeLabel,
  tags,
  suggestions,
  onChange,
}) => {
  const [draft, setDraft] = useState("");
  const listId = `${id}-suggestions`;

  const commit = (typed: string) => {
    const next = addTags(tags, typed);
    if (next.length !== tags.length) onChange(next);
    setDraft("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      if (draft.trim()) commit(draft);
    } else if (event.key === "Backspace" && draft === "" && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="inline-flex items-center gap-1 text-xs text-typography-700">
        {label}
        {labelAddon}
      </label>
      <div className="flex min-h-11 md:min-h-10 flex-wrap items-center gap-1.5 border-b border-border-dark bg-background-secondary px-2 py-1.5 focus-within:outline focus-within:outline-2 focus-within:outline-primary-500">
        {tags.map(tag => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 bg-white border border-border-light pl-2 pr-1 py-0.5 text-sm text-typography-900"
          >
            {tag}
            <DsButton
              variant="ghost"
              size="sm"
              iconOnly
              onClick={() => onChange(tags.filter(t => t !== tag))}
              aria-label={removeLabel(tag)}
              icon={<X size={14} aria-hidden />}
            />
          </span>
        ))}
        <div className="min-w-[8rem] flex-1">
          <Input
            bare
            id={id}
            type="text"
            value={draft}
            list={suggestions.length ? listId : undefined}
            onChange={e => {
              // A pasted "a, b, c" becomes three chips at once.
              if (e.target.value.includes(",")) commit(e.target.value);
              else setDraft(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            onBlur={() => draft.trim() && commit(draft)}
            placeholder={tags.length ? "" : placeholder}
            enterKeyHint="done"
            autoCapitalize="none"
            maxLength={40}
          />
        </div>
        {suggestions.length > 0 && (
          <datalist id={listId}>
            {suggestions
              .filter(s => !tags.includes(s))
              .map(s => (
                <option key={s} value={s} />
              ))}
          </datalist>
        )}
      </div>
    </div>
  );
};

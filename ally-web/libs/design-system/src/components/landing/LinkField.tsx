import { FC, useState } from "react";

import { Button } from "../Button";
import { Input } from "../Field";

interface LinkFieldProps {
  value: string | null;
  onChange: (next: string | null) => void;
  label: string;
}

/**
 * A link you can set while editing: shows the address (or "Add link") and
 * opens a small box on click. Only http(s) addresses and app paths are kept;
 * anything else is refused here and again by the server.
 */
export const LinkField: FC<LinkFieldProps> = ({ value, onChange, label }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const next = draft.trim();
    if (next === "") {
      onChange(null);
    } else if (/^https?:\/\/\S+$/i.test(next) || (next.startsWith("/") && !next.startsWith("//"))) {
      onChange(next);
    } else {
      setError("Use an http(s) address or a path starting with /");
      return;
    }
    setError(null);
    setOpen(false);
  };

  if (!open) {
    return (
      <Button
        variant="link"
        size="sm"
        wrap
        onClick={event => {
          event.stopPropagation();
          setDraft(value ?? "");
          setOpen(true);
        }}
      >
        {value ? `${label}: ${value}` : `Add ${label.toLowerCase()}`}
      </Button>
    );
  }

  return (
    <span
      className="flex flex-wrap items-center gap-ds-2"
      onClick={event => event.stopPropagation()}
    >
      <span className="w-52">
        <Input
          type="url"
          value={draft}
          placeholder="https://… or /path"
          aria-label={label}
          autoFocus
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter") {
              event.preventDefault();
              save();
            }
            if (event.key === "Escape") setOpen(false);
          }}
        />
      </span>
      <Button variant="link" size="sm" onClick={save}>
        Save
      </Button>
      {error && (
        <span className="ds-type-caption text-ds-danger" role="alert">
          {error}
        </span>
      )}
    </span>
  );
};

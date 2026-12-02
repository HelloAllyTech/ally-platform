import React, { useEffect, useState } from "react";

import { useGetCharactersQuery } from "@api";
import { en } from "@constants";

const PAGE_SIZE = 20;

/** The character card's "Browse the Character Library" option (ally-be BROWSE_CHARACTER_VALUE). */
export const BROWSE_CHARACTER_VALUE = "browse";

export interface PickedLibraryCharacter {
  id: string;
  name: string;
}

interface CharacterLibraryPickerProps {
  onPick: (character: PickedLibraryCharacter) => void;
  onClose: () => void;
}

/**
 * "Browse the Character Library" on the roleplay agent's character card: search the whole
 * library and pick who plays the client. The pick goes back to the agent as the card's answer.
 */
export const CharacterLibraryPicker: React.FC<CharacterLibraryPickerProps> = ({
  onPick,
  onClose,
}) => {
  const strings = en.roleplayInterview.library;
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  // Search as the trainer types, without a request per key.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(draft.trim()), 300);
    return () => clearTimeout(timer);
  }, [draft]);
  const { data, isFetching, isError } = useGetCharactersQuery({
    limit: PAGE_SIZE,
    offset: 0,
    ...(search ? { search } : {}),
  });
  const characters = (data?.characters ?? []).filter(c => c.id);

  return (
    <section
      className="flex flex-col gap-3 rounded-md border border-primary-200 bg-white p-4 text-sm"
      data-testid="character-library-picker"
      aria-label={strings.title}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-medium text-typography-900">{strings.title}</h3>
          <p className="text-xs text-typography-600">{strings.help}</p>
        </div>
        <button type="button" onClick={onClose} className="text-primary-700 hover:underline">
          {strings.close}
        </button>
      </div>
      <input
        type="search"
        value={draft}
        onChange={event => setDraft(event.target.value)}
        placeholder={strings.search}
        aria-label={strings.search}
        className="w-full rounded border border-border-light px-3 py-2"
        autoFocus
      />
      {isError ? (
        <p className="text-support-error">{strings.failed}</p>
      ) : isFetching && !characters.length ? (
        <p className="text-typography-600">{strings.loading}</p>
      ) : !characters.length ? (
        <p className="text-typography-600">{strings.empty}</p>
      ) : (
        <ul className="flex max-h-80 flex-col divide-y divide-border-light overflow-y-auto">
          {characters.map(character => (
            <li key={character.id} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="font-medium text-typography-900">{character.name}</p>
                <p className="text-xs text-typography-600">
                  {strings.details(character.age, character.gender, character.profession)}
                </p>
                {character.characterProfileText && (
                  <p className="mt-0.5 line-clamp-2 text-xs text-typography-700">
                    {character.characterProfileText}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onPick({ id: character.id!, name: character.name })}
                className="shrink-0 rounded bg-primary px-3 py-1.5 text-white"
              >
                {strings.use}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

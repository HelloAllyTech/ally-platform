import React, { useState } from "react";

import { Button, Dropdown, Field, Tabs } from "@ally-ui-mono/design-system";

import { fill } from "../copy";
import { START_CARDS_COPY as C } from "../copy/startCards";
import { TextField } from "../fields";
import { SwitchRow } from "../ui/SwitchRow";

import type {
  ChosenStartCard,
  OwnCardIcon,
  StartCard,
  StartCardsChoice,
} from "../../../types/botPage";
import type { MediaItemView } from "../../../types/mediaLibrary";
import type { HomeField } from "../useHomeField";

/** ally-be `START_CARD_BOUNDS`. */
export const START_CARD_LIMITS = { maxCards: 6, title: 40, sub: 60, send: 200 } as const;
/** How many automatic cards the page shows (ally-be `MAX_START_CARDS`). */
const AUTOMATIC_SHOWN = 5;

const ICONS: OwnCardIcon[] = [
  "chat",
  "info",
  "star",
  "calendar",
  "phone",
  "location",
  "tag",
  "document",
];

type ListCard = Extract<StartCard, { key?: string; list: string }>;
const isListCard = (card: StartCard): card is ListCard => "list" in card;

/** A file the page can show: published (live, or changed since) and switched on. */
export const sendableFile = (item: MediaItemView): boolean =>
  item.active && (item.status === "live" || item.status === "changed");

/** An automatic card's name in the owner's words. */
export const optionName = (card: StartCard): string => {
  if (isListCard(card)) return fill(C.kinds[card.kind], { list: card.list });
  if (card.kind === "media") return card.title ?? C.kinds[card.media];
  if (card.kind === "file") return fill(C.kinds.file, { title: card.title });
  return fill(C.kinds.own, { title: card.title });
};

/** The cards the page would show with this choice, for the Look tab's preview. */
export const previewStartCards = (
  value: StartCardsChoice | null | undefined,
  options: StartCard[],
  files: MediaItemView[],
): StartCard[] => {
  if (!value) return options.slice(0, AUTOMATIC_SHOWN);
  return value.cards.flatMap((card): StartCard[] => {
    if (card.type === "own") {
      const { title, sub, send, icon } = card;
      return [{ kind: "own", title, sub, send, icon }];
    }
    if (card.type === "list") {
      const option = options.filter(isListCard).find(o => o.key === card.key);
      return option ? [option] : [];
    }
    const file = files.find(f => f.id === card.mediaId);
    if (!file || !sendableFile(file)) return [];
    return [
      {
        kind: "file",
        media: file.kind,
        title: file.title,
        image: file.kind === "image" ? file.thumbUrl : null,
      },
    ];
  });
};

/**
 * Share → Chat page → Look → Start cards. Automatic shows what the assistant can do (its lists and
 * files); "Choose my own" keeps the owner's cards in their order: a list card, a file (a photo shows
 * as a picture), or their own words. A chosen list or file that stops being available is hidden on
 * the page, and marked here.
 */
export const StartCardsEditor: React.FC<{
  value: StartCardsChoice | null | undefined;
  /** Every automatic card (`startCardOptions`). */
  options: StartCard[];
  files: MediaItemView[];
  disabled: boolean;
  onChange(next: StartCardsChoice | null): void;
}> = ({ value, options, files, disabled, onChange }) => {
  const [adding, setAdding] = useState<"own" | null>(null);
  const [own, setOwn] = useState({ title: "", sub: "", send: "", icon: "chat" as OwnCardIcon });
  const [ownError, setOwnError] = useState<string | null>(null);

  const listOptions = options.filter(isListCard).filter(o => o.key);
  const sendable = files.filter(sendableFile);
  const mode = value ? "own" : "automatic";

  const choose = (next: "automatic" | "own") => {
    if (disabled || next === mode) return;
    if (next === "automatic") return onChange(null);
    // Start from what shows now: its list cards, so nothing jumps.
    const cards: ChosenStartCard[] = listOptions
      .slice(0, AUTOMATIC_SHOWN)
      .map(o => ({ type: "list", key: o.key! }));
    onChange({ cards, person: true });
  };

  if (mode === "automatic") {
    const shown = options.slice(0, AUTOMATIC_SHOWN);
    return (
      <div className="cp1-start" data-testid="start-cards-editor">
        <Tabs
          variant="segmented"
          label={C.title}
          items={[
            { value: "automatic", label: C.automatic, content: null },
            { value: "own", label: C.own, content: null },
          ]}
          value={mode}
          onValueChange={next => choose(next as "automatic" | "own")}
        />
        {shown.length ? (
          <p className="ds-type-body-compact text-ds-muted">
            {C.automaticShows} {shown.map(optionName).join(" · ")}
          </p>
        ) : (
          <p className="ds-type-body-compact text-ds-muted">{C.automaticNone}</p>
        )}
      </div>
    );
  }

  const choice = value!;
  const cards = choice.cards;
  const full = cards.length >= START_CARD_LIMITS.maxCards;
  const set = (next: Partial<StartCardsChoice>) => onChange({ ...choice, ...next });
  const move = (from: number, to: number) => {
    const next = [...cards];
    const [card] = next.splice(from, 1);
    next.splice(to, 0, card);
    set({ cards: next });
  };
  const add = (card: ChosenStartCard) => !full && set({ cards: [...cards, card] });

  const describe = (card: ChosenStartCard): { name: string; gone: boolean } => {
    if (card.type === "own") return { name: fill(C.kinds.own, { title: card.title }), gone: false };
    if (card.type === "list") {
      const option = listOptions.find(o => o.key === card.key);
      return { name: option ? optionName(option) : card.key, gone: !option };
    }
    const file = files.find(f => f.id === card.mediaId);
    return {
      name: fill(C.kinds.file, { title: file?.title ?? "" }),
      gone: !file || !sendableFile(file),
    };
  };

  const unusedLists = listOptions.filter(
    o => !cards.some(c => c.type === "list" && c.key === o.key),
  );
  const unusedFiles = sendable.filter(
    f => !cards.some(c => c.type === "file" && c.mediaId === f.id),
  );

  /** One of the own card's words, as the home's TextField expects. */
  const ownField = (key: "title" | "sub" | "send"): HomeField<string> => ({
    value: own[key],
    set: value => setOwn(o => ({ ...o, [key]: value })),
    flush: () => undefined,
    saving: false,
    error: null,
    notice: null,
  });

  const saveOwn = () => {
    const title = own.title.trim();
    const send = own.send.trim();
    if (!title || !send) {
      setOwnError(C.ownCard.missing);
      return;
    }
    add({ type: "own", title, sub: own.sub.trim(), send, icon: own.icon });
    setOwn({ title: "", sub: "", send: "", icon: "chat" });
    setOwnError(null);
    setAdding(null);
  };

  return (
    <div className="cp1-start" data-testid="start-cards-editor">
      <Tabs
        variant="segmented"
        label={C.title}
        items={[
          { value: "automatic", label: C.automatic, content: null },
          { value: "own", label: C.own, content: null },
        ]}
        value={mode}
        onValueChange={next => choose(next as "automatic" | "own")}
      />

      <h4 className="ally-field__label ds-type-label">{C.yourCards}</h4>
      {cards.length ? (
        <ol className="cp1-start__list" data-testid="start-cards-chosen">
          {cards.map((card, i) => {
            const { name, gone } = describe(card);
            const thumb =
              card.type === "file" ? files.find(f => f.id === card.mediaId)?.thumbUrl : null;
            return (
              <li key={`${card.type}-${i}`} className="cp1-start__row">
                {thumb && <img className="cp1-start__thumb" src={thumb} alt="" />}
                <span className="cp1-grow">
                  <span>{name}</span>
                  {gone && (
                    <span className="ds-type-body-compact text-ds-muted cp1-start__gone">
                      {C.gone}
                    </span>
                  )}
                </span>
                <Button
                  variant="ghost"
                  type="button"
                  aria-label={`${C.up}: ${name}`}
                  disabled={disabled || i === 0}
                  onClick={() => move(i, i - 1)}
                >
                  ↑
                </Button>
                <Button
                  variant="ghost"
                  type="button"
                  aria-label={`${C.down}: ${name}`}
                  disabled={disabled || i === cards.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  ↓
                </Button>
                <Button
                  variant="ghost"
                  type="button"
                  aria-label={`${C.remove}: ${name}`}
                  disabled={disabled}
                  onClick={() => set({ cards: cards.filter((_, j) => j !== i) })}
                >
                  {C.remove}
                </Button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="ds-type-body-compact text-ds-muted">{C.noCards}</p>
      )}

      {full ? (
        <p className="ds-type-body-compact text-ds-muted">
          {fill(C.limit, { max: String(START_CARD_LIMITS.maxCards) })}
        </p>
      ) : (
        <div className="cp1-start__add">
          <h4 className="ally-field__label ds-type-label">{C.add}</h4>
          {unusedLists.length > 0 && (
            <div className="cp1-start__group">
              <span className="ds-type-body-compact text-ds-muted">{C.addSuggested}</span>
              <div className="cp1-row">
                {unusedLists.map(o => (
                  <Button
                    key={o.key}
                    variant="secondary"
                    type="button"
                    disabled={disabled}
                    onClick={() => add({ type: "list", key: o.key! })}
                  >
                    + {optionName(o)}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <div className="cp1-start__group">
            <span className="ds-type-body-compact text-ds-muted">{C.addFile}</span>
            {unusedFiles.length ? (
              <div className="cp1-row">
                {unusedFiles.map(f => (
                  <Button
                    key={f.id}
                    variant="secondary"
                    type="button"
                    disabled={disabled}
                    onClick={() => add({ type: "file", mediaId: f.id })}
                  >
                    {f.thumbUrl && <img className="cp1-start__mini" src={f.thumbUrl} alt="" />}+{" "}
                    {f.title}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="ds-type-body-compact text-ds-muted">
                {sendable.length ? C.filesHint : C.noFiles}
              </p>
            )}
          </div>
          {adding === "own" ? (
            <div className="cp1-start__own" data-testid="own-card-form">
              <TextField
                label={C.ownCard.title}
                hint={C.ownCard.titleHint}
                field={ownField("title")}
                maxLength={START_CARD_LIMITS.title}
              />
              <TextField
                label={C.ownCard.sub}
                field={ownField("sub")}
                maxLength={START_CARD_LIMITS.sub}
              />
              <TextField
                label={C.ownCard.send}
                hint={C.ownCard.sendHint}
                field={ownField("send")}
                maxLength={START_CARD_LIMITS.send}
              />
              <Field label={C.ownCard.icon}>
                <Dropdown
                  value={own.icon}
                  options={ICONS.map(icon => ({ value: icon, label: C.icons[icon] }))}
                  onValueChange={icon => setOwn({ ...own, icon: icon as OwnCardIcon })}
                />
              </Field>
              {ownError && (
                <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
                  {ownError}
                </p>
              )}
              <div className="cp1-row">
                <Button variant="primary" type="button" onClick={saveOwn}>
                  {C.ownCard.save}
                </Button>
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    setAdding(null);
                    setOwnError(null);
                  }}
                >
                  {C.ownCard.cancel}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="secondary"
              type="button"
              disabled={disabled}
              onClick={() => setAdding("own")}
            >
              + {C.addOwn}
            </Button>
          )}
        </div>
      )}

      <SwitchRow
        label={C.person}
        hint={C.personHint}
        checked={choice.person}
        disabled={disabled}
        onChange={person => set({ person })}
      />
    </div>
  );
};

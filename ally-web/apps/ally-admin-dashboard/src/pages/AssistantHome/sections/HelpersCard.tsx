import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { useStageRecipeMutation } from "@api";
import type { HelpersView, RecipeHelper } from "@api";

import { moneyMicros } from "../../Credits/format";
import { fill } from "../copy";
import { MESH5_COPY } from "../copy/mesh5";
import "../ui/shelf.css";

const H = MESH5_COPY.helpers;

/**
 * MESH5 §2c: the helpers card in AI and cost. Each helper shows the seconds it may add and its
 * cost per reply before it is turned on; only the creator changes them (the server refuses anyone
 * else). A change goes through the recipe's `helpers` patch, so on a live bot it waits for Publish
 * like any other recipe edit, and Try it sees it first.
 */
export const HelpersCard: React.FC<{
  chatbotId: string;
  helpers: HelpersView;
  readOnly: boolean;
}> = ({ chatbotId, helpers, readOnly }) => {
  const [stage, { isLoading }] = useStageRecipeMutation();
  // What this screen last asked for: on a live bot the server's view shows the published list
  // until Publish, so the card shows the waiting choice instead.
  const [chosen, setChosen] = useState<RecipeHelper[] | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const on = chosen ?? helpers.on;

  const toggle = async (id: RecipeHelper) => {
    const next = helpers.options
      .map(o => o.id)
      .filter(h => (h === id ? !on.includes(id) : on.includes(h)));
    setNote(null);
    try {
      const result = (await stage({
        id: chatbotId,
        patch: { helpers: next.length ? next : null },
      }).unwrap()) as { staged?: boolean } | undefined;
      if (result?.staged === false) {
        setChosen(null);
      } else {
        setChosen(next);
        setNote({ ok: true, text: H.waits });
      }
    } catch {
      setNote({ ok: false, text: H.failed });
    }
  };

  return (
    <section className="ally-field" data-testid="helpers-card" aria-label={H.title}>
      <p className="ally-field__label ds-type-label">{H.title}</p>
      <p className="ally-field__hint ds-type-body-compact">{H.intro}</p>
      <ul className="ally-helpers">
        {helpers.options.map(option => {
          const isOn = on.includes(option.id);
          return (
            <li key={option.id} className="ally-helpers__row" data-testid={`helper-${option.id}`}>
              <p className="ds-type-body text-ds-ink-2">
                <strong>{H.names[option.id]}</strong>
                {isOn && <span className="ds-type-body-compact text-ds-muted"> · {H.on}</span>}
              </p>
              <p className="ds-type-body-compact text-ds-muted">{H.about[option.id]}</p>
              <p
                className="ds-type-body-compact text-ds-muted"
                data-testid={`helper-${option.id}-costs`}
              >
                {option.addsS > 0 ? fill(H.adds, { s: String(option.addsS) }) : H.after}
                {option.costPerReplyMicros !== null &&
                  ` · ${fill(H.cost, { cost: moneyMicros(option.costPerReplyMicros) })}`}
              </p>
              {!readOnly && (
                <Button
                  variant="secondary"
                  type="button"
                  disabled={isLoading}
                  onClick={() => void toggle(option.id)}
                >
                  {isOn ? H.turnOff : H.turnOn}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {readOnly && <p className="ally-field__hint ds-type-body-compact">{H.readOnly}</p>}
      {note && (
        <p
          className={
            note.ok
              ? "ds-type-body-compact text-ds-muted"
              : "ally-error-gap ds-type-caption text-ds-danger"
          }
          role={note.ok ? "status" : "alert"}
        >
          {note.text}
        </p>
      )}
    </section>
  );
};

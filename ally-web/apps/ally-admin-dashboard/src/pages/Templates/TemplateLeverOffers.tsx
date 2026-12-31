import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { useSaveAssistantConfigFieldMutation } from "@api";
import type { TemplateLeverOutcome } from "@types";

import { TEMPLATE_COPY } from "./copy";
import { leverValueWords } from "./leverValueWords";
import { errorText } from "../Onboarding/useOnboardingStart";

const C = TEMPLATE_COPY.result.levers;

type OfferState =
  | { kind: "busy" }
  | { kind: "done"; waiting: boolean }
  | { kind: "error"; message: string };

/**
 * On a good bot that exists, the settings the template suggests that ask first (who can chat, what
 * it keeps, its start notice…): nothing was changed, and each is put as a question with its own
 * yes. Saved through the same route as the form, so its checks and History apply.
 */
export const TemplateLeverOffers: React.FC<{
  chatbotId: string;
  offers: TemplateLeverOutcome["toConfirm"];
}> = ({ chatbotId, offers }) => {
  const [save] = useSaveAssistantConfigFieldMutation();
  const [state, setState] = useState<Record<string, OfferState>>({});
  if (!offers.length) return null;

  const use = async (offer: TemplateLeverOutcome["toConfirm"][number]) => {
    setState(s => ({ ...s, [offer.key]: { kind: "busy" } }));
    try {
      const change = await save({
        chatbotId,
        field: offer.field,
        value: offer.value,
        confirmed: true,
      }).unwrap();
      setState(s => ({ ...s, [offer.key]: { kind: "done", waiting: Boolean(change.staged) } }));
    } catch (error) {
      setState(s => ({ ...s, [offer.key]: { kind: "error", message: errorText(error) } }));
    }
  };

  return (
    <div className="ally-templates__offers" data-testid="template-lever-offers">
      <p className="ds-type-caption text-ds-muted">{C.offer}</p>
      <ul>
        {offers.map(offer => {
          const words = leverValueWords(offer.key, offer.value);
          const now = state[offer.key];
          return (
            <li
              key={offer.key}
              className="ally-templates__offer"
              data-testid={`lever-offer-${offer.key}`}
            >
              <span>
                <strong>{offer.label}</strong>
                {words ? `: ${words}` : ""}
              </span>
              {now?.kind === "done" ? (
                <span className="ds-type-caption text-ds-muted" role="status">
                  {now.waiting ? C.usedWaiting : C.used}
                </span>
              ) : (
                <Button
                  variant="secondary"
                  disabled={now?.kind === "busy"}
                  aria-label={`${C.use}: ${offer.label}`}
                  onClick={() => void use(offer)}
                >
                  {C.use}
                </Button>
              )}
              {now?.kind === "error" && (
                <span
                  className="ds-type-caption text-ds-muted ally-templates__offer-error"
                  role="alert"
                >
                  {now.message}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

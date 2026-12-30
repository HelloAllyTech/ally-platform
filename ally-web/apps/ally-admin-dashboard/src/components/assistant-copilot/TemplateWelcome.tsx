import React from "react";

import { Button } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import type { TemplateCard } from "@types";

import { AboutTemplateButton } from "../../pages/Templates/TemplateAbout";

const W = en.assistantCopilot.welcome;

const list = (items: string[]): string =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** What the install made (FX17 B4), from the bot's own record; absent on older bots. */
export interface TemplateMade {
  lists?: string[];
  documents?: number;
}

/**
 * What the template already set up, in the author's words ("2 lists, 3 starter documents …").
 * FX17 B4 (T17-9): the lists and documents the install made, when the bot records them; the card's
 * lists a setup answer decides ("optional") are left out otherwise, since nothing answered them.
 */
export const welcomeSetUp = (card: TemplateCard, made?: TemplateMade): string => {
  const parts: string[] = [];
  const lists = made?.lists?.length ?? (card.lists ?? []).filter(l => !l.optional).length;
  const documents = made?.documents ?? card.documents?.length ?? 0;
  if (lists) parts.push(W.lists(lists));
  if (documents) parts.push(W.documents(documents));
  if (card.checkups) parts.push(W.checkups(card.checkups));
  if (card.pack) parts.push(W.pack(card.pack));
  return list(parts);
};

/**
 * The Copilot's first words when a bot starts from a template: which template it is, who it is
 * for, what is already set, that it can all change, where to read more, and the question that
 * starts customising. It is built from the template's own fields, so every template has one.
 */
export const TemplateWelcome: React.FC<{
  card: TemplateCard;
  /** What the install made (FX17 B4). */
  made?: TemplateMade;
  /** Present until the author has chosen; the buttons go once they have. */
  onCustomise?: () => void;
  onTryFirst?: () => void;
}> = ({ card, made, onCustomise, onTryFirst }) => {
  const about = card.about?.what?.trim() || card.one_liner;
  const who = card.about?.who?.trim() || card.for;
  const setUp = welcomeSetUp(card, made);
  return (
    <div className="ally-copilot__turn ally-copilot__welcome" data-testid="template-welcome">
      <p>
        <strong>{W.starting(card.name)}</strong> {about}
      </p>
      {who && <p>{W.who(who)}</p>}
      {card.about?.how && <p>{card.about.how}</p>}
      <p>
        {setUp ? `${W.setUp(setUp)} ` : ""}
        {W.safe}
      </p>
      <AboutTemplateButton
        name={card.name}
        about={card.about}
        documents={card.documents}
        testId="welcome-about"
      />
      <p>{W.ask}</p>
      {onCustomise && (
        <div role="group" className="ally-chat__actions">
          <Button variant="primary" onClick={onCustomise} data-testid="welcome-customise">
            {W.customise}
          </Button>
          {onTryFirst && (
            <Button variant="secondary" onClick={onTryFirst} data-testid="welcome-try">
              {W.tryFirst}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useContext, useState } from "react";

import { Button, Skeleton } from "@ally-ui-mono/design-system";
import { useGetPutBackOptionsQuery, usePutBackMutation } from "@api";
import { TE1_COPY } from "@components/assistant-workspace/te1/copy";
import { fillIn } from "@components/assistant-workspace/te1/rich";

import { HOME } from "../copy";
import { Sheet } from "../ui/Sheet";
import { SwitchRow } from "../ui/SwitchRow";
import { HomeSavesContext } from "../useHomeField";

const T = TE1_COPY.putBack;

/**
 * TE1 phase 1 (TEXTS-TE1 §8): put chosen parts back to the template the good bot was made from.
 * Each part shows what it is now beside what the template has. The owner's setup answers are
 * never offered. After it's done, the home's toast names what was put back, with Undo (the same
 * blocks again, with the values the put back replaced).
 */
export const PutBackDialog: React.FC<{
  botId: string;
  live: boolean;
  onClose: () => void;
}> = ({ botId, live, onClose }) => {
  const options = useGetPutBackOptionsQuery(botId);
  const [putBack, state] = usePutBackMutation();
  const saves = useContext(HomeSavesContext);
  const [chosen, setChosen] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);

  const toggle = (block: string, on: boolean) =>
    setChosen(now => (on ? [...now, block] : now.filter(b => b !== block)));

  const apply = async () => {
    setFailed(false);
    const blocks = [...chosen];
    try {
      const done = await putBack({ id: botId, blocks }).unwrap();
      const message = [fillIn(T.done, { names: done.done.join(", ") }), done.live ? T.live : ""]
        .filter(Boolean)
        .join(" ");
      saves.changed(() => {
        void putBack({ id: botId, blocks, values: done.undo });
      }, message);
      onClose();
    } catch {
      setFailed(true);
    }
  };

  const items = options.data?.items ?? [];

  return (
    <Sheet label={T.title} onClose={onClose} side="center" testId="put-back">
      <div className="ally-plan__sheet">
        <h2 className="ally-heading">{T.title}</h2>
        <p className="ds-type-body-compact text-ds-muted">{T.intro}</p>

        {options.isLoading && <Skeleton />}
        {options.data?.gone && <p className="ds-type-body-compact text-ds-muted">{T.gone}</p>}

        <ul className="ally-plan__choices">
          {items.map(item => {
            const on = chosen.includes(item.block);
            return (
              <li
                key={item.block}
                className="ally-plan__choice"
                data-testid={`put-back-${item.block}`}
              >
                <SwitchRow
                  label={item.name}
                  checked={on}
                  onChange={next => toggle(item.block, next)}
                />
                <div className="ally-plan__diff">
                  <div className="ally-plan__was">
                    <p className="ally-plan__eyebrow">{T.now}</p>
                    <p className="ds-type-body-compact text-ds-muted">{item.now}</p>
                  </div>
                  <div className="ally-plan__now">
                    <p className="ally-plan__eyebrow">{T.template}</p>
                    <p className="ds-type-body-compact text-ds-muted">{item.template}</p>
                  </div>
                </div>
              </li>
            );
          })}
          <li className="ally-plan__choice">
            <SwitchRow
              label={T.answers}
              hint={T.answersNever}
              checked={false}
              disabled
              onChange={() => undefined}
            />
          </li>
        </ul>

        {live && <p className="ds-type-body-compact ally-plan__muted">{T.live}</p>}
        {failed && (
          <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
            {HOME.saving.failed}
          </p>
        )}
        <div className="ally-btn-row">
          <Button
            variant="primary"
            type="button"
            disabled={!chosen.length || state.isLoading}
            onClick={() => void apply()}
          >
            {fillIn(T.apply, { n: chosen.length })}
          </Button>
          <Button variant="ghost" type="button" onClick={onClose}>
            {HOME.knows.cancel}
          </Button>
        </div>
      </div>
    </Sheet>
  );
};

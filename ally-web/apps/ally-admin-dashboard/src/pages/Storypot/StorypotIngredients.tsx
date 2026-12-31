import React, { useEffect, useState } from "react";

import { useSearchParams } from "react-router-dom";

import {
  Button,
  EmptyState,
  InlineMessage,
  LoadingRegion,
  PageHeader,
  RowButton,
  Skeleton,
  Tag,
} from "@ally-ui-mono/design-system";
import {
  useGetStorypotIngredientsQuery,
  useGetStorypotMeQuery,
  type StorypotIngredientKind,
  type StorypotIngredients as Ingredients,
} from "@api";
import { STORYPOT_COPY } from "@components/storypot/copy";

import { PAGES_COPY } from "./copy";
import { IngredientList } from "./ingredients/IngredientList";
import { ThemePanel } from "./ingredients/ThemePanel";
import { WebsiteReader } from "./ingredients/WebsiteReader";

const COPY = PAGES_COPY.ingredients;
const KINDS: StorypotIngredientKind[] = ["theme", "knowledge", "data", "image", "script", "rule"];

const statusTag = (kind: StorypotIngredientKind, data: Ingredients) => {
  const { ready, held } = data.summary[kind];
  if (held > 0) return <Tag tone="warning">{COPY.status.held(held)}</Tag>;
  if (kind === "theme") {
    return ready > 0 ? <Tag tone="success">{COPY.status.ready}</Tag> : <Tag>{COPY.status.add}</Tag>;
  }
  return ready > 0 ? (
    <Tag tone="success">{COPY.status.count(ready)}</Tag>
  ) : (
    <Tag>{COPY.status.add}</Tag>
  );
};

/**
 * The organisation's ingredients. On a phone the kinds are a list above the open one; on a laptop
 * they sit side by side.
 */
export const StorypotIngredients: React.FC = () => {
  const { data: me } = useGetStorypotMeQuery();
  const { data, isLoading, isError, refetch } = useGetStorypotIngredientsQuery();
  const [params, setParams] = useSearchParams();
  const asked = params.get("kind") as StorypotIngredientKind | null;
  const [kind, setKind] = useState<StorypotIngredientKind>(
    asked && KINDS.includes(asked) ? asked : "theme",
  );
  useEffect(() => {
    if (asked && KINDS.includes(asked) && asked !== kind) setKind(asked);
  }, [asked, kind]);

  const canEdit = Boolean(me?.can.editIngredients);
  const isOwner = me?.role === "owner";
  const open = (next: StorypotIngredientKind) => {
    setKind(next);
    setParams(next === "theme" ? {} : { kind: next }, { replace: true });
  };

  return (
    <div data-testid="storypot-ingredients">
      <PageHeader title={COPY.title} description={COPY.lede} />
      {isError ? (
        <EmptyState
          title={COPY.loadError}
          action={
            <Button variant="secondary" onClick={() => void refetch()}>
              {STORYPOT_COPY.tryAgain}
            </Button>
          }
        />
      ) : (
        <LoadingRegion loading={isLoading} skeleton={<Skeleton lines={8} />}>
          {data && (
            <div className="flex flex-col gap-ds-6">
              {!canEdit && <InlineMessage tone="info">{COPY.readOnly}</InlineMessage>}
              {canEdit && <WebsiteReader latest={data.website} theme={data.theme} />}
              <div className="grid gap-ds-6 lg:grid-cols-3">
                <nav aria-label={COPY.title} className="flex flex-col gap-ds-1">
                  {KINDS.map(k => (
                    <RowButton
                      key={k}
                      selected={k === kind}
                      aria-current={k === kind ? "true" : undefined}
                      onClick={() => open(k)}
                    >
                      <span className="flex w-full items-center gap-ds-3 text-left">
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="ds-type-label text-ds-ink">{COPY.kinds[k].name}</span>
                          <span className="ds-type-caption text-ds-muted">
                            {COPY.kinds[k].body}
                          </span>
                        </span>
                        {statusTag(k, data)}
                      </span>
                    </RowButton>
                  ))}
                </nav>
                <section className="lg:col-span-2" aria-label={COPY.kinds[kind].name}>
                  {kind === "theme" ? (
                    <ThemePanel
                      theme={data.theme}
                      images={data.items.filter(i => i.kind === "image" && i.status === "ready")}
                      canEdit={canEdit}
                    />
                  ) : (
                    <IngredientList
                      kind={kind}
                      items={data.items.filter(i => i.kind === kind)}
                      canEdit={canEdit}
                      isOwner={isOwner}
                    />
                  )}
                </section>
              </div>
            </div>
          )}
        </LoadingRegion>
      )}
    </div>
  );
};

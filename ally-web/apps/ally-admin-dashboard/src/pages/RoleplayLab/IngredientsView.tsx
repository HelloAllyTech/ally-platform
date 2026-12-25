import React, { useState } from "react";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { RowButton } from "@ally-ui-mono/design-system";
import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  useGetRoleplayLabIngredientsQuery,
  type RoleplayLabIngredient,
  type RoleplayLabIngredientStatus,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Select, Tag } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

import { CopyRef } from "./CopyRef";
import { sharedMarkdownComponents } from "../../components/markdown/markdownComponents";

import "../../components/markdown/markdown.css";

const STATUSES: RoleplayLabIngredientStatus[] = ["ready", "draft", "planned"];
const STATUS_TAG: Record<RoleplayLabIngredientStatus, "green" | "purple" | "cool-gray"> = {
  ready: "green",
  draft: "purple",
  planned: "cool-gray",
};

const ErrorNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p
    role="alert"
    className="rounded-md border border-destructive-200 bg-destructive-50 px-3 py-2 text-sm text-destructive-700"
  >
    {children}
  </p>
);

const StatusTag: React.FC<{ status: RoleplayLabIngredientStatus }> = ({ status }) => (
  <Tag type={STATUS_TAG[status]} size="sm" className="!m-0">
    {en.roleplayLab.ingredients.status[status]}
  </Tag>
);

interface IngredientsViewProps {
  /** The ingredient open for reading (`ING-005`), if any. */
  open: string | null;
  /** Show only the ingredients this roleplay (`LAB-001`) picks and pins. */
  forRoleplay: string;
  onOpen: (code: string) => void;
  onBack: () => void;
  onShowAll: () => void;
}

/**
 * The shared ingredients Lab roleplays are built from (ally-ai-learn `app/ingredients/`): a list
 * grouped as the catalog groups them, and a page to read each one. Read-only: an ingredient
 * changes in code, with Claude Code.
 */
export const IngredientsView: React.FC<IngredientsViewProps> = ({
  open,
  forRoleplay,
  onOpen,
  onBack,
  onShowAll,
}) => {
  const t = en.roleplayLab.ingredients;
  const { data, isLoading, isError, refetch } = useGetRoleplayLabIngredientsQuery();

  if (isLoading) return <p className="text-sm text-typography-500">{t.loading}</p>;
  if (isError || !data) {
    return (
      <div className="flex flex-col items-start gap-3">
        <ErrorNote>{t.loadFailed}</ErrorNote>
        <Button kind="tertiary" size="md" onClick={() => refetch()}>
          {en.roleplayLab.retry}
        </Button>
      </div>
    );
  }
  if (open) {
    const ingredient = data.ingredients.find(i => i.code === open);
    return (
      <div className="flex flex-col gap-4">
        <div>
          <Button kind="ghost" size="sm" onClick={onBack}>
            {t.back}
          </Button>
        </div>
        {ingredient ? (
          <IngredientPage ingredient={ingredient} />
        ) : (
          <ErrorNote>{t.notFound(open)}</ErrorNote>
        )}
      </div>
    );
  }
  return (
    <IngredientList
      catalog={data}
      forRoleplay={forRoleplay}
      onOpen={onOpen}
      onShowAll={onShowAll}
    />
  );
};

const IngredientList: React.FC<{
  catalog: NonNullable<ReturnType<typeof useGetRoleplayLabIngredientsQuery>["data"]>;
  forRoleplay: string;
  onOpen: (code: string) => void;
  onShowAll: () => void;
}> = ({ catalog, forRoleplay, onOpen, onShowAll }) => {
  const t = en.roleplayLab.ingredients;
  const [status, setStatus] = useState<RoleplayLabIngredientStatus | "">("");
  const shown = catalog.ingredients.filter(
    i =>
      (!status || i.status === status) &&
      // A roleplay is built from what it pins; the Lab's own ingredients come with every roleplay.
      (!forRoleplay || i.usedBy.some(user => user.code === forRoleplay && user.pinned)),
  );
  const groups = catalog.groups
    .map(group => ({ group, items: shown.filter(i => i.group === group.key) }))
    .filter(({ items }) => items.length > 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1 max-w-[80ch]">
        <p className="text-sm text-typography-700">{t.intro}</p>
        <p className="text-xs text-typography-500">{t.statusLegend}</p>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-56">
          <Select
            id="roleplay-lab-ingredients-status"
            labelText={t.showFilter}
            value={status}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
              setStatus(event.target.value as RoleplayLabIngredientStatus | "")
            }
          >
            <SelectItem value="" text={t.allStatuses} />
            {STATUSES.map(s => (
              <SelectItem key={s} value={s} text={t.onlyStatus(t.status[s])} />
            ))}
          </Select>
        </div>
        {forRoleplay && (
          <p className="flex items-center gap-2 text-sm text-typography-700">
            {t.forRoleplay(forRoleplay)}
            <Button kind="ghost" size="sm" onClick={onShowAll}>
              {t.showAll}
            </Button>
          </p>
        )}
      </div>
      {catalog.ingredients.length === 0 ? (
        <p className="text-sm text-typography-500">{t.empty}</p>
      ) : groups.length === 0 ? (
        <p className="text-sm text-typography-500">{t.noMatch}</p>
      ) : (
        groups.map(({ group, items }) => (
          <section key={group.key} aria-label={group.title} className="flex flex-col gap-2">
            <div>
              <h2 className="text-base text-typography-900 font-secondary">{group.title}</h2>
              <p className="text-xs text-typography-500">{group.summary}</p>
            </div>
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {items.map(ingredient => (
                <li key={ingredient.code}>
                  <IngredientCard ingredient={ingredient} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
};

const IngredientCard: React.FC<{
  ingredient: RoleplayLabIngredient;
  onOpen: (code: string) => void;
}> = ({ ingredient, onOpen }) => {
  const t = en.roleplayLab.ingredients;
  return (
    <div className="h-full rounded-ds-control border border-ds-line-strong hover:border-ds-accent">
      <RowButton
        aria-label={t.open(ingredient.code, ingredient.name)}
        onClick={() => onOpen(ingredient.code)}
      >
        <span className="flex h-full w-full flex-col gap-2 self-stretch">
          <span className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-typography-500">{ingredient.code}</span>
            <StatusTag status={ingredient.status} />
          </span>
          <span className="text-sm text-typography-900">{ingredient.name}</span>
          <span className="text-xs text-typography-600">{ingredient.summary}</span>
          <span className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-xs text-typography-500">
            {ingredient.usedBy.length > 0 ? t.usedByCount(ingredient.usedBy.length) : null}
            {ingredient.review && ingredient.status !== "ready" ? (
              <span className="text-amber-700">{t.review}</span>
            ) : null}
          </span>
        </span>
      </RowButton>
    </div>
  );
};

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex flex-col gap-1">
    <dt className="text-xs text-typography-500">{label}</dt>
    <dd className="text-sm text-typography-900">{children}</dd>
  </div>
);

/** One ingredient: its doc, and the facts beside it. */
const IngredientPage: React.FC<{ ingredient: RoleplayLabIngredient }> = ({ ingredient }) => {
  const t = en.roleplayLab.ingredients;
  return (
    <article aria-label={ingredient.name} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg text-typography-900 font-secondary">{ingredient.name}</h2>
          <CopyRef value={ingredient.code} help={t.codeHelp(ingredient.code)} />
          <StatusTag status={ingredient.status} />
        </div>
        <p className="text-sm text-typography-700 max-w-[80ch]">{ingredient.summary}</p>
      </div>
      {ingredient.review && (
        <p className="max-w-[80ch] rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {t.reviewBy(ingredient.review)}
        </p>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,80ch)_280px]">
        <div className="max-w-[80ch] text-sm text-typography-800">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={sharedMarkdownComponents}>
            {ingredient.doc}
          </ReactMarkdown>
        </div>
        <dl className="flex flex-col gap-4 self-start rounded-lg border border-border-light p-4">
          <Fact label={t.version}>{ingredient.version ?? t.notBuilt}</Fact>
          <Fact label={t.usedBy}>
            {ingredient.usedBy.length === 0 ? (
              <span className="text-typography-500">{t.usedByNone}</span>
            ) : (
              <ul className="flex flex-col gap-1">
                {ingredient.usedBy.map(user => (
                  <li key={user.code}>
                    <span className="font-mono text-xs">{user.code}</span> {user.title}
                    {user.pinned && (
                      <span className="text-typography-500"> · {t.pinned(user.pinned)}</span>
                    )}
                    {user.problem && (
                      <span className="block text-xs text-destructive-700">{user.problem}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <span className="block pt-1 text-xs text-typography-500">
              {t.scope[ingredient.scope]}
            </span>
          </Fact>
          {ingredient.source.length > 0 && (
            <Fact label={t.source}>
              <ul className="flex flex-col gap-1">
                {ingredient.source.map(path => (
                  <li key={path} className="break-all font-mono text-xs text-typography-700">
                    {path}
                  </li>
                ))}
              </ul>
            </Fact>
          )}
        </dl>
      </div>
    </article>
  );
};

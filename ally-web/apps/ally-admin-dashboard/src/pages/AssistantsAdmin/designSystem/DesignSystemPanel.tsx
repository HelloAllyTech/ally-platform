import React, { useEffect, useRef, useState } from "react";

import "@components/v2";

import { DESIGN_SYSTEM_COPY as C } from "./copy";
import { COMPONENTS } from "./registry";
import {
  COLOUR_TOKENS,
  GOOD_BOTS_LOOK,
  SHAPE_TOKENS,
  TYPE_ROLES,
  TYPE_TOKENS,
  type TokenDef,
} from "./tokens";

import type { ComponentEntry } from "./types";

import "./designSystem.css";

export const PrinciplesPanel: React.FC = () => (
  <div className={`${GOOD_BOTS_LOOK} ds-stage`} data-testid="ds-rules">
    <ol className="ds-list">
      {C.principles.map(p => (
        <li key={p.title} className="ds-item">
          <h3>{p.title}</h3>
          <p className="ds-meta">{p.body}</p>
        </li>
      ))}
    </ol>
    <h2 className="ds-group">{C.enforcement.title}</h2>
    <ul className="ds-list">
      {C.enforcement.items.map(i => (
        <li key={i} className="ds-meta">
          {i}
        </li>
      ))}
    </ul>
  </div>
);

/** Reads each token's computed value from the shown look, so the page can't drift from the CSS. */
const useComputed = (names: string[], deps: unknown[]) => {
  const ref = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    setValues(Object.fromEntries(names.map(n => [n, cs.getPropertyValue(n).trim()])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { ref, values };
};

const TokenTable: React.FC<{
  title: string;
  tokens: TokenDef[];
  values: Record<string, string>;
  preview: (name: string, value: string) => React.ReactNode;
}> = ({ title, tokens, values, preview }) => (
  <>
    <h2 className="ds-group">{title}</h2>
    <table className="ds-table">
      <thead>
        <tr>
          <th>{C.tokenColumns.token}</th>
          <th>{C.tokenColumns.value}</th>
          <th>{C.tokenColumns.use}</th>
        </tr>
      </thead>
      <tbody>
        {tokens.map(t => (
          <tr key={t.name}>
            <td>
              <code className="ds-code">{t.name}</code>
            </td>
            <td>
              {preview(t.name, values[t.name] ?? "")}
              {values[t.name]}
            </td>
            <td>{t.use}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </>
);

/** The first family of a font stack, without its quotes: "Newsreader", Georgia, serif → Newsreader. */
const firstFamily = (stack: string) => (stack.split(",")[0] ?? "").replace(/["']/g, "").trim();

/** The typeface, drawn in the token itself, so it shows whatever tokens.css names today. */
const TypefaceSpecimen: React.FC<{ stack: string }> = ({ stack }) => (
  <section className="ds-item ds-type" data-testid="ds-typeface">
    <p className="ds-meta">{C.typeface.lead}</p>
    <p className="ds-type__name" data-testid="ds-typeface-name">
      {firstFamily(stack)}
    </p>
    <p className="ds-type__sample">{C.typeface.sample}</p>
    <p className="ds-type__sample ds-type__sample--italic">{C.typeface.sample}</p>
    <p className="ds-meta">{C.typeface.figures}</p>
    <p className="ds-meta">
      {C.typeface.stack}: <code>{stack}</code>
    </p>
  </section>
);

/** Each type role, drawn with its own class; the size and weight are read from what it renders. */
const TypeRoles: React.FC = () => {
  const ref = useRef<HTMLTableSectionElement>(null);
  const [now, setNow] = useState<Record<string, string>>({});
  useEffect(() => {
    const rows = ref.current?.querySelectorAll<HTMLElement>("[data-role]") ?? [];
    setNow(
      Object.fromEntries(
        [...rows].map(el => {
          const cs = getComputedStyle(el);
          return [el.dataset.role ?? "", `${cs.fontSize} · ${cs.fontWeight}`];
        }),
      ),
    );
  }, []);
  return (
    <>
      <h2 className="ds-group">{C.roles.title}</h2>
      <table className="ds-table" data-testid="ds-roles">
        <thead>
          <tr>
            <th>{C.roles.columns.role}</th>
            <th>{C.roles.columns.sample}</th>
            <th>{C.roles.columns.now}</th>
            <th>{C.roles.columns.use}</th>
          </tr>
        </thead>
        <tbody ref={ref}>
          {TYPE_ROLES.map(r => (
            <tr key={r.cls}>
              <td>
                <code className="ds-code">{`.${r.cls}`}</code>
              </td>
              <td>
                <span className={r.cls} data-role={r.cls}>
                  {C.roles.sample}
                </span>
              </td>
              <td>{now[r.cls]}</td>
              <td>{r.use}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
};

export const TokensPanel: React.FC = () => {
  const all = [...COLOUR_TOKENS, ...SHAPE_TOKENS, ...TYPE_TOKENS].map(t => t.name);
  const { ref, values } = useComputed(all, []);
  return (
    <div>
      <div ref={ref} className={`${GOOD_BOTS_LOOK} ds-stage`} data-testid="ds-tokens">
        <TokenTable
          title="Colour"
          tokens={COLOUR_TOKENS}
          values={values}
          preview={n => (
            <span className="ds-swatch" style={{ background: `var(${n})` }} aria-hidden="true" />
          )}
        />
        <TokenTable
          title="Shape"
          tokens={SHAPE_TOKENS}
          values={values}
          preview={n =>
            n.includes("radius") ? (
              <span
                className="ds-radius"
                style={{ borderRadius: `var(${n})` }}
                aria-hidden="true"
              />
            ) : (
              <span className="ds-radius" style={{ boxShadow: `var(${n})` }} aria-hidden="true" />
            )
          }
        />
        <h2 className="ds-group">{C.typeface.title}</h2>
        <TypefaceSpecimen stack={values["--ally-font-serif"] ?? ""} />
        <TokenTable
          title="Type tokens"
          tokens={TYPE_TOKENS}
          values={values}
          preview={n => (
            <span style={{ fontFamily: `var(${n})` }} aria-hidden="true">
              Aa{" "}
            </span>
          )}
        />
        <TypeRoles />
      </div>
    </div>
  );
};

const GROUP_ORDER = [
  "Actions",
  "Choices",
  "Fields",
  "Status & feedback",
  "Content",
  "Composites",
  "Carbon & Tailwind",
  "Home blocks",
  "Lists, panels & help",
  "Visitor page",
  "Screen parts",
] as const;

/** A shared (non-v2) entry's id on the page: its source module and name, since names repeat. */
const itemId = (entry: ComponentEntry) =>
  entry.file
    ? `ds-shared-${entry.file.replace(/[^A-Za-z0-9]+/g, "-")}-${entry.name}`
    : `ds-${entry.name}`;

const Item: React.FC<{ entry: ComponentEntry }> = ({ entry }) => {
  const Sample = entry.sample;
  return (
    <article className="ds-item" data-testid={itemId(entry)}>
      <h3>{entry.name}</h3>
      <p className="ds-meta">{entry.does}</p>
      <p className="ds-meta">
        {C.from}: <code>{`import { ${entry.name} } from "${entry.from}"`}</code>
      </p>
      {entry.rule && <p className="ds-rule">{entry.rule}</p>}
      <div className="ds-sample">
        {Sample ? (
          <Sample />
        ) : (
          <p className="ds-meta">
            {C.usedIn}: {entry.usedIn}
          </p>
        )}
      </div>
    </article>
  );
};

export const ComponentsPanel: React.FC = () => {
  const live = COMPONENTS.filter(c => c.sample).length;
  return (
    <div>
      <p className="ds-note">
        {COMPONENTS.length} {C.coverage} {live}.
      </p>
      <div className={`${GOOD_BOTS_LOOK} ds-stage`} data-testid="ds-components">
        {GROUP_ORDER.map(group => (
          <section key={group}>
            <h2 className="ds-group">{group}</h2>
            {C.groupNotes[group as keyof typeof C.groupNotes] && (
              <p className="ds-meta">{C.groupNotes[group as keyof typeof C.groupNotes]}</p>
            )}
            <div className="ds-grid">
              {COMPONENTS.filter(c => c.group === group).map(c => (
                <Item key={itemId(c)} entry={c} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};

/* eslint-disable no-undef, no-console -- Node build script */
/**
 * Builds every artefact from `tokens/tokens.json`, the single source of truth for the Ally design
 * system: `src/generated/tokens.css`, `src/generated/tailwind-preset.cjs` and
 * `src/generated/tokens.ts`. Run `npm run tokens:build` after changing tokens.json. A test fails if
 * the generated files are out of date, so the source and its output cannot drift.
 *
 * Every CSS variable is prefixed `--ds-` so it can sit beside the old design systems while screens
 * migrate. Dark values apply under `html.dark` (the app's class) or `[data-theme="dark"]`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "../src/generated");
const HEADER = "GENERATED from tokens/tokens.json by tokens/build.mjs. Do not edit by hand.";

/** A colour or shadow value for one theme, resolving `{other-token}` aliases. */
const themed = (value, theme) => {
  const raw = typeof value === "string" ? value : (value[theme] ?? value.light);
  return raw.replace(/^\{([^}]+)\}$/, (_, name) => `var(--ds-${name})`);
};

const group = list => list.tokens ?? [];

export const readTokens = () => JSON.parse(readFileSync(join(HERE, "tokens.json"), "utf8"));

export const buildCss = t => {
  const colour = theme =>
    [...group(t.color), ...group(t.shadow)]
      .map(x => `  --ds-${x.name}: ${themed(x.value, theme)};`)
      .join("\n");
  // A look re-skins the whole library under one attribute: `data-look="<name>"` on a screen's
  // root. Light values apply by default; the dark values apply under the dark theme, the same
  // switches as the base tokens (and, like them, never on paper).
  const looks = (t.looks ?? [])
    .map(look => {
      const vars = theme =>
        [
          ...look.tokens.map(x => `  --ds-${x.name}: ${themed(x.value, theme)};`),
          ...(theme === "light"
            ? [
                ...Object.entries(look.fonts ?? {}).map(([k, v]) => `  --ds-font-${k}: ${v};`),
                ...Object.entries(look.vars ?? {}).map(([k, v]) => `  --ds-${k}: ${v};`),
              ]
            : []),
        ].join("\n");
      const sel = `[data-look="${look.name}"]`;
      // `alias`: other selectors that wear the look too (the old Good Bots roots, until every root
      // carries the attribute). Each rule is repeated for them.
      const sels = [sel, ...(look.alias ?? [])];
      const compact = Object.keys(look.vars ?? {}).length > 0;
      const light = sels
        .flatMap(x => [x, ...(compact ? [`${x}[data-density="compact"]`] : [])])
        .join(",\n");
      const dark = sels
        .flatMap(x => [`html.dark ${x}`, `[data-theme="dark"] ${x}`, `${x}[data-theme="dark"]`])
        .join(",\n  ");
      const css =
        (look.css ?? "") +
        (look.alias ?? []).map(a => (look.css ?? "").replaceAll(sel, a)).join("");
      return `/* Look "${look.name}": ${look.note} */
${light} {
${vars("light")}
}

@media not print {
  ${dark} {
${vars("dark").replace(/^/gm, "  ")}
  }
}
${css}`;
    })
    .join("\n");
  // A visitor-facing page in its owner's brand: the library's colours are re-pointed at a few
  // `--brand-*` inputs, which the page sets inline. Declared after the dark theme so the brand wins.
  const brand = t.brand
    ? (() => {
        const b = t.brand;
        const inputs = o => Object.entries(o).map(([k, v]) => `  --${k}: ${v};`);
        const darkInputs = inputs(b.inputs.dark).join("\n");
        return `/* Brand override: ${b.note} */
[data-brand] {
${inputs(b.inputs.light).join("\n")}
  --brand-accent-soft: color-mix(in srgb, var(--brand-accent) 8%, transparent);
  --ds-paper: var(--brand-bg);
  --ds-surface: var(--brand-surface);
  --ds-sunken: color-mix(in srgb, var(--brand-ink) 6%, var(--brand-surface));
  --ds-line: var(--brand-line);
  --ds-line-strong: color-mix(in srgb, var(--brand-ink) 16%, var(--brand-surface));
  --ds-ink: var(--brand-ink);
  --ds-ink-2: var(--brand-ink);
  --ds-muted: var(--brand-muted);
  --ds-accent: var(--brand-accent);
  --ds-accent-hover: color-mix(in srgb, var(--brand-accent) 85%, var(--brand-ink));
  --ds-accent-text: var(--brand-accent);
  --ds-accent-text-hover: color-mix(in srgb, var(--brand-accent) 85%, var(--brand-ink));
  --ds-accent-soft: var(--brand-accent-soft);
  --ds-on-accent: var(--brand-on-accent);
  --ds-danger: ${b.danger};
  --ds-on-danger: #ffffff;
}

@media not print {
  [data-brand][data-theme="dark"] {
${darkInputs.replace(/^/gm, "  ")}
    color-scheme: dark;
  }
}

@media screen and (prefers-color-scheme: dark) {
  [data-brand][data-theme="auto"] {
${darkInputs.replace(/^/gm, "  ")}
    color-scheme: dark;
  }
}
`;
      })()
    : "";
  const flat = list => group(list).map(x => `  --ds-${x.name}: ${x.value};`);
  const flatAll = [t.spacing, t.radius, t.size, t.duration, t.easing].flatMap(flat).join("\n");
  const families = Object.entries(t.type.families)
    .map(([k, v]) => `  --ds-font-${k}: ${v};`)
    .join("\n");
  // The font size of every type step as a variable (`--ds-text-body`, `--ds-text-caption`, ...), for
  // CSS that cannot take a `.ds-type-*` class (a pseudo-element, a markdown tag, a shared class).
  // These are the scale's own sizes, listed from the same tokens: there is no other size.
  const texts = t.type.groups
    .flatMap(g => g.styles)
    .map(s => `  --ds-text-${s.name}: ${s.fontSize};`)
    .join("\n");
  const reduced = group(t.duration)
    .map(x => `    --ds-${x.name}: 0.01ms;`)
    .join("\n");
  const styles = t.type.groups
    .flatMap(g => g.styles.map(s => ({ ...s, family: s.family ?? g.family })))
    .map(
      s =>
        `.ds-type-${s.name} {\n  font-family: var(--ds-font-${s.family});\n  font-size: ${s.fontSize};\n  line-height: ${s.lineHeight};\n  font-weight: ${s.fontWeight};\n}`,
    )
    .join("\n");
  return `/* ${HEADER} */
:root,
[data-theme="light"] {
${colour("light")}
}

/* Not on paper: a saved dark choice prints with the light values, so the page is dark text on a
   white ground instead of light text on a dark one. */
@media not print {
  html.dark,
  [data-theme="dark"] {
${colour("dark").replace(/^/gm, "  ")}
  }
}

${looks}
${brand}
:root {
${flatAll}
${families}
${texts}
  --ds-control-height: var(--ds-control-comfortable);
}

/* Compact density for dense admin tables and forms. */
[data-density="compact"] {
  --ds-control-height: var(--ds-control-compact);
}

/* Phones always get 44px touch targets, in either density. */
@media (max-width: 767px) {
  :root,
  [data-density="compact"] {
    --ds-control-height: var(--ds-touch-target);
  }
}

/* One switch for all motion: every duration collapses when the user asks for reduced motion. */
@media (prefers-reduced-motion: reduce) {
  :root {
${reduced}
  }
}

${styles}
`;
};

const pxName = n => n.replace(/^(space|radius|control|motion|ease)-/, "");

export const buildPreset = t => {
  const colors = Object.fromEntries(group(t.color).map(x => [x.name, `var(--ds-${x.name})`]));
  const preset = {
    theme: {
      extend: {
        colors: { ds: colors },
        borderRadius: Object.fromEntries(
          group(t.radius).map(x => [`ds-${pxName(x.name)}`, `var(--ds-${x.name})`]),
        ),
        boxShadow: Object.fromEntries(
          group(t.shadow).map(x => [`ds-${x.name.replace(/^shadow-/, "")}`, `var(--ds-${x.name})`]),
        ),
        spacing: Object.fromEntries(
          group(t.spacing).map(x => [`ds-${pxName(x.name)}`, `var(--ds-${x.name})`]),
        ),
        fontFamily: Object.fromEntries(
          Object.keys(t.type.families).map(k => [`ds-${k}`, [`var(--ds-font-${k})`]]),
        ),
        fontSize: Object.fromEntries(
          t.type.groups.flatMap(g =>
            g.styles.map(s => [
              `ds-${s.name}`,
              [s.fontSize, { lineHeight: s.lineHeight, fontWeight: String(s.fontWeight) }],
            ]),
          ),
        ),
        keyframes: {
          "ds-breathe": {
            "0%, 100%": { transform: "scale(1)", boxShadow: "0 0 0 0 var(--ds-accent-soft)" },
            "50%": { transform: "scale(1.07)", boxShadow: "0 0 18px 4px var(--ds-accent-soft)" },
          },
        },
        animation: {
          "ds-breathe": "ds-breathe 3.2s ease-in-out infinite",
          "ds-breathe-fast": "ds-breathe 1.4s ease-in-out infinite",
        },
        height: { "ds-control": "var(--ds-control-height)" },
        minHeight: { "ds-control": "var(--ds-control-height)" },
        width: { "ds-control": "var(--ds-control-height)" },
        minWidth: { "ds-control": "var(--ds-control-height)" },
        transitionDuration: Object.fromEntries(
          group(t.duration).map(x => [`ds-${pxName(x.name)}`, `var(--ds-${x.name})`]),
        ),
        transitionTimingFunction: Object.fromEntries(
          group(t.easing).map(x => [`ds-${pxName(x.name)}`, `var(--ds-${x.name})`]),
        ),
      },
    },
  };
  return `/* ${HEADER} */\nmodule.exports = ${JSON.stringify(preset, null, 2)};\n`;
};

export const buildTypes = t => {
  const names = list => JSON.stringify(group(list).map(x => x.name));
  return `/* ${HEADER} */
export const colorTokens = ${names(t.color)} as const;
export const spacingTokens = ${names(t.spacing)} as const;
export const radiusTokens = ${names(t.radius)} as const;
export const durationTokens = ${names(t.duration)} as const;
export const easingTokens = ${names(t.easing)} as const;
export type ColorToken = (typeof colorTokens)[number];
`;
};

export const generate = () => {
  const t = readTokens();
  return {
    "tokens.css": buildCss(t),
    "tailwind-preset.cjs": buildPreset(t),
    "tokens.ts": buildTypes(t),
  };
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const [file, content] of Object.entries(generate())) {
    writeFileSync(join(OUT, file), content);
    console.log(`wrote src/generated/${file}`);
  }
}

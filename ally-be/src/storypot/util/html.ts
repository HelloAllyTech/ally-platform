/**
 * Small, dependency-free reading of a web page: its title, its words, its links, and hints
 * about colours and logo. The page is only ever treated as text. Nothing in it is run, and
 * nothing in it is an instruction (rule 4).
 */
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const value =
        code[1].toLowerCase() === 'x'
          ? parseInt(code.slice(2), 16)
          : parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value < 0x10ffff
        ? String.fromCodePoint(value)
        : ' ';
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

function attr(tag: string, name: string): string | null {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'),
  );
  if (!match) return null;
  return decodeEntities(match[2] ?? match[3] ?? match[4] ?? '').trim();
}

export function pageTitle(html: string): string {
  // The page's own title first: it names the page. The sharing title often names only the site.
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const own = decodeEntities(title?.[1] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (own) return own.slice(0, 160);
  const og = html.match(/<meta[^>]+property\s*=\s*["']og:title["'][^>]*>/i);
  return ((og ? attr(og[0], 'content') : null) ?? '').slice(0, 160);
}

export function siteName(html: string): string | null {
  const og = html.match(/<meta[^>]+property\s*=\s*["']og:site_name["'][^>]*>/i);
  return (og ? attr(og[0], 'content') : null) || null;
}

/** The words a visitor would read, without menus, scripts or styling. */
export function pageText(html: string, maxChars: number): string {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(
      /<(script|style|noscript|svg|template|iframe|nav|footer|form|header)\b[\s\S]*?<\/\1>/gi,
      ' ',
    )
    .replace(
      /<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)\b[^>]*>/gi,
      '\n',
    )
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(body)
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxChars);
}

/** Links to other pages on the same site, without fragments, in the order they appear. */
export function sameSiteLinks(html: string, base: URL): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attr(match[0], 'href');
    if (!href || /^(mailto:|tel:|javascript:|#)/i.test(href)) continue;
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (url.hostname !== base.hostname) continue;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    if (
      /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3|docx?|xlsx?|pptx?)$/i.test(
        url.pathname,
      )
    ) {
      continue;
    }
    url.hash = '';
    const key = url.toString().replace(/\/$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(url.toString());
  }
  return out;
}

function normalizeHex(hex: string): string | null {
  let value = hex.replace('#', '').toLowerCase();
  if (value.length === 3)
    value = value
      .split('')
      .map((c) => c + c)
      .join('');
  if (value.length === 8) value = value.slice(0, 6);
  return /^[0-9a-f]{6}$/.test(value) ? `#${value}` : null;
}

function isNearGrey(hex: string): boolean {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return Math.max(r, g, b) - Math.min(r, g, b) < 28;
}

/** Addresses of the page's linked stylesheets, in order. */
export function stylesheetUrls(html: string, base: URL): string[] {
  const out: string[] = [];
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attr(match[0], 'rel') ?? '').toLowerCase();
    if (!rel.split(/\s+/).includes('stylesheet')) continue;
    const href = attr(match[0], 'href');
    if (!href) continue;
    try {
      const url = new URL(href, base);
      if (url.protocol === 'http:' || url.protocol === 'https:')
        out.push(url.toString());
    } catch {
      continue;
    }
  }
  return out;
}

/**
 * Up to four colours the page seems to be built around: its theme colour, then its most-used
 * ones. `extraCss` is the text of its linked stylesheets, when they were read.
 */
export function pageColors(html: string, extraCss = ''): string[] {
  const picked: string[] = [];
  const add = (hex: string | null) => {
    if (hex && !isNearGrey(hex) && !picked.includes(hex)) picked.push(hex);
  };
  const theme = html.match(/<meta[^>]+name\s*=\s*["']theme-color["'][^>]*>/i);
  if (theme) add(normalizeHex(attr(theme[0], 'content') ?? ''));

  const counts = new Map<string, number>();
  const styles = [
    ...[...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(
      (m) => m[1],
    ),
    ...[...html.matchAll(/\bstyle\s*=\s*"([^"]*)"/gi)].map((m) => m[1]),
    extraCss,
  ].join('\n');
  for (const match of styles.matchAll(/#[0-9a-f]{3,8}\b/gi)) {
    const hex = normalizeHex(match[0]);
    if (hex && !isNearGrey(hex)) counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .forEach(([hex]) => add(hex));
  return picked.slice(0, 4);
}

/** The address of the site's logo or icon, when the page names one. Never SVG. */
export function pageLogoUrl(html: string, base: URL): string | null {
  const candidates: string[] = [];
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attr(match[0], 'rel') ?? '').toLowerCase();
    if (rel.includes('apple-touch-icon') || rel.split(/\s+/).includes('icon')) {
      const href = attr(match[0], 'href');
      if (href) candidates.push(href);
    }
  }
  const og = html.match(/<meta[^>]+property\s*=\s*["']og:image["'][^>]*>/i);
  const ogImage = og ? attr(og[0], 'content') : null;
  if (ogImage) candidates.push(ogImage);
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate, base);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      if (/\.svg$/i.test(url.pathname)) continue;
      return url.toString();
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * A small robots.txt reader: the rules for our own name, else for everyone.
 * Returns a function that says whether a path may be read.
 */
export function robotsAllows(
  robotsTxt: string,
  agent: string,
): (path: string) => boolean {
  type Group = { agents: string[]; rules: { allow: boolean; path: string }[] };
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.split('#')[0].trim();
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((field === 'allow' || field === 'disallow') && current) {
      lastWasAgent = false;
      if (value || field === 'allow') {
        current.rules.push({ allow: field === 'allow', path: value });
      }
    } else {
      lastWasAgent = false;
    }
  }
  const name = agent.toLowerCase();
  const group =
    groups.find((g) => g.agents.some((a) => a !== '*' && name.includes(a))) ??
    groups.find((g) => g.agents.includes('*'));
  if (!group) return () => true;

  const toRegex = (pattern: string) =>
    new RegExp(
      '^' +
        pattern
          .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
          .replace(/\*/g, '.*')
          .replace(/\\\$$/, '$'),
    );
  const rules = group.rules
    .filter((rule) => rule.path)
    .map((rule) => ({ ...rule, regex: toRegex(rule.path) }));
  return (path: string) => {
    let best: { allow: boolean; length: number } | null = null;
    for (const rule of rules) {
      if (!rule.regex.test(path)) continue;
      // The longest matching rule wins; on a tie, allow wins.
      if (
        !best ||
        rule.path.length > best.length ||
        (rule.path.length === best.length && rule.allow)
      ) {
        best = { allow: rule.allow, length: rule.path.length };
      }
    }
    return best ? best.allow : true;
  };
}

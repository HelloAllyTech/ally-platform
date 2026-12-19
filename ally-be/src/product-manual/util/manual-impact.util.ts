import { MANUAL_SURFACE_FOLDERS } from '../constants/manual-agent.constants';

/** A glob to a RegExp: `**` any depth, `*` within a folder, `?` one character. */
export function globToRegExp(glob: string): RegExp {
  let out = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        out += '.*';
        i += 1;
        if (glob[i + 1] === '/') i += 1;
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

/** An anchor with no glob character is a folder or file prefix; otherwise a glob. */
export function anchorMatches(anchor: string, path: string): boolean {
  const a = anchor.trim().replace(/^\/+/, '');
  if (!a) return false;
  if (/[*?]/.test(a)) return globToRegExp(a).test(path);
  return path === a || path.startsWith(a.endsWith('/') ? a : `${a}/`);
}

/** The anchors that count for a page: its own, or else the folders of its surfaces. */
export function effectiveAnchors(page: {
  codeAnchors?: string[] | null;
  surfaces?: string[] | null;
}): string[] {
  if (page.codeAnchors?.length) return page.codeAnchors;
  return (page.surfaces ?? [])
    .map((s) => MANUAL_SURFACE_FOLDERS[s])
    .filter((f): f is string => Boolean(f));
}

const NOISE = [
  /(^|\/)(test|tests|__tests__|__mocks__|e2e|fixtures|stories)\//,
  /\.(spec|test|stories)\.[a-z]+$/,
  /(^|\/)_test\.dart$|_test\.dart$/,
  /\.(md|lock|json|yml|yaml|snap|svg|png|jpg|ico)$/,
  /(^|\/)migrations\//,
  /^(\.github|docs|infra|scripts)\//,
  /(^|\/)package-lock\.json$/,
];

const USER_FACING = [
  /^ally-be\/src\/.*\.(controller|gateway)\.ts$/,
  /^ally-be\/src\/.*(feature-toggle|toggle)[^/]*\.constants\.ts$/,
  /^ally-web\/(apps|libs)\/[^/]+\/src\/.*\.(tsx|ts)$/,
  /^ally-mobile[^/]*\/lib\/.*\.dart$/,
  /^ally-ai(-learn)?\/app\/.*\.(py|txt)$/,
];

/** Could this file change what a person sees or can do? A cheap path rule, not a judgement. */
export function isUserFacingPath(path: string): boolean {
  if (NOISE.some((r) => r.test(path))) return false;
  return USER_FACING.some((r) => r.test(path));
}

export interface ImpactPage {
  slug: string;
  codeAnchors?: string[] | null;
  surfaces?: string[] | null;
}

export interface Impact {
  /** Pages with an anchor matching at least one changed file. */
  affected: string[];
  /** User-facing changed files that no page's anchors cover. */
  gaps: string[];
}

export function mapImpact(files: string[], pages: ImpactPage[]): Impact {
  const anchored = pages.map((p) => ({
    slug: p.slug,
    anchors: effectiveAnchors(p),
  }));
  const affected = new Set<string>();
  const gaps: string[] = [];
  for (const file of files) {
    let covered = false;
    for (const page of anchored) {
      if (page.anchors.some((a) => anchorMatches(a, file))) {
        affected.add(page.slug);
        covered = true;
      }
    }
    if (!covered && isUserFacingPath(file)) gaps.push(file);
  }
  return { affected: [...affected].sort(), gaps };
}

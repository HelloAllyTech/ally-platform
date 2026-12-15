import { Injectable } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { LoggerService } from 'src/logger/logger.service';
import {
  ALLY_MCP_ADMIN_CHANGE_METHODS,
  ALLY_MCP_ADMIN_READ_METHODS,
  AllyMcpAdminMethod,
  allyMcpAdminDenial,
} from '../constants/ally-mcp-admin.constants';

type DocumentFactory = () => OpenAPIObject;

let documentFactory: DocumentFactory | null = null;

/**
 * Hand the API catalog the Swagger document factory `main.ts` already builds for `/api-docs`.
 * The catalog builds its index from it once, on the first admin-tool call that needs it.
 */
export function registerAllyMcpApiDocument(factory: DocumentFactory): void {
  documentFactory = factory;
}

const METHODS: readonly AllyMcpAdminMethod[] = [
  ...ALLY_MCP_ADMIN_READ_METHODS,
  ...ALLY_MCP_ADMIN_CHANGE_METHODS,
];

/** One action of the Ally API, as the admin tools see it. */
export interface AllyApiAction {
  method: AllyMcpAdminMethod;
  /** Without the `/api` prefix, e.g. `/v1/users/{id}`. */
  path: string;
  summary: string;
  description: string;
  area: string;
  /** Why the admin tools can't reach it; null when they can. */
  denied: string | null;
  /** The raw OpenAPI operation, for describe. */
  operation: Record<string, any>;
  /** Literal (non-parameter) segments: the more, the better a match. */
  literalSegments: number;
  matcher: RegExp;
  /** Lower-cased text the search scores against. */
  haystack: string;
}

export interface AllyApiMatch {
  action: AllyApiAction;
  /** The concrete path, without `/api`, as it will be called. */
  path: string;
}

/** The characters one segment of a concrete path may hold (`%` for percent-encoding). */
const SAFE_SEGMENT = /^[A-Za-z0-9._~:@!$'()*+,;=%-]+$/;

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const stripApiPrefix = (path: string) =>
  path.replace(/^\/api(?=\/)/, '') || '/';

const words = (value: string): string[] =>
  value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1);

/**
 * Every action in the Ally API's Swagger document, indexed for the Ally MCP's admin tools: search
 * by words, describe one, and match a concrete path (`/v1/users/42`) to the action it calls
 * (`/v1/users/{id}`). Only documented actions exist here, so a route left out of the API docs is
 * out of the admin tools' reach too. Built once per process: the API doesn't change while running.
 */
@Injectable()
export class AllyMcpApiCatalogService {
  private readonly logger = LoggerService.getInstance(
    AllyMcpApiCatalogService.name,
  );
  private index: {
    actions: AllyApiAction[];
    schemas: Record<string, any>;
  } | null = null;

  /** For tests: use this document instead of the registered factory. */
  useDocument(document: OpenAPIObject): void {
    this.index = this.build(document);
  }

  /** Whether the catalog can be built on this server. */
  get available(): boolean {
    return !!this.index || !!documentFactory;
  }

  actions(): AllyApiAction[] {
    return this.load()?.actions ?? [];
  }

  /** A component schema by name, for resolving `$ref`s. */
  schema(name: string): Record<string, any> | undefined {
    return this.load()?.schemas[name];
  }

  /** Reachable actions that best match the words, best first. */
  search(
    query: string,
    options: { methods?: readonly string[]; area?: string; limit: number },
  ): AllyApiAction[] {
    const terms = words(query);
    const area = options.area?.trim().toLowerCase();
    const scored: { action: AllyApiAction; score: number }[] = [];
    for (const action of this.actions()) {
      if (action.denied) continue;
      if (options.methods && !options.methods.includes(action.method)) continue;
      if (area && !action.area.toLowerCase().includes(area)) continue;
      let score = 0;
      for (const term of terms) {
        if (!action.haystack.includes(term)) continue;
        score += 1;
        if (action.path.toLowerCase().includes(term)) score += 2;
        if (action.summary.toLowerCase().includes(term)) score += 2;
        if (action.area.toLowerCase().includes(term)) score += 1;
      }
      if (terms.length && score === 0) continue;
      scored.push({ action, score });
    }
    return scored
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.action.path.localeCompare(b.action.path) ||
          METHODS.indexOf(a.action.method) - METHODS.indexOf(b.action.method),
      )
      .slice(0, options.limit)
      .map((item) => item.action);
  }

  /** Every area (Swagger tag) with how many reachable actions it has. */
  areas(): { area: string; actions: number }[] {
    const counts = new Map<string, number>();
    for (const action of this.actions()) {
      if (action.denied) continue;
      counts.set(action.area, (counts.get(action.area) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([area, actions]) => ({ area, actions }))
      .sort((a, b) => a.area.localeCompare(b.area));
  }

  /**
   * The action a method and path call, and the path cleaned up; or a sentence saying what is wrong
   * with the path. Accepts a template (`/v1/users/{id}`) or a concrete path (`/v1/users/42`),
   * with or without `/api`. The most specific action wins (`/v1/users/me` over `/v1/users/{id}`).
   */
  match(method: string, rawPath: string): AllyApiMatch | string {
    const path = AllyMcpApiCatalogService.cleanPath(rawPath);
    if (typeof path !== 'string') return path.error;
    const upper = method.toUpperCase();
    const candidates = this.actions().filter((a) => a.method === upper);
    const exact = candidates.find((a) => a.path === path);
    if (exact) return { action: exact, path };
    const found = candidates
      .filter((a) => a.matcher.test(path))
      .sort((a, b) => b.literalSegments - a.literalSegments)[0];
    if (found) return { action: found, path };
    const otherMethods = this.actions()
      .filter((a) => a.path === path || a.matcher.test(path))
      .map((a) => a.method);
    return otherMethods.length
      ? `${upper} ${path} is not an action. That path takes: ${[...new Set(otherMethods)].join(', ')}.`
      : `No action matches ${upper} ${path}. Use find_admin_actions to look one up.`;
  }

  /**
   * A path as the admin tools accept it: one leading slash, no `/api`, no query string, no empty,
   * `.` or `..` segments, no encoded slashes, and nothing but URL-safe characters.
   */
  static cleanPath(raw: string): string | { error: string } {
    let path = String(raw ?? '').trim();
    if (!path) return { error: 'Give a path, such as /v1/users/me.' };
    if (/^[a-z]+:\/\//i.test(path)) {
      return {
        error: 'Give only the path (such as /v1/users/me), not a full address.',
      };
    }
    if (/[?#]/.test(path)) {
      return {
        error:
          'Put query parameters in "query", not in the path, and leave out any "#".',
      };
    }
    if (!path.startsWith('/')) path = `/${path}`;
    path = stripApiPrefix(path).replace(/\/+$/, '') || '/';
    const segments = path.split('/').slice(1);
    for (const segment of segments) {
      const isTemplate = /^\{[A-Za-z0-9_]+\}$/.test(segment);
      if (
        !segment ||
        segment === '.' ||
        segment === '..' ||
        /%(2f|5c|2e)/i.test(segment) ||
        (!isTemplate && !SAFE_SEGMENT.test(segment))
      ) {
        return {
          error: `The path has a segment the API can't take: "${segment}".`,
        };
      }
    }
    return path;
  }

  private load() {
    if (this.index) return this.index;
    if (!documentFactory) return null;
    try {
      this.index = this.build(documentFactory());
    } catch (error) {
      this.logger.error(
        `[ALLY_MCP] Building the API catalog failed: ${(error as Error)?.message}`,
      );
      return null;
    }
    return this.index;
  }

  private build(document: OpenAPIObject) {
    const actions: AllyApiAction[] = [];
    for (const [rawPath, item] of Object.entries(document.paths ?? {})) {
      const path = stripApiPrefix(rawPath);
      for (const method of METHODS) {
        const operation = (item as Record<string, any>)?.[method.toLowerCase()];
        if (!operation) continue;
        const segments = path.split('/').slice(1);
        const summary = String(operation.summary ?? '').trim();
        const description = String(operation.description ?? '').trim();
        const area = String(operation.tags?.[0] ?? segments[1] ?? 'other');
        actions.push({
          method,
          path,
          summary,
          description,
          area,
          denied: allyMcpAdminDenial(method, path),
          operation,
          literalSegments: segments.filter((s) => !s.startsWith('{')).length,
          matcher: new RegExp(
            `^/${segments
              .map((s) => (s.startsWith('{') ? '[^/]+' : escapeRegex(s)))
              .join('/')}$`,
          ),
          haystack: [
            path,
            summary,
            description.slice(0, 400),
            area,
            operation.operationId ?? '',
          ]
            .join(' ')
            .toLowerCase(),
        });
      }
    }
    return {
      actions,
      schemas: (document.components?.schemas ?? {}) as Record<string, any>,
    };
  }
}

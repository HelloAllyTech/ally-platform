import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { scanScreenRoutes } from '../screen-routes';
import {
  PLANNED_TOOLS,
  SCREEN_ACTIONS,
  parityMarkdown,
  parityTools,
  toolStatus,
} from '../screen-actions';
import { PARITY_DOC } from '../write-parity-table';

describe('AF2 parity list', () => {
  const routes = scanScreenRoutes(join(__dirname, '../../..'));
  const keys = routes.map((r) => r.key);

  it('finds the screen routes', () => {
    expect(keys.length).toBeGreaterThan(200);
  });

  it('gives every screen route a tool, a by-hand reason or a not-builder reason', () => {
    const missing = keys.filter((k) => !SCREEN_ACTIONS[k]);
    expect(missing).toEqual([]);
  });

  it('has no entry for a route that no longer exists', () => {
    const stale = Object.keys(SCREEN_ACTIONS).filter((k) => !keys.includes(k));
    expect(stale).toEqual([]);
  });

  it('names only tools that are built or planned', () => {
    expect(parityTools().filter((t) => toolStatus(t) === 'unknown')).toEqual(
      [],
    );
  });

  it('plans nothing that is already built or unused', () => {
    const used = parityTools();
    expect(PLANNED_TOOLS.filter((t) => toolStatus(t) === 'built')).toEqual([]);
    expect(PLANNED_TOOLS.filter((t) => !used.includes(t))).toEqual([]);
  });

  it('gives every by-hand and not-builder entry a reason', () => {
    for (const e of Object.values(SCREEN_ACTIONS)) {
      if ('tool' in e) continue;
      const reason = 'byHand' in e ? e.byHand : e.notBuilder;
      expect(reason.length).toBeGreaterThan(10);
    }
  });

  it('keeps AF2-PARITY.md current (npm run parity:table)', () => {
    if (!existsSync(PARITY_DOC)) return; // ally-be checked out alone
    expect(readFileSync(PARITY_DOC, 'utf8')).toBe(parityMarkdown());
  });
});

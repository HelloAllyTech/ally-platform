import { listToolName } from '../agent-tools/list-tools';
import type { ReadyMadeList } from './ready-made-lists';

/**
 * FX20 D1 (T20-6): what a list is for, from its own definition. `fills`: the bot adds and changes
 * entries (registrations, bookings: a list or any of its fields is `agent_write`); `looks_up`: the
 * bot only reads it (`agent_read`); `staff_only`: neither.
 */
export type ListPurpose = 'fills' | 'looks_up' | 'staff_only';

export function listPurpose(
  list: Pick<ReadyMadeList, 'agent_read' | 'agent_write'> & {
    fields?: ReadonlyArray<{ agent_write?: boolean }>;
  },
): ListPurpose {
  if (list.agent_write || (list.fields ?? []).some((f) => f.agent_write))
    return 'fills';
  return list.agent_read ? 'looks_up' : 'staff_only';
}

/**
 * FX20 D1 (T20-6): the abilities a list installs with match its purpose. Before, Add and Change
 * were always Never, so the shelf's Registrations arrived unusable and typed "register me" was
 * refused. The builder can still turn any of them off, and the change card says what is on.
 */
export function installAbilities(
  lists: ReadonlyArray<Parameters<typeof listPurpose>[0] & { key: string }>,
): Record<string, 'do_it' | 'never'> {
  return Object.fromEntries(
    lists.flatMap((list) => {
      const purpose = listPurpose(list);
      const fills = purpose === 'fills';
      return [
        [
          listToolName('find', list.key),
          fills || list.agent_read ? 'do_it' : 'never',
        ],
        [listToolName('create', list.key), fills ? 'do_it' : 'never'],
        [listToolName('update', list.key), fills ? 'do_it' : 'never'],
      ];
    }),
  );
}

/**
 * FX20 D4 (T20-6, D-18): whether the bot can use a list for what it is for. The one rule every
 * "Done" reads (the checklist's Lists item, so "N left to do", the part list's ✓, the Turn on
 * button): a list with no fields is never ready, and one the bot fills (or looks up) needs its
 * Add or Change (or Look up) switched on. Before, a list counted as Done as soon as it held no
 * samples, so the shelf's Registrations showed ✓ while every write was refused.
 */
export type ListReadiness = 'ready' | 'no_fields' | 'cant_do_its_job';

export function listReadiness(
  list: Pick<ReadyMadeList, 'agent_read' | 'agent_write'> & {
    key?: string;
    fields?: ReadonlyArray<{ agent_write?: boolean; archived_at?: unknown }>;
  },
  abilities: { find: string; create: string; update: string },
): ListReadiness {
  const fields = (list.fields ?? []).filter((f) => !f.archived_at);
  if (!fields.length) return 'no_fields';
  const purpose = listPurpose({ ...list, fields });
  if (
    purpose === 'fills' &&
    abilities.create !== 'do_it' &&
    abilities.update !== 'do_it'
  )
    return 'cant_do_its_job';
  if (purpose === 'looks_up' && abilities.find !== 'do_it')
    return 'cant_do_its_job';
  return 'ready';
}

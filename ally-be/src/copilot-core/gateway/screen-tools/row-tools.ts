import { versionOf } from 'src/bot-draft/home/home-fields';
import {
  type OwnerListView,
  wallTime,
  zoneOrDefault,
} from 'src/chatbot/lists/list-owner.service';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type {
  CopilotCoreDeps,
  CopilotListRow,
  CopilotListRowsDeps,
} from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  isRefusal,
  objectOf,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J16): edit_list_rows. The entries the owner, an import or a template
 * made: add some (each checked against the list's rules first, nothing saved), change one, remove
 * some (restorable), clear a template's examples, or repeat a time weekly. Entries people made in
 * chat, or tied to a person, are people's data: the Copilot never reads or changes them.
 */
/** At most this many entries in one card (a timetable's week; more goes through repeat). */
export const ROWS_MAX = 20;

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

/** The service's own words when it refuses (a rule, a wrong value). */
const refusalOf = (error: unknown): ScreenRefusal => {
  const e = error as { response?: { message?: unknown }; message?: unknown };
  const said = e?.response?.message ?? e?.message;
  const text = Array.isArray(said) ? said.join(' ') : String(said ?? '');
  return refuse(text.slice(0, 300) || 'The list refused that entry.');
};

const rowsOf = (deps: CopilotCoreDeps): CopilotListRowsDeps | null =>
  deps.listRows ?? null;

/** An entry as the card shows it: its title, then each detail. */
export const rowText = (r: Pick<CopilotListRow, 'title' | 'display'>) => {
  const rest = Object.entries(r.display)
    .filter(([, v]) => v !== '' && v !== r.title)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
  return rest ? `${r.title} (${rest})` : r.title;
};

const shownOf = (rows: readonly CopilotListRow[]) => rows.map(rowText).sort();

const countText = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

async function findList(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  named: unknown,
): Promise<OwnerListView | ScreenRefusal> {
  if (!deps.lists || !rowsOf(deps))
    return refuse('Lists are not on for this bot.', 'refused');
  const all = await deps.lists.all(claims.chatbotId, claims.userId);
  const wanted = str(named, 120);
  const list =
    all.find((l) => l.key === wanted) ??
    all.find((l) => sameWords(l.name, wanted));
  if (list) return list;
  return refuse(
    all.length
      ? `No list "${wanted}". Lists: ${all.map((l) => l.name).join(', ')}.`
      : 'This bot has no lists yet.',
    'gone',
  );
}

/** One entry's values by detail key; a detail named by its label is found too. */
function dataFor(
  list: OwnerListView,
  value: unknown,
): Record<string, unknown> | ScreenRefusal {
  const live = list.fields.filter((f) => !f.archived_at);
  // AF2 Part E: an entry given as plain words ("Saturday 10 am") is its first detail.
  const plain =
    typeof value === 'string' && !value.trim().startsWith('{') && live[0]
      ? { [live[0].key]: value.trim() }
      : null;
  const given = plain ?? objectOf(value);
  if (!given || !Object.keys(given).length)
    return refuse('Give the entry\'s details, as {"detail": "value"}.');
  const data: Record<string, unknown> = {};
  const loose = (a: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  for (const [k, v] of Object.entries(given)) {
    // A detail named a little differently ("Date" for "Slot date") is the one live detail whose
    // label holds the words, when only one does.
    const near = live.filter(
      (f) =>
        loose(f.label).includes(loose(k)) || loose(k).includes(loose(f.label)),
    );
    const field =
      live.find((f) => f.key === k) ??
      live.find((f) => sameWords(f.label, k)) ??
      (loose(k) && near.length === 1 ? near[0] : undefined);
    if (!field)
      return refuse(
        `"${list.name}" has no detail "${k}". Its details: ${live
          .map((f) => f.label)
          .join(', ')}.`,
      );
    data[field.key] = v;
  }
  return data;
}

/** The entries one card names: by title (or id), one or several. */
function rowsNamed(
  rows: readonly CopilotListRow[],
  named: unknown,
): CopilotListRow[] | ScreenRefusal {
  const names = (Array.isArray(named) ? named : [named])
    .map((n) => str(n, 200))
    .filter(Boolean);
  if (!names.length) return refuse('Which entry? Give its title.');
  const found: CopilotListRow[] = [];
  for (const n of names) {
    const row =
      rows.find((r) => r.id === n) ?? rows.find((r) => sameWords(r.title, n));
    if (!row)
      return refuse(
        `No entry "${n}" you can change here (entries people made in chat stay on the list screen).`,
        'gone',
      );
    if (!found.includes(row)) found.push(row);
  }
  return found;
}

async function readRows(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  plan: Record<string, any>,
): Promise<ScreenRead> {
  const { rows } = await rowsOf(deps)!.rows(
    claims.chatbotId,
    claims.userId,
    String(plan.list),
  );
  const shown = plan.op === 'repeat' ? countText(rows.length) : shownOf(rows);
  return { shown, version: versionOf({ shown } as never) };
}

const editListRows: ScreenTool = {
  name: 'edit_list_rows',
  async propose(deps, claims, args) {
    const list = await findList(deps, claims, args.list);
    if (isRefusal(list)) return list;
    const api = rowsOf(deps)!;
    const { rows } = await api.rows(claims.chatbotId, claims.userId, list.key);
    const op = str(args.op, 20).toLowerCase();
    const part = { kind: 'list_rows', key: list.key, label: list.name };
    const before = op === 'repeat' ? countText(rows.length) : shownOf(rows);
    const version = versionOf({ shown: before } as never);
    const card = (
      label: string,
      after: unknown,
      plan: Record<string, unknown>,
      inverse: Record<string, unknown> | null,
      noUndo?: string,
    ) => ({
      part,
      label,
      before,
      after,
      plan: { ...plan, list: list.key },
      version,
      inverse: inverse
        ? { tool: 'edit_list_rows', args: { ...inverse, list: list.key } }
        : null,
      ...(noUndo ? { noUndo } : {}),
    });

    try {
      if (op === 'add') {
        const given = Array.isArray(args.rows)
          ? args.rows
          : args.value !== undefined
            ? [args.value]
            : [];
        if (!given.length) return refuse('Give the entries to add.');
        if (given.length > ROWS_MAX)
          return refuse(
            `At most ${ROWS_MAX} entries at a time; a weekly timetable is one repeat.`,
          );
        const datas: Record<string, unknown>[] = [];
        const added: CopilotListRow[] = [];
        for (const g of given) {
          const data = dataFor(list, g);
          if (isRefusal(data)) return data;
          // The list's own rules, with nothing saved: what the write would refuse, refused now.
          added.push(
            await api.add(
              claims.chatbotId,
              claims.userId,
              list.key,
              data,
              true,
            ),
          );
          datas.push(data);
        }
        return card(
          added.length === 1
            ? `Add "${added[0].title}" to ${list.name}`
            : `Add ${countText(added.length)} to ${list.name}`,
          shownOf([...rows, ...added]),
          { op: 'add', rows: datas },
          // The write knows the new entries' ids: its Undo removes them.
          null,
        );
      }

      if (op === 'clear_examples') {
        const examples = rows.filter((r) => r.example);
        if (!examples.length)
          return refuse(`${list.name} has no examples left.`, 'unchanged');
        return card(
          `Remove ${countText(examples.length)} of the template's examples from ${list.name}`,
          shownOf(rows.filter((r) => !r.example)),
          { op: 'remove', ids: examples.map((r) => r.id) },
          { op: 'restore', ids: examples.map((r) => r.id) },
        );
      }

      if (op === 'remove') {
        const named = rowsNamed(rows, args.rows ?? args.row ?? args.title);
        if (isRefusal(named)) return named;
        const ids = named.map((r) => r.id);
        return card(
          named.length === 1
            ? `Remove "${named[0].title}" from ${list.name}`
            : `Remove ${countText(named.length)} from ${list.name}`,
          shownOf(rows.filter((r) => !ids.includes(r.id))),
          { op: 'remove', ids },
          { op: 'restore', ids },
        );
      }

      if (op === 'restore') {
        // Undo of a remove: the ids are the card's own, so the rows are gone from the list now.
        const ids = (Array.isArray(args.ids) ? args.ids : [])
          .map((i: unknown) => str(i, 60))
          .filter(Boolean);
        if (!ids.length) return refuse('Which entries to bring back?');
        const back = await api.removed(
          claims.chatbotId,
          claims.userId,
          list.key,
          ids,
        );
        if (back.length !== ids.length)
          return refuse('Those entries can no longer be brought back.', 'gone');
        return card(
          `Bring back ${countText(back.length)} in ${list.name}`,
          shownOf([...rows, ...back]),
          { op: 'restore', ids },
          { op: 'remove', ids },
        );
      }

      if (op === 'edit') {
        const named = rowsNamed(rows, args.row ?? args.title);
        if (isRefusal(named)) return named;
        if (named.length !== 1) return refuse('Change one entry at a time.');
        const [row] = named;
        const data = dataFor(list, args.value);
        if (isRefusal(data)) return data;
        const changed = await api.edit(
          claims.chatbotId,
          claims.userId,
          list.key,
          row.id,
          data,
          row.version,
          true,
        );
        if (rowText(changed) === rowText(row))
          return refuse('It says that already.', 'unchanged');
        const old: Record<string, unknown> = {};
        for (const k of Object.keys(data)) old[k] = row.data[k] ?? null;
        return card(
          `Change "${row.title}" in ${list.name}`,
          shownOf(rows.map((r) => (r.id === row.id ? changed : r))),
          { op: 'edit', id: row.id, data },
          { op: 'edit', row: row.id, value: JSON.stringify(old) },
        );
      }

      if (op === 'repeat') {
        const repeat = objectOf(args.value);
        if (!repeat) return refuse('Give the times to repeat each week.');
        const field = list.fields.find(
          (f) =>
            !f.archived_at &&
            (f.key === repeat.field || sameWords(f.label, repeat.field)),
        );
        const input = { ...repeat, field: field?.key ?? repeat.field };
        const tried = await api.repeat(
          claims.chatbotId,
          claims.userId,
          list.key,
          input,
          true,
        );
        if (!tried.count)
          return refuse('That adds no new entries.', 'unchanged');
        return card(
          `Add ${countText(tried.count)} to ${list.name}, repeating each week (first: ${tried.first
            .slice(0, 3)
            .join(', ')})`,
          countText(rows.length + tried.count),
          { op: 'repeat', input },
          null,
          'Remove them on the list screen.',
        );
      }
    } catch (error) {
      return refusalOf(error);
    }
    return refuse(
      'Add entries, change one, remove some, clear the examples, or repeat a time weekly.',
    );
  },
  async write(deps, claims, plan) {
    const api = rowsOf(deps)!;
    const { chatbotId, userId } = claims;
    const list = String(plan.list);
    if (plan.op === 'add') {
      const ids: string[] = [];
      for (const data of plan.rows as Record<string, unknown>[])
        ids.push((await api.add(chatbotId, userId, list, data, false)).id);
      return {
        inverse: {
          tool: 'edit_list_rows',
          args: { op: 'remove', list, rows: ids },
        },
      };
    }
    if (plan.op === 'remove') {
      for (const id of plan.ids as string[])
        await api.remove(chatbotId, userId, list, id);
      return {};
    }
    if (plan.op === 'restore') {
      for (const id of plan.ids as string[])
        await api.restore(chatbotId, userId, list, id);
      return {};
    }
    if (plan.op === 'edit') {
      const { rows } = await api.rows(chatbotId, userId, list);
      const row = rows.find((r) => r.id === plan.id);
      await api.edit(
        chatbotId,
        userId,
        list,
        String(plan.id),
        plan.data,
        row?.version,
        false,
      );
      return {};
    }
    if (plan.op === 'repeat') {
      await api.repeat(chatbotId, userId, list, plan.input, false);
      return {};
    }
    throw new Error(`edit_list_rows: unknown op ${String(plan.op)}`);
  },
  read: (deps, claims, plan) => readRows(deps, claims, plan),
};

const NAIVE = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})(?::\d{2})?$/;

/**
 * A spreadsheet's date and time with no offset ("2027-01-16 10:00") is a wall time in the list's
 * own zone, as the Lists screen reads one: given its offset here, by code.
 */
export function zonedRow(
  list: Pick<OwnerListView, 'fields' | 'time_zone'>,
  data: Record<string, unknown>,
): Record<string, unknown> {
  const zone = zoneOrDefault(list.time_zone);
  const out = { ...data };
  for (const f of list.fields) {
    const v = out[f.key];
    const m = f.type === 'datetime' && typeof v === 'string' && NAIVE.exec(v);
    if (m)
      out[f.key] = wallTime(zone, m[1], Number(m[2]) * 60 + Number(m[3])).value;
  }
  return out;
}

/** At most this many rows in one import card. */
export const IMPORT_MAX = 200;
/** Problems named on the card; the rest are counted. */
const PROBLEMS_SHOWN = 5;

/**
 * AF3-X step 5: import_rows. A table an analysis made from the builder's spreadsheet (its rows
 * kept in Ally with their real values) becomes one card: what will be added, how many, and the
 * rows left out with why, each checked by the list's own rules with nothing saved. Approve writes
 * through edit_list_rows' own add; its Undo removes them. A list of people is never filled here:
 * people's entries come through the list's own Import.
 */
const importRows: ScreenTool = {
  name: 'import_rows',
  async propose(deps, claims, args) {
    const list = await findList(deps, claims, args.list);
    if (isRefusal(list)) return list;
    if (
      list.fields.some(
        (f) =>
          f.type === 'relation' &&
          (f.options as { to?: string } | null)?.to === 'contact',
      )
    )
      return refuse(
        `${list.name} holds people's entries: import them on the list's own screen (Import), where each person's details are checked.`,
        'refused',
      );
    const ref = str(args.source, 140);
    const table = ref
      ? await deps.analyze?.table?.(claims.chatbotId, ref)
      : null;
    if (!table)
      return refuse(
        'No table to import: run analyze on the spreadsheet first and give its table_ref as source.',
        'gone',
      );
    if (!table.rows.length)
      return refuse('The table has no rows.', 'unchanged');
    const api = rowsOf(deps)!;
    const { rows } = await api.rows(claims.chatbotId, claims.userId, list.key);
    const datas: Record<string, unknown>[] = [];
    const added: CopilotListRow[] = [];
    const problems: string[] = [];
    for (const [i, r] of table.rows.slice(0, IMPORT_MAX).entries()) {
      const given = Object.fromEntries(
        table.columns
          .map((c, j) => [c, r[j]] as const)
          .filter(([, v]) => v !== null && v !== undefined && v !== ''),
      );
      const found = dataFor(list, given);
      if (isRefusal(found)) {
        problems.push(`Row ${i + 1}: ${found.refused}`);
        continue;
      }
      const data = zonedRow(list, found);
      try {
        added.push(
          await api.add(claims.chatbotId, claims.userId, list.key, data, true),
        );
        datas.push(data);
      } catch (error) {
        problems.push(`Row ${i + 1}: ${refusalOf(error).refused}`);
      }
    }
    const over = Math.max(0, table.rows.length - IMPORT_MAX);
    if (over)
      problems.push(`${over} more rows: at most ${IMPORT_MAX} at a time.`);
    if (!datas.length)
      return refuse(
        `None of the rows can be added. ${problems.slice(0, PROBLEMS_SHOWN).join(' ')}`,
      );
    const before = shownOf(rows);
    const left = table.rows.length - datas.length;
    return {
      part: { kind: 'list_rows', key: list.key, label: list.name },
      label: `Add ${countText(datas.length)} to ${list.name} from the spreadsheet${
        left ? ` (${left} left out)` : ''
      }`,
      before,
      after: shownOf([...rows, ...added]),
      plan: { op: 'add', rows: datas, list: list.key },
      version: versionOf({ shown: before } as never),
      // The write knows the new entries' ids: its Undo removes them.
      inverse: null,
      ...(problems.length
        ? {
            reason: [
              ...problems.slice(0, PROBLEMS_SHOWN),
              ...(problems.length > PROBLEMS_SHOWN
                ? [`…and ${problems.length - PROBLEMS_SHOWN} more.`]
                : []),
            ].join('\n'),
          }
        : {}),
    };
  },
  write: (deps, claims, plan) => editListRows.write(deps, claims, plan),
  read: (deps, claims, plan) => readRows(deps, claims, plan),
};

export const ROW_SCREEN_TOOLS: ScreenTool[] = [editListRows, importRows];

import { versionOf } from 'src/bot-draft/home/home-fields';
import { ruleText } from 'src/assistant-copilot/service/assistant-copilot-actions.service';
import { ListConstraintKind, ListFieldType } from 'src/chatbot/enum/list.enum';
import { isContactRelation } from 'src/chatbot/lists/list-fields';
import type {
  ListFieldInput,
  ListFieldPatch,
} from 'src/chatbot/lists/list-definitions.service';
import type {
  ListAbilities,
  OwnerListView,
} from 'src/chatbot/lists/list-owner.service';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type { CopilotCoreDeps, CopilotListsDeps } from '../copilot-deps';
import {
  type ScreenDraft,
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  objectOf,
  sameWords,
  slugOf,
  str,
} from './screen-tool';

/**
 * AF2 step 4: the Lists screen as tools (AF2-PARITY.md J13–J17). A list's own settings, its
 * details (fields), its rules (capacity, one per person, no two the same) and what the bot may do
 * with it. Never its entries: those are people's data, and `edit_list_rows` is its own tool.
 */
export const LIST_TOOLS = [
  'create_list',
  'set_list',
  'set_list_field',
  'set_list_rule',
  'set_list_abilities',
] as const;

const FIELD_TYPES = Object.values(ListFieldType) as string[];

/** SV3-20: the person detail a booking or sign-up list keys its entries on. */
const PERSON_KEY = 'contact';

/**
 * SV3-20 (E-25): a detail's type from its name when none was given: "Time" made a text box, so
 * no slot could be booked. Anything else stays text.
 */
export function typeFromLabel(label: string): ListFieldType {
  const l = label.toLowerCase();
  if (
    /\b(date and time|time slot|slot|appointment|start|starts|when)\b|समय|वेळ/.test(
      l,
    )
  )
    return ListFieldType.DATETIME;
  if (/\btime\b/.test(l)) return ListFieldType.DATETIME;
  if (/\b(date|day|dob|birthday)\b|तारीख|दिनांक/.test(l))
    return ListFieldType.DATE;
  if (/\b(phone|mobile|whatsapp number)\b|फ़ोन|फोन|मोबाइल/.test(l))
    return ListFieldType.PHONE;
  if (/\be-?mail\b/.test(l)) return ListFieldType.EMAIL;
  if (/\b(fee|price|amount|cost)\b/.test(l)) return ListFieldType.MONEY;
  if (/\b(how many|number of|count|seats|places|age)\b/.test(l))
    return ListFieldType.NUMBER;
  if (/\b(notes?|details|description|message)\b/.test(l))
    return ListFieldType.LONG_TEXT;
  return ListFieldType.TEXT;
}

/** The plan's typed parts of a list change. */
const PART_KEYS = [
  'label',
  'type',
  'required',
  'private',
  'bot_fills',
  'kind',
  'max',
  'field',
  'fields',
  'options',
  'look_up',
  'add',
  'change',
] as const;

/**
 * What a list change says: the plan's typed parts (strict output has no free maps), and a JSON
 * `value` (the screen's own shape), which wins where both are given.
 */
const partsOf = (args: Record<string, any>): Record<string, any> => {
  const top: Record<string, any> = {};
  for (const k of PART_KEYS) if (args[k] !== undefined) top[k] = args[k];
  return { ...top, ...(objectOf(args.value) ?? {}) };
};
const RULE_KINDS = Object.values(ListConstraintKind) as string[];

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

const listsOf = (deps: CopilotCoreDeps): CopilotListsDeps | null =>
  deps.lists ?? null;

const liveFields = (list: OwnerListView) =>
  list.fields.filter((f) => !f.archived_at);

const fieldIn = (list: OwnerListView, named: unknown) => {
  const v = str(named, 120);
  if (!v) return undefined;
  return (
    liveFields(list).find((f) => f.key === v) ??
    liveFields(list).find((f) => sameWords(f.label, v))
  );
};

/** A detail as the card shows it; `fills` adds whether the bot may fill it in (an edit of that). */
const fieldText = (
  f: { label: string; type: string; required?: boolean; agent_write?: boolean },
  fills = false,
) =>
  `${f.label} (${f.type}${f.required ? ', required' : ''}${
    fills
      ? f.agent_write
        ? ', the bot fills it in'
        : ", the bot doesn't fill it in"
      : ''
  })`;

const abilitiesText = (a: ListAbilities): string =>
  `Look up: ${a.find === 'do_it' ? 'on' : 'off'}, Add: ${a.create === 'do_it' ? 'on' : 'off'}, ` +
  `Change: ${a.update === 'do_it' ? 'on' : 'off'}`;

/** The three settings the Lists screen sends (a template's `from` is never sent back). */
const fieldSettings = (list: OwnerListView) => ({
  ...(list.settings?.title_field
    ? { title_field: list.settings.title_field }
    : {}),
  ...(list.settings?.default_sort
    ? { default_sort: list.settings.default_sort }
    : {}),
  ...(list.settings?.person_field
    ? { person_field: list.settings.person_field }
    : {}),
});

async function findList(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  named: unknown,
): Promise<OwnerListView | ScreenRefusal> {
  const lists = listsOf(deps);
  if (!lists) return refuse('Lists are not on for this bot.', 'refused');
  const all = await lists.all(claims.chatbotId, claims.userId);
  const wanted = str(named, 120);
  const list =
    all.find((l) => l.key === wanted) ??
    all.find((l) => sameWords(l.name, wanted));
  if (list) return list;
  return refuse(
    all.length
      ? `No list "${wanted}". Lists: ${all.map((l) => l.name).join(', ')}.`
      : 'This bot has no lists yet: create_list makes one.',
    'gone',
  );
}

const isList = (v: OwnerListView | ScreenRefusal): v is OwnerListView =>
  !('refused' in v);

const partOf = (list: { key: string; name: string }) => ({
  kind: 'list',
  key: list.key,
  label: list.name,
});

/** The list now, as one op's card shows it, for the stale check and the read-back. */
async function readList(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  plan: Record<string, any>,
): Promise<ScreenRead> {
  const all = await listsOf(deps)!.all(claims.chatbotId, claims.userId);
  const list = all.find((l) => l.key === plan.key) ?? null;
  return { shown: shownFor(plan, list), version: versionOf(list) };
}

function shownFor(
  plan: Record<string, any>,
  list: OwnerListView | null,
): unknown {
  if (!list) return null;
  switch (plan.op) {
    case 'create':
      return `${list.name}: ${
        liveFields(list)
          .map((f) => fieldText(f))
          .join(', ') || 'no details yet'
      }`;
    case 'delete':
      return null;
    case 'rename':
      return list.name;
    case 'identity': {
      const f = list.fields.find((x) => x.key === list.settings?.person_field);
      return f?.label ?? null;
    }
    case 'add_field':
    case 'edit_field': {
      const f = liveFields(list).find((x) => x.key === plan.fieldKey);
      return f ? fieldText(f, !!plan.fills) : null;
    }
    case 'remove_field':
      return liveFields(list).some((x) => x.key === plan.fieldKey)
        ? 'still there'
        : null;
    case 'add_rule':
    case 'replace_rule':
      // S-98: a replaced rule reads back only once the old one is gone.
      if (
        plan.op === 'replace_rule' &&
        list.rules.some((r) => r.id === plan.ruleId)
      )
        return 'still there';
      return list.rules.some(
        (r) =>
          r.kind === plan.rule.kind && sameRule(r.config, plan.rule.config),
      )
        ? ruleText(plan.rule, list)
        : null;
    case 'remove_rule':
      return list.rules.some((r) => r.id === plan.ruleId)
        ? 'still there'
        : null;
    case 'abilities':
      return abilitiesText(list.abilities);
  }
  return null;
}

const sameRule = (a: unknown, b: unknown) =>
  versionOf(a ?? {}) === versionOf(b ?? {});

// ── create_list ─────────────────────────────────────────────────────

const createList: ScreenTool = {
  name: 'create_list',
  async propose(deps, claims, args) {
    const lists = listsOf(deps);
    if (!lists) return refuse('Lists are not on for this bot.', 'refused');
    // The Undo of a list the Copilot made: it goes (restorable for 30 days), only while empty.
    if (args.op === 'delete') {
      const list = await findList(deps, claims, args.list);
      if (!isList(list)) return list;
      if (list.record_count > 0) {
        return refuse(
          `${list.name} has entries now: delete it on the Lists screen if you still want to.`,
          'refused',
        );
      }
      return {
        part: partOf(list),
        label: `Delete the list "${list.name}"`,
        before: list.name,
        after: null,
        plan: { op: 'delete', key: list.key },
        version: versionOf(list),
        inverse: null,
        noUndo: 'Restore it on the Lists screen (kept for 30 days).',
        kind: 'confirm',
      };
    }
    const name = str(args.name, 120);
    if (!name) return refuse('Give the list a name.');
    const all = await lists.all(claims.chatbotId, claims.userId);
    if (all.some((l) => sameWords(l.name, name))) {
      return refuse(`There is already a list called "${name}".`, 'unchanged');
    }
    let key = slugOf(name);
    for (let i = 2; all.some((l) => l.key === key); i++)
      key = `${slugOf(name)}_${i}`;
    const given = Array.isArray(args.fields)
      ? args.fields
      : Array.isArray(args.value)
        ? args.value
        : (() => {
            try {
              return JSON.parse(String(args.value ?? '[]'));
            } catch {
              return [];
            }
          })();
    const fields: ListFieldInput[] = [];
    let wantsPerson = args.person === true || args.person === 'true';
    for (const raw of Array.isArray(given) ? given.slice(0, 20) : []) {
      const f = typeof raw === 'string' ? { label: raw } : objectOf(raw);
      const label = str(f?.label, 120);
      if (!label) continue;
      // SV3-20 (E-25): "person" is the detail saying whose entry it is (added below, once).
      if (String(f?.type) === 'person') {
        wantsPerson = true;
        continue;
      }
      // SV3-20: a detail given with no type takes one its name says ("Time" a time), not text.
      const type = FIELD_TYPES.includes(String(f?.type))
        ? (String(f!.type) as ListFieldType)
        : typeFromLabel(label);
      if (type === ListFieldType.RELATION) continue;
      fields.push({
        key: slugOf(label),
        label,
        type,
        ...(f?.required ? { required: true } : {}),
        // S-96: a detail the Copilot makes is one the bot asks for, so it may fill it in; whether
        // the bot adds or changes entries is still the list's switches. "No" keeps it off.
        agent_write: f?.agent_write !== false,
        ...(type === ListFieldType.SELECT && Array.isArray(f?.options)
          ? { options: { choices: f!.options.map(String).slice(0, 30) } }
          : {}),
      });
    }
    // SV3-20/22 (E-25, E-6): a list of bookings or sign-ups says whose entry each is, so a limit
    // per person can be set on it; the Copilot could never make that detail before.
    if (wantsPerson && !fields.some((f) => f.key === PERSON_KEY)) {
      fields.unshift({
        key: PERSON_KEY,
        label: 'Person',
        type: ListFieldType.RELATION,
        options: { to: 'contact' },
        required: true,
        agent_write: true,
      });
    }
    const shown = `${name}: ${fields.map((f) => fieldText(f)).join(', ') || 'no details yet'}`;
    return {
      part: { kind: 'list', key, label: name },
      label: `Make a list "${name}"`,
      before: null,
      after: shown,
      plan: {
        op: 'create',
        key,
        input: {
          key,
          name,
          fields,
          ...(wantsPerson ? { settings: { person_field: PERSON_KEY } } : {}),
        },
      },
      version: versionOf(null),
      inverse: { tool: 'create_list', args: { op: 'delete', list: key } },
    };
  },
  async write(deps, claims, plan) {
    const lists = listsOf(deps)!;
    if (plan.op === 'delete')
      await lists.remove(claims.chatbotId, claims.userId, plan.key);
    else await lists.create(claims.chatbotId, claims.userId, plan.input);
    return {};
  },
  read: readList,
};

// ── set_list: name and identity field ───────────────────────────────

const setList: ScreenTool = {
  name: 'set_list',
  async propose(deps, claims, args) {
    const list = await findList(deps, claims, args.list);
    if (!isList(list)) return list;
    const name = str(args.name, 120);
    if (name) {
      if (name === list.name)
        return refuse('It already has that name.', 'unchanged');
      return {
        part: partOf(list),
        label: `Rename the list "${list.name}"`,
        before: list.name,
        after: name,
        plan: { op: 'rename', key: list.key, patch: { name } },
        version: versionOf(list),
        inverse: {
          tool: 'set_list',
          args: { list: list.key, name: list.name },
        },
      };
    }
    // The identity field: the detail that says whose entry it is (a person in the Inbox).
    if (args.field !== undefined || args.op === 'identity') {
      const clear = args.field === null || str(args.field) === '';
      const field = clear ? null : fieldIn(list, args.field);
      if (!clear && !field)
        return refuse(fieldsLine(list, 'Which detail says whose entry it is?'));
      if (field && !isContactRelation(field as never)) {
        return refuse(
          `"${field.label}" is not linked to a person. Pick a detail linked to a person in the Inbox.`,
        );
      }
      if (list.record_count > 0) {
        return refuse(
          "Whose-entry detail can't change once the list has entries.",
          'refused',
        );
      }
      const now = list.fields.find(
        (f) => f.key === list.settings?.person_field,
      );
      if ((now?.key ?? null) === (field?.key ?? null))
        return refuse('It already says that.', 'unchanged');
      const settings = { ...fieldSettings(list) } as Record<string, unknown>;
      if (field) settings.person_field = field.key;
      else delete settings.person_field;
      return {
        part: partOf(list),
        label: `Whose entry it is, in ${list.name}`,
        before: now?.label ?? null,
        after: field?.label ?? null,
        plan: { op: 'identity', key: list.key, patch: { settings } },
        version: versionOf(list),
        inverse: {
          tool: 'set_list',
          args: { list: list.key, op: 'identity', field: now?.key ?? null },
        },
      };
    }
    return refuse(
      'Give the new name, or the detail that says whose entry it is.',
    );
  },
  async write(deps, claims, plan) {
    await listsOf(deps)!.update(
      claims.chatbotId,
      claims.userId,
      plan.key,
      plan.patch,
    );
    return {};
  },
  read: readList,
};

function fieldsLine(list: OwnerListView, ask = 'Which detail?'): string {
  return `${ask} ${list.name} has: ${liveFields(list)
    .map((f) => f.label)
    .join(', ')}.`;
}

// ── set_list_field ──────────────────────────────────────────────────

const setListField: ScreenTool = {
  name: 'set_list_field',
  async propose(deps, claims, args) {
    const list = await findList(deps, claims, args.list);
    if (!isList(list)) return list;
    const op = str(args.op, 20) || 'add';
    const v = partsOf(args);
    if (op === 'add') {
      const label = str(v.label ?? args.name, 120);
      const type = String(v.type ?? 'text');
      if (!label) return refuse('Give the new detail a label.');
      if (!FIELD_TYPES.includes(type) || type === ListFieldType.RELATION)
        return refuse(
          `Its type is one of: ${FIELD_TYPES.filter((t) => t !== 'relation').join(', ')}.`,
        );
      if (fieldIn(list, label))
        return refuse(`${list.name} already has "${label}".`, 'unchanged');
      let key = slugOf(label);
      for (let i = 2; list.fields.some((f) => f.key === key); i++)
        key = `${slugOf(label)}_${i}`;
      const field: ListFieldInput = {
        key,
        label,
        type: type as ListFieldType,
        ...(v.required ? { required: true } : {}),
        ...(type === 'select' && Array.isArray(v.options)
          ? { options: { choices: v.options.map(String).slice(0, 30) } }
          : {}),
        ...(v.private
          ? { privacy: { masked: true } }
          : v.never_store
            ? { privacy: { never_store: true } }
            : {}),
        // A new detail the bot fills in only once its owner says so (abilities).
        agent_read: list.agent_read,
        agent_write: list.agent_write,
      };
      return {
        part: partOf(list),
        label: `Add "${label}" to ${list.name}`,
        before: null,
        after: fieldText(field),
        plan: { op: 'add_field', key: list.key, fieldKey: key, field },
        version: versionOf(list),
        inverse: {
          tool: 'set_list_field',
          args: { list: list.key, op: 'remove', field: key },
        },
      };
    }
    const field = fieldIn(list, args.field ?? v.key ?? v.field);
    if (!field) return refuse(fieldsLine(list));
    if (op === 'remove') {
      if (list.settings?.person_field === field.key)
        return refuse(
          `"${field.label}" says whose entry it is: it can't be removed.`,
          'refused',
        );
      return {
        part: partOf(list),
        label: `Remove "${field.label}" from ${list.name}`,
        before: fieldText(field),
        after: null,
        plan: { op: 'remove_field', key: list.key, fieldKey: field.key },
        version: versionOf(list),
        // An archived detail keeps its values; adding it back makes a new, empty detail.
        inverse: {
          tool: 'set_list_field',
          args: {
            list: list.key,
            op: 'add',
            value: {
              label: field.label,
              type: field.type,
              required: field.required,
            },
          },
        },
        kind: 'confirm',
      };
    }
    if (op !== 'edit') return refuse('op is add, edit or remove.');
    const patch: ListFieldPatch = {};
    const back: Record<string, unknown> = {};
    if (v.label !== undefined && str(v.label, 120) !== field.label) {
      patch.label = str(v.label, 120);
      back.label = field.label;
    }
    if (v.required !== undefined && !!v.required !== field.required) {
      patch.required = !!v.required;
      back.required = field.required;
    }
    if (Array.isArray(v.options) && field.type === ListFieldType.SELECT) {
      patch.options = { choices: v.options.map(String).slice(0, 30) };
      back.options = (field.options as any)?.choices ?? [];
    }
    for (const k of ['masked', 'never_store'] as const) {
      const want = k === 'masked' ? (v.private ?? v.masked) : v.never_store;
      if (want !== undefined && !!want !== !!field.privacy?.[k]) {
        patch.privacy = { ...field.privacy, ...patch.privacy, [k]: !!want };
        back[k === 'masked' ? 'private' : 'never_store'] = !!field.privacy?.[k];
      }
    }
    // Whether the bot may fill it in, in a chat (the detail's "filled in by the bot" switch).
    const fills = v.bot_fills ?? v.fillable;
    if (fills !== undefined && !!fills !== field.agent_write) {
      patch.agent_write = !!fills;
      back.bot_fills = field.agent_write;
    }
    if (!Object.keys(patch).length)
      return refuse(
        'Nothing changes: give a new label, required, options, private or bot_fills.',
        'unchanged',
      );
    const next = { ...field, ...patch } as typeof field;
    return {
      part: partOf(list),
      label: `Change "${field.label}" in ${list.name}`,
      before: fieldText(field, patch.agent_write !== undefined),
      after: fieldText(next, patch.agent_write !== undefined),
      plan: {
        op: 'edit_field',
        key: list.key,
        fieldKey: field.key,
        patch,
        ...(patch.agent_write !== undefined ? { fills: true } : {}),
      },
      version: versionOf(list),
      inverse: {
        tool: 'set_list_field',
        args: { list: list.key, op: 'edit', field: field.key, value: back },
      },
    };
  },
  async write(deps, claims, plan) {
    const lists = listsOf(deps)!;
    const { chatbotId, userId } = claims;
    if (plan.op === 'add_field')
      await lists.addField(chatbotId, userId, plan.key, plan.field);
    else if (plan.op === 'edit_field')
      await lists.updateField(
        chatbotId,
        userId,
        plan.key,
        plan.fieldKey,
        plan.patch,
      );
    else await lists.archiveField(chatbotId, userId, plan.key, plan.fieldKey);
    return {};
  },
  read: readList,
};

// ── set_list_rule ───────────────────────────────────────────────────

const setListRule: ScreenTool = {
  name: 'set_list_rule',
  async propose(deps, claims, args) {
    const list = await findList(deps, claims, args.list);
    if (!isList(list)) return list;
    const op = str(args.op, 20) || 'add';
    const v = partsOf(args);
    if (op === 'remove') {
      const byId = list.rules.find((r) => r.id === str(args.event_id ?? v.id));
      const ofKind = list.rules.filter((r) => r.kind === str(v.kind));
      const rule = byId ?? (ofKind.length === 1 ? ofKind[0] : undefined);
      if (!rule) {
        return refuse(
          list.rules.length
            ? `Which rule? ${list.rules.map((r) => `${r.id}: ${ruleText(r, list)}`).join('; ')}.`
            : `${list.name} has no rules.`,
          list.rules.length ? 'wrong_shape' : 'unchanged',
        );
      }
      return {
        part: partOf(list),
        label: `Remove a rule from ${list.name}`,
        before: ruleText(rule, list),
        after: null,
        plan: { op: 'remove_rule', key: list.key, ruleId: rule.id },
        version: versionOf(list),
        inverse: {
          tool: 'set_list_rule',
          args: {
            list: list.key,
            op: 'add',
            value: { kind: rule.kind, ...rule.config },
          },
        },
        // Taking a rule away lets more through: the stronger confirm.
        kind: 'confirm',
      };
    }
    const kind = str(v.kind, 40);
    if (!RULE_KINDS.includes(kind) || kind === ListConstraintKind.TRANSITIONS) {
      return refuse(
        'The rule is one of: capacity {field, max}, limit_per_person {max}, unique {fields}.',
      );
    }
    const config: Record<string, unknown> = {};
    if (kind === ListConstraintKind.CAPACITY) {
      // SV3-22 (E-6): "30 seats" names no detail. Places count per time or session: the one such
      // detail the list has is it; with none, say what to add instead of asking a riddle.
      const slots = v.field
        ? []
        : liveFields(list).filter((f) =>
            [
              ListFieldType.DATETIME,
              ListFieldType.DATE,
              ListFieldType.SELECT,
            ].includes(f.type as ListFieldType),
          );
      const field =
        fieldIn(list, v.field) ?? (slots.length === 1 ? slots[0] : null);
      if (!field && !v.field && !slots.length)
        return refuse(
          // COPY: needs approval (SV3-22)
          `Places are counted per time or session. Add a detail such as "Time" or "Session" to ${list.name} first, then set the number of places.`,
        );
      if (!field)
        return refuse(fieldsLine(list, 'At most how many per which detail?'));
      const max = Number(v.max);
      if (!Number.isInteger(max) || max < 1)
        return refuse('Give max: a whole number.');
      Object.assign(config, { field: field.key, max });
    } else if (kind === ListConstraintKind.LIMIT_PER_PERSON) {
      const person = list.settings?.person_field;
      if (!person) {
        return refuse(
          `${list.name} doesn't say whose entry it is yet: set that first (set_list with field).`,
          'refused',
        );
      }
      const max = Number(v.max);
      if (!Number.isInteger(max) || max < 1)
        return refuse('Give max: a whole number.');
      // S-98: a new limit replaces the one there, keeping when it counts (booked, not cancelled);
      // adding a second one beside it meant the lower one still won.
      const was = list.rules.find(
        (r) =>
          r.kind === ListConstraintKind.LIMIT_PER_PERSON &&
          (r.config as { field?: string })?.field === person,
      );
      if (was) {
        const before = was.config as { max?: number };
        if (before.max === max)
          return refuse('It already has that rule.', 'unchanged');
        const rule = { kind: was.kind, config: { ...was.config, max } };
        return {
          part: partOf(list),
          label: `Change a rule of ${list.name}`,
          before: ruleText(was, list),
          after: ruleText(rule, list),
          plan: { op: 'replace_rule', key: list.key, ruleId: was.id, rule },
          version: versionOf(list),
          inverse: {
            tool: 'set_list_rule',
            args: {
              list: list.key,
              op: 'add',
              value: { kind: was.kind, max: before.max },
            },
          },
          // A higher limit lets more through: the stronger confirm.
          ...(max > Number(before.max) ? { kind: 'confirm' as const } : {}),
        };
      }
      Object.assign(config, { field: person, max });
    } else {
      const named = Array.isArray(v.fields) ? v.fields : [v.field];
      const fields = named.map((n: unknown) => fieldIn(list, n));
      if (!fields.length || fields.some((f: unknown) => !f))
        return refuse(fieldsLine(list, 'No two with the same what?'));
      config.fields = fields.map((f) => f!.key);
    }
    const rule = { kind: kind as ListConstraintKind, config };
    if (list.rules.some((r) => r.kind === kind && sameRule(r.config, config)))
      return refuse('It already has that rule.', 'unchanged');
    return {
      part: partOf(list),
      label: `Add a rule to ${list.name}`,
      before: null,
      after: ruleText(rule, list),
      plan: { op: 'add_rule', key: list.key, rule },
      version: versionOf(list),
      // The new rule's id is known after the write.
      inverse: null,
      noUndo: 'pending',
    };
  },
  async write(deps, claims, plan) {
    const lists = listsOf(deps)!;
    const { chatbotId, userId } = claims;
    if (plan.op === 'remove_rule') {
      await lists.removeRule(chatbotId, userId, plan.key, plan.ruleId);
      return {};
    }
    await lists.addRule(chatbotId, userId, plan.key, plan.rule);
    // The new limit is in before the old one goes, so there is never a moment with none.
    if (plan.op === 'replace_rule') {
      await lists.removeRule(chatbotId, userId, plan.key, plan.ruleId);
      return {}; // its Undo puts the old limit back (the card's inverse)
    }
    const list = (await lists.all(chatbotId, userId)).find(
      (l) => l.key === plan.key,
    );
    const made = list?.rules.find(
      (r) => r.kind === plan.rule.kind && sameRule(r.config, plan.rule.config),
    );
    return {
      inverse: made
        ? {
            tool: 'set_list_rule',
            args: { list: plan.key, op: 'remove', value: { id: made.id } },
          }
        : null,
    };
  },
  read: readList,
};

// ── set_list_abilities ──────────────────────────────────────────────

const setListAbilities: ScreenTool = {
  name: 'set_list_abilities',
  async propose(deps, claims, args) {
    const list = await findList(deps, claims, args.list);
    if (!isList(list)) return list;
    const v = partsOf(args);
    const change: Partial<ListAbilities> = {};
    const words: Record<string, 'find' | 'create' | 'update'> = {
      find: 'find',
      look_up: 'find',
      create: 'create',
      add: 'create',
      update: 'update',
      change: 'update',
    };
    for (const [k, to] of Object.entries(words)) {
      const want = v[k];
      if (want === undefined) continue;
      const on = want === true || want === 'do_it' || want === 'on';
      change[to] = on ? 'do_it' : 'never';
    }
    const next = { ...list.abilities, ...change };
    if (!Object.keys(change).length)
      return refuse('Give look_up, add or change: on or off.');
    if (versionOf(next) === versionOf(list.abilities))
      return refuse('It already does that.', 'unchanged');
    const writes = next.create === 'do_it' || next.update === 'do_it';
    if (writes && !list.fields.some((f) => f.agent_write && !f.archived_at)) {
      return refuse(
        `No detail of ${list.name} lets the bot fill it in yet.`,
        'refused',
      );
    }
    const back: Record<string, boolean> = {};
    for (const k of Object.keys(change) as Array<keyof ListAbilities>)
      back[k] = list.abilities[k] === 'do_it';
    // Letting it add or change entries touches real people's bookings: the stronger confirm.
    const opens =
      (next.create === 'do_it' && list.abilities.create !== 'do_it') ||
      (next.update === 'do_it' && list.abilities.update !== 'do_it');
    return {
      // Its own part: what the bot may do (the Lists screen's switches), not the list's shape.
      part: { ...partOf(list), kind: 'abilities' },
      label: `What the bot may do with ${list.name}`,
      before: abilitiesText(list.abilities),
      after: abilitiesText(next),
      plan: { op: 'abilities', key: list.key, change },
      version: versionOf(list),
      inverse: {
        tool: 'set_list_abilities',
        args: { list: list.key, value: back },
      },
      kind: opens ? 'confirm' : 'change',
    } satisfies ScreenDraft;
  },
  async write(deps, claims, plan) {
    await listsOf(deps)!.setAbilities(
      claims.chatbotId,
      claims.userId,
      plan.key,
      plan.change,
    );
    return {};
  },
  read: readList,
};

/**
 * The bot's lists for the plan's THE BOT: names, details, whose entry, rules and what the bot may
 * do, and how many entries (never an entry). A bot without lists, or a failed read, gives none.
 */
export async function listIndexOf(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<Array<Record<string, unknown>>> {
  const lists = listsOf(deps);
  if (!lists) return [];
  const all = await lists
    .all(claims.chatbotId, claims.userId)
    .catch(() => [] as OwnerListView[]);
  return all.map((l) => ({
    list: l.name,
    details: liveFields(l).map((f) => fieldText(f, true)),
    whose_entry:
      l.fields.find((f) => f.key === l.settings?.person_field)?.label ?? null,
    rules: l.rules.map((r) => ruleText(r, l)),
    bot_may: abilitiesText(l.abilities),
    entries: l.record_count,
  }));
}

export const LIST_SCREEN_TOOLS: ScreenTool[] = [
  createList,
  setList,
  setListField,
  setListRule,
  setListAbilities,
];

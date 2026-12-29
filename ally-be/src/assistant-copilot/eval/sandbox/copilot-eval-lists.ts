import { randomUUID } from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { versionOf } from 'src/bot-draft/home/home-fields';
import { ListConstraintKind, ListFieldType } from 'src/chatbot/enum/list.enum';
import { isContactRelation } from 'src/chatbot/lists/list-fields';
import type {
  ListFieldInput,
  ListFieldPatch,
  ListInput,
  ListPatch,
  ListRuleInput,
} from 'src/chatbot/lists/list-definitions.service';
import type {
  ListAbilities,
  OwnerListView,
} from 'src/chatbot/lists/list-owner.service';
import type { CopilotListsDeps } from 'src/copilot-core/gateway/copilot-deps';
import type { CopilotEvalList } from '../type/copilot-eval.type';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

const invalid = (message: string) =>
  new BadRequestException({ errorCode: 'invalid_value', message });

/**
 * AF2 step 4: one eval run's lists, made up, by the Lists screen's own rules (keys unique, a
 * whose-entry detail linked to a person and fixed once there are entries, add or change on only
 * when a detail lets the bot fill it in). Nothing here reaches a real list.
 */
export class CopilotEvalLists implements CopilotListsDeps {
  private readonly views: OwnerListView[];
  private readonly initial: string;
  private readonly initialAbilities: string;

  constructor(
    seed: CopilotEvalList[] | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.views = (seed ?? []).map((l) => viewOf(l));
    this.initial = versionOf(this.shapes());
    this.initialAbilities = versionOf(this.views.map((l) => l.abilities));
  }

  /** The lists without what the bot may do with them (that is its own part). */
  private shapes() {
    return this.views.map((l) => {
      const rest: Record<string, unknown> = { ...l };
      delete rest.abilities;
      delete rest.agent_read;
      delete rest.agent_write;
      return rest;
    });
  }

  /** The parts the run changed: `list` (settings, details, rules), `abilities`. */
  changed(): string[] {
    return [
      ...(versionOf(this.shapes()) !== this.initial ? ['list'] : []),
      ...(versionOf(this.views.map((l) => l.abilities)) !==
      this.initialAbilities
        ? ['abilities']
        : []),
    ];
  }

  private must(chatbotId: string, key: string): OwnerListView {
    this.assertBot(chatbotId);
    const list = this.views.find((l) => l.key === key && !l.deleted_at);
    if (!list) throw new NotFoundException('List not found');
    return list;
  }

  all = async (chatbotId: string) => {
    this.assertBot(chatbotId);
    return clone(this.views.filter((l) => !l.deleted_at));
  };

  create = async (chatbotId: string, _userId: number, input: ListInput) => {
    this.assertBot(chatbotId);
    if (this.views.some((l) => l.key === input.key && !l.deleted_at))
      throw invalid(`${input.key} is already used`);
    const view = viewOf({ key: input.key, name: input.name, fields: [] });
    for (const f of input.fields ?? []) addFieldTo(view, f);
    // SV3-20: as the real create does, its settings (whose entry it is) after its fields.
    if (input.settings) view.settings = { ...view.settings, ...input.settings };
    this.views.push(view);
    return clone(view);
  };

  remove = async (chatbotId: string, _userId: number, key: string) => {
    const list = this.must(chatbotId, key);
    list.deleted_at = new Date().toISOString();
    return clone(list);
  };

  update = async (
    chatbotId: string,
    _userId: number,
    key: string,
    patch: ListPatch,
  ) => {
    const list = this.must(chatbotId, key);
    if (patch.name !== undefined) {
      if (!patch.name.trim()) throw invalid('The name is empty');
      list.name = patch.name.trim();
    }
    if (patch.settings !== undefined) {
      const person = patch.settings.person_field;
      if (person) {
        const f = list.fields.find((x) => x.key === person);
        if (!f || !isContactRelation(f as never))
          throw invalid('The person field must be a relation to a contact');
      }
      if (
        (list.settings.person_field ?? null) !== (person ?? null) &&
        list.record_count > 0
      )
        throw invalid(
          "The person field can't change once the list has entries",
        );
      list.settings = { ...patch.settings };
    }
    return clone(list);
  };

  addField = async (
    chatbotId: string,
    _userId: number,
    key: string,
    field: ListFieldInput,
  ) => {
    const list = this.must(chatbotId, key);
    if (list.fields.some((f) => f.key === field.key))
      throw invalid(`${field.key} is already used`);
    addFieldTo(list, field);
    return clone(list);
  };

  updateField = async (
    chatbotId: string,
    _userId: number,
    key: string,
    fieldKey: string,
    patch: ListFieldPatch,
  ) => {
    const list = this.must(chatbotId, key);
    const f = list.fields.find((x) => x.key === fieldKey && !x.archived_at);
    if (!f) throw new NotFoundException('Field not found');
    if (patch.label !== undefined) f.label = patch.label;
    if (patch.required !== undefined) f.required = !!patch.required;
    if (patch.options !== undefined) f.options = clone(patch.options);
    if (patch.agent_read !== undefined) f.agent_read = !!patch.agent_read;
    if (patch.agent_write !== undefined) f.agent_write = !!patch.agent_write;
    if (patch.privacy !== undefined) {
      f.privacy = {};
      for (const k of ['masked', 'never_store'] as const)
        if (patch.privacy[k]) f.privacy[k] = true;
    }
    return clone(list);
  };

  archiveField = async (
    chatbotId: string,
    _userId: number,
    key: string,
    fieldKey: string,
  ) => {
    const list = this.must(chatbotId, key);
    const f = list.fields.find((x) => x.key === fieldKey && !x.archived_at);
    if (!f) throw new NotFoundException('Field not found');
    f.archived_at = new Date().toISOString();
    return clone(list);
  };

  addRule = async (
    chatbotId: string,
    _userId: number,
    key: string,
    rule: ListRuleInput,
  ) => {
    const list = this.must(chatbotId, key);
    if (!Object.values(ListConstraintKind).includes(rule.kind))
      throw invalid('Unknown rule');
    list.rules.push({
      id: randomUUID(),
      kind: rule.kind,
      config: clone(rule.config),
    });
    return clone(list);
  };

  removeRule = async (
    chatbotId: string,
    _userId: number,
    key: string,
    ruleId: string,
  ) => {
    const list = this.must(chatbotId, key);
    const i = list.rules.findIndex((r) => r.id === ruleId);
    if (i < 0) throw new NotFoundException('Rule not found');
    list.rules.splice(i, 1);
    return clone(list);
  };

  setAbilities = async (
    chatbotId: string,
    _userId: number,
    key: string,
    change: Partial<ListAbilities>,
  ) => {
    const list = this.must(chatbotId, key);
    const next = { ...list.abilities, ...change };
    const writes = next.create === 'do_it' || next.update === 'do_it';
    if (writes && !list.fields.some((f) => f.agent_write && !f.archived_at))
      throw invalid('no detail lets your good bot fill it in');
    list.abilities = next;
    list.agent_read = next.find === 'do_it';
    list.agent_write = writes;
    return clone(list);
  };
}

function addFieldTo(list: OwnerListView, f: ListFieldInput) {
  list.fields.push({
    key: f.key,
    label: f.label,
    type: f.type,
    options: clone(f.options ?? {}),
    required: !!f.required,
    default: f.default ?? null,
    privacy: clone(f.privacy ?? {}),
    agent_read: f.agent_read ?? list.agent_read,
    agent_write: f.agent_write ?? list.agent_write,
    position: list.fields.length,
    archived_at: null,
  });
}

function viewOf(seed: CopilotEvalList): OwnerListView {
  const abilities: ListAbilities = {
    find: seed.abilities?.find ?? 'never',
    create: seed.abilities?.create ?? 'never',
    update: seed.abilities?.update ?? 'never',
  };
  const view: OwnerListView = {
    id: randomUUID(),
    key: seed.key,
    name: seed.name,
    settings: seed.personField ? { person_field: seed.personField } : {},
    agent_read: abilities.find === 'do_it',
    agent_write: abilities.create === 'do_it' || abilities.update === 'do_it',
    deleted_at: null,
    record_count: seed.records ?? 0,
    fields: [],
    rules: (seed.rules ?? []).map((r) => ({
      id: randomUUID(),
      kind: r.kind as ListConstraintKind,
      config: clone(r.config),
    })),
    abilities,
    time_zone: 'Asia/Kolkata',
  };
  for (const f of seed.fields) {
    addFieldTo(view, {
      key: f.key,
      label: f.label,
      type: f.type as ListFieldType,
      required: f.required,
      ...(f.type === ListFieldType.RELATION
        ? { options: { to: 'contact' } }
        : {}),
      agent_read: true,
      agent_write: f.botFills ?? true,
    });
  }
  return view;
}

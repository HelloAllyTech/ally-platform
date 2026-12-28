import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { versionOf } from 'src/bot-draft/home/home-fields';
import type {
  CopilotBotsDeps,
  CopilotMediaDeps,
  CopilotMediaFile,
  CopilotMediaImage,
  CopilotTemplateCard,
} from 'src/copilot-core/gateway/copilot-deps';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

/** A run's made-up templates, bots and template installs (AF2 step 4: create_bot, use_template). */
export interface CopilotEvalBotsSeed {
  /** The builder's other bots, by name. */
  mine?: string[];
  templates?: CopilotTemplateCard[];
  /** Template names this bot was set up from. */
  installed?: string[];
  /** A newer template version waiting, as the upgrade view shows it. */
  upgrade?: {
    name: string;
    from: number;
    to: number;
    changes: { part: string; label: string; edited: boolean }[];
  } | null;
}

/** One eval run's bots and templates. Nothing here makes a real bot. */
export class CopilotEvalBots implements CopilotBotsDeps {
  private readonly state: Required<CopilotEvalBotsSeed>;
  private readonly initial: string;
  private readonly made: string[] = [];

  constructor(
    seed: CopilotEvalBotsSeed | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.state = {
      mine: clone(seed?.mine ?? []),
      templates: clone(seed?.templates ?? []),
      installed: clone(seed?.installed ?? []),
      upgrade: clone(seed?.upgrade ?? null),
    };
    this.initial = versionOf(this.state as never);
  }

  /** The levers the run changed: `new_bot` when it made one, `template` when it added or upgraded. */
  changed(): string[] {
    return [
      ...(this.made.length ? ['new_bot'] : []),
      ...(versionOf(this.state as never) === this.initial ? [] : ['template']),
    ].filter((v, i, all) => all.indexOf(v) === i);
  }

  mine() {
    return Promise.resolve([...this.state.mine]);
  }

  create(
    _userId: number,
    input: { name: string; description: string; template?: string },
  ) {
    if (this.state.mine.includes(input.name))
      throw new BadRequestException({ message: 'A bot has that name.' });
    if (
      input.template &&
      !this.state.templates.some((t) => t.id === input.template)
    )
      throw new BadRequestException({
        message: 'That template isn’t available.',
      });
    this.state.mine.push(input.name);
    this.made.push(input.name);
    return Promise.resolve({ chatbotId: randomUUID(), name: input.name });
  }

  catalogue(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(clone(this.state.templates));
  }

  installed(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve([...this.state.installed]);
  }

  install(chatbotId: string, _userId: number, templateId: string) {
    this.assertBot(chatbotId);
    const t = this.state.templates.find((x) => x.id === templateId);
    if (!t) throw new NotFoundException('That template isn’t available.');
    this.state.installed.push(t.name);
    const added = t.lists.filter((l) => !l.has).map((l) => l.name);
    for (const l of t.lists) l.has = true;
    return Promise.resolve({ added, skipped: [] as string[] });
  }

  upgradeView(chatbotId: string) {
    this.assertBot(chatbotId);
    const u = this.state.upgrade;
    return Promise.resolve(
      u
        ? { available: true as const, ...clone(u) }
        : { available: false as const },
    );
  }

  upgrade(chatbotId: string) {
    this.assertBot(chatbotId);
    if (!this.state.upgrade)
      throw new BadRequestException({ message: 'No newer version.' });
    this.state.upgrade = null;
    return Promise.resolve();
  }
}

/** A run's made-up media files, own documents and chat page images. */
export interface CopilotEvalMediaSeed {
  files?: CopilotMediaFile[];
  documents?: { id: string; title: string; isPdf: boolean }[];
  images?: CopilotMediaImage[];
  /** A live bot keeps a removed file until Publish (restorable); a draft's is gone at once. */
  live?: boolean;
}

/** One eval run's Media screen. Nothing here reaches a real file. */
export class CopilotEvalMedia implements CopilotMediaDeps {
  private readonly items: CopilotMediaFile[];
  private readonly docs: { id: string; title: string; isPdf: boolean }[];
  private readonly imgs: (CopilotMediaImage & { removed?: boolean })[];
  private readonly live: boolean;
  private readonly initial: string;

  constructor(
    seed: CopilotEvalMediaSeed | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.items = clone(seed?.files ?? []);
    this.docs = clone(seed?.documents ?? []);
    this.imgs = clone(seed?.images ?? []);
    this.live = !!seed?.live;
    this.initial = versionOf(this.items as never);
    this.initialImages = versionOf(this.imgs as never);
  }

  private readonly initialImages: string;

  /** `media` when a file changed, `branding` when an image did. */
  changed(): string[] {
    return [
      ...(versionOf(this.items as never) === this.initial ? [] : ['media']),
      ...(versionOf(this.imgs as never) === this.initialImages
        ? []
        : ['branding']),
    ];
  }

  private file(chatbotId: string, id: string) {
    this.assertBot(chatbotId);
    const f = this.items.find((x) => x.id === id);
    if (!f) throw new NotFoundException('No such file.');
    return f;
  }

  files(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(clone(this.items));
  }

  documents(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(
      this.docs.map((d) => ({
        ...d,
        alreadyAdded: this.items.some((f) => f.id === `doc-${d.id}`),
      })),
    );
  }

  edit(
    chatbotId: string,
    _userId: number,
    id: string,
    patch: Record<string, unknown>,
  ) {
    const f = this.file(chatbotId, id);
    if (patch.sendWhen !== undefined && String(patch.sendWhen).length > 160)
      throw new BadRequestException({
        message: 'Keep "send when" under 160 characters.',
      });
    Object.assign(f, patch);
    return Promise.resolve();
  }

  remove(chatbotId: string, _userId: number, id: string) {
    const f = this.file(chatbotId, id);
    if (this.live && f.status !== 'new') f.status = 'removed';
    else this.items.splice(this.items.indexOf(f), 1);
    return Promise.resolve();
  }

  restore(chatbotId: string, _userId: number, id: string) {
    const f = this.file(chatbotId, id);
    f.status = 'live';
    return Promise.resolve();
  }

  fromDocument(chatbotId: string, _userId: number, documentId: string) {
    this.assertBot(chatbotId);
    const d = this.docs.find((x) => x.id === documentId);
    if (!d) throw new NotFoundException('No such document');
    const file: CopilotMediaFile = {
      id: `doc-${d.id}`,
      kind: 'document',
      title: d.title,
      sendWhen: '',
      caption: null,
      altText: null,
      languages: [],
      active: false,
      status: 'new',
    };
    this.items.push(file);
    return Promise.resolve({ id: file.id });
  }

  images(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(
      this.imgs
        .filter((i) => !i.removed)
        .map((i) => ({
          id: i.id,
          kind: i.kind,
          alt: i.alt,
          fileName: i.fileName,
        })),
    );
  }

  image(chatbotId: string, _userId: number, id: string) {
    this.assertBot(chatbotId);
    const i = this.imgs.find((x) => x.id === id && x.removed);
    return Promise.resolve(
      i ? { id: i.id, kind: i.kind, alt: i.alt, fileName: i.fileName } : null,
    );
  }

  setAlt(chatbotId: string, _userId: number, id: string, alt: string) {
    this.assertBot(chatbotId);
    const i = this.imgs.find((x) => x.id === id && !x.removed);
    if (!i) throw new NotFoundException();
    i.alt = alt.trim().slice(0, 300);
    return Promise.resolve();
  }

  detachImage(chatbotId: string, _userId: number, id: string) {
    this.assertBot(chatbotId);
    const i = this.imgs.find((x) => x.id === id);
    if (!i) throw new NotFoundException();
    i.removed = true;
    return Promise.resolve();
  }

  restoreImage(chatbotId: string, _userId: number, id: string) {
    this.assertBot(chatbotId);
    const i = this.imgs.find((x) => x.id === id);
    if (!i) throw new NotFoundException();
    i.removed = false;
    return Promise.resolve();
  }
}

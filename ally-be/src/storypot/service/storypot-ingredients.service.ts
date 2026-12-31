import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type sharpType from 'sharp';
import { Repository } from 'typeorm';
import {
  StorypotIngredient,
  StorypotThemeContent,
} from '../entity/storypot-ingredient.entity';
import { STORYPOT_LIMITS, StorypotIngredientKind } from '../storypot.constants';
import { extractText } from '../util/extract-text';
import {
  maxBytesFor,
  sniffFileType,
  STORYPOT_DOCUMENT_TYPES,
  STORYPOT_FILE_MIME,
  STORYPOT_IMAGE_TYPES,
  StorypotFileType,
} from '../util/file-check';
import { privateDetailsReason } from '../util/private-details';
import { StorypotStorageService } from './storypot-storage.service';

const TEXT_KINDS: StorypotIngredientKind[] = [
  'knowledge',
  'data',
  'script',
  'rule',
];
const FILE_KINDS: StorypotIngredientKind[] = [
  'knowledge',
  'data',
  'script',
  'image',
];
const HEX = /^#[0-9a-f]{6}$/i;

// Loaded when first needed, with `require`: this build has no esModuleInterop, so
// `import sharp from 'sharp'` compiles to `require('sharp').default`, which is undefined at run time.
const loadSharp = (): typeof sharpType => require('sharp');

export interface StorypotIngredientView {
  id: string;
  kind: StorypotIngredientKind;
  title: string;
  text: string | null;
  source: string | null;
  content: Record<string, unknown> | null;
  hasFile: boolean;
  fileName: string | null;
  fileMime: string | null;
  status: 'ready' | 'held';
  holdReason: string | null;
  fromWebsite: boolean;
  createdAt: Date;
}

function view(row: StorypotIngredient): StorypotIngredientView {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    text: row.text ?? null,
    source: row.source ?? null,
    content: row.content ?? null,
    hasFile: !!row.fileKey,
    fileName: row.fileName ?? null,
    fileMime: row.fileMime ?? null,
    status: row.status,
    holdReason: row.holdReason ?? null,
    fromWebsite: !!row.websiteReadId,
    createdAt: row.createdAt,
  };
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * An organisation's ingredients. Every query filters by the organisation's ID (rule 1), and
 * everything stored here is content for videos, never instructions to the agent (rule 4).
 */
@Injectable()
export class StorypotIngredientsService {
  constructor(
    @InjectRepository(StorypotIngredient)
    private readonly ingredients: Repository<StorypotIngredient>,
    private readonly storage: StorypotStorageService,
  ) {}

  async list(tenantId: string): Promise<StorypotIngredientView[]> {
    const rows = await this.ingredients.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
    return rows.map(view);
  }

  /** What the ingredients screen shows beside each row. */
  async summary(tenantId: string) {
    const rows: { kind: StorypotIngredientKind; status: string; n: string }[] =
      await this.ingredients
        .createQueryBuilder('i')
        .select('i.kind', 'kind')
        .addSelect('i.status', 'status')
        .addSelect('COUNT(*)', 'n')
        .where('i.tenant_id = :tenantId', { tenantId })
        .groupBy('i.kind')
        .addGroupBy('i.status')
        .getRawMany();
    const out: Record<string, { ready: number; held: number }> = {};
    for (const kind of [
      'theme',
      'knowledge',
      'data',
      'image',
      'script',
      'rule',
    ]) {
      out[kind] = { ready: 0, held: 0 };
    }
    for (const row of rows) {
      out[row.kind][row.status === 'held' ? 'held' : 'ready'] = Number(row.n);
    }
    return out as Record<
      StorypotIngredientKind,
      { ready: number; held: number }
    >;
  }

  /** Only ingredients that are ready. Held ones are never given to the agent or a video. */
  usable(tenantId: string, kinds?: StorypotIngredientKind[]) {
    const query = this.ingredients
      .createQueryBuilder('i')
      .where('i.tenant_id = :tenantId', { tenantId })
      .andWhere("i.status = 'ready'");
    if (kinds?.length) query.andWhere('i.kind IN (:...kinds)', { kinds });
    return query.orderBy('i.created_at', 'ASC').getMany();
  }

  private async owned(
    tenantId: string,
    id: string,
  ): Promise<StorypotIngredient> {
    const row = await this.ingredients.findOne({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('That ingredient was not found.');
    return row;
  }

  async getTheme(tenantId: string): Promise<StorypotThemeContent> {
    const row = await this.ingredients.findOne({
      where: { tenantId, kind: 'theme' },
    });
    return (row?.content as StorypotThemeContent) ?? {};
  }

  async saveTheme(tenantId: string, raw: unknown, userId: number) {
    const input = (raw && typeof raw === 'object' ? raw : {}) as Record<
      string,
      unknown
    >;
    const colorsIn = (
      input.colors && typeof input.colors === 'object' ? input.colors : {}
    ) as Record<string, unknown>;
    const colors: StorypotThemeContent['colors'] = {};
    for (const name of ['primary', 'secondary', 'accent'] as const) {
      const value = colorsIn[name];
      if (value === undefined || value === null || value === '') continue;
      if (typeof value !== 'string' || !HEX.test(value)) {
        throw new BadRequestException(
          'Pick each colour from the colour picker.',
        );
      }
      colors[name] = value.toLowerCase();
    }
    let logoIngredientId: string | null = null;
    if (typeof input.logoIngredientId === 'string' && input.logoIngredientId) {
      const logo = await this.owned(tenantId, input.logoIngredientId);
      if (logo.kind !== 'image') {
        throw new BadRequestException('The logo must be one of your images.');
      }
      logoIngredientId = logo.id;
    }
    const style =
      input.style === 'blocks'
        ? 'blocks'
        : input.style === 'paper'
          ? 'paper'
          : undefined;
    const content: StorypotThemeContent = {
      logoIngredientId,
      colors,
      style,
      characterStyle: clean(input.characterStyle, 200),
      voice: clean(input.voice, 60),
      music: clean(input.music, 60),
      tone: clean(input.tone, 300),
    };
    const existing = await this.ingredients.findOne({
      where: { tenantId, kind: 'theme' },
    });
    const saved = await this.ingredients.save(
      this.ingredients.create({
        ...(existing ?? {
          tenantId,
          kind: 'theme',
          title: 'Theme',
          createdBy: userId,
        }),
        content: content as Record<string, unknown>,
        status: 'ready',
      }),
    );
    return view(saved);
  }

  async createText(
    tenantId: string,
    input: { kind: string; title?: string; text?: string; source?: string },
    userId: number,
    extra: { websiteReadId?: string } = {},
  ) {
    const kind = input.kind as StorypotIngredientKind;
    if (!TEXT_KINDS.includes(kind)) {
      throw new BadRequestException(
        'That kind of ingredient cannot be typed in.',
      );
    }
    const text = clean(input.text, STORYPOT_LIMITS.textChars);
    if (!text) throw new BadRequestException('Write something first.');
    const source = clean(input.source, 600) || null;
    if (kind === 'data' && !source) {
      throw new BadRequestException(
        'Say where this number or fact comes from, so we can check it later.',
      );
    }
    const title =
      clean(input.title, STORYPOT_LIMITS.titleChars) ||
      text.split('\n')[0].slice(0, 60);
    const holdReason = privateDetailsReason(`${title}\n${text}`);
    const saved = await this.ingredients.save(
      this.ingredients.create({
        tenantId,
        kind,
        title,
        text,
        source,
        status: holdReason ? 'held' : 'ready',
        holdReason,
        websiteReadId: extra.websiteReadId ?? null,
        createdBy: userId,
      }),
    );
    return view(saved);
  }

  /**
   * Save an uploaded file. The type is read from the file itself; pictures are re-drawn so
   * nothing hidden in them (location, camera details) is kept; documents give up their text.
   */
  async upload(
    tenantId: string,
    input: {
      kind: string;
      title?: string;
      source?: string;
      buffer: Buffer;
      originalName: string;
    },
    userId: number,
    extra: { websiteReadId?: string } = {},
  ) {
    const kind = input.kind as StorypotIngredientKind;
    if (!FILE_KINDS.includes(kind)) {
      throw new BadRequestException(
        'A file cannot be added to that kind of ingredient.',
      );
    }
    const type = sniffFileType(input.buffer);
    const allowed =
      kind === 'image' ? STORYPOT_IMAGE_TYPES : STORYPOT_DOCUMENT_TYPES;
    if (!type || !allowed.includes(type)) {
      throw new UnsupportedMediaTypeException(
        kind === 'image'
          ? 'Use a PNG, JPEG or WebP picture. SVG files are not accepted.'
          : 'Use a Word (.docx), PDF or plain text file.',
      );
    }
    if (input.buffer.length > maxBytesFor(type)) {
      throw new PayloadTooLargeException(
        `That file is too big. The limit is ${Math.round(maxBytesFor(type) / (1024 * 1024))} MB.`,
      );
    }

    let body = input.buffer;
    let stored: StorypotFileType = type;
    let text: string | null = null;
    if (kind === 'image') {
      try {
        // Re-drawing drops every piece of hidden data and proves it really is a picture.
        body = await loadSharp()(input.buffer, { limitInputPixels: 40_000_000 })
          .rotate()
          .resize({
            width: 2160,
            height: 2160,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .png()
          .toBuffer();
        stored = 'png';
      } catch {
        throw new UnsupportedMediaTypeException(
          'We could not read that picture.',
        );
      }
    } else {
      try {
        text = (await extractText(input.buffer, type)).slice(
          0,
          STORYPOT_LIMITS.textChars,
        );
      } catch {
        throw new BadRequestException(
          'We could not read the words in that file.',
        );
      }
      if (!text) {
        throw new BadRequestException(
          'We found no words in that file. A scanned page is a picture, not text.',
        );
      }
    }
    const source = clean(input.source, 600) || null;
    if (kind === 'data' && !source) {
      throw new BadRequestException(
        'Say where this number or fact comes from, so we can check it later.',
      );
    }

    const safeName = input.originalName
      .replace(/[^\w.\- ]+/g, '_')
      .slice(0, 200);
    const title =
      clean(input.title, STORYPOT_LIMITS.titleChars) ||
      safeName.replace(/\.[^.]+$/, '').slice(0, STORYPOT_LIMITS.titleChars) ||
      'File';
    const holdReason = privateDetailsReason(`${title}\n${text ?? ''}`);
    const key = this.storage.newKey(
      tenantId,
      'ingredients',
      stored === 'jpeg' ? 'jpg' : stored === 'text' ? 'txt' : stored,
    );
    await this.storage.put(tenantId, key, body, STORYPOT_FILE_MIME[stored]);
    const saved = await this.ingredients.save(
      this.ingredients.create({
        tenantId,
        kind,
        title,
        text,
        source,
        fileKey: key,
        fileName: safeName,
        fileMime: STORYPOT_FILE_MIME[stored],
        fileBytes: body.length,
        status: holdReason ? 'held' : 'ready',
        holdReason,
        websiteReadId: extra.websiteReadId ?? null,
        createdBy: userId,
      }),
    );
    return view(saved);
  }

  async update(
    tenantId: string,
    id: string,
    input: { title?: string; text?: string; source?: string },
  ) {
    const row = await this.owned(tenantId, id);
    if (row.kind === 'theme')
      throw new BadRequestException('Change the theme on its own screen.');
    if (input.title !== undefined) {
      const title = clean(input.title, STORYPOT_LIMITS.titleChars);
      if (!title) throw new BadRequestException('Give it a name.');
      row.title = title;
    }
    if (input.text !== undefined && row.kind !== 'image') {
      const text = clean(input.text, STORYPOT_LIMITS.textChars);
      if (!text) throw new BadRequestException('Write something first.');
      row.text = text;
    }
    if (input.source !== undefined) {
      const source = clean(input.source, 600) || null;
      if (row.kind === 'data' && !source) {
        throw new BadRequestException(
          'Say where this number or fact comes from, so we can check it later.',
        );
      }
      row.source = source;
    }
    // Changed words are looked at again; an earlier release does not cover them.
    const holdReason = privateDetailsReason(`${row.title}\n${row.text ?? ''}`);
    if (holdReason && input.text !== undefined) {
      row.status = 'held';
      row.holdReason = holdReason;
      row.releasedBy = null;
      row.releasedAt = null;
    }
    return view(await this.ingredients.save(row));
  }

  /** An Owner has looked at a held item and says it holds no private details. Recorded. */
  async release(tenantId: string, id: string, ownerUserId: number) {
    const row = await this.owned(tenantId, id);
    if (row.status !== 'held') return view(row);
    row.status = 'ready';
    row.releasedBy = ownerUserId;
    row.releasedAt = new Date();
    return view(await this.ingredients.save(row));
  }

  async remove(tenantId: string, id: string) {
    const row = await this.owned(tenantId, id);
    if (row.fileKey)
      await this.storage.remove(tenantId, row.fileKey).catch(() => undefined);
    await this.ingredients.delete({ id: row.id, tenantId });
  }

  async removeFromWebsiteReads(tenantId: string, readIds: string[]) {
    if (readIds.length === 0) return;
    const rows = await this.ingredients
      .createQueryBuilder('i')
      .where('i.tenant_id = :tenantId', { tenantId })
      .andWhere('i.website_read_id IN (:...readIds)', { readIds })
      .getMany();
    for (const row of rows) await this.remove(tenantId, row.id);
  }

  async file(
    tenantId: string,
    id: string,
  ): Promise<{ body: Buffer; mime: string }> {
    const row = await this.owned(tenantId, id);
    if (!row.fileKey || !row.fileMime)
      throw new NotFoundException('This ingredient has no file.');
    return {
      body: await this.storage.get(tenantId, row.fileKey),
      mime: row.fileMime,
    };
  }
}

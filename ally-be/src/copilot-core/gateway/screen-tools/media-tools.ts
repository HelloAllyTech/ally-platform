import { versionOf } from 'src/bot-draft/home/home-fields';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type {
  CopilotCoreDeps,
  CopilotMediaDeps,
  CopilotMediaFile,
} from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  objectOf,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md, media): set_media. The Media screen's files (what the bot may send,
 * and when) and the chat page's images: change a file's title, "send this when…" line, caption,
 * alt text, languages or switch; remove one (restorable while the screen allows it); add one of
 * the bot's own PDFs; change an image's alt text, remove or restore it. Uploading a file stays by
 * hand: it comes from the person's own device.
 */
export const MEDIA_TOOLS = ['set_media'] as const;

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

const refusalOf = (error: unknown): ScreenRefusal => {
  const e = error as { response?: { message?: unknown }; message?: unknown };
  const said = e?.response?.message ?? e?.message;
  const text = Array.isArray(said) ? said.join(' ') : String(said ?? '');
  return refuse(text.slice(0, 300) || 'The Media screen refused that.');
};

const mediaOf = (deps: CopilotCoreDeps): CopilotMediaDeps | null =>
  deps.media ?? null;

/** The fields a file's change may set, by the screen's names (and plain words for them). */
const FILE_FIELDS: Record<string, keyof CopilotMediaFile> = {
  title: 'title',
  send_when: 'sendWhen',
  sendwhen: 'sendWhen',
  when: 'sendWhen',
  caption: 'caption',
  alt: 'altText',
  alt_text: 'altText',
  alttext: 'altText',
  languages: 'languages',
  on: 'active',
  active: 'active',
};

/** A file as the card shows it. */
const fileText = (f: CopilotMediaFile) =>
  [
    `${f.title} (${f.kind})`,
    f.sendWhen ? `send when: ${f.sendWhen}` : 'no "send when" line yet',
    f.caption ? `caption: ${f.caption}` : '',
    f.altText ? `alt: ${f.altText}` : '',
    f.languages?.length ? `languages: ${f.languages.join(', ')}` : '',
    f.active ? 'on' : 'off',
  ]
    .filter(Boolean)
    .join(' · ');

const filesShown = (files: readonly CopilotMediaFile[]) =>
  files
    .filter((f) => f.status !== 'removed')
    .map(fileText)
    .sort();

const imageText = (i: { kind: string; alt: string; fileName: string }) =>
  `${i.kind}: ${i.fileName}${i.alt ? ` · alt: ${i.alt}` : ''}`;

const IMAGE_OPS = ['image_alt', 'remove_image', 'restore_image'];

async function readMedia(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  plan: Record<string, any>,
): Promise<ScreenRead> {
  const media = mediaOf(deps)!;
  const shown = IMAGE_OPS.includes(String(plan.op))
    ? (await media.images(claims.chatbotId, claims.userId))
        .map(imageText)
        .sort()
    : filesShown(await media.files(claims.chatbotId, claims.userId));
  return { shown, version: versionOf({ shown } as never) };
}

function fileNamed(
  files: readonly CopilotMediaFile[],
  named: unknown,
): CopilotMediaFile | ScreenRefusal {
  const wanted = str(named, 120);
  if (!wanted) return refuse('Which file? Give its title.');
  const found =
    files.find((f) => f.id === wanted) ??
    files.find((f) => sameWords(f.title, wanted));
  if (found) return found;
  return refuse(
    files.length
      ? `No file "${wanted}". Files: ${files.map((f) => f.title).join(', ')}.`
      : 'This bot has no media files yet: upload one on the Media screen.',
    'gone',
  );
}

const setMedia: ScreenTool = {
  name: 'set_media',
  async propose(deps, claims, args) {
    const media = mediaOf(deps);
    if (!media) return refuse('Media is not on for this bot.', 'refused');
    const op = str(args.op, 20).toLowerCase();
    const card = (
      kind: string,
      label: string,
      before: string[],
      after: string[],
      plan: Record<string, unknown>,
      inverse: Record<string, unknown> | null,
      noUndo?: string,
    ) => ({
      part: {
        kind,
        key: kind,
        label: kind === 'images' ? 'Images' : 'Media',
      },
      label,
      before,
      after,
      plan,
      version: versionOf({ shown: before } as never),
      inverse: inverse ? { tool: 'set_media', args: inverse } : null,
      ...(noUndo ? { noUndo } : {}),
    });
    try {
      if (IMAGE_OPS.includes(op)) {
        const images = await media.images(claims.chatbotId, claims.userId);
        const before = images.map(imageText).sort();
        if (op === 'restore_image') {
          const id = str(args.title ?? args.name, 60);
          const image = id
            ? await media.image(claims.chatbotId, claims.userId, id)
            : null;
          if (!image)
            return refuse('That image can no longer be restored.', 'gone');
          return card(
            'images',
            `Bring back the image ${image.fileName}`,
            before,
            [...images, image].map(imageText).sort(),
            { op, id: image.id },
            { op: 'remove_image', title: image.id },
          );
        }
        const wanted = str(args.title ?? args.name, 120);
        const image =
          images.find((i) => i.id === wanted) ??
          images.find(
            (i) => sameWords(i.fileName, wanted) || sameWords(i.kind, wanted),
          );
        if (!image)
          return refuse(
            images.length
              ? `Which image? ${images.map((i) => imageText(i)).join('; ')}.`
              : 'The chat page has no images.',
            'gone',
          );
        if (op === 'remove_image')
          return card(
            'images',
            `Remove the image ${image.fileName}`,
            before,
            images
              .filter((i) => i.id !== image.id)
              .map(imageText)
              .sort(),
            { op, id: image.id },
            { op: 'restore_image', title: image.id },
          );
        const alt = str(args.text ?? args.value, 300);
        if (!alt) return refuse('Give the words that describe the image.');
        if (alt === image.alt)
          return refuse('It says that already.', 'unchanged');
        return card(
          'images',
          `Describe the image ${image.fileName}`,
          before,
          images
            .map((i) => imageText(i.id === image.id ? { ...i, alt } : i))
            .sort(),
          { op, id: image.id, alt },
          { op: 'image_alt', title: image.id, text: image.alt },
        );
      }

      const files = await media.files(claims.chatbotId, claims.userId);
      const before = filesShown(files);

      if (op === 'add_document') {
        const docs = await media.documents(claims.chatbotId, claims.userId);
        const wanted = str(args.title ?? args.name, 200);
        const doc =
          docs.find((d) => d.id === wanted) ??
          docs.find((d) => sameWords(d.title, wanted));
        if (!doc)
          return refuse(
            docs.length
              ? `Which document? ${docs
                  .filter((d) => d.isPdf)
                  .map((d) => d.title)
                  .join(', ')}.`
              : 'The bot has no documents of its own to add.',
            'gone',
          );
        if (!doc.isPdf) return refuse('Only a PDF can be added to Media.');
        if (doc.alreadyAdded)
          return refuse(`"${doc.title}" is in Media already.`, 'unchanged');
        const added: CopilotMediaFile = {
          id: 'new',
          kind: 'document',
          title: doc.title,
          sendWhen: '',
          caption: null,
          altText: null,
          languages: [],
          active: false,
          status: 'new',
        };
        return card(
          'media',
          `Add "${doc.title}" to Media`,
          before,
          [...before, fileText(added)].sort(),
          { op, documentId: doc.id },
          null,
        );
      }

      const file = fileNamed(files, args.title ?? args.name);
      if ('refused' in file) return file;

      if (op === 'restore') {
        if (file.status !== 'removed')
          return refuse(`"${file.title}" isn't removed.`, 'unchanged');
        return card(
          'media',
          `Bring back "${file.title}"`,
          before,
          [...before, fileText({ ...file, status: 'live' })].sort(),
          { op, id: file.id },
          { op: 'remove', title: file.id },
        );
      }
      if (file.status === 'removed')
        return refuse(
          `"${file.title}" is removed: bring it back first.`,
          'gone',
        );

      if (op === 'remove')
        return card(
          'media',
          `Remove "${file.title}" from Media`,
          before,
          filesShown(files.filter((f) => f.id !== file.id)),
          { op, id: file.id },
          // A live bot keeps it until Publish (restorable); a draft's is gone at once.
          null,
          'On a bot that isn’t live, a removed file is gone: upload it again on Media.',
        );

      if (op === 'edit') {
        const given = objectOf(args.value);
        if (!given) return refuse('Give what changes, as {"send_when": "…"}.');
        const patch: Record<string, unknown> = {};
        const old: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(given)) {
          const key = FILE_FIELDS[k.toLowerCase().replace(/[\s-]+/g, '_')];
          if (!key)
            return refuse(
              `A file has a title, send_when, caption, alt, languages and on.`,
            );
          const value =
            key === 'active'
              ? v === true || v === 'on' || v === 'true'
              : key === 'languages'
                ? (Array.isArray(v) ? v : String(v).split(','))
                    .map((l) => String(l).trim())
                    .filter(Boolean)
                : v === null
                  ? null
                  : String(v);
          patch[key] = value;
          old[k] = file[key] ?? null;
        }
        const next = { ...file, ...patch } as CopilotMediaFile;
        if (fileText(next) === fileText(file))
          return refuse('It says that already.', 'unchanged');
        return card(
          'media',
          `Change "${file.title}"`,
          before,
          filesShown(files.map((f) => (f.id === file.id ? next : f))),
          { op, id: file.id, patch },
          { op: 'edit', title: file.id, value: JSON.stringify(old) },
        );
      }
    } catch (error) {
      return refusalOf(error);
    }
    return refuse(
      'Change a file, remove or bring one back, add a PDF of the bot’s, or change an image.',
    );
  },
  async write(deps, claims, plan) {
    const media = mediaOf(deps)!;
    const { chatbotId, userId } = claims;
    const id = String(plan.id ?? '');
    switch (plan.op) {
      case 'edit':
        await media.edit(chatbotId, userId, id, plan.patch ?? {});
        return {};
      case 'remove': {
        await media.remove(chatbotId, userId, id);
        // Still listed, as removed: it waits for Publish and can come back.
        const still = (await media.files(chatbotId, userId)).some(
          (f) => f.id === id && f.status === 'removed',
        );
        return still
          ? {
              inverse: {
                tool: 'set_media',
                args: { op: 'restore', title: id },
              },
            }
          : {};
      }
      case 'restore':
        await media.restore(chatbotId, userId, id);
        return {};
      case 'add_document': {
        const added = await media.fromDocument(
          chatbotId,
          userId,
          String(plan.documentId),
        );
        return {
          inverse: {
            tool: 'set_media',
            args: { op: 'remove', title: added.id },
          },
        };
      }
      case 'image_alt':
        await media.setAlt(chatbotId, userId, id, String(plan.alt ?? ''));
        return {};
      case 'remove_image':
        await media.detachImage(chatbotId, userId, id);
        return {};
      case 'restore_image':
        await media.restoreImage(chatbotId, userId, id);
        return {};
    }
    throw new Error(`set_media: unknown op ${String(plan.op)}`);
  },
  read: (deps, claims, plan) => readMedia(deps, claims, plan),
};

export const MEDIA_SCREEN_TOOLS: ScreenTool[] = [setMedia];

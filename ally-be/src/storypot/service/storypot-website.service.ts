import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import {
  StorypotWebsiteFound,
  StorypotWebsiteRead,
} from '../entity/storypot-website-read.entity';
import { STORYPOT_LIMITS } from '../storypot.constants';
import {
  pageColors,
  pageLogoUrl,
  pageText,
  pageTitle,
  robotsAllows,
  sameSiteLinks,
  siteName,
  stylesheetUrls,
} from '../util/html';
import {
  assertPublicUrl,
  FetchFailedError,
  safeFetch,
  UnsafeAddressError,
} from '../util/safe-fetch';
import { StorypotIngredientsService } from './storypot-ingredients.service';
import { StorypotSettingsService } from './storypot-settings.service';

const AGENT = 'AllyStorypotBot';
const PAUSE_MS = 300;
const STALE_MS = 3 * 60 * 1000;

function readView(row: StorypotWebsiteRead) {
  return {
    id: row.id,
    url: row.url,
    status: row.status,
    found: row.found ?? null,
    error: row.error ?? null,
    createdAt: row.createdAt,
  };
}

/**
 * Reads an organisation's public website (rule 11): public http/https pages only, private and
 * local addresses refused on every redirect, robots.txt respected, a fixed number of pages and
 * a fixed size for each. What it finds becomes knowledge ingredients and theme suggestions.
 */
@Injectable()
export class StorypotWebsiteService {
  private readonly logger = LoggerService.getInstance(
    StorypotWebsiteService.name,
  );

  constructor(
    @InjectRepository(StorypotWebsiteRead)
    private readonly reads: Repository<StorypotWebsiteRead>,
    private readonly ingredients: StorypotIngredientsService,
    private readonly settings: StorypotSettingsService,
  ) {}

  async latest(tenantId: string) {
    const row = await this.reads.findOne({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
    if (!row) return null;
    if (
      row.status === 'reading' &&
      Date.now() - row.createdAt.getTime() > STALE_MS
    ) {
      // The server restarted mid-read. Say so plainly instead of spinning for ever.
      row.status = 'failed';
      row.error = 'The reading was interrupted. Please try again.';
      await this.reads.save(row);
    }
    return readView(row);
  }

  async get(tenantId: string, id: string) {
    const row = await this.reads.findOne({ where: { id, tenantId } });
    if (!row)
      throw new NotFoundException('That website reading was not found.');
    return readView(row);
  }

  async start(tenantId: string, rawUrl: string, userId: number) {
    const switches = await this.settings.get('switches');
    if (!switches.websiteReading) {
      throw new ServiceUnavailableException(
        'Website reading is switched off right now. You can still add notes and files.',
      );
    }
    let text = (rawUrl ?? '').trim();
    if (text && !/^[a-z][a-z0-9+.-]*:\/\//i.test(text))
      text = `https://${text}`;
    let url: URL;
    try {
      url = assertPublicUrl(text);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    const busy = await this.reads.count({
      where: {
        tenantId,
        status: 'reading',
        createdAt: MoreThan(new Date(Date.now() - STALE_MS)),
      },
    });
    if (busy > 0) {
      throw new ConflictException(
        'We are still reading your website. Give it a moment.',
      );
    }
    const row = await this.reads.save(
      this.reads.create({
        tenantId,
        url: url.toString().slice(0, 600),
        status: 'reading',
        createdBy: userId,
      }),
    );
    // Not awaited: the screen shows "Reading…" and asks again.
    void this.run(row, userId).catch((error) =>
      this.logger.error('Storypot website read crashed', error),
    );
    return readView(row);
  }

  private async run(row: StorypotWebsiteRead, userId: number): Promise<void> {
    const tenantId = row.tenantId;
    try {
      const start = new URL(row.url);
      const allows = await this.robots(start);

      const found: StorypotWebsiteFound = {
        colors: [],
        logoUrl: null,
        siteName: null,
        pages: [],
        skipped: [],
      };
      const queue: string[] = [start.toString()];
      const seen = new Set<string>();
      const pages: { url: string; title: string; text: string }[] = [];
      let fetches = 0;

      while (queue.length > 0 && pages.length < STORYPOT_LIMITS.websitePages) {
        // A hard stop on requests, whatever the site links to.
        if (fetches >= STORYPOT_LIMITS.websitePages * 2) break;
        const next = queue.shift() as string;
        const key = next.replace(/\/$/, '');
        if (seen.has(key)) continue;
        seen.add(key);
        const target = new URL(next);
        if (!allows(`${target.pathname}${target.search}`)) {
          found.skipped.push({
            url: next,
            reason: 'The website asks robots not to read this page.',
          });
          continue;
        }
        if (fetches > 0) await new Promise((r) => setTimeout(r, PAUSE_MS));
        fetches++;
        let res;
        try {
          res = await safeFetch(next);
        } catch (error) {
          if (pages.length === 0 && fetches === 1) throw error;
          found.skipped.push({ url: next, reason: (error as Error).message });
          continue;
        }
        if (res.status >= 400) {
          if (pages.length === 0 && fetches === 1) {
            throw new FetchFailedError(
              res.status === 401 || res.status === 403
                ? 'That website does not let us read it.'
                : 'That page could not be opened.',
            );
          }
          continue;
        }
        if (!/text\/html|application\/xhtml/i.test(res.contentType)) continue;
        const finalUrl = new URL(res.url);
        if (finalUrl.hostname !== start.hostname && pages.length > 0) continue;
        const html = res.body.toString('utf8');
        const text = pageText(html, STORYPOT_LIMITS.websiteTextCharsPerPage);
        if (pages.length === 0) {
          found.colors = pageColors(html, await this.linkedCss(html, finalUrl));
          found.logoUrl = pageLogoUrl(html, finalUrl);
          found.siteName = siteName(html);
          for (const link of sameSiteLinks(html, finalUrl)) queue.push(link);
        }
        if (text.length < 80) continue;
        pages.push({
          url: res.url,
          title: pageTitle(html) || finalUrl.pathname || finalUrl.hostname,
          text,
        });
      }

      if (pages.length === 0) {
        throw new FetchFailedError(
          'We could not find any words to read on that website.',
        );
      }

      // A fresh read of the same site replaces what the last read of it brought in.
      const earlier = await this.reads.find({
        where: { tenantId },
        select: ['id', 'url'],
      });
      const sameSite = earlier
        .filter((r) => r.id !== row.id)
        .filter((r) => {
          try {
            return new URL(r.url).hostname === start.hostname;
          } catch {
            return false;
          }
        })
        .map((r) => r.id);
      await this.ingredients.removeFromWebsiteReads(tenantId, sameSite);

      for (const page of pages) {
        await this.ingredients.createText(
          tenantId,
          {
            kind: 'knowledge',
            title: page.title,
            text: page.text,
            source: page.url,
          },
          userId,
          { websiteReadId: row.id },
        );
        found.pages.push({ url: page.url, title: page.title });
      }
      if (found.logoUrl)
        await this.saveLogo(tenantId, found.logoUrl, userId, row.id);

      row.status = 'done';
      row.found = found;
      row.error = null;
      await this.reads.save(row);
    } catch (error) {
      row.status = 'failed';
      row.error =
        error instanceof UnsafeAddressError || error instanceof FetchFailedError
          ? error.message.slice(0, 300)
          : 'Something went wrong while reading the website. Please try again.';
      if (
        !(error instanceof UnsafeAddressError) &&
        !(error instanceof FetchFailedError)
      ) {
        this.logger.error('Storypot website read failed', error);
      }
      await this.reads.save(row);
    }
  }

  private async robots(start: URL): Promise<(path: string) => boolean> {
    let res;
    try {
      res = await safeFetch(`${start.protocol}//${start.host}/robots.txt`, {
        maxBytes: 200 * 1024,
      });
    } catch (error) {
      if (error instanceof UnsafeAddressError) throw error;
      throw new FetchFailedError('We could not reach that website.');
    }
    // No robots.txt means no rules. A server error means we cannot know, so we do not read.
    if (res.status >= 500) {
      throw new FetchFailedError(
        'That website is not answering properly right now. Please try again later.',
      );
    }
    if (res.status >= 400) return () => true;
    return robotsAllows(res.body.toString('utf8'), AGENT);
  }

  /** The text of the page's first two stylesheets, only to count colours. Never fails the reading. */
  private async linkedCss(html: string, base: URL): Promise<string> {
    let css = '';
    for (const url of stylesheetUrls(html, base).slice(0, 2)) {
      try {
        const res = await safeFetch(url, { maxBytes: 400 * 1024 });
        if (res.status < 400 && /css/i.test(res.contentType))
          css += res.body.toString('utf8');
      } catch {
        // A stylesheet we cannot read only means fewer colour suggestions.
      }
    }
    return css;
  }

  private async saveLogo(
    tenantId: string,
    logoUrl: string,
    userId: number,
    readId: string,
  ) {
    try {
      const res = await safeFetch(logoUrl, {
        maxBytes: STORYPOT_LIMITS.imageBytes,
      });
      if (res.status >= 400 || res.truncated) return;
      await this.ingredients.upload(
        tenantId,
        {
          kind: 'image',
          title: 'Logo from your website',
          buffer: res.body,
          originalName: 'logo',
          source: logoUrl,
        },
        userId,
        { websiteReadId: readId },
      );
    } catch {
      // A missing or odd logo never fails the whole reading.
    }
  }
}

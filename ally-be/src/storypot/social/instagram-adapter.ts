import { storypotConfig } from '../storypot.config';
import {
  CheckResult,
  failedBeforePublish,
  GrantedAccount,
  PublishInput,
  PublishResult,
  sleep,
  SocialApiError,
  socialRequest,
  SocialTokens,
  StorypotSocialAdapter,
} from './social-adapter';

const GRAPH = 'https://graph.instagram.com/v27.0';
const NAME = 'Instagram';

/**
 * Instagram professional accounts, through "Instagram API with Instagram Login" (no
 * Facebook Page needed). Written from Meta's documentation; see docs/storypot/CONTEXT.md
 * for the pages. It has NOT been run against Instagram: Ally's app is not approved yet,
 * and real posting stays off until it is.
 *
 * A Reel is posted in two calls: a "container" that Instagram fills by fetching the video
 * from a public address, then a publish call. Instagram documents no idempotency key, so
 * the container id is saved the moment it exists and is what `check` asks about.
 */
export class InstagramAdapter implements StorypotSocialAdapter {
  readonly platform = 'instagram' as const;
  readonly scopes = [
    'instagram_business_basic',
    'instagram_business_content_publish',
  ];
  /** Meta's pages say both 50 and 100 a day; the lower is used, and the live figure is read before each post. */
  readonly dailyLimit = 50;
  readonly captionLimit = 2200;

  configured(): boolean {
    // Instagram fetches the video itself, so a public address for it is needed too.
    return !!storypotConfig.instagramApp() && !!storypotConfig.publicApiUrl();
  }

  authorizeUrl(state: string, redirectUri: string): string {
    const app = storypotConfig.instagramApp();
    const query = new URLSearchParams({
      client_id: app?.id ?? '',
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: this.scopes.join(','),
      state,
    });
    return `https://www.instagram.com/oauth/authorize?${query}`;
  }

  async exchange(code: string, redirectUri: string): Promise<GrantedAccount[]> {
    const app = storypotConfig.instagramApp();
    if (!app) throw new Error('not configured');
    type Short = { access_token?: string; data?: { access_token: string }[] };
    const short = await socialRequest<Short>(
      'https://api.instagram.com/oauth/access_token',
      {
        method: 'POST',
        body: new URLSearchParams({
          client_id: app.id,
          client_secret: app.secret,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri,
          // Instagram appends "#_" to the code; it is not part of it.
          code: code.replace(/#_$/, ''),
        }),
      },
    );
    const shortToken = short.access_token ?? short.data?.[0]?.access_token;
    if (!shortToken) throw new Error('no token');
    // The first token lasts an hour. Swap it for the 60-day one straight away.
    const long = await socialRequest<{
      access_token: string;
      expires_in: number;
    }>(
      `https://graph.instagram.com/access_token?${new URLSearchParams({
        grant_type: 'ig_exchange_token',
        client_secret: app.secret,
        access_token: shortToken,
      })}`,
    );
    const me = await socialRequest<{ user_id: string; username: string }>(
      `${GRAPH}/me?fields=user_id,username`,
      { headers: { Authorization: `Bearer ${long.access_token}` } },
    );
    return [
      {
        externalId: String(me.user_id),
        name: `@${me.username}`,
        scopes: this.scopes.join(','),
        tokens: {
          accessToken: long.access_token,
          expiresAt: new Date(Date.now() + long.expires_in * 1000),
        },
      },
    ];
  }

  /** A 60-day token can be renewed while it is still valid. Once expired, the person connects again. */
  async refresh(tokens: SocialTokens): Promise<SocialTokens | null> {
    if (tokens.expiresAt && tokens.expiresAt.getTime() < Date.now())
      return null;
    try {
      const fresh = await socialRequest<{
        access_token: string;
        expires_in: number;
      }>(
        `https://graph.instagram.com/refresh_access_token?${new URLSearchParams(
          {
            grant_type: 'ig_refresh_token',
            access_token: tokens.accessToken,
          },
        )}`,
      );
      return {
        accessToken: fresh.access_token,
        expiresAt: new Date(Date.now() + fresh.expires_in * 1000),
      };
    } catch (error) {
      if (error instanceof SocialApiError && !error.noAnswer) return null;
      throw error;
    }
  }

  /** Meta documents no revoke call for Instagram Login. The tokens are deleted on our side. */
  revoke(): Promise<void> {
    return Promise.resolve();
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    const auth = { Authorization: `Bearer ${input.tokens.accessToken}` };
    const user = encodeURIComponent(input.externalId);
    let container: string;
    try {
      // The live daily figure, since Meta's pages disagree about it.
      const quota = await socialRequest<{
        data?: { quota_usage?: number; config?: { quota_total?: number } }[];
      }>(
        `${GRAPH}/${user}/content_publishing_limit?fields=quota_usage,config`,
        {
          headers: auth,
        },
      );
      const used = quota.data?.[0]?.quota_usage ?? 0;
      const total = quota.data?.[0]?.config?.quota_total ?? this.dailyLimit;
      if (used >= total) {
        return {
          status: 'failed',
          plain: `This Instagram account has reached Instagram's limit of ${total} posts in 24 hours. Try again tomorrow.`,
          technical: `quota ${used}/${total}`,
        };
      }
      const made = await socialRequest<{ id: string }>(
        `${GRAPH}/${user}/media`,
        {
          method: 'POST',
          headers: auth,
          body: new URLSearchParams({
            media_type: 'REELS',
            video_url: await input.video.publicUrl(),
            caption: input.caption,
            share_to_feed: 'true',
            // The voice is synthetic and the script may be AI-written: always disclosed.
            is_ai_generated: 'true',
          }),
        },
      );
      container = made.id;
      await input.onHandle(`container:${container}`);

      // Meta: ask once a minute, for no more than five minutes.
      let ready = false;
      for (let i = 0; i < 5 && !ready; i++) {
        await sleep(i === 0 ? 20_000 : 60_000);
        const state = await socialRequest<{
          status_code: string;
          status?: string;
        }>(`${GRAPH}/${container}?fields=status_code,status`, {
          headers: auth,
        });
        if (state.status_code === 'FINISHED') ready = true;
        else if (
          state.status_code === 'ERROR' ||
          state.status_code === 'EXPIRED'
        ) {
          return {
            status: 'failed',
            plain:
              'Instagram could not use the video file. Nothing was posted.',
            technical: `container ${state.status_code} ${String(state.status ?? '').slice(0, 120)}`,
          };
        }
      }
      if (!ready) {
        return {
          status: 'failed',
          plain:
            'Instagram took too long to get the video ready. Nothing was posted. Try again.',
          technical: 'container not FINISHED after 5 checks',
        };
      }
    } catch (error) {
      return failedBeforePublish(error, 'instagram before publish', NAME);
    }

    // From here the outcome can be unknown: the marker says a publish call was sent.
    await input.onHandle(`publishing:${container}`);
    let mediaId: string;
    try {
      const published = await socialRequest<{ id: string }>(
        `${GRAPH}/${user}/media_publish`,
        {
          method: 'POST',
          headers: auth,
          body: new URLSearchParams({ creation_id: container }),
        },
      );
      mediaId = published.id;
    } catch (error) {
      if (error instanceof SocialApiError && !error.noAnswer) {
        // Instagram answered and refused, so nothing went out.
        if (error.subcode === '2207042') {
          return {
            status: 'failed',
            plain:
              "This Instagram account has reached Instagram's daily limit. Try again tomorrow.",
            technical: error.technical('media_publish'),
          };
        }
        return failedBeforePublish(error, 'media_publish', NAME);
      }
      return {
        status: 'unknown',
        technical:
          error instanceof SocialApiError
            ? error.technical('media_publish')
            : 'media_publish',
      };
    }
    let permalink: string | null = null;
    try {
      const media = await socialRequest<{ permalink?: string }>(
        `${GRAPH}/${mediaId}?fields=permalink`,
        { headers: auth },
      );
      permalink = media.permalink ?? null;
    } catch {
      permalink = null; // Posted all the same; only the link is missing.
    }
    return { status: 'posted', externalId: mediaId, permalink };
  }

  async check(input: {
    tokens: SocialTokens;
    externalId: string;
    handle: string | null;
  }): Promise<CheckResult> {
    const [stage, container] = (input.handle ?? '').split(':');
    if (!container) return { status: 'unknown' };
    // A container that never reached the publish call cannot have been posted.
    if (stage === 'container') return { status: 'not_posted' };
    try {
      const state = await socialRequest<{ status_code: string }>(
        `${GRAPH}/${container}?fields=status_code`,
        { headers: { Authorization: `Bearer ${input.tokens.accessToken}` } },
      );
      if (state.status_code === 'PUBLISHED') {
        return { status: 'posted', externalId: container, permalink: null };
      }
      if (state.status_code === 'ERROR' || state.status_code === 'EXPIRED') {
        return { status: 'not_posted' };
      }
      return { status: 'unknown' };
    } catch {
      return { status: 'unknown' };
    }
  }
}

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

const VERSION = 'v27.0';
const GRAPH = `https://graph.facebook.com/${VERSION}`;
const NAME = 'Facebook';

interface ReelStatus {
  status?: {
    video_status?: string;
    publishing_phase?: { status?: string; publish_status?: string };
  };
}

/**
 * Facebook Pages, through Facebook Login and the Reels publishing API. Pages only: Meta's
 * API does not post to a personal profile. Written from Meta's documentation (links in
 * docs/storypot/CONTEXT.md). It has NOT been run against Facebook.
 *
 * Only each Page's own token is kept. The person's own token is used once, to list the
 * Pages they manage, and is then dropped.
 */
export class FacebookAdapter implements StorypotSocialAdapter {
  readonly platform = 'facebook' as const;
  readonly scopes = [
    'pages_show_list',
    'pages_read_engagement',
    'pages_manage_posts',
  ];
  /** Meta: 30 API-published reels per Page in 24 hours. */
  readonly dailyLimit = 30;
  /** Meta states no limit for a reel's description; Storypot keeps it to Instagram's. */
  readonly captionLimit = 2200;

  configured(): boolean {
    return !!storypotConfig.metaApp();
  }

  authorizeUrl(state: string, redirectUri: string): string {
    const query = new URLSearchParams({
      client_id: storypotConfig.metaApp()?.id ?? '',
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: this.scopes.join(','),
      state,
    });
    return `https://www.facebook.com/${VERSION}/dialog/oauth?${query}`;
  }

  async exchange(code: string, redirectUri: string): Promise<GrantedAccount[]> {
    const app = storypotConfig.metaApp();
    if (!app) throw new Error('not configured');
    const short = await socialRequest<{ access_token: string }>(
      `${GRAPH}/oauth/access_token?${new URLSearchParams({
        client_id: app.id,
        client_secret: app.secret,
        redirect_uri: redirectUri,
        code,
      })}`,
    );
    // A long-lived person token gives Page tokens that Meta says do not expire.
    const long = await socialRequest<{ access_token: string }>(
      `${GRAPH}/oauth/access_token?${new URLSearchParams({
        grant_type: 'fb_exchange_token',
        client_id: app.id,
        client_secret: app.secret,
        fb_exchange_token: short.access_token,
      })}`,
    );
    const pages = await socialRequest<{
      data?: {
        id: string;
        name: string;
        access_token: string;
        tasks?: string[];
      }[];
    }>(`${GRAPH}/me/accounts?fields=id,name,access_token,tasks&limit=50`, {
      headers: { Authorization: `Bearer ${long.access_token}` },
    });
    return (pages.data ?? [])
      .filter((page) => page.tasks?.includes('CREATE_CONTENT'))
      .map((page) => ({
        externalId: page.id,
        name: page.name,
        scopes: this.scopes.join(','),
        tokens: { accessToken: page.access_token, expiresAt: null },
      }));
  }

  /** Page tokens have no expiry to renew. A refused post marks the account for reconnecting. */
  refresh(tokens: SocialTokens): Promise<SocialTokens | null> {
    return Promise.resolve(tokens);
  }

  /**
   * Meta's revoke call needs the person's own token, which Storypot does not keep. The Page
   * token is deleted on our side; the person can also remove Ally in Facebook's settings.
   */
  revoke(): Promise<void> {
    return Promise.resolve();
  }

  private async status(videoId: string, token: string): Promise<ReelStatus> {
    return socialRequest<ReelStatus>(`${GRAPH}/${videoId}?fields=status`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    const token = input.tokens.accessToken;
    const auth = { Authorization: `Bearer ${token}` };
    const page = encodeURIComponent(input.externalId);
    if (input.video.durationMs > 90_000) {
      return {
        status: 'failed',
        plain: 'Facebook reels can be at most 90 seconds long.',
        technical: 'too long for a reel',
      };
    }
    let videoId: string;
    try {
      const started = await socialRequest<{ video_id: string }>(
        `${GRAPH}/${page}/video_reels`,
        {
          method: 'POST',
          headers: auth,
          body: new URLSearchParams({ upload_phase: 'start' }),
        },
      );
      videoId = started.video_id;
      await input.onHandle(`video:${videoId}`);
      const bytes = await input.video.bytes();
      await socialRequest(
        `https://rupload.facebook.com/video-upload/${VERSION}/${videoId}`,
        {
          method: 'POST',
          headers: {
            Authorization: `OAuth ${token}`,
            offset: '0',
            file_size: String(bytes.length),
            'Content-Type': 'application/octet-stream',
          },
          body: new Uint8Array(bytes),
          timeoutMs: 180_000,
        },
      );
    } catch (error) {
      return failedBeforePublish(error, 'facebook before publish', NAME);
    }

    await input.onHandle(`publishing:${videoId}`);
    let postId: string | null = null;
    try {
      const finished = await socialRequest<{
        success?: boolean;
        post_id?: string;
      }>(`${GRAPH}/${page}/video_reels`, {
        method: 'POST',
        headers: auth,
        body: new URLSearchParams({
          upload_phase: 'finish',
          video_id: videoId,
          video_state: 'PUBLISHED',
          description: input.caption,
          is_ai_generated: 'true',
        }),
      });
      postId = finished.post_id ?? null;
    } catch (error) {
      if (error instanceof SocialApiError && !error.noAnswer) {
        return failedBeforePublish(error, 'video_reels finish', NAME);
      }
      return {
        status: 'unknown',
        technical:
          error instanceof SocialApiError
            ? error.technical('video_reels finish')
            : 'video_reels finish',
      };
    }

    // Facebook publishes after it has processed the video. Wait a little for the result.
    for (let i = 0; i < 6; i++) {
      await sleep(15_000);
      try {
        const state = (await this.status(videoId, token)).status;
        const publish = state?.publishing_phase?.publish_status;
        if (publish === 'published') {
          return {
            status: 'posted',
            externalId: videoId,
            permalink: postId ? `https://www.facebook.com/${postId}` : null,
          };
        }
        if (
          publish === 'error' ||
          state?.publishing_phase?.status === 'error' ||
          ['error', 'upload_failed', 'expired'].includes(
            state?.video_status ?? '',
          )
        ) {
          return {
            status: 'failed',
            plain: 'Facebook could not publish the video. Nothing was posted.',
            technical: `reel ${state?.video_status ?? ''} ${publish ?? ''}`,
          };
        }
      } catch {
        // Keep waiting; `check` asks again later.
      }
    }
    return { status: 'unknown', technical: 'reel still processing' };
  }

  async check(input: {
    tokens: SocialTokens;
    externalId: string;
    handle: string | null;
  }): Promise<CheckResult> {
    const [stage, videoId] = (input.handle ?? '').split(':');
    if (!videoId) return { status: 'unknown' };
    if (stage === 'video') return { status: 'not_posted' };
    try {
      const state = (await this.status(videoId, input.tokens.accessToken))
        .status;
      const publish = state?.publishing_phase?.publish_status;
      if (publish === 'published') {
        return { status: 'posted', externalId: videoId, permalink: null };
      }
      if (
        publish === 'error' ||
        ['error', 'upload_failed', 'expired'].includes(
          state?.video_status ?? '',
        )
      ) {
        return { status: 'not_posted' };
      }
      return { status: 'unknown' };
    } catch {
      return { status: 'unknown' };
    }
  }
}

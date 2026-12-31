import { storypotConfig } from '../storypot.config';
import {
  CheckResult,
  failedBeforePublish,
  GrantedAccount,
  PublishInput,
  PublishResult,
  sleep,
  SocialApiError,
  socialCall,
  socialRequest,
  SocialTokens,
  StorypotSocialAdapter,
} from './social-adapter';

const REST = 'https://api.linkedin.com/rest';
const NAME = 'LinkedIn';
const PART_BYTES = 4 * 1024 * 1024;

const headers = (token: string, json = false): Record<string, string> => ({
  Authorization: `Bearer ${token}`,
  'Linkedin-Version': '202611',
  'X-Restli-Protocol-Version': '2.0.0',
  ...(json ? { 'Content-Type': 'application/json' } : {}),
});

/** LinkedIn's "little text" format gives these characters a meaning; a caption is plain text. */
const plain = (text: string) => text.replace(/[|{}@[\]()<>#\\*_~]/g, '\\$&');

interface TokenAnswer {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
}

/**
 * LinkedIn company pages, through the Community Management API (Videos and Posts). Written
 * from LinkedIn's documentation (links in docs/storypot/CONTEXT.md). It has NOT been run
 * against LinkedIn. Storypot posts only as an organisation, never as a person.
 *
 * The same member token posts to every page that member administers; each page row keeps
 * its own encrypted copy, so removing one page never breaks another.
 */
export class LinkedinAdapter implements StorypotSocialAdapter {
  readonly platform = 'linkedin' as const;
  /** `r_organization_social` only so an unknown post can be looked for before any retry. */
  readonly scopes = [
    'rw_organization_admin',
    'w_organization_social',
    'r_organization_social',
  ];
  /** LinkedIn publishes no daily figure. This is Storypot's own cap. */
  readonly dailyLimit = 10;
  /** LinkedIn's pages give no number; 3000 is Storypot's cap, and LinkedIn may still refuse. */
  readonly captionLimit = 3000;

  configured(): boolean {
    return !!storypotConfig.linkedinApp();
  }

  authorizeUrl(state: string, redirectUri: string): string {
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: storypotConfig.linkedinApp()?.id ?? '',
      redirect_uri: redirectUri,
      scope: this.scopes.join(' '),
      state,
    });
    return `https://www.linkedin.com/oauth/v2/authorization?${query}`;
  }

  private tokensFrom(answer: TokenAnswer, old?: SocialTokens): SocialTokens {
    return {
      accessToken: answer.access_token,
      refreshToken: answer.refresh_token ?? old?.refreshToken ?? null,
      expiresAt: new Date(Date.now() + answer.expires_in * 1000),
    };
  }

  async exchange(code: string, redirectUri: string): Promise<GrantedAccount[]> {
    const app = storypotConfig.linkedinApp();
    if (!app) throw new Error('not configured');
    const answer = await socialRequest<TokenAnswer>(
      'https://www.linkedin.com/oauth/v2/accessToken',
      {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: app.id,
          client_secret: app.secret,
          redirect_uri: redirectUri,
        }),
      },
    );
    const tokens = this.tokensFrom(answer);
    const acls = await socialRequest<{
      elements?: { organization: string }[];
    }>(
      `${REST}/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED`,
      { headers: headers(tokens.accessToken) },
    );
    const granted: GrantedAccount[] = [];
    for (const element of (acls.elements ?? []).slice(0, 20)) {
      const id = element.organization.split(':').pop() ?? '';
      if (!/^\d+$/.test(id)) continue;
      let name = `LinkedIn page ${id}`;
      try {
        // The page's name, for the screen. If this lookup fails the id is shown instead.
        const org = await socialRequest<{ localizedName?: string }>(
          `${REST}/organizations/${id}`,
          { headers: headers(tokens.accessToken) },
        );
        if (org.localizedName) name = org.localizedName;
      } catch {
        // Keep the fallback name.
      }
      granted.push({
        externalId: id,
        name,
        scopes: this.scopes.join(' '),
        tokens,
      });
    }
    return granted;
  }

  /** Works only if LinkedIn gave Ally's app refresh tokens. Otherwise the person connects again. */
  async refresh(tokens: SocialTokens): Promise<SocialTokens | null> {
    const app = storypotConfig.linkedinApp();
    if (!app || !tokens.refreshToken) return null;
    try {
      const answer = await socialRequest<TokenAnswer>(
        'https://www.linkedin.com/oauth/v2/accessToken',
        {
          method: 'POST',
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: tokens.refreshToken,
            client_id: app.id,
            client_secret: app.secret,
          }),
        },
      );
      return this.tokensFrom(answer, tokens);
    } catch (error) {
      if (error instanceof SocialApiError && !error.noAnswer) return null;
      throw error;
    }
  }

  /** LinkedIn documents no revoke call. The tokens are deleted on our side. */
  revoke(): Promise<void> {
    return Promise.resolve();
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    const token = input.tokens.accessToken;
    const owner = `urn:li:organization:${input.externalId}`;
    let video: string;
    try {
      const bytes = await input.video.bytes();
      const init = await socialRequest<{
        value: {
          video: string;
          uploadToken: string;
          uploadInstructions: {
            uploadUrl: string;
            firstByte: number;
            lastByte: number;
          }[];
        };
      }>(`${REST}/videos?action=initializeUpload`, {
        method: 'POST',
        headers: headers(token, true),
        body: JSON.stringify({
          initializeUploadRequest: {
            owner,
            fileSizeBytes: bytes.length,
            uploadCaptions: false,
            uploadThumbnail: false,
          },
        }),
      });
      video = init.value.video;
      await input.onHandle(`video:${video}`);
      const parts: string[] = [];
      for (const part of init.value.uploadInstructions) {
        if (part.lastByte - part.firstByte >= PART_BYTES + 1) {
          throw new Error('unexpected part size');
        }
        // The upload address is LinkedIn's own, signed for this file; no token is sent to it.
        const uploaded = await socialCall<unknown>(part.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: new Uint8Array(
            bytes.subarray(part.firstByte, part.lastByte + 1),
          ),
          timeoutMs: 120_000,
        });
        const etag = uploaded.headers.get('etag');
        if (!etag) throw new Error('no etag');
        parts.push(etag);
      }
      await socialRequest(`${REST}/videos?action=finalizeUpload`, {
        method: 'POST',
        headers: headers(token, true),
        body: JSON.stringify({
          finalizeUploadRequest: {
            video,
            uploadToken: init.value.uploadToken,
            uploadedPartIds: parts,
          },
        }),
      });
      let ready = false;
      for (let i = 0; i < 12 && !ready; i++) {
        await sleep(10_000);
        const state = await socialRequest<{ status: string }>(
          `${REST}/videos/${encodeURIComponent(video)}`,
          { headers: headers(token) },
        );
        if (state.status === 'AVAILABLE') ready = true;
        else if (state.status === 'PROCESSING_FAILED') {
          return {
            status: 'failed',
            plain: 'LinkedIn could not use the video file. Nothing was posted.',
            technical: 'video PROCESSING_FAILED',
          };
        }
      }
      if (!ready) {
        return {
          status: 'failed',
          plain:
            'LinkedIn took too long to get the video ready. Nothing was posted. Try again.',
          technical: 'video not AVAILABLE after 2 minutes',
        };
      }
    } catch (error) {
      return failedBeforePublish(error, 'linkedin before publish', NAME);
    }

    await input.onHandle(`publishing:${video}`);
    try {
      const posted = await socialCall<unknown>(`${REST}/posts`, {
        method: 'POST',
        headers: headers(token, true),
        body: JSON.stringify({
          author: owner,
          commentary: plain(input.caption),
          visibility: 'PUBLIC',
          distribution: {
            feedDistribution: 'MAIN_FEED',
            targetEntities: [],
            thirdPartyDistributionChannels: [],
          },
          content: { media: { id: video } },
          lifecycleState: 'PUBLISHED',
          isReshareDisabledByAuthor: false,
        }),
      });
      const urn = posted.headers.get('x-restli-id');
      if (!urn)
        return { status: 'unknown', technical: 'posts: no x-restli-id' };
      return {
        status: 'posted',
        externalId: urn,
        permalink: `https://www.linkedin.com/feed/update/${urn}/`,
      };
    } catch (error) {
      if (error instanceof SocialApiError && !error.noAnswer) {
        return failedBeforePublish(error, 'posts', NAME);
      }
      return {
        status: 'unknown',
        technical:
          error instanceof SocialApiError ? error.technical('posts') : 'posts',
      };
    }
  }

  /** Looks through the page's newest posts for one that carries this video. */
  async check(input: {
    tokens: SocialTokens;
    externalId: string;
    handle: string | null;
  }): Promise<CheckResult> {
    const handle = input.handle ?? '';
    const at = handle.indexOf(':');
    const stage = handle.slice(0, at);
    const video = handle.slice(at + 1);
    if (at < 0 || !video) return { status: 'unknown' };
    if (stage === 'video') return { status: 'not_posted' };
    try {
      const author = encodeURIComponent(
        `urn:li:organization:${input.externalId}`,
      );
      const list = await socialRequest<{
        elements?: { id: string; content?: { media?: { id?: string } } }[];
      }>(`${REST}/posts?author=${author}&q=author&count=10&sortBy=CREATED`, {
        headers: headers(input.tokens.accessToken),
      });
      const found = (list.elements ?? []).find(
        (post) => post.content?.media?.id === video,
      );
      return found
        ? {
            status: 'posted',
            externalId: found.id,
            permalink: `https://www.linkedin.com/feed/update/${found.id}/`,
          }
        : { status: 'not_posted' };
    } catch {
      return { status: 'unknown' };
    }
  }
}

import type {
  CheckResult,
  GrantedAccount,
  PublishInput,
  PublishResult,
  SocialTokens,
  StorypotPlatform,
  StorypotSocialAdapter,
} from './social-adapter';

/** A pretend account whose first try fails, so a failure and a retry can be seen in sample mode. */
export const FLAKY_SUFFIX = '-fails-once';

/**
 * Test mode. It talks to no platform: nothing leaves Ally. Every post made while a
 * platform's "real posting" switch is off goes through here, and so does every pretend
 * account. It still reads the video, so a missing file fails here as it would for real.
 */
export class TestSocialAdapter implements StorypotSocialAdapter {
  readonly scopes: string[] = [];
  readonly dailyLimit = 25;
  readonly captionLimit = 2200;
  private readonly failedOnce = new Set<string>();

  constructor(readonly platform: StorypotPlatform) {}

  configured(): boolean {
    return true;
  }

  authorizeUrl(): string {
    throw new Error('Test mode has no sign-in page.');
  }

  exchange(): Promise<GrantedAccount[]> {
    return Promise.reject(new Error('Test mode has no sign-in page.'));
  }

  refresh(tokens: SocialTokens): Promise<SocialTokens | null> {
    return Promise.resolve(tokens);
  }

  revoke(): Promise<void> {
    return Promise.resolve();
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    const video = await input.video.bytes();
    if (video.length < 1024) {
      return {
        status: 'failed',
        plain: 'The video file could not be read.',
        technical: 'test adapter: empty video',
      };
    }
    if (
      input.externalId.endsWith(FLAKY_SUFFIX) &&
      !this.failedOnce.has(input.externalId)
    ) {
      this.failedOnce.add(input.externalId);
      return {
        status: 'failed',
        plain:
          'This pretend account turns down the first try, to show what a failed post looks like. Try again.',
        technical: 'test adapter: staged failure',
      };
    }
    return {
      status: 'posted',
      externalId: `test-${Date.now()}`,
      permalink: null,
    };
  }

  check(): Promise<CheckResult> {
    return Promise.resolve({ status: 'not_posted' });
  }
}

import { randomBytes, randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { CryptoService } from 'src/common/service/crypto.service';
import { CreateWaMessageTemplates1991000000000 } from 'src/database/migrations/1991000000000-CreateWaMessageTemplates';
import { WhatsAppNumberProvider1992800000000 } from 'src/database/migrations/1992800000000-WhatsAppNumberProvider';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { WhatsAppCredentialCipherService } from '../../service/whatsapp-credential-cipher.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../shared-store/test/shared-store.pg';
import { WaSetupService, appNameFor } from '../wa-setup.service';

const APP = '07c7c72d-20e3-4ff9-a5a1-000000000001';
const APP_TOKEN = 'sk_fakeapptoken0000000000000000001';
const gs = (name: string) => recordedWebhook(`gupshup/${name}`);

/**
 * WA-G §4: `wa_number_setups` and the Gupshup route, on real Postgres. The database holds only
 * what these tables need (made here), so it runs on a fresh scratch database: its name must end
 * in `_wag` (or another scratch suffix). Gupshup itself is a fake answering with recorded data.
 */
describePg('WA-G guided setup (Postgres)', () => {
  let ds: DataSource;
  let cipher: WhatsAppCredentialCipherService;
  let gupshup: Record<string, jest.Mock> & { configured: boolean };
  let numbers: { connectGupshup: jest.Mock };
  let switchValue: string | undefined;
  let service: WaSetupService;
  const chatbotId = randomUUID();

  const migration = new WhatsAppNumberProvider1992800000000();

  beforeAll(async () => {
    ds = await openTestDataSource();
    const runner = ds.createQueryRunner();
    await runner.query(`DROP TABLE IF EXISTS wa_number_setups`);
    await runner.query(`DROP TABLE IF EXISTS wa_message_templates`);
    await runner.query(`DROP TABLE IF EXISTS wa_business_numbers`);
    // The columns of wa_business_numbers this chunk touches, plus what its indexes need.
    await runner.query(`
      CREATE TABLE wa_business_numbers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        phone_number_id varchar(64) NOT NULL,
        waba_id varchar(64) NOT NULL,
        access_token_enc text NOT NULL,
        "deletedAt" timestamp NULL
      )`);
    await new CreateWaMessageTemplates1991000000000().up(runner);
    await runner.query(
      `INSERT INTO wa_business_numbers (phone_number_id, waba_id, access_token_enc)
       VALUES ('106540352242922', '102290129340398', 'waenc:v1:x')`,
    );
    await migration.up(runner);
    await migration.up(runner); // twice: every step is IF NOT EXISTS
    await runner.release();
  });

  afterAll(async () => {
    if (ds) {
      const runner = ds.createQueryRunner();
      await runner.query(`DROP TABLE IF EXISTS wa_number_setups`);
      await runner.query(`DROP TABLE IF EXISTS wa_message_templates`);
      await runner.query(`DROP TABLE IF EXISTS wa_business_numbers`);
      await runner.release();
    }
    await closeTestDataSource(ds);
  });

  beforeEach(async () => {
    await ds.query(`DELETE FROM wa_number_setups`);
    const key = randomBytes(32).toString('hex');
    const appConfig = {
      whatsapp: { credentialsEncryptionKey: key },
      api: { baseUrl: 'https://api.example.test/' },
    } as never;
    cipher = new WhatsAppCredentialCipherService(
      new CryptoService(appConfig),
      appConfig,
    );
    gupshup = {
      configured: true,
      createApp: jest.fn(async () => ({ appId: APP })),
      appToken: jest.fn(async () => APP_TOKEN),
      subscribeV3: jest.fn(async () => ({ subscriptionId: '8166' })),
      embedLink: jest.fn(async () => ({
        link: 'https://partner.gupshup.io/embed/FAKE',
      })),
      deleteSubscriptions: jest.fn(async () => undefined),
      wabaInfo: jest.fn(async () => ({
        wabaId: '116676371511027',
        phone: '917835039205',
        verifiedName: 'Sukoon Clinic',
        accountStatus: 'ACTIVE',
        quality: 'GREEN',
        messagingLimit: 'TIER_250',
      })),
      enableBusinessScopedIds: jest.fn(async () => undefined),
    } as never;
    numbers = { connectGupshup: jest.fn(async () => ({ id: randomUUID() })) };
    switchValue = 'true';
    service = new WaSetupService(
      ds,
      { assert: jest.fn(async () => undefined) } as never,
      cipher,
      numbers as never,
      gupshup as never,
      appConfig,
      { get: () => switchValue } as never,
    );
  });

  const row = async () =>
    (
      await ds.query(`SELECT * FROM wa_number_setups WHERE chatbot_id = $1`, [
        chatbotId,
      ])
    )[0];

  describe('the migration', () => {
    it('every existing number is a Meta number', async () => {
      const [n] = await ds.query(
        `SELECT provider, gupshup_app_id FROM wa_business_numbers`,
      );
      expect(n).toEqual({ provider: 'meta', gupshup_app_id: null });
    });

    it('a Gupshup number must name its app', async () => {
      await expect(
        ds.query(
          `INSERT INTO wa_business_numbers (phone_number_id, waba_id, access_token_enc, provider)
           VALUES ('1', '2', 'x', 'gupshup')`,
        ),
      ).rejects.toThrow(/chk_wa_business_numbers_provider/);
      await expect(
        ds.query(
          `INSERT INTO wa_business_numbers (phone_number_id, waba_id, access_token_enc, provider)
           VALUES ('1', '2', 'x', 'twilio')`,
        ),
      ).rejects.toThrow(/chk_wa_business_numbers_provider/);
    });

    it('templates have room for the provider id', async () => {
      const cols = await ds.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_name = 'wa_message_templates' AND column_name = 'provider_template_id'`,
      );
      expect(cols).toHaveLength(1);
    });

    it('goes down and up again cleanly', async () => {
      const runner = ds.createQueryRunner();
      await migration.down(runner);
      const cols = await ds.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_name = 'wa_business_numbers' AND column_name IN ('provider', 'gupshup_app_id', 'webhook_secret_enc')`,
      );
      expect(cols).toEqual([]);
      await migration.up(runner);
      await runner.release();
    });
  });

  describe('starting and resuming', () => {
    it('starts a Gupshup setup with its own webhook key and an encrypted secret', async () => {
      const view = await service.start(chatbotId, {
        route: 'gupshup',
        answers: { usesWhatsAppApp: 'no' },
      });
      expect(view).toMatchObject({
        chatbotId,
        route: 'gupshup',
        status: 'started',
        answers: { usesWhatsAppApp: 'no' },
      });
      expect(view.steps.business).toMatchObject({
        state: 'needs_you',
        reason: 'sign_up',
      });
      // The view never carries a secret, token, key or app id.
      expect(JSON.stringify(view)).not.toMatch(
        /webhook|secret|token|app_id|appId/i,
      );
      const stored = await row();
      expect(stored.webhook_key).toMatch(/^[A-Za-z0-9_-]{32}$/);
      expect(stored.webhook_secret_enc).toMatch(/^waenc:v1:/);
    });

    it("won't start the Gupshup route while the setting is off", async () => {
      switchValue = undefined;
      expect(service.gupshupAvailable()).toBe(false);
      await expect(
        service.start(chatbotId, { route: 'gupshup' }),
      ).rejects.toMatchObject({
        response: { errorCode: 'setup_gupshup_off' },
      });
      // The other routes still work.
      await expect(
        service.start(chatbotId, { route: 'ask_ally' }),
      ).resolves.toMatchObject({
        route: 'ask_ally',
        status: 'started',
      });
    });

    it("won't offer Gupshup without Ally's partner account, even with the setting on", () => {
      gupshup.configured = false;
      expect(service.gupshupAvailable()).toBe(false);
    });

    it('resumes where the person left: one open setup per assistant', async () => {
      await service.start(chatbotId, { route: 'gupshup' });
      await service.saveProgress(chatbotId, {
        screen: 'connect',
        answers: { usesWhatsAppApp: 'yes' },
      });
      const again = await service.start(chatbotId, { route: 'gupshup' });
      expect(again).toMatchObject({
        screen: 'connect',
        answers: { usesWhatsAppApp: 'yes' },
      });
      await expect(
        ds.query(
          `INSERT INTO wa_number_setups (chatbot_id, route, webhook_key) VALUES ($1, 'ask_ally', 'k2')`,
          [chatbotId],
        ),
      ).rejects.toThrow(/uq_wa_number_setups_open/);
      expect((await service.current(chatbotId))?.screen).toBe('connect');
    });

    it('choosing another route starts its checklist again', async () => {
      await service.start(chatbotId, { route: 'gupshup' });
      const view = await service.start(chatbotId, { route: 'ask_ally' });
      expect(view.route).toBe('ask_ally');
      expect(view.steps.business.reason).toBe('ally_team');
    });

    it('a cancelled setup frees the assistant for a new one', async () => {
      await service.start(chatbotId, { route: 'ask_ally' });
      await service.cancel(chatbotId);
      expect(await service.current(chatbotId)).toBeNull();
      await expect(
        service.start(chatbotId, { route: 'ask_ally' }),
      ).resolves.toBeTruthy();
    });
  });

  describe('"Connect with Meta" (the Gupshup route)', () => {
    beforeEach(async () => {
      await service.start(chatbotId, { route: 'gupshup' });
    });

    it('makes the app, gets its token, subscribes v3 with our URL and secret, and gives the link', async () => {
      const { link } = await service.openGupshupSignup(chatbotId, {
        lang: 'English',
      });
      expect(link).toBe('https://partner.gupshup.io/embed/FAKE');
      const stored = await row();
      expect(gupshup.createApp).toHaveBeenCalledWith(appNameFor(stored));
      expect(appNameFor(stored)).toMatch(/^Ally[A-Za-z0-9]{6,36}$/);
      expect(stored.gupshup_app_id).toBe(APP);
      // The app token is stored encrypted, and is what was used to subscribe.
      expect(stored.app_token_enc).toMatch(/^waenc:v1:/);
      expect(await cipher.decrypt(stored.app_token_enc, 't')).toBe(APP_TOKEN);
      const [appId, token, sub] = gupshup.subscribeV3.mock.calls[0];
      expect([appId, token]).toEqual([APP, APP_TOKEN]);
      expect(sub.url).toBe(
        `https://api.example.test/api/v1/webhook/whatsapp/gupshup/${stored.webhook_key}`,
      );
      expect(sub.secret).toBe(
        await cipher.decrypt(stored.webhook_secret_enc, 's'),
      );
      expect(stored.subscribed_at).toBeTruthy();
      // The link is never stored.
      expect(JSON.stringify(stored)).not.toContain('embed/FAKE');
      expect(stored.embed_links_made).toBe(1);
      expect(stored.steps.business).toMatchObject({
        state: 'waiting',
        reason: 'meta_signup',
      });
      expect(stored.status).toBe('waiting');
    });

    it('opening it again reuses the app, the token and the subscription, and the same link', async () => {
      await service.openGupshupSignup(chatbotId);
      await service.openGupshupSignup(chatbotId);
      expect(gupshup.createApp).toHaveBeenCalledTimes(1);
      expect(gupshup.appToken).toHaveBeenCalledTimes(1);
      expect(gupshup.subscribeV3).toHaveBeenCalledTimes(1);
      expect(gupshup.embedLink.mock.calls.map((c) => c[1].regenerate)).toEqual([
        false,
        false,
      ]);
      expect((await row()).embed_links_made).toBe(1);
    });

    it('makes a new link only once the old one has expired (5 days)', async () => {
      await service.openGupshupSignup(chatbotId);
      await ds.query(
        `UPDATE wa_number_setups SET embed_link_at = now() - interval '6 days' WHERE chatbot_id = $1`,
        [chatbotId],
      );
      await service.openGupshupSignup(chatbotId);
      expect(gupshup.embedLink.mock.calls[1][1].regenerate).toBe(true);
      expect((await row()).embed_links_made).toBe(2);
    });

    it("Gupshup failing: the person waits, Ally is told, the screen gets a code, not Gupshup's words", async () => {
      gupshup.createApp.mockRejectedValueOnce(
        new Error('Gupshup rejected the new app (HTTP 500): boom'),
      );
      await expect(service.openGupshupSignup(chatbotId)).rejects.toMatchObject({
        response: { errorCode: 'setup_gupshup_unavailable' },
      });
      const stored = await row();
      expect(stored.steps.business).toMatchObject({
        state: 'waiting',
        reason: 'gupshup_error',
      });
      expect(stored.last_error).toMatch(/HTTP 500/);
      // Trying again picks up where it stopped.
      await service.openGupshupSignup(chatbotId);
      expect((await row()).last_error).toBeNull();
    });

    it("won't open while the setting is off", async () => {
      switchValue = 'false';
      await expect(service.openGupshupSignup(chatbotId)).rejects.toMatchObject({
        response: { errorCode: 'setup_gupshup_off' },
      });
      expect(gupshup.createApp).not.toHaveBeenCalled();
    });
  });

  describe('events and connecting the number', () => {
    beforeEach(async () => {
      await service.start(chatbotId, { route: 'gupshup' });
      await service.openGupshupSignup(chatbotId);
    });

    it('go-live: steps move, the account is read, business-scoped IDs switched on', async () => {
      await service.recordGupshupEvents(APP, gs('account-live'));
      const stored = await row();
      expect(stored.steps.number.state).toBe('done');
      expect(stored.steps.display_name).toMatchObject({
        state: 'waiting',
        reason: 'meta_display_name',
      });
      expect(stored.waba_id).toBe('116676371511027');
      expect(stored.display_phone_number).toBe('917835039205');
      expect(stored.verified_name).toBe('Sukoon Clinic');
      expect(gupshup.wabaInfo).toHaveBeenCalledWith(APP, APP_TOKEN);
      expect(gupshup.enableBusinessScopedIds).toHaveBeenCalledWith(
        APP,
        APP_TOKEN,
      );
      expect(stored.last_event_at).toBeTruthy();
    });

    it('a display name rejected needs the person', async () => {
      await service.recordGupshupEvents(APP, gs('account-live'));
      await service.recordGupshupEvents(APP, gs('display-name-rejected'));
      expect((await row()).steps.display_name).toMatchObject({
        state: 'needs_you',
        reason: 'display_name_rejected',
        detail: 'NAME_FORMAT_UNACCEPTABLE',
      });
    });

    it("another app's events change nothing", async () => {
      const before = await row();
      await service.recordGupshupEvents('other-app', gs('account-live'));
      expect((await row()).steps).toEqual(before.steps);
    });

    it("the first message connects the number with the setup's app, token and webhook", async () => {
      await service.recordGupshupEvents(APP, gs('account-live'));
      const setup = (await service.findByWebhookKey(
        (await row()).webhook_key,
      ))!;
      const numberId = await service.connectFromMessage(setup, {
        phoneNumberId: '105523045970845',
        displayPhoneNumber: '917835039205',
        wabaId: '116676371511027',
      });
      const stored = await row();
      expect(numbers.connectGupshup).toHaveBeenCalledWith({
        chatbotId,
        phoneNumberId: '105523045970845',
        wabaId: '116676371511027',
        gupshupAppId: APP,
        appTokenEnc: stored.app_token_enc,
        webhookKey: stored.webhook_key,
        webhookSecretEnc: stored.webhook_secret_enc,
        displayPhoneNumber: '917835039205',
        verifiedName: 'Sukoon Clinic',
        createdBy: 0,
      });
      expect(stored.business_number_id).toBe(numberId);
      expect(stored.status).toBe('connected');
      expect(stored.steps.assistant.state).toBe('done');
      // Connected: the URL is the number's now, not the setup's.
      expect(await service.findByWebhookKey(stored.webhook_key)).toBeNull();
      // Later events still reach its checklist (by app).
      await service.recordGupshupEvents(APP, gs('display-name-approved'));
      expect((await row()).steps.display_name.state).toBe('done');
    });

    it('connecting twice gives the same number', async () => {
      await service.recordGupshupEvents(APP, gs('account-live'));
      const setup = (await service.findByWebhookKey(
        (await row()).webhook_key,
      ))!;
      const seen = {
        phoneNumberId: '105523045970845',
        displayPhoneNumber: null,
        wabaId: null,
      };
      const first = await service.connectFromMessage(setup, seen);
      const again = await service.connectFromMessage(
        (await row()) as never,
        seen,
      );
      expect(again).toBe(first);
      expect(numbers.connectGupshup).toHaveBeenCalledTimes(1);
    });

    it('a webhook key that is not a valid key finds nothing', async () => {
      expect(await service.findByWebhookKey("x' OR 1=1 --")).toBeNull();
    });
  });
});

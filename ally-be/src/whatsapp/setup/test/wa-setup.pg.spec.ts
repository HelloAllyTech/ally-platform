import { randomBytes, randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { CryptoService } from 'src/common/service/crypto.service';
import { CreateWaMessageTemplates1991000000000 } from 'src/database/migrations/1991000000000-CreateWaMessageTemplates';
import { WhatsAppNumberProvider1992800000000 } from 'src/database/migrations/1992800000000-WhatsAppNumberProvider';
import { WhatsAppGupshupOwn1993720000000 } from 'src/database/migrations/1993720000000-WhatsAppGupshupOwn';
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
/** A made-up 32-character hex value (an app secret's shape), built so it never reads as one. */
const FAKE_HEX_32 = 'ab'.repeat(16);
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
  let numbers: { connectGupshup: jest.Mock; connectManual: jest.Mock };
  let slack: { sendMessage: jest.Mock };
  let switchValue: string | undefined;
  let service: WaSetupService;
  const chatbotId = randomUUID();

  const migration = new WhatsAppNumberProvider1992800000000();
  // WA-G2's columns on the same tables (Ally's subscription id, the own-account route).
  const ownMigration = new WhatsAppGupshupOwn1993720000000();

  beforeAll(async () => {
    ds = await openTestDataSource();
    const runner = ds.createQueryRunner();
    await runner.query(`DROP TABLE IF EXISTS wa_number_setups`);
    await runner.query(`DROP TABLE IF EXISTS wa_message_templates`);
    await runner.query(`DROP TABLE IF EXISTS wa_business_numbers`);
    for (const t of ['wa_messages', 'wa_contacts', 'connectors', 'chatbots']) {
      await runner.query(`DROP TABLE IF EXISTS ${t}`);
    }
    // What the admin list and "a first message since" read, stubbed to the columns they use.
    await runner.query(
      `CREATE TABLE chatbots (id uuid PRIMARY KEY, name text)`,
    );
    await runner.query(`
      CREATE TABLE connectors (id uuid PRIMARY KEY, chatbot_id uuid, "deletedAt" timestamp NULL)`);
    await runner.query(`
      CREATE TABLE wa_contacts (id uuid PRIMARY KEY, business_number_id uuid)`);
    await runner.query(`
      CREATE TABLE wa_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), contact_id uuid,
        direction varchar(16), "createdAt" timestamp NOT NULL DEFAULT now())`);
    await runner.query(
      `INSERT INTO chatbots (id, name) VALUES ($1, 'Sukoon Clinic')`,
      [chatbotId],
    );
    // The columns of wa_business_numbers this chunk touches, plus what its indexes need.
    await runner.query(`
      CREATE TABLE wa_business_numbers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        phone_number_id varchar(64) NOT NULL,
        waba_id varchar(64) NOT NULL,
        access_token_enc text NOT NULL,
        connector_id uuid NULL,
        "deletedAt" timestamp NULL
      )`);
    await new CreateWaMessageTemplates1991000000000().up(runner);
    await runner.query(
      `INSERT INTO wa_business_numbers (phone_number_id, waba_id, access_token_enc)
       VALUES ('106540352242922', '102290129340398', 'waenc:v1:x')`,
    );
    await migration.up(runner);
    await migration.up(runner); // twice: every step is IF NOT EXISTS
    await ownMigration.up(runner);
    await ownMigration.up(runner); // WA-G2's is re-runnable too
    await runner.release();
  });

  afterAll(async () => {
    if (ds) {
      const runner = ds.createQueryRunner();
      await runner.query(`DROP TABLE IF EXISTS wa_number_setups`);
      await runner.query(`DROP TABLE IF EXISTS wa_message_templates`);
      await runner.query(`DROP TABLE IF EXISTS wa_business_numbers`);
      for (const t of [
        'wa_messages',
        'wa_contacts',
        'connectors',
        'chatbots',
      ]) {
        await runner.query(`DROP TABLE IF EXISTS ${t}`);
      }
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
      deleteSubscription: jest.fn(async () => undefined),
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
    numbers = {
      connectGupshup: jest.fn(async () => ({ id: randomUUID() })),
      connectManual: jest.fn(async () => ({
        id: randomUUID(),
        wabaId: '102290129340398',
        displayPhoneNumber: '+91 98765 43210',
        verifiedName: 'Sukoon Clinic',
        callbackUrl: 'https://api.example.test/api/v1/webhook/whatsapp/KEY',
        verifyToken: 'verify-token',
      })),
    };
    slack = { sendMessage: jest.fn(async () => undefined) };
    await ds.query(`DELETE FROM wa_messages`);
    switchValue = 'true';
    service = new WaSetupService(
      ds,
      {
        assert: jest.fn(async () => undefined),
        assertPlatformAdmin: jest.fn(async () => undefined),
      } as never,
      cipher,
      numbers as never,
      gupshup as never,
      appConfig,
      { get: () => switchValue } as never,
      slack as never,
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
      await ownMigration.down(runner);
      await migration.down(runner);
      const cols = await ds.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_name = 'wa_business_numbers' AND column_name IN ('provider', 'gupshup_app_id', 'webhook_secret_enc')`,
      );
      expect(cols).toEqual([]);
      await migration.up(runner);
      await ownMigration.up(runner);
      await runner.release();
    });
  });

  describe('starting and resuming', () => {
    it('starts before the route is chosen, keeps question 1, then takes the route', async () => {
      const first = await service.start(chatbotId, {});
      expect(first).toMatchObject({ route: null, status: 'started' });
      expect(first.steps.payment).toMatchObject({
        state: 'not_yet',
        reason: 'not_needed_now',
      });
      await service.saveProgress(chatbotId, {
        screen: 'q2',
        answers: { q1: 'new_number' },
      });
      // Starting again with no route carries on with the same setup.
      const again = await service.start(chatbotId, {});
      expect(again).toMatchObject({
        id: first.id,
        screen: 'q2',
        answers: { q1: 'new_number' },
      });
      const chosen = await service.start(chatbotId, { route: 'gupshup' });
      expect(chosen).toMatchObject({
        id: first.id,
        route: 'gupshup',
        answers: { q1: 'new_number' },
      });
      expect(chosen.steps.business).toMatchObject({
        state: 'needs_you',
        reason: 'sign_up',
      });
      // Switching to Gupshup gave it the webhook secret it needs.
      expect((await row()).webhook_secret_enc).toMatch(/^waenc:v1:/);
    });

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
        // The Ally team is on it from the start.
        status: 'waiting',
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

    it("keeps Ally's subscription id, and stopping removes that one only (WA-G2)", async () => {
      await service.openGupshupSignup(chatbotId);
      expect((await row()).gupshup_subscription_id).toBe('8166');
      await service.cancel(chatbotId);
      expect(gupshup.deleteSubscription).toHaveBeenCalledTimes(1);
      expect(gupshup.deleteSubscription).toHaveBeenCalledWith(
        APP,
        APP_TOKEN,
        '8166',
      );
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
        // WA-G2: Ally's own subscription goes with the number, so a disconnect removes only it.
        subscriptionId: '8166',
        own: null,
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

  describe('the other two routes, and seeing the number answer', () => {
    it('own Meta app: saved through the manual connect, then the webhook details', async () => {
      await service.start(chatbotId, { route: 'meta_own_app' });
      const details = {
        phoneNumberId: '106540352242922',
        wabaId: '102290129340398',
        accessToken: 'EAA-test-token',
        appSecret: FAKE_HEX_32,
      };
      const result = await service.connectOwnApp(chatbotId, details);
      expect(numbers.connectManual).toHaveBeenCalledWith({
        chatbotId,
        ...details,
      });
      expect(result.callbackUrl).toMatch(/webhook\/whatsapp\/KEY$/);
      expect(result.verifyToken).toBe('verify-token');
      expect(result.setup.steps.business.state).toBe('done');
      expect(result.setup.steps.assistant).toMatchObject({
        state: 'needs_you',
        reason: 'test_message',
      });
      // Payment isn't asked for until the number answers.
      expect(result.setup.steps.payment).toMatchObject({
        state: 'not_yet',
        reason: 'not_needed_now',
      });
      expect(JSON.stringify(result.setup)).not.toContain('EAA-test-token');
    });

    it('own Meta app details on another route are refused', async () => {
      await service.start(chatbotId, { route: 'ask_ally' });
      await expect(
        service.connectOwnApp(chatbotId, {
          phoneNumberId: '1',
          wabaId: '2',
          accessToken: 'x',
          appSecret: 'y',
        }),
      ).rejects.toMatchObject({ response: { errorCode: 'setup_none' } });
      expect(numbers.connectManual).not.toHaveBeenCalled();
    });

    it('"Ask Ally": kept for the team, and Slack told once, without the number', async () => {
      await service.start(chatbotId, { route: 'ask_ally' });
      const view = await service.askAlly(chatbotId, {
        number: '+91 98765 43210',
        callTime: 'morning',
        note: 'Ask for Dr Mehta',
      });
      expect(view.answers.askAlly).toMatchObject({
        number: '+91 98765 43210',
        callTime: 'morning',
        note: 'Ask for Dr Mehta',
      });
      expect(slack.sendMessage).toHaveBeenCalledTimes(1);
      const [message] = slack.sendMessage.mock.calls[0];
      expect(message).toContain('Sukoon Clinic');
      expect(message).toContain('morning');
      expect(message).not.toContain('98765');
      // Sending again changes the details but tells Slack nothing new.
      await service.askAlly(chatbotId, {
        number: '+91 98765 43211',
        callTime: 'evening',
      });
      expect(slack.sendMessage).toHaveBeenCalledTimes(1);
      expect((await service.current(chatbotId))?.answers.askAlly).toMatchObject(
        {
          number: '+91 98765 43211',
          callTime: 'evening',
        },
      );
    });

    it('a first message to any number on the assistant marks the setup connected', async () => {
      await service.start(chatbotId, { route: 'ask_ally' });
      expect((await service.current(chatbotId))?.status).toBe('waiting');
      const connector = randomUUID();
      const contact = randomUUID();
      const [num] = await ds.query(
        `INSERT INTO wa_business_numbers (phone_number_id, waba_id, access_token_enc, connector_id)
         VALUES ('555000111', '102290129340398', 'waenc:v1:x', $1) RETURNING id`,
        [connector],
      );
      await ds.query(
        `INSERT INTO connectors (id, chatbot_id) VALUES ($1, $2)`,
        [connector, chatbotId],
      );
      await ds.query(
        `INSERT INTO wa_contacts (id, business_number_id) VALUES ($1, $2)`,
        [contact, num.id],
      );
      // An outbound message doesn't count; an inbound one does.
      await ds.query(
        `INSERT INTO wa_messages (contact_id, direction) VALUES ($1, 'outbound')`,
        [contact],
      );
      expect((await service.current(chatbotId))?.status).toBe('waiting');
      await ds.query(
        `INSERT INTO wa_messages (contact_id, direction) VALUES ($1, 'inbound')`,
        [contact],
      );
      const view = await service.current(chatbotId);
      expect(view?.status).toBe('connected');
      expect(view?.businessNumberId).toBe(num.id);
      expect(view?.steps.assistant.state).toBe('done');
      expect(view?.steps.payment).toMatchObject({
        state: 'waiting',
        reason: 'ally_team',
      });
      await ds.query(`DELETE FROM wa_business_numbers WHERE id = $1`, [num.id]);
      await ds.query(`DELETE FROM connectors; DELETE FROM wa_contacts`);
    });

    it('a message from before the setup began does not count', async () => {
      const connector = randomUUID();
      const contact = randomUUID();
      const [num] = await ds.query(
        `INSERT INTO wa_business_numbers (phone_number_id, waba_id, access_token_enc, connector_id)
         VALUES ('555000222', '102290129340398', 'waenc:v1:x', $1) RETURNING id`,
        [connector],
      );
      await ds.query(
        `INSERT INTO connectors (id, chatbot_id) VALUES ($1, $2)`,
        [connector, chatbotId],
      );
      await ds.query(
        `INSERT INTO wa_contacts (id, business_number_id) VALUES ($1, $2)`,
        [contact, num.id],
      );
      await ds.query(
        `INSERT INTO wa_messages (contact_id, direction, "createdAt") VALUES ($1, 'inbound', now() - interval '1 day')`,
        [contact],
      );
      await service.start(chatbotId, { route: 'gupshup' });
      expect((await service.current(chatbotId))?.status).toBe('started');
      await ds.query(`DELETE FROM wa_business_numbers WHERE id = $1`, [num.id]);
      await ds.query(`DELETE FROM connectors; DELETE FROM wa_contacts`);
    });
  });

  describe("Ally admins' list (brief §3)", () => {
    it('every open setup with the step it waits on, and what "Ask Ally" sent', async () => {
      await service.start(chatbotId, { route: 'ask_ally' });
      await service.askAlly(chatbotId, {
        number: '+91 98765 43210',
        callTime: 'afternoon',
      });
      const [item] = await service.adminList();
      expect(item).toMatchObject({
        chatbotId,
        chatbotName: 'Sukoon Clinic',
        route: 'ask_ally',
        status: 'waiting',
        waitingOn: { step: 'business', state: 'waiting', reason: 'ally_team' },
        askAlly: { number: '+91 98765 43210', callTime: 'afternoon' },
      });
      expect(JSON.stringify(item)).not.toMatch(/webhook_key|secret|token_enc/i);
    });

    it('puts what needs the person ahead of what waits', async () => {
      await service.start(chatbotId, { route: 'gupshup' });
      const [item] = await service.adminList();
      expect(item.waitingOn).toMatchObject({
        step: 'business',
        state: 'needs_you',
        reason: 'sign_up',
      });
    });
  });
});

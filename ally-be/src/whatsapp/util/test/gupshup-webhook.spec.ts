import { recordedWebhook } from '../../test/fixtures/recorded';
import { parseWhatsAppStatuses } from '../../service/wa-status.service';
import { parseWhatsAppBillables } from 'src/billing/service/whatsapp-pricing.service';
import { parseTemplateStatusUpdates } from '../../outbound/templates/meta-template';
import { parseQualityWarnings } from '../../campaigns/campaign-quality';
import {
  gupshupAppIdOf,
  normaliseGupshupBody,
  parseGupshupSetupEvents,
} from '../gupshup-webhook';

const gs = (name: string) => recordedWebhook(`gupshup/${name}`);
const APP = '07c7c72d-20e3-4ff9-a5a1-000000000001';
const GS_ID = '7daeb742-f2dc-4c09-90e0-d879d20f7b98';
const WAMID = 'wamid.HBgMOTE5MTYzODA1ODczFQIAERgSMDQ4RjAA';

/** WA-G §3–4: recorded v3 events, made to read like Meta's for the existing recorders. */
describe('WA-G Gupshup webhooks', () => {
  it('names the app a callback is for', () => {
    expect(gupshupAppIdOf(gs('text'))).toBe(APP);
    expect(gupshupAppIdOf(recordedWebhook('voice-note-hi'))).toBeNull();
    expect(gupshupAppIdOf(null)).toBeNull();
  });

  describe("statuses: Gupshup's id where the existing code looks", () => {
    it.each([
      ['status-sent', 'sent'],
      ['status-delivered', 'delivered'],
      ['status-read', 'read'],
    ])(
      '%s is recorded under the id our send stored (gs_id)',
      (name, status) => {
        const raw = gs(name);
        const body = normaliseGupshupBody(raw);
        const [update] = parseWhatsAppStatuses(body);
        expect(update).toMatchObject({
          providerMessageId: GS_ID,
          status,
          recipient: '919876543210',
        });
        // Meta's wamid is kept beside it, and the input is untouched.
        const s = (body.entry as any)[0].changes[0].value.statuses[0];
        expect(s.wamid).toBe(WAMID);
        expect(raw.entry[0].changes[0].value.statuses[0].id).toBe(WAMID);
      },
    );

    it('a failed send keeps Meta code and title, as the Meta fixture does', () => {
      const [update] = parseWhatsAppStatuses(
        normaliseGupshupBody(gs('status-failed')),
      );
      const [metaUpdate] = parseWhatsAppStatuses(
        recordedWebhook('status-failed'),
      );
      expect(update.providerMessageId).toBe(GS_ID);
      expect(update.status).toBe('failed');
      expect(update.errorCode).toBe(metaUpdate.errorCode);
      expect(update.errorCode).toBe(131047);
      expect(update.errorTitle).toMatch(/24 hours/);
    });

    it('a send Gupshup failed before Meta (gs_id only, time in ms) is still recorded', () => {
      const [update] = parseWhatsAppStatuses(
        normaliseGupshupBody(gs('status-failed-internal')),
      );
      expect(update).toMatchObject({
        providerMessageId: 'ad6b9f16-33ce-4405-9abd-5f90f88195c8',
        status: 'failed',
        errorCode: 4003,
        errorTitle: 'Message Sending failed as template did not match',
      });
      // Milliseconds read as seconds, not as the year 57,900.
      expect(update.at.toISOString()).toBe('2025-11-26T06:56:44.000Z');
    });

    it('enqueued (before sent) is ignored, as an unknown status is', () => {
      expect(
        parseWhatsAppStatuses(normaliseGupshupBody(gs('status-enqueued'))),
      ).toEqual([]);
    });

    it("CR1's pricing reads the sent status under the same id", () => {
      const [billable] = parseWhatsAppBillables(
        normaliseGupshupBody(gs('status-sent')),
      );
      expect(billable).toMatchObject({ messageId: GS_ID, category: 'service' });
    });
  });

  describe("Gupshup's own events are dropped before the recorders", () => {
    it.each([
      'set-callback',
      'platform-event',
      'billing-event',
      'account-live',
    ])(
      '%s leaves nothing for statuses, pricing, templates or quality',
      (name) => {
        const body = normaliseGupshupBody(gs(name));
        expect(parseWhatsAppStatuses(body)).toEqual([]);
        expect(parseWhatsAppBillables(body)).toEqual([]);
        expect(parseTemplateStatusUpdates(body)).toEqual([]);
        expect(parseQualityWarnings(body)).toEqual([]);
      },
    );

    it("keeps Meta's forwarded events (a template approval) for WA-B", () => {
      const [update] = parseTemplateStatusUpdates(
        normaliseGupshupBody(gs('template-status-approved')),
      );
      expect(update).toMatchObject({
        metaTemplateId: '1100458124470144',
        name: 'appointment_reminder',
        language: 'en',
        status: 'approved',
      });
    });
  });

  describe('setup events', () => {
    it('go-live', () => {
      expect(parseGupshupSetupEvents(gs('account-live'))).toEqual([
        { kind: 'live' },
      ]);
    });

    it('display name approved and rejected, with Meta reason', () => {
      expect(parseGupshupSetupEvents(gs('display-name-approved'))).toEqual([
        {
          kind: 'display_name',
          decision: 'APPROVED',
          reason: null,
          name: 'Sukoon Clinic',
        },
      ]);
      expect(parseGupshupSetupEvents(gs('display-name-rejected'))).toEqual([
        {
          kind: 'display_name',
          decision: 'REJECTED',
          reason: 'NAME_FORMAT_UNACCEPTABLE',
          name: 'sukoon!!',
        },
      ]);
    });

    it('business review and template status', () => {
      expect(parseGupshupSetupEvents(gs('account-review-approved'))).toEqual([
        { kind: 'business_review', decision: 'APPROVED' },
      ]);
      expect(parseGupshupSetupEvents(gs('template-status-approved'))).toEqual([
        { kind: 'template', event: 'APPROVED', reason: null },
      ]);
    });

    it("a message names Meta's phone number id and the account", () => {
      expect(parseGupshupSetupEvents(gs('text'))).toEqual([
        {
          kind: 'number',
          phoneNumberId: '105523045970845',
          displayPhoneNumber: '917835039205',
          wabaId: '116676371511027',
        },
      ]);
    });

    it('nothing from a connectivity check, a billing event or junk', () => {
      expect(parseGupshupSetupEvents(gs('platform-event'))).toEqual([]);
      expect(parseGupshupSetupEvents(gs('billing-event'))).toEqual([]);
      expect(parseGupshupSetupEvents({ entry: 'x' })).toEqual([]);
      expect(parseGupshupSetupEvents(undefined)).toEqual([]);
    });
  });
});

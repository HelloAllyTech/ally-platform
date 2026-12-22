import * as jwt from 'jsonwebtoken';
import { UnauthorizedException } from '@nestjs/common';
import { ListFieldType } from '../../enum/list.enum';
import type { ListDefinitionView } from '../../lists/list-definitions.service';
import type { ListRecordView } from '../../lists/list-types';
import { AgentRunTokenService } from '../agent-run-token.service';
import {
  isPlainYes,
  offerAction,
  namesEntry,
  offerFor,
  shortPlace,
  shortService,
  questionIn,
  questionShown,
  withQuestionIn,
  askFirstMessage,
} from '../list-consent';
import { ListConsentService } from '../list-consent.service';
import { memoryRedis } from './agent-tools.fakes';

describe('consent for list writes (chunk H1)', () => {
  describe('isPlainYes', () => {
    it.each([
      'Yes.',
      'Yes, book it.',
      'yes please',
      'Yes, move it.',
      'OK go ahead',
      'Sure, do it',
      'haan kar do',
      'theek hai',
      'हाँ, बुक कर दीजिए',
      'जी हाँ',
      'Yes, I am sure',
      // FX20 J3 guard: Marathi's yes, as farmers typed it in the 21 Dec round.
      'हो',
      'होय',
      'हो, बुक करा',
      'ठीक आहे',
      'चालेल',
    ])('%s is a yes', (text) => expect(isPlainYes(text)).toBe(true));

    it.each([
      'OK, 1pm then for the LASIK consultation.',
      'Please also book a LASIK consultation for me on Thursday at 11.',
      '11 works for me. I’m Priya Test.',
      'Yes but make it 3pm',
      'yes, and also a cataract consultation',
      'No',
      'not now',
      'ok?',
      'Can you book it?',
      'nahi',
      'ok instead the other one',
      'Yes please, go ahead and book it for me right now thanks',
      '',
      // FX20 J3: Marathi's no, a change, and "हो" inside a Hindi sentence.
      'नाही',
      'नको',
      'हो, पण 11 वाजता',
      'हो सकता है?',
      'कल हो जाएगा, लेकिन अभी नहीं',
    ])('%s is not', (text) => expect(isPlainYes(text)).toBe(false));
  });

  describe('to a cancel question (FIX-14DEC P9)', () => {
    it.each([
      'yes cancel',
      'Yes, cancel it',
      'cancel it',
      'please cancel',
      'haan cancel kar do',
      'haan radd kar do',
      'ok cancel',
    ])('%s is a yes', (text) => expect(isPlainYes(text, 'cancel')).toBe(true));
    it.each([
      'no dont cancel',
      'cancel and book 3pm instead',
      'cancel the other one',
      'nahi',
      'cancel?',
    ])('%s is not', (text) => expect(isPlainYes(text, 'cancel')).toBe(false));
    it('"yes cancel" is still not a yes to a booking', () => {
      expect(isPlainYes('yes cancel')).toBe(false);
      expect(isPlainYes('yes cancel', 'create')).toBe(false);
    });
    it('an offer from before BT1 is a cancel by its question', () => {
      expect(
        offerAction({
          questions: { en: 'Shall I cancel your Eye checkup?', hi: '' },
        }),
      ).toBe('cancel');
      expect(
        offerAction({ questions: { en: 'Shall I book Eye checkup?', hi: '' } }),
      ).toBeUndefined();
    });
  });

  const list = {
    key: 'appointments',
    name: 'Appointments',
    settings: { title_field: 'slot', person_field: 'client' },
    fields: [
      {
        key: 'slot',
        label: 'Slot',
        type: ListFieldType.RELATION,
        options: { to: 'slots' },
      },
      {
        key: 'client',
        label: 'Client',
        type: ListFieldType.RELATION,
        options: { to: 'contact' },
      },
      { key: 'service', label: 'Service', type: ListFieldType.SELECT },
      { key: 'status', label: 'Status', type: ListFieldType.SELECT },
    ],
  } as unknown as ListDefinitionView;
  const record = (
    id: string,
    title: string,
    service: string,
    status = 'booked',
  ) =>
    ({
      id,
      title,
      display: { slot: title, client: 'Priya Test', service, status },
    }) as unknown as ListRecordView;

  it('a booking names the service, the day and time, and the person', () => {
    const offer = offerFor(
      list,
      'create',
      record('new', 'Sat 21 Nov 2026, 13:00', 'LASIK consultation'),
      null,
      true,
    );
    expect(offer.questions.en).toBe(
      'Shall I book LASIK consultation on Sat 21 Nov 2026, 13:00 for Priya Test?',
    );
    expect(offer.questions.hi).toContain('Sat 21 Nov 2026, 13:00');
  });

  it('names the time once when the slot says it too (BT1)', () => {
    const offer = offerFor(
      list,
      'create',
      record('new', 'Sat 28 Nov 2026, 10:00', 'Antenatal check-up'),
      null,
      true,
      { when: 'Sat 28 Nov 2026, 10:00' },
      'Anita Test',
    );
    expect(offer.questions.en).toBe(
      'Shall I book Antenatal check-up on Sat 28 Nov 2026, 10:00 for Anita Test?',
    );
    expect(offer.questions.hi.match(/Sat 28 Nov 2026, 10:00/g)).toHaveLength(1);
  });

  it('a contact known only by email or number is not named (FIX-14DEC P19)', () => {
    for (const label of ['asha.test@example.org', '+91 98200 00007']) {
      const offer = offerFor(
        list,
        'create',
        {
          id: 'new',
          title: 'Sat 21 Nov 2026, 13:00',
          display: {
            slot: 'Sat 21 Nov 2026, 13:00',
            client: label,
            service: 'Eye checkup',
            status: 'booked',
          },
        } as unknown as ListRecordView,
        null,
        true,
      );
      expect(offer.questions.en).toBe(
        'Shall I book Eye checkup on Sat 21 Nov 2026, 13:00?',
      );
      expect(offer.questions.hi).not.toContain(label);
    }
  });

  it('a booking for someone else says their name back (Q4 B13)', () => {
    const offer = offerFor(
      list,
      'create',
      record('new', 'Sat 21 Nov 2026, 13:00', 'Eye checkup'),
      null,
      true,
      {},
      'Lakshmi Rao',
    );
    expect(offer.questions.en).toBe(
      'Shall I book Eye checkup on Sat 21 Nov 2026, 13:00 for Lakshmi Rao?',
    );
  });

  it('a move names the entry it moves; a cancel says cancel', () => {
    const before = record('a', 'Sat 21 Nov 2026, 11:00', 'Eye checkup');
    const moved = offerFor(
      list,
      'update',
      record('a', 'Sat 21 Nov 2026, 13:00', 'LASIK consultation'),
      before,
      false,
    );
    expect(moved.questions.en).toBe(
      'Shall I change your Eye checkup on Sat 21 Nov 2026, 11:00 to LASIK consultation on Sat 21 Nov 2026, 13:00?',
    );
    const cancel = offerFor(
      list,
      'update',
      record('a', 'Sat 21 Nov 2026, 11:00', 'Eye checkup', 'cancelled'),
      before,
      false,
    );
    expect(cancel.questions.en).toBe(
      'Shall I cancel your Eye checkup on Sat 21 Nov 2026, 11:00?',
    );
  });

  it('the same entry gives the same key; another gives another', () => {
    const a = offerFor(
      list,
      'create',
      record('x', 'Sat 21 Nov 2026, 13:00', 'Eye checkup'),
      null,
      true,
    );
    const again = offerFor(
      list,
      'create',
      record('y', 'Sat 21 Nov 2026, 13:00', 'Eye checkup'),
      null,
      true,
    );
    const other = offerFor(
      list,
      'create',
      record('z', 'Sat 21 Nov 2026, 14:00', 'Eye checkup'),
      null,
      true,
    );
    expect(again.key).toBe(a.key);
    expect(other.key).not.toBe(a.key);
  });

  it('finds the question in the message that carried it, in either language', () => {
    const q = {
      en: 'Shall I book Eye checkup on Sat 21 Nov 2026, 11:00 for Priya Test?',
      hi: 'क्या मैं …?',
    };
    expect(questionShown(`Sure. ${q.en}`, q)).toBe(true);
    expect(questionShown('Shall I book it?', q)).toBe(false);
    expect(questionIn(q, 'hi')).toBe(q.hi);
    expect(questionIn(q, 'en')).toBe(q.en);
  });

  it('a model-written question names the entry when it gives its date, time and service', () => {
    const entry = record('x', 'Thu 26 Nov 2026, 13:00', 'LASIK consultation');
    expect(
      namesEntry(
        'Shall I book Thursday 26 Nov 2026 at 1:00 PM for a LASIK consultation?',
        list,
        entry,
      ),
    ).toBe(true);
    expect(
      namesEntry(
        'Shall I book 26 Nov at 13:00, LASIK consultation?',
        list,
        entry,
      ),
    ).toBe(true);
    // Another time, another day or another service is not this entry.
    expect(
      namesEntry(
        'Shall I book 26 Nov at 11:00, LASIK consultation?',
        list,
        entry,
      ),
    ).toBe(false);
    expect(
      namesEntry(
        'Shall I book 27 Nov at 13:00, LASIK consultation?',
        list,
        entry,
      ),
    ).toBe(false);
    expect(
      namesEntry('Shall I book 26 Nov at 13:00, Eye checkup?', list, entry),
    ).toBe(false);
  });

  it('a nameless contact is never said back, and the key ignores the person', () => {
    const nameless = {
      ...record('x', 'Sat 21 Nov 2026, 13:00', 'Eye checkup'),
      display: {
        slot: 'Sat 21 Nov 2026, 13:00',
        client: 'A contact',
        service: 'Eye checkup',
        status: 'booked',
      },
    } as unknown as ListRecordView;
    const named = record('y', 'Sat 21 Nov 2026, 13:00', 'Eye checkup');
    const a = offerFor(list, 'create', nameless, null, true);
    expect(a.questions.en).toBe(
      'Shall I book Eye checkup on Sat 21 Nov 2026, 13:00?',
    );
    expect(offerFor(list, 'create', named, null, true).key).toBe(a.key);
  });

  describe('ListConsentService', () => {
    const ctx = { chatbotId: 'bot', conversationId: 'conv', runId: 'run-1' };
    const q = {
      en: 'Shall I book Eye checkup on Sat 21 Nov 2026, 11:00 for Priya Test?',
      hi: 'क्या?',
    };

    it('gives the turn the offer only for a plain yes to the message that asked it', async () => {
      const consent = new ListConsentService(memoryRedis() as never);
      const offer = await consent.offer(
        ctx,
        'create_appointments',
        'k',
        'Appointments',
        q,
      );
      expect(
        await consent.consentFor('bot', 'conv', 'Yes, book it.', q.en),
      ).toBe(offer.id);
      expect(
        await consent.consentFor(
          'bot',
          'conv',
          'OK, 1pm then for the LASIK consultation.',
          q.en,
        ),
      ).toBeNull();
      expect(
        await consent.consentFor('bot', 'conv', 'Yes', 'Which time suits you?'),
      ).toBeNull();
    });

    it('accepts only the same tool and entry, from a later run, once', async () => {
      const consent = new ListConsentService(memoryRedis() as never);
      const offer = await consent.offer(
        ctx,
        'create_appointments',
        'k',
        'Appointments',
        q,
      );
      const later = { ...ctx, runId: 'run-2', consentOfferId: offer.id };
      expect(
        await consent.accepts(
          { ...ctx, consentOfferId: offer.id },
          'create_appointments',
          'k',
        ),
      ).toBeNull();
      expect(
        await consent.accepts(later, 'update_appointments', 'k'),
      ).toBeNull();
      expect(
        await consent.accepts(later, 'create_appointments', 'other'),
      ).toBeNull();
      expect(
        await consent.accepts(later, 'create_appointments', 'k'),
      ).not.toBeNull();
      await consent.consume('bot', 'conv');
      expect(
        await consent.accepts(later, 'create_appointments', 'k'),
      ).toBeNull();
    });

    it('a plain yes to a message naming the entry is accepted without a stored offer', async () => {
      const consent = new ListConsentService(memoryRedis() as never);
      await consent.rememberTurn(
        'run-9',
        'Yes, book it.',
        'Shall I book it at 10:00?',
      );
      const later = { ...ctx, runId: 'run-9' };
      expect(
        await consent.accepts(later, 'create_appointments', 'k', () => true),
      ).not.toBeNull();
      expect(
        await consent.accepts(later, 'create_appointments', 'k', () => false),
      ).toBeNull();
      await consent.rememberTurn(
        'run-10',
        'OK, 1pm then',
        'Shall I book it at 10:00?',
      );
      expect(
        await consent.accepts(
          { ...ctx, runId: 'run-10' },
          'create_appointments',
          'k',
          () => true,
        ),
      ).toBeNull();
    });

    it('fails closed when Redis fails', async () => {
      const redis = memoryRedis();
      redis.get.mockRejectedValue(new Error('down'));
      const consent = new ListConsentService(redis as never);
      expect(await consent.consentFor('bot', 'conv', 'Yes', q.en)).toBeNull();
      expect(
        await consent.accepts(
          { ...ctx, runId: 'run-2', consentOfferId: 'x' },
          'create_appointments',
          'k',
        ),
      ).toBeNull();
    });
  });

  describe('the run token dies with the run', () => {
    const service = new AgentRunTokenService({
      agentGatewaySecret: 'secret',
      publicApiBaseUrl: 'http://api.test',
      jwt: { accessToken: { secret: 'access' } },
    } as never);
    const claims = {
      chatbotId: 'bot',
      conversationId: 'conv',
      runId: 'run',
      contactId: null,
      tools: ['create_appointments'],
      consent: 'offer-1',
    };

    it('expires at the cap plus a second, and carries the consent', () => {
      const token = service.sign(claims, 45);
      const decoded = jwt.decode(token) as jwt.JwtPayload;
      expect(decoded.exp! - decoded.iat!).toBe(46);
      expect(service.verify(`Bearer ${token}`).consent).toBe('offer-1');
    });

    it('a call after the cap is refused', () => {
      const token = service.sign(claims, 45);
      const now = Date.now();
      const spy = jest.spyOn(Date, 'now').mockReturnValue(now + 47_000);
      try {
        expect(() => service.verify(`Bearer ${token}`)).toThrow(
          UnauthorizedException,
        );
      } finally {
        spy.mockRestore();
      }
    });
  });
});

describe('missingChoice (chunk H1)', () => {
  const { missingChoice } = require('../list-tools.service');
  const list = {
    settings: { person_field: 'client' },
    fields: [
      { key: 'service', label: 'Service', type: 'select' },
      { key: 'status', label: 'Status', type: 'select', default: 'booked' },
    ],
  };
  const def = {
    input_schema: {
      properties: {
        service: { enum: ['', 'Eye checkup', 'LASIK consultation'] },
        status: { enum: ['', 'booked'] },
      },
    },
  };

  it('offers only real options, never the empty "not given"', () => {
    expect(missingChoice(list, def, {})).toEqual({
      key: 'service',
      label: 'Service',
      options: ['Eye checkup', 'LASIK consultation'],
    });
    expect(missingChoice(list, def, { service: 'Eye checkup' })).toBeNull();
  });

  describe('the question and card name the right things (Q4 G5)', () => {
    const registrations = {
      key: 'registrations',
      name: 'Registrations',
      settings: { title_field: 'event', person_field: 'attendee' },
      rules: [{ id: 'r1', kind: 'capacity', config: {} }],
      fields: [
        {
          key: 'event',
          label: 'Event',
          type: ListFieldType.RELATION,
          options: { to: 'events' },
        },
        {
          key: 'attendee',
          label: 'Attendee',
          type: ListFieldType.RELATION,
          options: { to: 'contact' },
        },
        {
          key: 'guests',
          label: 'Guests',
          type: ListFieldType.NUMBER,
          default: 0,
        },
        { key: 'status', label: 'Status', type: ListFieldType.SELECT },
      ],
    } as unknown as ListDefinitionView;
    const registration = (guests: number, attendee = 'Sana Shaikh') =>
      ({
        id: 'reg-1',
        title: 'Bandra Sunday food drive',
        data: { event: 'ev-1', guests },
        display: {
          event: 'Bandra Sunday food drive',
          attendee,
          guests: String(guests),
          status: 'registered',
        },
        contact_id: 'c1',
      }) as unknown as ListRecordView;
    const related = {
      when: 'Sun 29 Nov 2026, 11:00',
      where: 'Bandra West station, skywalk exit',
    };

    it('names the day, time, place and places, never "book 0"', () => {
      const { questions } = offerFor(
        registrations,
        'create',
        registration(0),
        null,
        true,
        related,
      );
      expect(questions.en).toBe(
        'Shall I register Sana Shaikh for Bandra Sunday food drive on Sun 29 Nov 2026, 11:00 at Bandra West station, skywalk exit (1 place)?',
      );
      expect(questions.en).not.toMatch(/\b0\b/);
    });

    it('a yes still counts when only the quantity or name was filled after the question', () => {
      const asked = offerFor(
        registrations,
        'create',
        registration(0),
        null,
        true,
        related,
      );
      const after = offerFor(
        registrations,
        'create',
        registration(1, 'Sana S.'),
        null,
        true,
        related,
      );
      expect(after.key).toBe(asked.key);
    });

    it('the verb follows what the list is for (Q4 G5, approved 23 Nov)', () => {
      const as = (key: string, name: string) => ({
        ...registrations,
        key,
        name,
      });
      const ask = (l: ListDefinitionView, person?: string) =>
        offerFor(l, 'create', registration(0, person), null, true, related)
          .questions;

      const registered = ask(registrations, 'Try it');
      expect(registered.en).toMatch(
        /^Shall I register you for Bandra Sunday food drive/,
      );
      expect(registered.hi).toMatch(
        /^क्या मैं आपको .* के लिए रजिस्टर कर दूँ\?$/,
      );

      const callback = ask(as('callback_requests', 'Callback requests'));
      expect(callback.en).toMatch(
        /^Shall I request a callback for Sana Shaikh\b/,
      );
      expect(callback.hi).toMatch(
        /^क्या मैं Sana Shaikh के लिए कॉलबैक का अनुरोध भेज दूँ/,
      );

      const application = ask(as('applications', 'Volunteer applications'));
      expect(application.en).toMatch(
        /^Shall I send an application for .* for Sana Shaikh\?$/,
      );
      expect(application.hi).toMatch(
        /^क्या मैं Sana Shaikh के लिए .*आवेदन भेज दूँ\?$/,
      );

      const booking = ask(as('appointments', 'Appointments'));
      expect(booking.en).toMatch(/^Shall I book .* for Sana Shaikh\?$/);
      expect(booking.hi).toMatch(/बुक कर दूँ\?$/);

      const other = offerFor(
        as('enquiries', 'Enquiries'),
        'create',
        registration(0),
        null,
        false,
      ).questions;
      expect(other.en).toMatch(/^Shall I add this to Enquiries: /);
      expect(other.hi).toMatch(/^क्या मैं इसे Enquiries में जोड़ दूँ: /);
    });

    it("FX15 B-C6: an entry titled with the person's own name names them once", () => {
      const requests = {
        key: 'appointment_requests',
        name: 'Appointment requests',
        settings: { title_field: 'name', person_field: 'requester' },
        rules: [],
        fields: [
          { key: 'name', label: 'Name', type: ListFieldType.TEXT },
          { key: 'phone', label: 'Phone', type: ListFieldType.PHONE },
          {
            key: 'requester',
            label: 'Requester',
            type: ListFieldType.RELATION,
            options: { to: 'contact' },
          },
        ],
      } as unknown as ListDefinitionView;
      const record = {
        id: 'req-1',
        title: 'Meera Joshi',
        data: { name: 'Meera Joshi', phone: '+919876501234' },
        display: {
          name: 'Meera Joshi',
          phone: '+919876501234',
          requester: 'Meera Joshi',
        },
        contact_id: 'c1',
      } as unknown as ListRecordView;
      const q = offerFor(requests, 'create', record, null, false).questions;
      expect(q.en).toBe(
        'Shall I add this to Appointment requests: Meera Joshi, +919876501234?',
      );
      expect(q.en.match(/Meera Joshi/g)).toHaveLength(1);
      // The name they typed in the chat (Q4 H7) is the same name: still once.
      const typed = offerFor(
        requests,
        'create',
        record,
        null,
        false,
        {},
        'Meera Joshi',
      ).questions;
      expect(typed.en.match(/Meera Joshi/g)).toHaveLength(1);
    });

    it('an application names the short service, the centre, the person, then the phone (N-11)', () => {
      const applications = {
        key: 'applications',
        name: 'Applications',
        settings: { title_field: 'name', person_field: 'applicant' },
        fields: [
          { key: 'name', label: 'Name', type: ListFieldType.TEXT },
          { key: 'phone', label: 'Phone', type: ListFieldType.PHONE },
          {
            key: 'applicant',
            label: 'Applicant',
            type: ListFieldType.RELATION,
            options: { to: 'contact' },
          },
          { key: 'service', label: 'Service', type: ListFieldType.SELECT },
          {
            key: 'preferred_centre',
            label: 'Preferred centre',
            type: ListFieldType.TEXT,
          },
          { key: 'status', label: 'Status', type: ListFieldType.SELECT },
        ],
      } as unknown as ListDefinitionView;
      const record = {
        id: 'app-1',
        title: 'Ravi Test',
        data: {},
        display: {
          name: 'Ravi Test',
          phone: '9800000011',
          applicant: 'Ravi Test',
          service:
            'Aids and appliances (wheelchairs, hearing aids, crutches, white canes)',
          preferred_centre: 'Malviya Nagar centre',
          status: 'received',
        },
        contact_id: 'c1',
      } as unknown as ListRecordView;
      const { questions } = offerFor(
        applications,
        'create',
        record,
        null,
        false,
      );
      expect(questions.en).toBe(
        'Shall I send an application for aids and appliances at Malviya Nagar for Ravi Test (9800000011)?',
      );
      expect(questions.hi).toBe(
        'क्या मैं Ravi Test के लिए Malviya Nagar में Aids and appliances का आवेदन भेज दूँ (9800000011)?',
      );
      expect(
        shortService('Help with a disability certificate (UDID card)'),
      ).toBe('a disability certificate');
      expect(shortService('UDID card')).toBe('UDID card');
      expect(shortPlace('the Malviya Nagar centre')).toBe('Malviya Nagar');
      expect(shortPlace('Centre')).toBe('Centre');
    });

    it("never names Try it's test visitor", () => {
      const { questions } = offerFor(
        registrations,
        'create',
        registration(0, 'Try it'),
        null,
        true,
        related,
      );
      expect(questions.en).not.toMatch(/try it/i);
    });
  });
});

/** FX1 N9 (TF2; TF1 open question 1): a change or cancel names the entry by what it is and when. */
describe('naming the entry a change or cancel is about (FX1 N9)', () => {
  const view = (
    key: string,
    name: string,
    settings: Record<string, string>,
    fields: Array<[string, string, ListFieldType, string?]>,
  ) =>
    ({
      key,
      name,
      settings,
      fields: fields.map(([k, label, type, to]) => ({
        key: k,
        label,
        type,
        ...(to ? { options: { to } } : {}),
      })),
    }) as unknown as ListDefinitionView;
  const entry = (title: string, display: Record<string, string>) =>
    ({ id: 'e-1', title, display }) as unknown as ListRecordView;

  it('an application is withdrawn, by its service and who it is for', () => {
    const applications = view(
      'applications',
      'Applications',
      { title_field: 'name', person_field: 'applicant' },
      [
        ['name', 'Name', ListFieldType.TEXT],
        ['phone', 'Phone', ListFieldType.PHONE],
        ['applicant', 'Applicant', ListFieldType.RELATION, 'contact'],
        ['service', 'Service', ListFieldType.SELECT],
        ['preferred_centre', 'Preferred centre', ListFieldType.TEXT],
        ['status', 'Status', ListFieldType.SELECT],
      ],
    );
    const shown = {
      name: 'Kamla Devi Yadav',
      phone: '9415022334',
      service: 'Old-age pension',
      preferred_centre: 'Aliganj',
    };
    const offer = offerFor(
      applications,
      'update',
      entry('Kamla Devi Yadav', { ...shown, status: 'withdrawn' }),
      entry('Kamla Devi Yadav', { ...shown, status: 'submitted' }),
      false,
    );
    expect(offer.questions.en).toBe(
      'Shall I withdraw your old-age pension application for Kamla Devi Yadav?',
    );
    expect(offer.questions.hi).toBe(
      'क्या मैं Kamla Devi Yadav के लिए Old-age pension का आपका आवेदन वापस ले लूँ?',
    );
  });

  it('a question for the team is withdrawn by its own words, once', () => {
    const questions = view(
      'team_questions',
      'Questions for the team',
      { title_field: 'question', person_field: 'asker' },
      [
        ['question', 'Question', ListFieldType.LONG_TEXT],
        ['asker', 'Asker', ListFieldType.RELATION, 'contact'],
        ['topic', 'Topic', ListFieldType.TEXT],
        ['status', 'Status', ListFieldType.SELECT],
      ],
    );
    const asked = 'Is there a dress code for volunteers??';
    const shown = { question: asked, topic: 'volunteer policy' };
    const offer = offerFor(
      questions,
      'update',
      entry(asked, { ...shown, status: 'withdrawn' }),
      entry(asked, { ...shown, status: 'open' }),
      false,
    );
    expect(offer.questions.en).toBe(
      'Shall I withdraw your question “Is there a dress code for volunteers?”?',
    );
  });

  it('a booking moved names the session and both times', () => {
    const bookings = view(
      'bookings',
      'Bookings',
      { title_field: 'class', person_field: 'member' },
      [
        ['class', 'Class', ListFieldType.RELATION, 'classes'],
        ['member', 'Member', ListFieldType.RELATION, 'contact'],
        ['status', 'Status', ListFieldType.SELECT],
      ],
    );
    const at = (when: string) => ({ when });
    const before = entry('Calm Minds circle', {
      class: 'Calm Minds circle',
      status: 'booked',
    });
    const moved = offerFor(
      bookings,
      'update',
      entry('Calm Minds circle', {
        class: 'Calm Minds circle',
        status: 'booked',
      }),
      before,
      true,
      at('Wed 2 Dec 2026, 17:00'),
      undefined,
      at('Wed 9 Dec 2026, 17:00'),
    );
    expect(moved.questions.en).toBe(
      'Shall I move your Calm Minds circle booking from Wed 9 Dec 2026, 17:00 to Wed 2 Dec 2026, 17:00?',
    );
    const cancel = offerFor(
      bookings,
      'update',
      entry('Calm Minds circle', {
        class: 'Calm Minds circle',
        status: 'cancelled',
      }),
      before,
      true,
      at('Wed 9 Dec 2026, 17:00'),
      undefined,
      at('Wed 9 Dec 2026, 17:00'),
    );
    expect(cancel.questions.en).toBe(
      'Shall I cancel your Calm Minds circle booking on Wed 9 Dec 2026, 17:00?',
    );
    expect(cancel.questions.hi).toBe(
      'क्या मैं Wed 9 Dec 2026, 17:00 की आपकी Calm Minds circle की बुकिंग रद्द कर दूँ?',
    );
  });
});

describe('an application for someone else (FX1 re-check, Haq Sahayak)', () => {
  it('is for the name on it, not the person in the chat', () => {
    const applications = {
      key: 'applications',
      name: 'Applications',
      settings: { title_field: 'name', person_field: 'applicant' },
      fields: [
        { key: 'name', label: 'Name', type: ListFieldType.TEXT },
        { key: 'phone', label: 'Phone', type: ListFieldType.PHONE },
        {
          key: 'applicant',
          label: 'Applicant',
          type: ListFieldType.RELATION,
          options: { to: 'contact' },
        },
        { key: 'service', label: 'Service', type: ListFieldType.SELECT },
        { key: 'status', label: 'Status', type: ListFieldType.SELECT },
      ],
    } as unknown as ListDefinitionView;
    const entry = (status: string) =>
      ({
        id: 'a-1',
        title: 'Kamla Devi Yadav',
        display: {
          name: 'Kamla Devi Yadav',
          phone: '+919415022334',
          applicant: 'Shabnam Ali',
          service: 'Old-age pension',
          status,
        },
      }) as unknown as ListRecordView;
    expect(
      offerFor(applications, 'create', entry('submitted'), null, false)
        .questions.en,
    ).toBe(
      'Shall I send an application for old-age pension for Kamla Devi Yadav (+919415022334)?',
    );
    expect(
      offerFor(
        applications,
        'update',
        entry('withdrawn'),
        entry('submitted'),
        false,
      ).questions.en,
    ).toBe(
      'Shall I withdraw your old-age pension application for Kamla Devi Yadav?',
    );
  });
});

/**
 * FX15 B-C6: in a Hinglish chat the confirm card asked its question in Devanagari under "Confirm
 * karein / Badlein" (the question had only English and Hindi, and every `hi…` tag read as Hindi),
 * and the next question came in English (the model was told to ask the English one, word for word).
 */
describe('FX15 B-C6: the confirm question in Hinglish', () => {
  const appointments = {
    key: 'appointments',
    name: 'Appointments',
    settings: { title_field: 'slot', person_field: 'client' },
    fields: [
      {
        key: 'slot',
        label: 'Slot',
        type: ListFieldType.RELATION,
        options: { to: 'slots' },
      },
      {
        key: 'client',
        label: 'Client',
        type: ListFieldType.RELATION,
        options: { to: 'contact' },
      },
      { key: 'service', label: 'Service', type: ListFieldType.SELECT },
      { key: 'status', label: 'Status', type: ListFieldType.SELECT },
    ],
  } as unknown as ListDefinitionView;
  const booked = {
    id: 'new',
    title: 'Sat 21 Nov 2026, 13:00',
    display: {
      slot: 'Sat 21 Nov 2026, 13:00',
      client: 'Priya Test',
      service: 'LASIK consultation',
      status: 'booked',
    },
  } as unknown as ListRecordView;
  const offer = offerFor(appointments, 'create', booked, null, true);

  it('every question has a Hinglish version, in Latin letters and the "hum" form', () => {
    const hl = offer.questions.hl!;
    expect(hl).toMatch(/^Kya hum /);
    expect(hl).toContain('Sat 21 Nov 2026, 13:00');
    expect(hl).not.toMatch(/[\u0900-\u097F]/);
    expect(hl).not.toMatch(/\bmain\b/i);
  });

  it('a Hinglish chat gets the Hinglish question; Hindi gets Devanagari; English stays', () => {
    expect(questionIn(offer.questions, 'hi-latn')).toBe(offer.questions.hl);
    expect(questionIn(offer.questions, 'hi')).toBe(offer.questions.hi);
    expect(questionIn(offer.questions, 'en')).toBe(offer.questions.en);
  });

  it('an offer stored before the Hinglish version asks a Hinglish chat in English, never in Devanagari', () => {
    const old = { en: offer.questions.en, hi: offer.questions.hi };
    expect(questionIn(old, 'hi-latn')).toBe(old.en);
  });

  it('a yes to the Hinglish question counts, as to the others', () => {
    expect(
      questionShown(`Theek hai. ${offer.questions.hl}`, offer.questions),
    ).toBe(true);
  });

  it('a reply that asks it in English in a Hinglish chat asks it in Hinglish, keeping the rest', () => {
    const reply = `Slot mil gaya. ${offer.questions.en}`;
    expect(withQuestionIn(reply, offer.questions, 'hi-latn')).toBe(
      `Slot mil gaya. ${offer.questions.hl}`,
    );
    expect(withQuestionIn(reply, offer.questions, 'en')).toBe(reply);
  });

  it('the model is told the question in each script, word for word', () => {
    const told = askFirstMessage(offer.questions.en, offer.questions);
    expect(told).toContain(offer.questions.hl!);
    expect(told).toContain(offer.questions.hi);
  });
});

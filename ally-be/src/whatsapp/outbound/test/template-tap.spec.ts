import { MetaWhatsAppProvider } from '../../provider/meta-whatsapp.provider';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { buttonKind } from '../uses/outbound-actions.service';

/** WA-B §4: a tap on a template's quick-reply button. */
describe('WA-B template button taps', () => {
  const provider = new MetaWhatsAppProvider({
    whatsapp: {
      phoneNumberId: '123',
      accessToken: 'token',
      graphApiVersion: 'v25.0',
    },
  } as never);

  it('a reminder’s button carries Ally’s payload as the tap', () => {
    const [message] = provider.parseInbound(
      recordedWebhook('template-button-tap'),
    );
    expect(message).toMatchObject({
      text: 'Cancel',
      actionId: 'outbound:Q2FuY2VsVGFwMDAx',
    });
  });

  it('a button without Ally’s payload is the person’s words (so "Stop" still opts out)', () => {
    const [message] = provider.parseInbound(
      recordedWebhook('template-button-stop'),
    );
    expect(message.text).toBe('Stop');
    expect(message.actionId).toBeUndefined();
  });

  it('knows Confirm, Change and Cancel by their words, else by their place', () => {
    expect(buttonKind('Confirm', 2)).toBe('confirm');
    expect(buttonKind('पक्का करें', 2)).toBe('confirm');
    expect(buttonKind('Reschedule', 0)).toBe('change');
    expect(buttonKind('रद्द करें', 0)).toBe('cancel');
    expect(buttonKind('Yes, I will come', 1)).toBe('confirm');
    expect(buttonKind('Something', 1)).toBe('change');
    expect(buttonKind('Fourth', 3)).toBeNull();
  });
});

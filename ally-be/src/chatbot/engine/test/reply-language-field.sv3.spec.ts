import { replyLanguageField } from '../agent-runtime-runner.service';
import { languageSource, messageLanguageOf } from '../reply-language';

// SV3-17 (E-22): ally-be names each message's language for ally-ai.
describe('SV3-17 reply_language', () => {
  it('Marathi is Marathi, English is English, Hinglish is Hinglish', () => {
    expect(messageLanguageOf('रविवारी दवाखाना उघडा आहे का?')).toBe('mr');
    expect(messageLanguageOf('Is the clinic open on Sunday?')).toBe('en');
    expect(messageLanguageOf('kya clinic sunday ko khula hai')).toBe('hi-Latn');
  });

  it('a message with no language of its own takes the last one that had one', () => {
    const history = [{ role: 'user', content: 'रविवारी दवाखाना उघडा आहे का?' }];
    expect(messageLanguageOf(languageSource('9876501234', history))).toBe('mr');
  });

  it('is sent only when known', () => {
    expect(replyLanguageField('mr')).toEqual({ reply_language: 'mr' });
    expect(replyLanguageField(null)).toEqual({});
  });
});

import { carriesPersonalData, maskPersonalData } from '../../privacy/pii-scan';
import { isBoilerplate, looksLikeChrome } from '../boilerplate';
import { detectLanguage, fallbackTitle } from '../script-language';

describe('detectLanguage (script)', () => {
  it('reads Devanagari as Hindi and Latin as English', () => {
    expect(detectLanguage(['तनाव के लक्षण और उपाय'])).toBe('hi');
    expect(detectLanguage(['Signs of stress and what helps'])).toBe('en');
  });
  it('needs 30% of letters in the script', () => {
    expect(detectLanguage(['Call our helpline today for support नमस्ते'])).toBe(
      'en',
    );
  });
  it('reads Tamil and Kannada', () => {
    expect(detectLanguage(['மன அழுத்தம்'])).toBe('ta');
    expect(detectLanguage(['ಒತ್ತಡ ನಿರ್ವಹಣೆ'])).toBe('kn');
  });
  it('gives a fallback title in the language', () => {
    expect(fallbackTitle('hi', 2)).toBe('भाग 2');
    expect(fallbackTitle('en', 2)).toBe('Part 2');
  });
});

describe('masking before the chaptering model (D5, K11)', () => {
  const text =
    'Call Sunita Verma on +91 98765 43210 or write to sunita@example.com. Aadhaar 2345 6789 0123, PAN ABCDE1234F.';

  it('masks every pattern and every found name', () => {
    const masked = maskPersonalData(text, ['Sunita Verma']);
    expect(masked).not.toMatch(/98765|sunita@|2345 6789|ABCDE1234F|Sunita/i);
    expect(masked).toContain('[name]');
    expect(masked).toContain('[phone]');
    expect(masked).toContain('[email]');
  });

  it('flags a title carrying a found name, or part of one', () => {
    expect(carriesPersonalData('Sunita’s story', ['Sunita Verma'])).toBe(true);
    expect(carriesPersonalData('Call 9876543210', [])).toBe(true);
    expect(carriesPersonalData('Opening hours', ['Sunita Verma'])).toBe(false);
  });
});

describe('boilerplate', () => {
  it('reads short site chrome on a web page as boilerplate', () => {
    expect(looksLikeChrome('Join our mailing list')).toBe(true);
    expect(looksLikeChrome('Already have an account? Sign In')).toBe(true);
    expect(isBoilerplate('Join our mailing list', 'h', true, new Map())).toBe(
      true,
    );
    expect(isBoilerplate('Join our mailing list', 'h', false, new Map())).toBe(
      false,
    );
  });
  it('a passage repeated on other pages is boilerplate wherever it is', () => {
    expect(
      isBoilerplate(
        'Donate to support our work today',
        'h1',
        false,
        new Map([['h1', 2]]),
      ),
    ).toBe(true);
  });
  it('ordinary content is not', () => {
    expect(
      looksLikeChrome(
        'Stress shows up as poor sleep, irritability and trouble concentrating. Here is what helps.',
      ),
    ).toBe(false);
  });
});

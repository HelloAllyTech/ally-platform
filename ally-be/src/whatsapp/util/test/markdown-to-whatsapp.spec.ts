import { markdownToWhatsApp as md } from '../markdown-to-whatsapp';

describe('markdownToWhatsApp', () => {
  describe('emphasis', () => {
    it('turns **bold** and __bold__ into *bold*', () => {
      expect(md('This is **important** now')).toBe('This is *important* now');
      expect(md('This is __important__ now')).toBe('This is *important* now');
    });

    it('turns ***bold italic*** into *_bold italic_*', () => {
      expect(md('a ***really*** big deal')).toBe('a *_really_* big deal');
    });

    it('turns ~~strike~~ into ~strike~', () => {
      expect(md('was ~~ten~~ eleven')).toBe('was ~ten~ eleven');
    });

    it('leaves single *x* and _x_ alone: that is WhatsApp bold and italic already', () => {
      expect(md('a *bold* and _italic_ word')).toBe(
        'a *bold* and _italic_ word',
      );
    });

    it('handles several spans and a span across words', () => {
      expect(md('**one** and **two words** and **three**')).toBe(
        '*one* and *two words* and *three*',
      );
    });

    it('makes an italic inside bold an underscore italic, since WhatsApp cannot nest asterisks', () => {
      expect(md('**a *b* c**')).toBe('*a _b_ c*');
    });

    it('keeps an underscore italic inside bold', () => {
      expect(md('**a _b_ c**')).toBe('*a _b_ c*');
    });

    it('does not treat snake_case or a lone double underscore as emphasis', () => {
      expect(md('set my_var_name to 2')).toBe('set my_var_name to 2');
      expect(md('a __init__ method')).toBe('a *init* method');
      expect(md('use __ as a placeholder __')).toBe(
        'use __ as a placeholder __',
      );
    });

    it('does not turn spaced asterisks (maths) into bold', () => {
      expect(md('2 ** 3 and 4 * 5 * 6')).toBe('2 ** 3 and 4 * 5 * 6');
    });

    it('leaves an unmatched marker alone', () => {
      expect(md('half **open')).toBe('half **open');
      expect(md('half open**')).toBe('half open**');
    });

    it('does not match across lines', () => {
      expect(md('**one\ntwo**')).toBe('**one\ntwo**');
    });
  });

  describe('headings', () => {
    it('turns every heading level into a bold line', () => {
      expect(md('# One')).toBe('*One*');
      expect(md('## Two')).toBe('*Two*');
      expect(md('###### Six')).toBe('*Six*');
    });

    it('drops closing hashes and inner bold markers', () => {
      expect(md('## Title ##')).toBe('*Title*');
      expect(md('# A **big** title')).toBe('*A big title*');
    });

    it('needs a space after the hashes, so a hashtag is not a heading', () => {
      expect(md('#hashtag stays')).toBe('#hashtag stays');
    });

    it('keeps the rest of the message', () => {
      expect(md('# Fees\nIt costs **₹500**.')).toBe('*Fees*\nIt costs *₹500*.');
    });
  });

  describe('lists', () => {
    it('turns * and + bullets into "- " and keeps "- "', () => {
      expect(md('* one\n+ two\n- three')).toBe('- one\n- two\n- three');
    });

    it('keeps numbered lists and nesting indentation', () => {
      expect(md('1. one\n2. two\n   * inner')).toBe(
        '1. one\n2. two\n   - inner',
      );
    });

    it('does not mistake a leading *bold* for a bullet', () => {
      expect(md('*bold* start')).toBe('*bold* start');
    });

    it('formats emphasis inside a bullet', () => {
      expect(md('* **Mon** 9 to 5')).toBe('- *Mon* 9 to 5');
    });
  });

  describe('links and images', () => {
    it('turns [text](url) into "text (url)"', () => {
      expect(md('See [our fees](https://ex.com/fees) today')).toBe(
        'See our fees (https://ex.com/fees) today',
      );
    });

    it('gives a bare url when the text is the url', () => {
      expect(md('[https://ex.com](https://ex.com)')).toBe('https://ex.com');
      expect(md('[ex.com](https://ex.com)')).toBe('https://ex.com');
    });

    it('drops a link title', () => {
      expect(md('[a](https://ex.com "Title")')).toBe('a (https://ex.com)');
    });

    it('turns <url> into the url', () => {
      expect(md('Visit <https://ex.com> now')).toBe('Visit https://ex.com now');
    });

    it('keeps alt text before an image url, or the bare url without alt text', () => {
      expect(md('![logo](https://ex.com/a.png)')).toBe(
        'logo https://ex.com/a.png',
      );
      expect(md('![](https://ex.com/a.png)')).toBe('https://ex.com/a.png');
    });

    it('leaves a bare url and plain brackets alone', () => {
      expect(md('go to https://ex.com/a_b_c now')).toBe(
        'go to https://ex.com/a_b_c now',
      );
      expect(md('see [1] and (2)')).toBe('see [1] and (2)');
    });

    it('formats a link inside bold', () => {
      expect(md('**[Book](https://ex.com/book)**')).toBe(
        '*Book (https://ex.com/book)*',
      );
    });
  });

  describe('code', () => {
    it('keeps a fenced block as ``` and drops the language tag', () => {
      expect(md('```js\nconst a = **b**;\n```')).toBe(
        '```\nconst a = **b**;\n```',
      );
    });

    it('does not rewrite Markdown inside a fence or inline code', () => {
      expect(md('run `a **b** [c](d)` then **go**')).toBe(
        'run `a **b** [c](d)` then *go*',
      );
      expect(md('```\n# not a heading\n* not a bullet\n```')).toBe(
        '```\n# not a heading\n* not a bullet\n```',
      );
    });

    it('closes an unterminated fence at the end of the text', () => {
      expect(md('```\nopen **code**')).toBe('```\nopen **code**\n```');
    });

    it('handles text before and after a fence', () => {
      expect(md('**Run:**\n```\nls\n```\n**Done**')).toBe(
        '*Run:*\n```\nls\n```\n*Done*',
      );
    });
  });

  describe('blocks', () => {
    it('drops a horizontal rule line', () => {
      expect(md('one\n---\ntwo')).toBe('one\n\ntwo');
      expect(md('one\n***\ntwo')).toBe('one\n\ntwo');
    });

    it('keeps a quote', () => {
      expect(md('> a **quote**')).toBe('> a *quote*');
    });

    it('turns a table into rows without the divider', () => {
      expect(md('| Day | Time |\n|---|---|\n| Mon | 9 |')).toBe(
        'Day | Time\n\nMon | 9',
      );
    });
  });

  describe('escapes', () => {
    it('drops the backslash of an escaped marker and does not format it', () => {
      expect(md('a \\*star\\* here')).toBe('a *star* here');
      expect(md('\\# not a heading')).toBe('# not a heading');
    });
  });

  describe('edges', () => {
    it('passes empty and plain text through unchanged', () => {
      expect(md('')).toBe('');
      expect(md('Just a plain sentence.\n\nWith two paragraphs.')).toBe(
        'Just a plain sentence.\n\nWith two paragraphs.',
      );
    });

    it('leaves non-Latin text and emoji untouched around the markers', () => {
      expect(md('**नमस्ते** दोस्त 🙂')).toBe('*नमस्ते* दोस्त 🙂');
    });

    it('converts a realistic reply', () => {
      const reply = [
        '## Fees',
        '',
        'Here is what we **charge**:',
        '',
        '* Intake: **₹500**',
        '* Follow-up: ~~₹400~~ ₹350',
        '',
        'Book at [our page](https://ex.com/book) or call us.',
      ].join('\n');
      expect(md(reply)).toBe(
        [
          '*Fees*',
          '',
          'Here is what we *charge*:',
          '',
          '- Intake: *₹500*',
          '- Follow-up: ~₹400~ ₹350',
          '',
          'Book at our page (https://ex.com/book) or call us.',
        ].join('\n'),
      );
    });
  });

  describe('idempotence', () => {
    const samples = [
      'plain text',
      'This is **bold** and ~~strike~~ and `code`',
      '# Title\n\n* a\n* b\n\n[x](https://ex.com)',
      '***both*** and **a *b* c**',
      '```js\nlet a = **b**\n```\ntext',
      '| a | b |\n|---|---|\n| 1 | 2 |',
      '> quote **x**\n---\n1. one\n2. two',
      '\\*escaped\\* and my_var_name and __init__',
      '*already* _whatsapp_ ~formatted~ text',
    ];
    it.each(samples)('a second pass changes nothing: %s', (sample) => {
      const once = md(sample);
      expect(md(once)).toBe(once);
    });
  });
});

import { readFileSync } from 'fs';
import { join } from 'path';

import {
  opensElement,
  renderTemplate,
  stripMarkdownFences,
} from '../autofill-shared.util';

describe('stripMarkdownFences', () => {
  it('returns plain text unchanged', () => {
    expect(stripMarkdownFences('hello world')).toBe('hello world');
  });

  it('trims surrounding whitespace', () => {
    expect(stripMarkdownFences('  hello  ')).toBe('hello');
  });

  it('strips a leading ``` fence with no language tag', () => {
    expect(stripMarkdownFences('```\n{"a":1}\n```')).toBe('{"a":1}');
  });

  it('strips a ```json fenced block', () => {
    expect(stripMarkdownFences('```json\n{"a":1}\n```')).toBe('{"a":1}');
  });

  it('strips a ```html fenced block around HTML output', () => {
    const input = '```html\n<p>Hello <strong>world</strong></p>\n```';
    expect(stripMarkdownFences(input)).toBe(
      '<p>Hello <strong>world</strong></p>',
    );
  });

  it('strips arbitrary language tags on the opening fence', () => {
    expect(stripMarkdownFences('```ts\nconst x = 1;\n```')).toBe(
      'const x = 1;',
    );
  });

  it('matches the language tag case-insensitively', () => {
    expect(stripMarkdownFences('```HTML\n<p>x</p>\n```')).toBe('<p>x</p>');
  });

  it('strips fences when only a leading fence is present', () => {
    expect(stripMarkdownFences('```html\n<p>x</p>')).toBe('<p>x</p>');
  });

  it('strips a trailing fence when only it is present', () => {
    expect(stripMarkdownFences('<p>x</p>\n```')).toBe('<p>x</p>');
  });

  it('leaves unfenced HTML untouched', () => {
    const html = '<p>Hello</p><ul><li>a</li><li>b</li></ul>';
    expect(stripMarkdownFences(html)).toBe(html);
  });

  it('does not strip inline backticks inside content', () => {
    const input = 'use `npm install` to add deps';
    expect(stripMarkdownFences(input)).toBe(input);
  });
});

describe('renderTemplate', () => {
  it('fills {{name}} and a bare <name> placeholder', () => {
    expect(
      renderTemplate('Hi {{ name }}, meet <name>.', { name: 'Asha' }),
    ).toBe('Hi Asha, meet Asha.');
  });

  it('empties an unknown {{name}} and keeps an unknown <name>', () => {
    expect(renderTemplate('a{{missing}}b <other> c', {})).toBe('ab <other> c');
  });

  it('keeps a <name> tag that opens a <name>…</name> element', () => {
    const template =
      'Message:\n<message>\n{{message}}\n</message>\n<text>\n{{reply}}\n</text>';
    expect(
      renderTemplate(template, {
        message: 'are you real?',
        reply: 'No, a bot.',
      }),
    ).toBe(
      'Message:\n<message>\nare you real?\n</message>\n<text>\nNo, a bot.\n</text>',
    );
  });

  it('renders the output screen default with each delimiter once', () => {
    const template = readFileSync(
      join(__dirname, '../../../prompts/output_screen/screen.txt'),
      'utf8',
    );
    const out = renderTemplate(template, {
      context: 'CTX_X',
      message: 'MSG_X',
      reply: 'REPLY_X',
    });
    expect(out.split('MSG_X')).toHaveLength(2);
    expect(out.split('REPLY_X')).toHaveLength(2);
    expect(out).toMatch(/<person_message>\nMSG_X\n<\/person_message>/);
    expect(out).toMatch(/<text>\nREPLY_X\n<\/text>/);
  });

  it('still fills a lone <name> placed before a <name>…</name> element', () => {
    expect(
      renderTemplate('Say <reply>. Answer as <reply>{{reply}}</reply>.', {
        reply: 'ok',
      }),
    ).toBe('Say ok. Answer as <reply>ok</reply>.');
  });

  it('still fills <name> inside an inserted value, as before', () => {
    expect(
      renderTemplate('{{scene}}', {
        scene: 'Greet <learner>.',
        learner: 'Ravi',
      }),
    ).toBe('Greet Ravi.');
  });

  it('does not treat a variable value as a closing tag for the template', () => {
    expect(
      renderTemplate('<feedback>\n{{rubric}}', {
        feedback: 'F',
        rubric: '</feedback>',
      }),
    ).toBe('F\n</feedback>');
  });
});

describe('opensElement', () => {
  it('is true when the next same-named tag closes it', () => {
    const t = '<a>x</a>';
    expect(opensElement(t, 'a', 3)).toBe(true);
  });

  it('is false for a lone tag or one followed by another opening tag', () => {
    expect(opensElement('<a> then <a>x</a>', 'a', 3)).toBe(false);
    expect(opensElement('<a> and nothing', 'a', 3)).toBe(false);
  });
});

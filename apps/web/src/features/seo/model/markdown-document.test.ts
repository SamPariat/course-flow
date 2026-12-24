import { describe, expect, it } from 'vitest';

import { MarkdownDocument } from './markdown-document';

describe('MarkdownDocument', () => {
  it('writes headings, paragraphs, lists, links and tables', () => {
    const document = new MarkdownDocument()
      .heading(1, 'Title')
      .paragraph('Words')
      .list([MarkdownDocument.link('A [b]', 'https://site.test/a')])
      .table(['#', 'Lecture'], [['1', 'x | y']]);
    expect(document.toString()).toBe(
      '# Title\n\nWords\n\n- [A \\[b\\]](https://site.test/a)\n\n| # | Lecture |\n| --- | --- |\n| 1 | x \\| y |\n',
    );
  });

  it('keeps text from the catalogue on its own line', () => {
    expect(new MarkdownDocument().paragraph('one\n# two <b>').toString()).toBe('one # two &lt;b>\n');
  });

  it('leaves no empty block for text that is empty', () => {
    expect(new MarkdownDocument().heading(2, 'Unit 1').paragraph('').paragraph('x').toString()).toBe(
      '## Unit 1\n\nx\n',
    );
  });
});

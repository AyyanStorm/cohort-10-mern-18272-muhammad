import { htmlToMarkdown, markdownToHtml } from '../utils/markdown.js';
import { clearDraft, draftKey, readDraft, writeDraft } from '../utils/drafts.js';

describe('markdown conversion', () => {
  it('converts markdown blocks and inline formatting to editor HTML', () => {
    const html = markdownToHtml(
      '# Heading\n\nA **bold** and *soft* note with ~~old~~ and `code`.\n\n- one\n- two\n\n- [x] done\n- [ ] todo\n\n> quoted line\n\n```js\nconst x = 1;\n```\n\n[Site](https://example.com)',
    );
    expect(html).toContain('<h1>Heading</h1>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>soft</em>');
    expect(html).toContain('<s>old</s>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<ul><li><p>one</p></li><li><p>two</p></li></ul>');
    expect(html).toContain('data-type="taskList"');
    expect(html).toContain('data-checked="true"');
    expect(html).toContain('<blockquote><p>quoted line</p></blockquote>');
    expect(html).toContain('<pre><code>const x = 1;</code></pre>');
    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">Site</a>');
  });

  it('escapes raw HTML and rejects unsafe URLs', () => {
    const html = markdownToHtml('<script>alert(1)</script>\n\n[bad](javascript:alert(1))');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('href="javascript');
  });

  it('converts editor HTML back to markdown', () => {
    const markdown = htmlToMarkdown(
      '<h1>Heading</h1><p>Hello <strong>world</strong> and <em>friends</em> with <s>old</s> <code>code</code></p><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>done</p></li><li data-type="taskItem" data-checked="false"><p>todo</p></li></ul><blockquote><p>quote</p></blockquote><pre><code>const x = 1;</code></pre>',
    );
    expect(markdown).toContain('# Heading');
    expect(markdown).toContain('**world**');
    expect(markdown).toContain('*friends*');
    expect(markdown).toContain('~~old~~');
    expect(markdown).toContain('`code`');
    expect(markdown).toContain('- [x] done');
    expect(markdown).toContain('- [ ] todo');
    expect(markdown).toContain('> quote');
    expect(markdown).toContain('```\nconst x = 1;\n```');
  });

  it('round-trips headings, lists and bold text through markdown and back', () => {
    const markdown = '# Plan\n\n- **first**\n- second\n\n> keep going';
    const html = markdownToHtml(markdown);
    const roundTripped = htmlToMarkdown(html);
    expect(roundTripped).toContain('# Plan');
    expect(roundTripped).toContain('- **first**');
    expect(roundTripped).toContain('- second');
    expect(roundTripped).toContain('> keep going');
  });
});

describe('recovery drafts storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('stores existing-note drafts in localStorage and new-note drafts in sessionStorage', () => {
    expect(draftKey(7)).toBe('memospace:draft:v1:note:7');
    expect(draftKey(null)).toBe('memospace:draft:v1:new');

    expect(writeDraft(7, { title: 'Note', content: '<p>Body</p>', folder: 'Work' })).toBe(true);
    expect(window.localStorage.getItem('memospace:draft:v1:note:7')).toContain('Body');
    expect(window.sessionStorage.getItem('memospace:draft:v1:new')).toBeNull();
    expect(readDraft(7)).toMatchObject({ title: 'Note', content: '<p>Body</p>', folder: 'Work' });

    expect(writeDraft(null, { title: 'New', content: '<p>Draft</p>', folder: '' })).toBe(true);
    expect(window.localStorage.getItem('memospace:draft:v1:new')).toBeNull();
    expect(window.sessionStorage.getItem('memospace:draft:v1:new')).toContain('Draft');
    expect(readDraft(null)).toMatchObject({ title: 'New', content: '<p>Draft</p>' });
  });

  it('clears drafts and ignores malformed storage entries', () => {
    writeDraft(7, { title: 'Note', content: '<p>Body</p>', folder: '' });
    clearDraft(7);
    expect(readDraft(7)).toBeNull();

    window.localStorage.setItem('memospace:draft:v1:note:9', '{not json');
    expect(readDraft(9)).toBeNull();
    window.localStorage.setItem('memospace:draft:v1:note:10', JSON.stringify({ title: 'x' }));
    expect(readDraft(10)).toBeNull();
  });
});

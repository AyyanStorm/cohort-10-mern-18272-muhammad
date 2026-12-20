import { sanitizePreviewHtml } from '../utils/noteHtml.js';
import { renderEquationsInHtml, renderLatex } from '../utils/equations.js';
import { canConvertToMarkdown } from '../utils/markdown.js';

describe('advanced editor utilities', () => {
  it('keeps safe advanced blocks in preview HTML', () => {
    const clean = sanitizePreviewHtml(
      '<table><tbody><tr><th colspan="2">Head</th></tr><tr><td colwidth="100">Cell</td></tr></tbody></table>' +
        '<span data-equation data-latex="a^2+b^2=c^2" class="equation-node">a^2+b^2=c^2</span>' +
        '<mark data-color="#F5D76E" style="background-color: #F5D76E">hi</mark>' +
        '<span style="color: #E16A3A">orange</span>' +
        '<div data-callout="warning" class="callout callout--warning"><p>Careful</p></div>' +
        '<details data-collapsible class="collapsible" open="open"><summary class="collapsible__summary">More</summary><div class="collapsible__content"><p>Inside</p></div></details>' +
        '<pre><code class="language-javascript"><span class="hljs-keyword">const</span> x = 1;</code></pre>',
    );
    expect(clean).toContain('<table>');
    expect(clean).toContain('colspan="2"');
    expect(clean).toContain('data-equation');
    expect(clean).toContain('data-latex="a^2+b^2=c^2"');
    expect(clean).toContain('background-color');
    expect(clean).toContain('color: rgb(225, 106, 58)');
    expect(clean).toContain('data-callout="warning"');
    expect(clean).toContain('collapsible__summary');
    expect(clean).toContain('language-javascript');
    expect(clean).toContain('hljs-keyword');
  });

  it('strips unsafe styles, scripts and event handlers in preview HTML', () => {
    const clean = sanitizePreviewHtml(
      '<p onclick="alert(1)">Hi</p><script>alert(2)</script><span style="color: expression(alert(1))">bad</span><a href="javascript:alert(1)">x</a>',
    );
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('expression');
    expect(clean).not.toContain('javascript:');
  });

  it('renders equations to KaTeX HTML and escapes invalid input safely', () => {
    expect(renderLatex('E = mc^2')).toContain('katex');
    const html = renderEquationsInHtml(
      '<p>Energy <span data-equation data-latex="E = mc^2" class="equation-node">E = mc^2</span></p>',
    );
    expect(html).toContain('katex');
    expect(html).not.toContain('data-equation');
    expect(html).not.toContain('<script');
  });

  it('only allows Markdown mode for basic rich text', () => {
    expect(canConvertToMarkdown('<h1>Plan</h1><p><strong>Hello</strong></p>')).toBe(true);
    expect(canConvertToMarkdown('<table><tbody><tr><td>x</td></tr></tbody></table>')).toBe(false);
    expect(canConvertToMarkdown('<div data-callout="info">x</div>')).toBe(false);
    expect(canConvertToMarkdown('<details data-collapsible>')).toBe(false);
    expect(canConvertToMarkdown('<mark data-color="#F5D76E">x</mark>')).toBe(false);
    expect(canConvertToMarkdown('<span data-equation data-latex="x">x</span>')).toBe(false);
    expect(canConvertToMarkdown('<span style="color: #E16A3A">x</span>')).toBe(false);
  });
});

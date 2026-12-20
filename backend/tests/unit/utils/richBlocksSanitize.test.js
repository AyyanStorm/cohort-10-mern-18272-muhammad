import { expect } from 'chai';

import { sanitizeNoteContent } from '../../../src/utils/sanitize.js';

describe('sanitizeNoteContent rich blocks', () => {
  it('keeps tables with colspan/rowspan/colwidth attributes', () => {
    const html = sanitizeNoteContent(
      '<table><tbody><tr><th colspan="2">Head</th></tr><tr><td colwidth="120"><p>Cell</p></td><td><p>Other</p></td></tr></tbody></table>',
    );
    expect(html).to.include('<table>');
    expect(html).to.include('colspan="2"');
    expect(html).to.include('colwidth="120"');
  });

  it('keeps equation spans and rejects arbitrary data attributes', () => {
    const html = sanitizeNoteContent(
      '<span data-equation data-latex="E = mc^2" data-evil="1" class="equation-node">E = mc^2</span>',
    );
    expect(html).to.include('data-equation');
    expect(html).to.include('data-latex="E = mc^2"');
    expect(html).to.not.include('data-evil');
  });

  it('allows safe text and highlight colours only', () => {
    const html = sanitizeNoteContent(
      '<span style="color: #E16A3A">orange</span><span style="color: expression(alert(1))">bad</span><mark data-color="#F5D76E" style="background-color: #F5D76E">marked</mark>',
    );
    expect(html).to.include('color:#E16A3A');
    expect(html).to.include('background-color:#F5D76E');
    expect(html).to.include('marked</mark>');
    expect(html).to.not.include('expression');
  });

  it('keeps callouts, collapsibles and their classes', () => {
    const html = sanitizeNoteContent(
      '<div data-callout="warning" class="callout callout--warning evil"><p>Careful</p></div><details data-collapsible class="collapsible" open="open"><summary class="collapsible__summary">More</summary><div class="collapsible__content"><p>Inside</p></div></details>',
    );
    expect(html).to.include('data-callout="warning"');
    expect(html).to.include('class="callout callout--warning"');
    expect(html).to.include('<details data-collapsible class="collapsible" open="open">');
    expect(html).to.include('<summary class="collapsible__summary">More</summary>');
    expect(html).to.not.include('evil');
  });

  it('keeps language classes and lowlight token classes on code blocks', () => {
    const html = sanitizeNoteContent(
      '<pre><code class="language-javascript evil"><span class="hljs-keyword">const</span> x = 1;</code></pre>',
    );
    expect(html).to.include('class="language-javascript"');
    expect(html).to.include('class="hljs-keyword"');
    expect(html).to.not.include('evil');
  });

  it('strips scripts, event handlers and external images', () => {
    const html = sanitizeNoteContent(
      '<p onclick="alert(1)">Hi</p><script>alert(2)</script><img src="https://tracker.test/pixel.png">',
    );
    expect(html).to.not.include('<script');
    expect(html).to.not.include('onclick');
    expect(html).to.not.include('tracker.test');
  });
});

import { expect } from 'chai';

import { toPlainText } from '../../../src/utils/plainText.js';

describe('toPlainText', function () {
  it('returns an empty string for non-string input', function () {
    expect(toPlainText(null)).to.equal('');
    expect(toPlainText(undefined)).to.equal('');
    expect(toPlainText(42)).to.equal('');
    expect(toPlainText('')).to.equal('');
  });

  it('strips formatting tags but keeps the words', function () {
    expect(toPlainText('<p>Hello <strong>world</strong> and <em>friends</em></p>')).to.equal(
      'Hello world and friends',
    );
  });

  it('separates blocks so words do not run together', function () {
    expect(toPlainText('<p>First para</p><p>Second para</p>')).to.equal('First para Second para');
    expect(toPlainText('<ul><li>one</li><li>two</li></ul>')).to.equal('one two');
    expect(toPlainText('<h1>Title</h1><p>Body</p>')).to.equal('Title Body');
    expect(toPlainText('<p>line<br>break</p>')).to.equal('line break');
  });

  it('collapses whitespace', function () {
    expect(toPlainText('<p>  spaced\n\n   out\t text  </p>')).to.equal('spaced out text');
  });

  it('decodes entities into readable prose', function () {
    expect(toPlainText('<p>a &amp; b &lt;tag&gt; &quot;q&quot; &#39;s&#39;</p>')).to.equal(
      'a & b <tag> "q" \'s\'',
    );
    expect(toPlainText('<p>nbsp&nbsp;here</p>')).to.equal('nbsp here');
  });

  it('drops script and style content entirely', function () {
    expect(toPlainText('<script>alert(1)</script><p>safe</p><style>.x{color:red}</style>')).to.equal(
      'safe',
    );
  });

  it('preserves unicode text', function () {
    expect(toPlainText('<p>café — ünïcode ✓</p>')).to.equal('café — ünïcode ✓');
  });

  it('handles a realistic TipTap document', function () {
    const html =
      '<h2>Meeting notes</h2><p>Discussed <strong>roadmap</strong>.</p>' +
      '<ul><li>Ship search</li><li>Add tags</li></ul><p>Next: <em>deploy</em>.</p>';

    expect(toPlainText(html)).to.equal(
      'Meeting notes Discussed roadmap. Ship search Add tags Next: deploy.',
    );
  });
});

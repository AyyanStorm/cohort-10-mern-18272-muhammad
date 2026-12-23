import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';

import { runWritingAssistant } from '../api/ai.js';
import { getErrorMessage } from '../utils/errors.js';

const ACTIONS = [
  { value: 'summarize', label: 'Summarize' },
  { value: 'rewrite', label: 'Rewrite / improve' },
  { value: 'grammar', label: 'Fix grammar' },
  { value: 'tone', label: 'Change tone' },
  { value: 'translate', label: 'Translate' },
  { value: 'expand', label: 'Expand' },
  { value: 'shorten', label: 'Shorten' },
  { value: 'outline', label: 'Turn into outline' },
  { value: 'custom', label: 'Custom instruction' },
];

function buildDiff(original, suggestion) {
  const before = String(original ?? '').split(/(\s+)/).filter((token) => token.length > 0);
  const after = String(suggestion ?? '').split(/(\s+)/).filter((token) => token.length > 0);
  if (before.length > 900 || after.length > 900) return null;
  const rows = before.length + 1;
  const cols = after.length + 1;
  const table = Array.from({ length: rows }, () => new Uint16Array(cols));
  const lcs = [];
  for (let i = 0; i < before.length; i += 1) {
    for (let j = 0; j < after.length; j += 1) {
      table[i + 1][j + 1] =
        before[i] === after[j] ? table[i][j] + 1 : Math.max(table[i][j + 1], table[i + 1][j]);
    }
  }
  let i = before.length;
  let j = after.length;
  while (i > 0 && j > 0) {
    if (before[i - 1] === after[j - 1]) {
      lcs.push({ type: 'same', text: before[i - 1] });
      i -= 1;
      j -= 1;
    } else if (table[i - 1][j] >= table[i][j - 1]) {
      lcs.push({ type: 'remove', text: before[i - 1] });
      i -= 1;
    } else {
      lcs.push({ type: 'add', text: after[j - 1] });
      j -= 1;
    }
  }
  while (i > 0) {
    lcs.push({ type: 'remove', text: before[i - 1] });
    i -= 1;
  }
  while (j > 0) {
    lcs.push({ type: 'add', text: after[j - 1] });
    j -= 1;
  }
  return lcs.reverse();
}

export default function WritingAssistantPanel({
  initialText = '',
  onApply = null,
  applyLabel = 'Apply to note',
}) {
  const [text, setText] = useState(initialText);
  const [action, setAction] = useState('summarize');
  const [tone, setTone] = useState('professional');
  const [language, setLanguage] = useState('spanish');
  const [instruction, setInstruction] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [showDiff, setShowDiff] = useState(true);

  const diff = useMemo(
    () => (result ? buildDiff(text, result.suggestion) : null),
    [text, result],
  );

  const generate = async (event) => {
    event.preventDefault();
    if (!text.trim()) {
      setError('Add some text first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await runWritingAssistant({
        action,
        text,
        tone,
        language,
        instruction,
      });
      setResult(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not generate a suggestion'));
    } finally {
      setLoading(false);
    }
  };

  const copyResult = async () => {
    if (!result?.suggestion) return;
    try {
      await navigator.clipboard.writeText(result.suggestion);
      toast.success('Copied suggestion');
    } catch {
      toast.error('Could not copy. Select the text and copy manually.');
    }
  };

  return (
    <div className="ai-writing-panel">
      <form className="ai-form" onSubmit={generate}>
        <label htmlFor="ai-writing-text">Your text</label>
        <textarea
          id="ai-writing-text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Paste or write the passage you want help with…"
          maxLength={20000}
          disabled={loading}
        />
        <div className="ai-form-row">
          <div>
            <label htmlFor="ai-writing-action">Action</label>
            <select
              id="ai-writing-action"
              value={action}
              onChange={(event) => setAction(event.target.value)}
              disabled={loading}
            >
              {ACTIONS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </div>
          {(action === 'tone' || action === 'rewrite') && (
            <div>
              <label htmlFor="ai-writing-tone">Tone</label>
              <select
                id="ai-writing-tone"
                value={tone}
                onChange={(event) => setTone(event.target.value)}
                disabled={loading}
              >
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="concise">Concise</option>
                <option value="formal">Formal</option>
                <option value="direct">Direct</option>
              </select>
            </div>
          )}
          {action === 'translate' && (
            <div>
              <label htmlFor="ai-writing-language">Target language</label>
              <select
                id="ai-writing-language"
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
                disabled={loading}
              >
                <option value="spanish">Spanish</option>
                <option value="french">French</option>
                <option value="urdu">Urdu</option>
                <option value="english">English</option>
              </select>
            </div>
          )}
        </div>
        {action === 'custom' && (
          <div>
            <label htmlFor="ai-writing-instruction">Instruction</label>
            <input
              id="ai-writing-instruction"
              type="text"
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
              placeholder="e.g. Make this more polite and shorter"
              maxLength={500}
              disabled={loading}
            />
          </div>
        )}
        <div className="ai-actions">
          <button type="submit" className="btn btn--primary" disabled={loading || !text.trim()}>
            {loading ? 'Generating…' : 'Generate suggestion'}
          </button>
          <span className="ai-meta-line" style={{ margin: 0 }}>{text.length.toLocaleString()} / 20,000 characters</span>
        </div>
      </form>

      {error && <p role="alert" className="form-error">{error}</p>}

      {result && (
        <div className="ai-writing-result">
          <div className="ai-section-head" style={{ marginTop: 14 }}>
            <div>
              <h2>Preview</h2>
              <p className="muted">Nothing changes until you apply or save it.</p>
            </div>
            <span className="ai-chip">
              {result.meta?.local ? 'Local engine' : result.meta?.provider}
              {result.meta?.cached ? ' · cached' : ''}
            </span>
          </div>

          {diff && showDiff ? (
            <div className="ai-diff" aria-label="Suggested changes">
              {diff.map((part, index) => (
                <span
                  key={`${index}-${part.type}`}
                  className={
                    part.type === 'add'
                      ? 'ai-diff-add'
                      : part.type === 'remove'
                        ? 'ai-diff-remove'
                        : undefined
                  }
                >
                  {part.text}
                </span>
              ))}
            </div>
          ) : (
            <div className="ai-grid-two">
              <div>
                <p className="ai-stat__label">Before</p>
                <div className="ai-result">{text}</div>
              </div>
              <div>
                <p className="ai-stat__label">After</p>
                <div className="ai-result">{result.suggestion}</div>
              </div>
            </div>
          )}

          <div className="ai-actions" style={{ marginTop: 12 }}>
            {onApply && (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => onApply(result.suggestion)}
              >
                {applyLabel}
              </button>
            )}
            <button type="button" className="btn btn--ghost" onClick={copyResult}>
              Copy suggestion
            </button>
            {diff && (
              <button type="button" className="btn btn--ghost" onClick={() => setShowDiff((value) => !value)}>
                {showDiff ? 'Hide diff' : 'Show diff'}
              </button>
            )}
          </div>
          <p className="ai-meta-line">{result.notice}</p>
        </div>
      )}
    </div>
  );
}

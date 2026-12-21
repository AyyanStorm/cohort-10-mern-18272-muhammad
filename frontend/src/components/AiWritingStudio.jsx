import { useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { generateNoteDraft } from '../api/ai.js';
import { createNote } from '../api/notes.js';
import { getErrorMessage } from '../utils/errors.js';
import { htmlToText } from '../utils/format.js';
import WritingAssistantPanel from './WritingAssistantPanel.jsx';

export default function AiWritingStudio() {
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState('');
  const [title, setTitle] = useState('');
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const generateDraft = async (event) => {
    event.preventDefault();
    if (prompt.trim().length < 3) {
      setError('Describe the note you want in at least a few words.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await generateNoteDraft({ prompt, title });
      setDraft(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not generate a draft'));
    } finally {
      setLoading(false);
    }
  };

  const saveDraft = async () => {
    if (!draft?.draft) return;
    setSaving(true);
    try {
      const saved = await createNote({
        title: draft.draft.title,
        content: draft.draft.content,
      });
      toast.success('Draft saved as a new note');
      setDraft(null);
      setPrompt('');
      setTitle('');
      if (saved?.id) navigate(`/notes/${saved.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the draft'));
    } finally {
      setSaving(false);
    }
  };

  const copyDraft = async () => {
    if (!draft?.draft) return;
    try {
      await navigator.clipboard.writeText(htmlToText(draft.draft.content));
      toast.success('Copied draft text');
    } catch {
      toast.error('Could not copy the draft');
    }
  };

  return (
    <div className="ai-grid-two">
      <section className="ai-card">
        <div className="ai-section-head">
          <div>
            <h2>Writing assistant</h2>
            <p className="muted">Summarize, rewrite, fix grammar, change tone or translate a passage.</p>
          </div>
        </div>
        <WritingAssistantPanel />
      </section>

      <section className="ai-card">
        <div className="ai-section-head">
          <div>
            <h2>Prompt to note</h2>
            <p className="muted">Turn a short brief into a structured note draft. Nothing is saved until you choose to.</p>
          </div>
        </div>
        <form className="ai-form" onSubmit={generateDraft}>
          <div>
            <label htmlFor="ai-draft-prompt">What should the note cover?</label>
            <textarea
              id="ai-draft-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="e.g. A weekly planning note with goals, priorities and a review checklist"
              maxLength={4000}
              disabled={loading}
            />
          </div>
          <div>
            <label htmlFor="ai-draft-title">Title (optional)</label>
            <input
              id="ai-draft-title"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Leave blank to let MemoSpace suggest one"
              maxLength={160}
              disabled={loading}
            />
          </div>
          <div className="ai-actions">
            <button type="submit" className="btn btn--primary" disabled={loading || !prompt.trim()}>
              {loading ? 'Drafting…' : 'Generate draft'}
            </button>
          </div>
        </form>
        {error && <p role="alert" className="form-error">{error}</p>}

        {draft?.draft && (
          <div style={{ marginTop: 14 }}>
            <p className="ai-stat__label">Draft preview</p>
            <div className="ai-result">
              <h3 className="ai-result-title">{draft.draft.title}</h3>
              <div>{htmlToText(draft.draft.content)}</div>
            </div>
            <div className="ai-actions" style={{ marginTop: 10 }}>
              <button type="button" className="btn btn--primary" onClick={saveDraft} disabled={saving}>
                {saving ? 'Saving…' : 'Save as new note'}
              </button>
              <button type="button" className="btn btn--ghost" onClick={copyDraft}>
                Copy text
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setDraft(null)} disabled={saving}>
                Discard
              </button>
            </div>
            <p className="ai-meta-line">{draft.notice}</p>
          </div>
        )}
      </section>
    </div>
  );
}

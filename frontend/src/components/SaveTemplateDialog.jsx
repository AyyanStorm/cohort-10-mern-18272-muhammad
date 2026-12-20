import { useState } from 'react';
import toast from 'react-hot-toast';

import { createTemplate } from '../api/templates.js';
import Modal from './Modal.jsx';
import { CloseIcon, TemplateIcon } from './Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';

export default function SaveTemplateDialog({ open, title, content, onClose, onSaved }) {
  const [name, setName] = useState(() => (title || '').trim().slice(0, 100));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Give the template a name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const template = await createTemplate({ name: trimmed, title: title || '', content: content || '' });
      toast.success('Template saved');
      onSaved?.(template);
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save this template.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      titleId="save-template-title"
      onClose={onClose}
      initialFocusSelector="#template-name"
      className="small-dialog"
    >
      <div className="modal-header">
        <h2 id="save-template-title">
          <TemplateIcon size={19} /> Save as template
        </h2>
        <button
          type="button"
          className="modal-close"
          aria-label="Close save template dialog"
          onClick={onClose}
        >
          <CloseIcon size={18} />
        </button>
      </div>
      <p className="muted">The current title and body will be saved as a reusable template.</p>
      <form className="dialog-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor="template-name">Template name</label>
        <input
          id="template-name"
          type="text"
          value={name}
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
          placeholder="e.g. Client kickoff"
          required
        />
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save template'}
          </button>
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}

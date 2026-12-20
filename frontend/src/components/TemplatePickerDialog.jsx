import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import { deleteTemplate, listTemplates } from '../api/templates.js';
import Modal from './Modal.jsx';
import { CloseIcon, TemplateIcon } from './Icons.jsx';
import { BUILTIN_TEMPLATES } from '../utils/templates.js';
import { getErrorMessage } from '../utils/errors.js';

export default function TemplatePickerDialog({ open, onClose, onApply }) {
  const [custom, setCustom] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    let active = true;
    listTemplates()
      .then((rows) => {
        if (active) setCustom(Array.isArray(rows) ? rows : []);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, 'Could not load your templates.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function apply(template) {
    onApply?.(template);
    onClose?.();
  }

  async function handleDelete(template) {
    setDeletingId(template.id);
    setError('');
    try {
      await deleteTemplate(template.id);
      setCustom((rows) => rows.filter((row) => row.id !== template.id));
      toast.success('Template deleted');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not delete this template.'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Modal
      open={open}
      titleId="template-picker-title"
      onClose={onClose}
      initialFocusSelector=".modal-close"
      className="template-picker-modal"
    >
      <div className="modal-header">
        <h2 id="template-picker-title">
          <TemplateIcon size={19} /> Start from a template
        </h2>
        <button
          type="button"
          className="modal-close"
          aria-label="Close templates"
          onClick={onClose}
        >
          <CloseIcon size={18} />
        </button>
      </div>
      <p className="muted">Pick a starter layout. You can edit everything after inserting it.</p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <section className="template-section" aria-label="Built-in templates">
        <p className="eyebrow">Built-in</p>
        <div className="template-grid">
          {BUILTIN_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              className="template-card"
              onClick={() => apply(template)}
            >
              <strong>{template.name}</strong>
              <span className="muted">Starter structure with headings</span>
            </button>
          ))}
        </div>
      </section>

      <section className="template-section" aria-label="Your templates">
        <p className="eyebrow">Your templates</p>
        {loading ? (
          <p className="muted">Loading templates…</p>
        ) : custom.length === 0 ? (
          <p className="muted">No saved templates yet. Save one from any note’s template button.</p>
        ) : (
          <div className="template-grid">
            {custom.map((template) => (
              <div key={template.id} className="template-card template-card--custom">
                <button
                  type="button"
                  className="template-card__use"
                  onClick={() => apply(template)}
                >
                  <strong>{template.name}</strong>
                  <span className="muted">Saved by you</span>
                </button>
                <button
                  type="button"
                  className="ghost template-card__delete"
                  aria-label={`Delete template ${template.name}`}
                  disabled={deletingId !== null}
                  onClick={() => handleDelete(template)}
                >
                  {deletingId === template.id ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </Modal>
  );
}

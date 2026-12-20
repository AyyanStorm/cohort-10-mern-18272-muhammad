import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import Modal from './Modal.jsx';
import { CloseIcon, LinkIcon, PencilIcon, TrashIcon } from './Icons.jsx';
import {
  createQuickLink,
  deleteQuickLink,
  updateQuickLink,
} from '../api/quickLinks.js';
import { getErrorMessage } from '../utils/errors.js';

export default function QuickLinksDialog({ open, links, onClose, onChanged }) {
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      Promise.resolve().then(() => {
        setLabel('');
        setUrl('');
        setEditingId(null);
        setBusy(false);
      });
    }
  }, [open]);

  function resetForm() {
    setLabel('');
    setUrl('');
    setEditingId(null);
  }

  function startEdit(link) {
    setEditingId(link.id);
    setLabel(link.label);
    setUrl(link.url);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const cleanLabel = label.trim();
    const cleanUrl = url.trim();
    if (!cleanLabel || !cleanUrl) {
      toast.error('Add both a label and a URL');
      return;
    }
    setBusy(true);
    try {
      if (editingId) {
        const updated = await updateQuickLink(editingId, { label: cleanLabel, url: cleanUrl });
        onChanged(links.map((link) => (link.id === editingId ? updated : link)));
        toast.success('Quick link updated');
      } else {
        const created = await createQuickLink({ label: cleanLabel, url: cleanUrl });
        onChanged([...links, created]);
        toast.success('Quick link added');
      }
      resetForm();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the quick link'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(link) {
    setBusy(true);
    try {
      await deleteQuickLink(link.id);
      onChanged(links.filter((item) => item.id !== link.id));
      if (editingId === link.id) resetForm();
      toast.success('Quick link removed');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not remove the quick link'));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <Modal
      open={open}
      titleId="quick-links-title"
      onClose={onClose}
      initialFocusSelector=".quick-links__input"
      className="quick-links-modal"
    >
      <div className="quick-links__head">
        <h2 id="quick-links-title">Quick links</h2>
        <button type="button" className="modal-close" aria-label="Close quick links" onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </div>
      <p className="quick-links__hint">
        Add up to 30 sites you open often. They appear under Quick access in the sidebar.
      </p>
      <form className="quick-links__form" onSubmit={handleSubmit}>
        <input
          type="text"
          className="quick-links__input"
          aria-label="Link label"
          placeholder="Label, e.g. Docs"
          maxLength={80}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          disabled={busy}
        />
        <input
          type="url"
          className="quick-links__input"
          aria-label="Link URL"
          placeholder="https://example.com"
          maxLength={1000}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          disabled={busy}
        />
        <div className="quick-links__form-actions">
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {editingId ? 'Save link' : 'Add link'}
          </button>
          {editingId && (
            <button type="button" className="btn btn--ghost" onClick={resetForm} disabled={busy}>
              Cancel
            </button>
          )}
        </div>
      </form>
      {links.length === 0 ? (
        <p className="quick-links__empty">No quick links yet.</p>
      ) : (
        <ul className="quick-links__list">
          {links.map((link) => (
            <li key={link.id} className="quick-links__item">
              <a href={link.url} target="_blank" rel="noreferrer noopener" className="quick-links__anchor">
                <LinkIcon size={15} />
                <span>{link.label}</span>
              </a>
              <div className="quick-links__item-actions">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Edit ${link.label}`}
                  onClick={() => startEdit(link)}
                  disabled={busy}
                >
                  <PencilIcon size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn--danger"
                  aria-label={`Delete ${link.label}`}
                  onClick={() => handleDelete(link)}
                  disabled={busy}
                >
                  <TrashIcon size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

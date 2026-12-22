import { useState } from 'react';
import toast from 'react-hot-toast';

import ConfirmDialog from './ConfirmDialog.jsx';
import Modal from './Modal.jsx';
import { useWorkspace } from '../context/WorkspaceContext.jsx';
import { getErrorMessage } from '../utils/errors.js';

const TYPES = [
  { id: 'personal', label: 'Personal', hint: 'Notes, ideas and personal tasks' },
  { id: 'professional', label: 'Professional', hint: 'Client or work projects' },
  { id: 'team', label: 'Team', hint: 'Shared workspace for teammates' },
];

export default function WorkspaceDialog({ mode = 'create', workspace = null, onClose }) {
  const { createWorkspace, updateWorkspace, deleteWorkspace } = useWorkspace();
  const [name, setName] = useState(workspace?.name ?? '');
  const [type, setType] = useState(workspace?.type ?? 'personal');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const editing = mode === 'settings' && workspace;
  const titleId = 'workspace-dialog-title';

  async function handleSubmit(event) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Workspace name is required');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (editing) {
        await updateWorkspace(workspace.id, { name: cleanName, type });
        toast.success('Workspace updated');
      } else {
        await createWorkspace({ name: cleanName, type });
        toast.success(`Created workspace “${cleanName}”`);
      }
      onClose?.();
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Could not save the workspace'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!workspace) return;
    setDeleting(true);
    try {
      await deleteWorkspace(workspace.id);
      toast.success(`Deleted workspace “${workspace.name}”`);
      setConfirmDelete(false);
      onClose?.();
    } catch (deleteError) {
      toast.error(getErrorMessage(deleteError, 'Could not delete the workspace'));
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  if (confirmDelete) {
    return (
      <ConfirmDialog
        open
        title={`Delete “${workspace.name}”?`}
        message="Every note, folder, tag, task, event, inbox capture, goal, template and saved search inside this workspace will be permanently deleted. Other workspaces are not affected."
        confirmLabel={deleting ? 'Deleting…' : 'Delete workspace'}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    );
  }

  return (
    <Modal open onClose={onClose} titleId={titleId} initialFocusSelector="#workspace-name-input">
      <form className="workspace-dialog" onSubmit={handleSubmit}>
        <div className="workspace-dialog__header">
          <p className="eyebrow">{editing ? 'Workspace settings' : 'New workspace'}</p>
          <h2 id={titleId}>{editing ? 'Edit workspace' : 'Create a workspace'}</h2>
          <p className="muted">
            {editing
              ? 'Rename this workspace or change how it is labelled.'
              : 'Keep a separate space for personal notes and work projects.'}
          </p>
        </div>

        <div className="workspace-dialog__field">
          <label htmlFor="workspace-name-input">Workspace name</label>
          <input
            id="workspace-name-input"
            type="text"
            value={name}
            maxLength={80}
            placeholder="e.g. Client work"
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
          />
        </div>

        <fieldset className="workspace-dialog__types">
          <legend>Type</legend>
          <div className="workspace-dialog__type-grid">
            {TYPES.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`workspace-type-option${type === option.id ? ' workspace-type-option--active' : ''}`}
                aria-pressed={type === option.id}
                onClick={() => setType(option.id)}
              >
                <span className="workspace-type-option__label">{option.label}</span>
                <span className="workspace-type-option__hint">{option.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions workspace-dialog__actions">
          {editing && !workspace.isDefault && (
            <button
              type="button"
              className="danger workspace-dialog__delete"
              onClick={() => setConfirmDelete(true)}
              disabled={saving || deleting}
            >
              Delete workspace
            </button>
          )}
          <span className="workspace-dialog__spacer" />
          <button type="button" className="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create workspace'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

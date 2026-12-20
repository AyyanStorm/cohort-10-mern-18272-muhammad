import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';

import Modal from './Modal.jsx';
import { CloseIcon, PencilIcon, PlusIcon, TrashIcon } from './Icons.jsx';
import {
  createCategory,
  deleteCategory,
  renameCategory,
} from '../api/categories.js';
import { createTag, deleteTag, renameTag } from '../api/tags.js';
import { getErrorMessage } from '../utils/errors.js';
import { buildFolderTree, flattenFolderTree, folderOptionList } from '../utils/folders.js';

const COPY = {
  category: {
    title: 'Manage categories',
    description:
      'Group notes with a category. Nest categories under a parent and rename or move them without losing notes.',
    addPlaceholder: 'New category name',
    addLabel: 'Add category',
    deleteTitle: 'Delete category?',
    deleteMessage: (name) =>
      `“${name}” will be removed. Its notes stay in your workspace, uncategorised; any subcategories move to the top level.`,
    maxLength: 100,
  },
  tag: {
    title: 'Manage tags',
    description: 'Tags can be attached to any number of notes from the editor.',
    addPlaceholder: 'New tag name',
    addLabel: 'Add tag',
    deleteTitle: 'Delete tag?',
    deleteMessage: (name) => `“${name}” will be removed from every note that has it.`,
    maxLength: 50,
  },
};

export default function ManageLibraryDialog({
  open,
  kind,
  items = [],
  onClose,
  onChanged,
  onDeleted,
}) {
  const copy = COPY[kind];
  const [newName, setNewName] = useState('');
  const [newParentId, setNewParentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editParentId, setEditParentId] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);

  const displayItems = useMemo(
    () => (kind === 'category' ? flattenFolderTree(buildFolderTree(items)) : items),
    [kind, items],
  );
  const newParentOptions = useMemo(
    () => (kind === 'category' ? folderOptionList(items) : []),
    [kind, items],
  );
  const editParentOptions = useMemo(
    () =>
      kind === 'category' && editingId
        ? folderOptionList(items, { excludeId: editingId })
        : [],
    [kind, items, editingId],
  );

  async function handleAdd(event) {
    event.preventDefault();
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    setError('');
    try {
      if (kind === 'category') {
        await createCategory(name, newParentId ? Number(newParentId) : null);
      } else {
        await createTag(name);
      }
      setNewName('');
      setNewParentId('');
      toast.success(kind === 'category' ? 'Category added' : 'Tag added');
      await onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err, `Could not add the ${kind}`));
    } finally {
      setBusy(false);
    }
  }

  function startRename(item) {
    setError('');
    setPendingDelete(null);
    setEditingId(item.id);
    setEditName(item.name);
    setEditParentId(
      kind === 'category' && item.parentId != null ? String(item.parentId) : '',
    );
  }

  async function saveRename(event, item) {
    event.preventDefault();
    const name = editName.trim();
    if (!name || busy) return;
    const nextParentId = kind === 'category' ? (editParentId ? Number(editParentId) : null) : undefined;
    const parentChanged =
      kind === 'category' && nextParentId !== (item.parentId ?? null);
    if (name === item.name && !parentChanged) {
      setEditingId(null);
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (kind === 'category') await renameCategory(item.id, name, nextParentId ?? null);
      else await renameTag(item.id, name);
      setEditingId(null);
      toast.success(
        kind === 'category'
          ? parentChanged
            ? 'Category updated'
            : 'Category renamed'
          : 'Tag renamed',
      );
      await onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err, `Could not rename the ${kind}`));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(item) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (kind === 'category') await deleteCategory(item.id);
      else await deleteTag(item.id);
      setPendingDelete(null);
      if (editingId === item.id) setEditingId(null);
      toast.success(kind === 'category' ? 'Category deleted' : 'Tag deleted');
      onDeleted?.(item.id);
      await onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err, `Could not delete the ${kind}`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      titleId="manage-library-title"
      onClose={onClose}
      initialFocusSelector=".manage-library__add input"
      className="manage-library-dialog"
    >
      <div className="manage-library">
        <div className="manage-library__head">
          <div>
            <h2 id="manage-library-title">{copy.title}</h2>
            <p className="muted">{copy.description}</p>
          </div>
          <button type="button" className="modal-close" aria-label="Close manager" onClick={onClose}>
            <CloseIcon size={18} />
          </button>
        </div>

        <form className="manage-library__add" onSubmit={handleAdd}>
          <input
            type="text"
            value={newName}
            maxLength={copy.maxLength}
            placeholder={copy.addPlaceholder}
            aria-label={copy.addPlaceholder}
            onChange={(event) => {
              setNewName(event.target.value);
              if (error) setError('');
            }}
          />
          {kind === 'category' && (
            <select
              className="manage-library__parent-select"
              aria-label="Parent category"
              value={newParentId}
              onChange={(event) => setNewParentId(event.target.value)}
              disabled={busy}
            >
              <option value="">No parent (top level)</option>
              {newParentOptions.map((option) => (
                <option key={option.id} value={String(option.id)}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
          <button type="submit" disabled={busy || !newName.trim()}>
            <PlusIcon size={16} />
            {copy.addLabel}
          </button>
        </form>

        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        {displayItems.length === 0 ? (
          <p className="muted manage-library__empty">
            No {kind === 'category' ? 'categories' : 'tags'} yet.
          </p>
        ) : (
          <ul className="manage-library__list">
            {displayItems.map((item) => (
              <li
                key={item.id}
                className="manage-library__item"
                style={
                  kind === 'category' && item.depth
                    ? { marginLeft: `${item.depth * 18}px` }
                    : undefined
                }
              >
                {editingId === item.id ? (
                  <form
                    className="manage-library__rename"
                    onSubmit={(event) => saveRename(event, item)}
                  >
                    <input
                      type="text"
                      value={editName}
                      maxLength={copy.maxLength}
                      aria-label={`Rename ${item.name}`}
                      autoFocus
                      onChange={(event) => setEditName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          setEditingId(null);
                        }
                      }}
                    />
                    {kind === 'category' && (
                      <select
                        className="manage-library__parent-select"
                        aria-label={`Move ${item.name} to`}
                        value={editParentId}
                        onChange={(event) => setEditParentId(event.target.value)}
                        disabled={busy}
                      >
                        <option value="">No parent (top level)</option>
                        {editParentOptions.map((option) => (
                          <option key={option.id} value={String(option.id)}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    )}
                    <button type="submit" disabled={busy || !editName.trim()}>
                      Save
                    </button>
                    <button type="button" className="ghost" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <div className="manage-library__row">
                      <span className="manage-library__name" title={item.path}>
                        {item.name}
                      </span>
                      {item.noteCount !== undefined && (
                        <span className="manage-library__count">
                          {item.noteCount} {item.noteCount === 1 ? 'note' : 'notes'}
                        </span>
                      )}
                      <div className="manage-library__actions">
                        <button
                          type="button"
                          className="icon-action"
                          aria-label={`Rename ${item.name}`}
                          title="Rename"
                          onClick={() => startRename(item)}
                          disabled={busy}
                        >
                          <PencilIcon size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-action icon-action--danger"
                          aria-label={`Delete ${item.name}`}
                          title="Delete"
                          onClick={() => {
                            setPendingDelete(item);
                            setEditingId(null);
                          }}
                          disabled={busy}
                        >
                          <TrashIcon size={16} />
                        </button>
                      </div>
                    </div>
                    {pendingDelete?.id === item.id && (
                      <div className="manage-library__confirm" role="group" aria-label={copy.deleteTitle}>
                        <p>
                          <strong>{copy.deleteTitle}</strong> {copy.deleteMessage(item.name)}
                        </p>
                        <div className="manage-library__confirm-actions">
                          <button
                            type="button"
                            className="ghost"
                            onClick={() => setPendingDelete(null)}
                            disabled={busy}
                          >
                            Keep
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => confirmDelete(item)}
                            disabled={busy}
                          >
                            {busy ? 'Deleting…' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';

import Modal from './Modal.jsx';
import {
  CloseIcon,
  FolderIcon,
  PencilIcon,
  PinIcon,
  PlusIcon,
  StarIcon,
  TagIcon,
  TrashIcon,
} from './Icons.jsx';
import {
  createCategory,
  deleteCategory,
  renameCategory,
} from '../api/categories.js';
import { createTag, deleteTag, renameTag } from '../api/tags.js';
import { getErrorMessage } from '../utils/errors.js';
import { buildFolderTree, flattenFolderTree, folderOptionList } from '../utils/folders.js';
import {
  CUSTOMIZATION_COLORS,
  FOLDER_ICONS,
  NOTEBOOK_COVERS,
  folderIconStyle,
  isPresetFolderIcon,
  notebookCoverStyle,
  safeColor,
  safeCover,
  safeIcon,
} from '../utils/customization.js';
import FolderGlyph from './FolderGlyph.jsx';

function IconMark({ icon, color }) {
  const safe = safeIcon(icon);
  const style = folderIconStyle(color);
  if (!safe) return <FolderIcon size={16} style={style} />;
  if (isPresetFolderIcon(safe)) return <FolderGlyph name={safe} size={16} style={style} />;
  return <span className="manage-library__emoji">{safe}</span>;
}

const COPY = {
  category: {
    title: 'Manage categories',
    description:
      'Group notes with a category. Nest categories under a parent, add a colour or emoji, and pin or favourite the ones you use most.',
    addPlaceholder: 'New category name',
    addLabel: 'Add category',
    deleteTitle: 'Delete category?',
    deleteMessage: (name) =>
      `“${name}” will be removed. Its notes stay in your workspace, uncategorised; any subcategories move to the top level.`,
    maxLength: 100,
  },
  tag: {
    title: 'Manage tags',
    description:
      'Tags can be attached to any number of notes from the editor. Nest them under a parent and give them a colour so they stand out.',
    addPlaceholder: 'New tag name',
    addLabel: 'Add tag',
    deleteTitle: 'Delete tag?',
    deleteMessage: (name) =>
      `“${name}” will be removed from every note that has it; any subtags move to the top level.`,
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
  const [editColor, setEditColor] = useState(null);
  const [editIcon, setEditIcon] = useState(null);
  const [editCover, setEditCover] = useState(null);
  const [editPinned, setEditPinned] = useState(false);
  const [editFavorite, setEditFavorite] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);

  const displayItems = useMemo(
    () => flattenFolderTree(buildFolderTree(items)),
    [items],
  );
  const newParentOptions = useMemo(
    () => folderOptionList(items),
    [items],
  );
  const editParentOptions = useMemo(
    () =>
      editingId
        ? folderOptionList(items, { excludeId: editingId })
        : [],
    [items, editingId],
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
      } else if (newParentId) {
        await createTag(name, undefined, Number(newParentId));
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
    setEditParentId(item.parentId != null ? String(item.parentId) : '');
    setEditColor(safeColor(item.color));
    setEditIcon(kind === 'category' ? safeIcon(item.icon) : null);
    setEditCover(kind === 'category' ? safeCover(item.cover) : null);
    setEditPinned(kind === 'category' && Boolean(item.pinned));
    setEditFavorite(kind === 'category' && Boolean(item.favorite));
  }

  async function saveRename(event, item) {
    event.preventDefault();
    const name = editName.trim();
    if (!name || busy) return;
    const nextParentId = editParentId ? Number(editParentId) : null;
    const parentChanged = nextParentId !== (item.parentId ?? null);
    const nextColor = safeColor(editColor);
    const rawIcon = kind === 'category' ? editIcon : null;
    if (rawIcon != null && rawIcon !== '' && safeIcon(rawIcon) === null) {
      setError('Choose an icon from the list or enter a single emoji');
      return;
    }
    const nextIcon = kind === 'category' ? safeIcon(rawIcon) : null;
    const nextCover = kind === 'category' ? safeCover(editCover) : null;
    const coverChanged =
      kind === 'category' && nextCover !== (safeCover(item.cover) ?? null);
    const nextPinned = kind === 'category' && Boolean(editPinned);
    const nextFavorite = kind === 'category' && Boolean(editFavorite);
    const appearanceChanged =
      nextColor !== (safeColor(item.color) ?? null) ||
      (kind === 'category' &&
        (nextIcon !== (safeIcon(item.icon) ?? null) ||
          coverChanged ||
          nextPinned !== Boolean(item.pinned) ||
          nextFavorite !== Boolean(item.favorite)));
    if (name === item.name && !parentChanged && !appearanceChanged) {
      setEditingId(null);
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (kind === 'category') {
        if (appearanceChanged) {
          const appearance = {
            color: nextColor,
            icon: nextIcon,
            pinned: nextPinned,
            favorite: nextFavorite,
          };
          if (coverChanged) appearance.cover = nextCover;
          await renameCategory(item.id, name, nextParentId ?? null, appearance);
        } else {
          await renameCategory(item.id, name, nextParentId ?? null);
        }
      } else if (parentChanged && appearanceChanged) {
        await renameTag(item.id, name, nextColor, nextParentId);
      } else if (parentChanged) {
        await renameTag(item.id, name, undefined, nextParentId);
      } else if (appearanceChanged) {
        await renameTag(item.id, name, nextColor);
      } else {
        await renameTag(item.id, name);
      }
      setEditingId(null);
      toast.success(
        kind === 'category'
          ? parentChanged || appearanceChanged
            ? 'Category updated'
            : 'Category renamed'
          : parentChanged || appearanceChanged
            ? 'Tag updated'
            : 'Tag renamed',
      );
      await onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err, `Could not update the ${kind}`));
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
          <select
            className="manage-library__parent-select"
            aria-label={kind === 'category' ? 'Parent category' : 'Parent tag'}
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
                style={item.depth ? { marginLeft: `${item.depth * 18}px` } : undefined}
              >
                {editingId === item.id ? (
                  <form
                    className="manage-library__rename manage-library__rename--edit"
                    onSubmit={(event) => saveRename(event, item)}
                  >
                    <div className="manage-library__edit-main">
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
                      <button type="submit" disabled={busy || !editName.trim()}>
                        Save
                      </button>
                      <button type="button" className="ghost" onClick={() => setEditingId(null)}>
                        Cancel
                      </button>
                    </div>

                    <div className="manage-library__appearance">
                      <div className="manage-library__field">
                        <span className="manage-library__field-label">Colour</span>
                        <div
                          className="swatch-picker"
                          role="group"
                          aria-label={`Colour for ${item.name}`}
                        >
                          <button
                            type="button"
                            className={`swatch swatch--none${
                              editColor === null ? ' swatch--selected' : ''
                            }`}
                            aria-label={`No colour for ${item.name}`}
                            aria-pressed={editColor === null}
                            onClick={() => setEditColor(null)}
                          />
                          {CUSTOMIZATION_COLORS.map((color) => (
                            <button
                              key={color.value}
                              type="button"
                              className={`swatch${
                                editColor === color.value ? ' swatch--selected' : ''
                              }`}
                              style={{ backgroundColor: color.value }}
                              aria-label={`${color.label} colour for ${item.name}`}
                              aria-pressed={editColor === color.value}
                              onClick={() => setEditColor(color.value)}
                            />
                          ))}
                        </div>
                      </div>

                      {kind === 'category' && (
                        <div className="manage-library__field">
                          <span className="manage-library__field-label">Cover</span>
                          <div
                            className="cover-picker"
                            role="group"
                            aria-label={`Cover for ${item.name}`}
                          >
                            <button
                              type="button"
                              className={`cover-swatch cover-swatch--none${
                                editCover === null ? ' cover-swatch--selected' : ''
                              }`}
                              aria-label={`No cover for ${item.name}`}
                              aria-pressed={editCover === null}
                              onClick={() => setEditCover(null)}
                            >
                              None
                            </button>
                            {NOTEBOOK_COVERS.map((cover) => (
                              <button
                                key={cover.value}
                                type="button"
                                className={`cover-swatch${
                                  editCover === cover.value ? ' cover-swatch--selected' : ''
                                }`}
                                style={notebookCoverStyle(cover.value)}
                                aria-label={`${cover.label} cover for ${item.name}`}
                                aria-pressed={editCover === cover.value}
                                onClick={() => setEditCover(cover.value)}
                              />
                            ))}
                            {editCover && (
                              <span
                                className="notebook-cover-preview"
                                style={notebookCoverStyle(editCover)}
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        </div>
                      )}

                      {kind === 'category' && (
                        <div className="manage-library__field">
                          <span className="manage-library__field-label">Icon</span>
                          <div
                            className="icon-picker"
                            role="group"
                            aria-label={`Icon for ${item.name}`}
                          >
                            <button
                              type="button"
                              className={`icon-choice icon-choice--none${
                                editIcon === null ? ' icon-choice--selected' : ''
                              }`}
                              aria-label={`No icon for ${item.name}`}
                              aria-pressed={editIcon === null}
                              onClick={() => setEditIcon(null)}
                            >
                              None
                            </button>
                            {FOLDER_ICONS.map((icon) => (
                              <button
                                key={icon.value}
                                type="button"
                                className={`icon-choice${
                                  editIcon === icon.value ? ' icon-choice--selected' : ''
                                }`}
                                aria-label={`${icon.label} icon for ${item.name}`}
                                aria-pressed={editIcon === icon.value}
                                onClick={() => setEditIcon(icon.value)}
                              >
                                <FolderGlyph name={icon.value} size={16} />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {kind === 'category' && (
                        <div className="manage-library__field">
                          <label
                            className="manage-library__field-label"
                            htmlFor={`folder-emoji-${item.id}`}
                          >
                            Emoji
                          </label>
                          <input
                            id={`folder-emoji-${item.id}`}
                            type="text"
                            className="manage-library__emoji-input"
                            value={editIcon && !isPresetFolderIcon(editIcon) ? editIcon : ''}
                            maxLength={16}
                            placeholder="Or type one emoji"
                            aria-label={`Custom emoji for ${item.name}`}
                            onChange={(event) => {
                              const value = event.target.value;
                              setEditIcon(value ? value : null);
                              if (error) setError('');
                            }}
                          />
                        </div>
                      )}

                      {kind === 'category' && (
                        <div className="manage-library__toggles">
                          <label className="manage-library__toggle">
                            <input
                              type="checkbox"
                              checked={editPinned}
                              onChange={(event) => setEditPinned(event.target.checked)}
                            />
                            Pin folder
                          </label>
                          <label className="manage-library__toggle">
                            <input
                              type="checkbox"
                              checked={editFavorite}
                              onChange={(event) => setEditFavorite(event.target.checked)}
                            />
                            Favorite
                          </label>
                        </div>
                      )}
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="manage-library__row">
                      <span className="manage-library__leading" aria-hidden="true">
                        {kind === 'category' ? (
                          <IconMark icon={item.icon} color={item.color} />
                        ) : (
                          <TagIcon size={16} style={folderIconStyle(item.color)} />
                        )}
                      </span>
                      {kind === 'category' && item.cover && (
                        <span
                          className="manage-library__cover-chip"
                          style={notebookCoverStyle(item.cover)}
                          title="Notebook cover"
                          aria-hidden="true"
                        />
                      )}
                      <span className="manage-library__name" title={item.path}>
                        {item.name}
                      </span>
                      {kind === 'category' && item.pinned && (
                        <span className="manage-library__flag" title="Pinned">
                          <PinIcon size={13} filled />
                          <span className="visually-hidden">Pinned</span>
                        </span>
                      )}
                      {kind === 'category' && item.favorite && (
                        <span className="manage-library__flag" title="Favorite">
                          <StarIcon size={13} filled />
                          <span className="visually-hidden">Favorite</span>
                        </span>
                      )}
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
                          title="Edit"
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

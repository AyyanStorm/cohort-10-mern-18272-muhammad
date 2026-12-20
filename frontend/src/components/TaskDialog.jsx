import { useEffect, useMemo, useRef, useState } from 'react';

import { addTaskComment, createTask, deleteTaskComment, getTaskActivity, getTaskMeta, listTaskComments, updateTask } from '../api/tasks.js';
import { listNotes, updateNote } from '../api/notes.js';
import { listCategories } from '../api/categories.js';
import { attachTagToNote, detachTagFromNote, listTags } from '../api/tags.js';
import Modal from './Modal.jsx';
import { CloseIcon, FileTextIcon, PlusIcon } from './Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { folderOptionList } from '../utils/folders.js';
import {
  PRIORITIES,
  PRIORITY_LABELS,
  STATUS_LABELS,
  emptyTaskForm,
  parseTaskTags,
  taskToForm,
} from '../utils/tasks.js';

function mergeNoteOption(notes, extraNote) {
  if (!extraNote?.id) return notes;
  if (notes.some((note) => note.id === extraNote.id)) {
    return notes.map((note) =>
      note.id === extraNote.id
        ? {
            ...note,
            title: note.title || extraNote.title,
            category: note.category ?? extraNote.category ?? note.folder ?? '',
            tags: Array.isArray(note.tags) && note.tags.length ? note.tags : extraNote.tags ?? [],
          }
        : note,
    );
  }
  return [{ ...extraNote, category: extraNote.category ?? extraNote.folder ?? '' }, ...notes];
}

function normalizeTagNames(raw) {
  const seen = new Set();
  const names = [];
  for (const part of String(raw ?? '').split(',')) {
    const name = part.trim().replace(/^#+/, '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

function sameTagSet(currentTags, desiredNames) {
  const current = new Set((currentTags ?? []).map((tag) => String(tag.name).toLowerCase()));
  const desired = new Set(desiredNames.map((name) => name.toLowerCase()));
  if (current.size !== desired.size) return false;
  for (const name of desired) if (!current.has(name)) return false;
  return true;
}

export default function TaskDialog({
  open,
  onClose,
  task = null,
  initialNote = null,
  initialTitle = '',
  initialDescription = '',
  initialStatus = 'pending',
  availableTasks = [],
  onSaved,
  onOpenNote,
}) {
  const isEditing = Boolean(task);
  const [form, setForm] = useState(() => {
    const base = task
      ? taskToForm(task)
      : { ...emptyTaskForm(), status: initialStatus || 'pending' };
    if (!task) {
      if (initialNote) {
        return {
          ...base,
          title: initialTitle || initialNote.title || '',
          description: initialDescription || '',
          noteMode: String(initialNote.id),
        };
      }
      return {
        ...base,
        title: initialTitle || '',
        description: initialDescription || '',
      };
    }
    return base;
  });
  const [notes, setNotes] = useState(() => mergeNoteOption([], initialNote ?? task?.note ?? null));
  const [categories, setCategories] = useState([]);
  const [taskMeta, setTaskMeta] = useState({ categories: [], tags: [] });
  const [noteCategory, setNoteCategory] = useState(
    task?.category ?? initialNote?.category ?? initialNote?.folder ?? '',
  );
  const [noteTagsText, setNoteTagsText] = useState(() =>
    (task?.tags ?? initialNote?.tags ?? []).map((tag) => tag.name).join(', '),
  );
  const [newSubtask, setNewSubtask] = useState('');
  const [comments, setComments] = useState([]);
  const [activity, setActivity] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [commentSaving, setCommentSaving] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const subtaskInputRef = useRef(null);
  const subtaskKey = useRef(0);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;

    Promise.allSettled([
      Promise.resolve().then(() => listNotes({ limit: 50, sort: 'updated' })),
      Promise.resolve().then(() => listCategories()),
      Promise.resolve().then(() => listTags()),
      Promise.resolve().then(() => getTaskMeta()),
    ]).then(([notesResult, categoriesResult, _tagsResult, metaResult]) => {
      if (!active) return;
      if (notesResult.status === 'fulfilled') {
        const fetched = notesResult.value?.notes ?? [];
        setNotes(mergeNoteOption(fetched, initialNote ?? task?.note ?? null));
      }
      if (categoriesResult.status === 'fulfilled') {
        setCategories(Array.isArray(categoriesResult.value) ? categoriesResult.value : []);
      }
      if (metaResult.status === 'fulfilled') {
        setTaskMeta({
          categories: Array.isArray(metaResult.value?.categories) ? metaResult.value.categories : [],
          tags: Array.isArray(metaResult.value?.tags) ? metaResult.value.tags : [],
        });
      }
    });

    return () => {
      active = false;
    };
  }, [open, initialNote, task]);

  useEffect(() => {
    if (!open || !task?.id) return undefined;
    let active = true;
    Promise.resolve()
      .then(async () => {
        const [taskComments, taskActivity] = await Promise.all([
          listTaskComments(task.id),
          getTaskActivity(task.id),
        ]);
        if (!active) return;
        setComments(taskComments);
        setActivity(taskActivity);
      })
      .catch(() => {
        if (active) {
          setComments([]);
          setActivity([]);
        }
      });
    return () => { active = false; };
  }, [open, task]);

  const selectedNote = useMemo(() => {
    if (form.noteMode === 'auto' || form.noteMode === 'none') return null;
    const id = Number(form.noteMode);
    const found = notes.find((note) => note.id === id);
    if (found) {
      return {
        ...found,
        category: found.category ?? found.folder ?? '',
        tags: Array.isArray(found.tags) ? found.tags : [],
      };
    }
    if (task?.note?.id === id) {
      return {
        ...task.note,
        category: task.category ?? '',
        tags: Array.isArray(task.tags) ? task.tags : [],
      };
    }
    if (initialNote?.id === id) {
      return {
        ...initialNote,
        category: initialNote.category ?? initialNote.folder ?? '',
        tags: Array.isArray(initialNote.tags) ? initialNote.tags : [],
      };
    }
    return null;
  }, [form.noteMode, notes, task, initialNote]);

  const categoryOptions = useMemo(() => {
    const options = folderOptionList(categories, { includeAll: true }).map((category) => ({
      name: category.name,
      label: category.label,
    }));
    if (noteCategory && !options.some((option) => option.name === noteCategory)) {
      options.push({ name: noteCategory, label: noteCategory });
    }
    return options;
  }, [categories, noteCategory]);

  if (!open) return null;

  function updateField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleNoteModeChange(value) {
    setForm((current) => ({ ...current, noteMode: value }));
    if (value === 'auto' || value === 'none') {
      setNoteCategory('');
      setNoteTagsText('');
      return;
    }
    const id = Number(value);
    const match =
      notes.find((note) => note.id === id) ??
      (task?.note?.id === id ? task.note : null) ??
      (initialNote?.id === id ? initialNote : null);
    if (match) {
      setNoteCategory(match.category ?? match.folder ?? '');
      setNoteTagsText((match.tags ?? []).map((tag) => tag.name).join(', '));
    } else if (task?.note?.id === id) {
      setNoteCategory(task.category ?? '');
      setNoteTagsText((task.tags ?? []).map((tag) => tag.name).join(', '));
    }
  }

  function addSubtask() {
    const title = newSubtask.trim();
    if (!title) {
      subtaskInputRef.current?.focus();
      return;
    }
    subtaskKey.current += 1;
    setForm((current) => ({
      ...current,
      subtasks: [
        ...current.subtasks,
        { key: `new-${subtaskKey.current}`, title, is_completed: false },
      ],
    }));
    setNewSubtask('');
    subtaskInputRef.current?.focus();
  }

  function updateSubtask(key, patch) {
    setForm((current) => ({
      ...current,
      subtasks: current.subtasks.map((item) =>
        item.key === key ? { ...item, ...patch } : item,
      ),
    }));
  }

  function removeSubtask(key) {
    setForm((current) => ({
      ...current,
      subtasks: current.subtasks.filter((item) => item.key !== key),
    }));
  }

  async function syncLinkedNoteMeta(noteId) {
    const actualCategory = selectedNote?.category ?? '';
    const actualTags = selectedNote?.tags ?? [];
    const desiredTags = normalizeTagNames(noteTagsText);
    const categoryChanged = noteCategory.trim() !== String(actualCategory ?? '').trim();
    const tagsChanged = !sameTagSet(actualTags, desiredTags);
    if (!categoryChanged && !tagsChanged) return null;

    try {
      if (categoryChanged) {
        await updateNote(noteId, { category: noteCategory.trim() });
      }
      if (tagsChanged) {
        const existingNames = new Set(actualTags.map((tag) => tag.name.toLowerCase()));
        const desiredNames = new Set(desiredTags.map((name) => name.toLowerCase()));
        const toRemove = actualTags.filter(
          (tag) => !desiredNames.has(tag.name.toLowerCase()),
        );
        const toAdd = desiredTags.filter((name) => !existingNames.has(name.toLowerCase()));
        await Promise.all([
          ...toRemove.map((tag) => detachTagFromNote(noteId, tag.id)),
          ...toAdd.map((name) => attachTagToNote(noteId, { name })),
        ]);
      }
      return null;
    } catch (err) {
      return `Task saved, but linked note details could not be updated: ${getErrorMessage(err, 'try again from the note')}`;
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    setError('');

    const title = form.title.trim();
    if (!title) {
      setError('Give the task a title first.');
      return;
    }
    if (form.start_date && form.due_date && form.start_date > form.due_date) {
      setError('The start date cannot be after the due date.');
      return;
    }

    const payload = {
      title,
      description: form.description.trim(),
      status: form.status,
      priority: form.priority,
      progress: Math.min(100, Math.max(0, Number(form.progress) || 0)),
      task_tags: parseTaskTags(form.task_tags),
      start_date: form.start_date || null,
      due_date: form.due_date || null,
      recurrence_rule: form.recurrence_rule && form.recurrence_rule !== 'none' ? form.recurrence_rule : null,
      recurrence_until: form.recurrence_until || null,
      subtasks: form.subtasks
        .filter((item) => item.title.trim())
        .map((item, index) => ({
          ...(item.id ? { id: item.id } : {}),
          title: item.title.trim(),
          is_completed: Boolean(item.is_completed),
          position: index,
        })),
    };
    if (form.blocked_by_task_id) payload.blocked_by_task_id = Number(form.blocked_by_task_id);
    else if (isEditing) payload.blocked_by_task_id = null;
    if (form.task_category.trim()) payload.task_category = form.task_category.trim();
    else if (isEditing) payload.task_category = null;

    if (form.noteMode === 'auto') {
      payload.create_note = true;
    } else if (form.noteMode === 'none') {
      if (isEditing) payload.note_id = null;
    } else {
      const noteId = Number(form.noteMode);
      if (!Number.isInteger(noteId) || noteId <= 0) {
        setError('Choose a linked note, create one, or leave this task standalone.');
        return;
      }
      payload.note_id = noteId;
    }

    setSaving(true);
    try {
      const saved = isEditing
        ? await updateTask(task.id, payload)
        : await createTask(payload);
      const linkedNoteId = saved.note_id ?? payload.note_id;
      let warning = null;
      if (linkedNoteId) {
        warning = await syncLinkedNoteMeta(linkedNoteId);
      }
      onSaved?.(saved, warning);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save the task'));
    } finally {
      setSaving(false);
    }
  }

  const titleId = 'task-dialog-title';

  return (
    <Modal
      open={open}
      titleId={titleId}
      onClose={() => {
        if (!saving) onClose?.();
      }}
      initialFocusSelector="#task-title"
      className="task-dialog"
    >
      <div className="task-dialog__head">
        <div>
          <p className="eyebrow">{isEditing ? 'Edit task' : 'New task'}</p>
          <h2 id={titleId}>{isEditing ? 'Shape the next step' : 'Add a task'}</h2>
        </div>
        <button
          type="button"
          className="modal-close"
          aria-label="Close task dialog"
          onClick={() => {
            if (!saving) onClose?.();
          }}
          disabled={saving}
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <form className="task-form" onSubmit={handleSubmit} noValidate>
        {error && (
          <p className="alert task-form__error" role="alert">
            {error}
          </p>
        )}

        <div className="form-field">
          <label htmlFor="task-title">
            Title <span aria-hidden="true">*</span>
          </label>
          <input
            id="task-title"
            name="title"
            type="text"
            value={form.title}
            maxLength={255}
            placeholder="What needs to happen?"
            autoComplete="off"
            onChange={(event) => updateField('title', event.target.value)}
            required
          />
        </div>

        <div className="form-field">
          <label htmlFor="task-description">Description</label>
          <textarea
            id="task-description"
            name="description"
            rows={3}
            maxLength={5000}
            value={form.description}
            placeholder="A short note or context for this task"
            onChange={(event) => updateField('description', event.target.value)}
          />
        </div>

        <div className="task-form__grid">
          <div className="form-field">
            <label htmlFor="task-status">Status</label>
            <select
              id="task-status"
              value={form.status}
              onChange={(event) => updateField('status', event.target.value)}
            >
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="task-priority">Priority</label>
            <select
              id="task-priority"
              value={form.priority}
              onChange={(event) => updateField('priority', event.target.value)}
            >
              {PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {PRIORITY_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="task-start-date">Start date</label>
            <input
              id="task-start-date"
              type="date"
              value={form.start_date}
              onChange={(event) => updateField('start_date', event.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="task-due-date">Due date</label>
            <input
              id="task-due-date"
              type="date"
              value={form.due_date}
              onChange={(event) => updateField('due_date', event.target.value)}
            />
          </div>
        </div>

        <div className="task-form__grid">
          <div className="form-field">
            <label htmlFor="task-recurrence">Repeat</label>
            <select id="task-recurrence" value={form.recurrence_rule} onChange={(event) => updateField('recurrence_rule', event.target.value)}>
              <option value="none">Does not repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="task-recurrence-until">Repeat until</label>
            <input id="task-recurrence-until" type="date" value={form.recurrence_until} disabled={form.recurrence_rule === 'none'} onChange={(event) => updateField('recurrence_until', event.target.value)} />
          </div>
          <div className="form-field">
            <label htmlFor="task-blocked-by">Blocked by</label>
            <select id="task-blocked-by" value={form.blocked_by_task_id} onChange={(event) => updateField('blocked_by_task_id', event.target.value)}>
              <option value="">Nothing</option>
              {availableTasks.filter((item) => item.id !== task?.id).map((item) => (
                <option key={item.id} value={String(item.id)}>{item.title}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="task-form__grid">
          <div className="form-field">
            <label htmlFor="task-category">Task category</label>
            <input
              id="task-category"
              type="text"
              list="task-category-options"
              value={form.task_category}
              maxLength={80}
              placeholder="e.g. Deep work"
              autoComplete="off"
              onChange={(event) => updateField('task_category', event.target.value)}
            />
            <datalist id="task-category-options">
              {taskMeta.categories.map((category) => (
                <option key={category.id} value={category.name} />
              ))}
            </datalist>
          </div>

          <div className="form-field">
            <label htmlFor="task-tags">Task tags</label>
            <input
              id="task-tags"
              type="text"
              value={form.task_tags}
              placeholder="focus, follow-up"
              autoComplete="off"
              onChange={(event) => updateField('task_tags', event.target.value)}
            />
            <p className="task-form__hint">
              Task-only labels, separate from linked note tags.
            </p>
          </div>

          <div className="form-field">
            <label htmlFor="task-progress">Completion %</label>
            <input
              id="task-progress"
              type="number"
              min="0"
              max="100"
              step="1"
              value={form.progress}
              onChange={(event) => updateField('progress', event.target.value)}
            />
            <p className="task-form__hint">
              Checklist items override this while a checklist exists.
            </p>
          </div>
        </div>

        <fieldset className="task-form__note">
          <legend>Linked note</legend>
          <div className="form-field">
            <label htmlFor="task-note">Note for this task</label>
            <select
              id="task-note"
              value={form.noteMode}
              onChange={(event) => handleNoteModeChange(event.target.value)}
            >
              <option value="none">No linked note</option>
              {!isEditing && (
                <option value="auto">Create a new note automatically</option>
              )}
              {notes.map((note) => (
                <option key={note.id} value={String(note.id)}>
                  {note.title?.trim() || 'Untitled note'}
                </option>
              ))}
            </select>
            <p className="task-form__hint">
              Tasks can stand alone. Link a note if this task belongs to one, or let MemoSpace create one.
            </p>
          </div>

          {selectedNote && (
            <>
              <div className="task-form__grid task-form__grid--meta">
                <div className="form-field">
                  <label htmlFor="task-note-category">Note category</label>
                  <select
                    id="task-note-category"
                    value={noteCategory}
                    onChange={(event) => setNoteCategory(event.target.value)}
                  >
                    <option value="">No category</option>
                    {categoryOptions.map((option) => (
                      <option key={option.name} value={option.name}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label htmlFor="task-note-tags">Note tags</label>
                  <input
                    id="task-note-tags"
                    type="text"
                    value={noteTagsText}
                    placeholder="work, follow-up"
                    onChange={(event) => setNoteTagsText(event.target.value)}
                  />
                </div>
              </div>
              <p className="task-form__hint">
                Category and tags belong to the linked note. Changes here update that note.
              </p>
              {selectedNote && onOpenNote && (
                <button
                  type="button"
                  className="ghost task-form__note-link"
                  onClick={() => onOpenNote(selectedNote.id)}
                >
                  <FileTextIcon size={15} />
                  <span>Open linked note</span>
                </button>
              )}
            </>
          )}
        </fieldset>

        <fieldset className="task-form__subtasks">
          <legend>Checklist</legend>
          {form.subtasks.length > 0 ? (
            <ul className="task-subtask-editor" aria-label="Checklist items">
              {form.subtasks.map((item) => (
                <li key={item.key}>
                  <label className="task-subtask-editor__check">
                    <input
                      type="checkbox"
                      checked={Boolean(item.is_completed)}
                      onChange={(event) =>
                        updateSubtask(item.key, { is_completed: event.target.checked })
                      }
                      aria-label={`Mark ${item.title} complete`}
                    />
                  </label>
                  <input
                    type="text"
                    className="task-subtask-editor__text"
                    value={item.title}
                    maxLength={255}
                    aria-label="Checklist item"
                    onChange={(event) =>
                      updateSubtask(item.key, { title: event.target.value })
                    }
                  />
                  <button
                    type="button"
                    className="task-subtask-editor__remove"
                    aria-label={`Remove checklist item ${item.title}`}
                    onClick={() => removeSubtask(item.key)}
                  >
                    <CloseIcon size={14} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="task-form__hint">Break the task into a few small checklist steps.</p>
          )}
          <div className="task-subtask-add">
            <input
              ref={subtaskInputRef}
              id="task-new-subtask"
              type="text"
              value={newSubtask}
              maxLength={255}
              placeholder="Add a checklist item"
              aria-label="New checklist item"
              onChange={(event) => setNewSubtask(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addSubtask();
                }
              }}
            />
            <button type="button" className="ghost" onClick={addSubtask}>
              <PlusIcon size={15} />
              <span>Add item</span>
            </button>
          </div>
        </fieldset>

        {isEditing && (
          <fieldset className="task-form__comments">
            <legend>Comments</legend>
            {comments.length === 0 ? (
              <p className="task-form__hint">No comments yet.</p>
            ) : (
              <ul className="task-comments">
                {comments.map((comment) => (
                  <li key={comment.id}>
                    <p>{comment.body}</p>
                    <button type="button" aria-label="Delete comment" onClick={async () => {
                      try {
                        await deleteTaskComment(task.id, comment.id);
                        setComments((current) => current.filter((item) => item.id !== comment.id));
                      } catch (err) {
                        setError(getErrorMessage(err, 'Could not delete the comment'));
                      }
                    }}><CloseIcon size={13} /></button>
                  </li>
                ))}
              </ul>
            )}
            <div className="task-subtask-add">
              <input type="text" value={newComment} maxLength={2000} placeholder="Add a comment" aria-label="New comment" onChange={(event) => setNewComment(event.target.value)} />
              <button type="button" className="ghost" disabled={commentSaving || !newComment.trim()} onClick={async () => {
                const body = newComment.trim();
                if (!body) return;
                setCommentSaving(true);
                try {
                  const comment = await addTaskComment(task.id, body);
                  setComments((current) => [...current, comment]);
                  setNewComment('');
                  setActivity(await getTaskActivity(task.id));
                } catch (err) {
                  setError(getErrorMessage(err, 'Could not add the comment'));
                } finally {
                  setCommentSaving(false);
                }
              }}><PlusIcon size={15} /><span>Comment</span></button>
            </div>
            {activity.length > 0 && (
              <p className="task-form__hint">Latest activity: {activity[0].action.replace('task.', '').replace('comment.', 'comment ')}</p>
            )}
          </fieldset>
        )}

        <div className="task-form__actions">
          <button
            type="button"
            className="ghost"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Create task'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

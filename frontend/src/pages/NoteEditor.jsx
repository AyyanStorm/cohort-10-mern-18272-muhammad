import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from 'react-router-dom';

import { getRelatedNotes } from '../api/ai.js';
import {
  acceptAiSuggestions,
  createNote,
  dismissAiSuggestions,
  duplicateNote,
  exportNoteDocx,
  getNote,
  refreshAiSuggestions,
  unlockNote,
  updateNote,
} from '../api/notes.js';
import { createCategory, listCategories } from '../api/categories.js';
import { attachTagToNote, detachTagFromNote, listTags } from '../api/tags.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FullPageLoader from '../components/FullPageLoader.jsx';
import LockNoteDialog from '../components/LockNoteDialog.jsx';
import Modal from '../components/Modal.jsx';
import NoteAttachments from '../components/NoteAttachments.jsx';
import NoteHistoryDialog from '../components/NoteHistoryDialog.jsx';
import RichTextEditor from '../components/RichTextEditor.jsx';
import SaveTemplateDialog from '../components/SaveTemplateDialog.jsx';
import CollabDialog from '../components/CollabDialog.jsx';
import ShareDialog from '../components/ShareDialog.jsx';
import AuthContext from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import ShortcutsDialog from '../components/ShortcutsDialog.jsx';
import TemplatePickerDialog from '../components/TemplatePickerDialog.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import WritingAssistantPanel from '../components/WritingAssistantPanel.jsx';
import {
  CheckSquareIcon,
  ClockIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  KeyboardIcon,
  LockIcon,
  MaximizeIcon,
  MinimizeIcon,
  PinIcon,
  SparklesIcon,
  StarIcon,
  TemplateIcon,
} from '../components/Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { clearDraft, readDraft, writeDraft } from '../utils/drafts.js';
import { formatDate, htmlToText } from '../utils/format.js';
import { folderOptionList } from '../utils/folders.js';
import { tagChipStyle } from '../utils/customization.js';
import { isTypingTarget } from '../utils/keyboard.js';
import {
  buildNoteHtml,
  buildNoteMarkdown,
  buildNoteText,
  downloadBlobFile,
  downloadTextFile,
  noteTitle,
  printNote,
  safeFilename,
} from '../utils/noteExport.js';

const AI_POLL_INTERVAL_MS = 3_000;
const AI_POLL_TIMEOUT_MS = 60_000;
// Typing fires a change per keystroke; wait for a pause before spending a save.
const AUTOSAVE_DELAY_MS = 2_000;
const TAG_MAX_LENGTH = 50;
const FOCUS_MODE_STORAGE_KEY = 'memospace-focus-mode';

function formatSavedAt(date) {
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function escapeHtmlText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function plainTextToHtml(value) {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtmlText(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export default function NoteEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useContext(AuthContext) || {};
  const { socket } = useSocket();
  const noteId = Number(id);
  const isEditing = Boolean(id);
  const initialNewDraft = useMemo(() => (isEditing ? null : readDraft(null)), [isEditing]);

  const [title, setTitle] = useState(() => initialNewDraft?.title || '');
  const [folder, setFolder] = useState(() => initialNewDraft?.folder || '');
  const [content, setContent] = useState(() => initialNewDraft?.content || '');
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState('idle');
  const [savedAt, setSavedAt] = useState(null);
  const [error, setError] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(() =>
    Boolean(initialNewDraft && (initialNewDraft.title || initialNewDraft.content || initialNewDraft.folder)),
  );
  const [draftInfo, setDraftInfo] = useState(() =>
    initialNewDraft && (initialNewDraft.title || initialNewDraft.content || initialNewDraft.folder)
      ? initialNewDraft
      : null,
  );
  const [editorVersion, setEditorVersion] = useState(0);
  const [writingOpen, setWritingOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [collabOpen, setCollabOpen] = useState(false);
  const [liveCollab, setLiveCollab] = useState(false);
  const [relatedNotes, setRelatedNotes] = useState(null);
  const [relatedBusy, setRelatedBusy] = useState(false);
  const metaDirty = useRef(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [lockDialogOpen, setLockDialogOpen] = useState(false);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [tags, setTags] = useState([]);
  const [allTags, setAllTags] = useState([]);
  const [tagInput, setTagInput] = useState('');
  const [tagBusy, setTagBusy] = useState(false);
  const [tagNotice, setTagNotice] = useState('');
  const [pinned, setPinned] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [stateBusy, setStateBusy] = useState(false);
  const [categories, setCategories] = useState([]);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(() => {
    try {
      return window.localStorage.getItem(FOCUS_MODE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const pollStartedAt = useRef(null);
  const persistRef = useRef(null);
  // What the backend currently has, so the autosave can tell real edits from the
  // initial load and from a save it has already completed.
  const savedContent = useRef(null);
  // Latest body, readable from callbacks that outlive the render that made them.
  const contentRef = useRef(initialNewDraft?.content || '');
  // Last server copy, used when the user discards a recovered draft.
  const serverSnapshotRef = useRef(null);
  // Content that failed to save: blocks the debounce from silently re-firing;
  // the retry button clears it.
  const failedContent = useRef(null);
  const retryKind = useRef('content');

  useEffect(() => {
    if (!isEditing) return undefined;

    let active = true;

    getNote(noteId)
      .then((note) => {
        if (!active) return;
        const serverTitle = note.title || '';
        const serverFolder = note.folder || note.category || '';
        const serverContent = note.content || '';
        setTags(note.tags ?? []);
        setPinned(Boolean(note.pinned));
        setFavorite(Boolean(note.favorite));
        setUpdatedAt(note.updated_at ?? null);
        setError('');

        if (note.locked) {
          serverSnapshotRef.current = { title: serverTitle, folder: serverFolder, content: '' };
          setIsLocked(true);
          setTitle(serverTitle);
          setFolder(serverFolder);
          setContent('');
          contentRef.current = '';
          savedContent.current = '';
          metaDirty.current = false;
          setHasUnsavedChanges(false);
          setDraftInfo(null);
          setAiSuggestions(null);
          return;
        }

        serverSnapshotRef.current = {
          title: serverTitle,
          folder: serverFolder,
          content: serverContent,
        };
        const localDraft = readDraft(noteId);
        const draftDiffers =
          Boolean(localDraft) &&
          (localDraft.title !== serverTitle ||
            localDraft.folder !== serverFolder ||
            localDraft.content !== serverContent);
        const hasDraftContent =
          Boolean(localDraft) &&
          Boolean(localDraft.title || localDraft.content || localDraft.folder);
        const restored = draftDiffers && hasDraftContent;
        setTitle(restored ? localDraft.title : serverTitle);
        setFolder(restored ? localDraft.folder : serverFolder);
        setContent(restored ? localDraft.content : serverContent);
        contentRef.current = restored ? localDraft.content : serverContent;
        savedContent.current = serverContent;
        metaDirty.current = Boolean(
          restored &&
            (localDraft.title !== serverTitle || localDraft.folder !== serverFolder),
        );
        setHasUnsavedChanges(restored);
        setDraftInfo(restored ? localDraft : null);
        if (localDraft && !restored) clearDraft(noteId);
        setAiSuggestions(note.aiSuggestions ?? null);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, 'Could not load this note'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [noteId, isEditing]);

  // Categories power the category selector; failures keep the selector usable
  // with just "No category".
  useEffect(() => {
    let active = true;
    listCategories()
      .then((items) => {
        if (active) setCategories(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        // The category list is optional; the note can still be saved.
      });
    return () => {
      active = false;
    };
  }, []);

  // Autocomplete source for the tag input: every tag the user already owns.
  useEffect(() => {
    if (!isEditing) return undefined;

    let active = true;
    listTags()
      .then((data) => {
        if (active) setAllTags(data.tags ?? []);
      })
      .catch(() => {
        // Autocomplete is a convenience; the input still works without it.
      });

    return () => {
      active = false;
    };
  }, [isEditing]);

  // Poll only while the note is being analysed, and never for more than a minute.
  useEffect(() => {
    if (!isEditing || aiSuggestions?.status !== 'pending') return undefined;

    pollStartedAt.current = pollStartedAt.current ?? Date.now();
    const startedAt = pollStartedAt.current;

    const timer = setInterval(async () => {
      if (Date.now() - startedAt >= AI_POLL_TIMEOUT_MS) {
        clearInterval(timer);
        return;
      }

      try {
        const note = await getNote(noteId);
        setAiSuggestions(note.aiSuggestions ?? null);
      } catch {
        // A failed poll is not worth surfacing; the next tick tries again.
      }
    }, AI_POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isEditing, noteId, aiSuggestions?.status]);

  useEffect(() => {
    if (aiSuggestions?.status !== 'pending') pollStartedAt.current = null;
  }, [aiSuggestions?.status]);

  const saveContent = useCallback(
    async (pending) => {
      setSaving(true);
      setSaveStatus('saving');
      setError('');
      try {
        const saved = await updateNote(noteId, { content: pending });
        savedContent.current = pending;
        failedContent.current = null;
        setSavedAt(new Date());
        if (saved?.updated_at) setUpdatedAt(saved.updated_at);
        setSaveStatus(saved?._offline ? 'queued' : 'saved');
        // Only clean if nothing newer arrived while the request was in flight and
        // no title/folder edit is still waiting for the Save button.
        if (contentRef.current === pending && !metaDirty.current) {
          setHasUnsavedChanges(false);
        }
      } catch {
        // The status line carries the failure and the Retry action; the raw
        // network/server message is not shown to the user.
        failedContent.current = pending;
        retryKind.current = 'content';
        setSaveStatus('error');
      } finally {
        setSaving(false);
      }
    },
    [noteId],
  );

  // Debounced content save: one request per pause, never one per keystroke, and
  // never while a save is already in flight. Only the body is sent, so a slow
  // autosave can never overwrite a newer title or folder.
  useEffect(() => {
    if (!isEditing || loading || saving) return undefined;
    if (savedContent.current === null || content === savedContent.current) return undefined;
    // After a failure the debounce must not loop on its own; the retry button
    // (or a fresh edit) starts the next attempt.
    if (failedContent.current === content) return undefined;

    const pending = content;
    const timer = setTimeout(() => saveContent(pending), AUTOSAVE_DELAY_MS);

    return () => clearTimeout(timer);
  }, [content, isEditing, loading, saving, noteId, saveContent]);

  function handleRetrySave() {
    if (retryKind.current === 'full') {
      persistFull();
      return;
    }
    const pending = contentRef.current;
    failedContent.current = null;
    if (pending !== savedContent.current) saveContent(pending);
  }

  // Warn before the tab closes when edits have not reached the server yet, and
  // synchronously flush the recovery draft so a reload/crash can restore it.
  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;

    function handleBeforeUnload(event) {
      writeDraft(isEditing ? noteId : null, { title, content, folder });
      event.preventDefault();
      event.returnValue = '';
      return '';
    }

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges, title, content, folder, isEditing, noteId]);

  // Persist the local recovery draft shortly after edits stop. It is cleared as
  // soon as the server has the latest version, so a stale draft can never
  // shadow a clean note on the next visit.
  useEffect(() => {
    if (loading) return undefined;
    if (!hasUnsavedChanges && !metaDirty.current) {
      clearDraft(isEditing ? noteId : null);
      return undefined;
    }
    const timer = setTimeout(() => {
      writeDraft(isEditing ? noteId : null, { title, content, folder });
    }, 400);
    return () => clearTimeout(timer);
  }, [title, content, folder, hasUnsavedChanges, isEditing, noteId, loading]);

  function handleDiscardDraft() {
    clearDraft(isEditing ? noteId : null);
    setDraftInfo(null);
    failedContent.current = null;
    metaDirty.current = false;
    setSaveStatus('idle');
    setError('');
    if (isEditing) {
      const snapshot = serverSnapshotRef.current || { title: '', folder: '', content: '' };
      setTitle(snapshot.title);
      setFolder(snapshot.folder);
      setContent(snapshot.content);
      contentRef.current = snapshot.content;
      savedContent.current = snapshot.content;
      setHasUnsavedChanges(false);
    } else {
      setTitle('');
      setFolder('');
      setContent('');
      contentRef.current = '';
      setHasUnsavedChanges(false);
    }
    setEditorVersion((version) => version + 1);
  }

  function markDirty() {
    setHasUnsavedChanges(true);
  }

  // Applying a writing suggestion is always a deliberate click in the modal; it
  // never runs automatically and it starts the normal autosave/debounce flow.
  function applyWritingSuggestion(suggestion) {
    const nextContent = plainTextToHtml(suggestion);
    contentRef.current = nextContent;
    setContent(nextContent);
    setEditorVersion((version) => version + 1);
    failedContent.current = null;
    markDirty();
    setWritingOpen(false);
    toast.success('Suggestion applied. Review and save when ready.');
  }

  // Explicit, user-initiated adoption of the suggestion: the AI never writes into
  // the title field by itself, the user presses this button and then saves.
  function applySuggestedTitle() {
    if (!aiSuggestions?.title) return;
    setTitle(aiSuggestions.title);
    metaDirty.current = true;
    markDirty();
  }

  async function persistFull() {
    const hasContent = content.replace(/<[^>]*>/g, '').trim().length > 0;
    if (!title.trim() && !hasContent) {
      setError('Add a title or some content before saving');
      return;
    }

    setSaving(true);
    setSaveStatus('saving');
    retryKind.current = 'full';
    setError('');
    try {
      const payload = { title: title.trim(), content, folder: folder.trim() };
      let offlineSaved = false;
      if (isEditing) {
        const saved = await updateNote(noteId, payload);
        if (saved?.updated_at) setUpdatedAt(saved.updated_at);
        offlineSaved = Boolean(saved?._offline);
      } else {
        if (pinned) payload.pinned = true;
        if (favorite) payload.favorite = true;
        const saved = await createNote(payload);
        offlineSaved = Boolean(saved?._offline);
      }
      savedContent.current = content;
      failedContent.current = null;
      metaDirty.current = false;
      clearDraft(isEditing ? noteId : null);
      setDraftInfo(null);
      setHasUnsavedChanges(false);
      setSavedAt(new Date());
      setSaveStatus(offlineSaved ? 'queued' : 'saved');
      toast.success(offlineSaved ? 'Saved on this device — will sync when online' : isEditing ? 'Note updated' : 'Note created');
      navigate('/', { replace: true });
    } catch (err) {
      failedContent.current = contentRef.current;
      setSaveStatus('error');
      const message = getErrorMessage(err, 'Could not save the note');
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  function handleSave(event) {
    event.preventDefault();
    persistFull();
  }

  async function handleTogglePin() {
    const next = !pinned;
    if (!isEditing) {
      setPinned(next);
      return;
    }
    if (stateBusy) return;
    setStateBusy(true);
    try {
      const saved = await updateNote(noteId, { pinned: next });
      setPinned(Boolean(saved?.pinned ?? next));
      if (saved?.updated_at) setUpdatedAt(saved.updated_at);
      toast.success(next ? 'Note pinned' : 'Note unpinned');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the note'));
    } finally {
      setStateBusy(false);
    }
  }

  async function handleToggleFavorite() {
    const next = !favorite;
    if (!isEditing) {
      setFavorite(next);
      return;
    }
    if (stateBusy) return;
    setStateBusy(true);
    try {
      const saved = await updateNote(noteId, { favorite: next });
      setFavorite(Boolean(saved?.favorite ?? next));
      if (saved?.updated_at) setUpdatedAt(saved.updated_at);
      toast.success(next ? 'Note added to favorites' : 'Note removed from favorites');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the note'));
    } finally {
      setStateBusy(false);
    }
  }

  async function handleCreateCategory() {
    const name = newCategoryName.trim();
    if (!name || categoryBusy) return;
    setCategoryBusy(true);
    try {
      const created = await createCategory(name);
      const fresh = await listCategories().catch(() => null);
      if (fresh) setCategories(Array.isArray(fresh) ? fresh : []);
      setFolder(created?.name || name);
      setCreatingCategory(false);
      setNewCategoryName('');
      metaDirty.current = true;
      markDirty();
      toast.success('Category created');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create the category'));
    } finally {
      setCategoryBusy(false);
    }
  }

  async function handleAddTag() {
    const raw = tagInput.replace(/^#+/, '').trim().slice(0, TAG_MAX_LENGTH);
    if (!raw || tagBusy || !isEditing) return;

    // Already on this note (case-insensitive): say so instead of round-tripping.
    if (tags.some((tag) => tag.name.toLowerCase() === raw.toLowerCase())) {
      setTagNotice('Tag already added');
      return;
    }

    const existing = allTags.find((tag) => tag.name.toLowerCase() === raw.toLowerCase());
    setTagBusy(true);
    setTagNotice('');
    try {
      const data = existing
        ? await attachTagToNote(noteId, { tagId: existing.id })
        : await attachTagToNote(noteId, { name: raw });
      setTags(data.tags ?? []);
      setTagInput('');
      if (!existing) {
        // The new tag should be offered in the autocomplete straight away.
        const fresh = await listTags().catch(() => null);
        if (fresh) setAllTags(fresh.tags ?? []);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add the tag'));
    } finally {
      setTagBusy(false);
    }
  }

  async function handleRemoveTag(tagId) {
    if (tagBusy) return;
    setTagBusy(true);
    setTagNotice('');
    try {
      const data = await detachTagFromNote(noteId, tagId);
      setTags(data.tags ?? []);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not remove the tag'));
    } finally {
      setTagBusy(false);
    }
  }

  async function handleRelatedNotes() {
    if (!isEditing || isLocked) return;
    setRelatedBusy(true);
    try {
      const data = await getRelatedNotes(noteId);
      setRelatedNotes(data.related ?? []);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load related notes'));
    } finally {
      setRelatedBusy(false);
    }
  }

  function handleCancel() {
    if (hasUnsavedChanges) {
      setConfirmDiscard(true);
      return;
    }
    navigate('/');
  }

  async function handleAcceptAi() {
    setAiBusy(true);
    try {
      const note = await acceptAiSuggestions(noteId, {
        tags: aiSuggestions?.tags ?? [],
        folder: aiSuggestions?.folder ?? '',
      });
      setAiSuggestions(note.aiSuggestions ?? null);
      toast.success('Suggestions applied');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not apply the suggestions'));
    } finally {
      setAiBusy(false);
    }
  }

  async function handleDismissAi() {
    setAiBusy(true);
    try {
      const note = await dismissAiSuggestions(noteId);
      setAiSuggestions(note.aiSuggestions ?? null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not dismiss the suggestions'));
    } finally {
      setAiBusy(false);
    }
  }

  // Re-run the analysis on demand: the only way back after a dismiss, a failure,
  // or a note that was too short the first time.
  async function handleRefreshAi() {
    setAiBusy(true);
    try {
      const { note, queued } = await refreshAiSuggestions(noteId);
      setAiSuggestions(note.aiSuggestions ?? null);
      if (!queued) {
        toast.error('AI suggestions are turned off. Enable them in your profile.');
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not request suggestions'));
    } finally {
      setAiBusy(false);
    }
  }

  const aiStatus = aiSuggestions?.status ?? 'disabled';
  const showAiPanel = isEditing;

  const aiHasSuggestions =
    Boolean(aiSuggestions?.title) ||
    (aiSuggestions?.tags?.length ?? 0) > 0 ||
    Boolean(aiSuggestions?.folder);

  const categoryOptions = useMemo(() => {
    const options = folderOptionList(categories, { includeAll: true }).map((option) => ({
      name: option.name,
      label: option.label,
    }));
    if (folder && !options.some((option) => option.name === folder)) {
      options.push({ name: folder, label: folder });
    }
    return options;
  }, [categories, folder]);

  const plainText = useMemo(() => htmlToText(content).trim(), [content]);
  const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;
  const characterCount = plainText.length;

  const changeFocusMode = useCallback((next) => {
    setFocusMode(next);
    try {
      window.localStorage.setItem(FOCUS_MODE_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // The mode still applies for this page view if storage is blocked.
    }
  }, []);

  const toggleFocusMode = useCallback(() => {
    setFocusMode((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(FOCUS_MODE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // The mode still applies for this page view if storage is blocked.
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.body.classList.toggle('focus-mode-active', focusMode);
    return () => document.body.classList.remove('focus-mode-active');
  }, [focusMode]);

  useEffect(() => {
    persistRef.current = persistFull;
  });

  useEffect(() => {
    const onKeyDown = (event) => {
      if (confirmDiscard || shortcutsOpen) return;

      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        toggleFocusMode();
        return;
      }
      if (mod && !event.altKey && (event.key.toLowerCase() === 's' || event.key === 'Enter')) {
        event.preventDefault();
        persistRef.current?.();
        return;
      }
      if (event.key === 'Escape' && focusMode) {
        if (document.querySelector('.modal-backdrop')) return;
        event.preventDefault();
        changeFocusMode(false);
        return;
      }

      if (isTypingTarget(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (event.key.toLowerCase() === 'n') {
        if (hasUnsavedChanges) {
          toast('Save or discard your current note first');
          return;
        }
        event.preventDefault();
        navigate('/notes/new');
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmDiscard, shortcutsOpen, hasUnsavedChanges, navigate, focusMode, toggleFocusMode, changeFocusMode]);

  async function handleCreateTaskFromEditor({ text }) {
    const trimmed = String(text ?? '').trim();
    if (!trimmed) return;
    if (!noteId) return;
    if (hasUnsavedChanges) {
      const pending = contentRef.current;
      await saveContent(pending);
      if (failedContent.current === pending) {
        toast('Could not save the note before creating a task');
        return;
      }
    }
    const firstLine = trimmed.split(/\r?\n/)[0]?.trim() || 'New task';
    const params = new URLSearchParams({
      new: '1',
      noteId: String(noteId),
      title: firstLine.slice(0, 180),
    });
    if (trimmed !== firstLine) params.set('description', trimmed);
    navigate(`/tasks?${params.toString()}`);
  }

  async function handleDuplicate() {
    if (!isEditing || duplicating) return;
    setDuplicating(true);
    try {
      const copy = await duplicateNote(noteId);
      toast.success('Note duplicated');
      clearDraft(noteId);
      setDraftInfo(null);
      navigate(`/notes/${copy.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not duplicate this note.'));
    } finally {
      setDuplicating(false);
    }
  }

  function handleVersionRestored(note) {
    const nextContent = note?.content || '';
    setTitle(note?.title || '');
    setFolder(note?.folder || note?.category || '');
    setContent(nextContent);
    contentRef.current = nextContent;
    savedContent.current = nextContent;
    failedContent.current = null;
    metaDirty.current = false;
    setHasUnsavedChanges(false);
    setSaveStatus('idle');
    setError('');
    if (note?.updated_at) setUpdatedAt(note.updated_at);
    setDraftInfo(null);
    clearDraft(noteId);
    setEditorVersion((version) => version + 1);
  }

  async function handleUnlock(event) {
    event.preventDefault();
    if (!unlockPassword) {
      setUnlockError('Enter the note password.');
      return;
    }
    setUnlocking(true);
    setUnlockError('');
    try {
      const note = await unlockNote(noteId, unlockPassword);
      const nextContent = note.content || '';
      setTitle(note.title || '');
      setFolder(note.folder || note.category || '');
      setContent(nextContent);
      contentRef.current = nextContent;
      savedContent.current = nextContent;
      serverSnapshotRef.current = {
        title: note.title || '',
        folder: note.folder || note.category || '',
        content: nextContent,
      };
      failedContent.current = null;
      metaDirty.current = false;
      setIsLocked(false);
      setUnlockPassword('');
      setUnlockError('');
      setTags(note.tags ?? []);
      setPinned(Boolean(note.pinned));
      setFavorite(Boolean(note.favorite));
      setUpdatedAt(note.updated_at ?? null);
      setHasUnsavedChanges(false);
      setSaveStatus('idle');
      setDraftInfo(null);
      clearDraft(noteId);
      setEditorVersion((version) => version + 1);
      toast.success('Note unlocked');
    } catch (err) {
      setUnlockError(getErrorMessage(err, 'Could not unlock this note.'));
    } finally {
      setUnlocking(false);
    }
  }

  function handleLocked(lockedNote) {
    setLockDialogOpen(false);
    clearDraft(noteId);
    setDraftInfo(null);
    setIsLocked(true);
    setTitle(lockedNote?.title || '');
    setFolder(lockedNote?.folder || lockedNote?.category || '');
    setContent('');
    contentRef.current = '';
    savedContent.current = '';
    metaDirty.current = false;
    failedContent.current = null;
    setHasUnsavedChanges(false);
    setSaveStatus('idle');
    setUnlockPassword('');
    setUnlockError('');
    setUpdatedAt(lockedNote?.updated_at ?? updatedAt);
    toast.success('Note locked');
  }

  function handleApplyTemplate(template) {
    const nextContent = template?.content || '';
    setTitle(template?.title || template?.name || '');
    setContent(nextContent);
    contentRef.current = nextContent;
    setEditorVersion((version) => version + 1);
    setHasUnsavedChanges(true);
    setDraftInfo(null);
    setSaveStatus('idle');
    setError('');
    toast.success(`Inserted ${template?.name || 'template'}`);
  }

  function handleExport(kind) {
    const note = { title, content: contentRef.current || content };
    const base = safeFilename(noteTitle(note), 'note');
    setExportOpen(false);
    if (kind === 'md') {
      downloadTextFile(`${base}.md`, buildNoteMarkdown(note), 'text/markdown;charset=utf-8');
      toast.success('Markdown file exported');
    } else if (kind === 'html') {
      downloadTextFile(`${base}.html`, buildNoteHtml(note), 'text/html;charset=utf-8');
      toast.success('HTML file exported');
    } else if (kind === 'txt') {
      downloadTextFile(`${base}.txt`, buildNoteText(note), 'text/plain;charset=utf-8');
      toast.success('Text file exported');
    } else if (kind === 'print') {
      printNote(note);
    } else if (kind === 'docx') {
      if (!isEditing) return;
      setExportBusy(true);
      exportNoteDocx(noteId)
        .then(({ blob, filename }) => {
          downloadBlobFile(filename, blob);
          toast.success('Word document exported');
        })
        .catch((err) => toast.error(getErrorMessage(err, 'Could not export Word document.')))
        .finally(() => setExportBusy(false));
    }
  }

  if (loading) {
    return <FullPageLoader label="Loading note…" />;
  }

  if (isLocked) {
    return (
      <main id="main-content" className="shell">
        <header className="app-header editor-header">
          <div>
            <p className="eyebrow">Locked note</p>
            <h1>
              Locked <em className="heading-accent">note</em>
            </h1>
          </div>
          <div className="editor-header__actions">
            <WorkspaceSwitcher variant="compact" />
          </div>
        </header>
        <section className="card locked-note" aria-label="Locked note">
          <div className="locked-note__icon">
            <LockIcon size={28} />
          </div>
          <h2>This note is locked</h2>
          <p className="muted">
            Enter the note password to reveal the body and edit it. Note:{' '}
            <strong>{title || 'Untitled note'}</strong>
          </p>
          <form className="locked-note__form" onSubmit={handleUnlock} noValidate>
            <label htmlFor="unlock-note-password">Note password</label>
            <input
              id="unlock-note-password"
              type="password"
              autoComplete="current-password"
              value={unlockPassword}
              onChange={(event) => setUnlockPassword(event.target.value)}
              maxLength={100}
              required
            />
            {unlockError && (
              <p className="alert" role="alert">
                {unlockError}
              </p>
            )}
            <div className="dialog-actions">
              <button type="submit" disabled={unlocking}>
                {unlocking ? 'Unlocking…' : 'Unlock note'}
              </button>
              <button type="button" className="ghost" onClick={() => navigate('/')}>
                Back to notes
              </button>
            </div>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main id="main-content" className={`shell note-editor-shell${focusMode ? ' note-editor--focus' : ''}`}>
      {focusMode && (
        <div className="focus-toolbar" role="toolbar" aria-label="Focus mode controls">
          <div className="focus-toolbar__identity">
            <span className="focus-toolbar__eyebrow">Focus mode</span>
            <span className="focus-toolbar__title">{title || 'Untitled note'}</span>
          </div>
          <div className="focus-toolbar__actions">
            {saveStatus === 'saving' && (
              <span className="save-status" data-state="saving" role="status">
                Saving…
              </span>
            )}
            {saveStatus === 'saved' && savedAt && (
              <span className="save-status" data-state="saved" role="status">
                Saved at {formatSavedAt(savedAt)}
              </span>
            )}
            {saveStatus === 'queued' && (
              <span className="save-status" data-state="queued" role="status">
                Saved on this device — will sync
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="save-status" data-state="error" role="status">
                Couldn&apos;t save
              </span>
            )}
            <span className="focus-toolbar__words">
              {wordCount} {wordCount === 1 ? 'word' : 'words'}
            </span>
            <button
              type="button"
              className="ghost focus-toolbar__exit"
              onClick={() => changeFocusMode(false)}
            >
              <MinimizeIcon size={17} />
              <span>Exit focus</span>
              <kbd>Esc</kbd>
            </button>
          </div>
        </div>
      )}
      <header className="app-header editor-header">
        <div>
          <p className="eyebrow">{isEditing ? 'Edit note' : 'New note'}</p>
          <h1>
            {isEditing ? (
              <>
                Edit your <em className="heading-accent">note</em>
              </>
            ) : (
              <>
                Write a <em className="heading-accent">note</em>
              </>
            )}
          </h1>
        </div>
        <div className="editor-header__actions">
          <WorkspaceSwitcher variant="compact" />
          {!isEditing && (
            <button
              type="button"
              className="ghost"
              title="Start from a template"
              onClick={() => setTemplatePickerOpen(true)}
            >
              <TemplateIcon size={18} />
              <span>Templates</span>
            </button>
          )}
          {isEditing && (
            <button
              type="button"
              className="menu-button"
              aria-label="Save as template"
              title="Save as template"
              onClick={() => setSaveTemplateOpen(true)}
            >
              <TemplateIcon size={19} />
            </button>
          )}
          {isEditing && (
            <button
              type="button"
              className="menu-button"
              aria-label="Lock note"
              title={
                hasUnsavedChanges || saving
                  ? 'Save your changes before locking this note'
                  : 'Lock note'
              }
              disabled={hasUnsavedChanges || saving}
              onClick={() => setLockDialogOpen(true)}
            >
              <LockIcon size={19} />
            </button>
          )}
          {isEditing && (
            <button
              type="button"
              className="ghost"
              title="Create a task linked to this note"
              onClick={() => navigate(`/tasks?new=1&noteId=${noteId}`)}
            >
              <CheckSquareIcon size={18} />
              <span>Create task</span>
            </button>
          )}
          {isEditing && (
            <button
              type="button"
              className="menu-button"
              aria-label="Version history"
              title="Version history"
              onClick={() => setHistoryOpen(true)}
            >
              <ClockIcon size={19} />
            </button>
          )}
          {isEditing && (
            <button
              type="button"
              className="menu-button"
              aria-label="Duplicate note"
              title="Duplicate note"
              disabled={duplicating}
              onClick={handleDuplicate}
            >
              <CopyIcon size={19} />
            </button>
          )}
          <button
            type="button"
            className="menu-button"
            aria-label="Export note"
            title="Export note"
            onClick={() => setExportOpen(true)}
          >
            <DownloadIcon size={19} />
          </button>
          <button
            type="button"
            className="menu-button"
            aria-label={focusMode ? 'Exit focus mode' : 'Enter focus mode'}
            title={focusMode ? 'Exit focus mode (Esc)' : 'Focus mode (hide everything but the note)'}
            onClick={() => changeFocusMode(!focusMode)}
          >
            {focusMode ? <MinimizeIcon size={19} /> : <MaximizeIcon size={19} />}
          </button>
          <button
            type="button"
            className="menu-button"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts"
            onClick={() => setShortcutsOpen(true)}
          >
            <KeyboardIcon size={20} />
          </button>
        </div>
      </header>

      <div className="editor-status-bar">
        {saveStatus !== 'idle' && (
          <div
            className="save-status"
            data-state={saveStatus}
            role="status"
            data-testid="save-status"
          >
            {saveStatus === 'saving' && <span>Saving…</span>}
            {saveStatus === 'saved' && savedAt && (
              <span>
                Saved at <time dateTime={savedAt.toISOString()}>{formatSavedAt(savedAt)}</time>
              </span>
            )}
            {saveStatus === 'queued' && (
              <span>Saved on this device — will sync when online</span>
            )}
            {saveStatus === 'error' && (
              <>
                <span>Couldn&apos;t save. Retry</span>
                <button type="button" className="ghost save-status__retry" onClick={handleRetrySave}>
                  Retry
                </button>
              </>
            )}
          </div>
        )}
        <div className="editor-stats" aria-live="polite">
          {isEditing && updatedAt && (
            <span className="editor-stats__item">
              Updated <time dateTime={updatedAt}>{formatDate(updatedAt)}</time>
            </span>
          )}
          <span className="editor-stats__item">
            {wordCount} {wordCount === 1 ? 'word' : 'words'}
          </span>
          <span className="editor-stats__item">
            {characterCount} {characterCount === 1 ? 'character' : 'characters'}
          </span>
        </div>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {draftInfo && (
        <div className="card draft-banner" role="status" data-testid="draft-banner">
          <div className="draft-banner__copy">
            <strong>Unsaved draft recovered</strong>
            <p className="muted">
              {draftInfo.updatedAt
                ? `Restored from ${new Date(draftInfo.updatedAt).toLocaleString()}. `
                : ''}
              Kept on this device until you save or discard it.
            </p>
          </div>
          <div className="draft-banner__actions">
            <button type="button" className="ghost" onClick={() => setDraftInfo(null)}>
              Keep editing
            </button>
            <button type="button" className="ghost" onClick={handleDiscardDraft}>
              Discard draft
            </button>
          </div>
        </div>
      )}

      <form className="card editor" onSubmit={handleSave} noValidate>
        <label htmlFor="note-title">Title</label>
        <input
          id="note-title"
          name="title"
          value={title}
          maxLength={255}
          placeholder="Note title"
          onChange={(event) => {
            setTitle(event.target.value);
            metaDirty.current = true;
            markDirty();
          }}
        />

        <label htmlFor="note-folder">
          Category <span className="muted">(optional)</span>
        </label>
        <div className="editor-category">
          <select
            id="note-folder"
            name="folder"
            value={creatingCategory ? '__new__' : folder}
            onChange={(event) => {
              const value = event.target.value;
              if (value === '__new__') {
                setCreatingCategory(true);
                setNewCategoryName('');
                return;
              }
              setCreatingCategory(false);
              setFolder(value);
              metaDirty.current = true;
              markDirty();
            }}
          >
            <option value="">No category</option>
            {categoryOptions.map((option) => (
              <option key={option.name} value={option.name}>
                {option.label}
              </option>
            ))}
            <option value="__new__">+ New category…</option>
          </select>
          {creatingCategory && (
            <div className="editor-category__new">
              <input
                aria-label="New category name"
                value={newCategoryName}
                maxLength={100}
                placeholder="Category name"
                onChange={(event) => setNewCategoryName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleCreateCategory();
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    setCreatingCategory(false);
                    setNewCategoryName('');
                  }
                }}
              />
              <button
                type="button"
                onClick={handleCreateCategory}
                disabled={categoryBusy || !newCategoryName.trim()}
              >
                {categoryBusy ? 'Adding…' : 'Add'}
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setCreatingCategory(false);
                  setNewCategoryName('');
                }}
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <div className="editor-state-toggles" role="group" aria-label="Note status">
          <button
            type="button"
            className={`state-toggle${pinned ? ' state-toggle--active' : ''}`}
            aria-pressed={pinned}
            aria-label={pinned ? 'Unpin note' : 'Pin note'}
            onClick={handleTogglePin}
            disabled={stateBusy}
          >
            <PinIcon size={16} filled={pinned} />
            <span>{pinned ? 'Pinned' : 'Pin'}</span>
          </button>
          <button
            type="button"
            className={`state-toggle${favorite ? ' state-toggle--active' : ''}`}
            aria-pressed={favorite}
            aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
            onClick={handleToggleFavorite}
            disabled={stateBusy}
          >
            <StarIcon size={16} filled={favorite} />
            <span>{favorite ? 'Favorited' : 'Favorite'}</span>
          </button>
          {isEditing && (
            <button
              type="button"
              className="state-toggle"
              onClick={() => setShareOpen(true)}
              disabled={isLocked}
            >
              <span>Share</span>
            </button>
          )}
          {isEditing && (
            <>
              <button
                type="button"
                className="state-toggle"
                onClick={() => setCollabOpen(true)}
                disabled={isLocked}
              >
                <span>Comments</span>
              </button>
              <button
                type="button"
                className={liveCollab ? 'state-toggle state-toggle--active' : 'state-toggle'}
                onClick={() => setLiveCollab((value) => !value)}
                disabled={isLocked || !socket}
                aria-pressed={liveCollab}
              >
                <span>{liveCollab ? 'Live on' : 'Go live'}</span>
              </button>
            </>
          )}
        </div>

        <label htmlFor="note-tag-input">Tags</label>
        {isEditing ? (
          <div className="tag-editor">
            {tags.length > 0 && (
              <ul className="chip-list" aria-label="Tags on this note">
                {tags.map((tag) => (
                  <li
                    className="chip chip--removable"
                    key={tag.id}
                    style={tagChipStyle(tag.color)}
                  >
                    <span>{tag.name}</span>
                    <button
                      type="button"
                      className="chip__remove"
                      aria-label={`Remove tag ${tag.name}`}
                      onClick={() => handleRemoveTag(tag.id)}
                      disabled={tagBusy}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <input
              id="note-tag-input"
              name="tag"
              list="tag-suggestions"
              value={tagInput}
              maxLength={TAG_MAX_LENGTH}
              placeholder="Add a tag and press Enter"
              onChange={(event) => {
                setTagInput(event.target.value);
                if (tagNotice) setTagNotice('');
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ',') {
                  // Enter or comma adds a tag; neither may submit the note form
                  // or leave the comma in the input.
                  event.preventDefault();
                  handleAddTag();
                }
              }}
            />
            {tagNotice && (
              <p className="tag-notice" role="alert">
                {tagNotice}
              </p>
            )}
            <datalist id="tag-suggestions">
              {allTags
                .filter((tag) => !tags.some((onNote) => onNote.id === tag.id))
                .map((tag) => (
                  <option key={tag.id} value={tag.name} />
                ))}
            </datalist>
          </div>
        ) : (
          <p className="muted">Save the note first, then add tags from this page.</p>
        )}

        <label>Content</label>
        <RichTextEditor
          key={`${id || 'new'}-${editorVersion}`}
          noteId={isEditing ? noteId : null}
          initialContent={content}
          onCreateTask={isEditing ? handleCreateTaskFromEditor : null}
          collab={{ enabled: liveCollab && isEditing, noteId, socket, user }}
          onChange={(html) => {
            contentRef.current = html;
            setContent(html);
            markDirty();
          }}
        />

        <div className="editor-actions editor-actions--sticky">
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save note'}
          </button>
          <button type="button" className="ghost" onClick={handleCancel}>
            Cancel
          </button>
        </div>
      </form>

      {isEditing && !isLocked && <NoteAttachments noteId={noteId} />}

      {showAiPanel && (
        <section className="card ai-panel" aria-label="AI suggestions">
          <div className="ai-panel-header">
            <p className="eyebrow">AI suggestions</p>
            <button
              type="button"
              className="btn btn--ghost ai-writing-open"
              onClick={() => setWritingOpen(true)}
              disabled={isLocked}
            >
              <SparklesIcon size={15} />
              <span>Writing tools</span>
            </button>
            <button
              type="button"
              className="btn btn--ghost ai-writing-open"
              onClick={handleRelatedNotes}
              disabled={isLocked || relatedBusy}
            >
              <span>{relatedBusy ? 'Finding…' : 'Related notes'}</span>
            </button>
            {aiStatus === 'pending' && (
              <span className="ai-analyzing" role="status">
                Analyzing…
              </span>
            )}
          </div>

          {aiStatus === 'disabled' && (
            <p className="muted">
              No suggestions yet for this note. Generate them once it has more than 30
              characters of text.
            </p>
          )}

          {aiStatus === 'failed' && (
            <p className="muted">No suggestions could be generated for this note.</p>
          )}

          {aiStatus === 'done' && !aiHasSuggestions && (
            <p className="muted">
              Nothing to suggest yet. Notes under 30 characters are skipped.
            </p>
          )}

          {aiSuggestions?.title && (
            <p className="ai-suggested-title">
              Suggested title: <strong>{aiSuggestions.title}</strong>{' '}
              <button type="button" className="btn btn-ghost" onClick={applySuggestedTitle}>
                Use this title
              </button>
            </p>
          )}

          {aiSuggestions?.tags?.length > 0 && (
            <ul className="chip-list" aria-label="Suggested tags">
              {aiSuggestions.tags.map((tag) => (
                <li className="chip" key={tag}>
                  {tag}
                </li>
              ))}
            </ul>
          )}

          {aiSuggestions?.folder && (
            <p className="muted">
              Suggested folder: <strong>{aiSuggestions.folder}</strong>
            </p>
          )}

          {aiStatus !== 'pending' && (
            <div className="ai-actions">
              {(aiSuggestions?.tags?.length > 0 || aiSuggestions?.folder) && (
                <button type="button" onClick={handleAcceptAi} disabled={aiBusy}>
                  Accept suggestions
                </button>
              )}
              {aiHasSuggestions && (
                <button
                  type="button"
                  className="ghost"
                  onClick={handleDismissAi}
                  disabled={aiBusy}
                >
                  Dismiss
                </button>
              )}
              <button
                type="button"
                className="ghost"
                onClick={handleRefreshAi}
                disabled={aiBusy}
              >
                {aiHasSuggestions ? 'Suggest again' : 'Generate suggestions'}
              </button>
            </div>
          )}
          {relatedNotes && (
          <div className="ai-related-notes">
            <p className="eyebrow">Related notes</p>
            {relatedNotes.length === 0 ? (
              <p className="muted">No closely related notes found yet.</p>
            ) : (
              <ul className="ai-list">
                {relatedNotes.map((item) => (
                  <li className="ai-list-item" key={item.noteId}>
                    <button
                      type="button"
                      className="admin-link-button"
                      onClick={() => navigate(`/notes/${item.noteId}`)}
                    >
                      <strong>{item.title || `Note #${item.noteId}`}</strong>
                    </button>
                    <p>{item.snippet}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
      )}

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        message="Your unsaved edits will be lost."
        confirmLabel="Discard"
        onConfirm={() => {
          clearDraft(isEditing ? noteId : null);
          setDraftInfo(null);
          navigate('/');
        }}
        onCancel={() => setConfirmDiscard(false)}
      />

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {isEditing && (
        <ShareDialog
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          resourceType="note"
          resourceId={Number(noteId)}
        />
      )}
      {isEditing && (
        <CollabDialog
          open={collabOpen}
          onClose={() => setCollabOpen(false)}
          noteId={noteId}
          onRestored={(restored) => {
            if (restored) {
              setTitle(restored.title || '');
              setContent(restored.content || '');
              setEditorVersion((version) => version + 1);
            }
            setCollabOpen(false);
          }}
        />
      )}

      <Modal
        open={writingOpen}
        titleId="editor-writing-title"
        onClose={() => setWritingOpen(false)}
        initialFocusSelector="#ai-writing-text"
        className="ai-writing-modal"
      >
        <div className="modal-header">
          <h2 id="editor-writing-title">
            <SparklesIcon size={20} /> Writing assistant
          </h2>
          <button
            type="button"
            className="modal-close"
            onClick={() => setWritingOpen(false)}
            aria-label="Close writing assistant"
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <p className="muted">
          Use AI on the current note text. You will see a diff preview and nothing changes until you press “Apply to note”.
        </p>
        <WritingAssistantPanel
          initialText={plainText}
          onApply={applyWritingSuggestion}
          applyLabel="Apply to note"
        />
      </Modal>

      {!isEditing && templatePickerOpen && (
        <TemplatePickerDialog
          open={templatePickerOpen}
          onClose={() => setTemplatePickerOpen(false)}
          onApply={handleApplyTemplate}
        />
      )}

      {isEditing && saveTemplateOpen && (
        <SaveTemplateDialog
          open={saveTemplateOpen}
          title={title}
          content={content}
          onClose={() => setSaveTemplateOpen(false)}
        />
      )}

      {isEditing && lockDialogOpen && (
        <LockNoteDialog
          open={lockDialogOpen}
          noteId={noteId}
          onClose={() => setLockDialogOpen(false)}
          onLocked={handleLocked}
        />
      )}

      {isEditing && historyOpen && (
        <NoteHistoryDialog
          open={historyOpen}
          noteId={noteId}
          onClose={() => setHistoryOpen(false)}
          onRestored={handleVersionRestored}
        />
      )}

      <Modal
        open={exportOpen}
        titleId="export-note-title"
        onClose={() => setExportOpen(false)}
        initialFocusSelector=".modal-close"
        className="export-note-modal"
      >
        <div className="modal-header">
          <h2 id="export-note-title">
            <DownloadIcon size={20} /> Export note
          </h2>
          <button
            type="button"
            className="modal-close"
            aria-label="Close export"
            onClick={() => setExportOpen(false)}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <p className="muted">Download this note in a portable format, or print / save as PDF.</p>
        <div className="export-options">
          <button type="button" className="export-option" onClick={() => handleExport('md')}>
            <strong>Markdown</strong>
            <span className="muted">.md: portable plain text with formatting</span>
          </button>
          <button type="button" className="export-option" onClick={() => handleExport('html')}>
            <strong>Standalone HTML</strong>
            <span className="muted">.html: opens in any browser</span>
          </button>
          <button type="button" className="export-option" onClick={() => handleExport('txt')}>
            <strong>Plain text</strong>
            <span className="muted">.txt: text only, no formatting</span>
          </button>
          {isEditing && (
            <button
              type="button"
              className="export-option"
              disabled={exportBusy}
              onClick={() => handleExport('docx')}
            >
              <strong>Word document</strong>
              <span className="muted">.docx: opens in Word or Google Docs</span>
            </button>
          )}
          <button type="button" className="export-option" onClick={() => handleExport('print')}>
            <strong>Print / Save as PDF</strong>
            <span className="muted">Opens the browser print dialog</span>
          </button>
        </div>
      </Modal>
    </main>
  );
}

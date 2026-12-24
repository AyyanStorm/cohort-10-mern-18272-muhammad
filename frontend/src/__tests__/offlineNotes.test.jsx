import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import apiClient from '../api/client.js';
import { createNote, getNote, listNotes, updateNote } from '../api/notes.js';
import OfflineStatus from '../components/OfflineStatus.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  cacheLocalNote,
  cacheNoteFromServer,
  cacheUser,
  clearOfflineData,
  getCachedNote,
  getConflicts,
  getPending,
  localNoteId,
  queueUpdate,
} from '../utils/offlineStore.js';
import { resolveConflict, syncPending } from '../utils/offlineSync.js';

jest.mock('../api/client.js', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

jest.mock('../context/AuthContext.jsx', () => {
  const useAuthMock = jest.fn();
  return { useAuth: useAuthMock, useOptionalAuth: () => useAuthMock() };
});

jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));

const USER_ID = 77;
const SERVER_NOTE = {
  id: 5,
  title: 'Offline note',
  content: '<p>Server copy</p>',
  folder: 'Work',
  updated_at: '2026-12-24T08:00:00.000Z',
  created_at: '2026-12-24T07:00:00.000Z',
  pinned: false,
  favorite: false,
};

function networkError() {
  const error = new Error('Network Error');
  error.code = 'ERR_NETWORK';
  return error;
}

function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, value });
}

describe('Offline note cache and sync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearOfflineData();
    setOnline(false);
    cacheUser({ id: USER_ID, name: 'Offline User', email: 'offline@example.com' });
  });

  it('reads cached notes and saves offline edits when the network is unavailable', async () => {
    cacheNoteFromServer(USER_ID, SERVER_NOTE);
    apiClient.get.mockRejectedValue(networkError());

    const list = await listNotes({ search: 'offline', sort: 'updated' });
    expect(list.notes).toHaveLength(1);
    expect(list.notes[0].title).toBe('Offline note');
    expect(list.hasMore).toBe(false);

    const note = await getNote(5);
    expect(note.content).toBe('<p>Server copy</p>');

    const updated = await updateNote(5, { content: '<p>Local edit</p>' });
    expect(updated._offline).toBe(true);
    expect(updated.content).toBe('<p>Local edit</p>');

    let pending = getPending(USER_ID);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ type: 'update', noteId: '5', baseUpdatedAt: SERVER_NOTE.updated_at });

    // A second edit merges into the same queued operation and keeps the
    // original server timestamp as the conflict base.
    await updateNote(5, { content: '<p>Second edit</p>' });
    pending = getPending(USER_ID);
    expect(pending).toHaveLength(1);
    expect(pending[0].payload.content).toBe('<p>Second edit</p>');
    expect(pending[0].baseUpdatedAt).toBe(SERVER_NOTE.updated_at);
    expect(getCachedNote(USER_ID, 5).content).toBe('<p>Second edit</p>');
  });

  it('creates a temporary local note offline and keeps it in searches', async () => {
    apiClient.post.mockRejectedValue(networkError());
    const local = await createNote({ title: 'Offline idea', content: '<p>Draft</p>' });
    expect(String(local.id)).toMatch(/^local-/);
    expect(local._offline).toBe(true);
    expect(getPending(USER_ID)[0].type).toBe('create');

    const list = await listNotes({ search: 'offline idea' });
    expect(list.notes[0].id).toBe(local.id);
  });

  it('syncs queued updates with expectedUpdatedAt and clears the queue', async () => {
    setOnline(true);
    cacheNoteFromServer(USER_ID, SERVER_NOTE);
    cacheLocalNote(USER_ID, { ...SERVER_NOTE, content: '<p>Local edit</p>', _offline: true });
    queueUpdate(USER_ID, 5, { content: '<p>Local edit</p>' }, SERVER_NOTE.updated_at);
    const serverUpdated = { ...SERVER_NOTE, content: '<p>Local edit</p>', updated_at: '2026-12-24T08:05:00.000Z' };
    apiClient.put.mockResolvedValue({ data: { data: { note: serverUpdated } } });

    const summary = await syncPending(USER_ID);
    expect(summary.synced).toBe(1);
    expect(summary.conflicts).toBe(0);
    expect(apiClient.put).toHaveBeenCalledWith('/notes/5', {
      content: '<p>Local edit</p>',
      expectedUpdatedAt: SERVER_NOTE.updated_at,
    });
    expect(getPending(USER_ID)).toHaveLength(0);
    const cached = getCachedNote(USER_ID, 5);
    expect(cached._offline).toBe(false);
    expect(cached.updated_at).toBe('2026-12-24T08:05:00.000Z');
  });

  it('turns a 409 NOTE_CONFLICT into a conflict and resolves it by keeping the server copy', async () => {
    setOnline(true);
    cacheNoteFromServer(USER_ID, SERVER_NOTE);
    cacheLocalNote(USER_ID, { ...SERVER_NOTE, content: '<p>Local edit</p>', _offline: true });
    queueUpdate(USER_ID, 5, { content: '<p>Local edit</p>' }, SERVER_NOTE.updated_at);
    const newerServer = { ...SERVER_NOTE, title: 'Changed elsewhere', content: '<p>Other device</p>', updated_at: '2026-12-24T09:00:00.000Z' };
    apiClient.put.mockRejectedValue({
      response: {
        status: 409,
        data: { error: { code: 'NOTE_CONFLICT', details: { current: newerServer } } },
      },
    });

    const summary = await syncPending(USER_ID);
    expect(summary.conflicts).toBe(1);
    expect(getPending(USER_ID)).toHaveLength(0);
    const conflicts = getConflicts(USER_ID);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].local.content).toBe('<p>Local edit</p>');
    expect(conflicts[0].server.content).toBe('<p>Other device</p>');

    await resolveConflict(conflicts[0].id, 'server', USER_ID);
    expect(getConflicts(USER_ID)).toHaveLength(0);
    expect(getCachedNote(USER_ID, 5).content).toBe('<p>Other device</p>');
    expect(getCachedNote(USER_ID, 5).title).toBe('Changed elsewhere');
  });

  it('resolves a conflict by keeping the local copy with the latest server timestamp', async () => {
    setOnline(true);
    cacheNoteFromServer(USER_ID, SERVER_NOTE);
    queueUpdate(USER_ID, 5, { content: '<p>Mine</p>' }, '2026-12-24T07:30:00.000Z');
    const newerServer = { ...SERVER_NOTE, content: '<p>Theirs</p>', updated_at: '2026-12-24T09:00:00.000Z' };
    apiClient.put
      .mockRejectedValueOnce({ response: { status: 409, data: { error: { code: 'NOTE_CONFLICT', details: { current: newerServer } } } } })
      .mockResolvedValueOnce({ data: { data: { note: { ...newerServer, content: '<p>Mine</p>', updated_at: '2026-12-24T09:01:00.000Z' } } } });

    await syncPending(USER_ID);
    const conflict = getConflicts(USER_ID)[0];
    await resolveConflict(conflict.id, 'local', USER_ID);
    expect(apiClient.put).toHaveBeenLastCalledWith('/notes/5', {
      content: '<p>Mine</p>',
      expectedUpdatedAt: newerServer.updated_at,
    });
    expect(getConflicts(USER_ID)).toHaveLength(0);
    expect(getCachedNote(USER_ID, 5).content).toBe('<p>Mine</p>');
  });

  it('resolves a conflict by keeping both copies as a new note', async () => {
    setOnline(true);
    cacheNoteFromServer(USER_ID, SERVER_NOTE);
    queueUpdate(USER_ID, 5, { title: 'Mine title', content: '<p>Mine</p>' }, SERVER_NOTE.updated_at);
    apiClient.put.mockRejectedValueOnce({
      response: { status: 409, data: { error: { code: 'NOTE_CONFLICT', details: { current: SERVER_NOTE } } } },
    });
    apiClient.post.mockResolvedValueOnce({
      data: { data: { note: { id: 9, title: 'Mine title (offline copy)', content: '<p>Mine</p>', updated_at: '2026-12-24T09:10:00.000Z' } } },
    });
    await syncPending(USER_ID);
    const conflict = getConflicts(USER_ID)[0];
    const result = await resolveConflict(conflict.id, 'both', USER_ID);
    expect(result.strategy).toBe('both');
    expect(apiClient.post).toHaveBeenCalledWith('/notes', expect.objectContaining({ title: 'Mine title (offline copy)' }));
    expect(getConflicts(USER_ID)).toHaveLength(0);
    expect(getCachedNote(USER_ID, 9)).toBeTruthy();
  });

  it('syncs an offline-created note and replaces its temporary id', async () => {
    setOnline(true);
    const localId = localNoteId();
    cacheLocalNote(USER_ID, { id: localId, title: 'New offline', content: '<p>x</p>', updated_at: '2026-12-24T08:00:00.000Z' }, { keepServerBase: false });
    apiClient.post.mockResolvedValue({ data: { data: { note: { id: 21, title: 'New offline', content: '<p>x</p>', updated_at: '2026-12-24T08:01:00.000Z' } } } });
    const { queueCreate } = require('../utils/offlineStore.js');
    queueCreate(USER_ID, { id: localId }, { title: 'New offline', content: '<p>x</p>' });

    const summary = await syncPending(USER_ID);
    expect(summary.synced).toBe(1);
    expect(getPending(USER_ID)).toHaveLength(0);
    expect(getCachedNote(USER_ID, localId)).toBeNull();
    expect(getCachedNote(USER_ID, 21).title).toBe('New offline');
  });
});

describe('Offline status banner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearOfflineData();
    cacheUser({ id: USER_ID, name: 'Offline User' });
    useAuth.mockReturnValue({ user: { id: USER_ID, name: 'Offline User' } });
  });

  it('shows an offline pill when the browser reports offline', async () => {
    setOnline(false);
    render(<OfflineStatus />);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(await screen.findByText(/Offline · showing saved notes/)).toBeInTheDocument();
  });

  it('shows conflict count and opens the resolution dialog', async () => {
    setOnline(true);
    cacheNoteFromServer(USER_ID, SERVER_NOTE);
    const { addConflict } = require('../utils/offlineStore.js');
    addConflict(USER_ID, {
      id: 'conflict-1',
      type: 'update',
      noteId: 5,
      local: { title: 'Offline note', content: '<p>Mine</p>' },
      localPayload: { content: '<p>Mine</p>' },
      server: SERVER_NOTE,
    });
    const user = userEvent.setup();
    render(<OfflineStatus />);
    const button = await screen.findByRole('button', { name: 'Resolve 1' });
    expect(screen.getByText(/need.*review/)).toBeInTheDocument();
    await user.click(button);
    expect(await screen.findByText('Your offline copy')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Server copy' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep both' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep mine' })).toBeInTheDocument();
    await waitFor(() => expect(getConflicts(USER_ID)).toHaveLength(1));
  });
});

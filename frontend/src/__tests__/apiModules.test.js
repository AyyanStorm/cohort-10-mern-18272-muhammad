import { apiClient } from '../api/client.js';
import { loginRequest, logoutRequest, signupRequest } from '../api/auth.js';
import { listNotes, createNote, getNote, updateNote, deleteNote, exportNotes, importNotes } from '../api/notes.js';
import { fetchMe } from '../api/users.js';

jest.mock('../api/client.js', () => {
  const client = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  };
  return { __esModule: true, apiClient: client, default: client };
});

describe('API modules', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    apiClient.get.mockResolvedValue({ data: { data: {} }, headers: {} });
    apiClient.post.mockResolvedValue({ data: { data: {} }, headers: {} });
    apiClient.put.mockResolvedValue({ data: { data: {} } });
    apiClient.delete.mockResolvedValue({ data: { success: true } });
  });

  it('posts credentials for login, signup and logout', async () => {
    await loginRequest({ email: 'a@b.c', password: 'secret123' });
    expect(apiClient.post).toHaveBeenCalledWith('/auth/login', { email: 'a@b.c', password: 'secret123' });

    await signupRequest({ name: 'Ada', email: 'a@b.c', password: 'secret123' });
    expect(apiClient.post).toHaveBeenCalledWith('/auth/signup', {
      name: 'Ada',
      email: 'a@b.c',
      password: 'secret123',
    });

    await logoutRequest();
    expect(apiClient.post).toHaveBeenCalledWith('/auth/logout', {}, { withCredentials: true });
  });

  it('returns the current user payload', async () => {
    apiClient.get.mockResolvedValue({ data: { data: { user: { id: 1 } } } });
    const user = await fetchMe();
    expect(apiClient.get).toHaveBeenCalledWith('/users/me');
    expect(user).toEqual({ id: 1 });
  });

  it('lists notes with params', async () => {
    apiClient.get.mockResolvedValue({ data: { data: { notes: [], pagination: {} } } });
    await listNotes({ search: 'x', sort: 'title' });
    expect(apiClient.get).toHaveBeenCalledWith('/notes', { params: { search: 'x', sort: 'title' } });
  });

  it('creates, reads, updates and deletes notes', async () => {
    apiClient.post.mockResolvedValue({ data: { data: { note: { id: 3 } } } });
    const created = await createNote({ title: 'T' });
    expect(apiClient.post).toHaveBeenCalledWith('/notes', { title: 'T' });
    expect(created).toEqual({ id: 3 });

    apiClient.get.mockResolvedValue({ data: { data: { note: { id: 3 } } } });
    const fetched = await getNote(3);
    expect(apiClient.get).toHaveBeenCalledWith('/notes/3');
    expect(fetched).toEqual({ id: 3 });

    await updateNote(3, { title: 'U' });
    expect(apiClient.put).toHaveBeenCalledWith('/notes/3', { title: 'U' });

    await deleteNote(3);
    expect(apiClient.delete).toHaveBeenCalledWith('/notes/3');
  });

  it('downloads exports and uploads imports', async () => {
    const blob = new Blob(['{}'], { type: 'application/json' });
    apiClient.get.mockResolvedValue({
      data: blob,
      headers: { 'content-disposition': 'attachment; filename="notes-export-2026-01-01.json"' },
    });
    const result = await exportNotes();
    expect(apiClient.get).toHaveBeenCalledWith('/notes/export', { responseType: 'blob' });
    expect(result).toEqual({ blob, filename: 'notes-export-2026-01-01.json' });

    apiClient.post.mockResolvedValue({ data: { data: { imported: 1, skipped: 0 } } });
    const file = new File(['{}'], 'notes.json', { type: 'application/json' });
    const summary = await importNotes(file);
    expect(apiClient.post).toHaveBeenCalledWith('/notes/import', expect.any(FormData), {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    expect(summary).toEqual({ imported: 1, skipped: 0 });
  });

  it('falls back to a default export filename', async () => {
    apiClient.get.mockResolvedValue({ data: new Blob(['{}']), headers: {} });
    const result = await exportNotes();
    expect(result.filename).toBe('notes-export.json');
  });
});

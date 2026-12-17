import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import toast from 'react-hot-toast';
import { exportNotes, importNotes } from '../api/notes.js';
import { useAuth } from '../context/AuthContext.jsx';
import Profile from '../pages/Profile.jsx';

jest.mock('../context/AuthContext.jsx', () => ({ useAuth: jest.fn() }));
jest.mock('../api/notes.js', () => ({
  exportNotes: jest.fn(),
  importNotes: jest.fn(),
}));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));

const USER = {
  id: 1,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  created_at: '2026-01-02T10:00:00.000Z',
};

function renderProfile() {
  return render(
    <MemoryRouter initialEntries={['/profile']}>
      <Profile />
    </MemoryRouter>,
  );
}

describe('Profile export & import', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.removeItem('theme');
    document.documentElement.removeAttribute('data-theme');
    useAuth.mockReturnValue({
      user: USER,
      updatePreferences: jest.fn().mockResolvedValue(USER),
      updateProfile: jest.fn().mockResolvedValue(USER),
    });
  });

  it('shows the export and import section on the profile page', () => {
    renderProfile();

    expect(screen.getByRole('heading', { name: 'Export & import' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import' })).toBeInTheDocument();
  });

  it('exports notes through the API and triggers a download', async () => {
    exportNotes.mockResolvedValue({ blob: new Blob(['{}']), filename: 'notes-export.json' });
    const createObjectURL = jest.fn(() => 'blob:mock');
    const revokeObjectURL = jest.fn();
    global.URL.createObjectURL = createObjectURL;
    global.URL.revokeObjectURL = revokeObjectURL;
    const user = userEvent.setup();

    renderProfile();
    await user.click(screen.getByRole('button', { name: 'Export' }));

    expect(exportNotes).toHaveBeenCalled();
    expect(createObjectURL).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock');
    expect(toast.success).toHaveBeenCalledWith('Notes exported');
  });

  it('disables the export button and shows "Preparing your export…" until the file is ready', async () => {
    let resolveExport;
    exportNotes.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveExport = resolve;
        }),
    );
    global.URL.createObjectURL = jest.fn(() => 'blob:mock');
    global.URL.revokeObjectURL = jest.fn();
    const user = userEvent.setup();

    renderProfile();
    await user.click(screen.getByRole('button', { name: 'Export' }));

    const busy = screen.getByRole('button', { name: 'Preparing your export…' });
    expect(busy).toBeDisabled();
    expect(exportNotes).toHaveBeenCalledTimes(1);
    // A second click while the export is being prepared must not start another request.
    await user.click(busy);
    expect(exportNotes).toHaveBeenCalledTimes(1);

    resolveExport({ blob: new Blob(['{}']), filename: 'notes-export.json' });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled());
    expect(screen.queryByRole('button', { name: 'Preparing your export…' })).not.toBeInTheDocument();
  });

  it('imports a file from the profile section and reports the summary', async () => {
    importNotes.mockResolvedValue({ imported: 2, skipped: 1, errors: [] });
    const user = userEvent.setup();
    const file = new File(['{"notes":[]}'], 'notes.json', { type: 'application/json' });

    renderProfile();
    await user.upload(screen.getByLabelText('Import notes file'), file);

    await waitFor(() => expect(importNotes).toHaveBeenCalledWith(file));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Imported 2, skipped 1'));
  });
});

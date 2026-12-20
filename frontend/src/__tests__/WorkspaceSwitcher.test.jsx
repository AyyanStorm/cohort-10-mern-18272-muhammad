import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import apiClient from '../api/client.js';
import {
  createWorkspace,
  deleteWorkspace,
  listWorkspaces,
  updateWorkspace,
} from '../api/workspaces.js';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import { WorkspaceProvider } from '../context/WorkspaceContext.jsx';

jest.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: { id: 7, name: 'Tester' }, loading: false }),
}));

jest.mock('../api/workspaces.js', () => ({
  listWorkspaces: jest.fn(),
  createWorkspace: jest.fn(),
  updateWorkspace: jest.fn(),
  deleteWorkspace: jest.fn(),
}));

jest.mock('react-hot-toast', () => {
  const toast = jest.fn();
  toast.success = jest.fn();
  toast.error = jest.fn();
  return { __esModule: true, default: toast };
});

let workspaceList;

function renderSwitcher() {
  return render(
    <WorkspaceProvider>
      <WorkspaceSwitcher />
    </WorkspaceProvider>,
  );
}

describe('WorkspaceSwitcher', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    delete apiClient.defaults.headers.common['X-Workspace-Id'];
    workspaceList = [
      { id: 1, name: 'Personal', type: 'personal', isDefault: true, role: 'owner' },
      { id: 2, name: 'Studio', type: 'professional', isDefault: false, role: 'owner' },
    ];
    listWorkspaces.mockImplementation(async () => ({
      workspaces: workspaceList,
      defaultWorkspaceId: 1,
    }));
    createWorkspace.mockImplementation(async ({ name, type }) => {
      const workspace = {
        id: 3,
        name,
        type,
        isDefault: false,
        role: 'owner',
      };
      workspaceList = [...workspaceList, workspace];
      return workspace;
    });
    updateWorkspace.mockImplementation(async (id, patch) => {
      const current = workspaceList.find((item) => item.id === id);
      const updated = { ...current, ...patch };
      workspaceList = workspaceList.map((item) => (item.id === id ? updated : item));
      return updated;
    });
    deleteWorkspace.mockImplementation(async (id) => {
      workspaceList = workspaceList.filter((item) => item.id !== id);
    });
  });

  it('loads the default workspace, switches workspaces and persists the active id', async () => {
    const user = userEvent.setup();
    renderSwitcher();

    const trigger = await screen.findByRole('button', {
      name: /Workspace: Personal\. Switch workspace/,
    });
    expect(apiClient.defaults.headers.common['X-Workspace-Id']).toBe('1');
    expect(window.localStorage.getItem('memospace.workspaceId')).toBe('1');

    await user.click(trigger);
    expect(screen.getByRole('menu', { name: 'Switch workspace' })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: /Studio/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: /Personal/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await user.click(screen.getByRole('menuitemradio', { name: /Studio/ }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Workspace: Studio\. Switch workspace/ }),
      ).toBeInTheDocument(),
    );
    expect(apiClient.defaults.headers.common['X-Workspace-Id']).toBe('2');
    expect(window.localStorage.getItem('memospace.workspaceId')).toBe('2');
  });

  it('creates a professional workspace and switches to it', async () => {
    const user = userEvent.setup();
    renderSwitcher();

    await user.click(
      await screen.findByRole('button', { name: /Workspace: Personal\. Switch workspace/ }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'New workspace' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Workspace name'), 'Client Work');
    await user.click(screen.getByRole('button', { name: /Professional/ }));
    await user.click(screen.getByRole('button', { name: 'Create workspace' }));

    await waitFor(() => expect(createWorkspace).toHaveBeenCalledWith({
      name: 'Client Work',
      type: 'professional',
    }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Workspace: Client Work\. Switch workspace/ }),
      ).toBeInTheDocument(),
    );
    expect(apiClient.defaults.headers.common['X-Workspace-Id']).toBe('3');
  });

  it('renames the active workspace and deletes a non-default workspace', async () => {
    const user = userEvent.setup();
    renderSwitcher();

    await user.click(
      await screen.findByRole('button', { name: /Workspace: Personal\. Switch workspace/ }),
    );
    await user.click(screen.getByRole('menuitemradio', { name: /Studio/ }));
    await screen.findByRole('button', { name: /Workspace: Studio\. Switch workspace/ });

    await user.click(
      screen.getByRole('button', { name: /Workspace: Studio\. Switch workspace/ }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Workspace settings' }));
    const nameInput = screen.getByLabelText('Workspace name');
    expect(nameInput).toHaveValue('Studio');
    await user.clear(nameInput);
    await user.type(nameInput, 'Studio North');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(updateWorkspace).toHaveBeenCalledWith(2, {
        name: 'Studio North',
        type: 'professional',
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Workspace: Studio North\. Switch workspace/ }),
      ).toBeInTheDocument(),
    );

    await user.click(
      screen.getByRole('button', { name: /Workspace: Studio North\. Switch workspace/ }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Workspace settings' }));
    await user.click(screen.getByRole('button', { name: 'Delete workspace' }));
    expect(screen.getByText(/Delete “Studio North”/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete workspace' }));

    await waitFor(() => expect(deleteWorkspace).toHaveBeenCalledWith(2));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Workspace: Personal\. Switch workspace/ }),
      ).toBeInTheDocument(),
    );
    expect(apiClient.defaults.headers.common['X-Workspace-Id']).toBe('1');
  });

  it('does not offer deletion for the default workspace', async () => {
    const user = userEvent.setup();
    renderSwitcher();

    await user.click(
      await screen.findByRole('button', { name: /Workspace: Personal\. Switch workspace/ }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Workspace settings' }));
    expect(screen.getByRole('heading', { name: 'Edit workspace' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete workspace' })).not.toBeInTheDocument();
  });
});

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import toast from 'react-hot-toast';
import * as databaseApi from '../api/databases.js';
import Databases from '../pages/Databases.jsx';

jest.mock('../api/databases.js', () => ({
  listDatabases: jest.fn(),
  createDatabase: jest.fn(),
  deleteDatabase: jest.fn(),
  getDatabase: jest.fn(),
  createDatabaseProperty: jest.fn(),
  deleteDatabaseProperty: jest.fn(),
  getDatabaseRows: jest.fn(),
  createDatabaseRow: jest.fn(),
  updateDatabaseRow: jest.fn(),
  deleteDatabaseRow: jest.fn(),
  listDatabaseViews: jest.fn(),
  createDatabaseView: jest.fn(),
  updateDatabaseView: jest.fn(),
  deleteDatabaseView: jest.fn(),
  exportDatabaseFile: jest.fn(),
  importDatabaseFile: jest.fn(),
}));

jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));

const PROPERTIES = [
  { id: 1, name: 'Name', type: 'text', position: 0, config: {} },
  { id: 2, name: 'Stage', type: 'status', position: 1, config: { options: ['Lead', 'Customer'] } },
];
const ROWS = [
  { id: 10, values: { 1: 'Alice', 2: 'Lead' } },
  { id: 11, values: { 1: 'Bob', 2: 'Customer' } },
];
const DATABASE = {
  id: 1,
  name: 'Leads',
  description: 'People we are talking to',
  defaultView: 'table',
  viewConfig: {},
  propertyCount: 2,
  rowCount: 2,
};

function primeApi(overrides = {}) {
  databaseApi.listDatabases.mockResolvedValue({
    databases: [DATABASE],
    templates: [{ id: 'blank', name: 'Blank database' }, { id: 'crm', name: 'Contact list' }],
  });
  databaseApi.getDatabase.mockResolvedValue({
    database: DATABASE,
    properties: PROPERTIES,
    views: [],
  });
  databaseApi.getDatabaseRows.mockResolvedValue({
    rows: ROWS,
    total: 2,
    groups: null,
    properties: PROPERTIES,
  });
  databaseApi.createDatabase.mockResolvedValue({ database: { ...DATABASE, id: 2, name: 'Reading list' } });
  databaseApi.createDatabaseRow.mockResolvedValue({ id: 12, values: { 1: 'Cara', 2: 'Lead' } });
  databaseApi.updateDatabaseRow.mockResolvedValue({ id: 10, values: { 1: 'Alice', 2: 'Customer' } });
  databaseApi.deleteDatabaseRow.mockResolvedValue({ deleted: true });
  databaseApi.createDatabaseProperty.mockResolvedValue({ id: 3, name: 'Notes', type: 'text', config: {} });
  databaseApi.deleteDatabaseProperty.mockResolvedValue({ deleted: true });
  databaseApi.createDatabaseView.mockResolvedValue({ id: 4, name: 'Leads board', type: 'board', config: {} });
  databaseApi.deleteDatabaseView.mockResolvedValue({ deleted: true });
  databaseApi.exportDatabaseFile.mockResolvedValue({ blob: new Blob(['Name,Stage\n']), filename: 'leads.csv' });
  databaseApi.importDatabaseFile.mockResolvedValue({ imported: 2, skipped: 1, createdProperties: ['Owner'], errors: [{ row: 3, message: 'Invalid number' }] });
  return { ...databaseApi, ...overrides };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/databases']}>
      <Databases />
    </MemoryRouter>,
  );
}

describe('Custom databases page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    primeApi();
  });

  it('lists databases from templates and renders rows in a table', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Leads' })).toBeInTheDocument();
    expect(screen.getByText('People we are talking to')).toBeInTheDocument();
    expect(await screen.findByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Contact list' })).toBeInTheDocument();

    await waitFor(() => expect(databaseApi.getDatabaseRows).toHaveBeenCalledWith(1, expect.objectContaining({ direction: 'asc' })));
  });

  it('creates a new database from the sidebar form', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Leads' });

    await user.type(screen.getByLabelText('New database'), 'Reading list');
    await user.selectOptions(screen.getByLabelText('Template'), 'crm');
    await user.click(screen.getByRole('button', { name: /Create database/i }));

    await waitFor(() => expect(databaseApi.createDatabase).toHaveBeenCalledWith({ name: 'Reading list', template: 'crm' }));
    expect(toast.success).toHaveBeenCalledWith('Database created');
  });

  it('adds a row through the row modal', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Alice');

    await user.click(screen.getByRole('button', { name: /New row/i }));
    await user.type(screen.getByLabelText('Name'), 'Cara');
    await user.selectOptions(screen.getByLabelText('Stage'), 'Lead');
    await user.click(screen.getByRole('button', { name: 'Add row' }));

    await waitFor(() => expect(databaseApi.createDatabaseRow).toHaveBeenCalledWith(1, { 1: 'Cara', 2: 'Lead' }));
    expect(toast.success).toHaveBeenCalledWith('Row added');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens the board view grouped by a status column and switches to calendar and gallery', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Alice');

    await user.click(screen.getByRole('tab', { name: 'Board' }));
    expect(await screen.findByRole('heading', { level: 3, name: /^Lead\b/ })).toBeInTheDocument();
    await waitFor(() => expect(databaseApi.getDatabaseRows).toHaveBeenCalledWith(1, expect.objectContaining({ groupBy: '2' })));
    expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: 'Gallery' }));
    expect(document.querySelector('.databases-gallery')).not.toBeNull();
    expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: 'Calendar' }));
    expect(screen.getByText(/Add a date column/)).toBeInTheDocument();
  });

  it('saves the current filters as a named view', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Alice');

    await user.type(screen.getByLabelText('New view name'), 'Leads board');
    await user.click(screen.getByRole('button', { name: 'Save view' }));

    await waitFor(() => expect(databaseApi.createDatabaseView).toHaveBeenCalledWith(1, expect.objectContaining({ name: 'Leads board', type: 'table' })));
    expect(toast.success).toHaveBeenCalledWith('View saved');
  });

  it('adds a formula column from the columns panel', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Alice');

    await user.click(screen.getByRole('button', { name: 'Columns' }));
    await user.type(screen.getByLabelText('New column name'), 'Score');
    await user.selectOptions(screen.getByLabelText('Column type'), 'formula');
    await user.type(screen.getByLabelText('Formula expression'), '1 + 1');
    await user.click(screen.getByRole('button', { name: 'Add column' }));

    await waitFor(() => expect(databaseApi.createDatabaseProperty).toHaveBeenCalledWith(1, {
      name: 'Score',
      type: 'formula',
      config: { expression: '1 + 1' },
    }));
  });

  it('exports CSV and imports a file with a result summary', async () => {
    const user = userEvent.setup();
    global.URL.createObjectURL = jest.fn(() => 'blob:mock');
    global.URL.revokeObjectURL = jest.fn();
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderPage();
    await screen.findByText('Alice');

    await user.click(screen.getByRole('button', { name: /CSV/i }));
    await waitFor(() => expect(databaseApi.exportDatabaseFile).toHaveBeenCalledWith(1, 'csv'));
    expect(toast.success).toHaveBeenCalledWith('Exported CSV');

    const file = new File(['Name,Stage\nCara,Lead\n'], 'leads.csv', { type: 'text/csv' });
    await user.upload(screen.getByLabelText('Import CSV or JSON'), file);
    await waitFor(() => expect(databaseApi.importDatabaseFile).toHaveBeenCalledWith(1, file));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('Imported 2, skipped 1')));
  });
});

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { getAiStatus, getAiUsage, rebuildAiIndex } from '../api/ai.js';
import AiStudio from '../pages/AiStudio.jsx';

jest.mock('../api/ai.js', () => ({
  getAiStatus: jest.fn(),
  getAiUsage: jest.fn(),
  rebuildAiIndex: jest.fn(),
  runWritingAssistant: jest.fn(),
  generateNoteDraft: jest.fn(),
  askNotes: jest.fn(),
  searchAiNotes: jest.fn(),
  getRelatedNotes: jest.fn(),
  getDuplicateNotes: jest.fn(),
  getOrganizeSuggestions: jest.fn(),
  extractAiTasks: jest.fn(),
  applyAiTasks: jest.fn(),
  summarizeAiMeeting: jest.fn(),
  organizeAiNotes: jest.fn(),
  summarizeAiAudio: jest.fn(),
  generateStudySet: jest.fn(),
  listStudyItems: jest.fn(),
  saveStudyItem: jest.fn(),
  deleteStudyItem: jest.fn(),
  planAiDay: jest.fn(),
  prioritizeAiTasks: jest.fn(),
  summarizeAiProject: jest.fn(),
  listAiConversations: jest.fn(),
  createAiConversation: jest.fn(),
  getAiConversation: jest.fn(),
  deleteAiConversation: jest.fn(),
  postAiChatMessage: jest.fn(),
  getAiPrivacyReport: jest.fn(),
  getAiAudit: jest.fn(),
  clearAiHistory: jest.fn(),
}));
jest.mock('../components/WorkspaceSwitcher.jsx', () => {
  function MockWorkspaceSwitcher() {
    return <div data-testid="workspace-switcher" />;
  }
  MockWorkspaceSwitcher.displayName = 'MockWorkspaceSwitcher';
  return MockWorkspaceSwitcher;
});
jest.mock('react-hot-toast', () => ({ __esModule: true, default: { success: jest.fn(), error: jest.fn() } }));

const statusFixture = {
  enabled: true,
  serverEnabled: true,
  globalEnabled: true,
  userEnabled: true,
  reason: null,
  provider: 'local',
  model: 'memospace-local-v1',
  localFallback: true,
  remoteConfigured: false,
  dailyLimit: 50,
  usedToday: 1,
  remaining: 49,
  cachedToday: 1,
  callsThisMonth: 2,
  costThisMonthUsd: 0,
  index: {
    notes: { sources: 2, chunks: 4 },
    transcripts: { sources: 0, chunks: 0 },
    documents: { sources: 1, chunks: 2 },
  },
};

describe('AI Studio overview', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getAiStatus.mockResolvedValue(statusFixture);
    getAiUsage.mockResolvedValue({
      usage: [
        {
          id: 1,
          feature: 'writing',
          provider: 'local',
          model: 'memospace-local-v1',
          totalTokens: 42,
          costUsd: 0,
          cached: false,
          status: 'ok',
          createdAt: '2026-12-21T10:00:00.000Z',
        },
      ],
      summary: { usedToday: 1, dailyLimit: 50, remaining: 49, cachedToday: 1, callsThisMonth: 2, costThisMonthUsd: 0 },
    });
    rebuildAiIndex.mockResolvedValue({
      counts: { notes: 2, transcripts: 0, documents: 1, chunks: 6, skippedLocked: 0 },
    });
  });

  it('shows provider, quota, index summary and usage ledger', async () => {
    render(
      <MemoryRouter>
        <AiStudio />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Local engine')).toBeInTheDocument();
    expect(screen.getByText('1 / 50')).toBeInTheDocument();
    expect(screen.getByText('3 sources')).toBeInTheDocument();
    expect(screen.getByText('writing')).toBeInTheDocument();
    expect(getAiStatus).toHaveBeenCalledTimes(1);
    expect(getAiUsage).toHaveBeenCalledWith(25);
  });

  it('rebuilds the local index from the overview card', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AiStudio />
      </MemoryRouter>,
    );
    const rebuild = await screen.findByRole('button', { name: 'Rebuild index' });
    await user.click(rebuild);
    await waitFor(() => expect(rebuildAiIndex).toHaveBeenCalledTimes(1));
    expect(getAiStatus).toHaveBeenCalledTimes(2);
  });
});

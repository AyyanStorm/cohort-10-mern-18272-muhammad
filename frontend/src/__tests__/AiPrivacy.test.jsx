import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { clearAiHistory, getAiAudit, getAiPrivacyReport } from '../api/ai.js';
import AiPrivacyStudio from '../components/AiPrivacyStudio.jsx';

jest.mock('../api/ai.js', () => ({
  getAiPrivacyReport: jest.fn(),
  getAiAudit: jest.fn(),
  clearAiHistory: jest.fn(),
}));

const privacy = {
  provider: { name: 'local', model: 'memospace-local-v1', remoteConfigured: false, effectiveMode: 'local' },
  guarantees: ['AI only ever reads content owned by the signed-in user.', 'Remote calls are opt-in and redacted.'],
  usage: { calls: 2, totalTokens: 120, costUsd: 0, cached: 0, cacheHitRate: 0 },
  storedData: { ai_conversations: 1, ai_messages: 2, study_items: 1, ai_cache: 0, ai_embeddings: 3 },
  limits: { dailyLimit: 50, historyRetention: 'Until deleted.' },
};

const audit = {
  windowDays: 30,
  totals: { calls: 2, totalTokens: 120, costUsd: 0, cached: 0, cacheHitRate: 0, failures: 0 },
  byFeature: [{ feature: 'writing', calls: 1, totalTokens: 60, costUsd: 0, failures: 0, cached: 0 }, { feature: 'study_generate', calls: 1, totalTokens: 60, costUsd: 0, failures: 0, cached: 0 }],
  recent: [{ id: 1, feature: 'writing', provider: 'local', model: 'memospace-local-v1', totalTokens: 60, costUsd: 0, cached: false, latencyMs: 12, status: 'ok', createdAt: '2026-12-21T10:00:00Z' }],
};

describe('AiPrivacyStudio', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getAiPrivacyReport.mockResolvedValue(privacy);
    getAiAudit.mockResolvedValue(audit);
    clearAiHistory.mockResolvedValue({ deleted: { conversations: 1, studyItems: 1, cacheEntries: 0, embeddings: 3, remainingMessages: 0 } });
    window.confirm = jest.fn(() => true);
  });

  it('shows privacy guarantees, usage and clears history only after confirmation', async () => {
    const user = userEvent.setup();
    render(<AiPrivacyStudio />);
    expect(await screen.findByText(/AI only ever reads content owned by the signed-in user/)).toBeInTheDocument();
    expect(screen.getByText('Local engine')).toBeInTheDocument();
    expect(screen.getByText('Usage by feature')).toBeInTheDocument();
    expect(screen.getAllByText('writing').length).toBeGreaterThan(0);
    expect(screen.getByText('Chat conversations')).toBeInTheDocument();
    expect(clearAiHistory).not.toHaveBeenCalled();

    window.confirm.mockReturnValueOnce(false);
    await user.click(screen.getByRole('button', { name: /delete ai history/i }));
    expect(clearAiHistory).not.toHaveBeenCalled();

    window.confirm.mockReturnValueOnce(true);
    await user.click(screen.getByRole('button', { name: /delete ai history/i }));
    await waitFor(() => expect(clearAiHistory).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(getAiPrivacyReport).toHaveBeenCalledTimes(2));
  });
});

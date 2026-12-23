import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { getAiStatus, getAiUsage, rebuildAiIndex } from '../api/ai.js';
import AiChatStudio from '../components/AiChatStudio.jsx';
import AiExtractionStudio from '../components/AiExtractionStudio.jsx';
import AiKnowledgeStudio from '../components/AiKnowledgeStudio.jsx';
import AiPrivacyStudio from '../components/AiPrivacyStudio.jsx';
import AiStudyStudio from '../components/AiStudyStudio.jsx';
import AiWritingStudio from '../components/AiWritingStudio.jsx';
import Logo from '../components/Logo.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import { FileTextIcon, SparklesIcon } from '../components/Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'writing', label: 'Writing' },
  { id: 'knowledge', label: 'Ask & search' },
  { id: 'extract', label: 'Extract & meetings' },
  { id: 'study', label: 'Study & plan' },
  { id: 'chat', label: 'Doc chat' },
  { id: 'privacy', label: 'Privacy & cost' },
];

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

export default function AiStudio() {
  const navigate = useNavigate();
  const [status, setStatus] = useState(null);
  const [usage, setUsage] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rebuilding, setRebuilding] = useState(false);
  const [tab, setTab] = useState('overview');

  const load = useCallback(async () => {
    try {
      const [statusData, usageData] = await Promise.all([getAiStatus(), getAiUsage(25)]);
      setStatus(statusData);
      setUsage(usageData.usage ?? []);
      setSummary(usageData.summary ?? null);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load AI settings'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const handleRebuild = async () => {
    setRebuilding(true);
    try {
      const data = await rebuildAiIndex();
      toast.success(`Indexed ${data.counts.chunks} chunks from ${data.counts.notes} notes`);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not rebuild the AI index'));
    } finally {
      setRebuilding(false);
    }
  };

  return (
    <main id="main-content" className="shell shell--dashboard ai-studio-shell">
      <header className="app-header ai-studio-header">
        <div className="app-header__top">
          <div className="app-header__brand">
            <button
              type="button"
              className="menu-button"
              onClick={() => navigate('/')}
              aria-label="Back to notes"
              title="Back to notes"
            >
              <FileTextIcon size={20} />
            </button>
            <Logo className="app-header__logo" size={32} onClick={() => navigate('/')} />
          </div>
          <div className="header-actions">
            <WorkspaceSwitcher variant="compact" />
          </div>
        </div>
      </header>

      <div className="ai-studio-body">
        <section className="ai-hero">
          <div>
            <p className="ai-eyebrow"><SparklesIcon size={15} /> Private AI workspace</p>
            <h1>AI Studio</h1>
            <p className="ai-hero__copy">
              Writing help, note Q&amp;A and study tools that live on your own notes. Everything runs locally
              unless a provider is configured, and every call is logged against your daily allowance.
            </p>
          </div>
          {status && (
            <div className="ai-status-pill" data-enabled={status.enabled ? 'true' : 'false'}>
              <span className="ai-status-dot" aria-hidden="true" />
              {status.enabled ? 'AI ready' : status.reason === 'AI_OPT_IN_REQUIRED' ? 'AI is turned off in your profile' : 'AI unavailable'}
            </div>
          )}
        </section>

        {loading && <p className="muted">Loading AI status…</p>}
        {error && <p role="alert" className="form-error">{error}</p>}

        {status && (
          <>
            <div className="ai-tabs" role="tablist" aria-label="AI Studio tools">
              {TABS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  className={`ai-tab${tab === item.id ? ' ai-tab--active' : ''}`}
                  onClick={() => setTab(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {tab === 'overview' && (
              <>
            {!status.userEnabled && (
              <div className="ai-notice ai-notice--warning">
                AI features are switched off for your account. Enable “AI features” in{' '}
                <button type="button" className="admin-link-button" onClick={() => navigate('/profile')}>Profile</button>{' '}
                to use them.
              </div>
            )}
            {status.userEnabled && !status.enabled && status.reason !== 'AI_QUOTA_EXCEEDED' && (
              <div className="ai-notice ai-notice--warning">
                AI is currently disabled by the server or an administrator. Your notes are unchanged.
              </div>
            )}

            <div className="ai-stat-grid">
              <article className="ai-card ai-stat">
                <span className="ai-stat__label">Provider</span>
                <strong>{status.provider === 'local' ? 'Local engine' : status.provider}</strong>
                <span className="ai-stat__hint">{status.model}</span>
                <span className="ai-stat__meta">
                  {status.localFallback ? 'Runs on this server. No external calls.' : 'Remote provider configured. PII is redacted before sending.'}
                </span>
              </article>
              <article className="ai-card ai-stat">
                <span className="ai-stat__label">Today&apos;s usage</span>
                <strong>{status.usedToday} / {status.dailyLimit}</strong>
                <div className="ai-quota-bar" aria-hidden="true">
                  <span style={{ width: `${status.dailyLimit ? Math.min(100, (status.usedToday / status.dailyLimit) * 100) : 0}%` }} />
                </div>
                <span className="ai-stat__meta">
                  {status.remaining} calls remaining · {status.cachedToday} served from cache
                </span>
              </article>
              <article className="ai-card ai-stat">
                <span className="ai-stat__label">This month</span>
                <strong>${Number(status.costThisMonthUsd ?? 0).toFixed(4)}</strong>
                <span className="ai-stat__hint">{status.callsThisMonth} AI calls logged</span>
                <span className="ai-stat__meta">Local calls are free; remote estimates use conservative list prices.</span>
              </article>
              <article className="ai-card ai-stat">
                <span className="ai-stat__label">Local index</span>
                <strong>
                  {status.index.notes.sources + status.index.transcripts.sources + status.index.documents.sources} sources
                </strong>
                <span className="ai-stat__hint">
                  {status.index.notes.chunks + status.index.transcripts.chunks + status.index.documents.chunks} chunks
                </span>
                <button type="button" className="btn btn--ghost ai-rebuild-btn" onClick={handleRebuild} disabled={rebuilding || !status.enabled}>
                  {rebuilding ? 'Rebuilding…' : 'Rebuild index'}
                </button>
              </article>
            </div>

            <section className="ai-card ai-usage-card">
              <div className="ai-section-head">
                <div>
                  <h2>Recent AI activity</h2>
                  <p className="muted">Newest first. Only your own calls are shown.</p>
                </div>
                {summary && (
                  <span className="ai-chip">{summary.callsThisMonth} calls this month</span>
                )}
              </div>
              {usage.length === 0 ? (
                <p className="muted">No AI calls yet. Your writing, study and Q&amp;A requests will appear here.</p>
              ) : (
                <div className="ai-table-wrap">
                  <table className="admin-table ai-usage-table">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Feature</th>
                        <th>Provider</th>
                        <th>Tokens</th>
                        <th>Cost</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usage.map((row) => (
                        <tr key={row.id}>
                          <td data-label="When">{formatDate(row.createdAt)}</td>
                          <td data-label="Feature">{row.feature}{row.cached ? ' (cached)' : ''}</td>
                          <td data-label="Provider">{row.provider === 'local' ? 'Local' : row.model}</td>
                          <td data-label="Tokens">{row.totalTokens}</td>
                          <td data-label="Cost">${Number(row.costUsd).toFixed(4)}</td>
                          <td data-label="Status"><span className={`ai-ledger-status ai-ledger-status--${row.status}`}>{row.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
              </>
            )}
            {tab === 'writing' && <AiWritingStudio />}
            {tab === 'knowledge' && <AiKnowledgeStudio />}
            {tab === 'extract' && <AiExtractionStudio />}
            {tab === 'study' && <AiStudyStudio />}
            {tab === 'chat' && <AiChatStudio />}
            {tab === 'privacy' && <AiPrivacyStudio />}
          </>
        )}
      </div>
    </main>
  );
}

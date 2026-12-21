import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import { clearAiHistory, getAiAudit, getAiPrivacyReport } from '../api/ai.js';
import { getErrorMessage } from '../utils/errors.js';

const STORED_LABELS = {
  ai_conversations: 'Chat conversations',
  ai_messages: 'Chat messages',
  study_items: 'Saved study items',
  ai_cache: 'Cached AI responses',
  ai_embeddings: 'Local search index chunks',
};

export default function AiPrivacyStudio() {
  const [privacy, setPrivacy] = useState(null);
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([getAiPrivacyReport(), getAiAudit({ limit: 15 })])
      .then(([privacyData, auditData]) => {
        if (!active) return;
        setPrivacy(privacyData);
        setAudit(auditData);
      })
      .catch((err) => {
        if (active) toast.error(getErrorMessage(err, 'Could not load AI privacy data'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const reload = async () => {
    const [privacyData, auditData] = await Promise.all([getAiPrivacyReport(), getAiAudit({ limit: 15 })]);
    setPrivacy(privacyData);
    setAudit(auditData);
  };

  const handleClearHistory = async () => {
    const confirmed = typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm('Delete your AI conversations, saved study items, cache and local index? Your notes are not touched.')
      : true;
    if (!confirmed) return;
    setClearing(true);
    try {
      const result = await clearAiHistory();
      toast.success(`Cleared ${result.deleted.conversations} chats and ${result.deleted.studyItems} saved study items`);
      await reload();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not clear AI history'));
    } finally {
      setClearing(false);
    }
  };

  if (loading && !privacy) {
    return <p className="ai-empty">Loading privacy and cost details…</p>;
  }
  if (!privacy || !audit) {
    return <p className="ai-empty">AI privacy details are unavailable right now.</p>;
  }

  const totals = audit.totals;
  return (
    <div className="ai-studio-tab-body">
      <section className="ai-card">
        <div className="ai-section-head">
          <div>
            <h2>Privacy &amp; cost overview</h2>
            <p className="muted">What AI reads, where it runs and what it costs. Usage is recorded without note text.</p>
          </div>
          <span className="ai-chip">{privacy.provider.effectiveMode === 'remote' ? 'Remote provider' : 'Local engine'}</span>
        </div>
        <div className="ai-stat-grid">
          <div className="ai-stat">
            <span className="ai-stat__label">AI calls</span>
            <strong>{totals.calls}</strong>
          </div>
          <div className="ai-stat">
            <span className="ai-stat__label">Tokens</span>
            <strong>{totals.totalTokens}</strong>
          </div>
          <div className="ai-stat">
            <span className="ai-stat__label">Cost (USD)</span>
            <strong>${Number(totals.costUsd ?? 0).toFixed(4)}</strong>
          </div>
          <div className="ai-stat">
            <span className="ai-stat__label">Cache hit rate</span>
            <strong>{totals.cacheHitRate ?? 0}%</strong>
          </div>
        </div>
        <p className="ai-meta-line">
          Provider: {privacy.provider.name} · model: {privacy.provider.model} · remote key configured: {privacy.provider.remoteConfigured ? 'yes' : 'no'} ·
          daily limit: {privacy.limits.dailyLimit}
        </p>
      </section>

      <section className="ai-card">
        <div className="ai-section-head">
          <h2>How your data is protected</h2>
        </div>
        <ul className="ai-list">
          {privacy.guarantees.map((item, index) => (
            <li className="ai-list-item" key={index}>{item}</li>
          ))}
        </ul>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <section className="ai-card">
          <div className="ai-section-head">
            <h2>Usage by feature</h2>
          </div>
          {audit.byFeature.length === 0 ? (
            <p className="ai-empty">No AI usage recorded yet.</p>
          ) : (
            <ul className="ai-list">
              {audit.byFeature.map((item) => (
                <li className="ai-list-item" key={item.feature}>
                  <div className="ai-actions" style={{ justifyContent: 'space-between' }}>
                    <strong>{item.feature}</strong>
                    <span className="ai-meta-line" style={{ margin: 0 }}>{item.calls} calls · {item.totalTokens} tokens</span>
                  </div>
                  <p>${Number(item.costUsd).toFixed(4)} · {item.failures} failed · {item.cached} cached</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ai-card">
          <div className="ai-section-head">
            <h2>Stored AI data</h2>
          </div>
          <ul className="ai-list">
            {Object.entries(privacy.storedData).map(([key, count]) => (
              <li className="ai-list-item" key={key}>
                <div className="ai-actions" style={{ justifyContent: 'space-between' }}>
                  <span>{STORED_LABELS[key] ?? key}</span>
                  <strong>{count}</strong>
                </div>
              </li>
            ))}
          </ul>
          <div className="ai-actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn--ghost" onClick={handleClearHistory} disabled={clearing}>
              {clearing ? 'Clearing…' : 'Delete AI history'}
            </button>
          </div>
          <p className="ai-meta-line">Deletes chats, saved study items, cache and the local search index. Your notes stay untouched.</p>
        </section>
      </div>

      <section className="ai-card">
        <div className="ai-section-head">
          <h2>Recent AI activity</h2>
          <span className="ai-chip">last {audit.windowDays} days</span>
        </div>
        {audit.recent.length === 0 ? (
          <p className="ai-empty">Nothing recorded in this window.</p>
        ) : (
          <ul className="ai-list">
            {audit.recent.map((item) => (
              <li className="ai-list-item" key={item.id}>
                <div className="ai-actions" style={{ justifyContent: 'space-between' }}>
                  <strong>{item.feature}</strong>
                  <span className="ai-meta-line" style={{ margin: 0 }}>
                    {item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}
                  </span>
                </div>
                <p>
                  {item.provider} · {item.totalTokens} tokens · ${Number(item.costUsd).toFixed(4)}
                  {item.cached ? ' · cached' : ''} · {item.latencyMs} ms · {item.status}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import {
  createInboundToken,
  createRule,
  deleteRule,
  listInboundTokens,
  listRules,
  listRuns,
  revokeInboundToken,
  updateRule,
} from '../api/automation.js';
import { getErrorMessage } from '../utils/errors.js';

const TRIGGERS = [
  { id: 'note.created', label: 'When a note is created' },
  { id: 'note.updated', label: 'When a note is updated' },
  { id: 'task.created', label: 'When a task is created' },
  { id: 'task.updated', label: 'When a task is updated' },
  { id: 'task.completed', label: 'When a task is completed' },
  { id: 'schedule', label: 'On a schedule' },
];
const ACTIONS = [
  { id: 'add_tag', label: 'Add a tag' },
  { id: 'move_to_folder', label: 'Move note to notebook' },
  { id: 'set_favorite', label: 'Mark note favorite' },
  { id: 'create_task', label: 'Create a task' },
  { id: 'create_note', label: 'Create a note' },
];

function formatWhen(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function blankAction(type = 'add_tag') {
  if (type === 'add_tag') return { type, params: { name: '' } };
  if (type === 'move_to_folder') return { type, params: { folder: '' } };
  if (type === 'set_favorite') return { type, params: { value: true } };
  if (type === 'create_task') return { type, params: { title: '', priority: 'none', dueInDays: '' } };
  return { type, params: { title: '', content: '', folder: '' } };
}

function ActionEditor({ action, index, onChange, onRemove }) {
  function updateParams(patch) {
    onChange({ ...action, params: { ...action.params, ...patch } });
  }
  return (
    <div style={{ border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <span className="muted">Then</span>
        <select
          aria-label={`Action ${index + 1} type`}
          value={action.type}
          onChange={(event) => onChange(blankAction(event.target.value))}
        >
          {ACTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <button type="button" className="btn btn--ghost" onClick={onRemove}>Remove</button>
      </div>
      {action.type === 'add_tag' ? (
        <input aria-label="Tag name" placeholder="Tag name" value={action.params.name} onChange={(event) => updateParams({ name: event.target.value })} />
      ) : null}
      {action.type === 'move_to_folder' ? (
        <input aria-label="Notebook name" placeholder="Notebook name" value={action.params.folder} onChange={(event) => updateParams({ folder: event.target.value })} />
      ) : null}
      {action.type === 'set_favorite' ? (
        <label style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <input type="checkbox" checked={action.params.value !== false} onChange={(event) => updateParams({ value: event.target.checked })} />
          Mark as favorite
        </label>
      ) : null}
      {action.type === 'create_task' ? (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <input aria-label="Task title" placeholder="Task title (supports {{note.title}})" value={action.params.title} onChange={(event) => updateParams({ title: event.target.value })} style={{ flex: '1 1 220px' }} />
          <select aria-label="Task priority" value={action.params.priority} onChange={(event) => updateParams({ priority: event.target.value })}>
            {['none', 'low', 'medium', 'high', 'urgent'].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <input aria-label="Due in days" type="number" min="0" max="365" placeholder="Due in days" value={action.params.dueInDays} onChange={(event) => updateParams({ dueInDays: event.target.value })} style={{ width: '120px' }} />
        </div>
      ) : null}
      {action.type === 'create_note' ? (
        <>
          <input aria-label="Note title" placeholder="Note title (supports {{note.title}})" value={action.params.title} onChange={(event) => updateParams({ title: event.target.value })} />
          <input aria-label="Note content" placeholder="Note content" value={action.params.content} onChange={(event) => updateParams({ content: event.target.value })} />
          <input aria-label="Note notebook" placeholder="Notebook (optional)" value={action.params.folder} onChange={(event) => updateParams({ folder: event.target.value })} />
        </>
      ) : null}
    </div>
  );
}

export default function Automations() {
  const [rules, setRules] = useState([]);
  const [runs, setRuns] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] = useState('note.created');
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [conditions, setConditions] = useState({ titleContains: '', contentContains: '' });
  const [actions, setActions] = useState([blankAction()]);
  const [newToken, setNewToken] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh() {
    const [ruleData, runData, tokenData] = await Promise.all([listRules(), listRuns(), listInboundTokens()]);
    setRules(ruleData.rules || []);
    setRuns(runData.runs || []);
    setTokens(tokenData.tokens || []);
  }

  useEffect(() => {
    let active = true;
    Promise.all([listRules(), listRuns(), listInboundTokens()])
      .then(([ruleData, runData, tokenData]) => {
        if (!active) return;
        setRules(ruleData.rules || []);
        setRuns(runData.runs || []);
        setTokens(tokenData.tokens || []);
      })
      .catch((loadError) => {
        if (active) setError(getErrorMessage(loadError, 'Could not load automations'));
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate(event) {
    event.preventDefault();
    if (!name.trim() || actions.length === 0 || busy) return;
    setBusy(true);
    try {
      const cleanConditions = {};
      if (conditions.titleContains.trim()) cleanConditions.titleContains = conditions.titleContains.trim();
      if (conditions.contentContains.trim()) cleanConditions.contentContains = conditions.contentContains.trim();
      const payload = { name: name.trim(), triggerType, conditions: cleanConditions, actions };
      if (triggerType === 'schedule') payload.triggerConfig = { intervalMinutes: Number(intervalMinutes) || 60 };
      await createRule(payload);
      setName('');
      setConditions({ titleContains: '', contentContains: '' });
      setActions([blankAction()]);
      await refresh();
      toast.success('Automation rule created');
    } catch (createError) {
      toast.error(getErrorMessage(createError, 'Could not create the rule'));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(rule) {
    if (busy) return;
    setBusy(true);
    try {
      await updateRule(rule.id, { enabled: !rule.enabled });
      await refresh();
    } catch (toggleError) {
      toast.error(getErrorMessage(toggleError, 'Could not update the rule'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id) {
    if (busy) return;
    setBusy(true);
    try {
      await deleteRule(id);
      await refresh();
    } catch (deleteError) {
      toast.error(getErrorMessage(deleteError, 'Could not delete the rule'));
    } finally {
      setBusy(false);
    }
  }

  async function handleToken() {
    if (busy) return;
    setBusy(true);
    try {
      const data = await createInboundToken({ label: 'Inbound capture' });
      setNewToken(data.token);
      await refresh();
    } catch (tokenError) {
      toast.error(getErrorMessage(tokenError, 'Could not create the inbound token'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeToken(id) {
    if (busy) return;
    setBusy(true);
    try {
      await revokeInboundToken(id);
      await refresh();
    } catch (tokenError) {
      toast.error(getErrorMessage(tokenError, 'Could not revoke the token'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page page--wide automations-page" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <header>
        <p className="eyebrow">Automations</p>
        <h1 style={{ margin: '4px 0' }}>If this, then that</h1>
        <p className="muted" style={{ margin: 0 }}>Automatically tag, file, create tasks or notes when something happens in MemoSpace.</p>
      </header>

      {error ? <p className="form-error" role="alert">{error}</p> : null}

      <div className="automations-grid">
      <section className="automations-builder" style={{ border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h2 style={{ margin: 0, fontSize: '17px' }}>New rule</h2>
        <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input aria-label="Rule name" placeholder="Rule name" value={name} onChange={(event) => setName(event.target.value)} style={{ flex: '1 1 220px' }} />
            <select aria-label="Trigger" value={triggerType} onChange={(event) => setTriggerType(event.target.value)}>
              {TRIGGERS.map((trigger) => <option key={trigger.id} value={trigger.id}>{trigger.label}</option>)}
            </select>
            {triggerType === 'schedule' ? (
              <input aria-label="Interval minutes" type="number" min="5" max="43200" value={intervalMinutes} onChange={(event) => setIntervalMinutes(event.target.value)} style={{ width: '160px' }} />
            ) : null}
          </div>
          {triggerType !== 'schedule' ? (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input aria-label="Title contains" placeholder="If title contains…" value={conditions.titleContains} onChange={(event) => setConditions((c) => ({ ...c, titleContains: event.target.value }))} style={{ flex: '1 1 200px' }} />
              <input aria-label="Content contains" placeholder="If content contains…" value={conditions.contentContains} onChange={(event) => setConditions((c) => ({ ...c, contentContains: event.target.value }))} style={{ flex: '1 1 200px' }} />
            </div>
          ) : null}
          {actions.map((action, index) => (
            <ActionEditor
              key={`${index}-${action.type}`}
              action={action}
              index={index}
              onChange={(next) => setActions((list) => list.map((item, i) => (i === index ? next : item)))}
              onRemove={() => setActions((list) => list.filter((_, i) => i !== index))}
            />
          ))}
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn--ghost" disabled={actions.length >= 5} onClick={() => setActions((list) => [...list, blankAction()])}>Add action</button>
            <button type="submit" className="btn btn--primary" disabled={busy || !name.trim() || actions.length === 0}>Create rule</button>
          </div>
        </form>
      </section>

      <div className="automations-side">
      <section style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <h2 style={{ margin: 0, fontSize: '17px' }}>Your rules</h2>
        {rules.length === 0 ? <p className="muted">No automation rules yet.</p> : null}
        {rules.map((rule) => (
          <div key={rule.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center', flexWrap: 'wrap', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '10px' }}>
            <div>
              <strong>{rule.name}</strong> <span className="muted">· {rule.triggerType}</span>
              <div className="muted" style={{ fontSize: '12px' }}>
                {rule.actions.map((a) => a.type).join(' → ')} · {rule.enabled ? 'Enabled' : 'Paused'} · ran {rule.runCount} times · last {formatWhen(rule.lastRunAt)}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleToggle(rule)}>{rule.enabled ? 'Pause' : 'Enable'}</button>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleDelete(rule.id)}>Delete</button>
            </div>
          </div>
        ))}
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <h2 style={{ margin: 0, fontSize: '17px' }}>Inbound capture tokens</h2>
        <p className="muted" style={{ margin: 0 }}>Use a token with your email forwarding or share bridge to send notes into MemoSpace.</p>
        {newToken ? (
          <div style={{ border: '1px solid var(--accent-primary)', borderRadius: '10px', padding: '12px', background: 'var(--accent-subtle)' }}>
            <strong>Copy your inbound token:</strong>
            <div style={{ marginTop: '6px', wordBreak: 'break-all', fontFamily: 'monospace' }}>{newToken}</div>
            <button type="button" className="btn btn--ghost" style={{ marginTop: '8px' }} onClick={() => setNewToken(null)}>Dismiss</button>
          </div>
        ) : null}
        <div>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={handleToken}>New inbound token</button>
        </div>
        {tokens.map((token) => (
          <div key={token.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '10px' }}>
            <span>{token.label || 'Inbound token'} · last used {formatWhen(token.lastUsedAt)} {token.revokedAt ? '· revoked' : ''}</span>
            {!token.revokedAt ? <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleRevokeToken(token.id)}>Revoke</button> : null}
          </div>
        ))}
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <h2 style={{ margin: 0, fontSize: '17px' }}>Recent runs</h2>
        {runs.length === 0 ? <p className="muted">No runs yet.</p> : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {runs.slice(0, 15).map((run) => (
              <li key={run.id} style={{ fontSize: '13px' }}>
                Rule #{run.ruleId} · {run.triggerType} · {run.status} · {formatWhen(run.createdAt)}
                {run.error ? <span className="muted"> — {run.error}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
      </div>
    </main>
  );
}

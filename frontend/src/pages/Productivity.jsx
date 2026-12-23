import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import {
  createFocusSession,
  createHabit,
  deleteHabit,
  getJournal,
  getProductivityOverview,
  getProductivityStats,
  listHabits,
  saveJournal,
  toggleHabit,
} from '../api/productivity.js';
import { getErrorMessage } from '../utils/errors.js';
import Logo from '../components/Logo.jsx';
import { PlusIcon, TrashIcon, UserIcon } from '../components/Icons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import NotificationBell from '../components/NotificationBell.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';

const MOOD_LABELS = ['', 'Low', 'Meh', 'Okay', 'Good', 'Great'];

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatClock(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export default function Productivity() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const [date, setDate] = useState(todayKey);
  const [overview, setOverview] = useState(null);
  const [stats, setStats] = useState(null);
  const [habits, setHabits] = useState([]);
  const [habitName, setHabitName] = useState('');
  const [journal, setJournal] = useState({ mood: '', energy: '', gratitude: '', highlights: '', notes: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState(25);
  const [remaining, setRemaining] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [timerLabel, setTimerLabel] = useState('');
  const startedAtRef = useRef(null);
  const intervalRef = useRef(null);

  const load = useCallback(async (targetDate = date) => {
    setLoading(true);
    try {
      const [overviewData, statsData, habitData, journalData] = await Promise.all([
        getProductivityOverview(targetDate),
        getProductivityStats(targetDate, 84),
        listHabits(targetDate),
        getJournal(targetDate),
      ]);
      setOverview(overviewData);
      setStats(statsData);
      setHabits(habitData);
      setJournal(journalData ? { mood: journalData.mood ?? '', energy: journalData.energy ?? '', gratitude: journalData.gratitude ?? '', highlights: journalData.highlights ?? '', notes: journalData.notes ?? '' } : { mood: '', energy: '', gratitude: '', highlights: '', notes: '' });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load productivity data'));
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    let active = true;
    async function init() { await Promise.resolve(); if (active) await load(date); }
    init();
    return () => { active = false; };
  }, [load, date]);

  useEffect(() => {
    if (!running) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return undefined;
    }
    intervalRef.current = setInterval(() => {
      setRemaining((current) => {
        if (current <= 1) {
          clearInterval(intervalRef.current);
          setRunning(false);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => clearInterval(intervalRef.current);
  }, [running]);

  useEffect(() => {
    if (!running && remaining === 0 && startedAtRef.current) {
      const startedAt = startedAtRef.current;
      startedAtRef.current = null;
      const minutes = timerMinutes;
      createFocusSession({ label: timerLabel.trim(), duration_minutes: minutes, started_at: startedAt.toISOString(), ended_at: new Date().toISOString() })
        .then(() => {
          toast.success(`Focus session logged (${minutes} min)`);
          return load(date);
        })
        .catch((err) => toast.error(getErrorMessage(err, 'Could not save the focus session')));
    }
  }, [remaining, running, timerLabel, timerMinutes, load, date]);

  function startTimer() {
    if (remaining <= 0) setRemaining(timerMinutes * 60);
    startedAtRef.current = new Date();
    setRunning(true);
  }

  async function logManualSession() {
    if (busy) return;
    setBusy(true);
    try {
      await createFocusSession({ label: timerLabel.trim() || 'Focus session', duration_minutes: Math.max(1, Number(timerMinutes) || 25) });
      toast.success('Focus session logged');
      await load(date);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not log the session'));
    } finally {
      setBusy(false);
    }
  }

  async function addHabit(event) {
    event.preventDefault();
    if (!habitName.trim() || busy) return;
    setBusy(true);
    try {
      await createHabit({ name: habitName.trim() });
      setHabitName('');
      const next = await listHabits(date);
      setHabits(next);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add the habit'));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleHabit(habit) {
    try {
      const result = await toggleHabit(habit.id, date);
      setHabits((current) => current.map((item) => (item.id === habit.id ? result.habit : item)));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the habit'));
    }
  }

  async function handleDeleteHabit(habit) {
    try {
      await deleteHabit(habit.id);
      setHabits((current) => current.filter((item) => item.id !== habit.id));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the habit'));
    }
  }

  async function handleSaveJournal(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await saveJournal({
        date,
        mood: journal.mood === '' ? null : Number(journal.mood),
        energy: journal.energy === '' ? null : Number(journal.energy),
        gratitude: journal.gratitude,
        highlights: journal.highlights,
        notes: journal.notes,
      });
      toast.success('Journal saved');
      await load(date);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the journal'));
    } finally {
      setBusy(false);
    }
  }

  const maxFocus = useMemo(() => Math.max(1, ...(stats?.heatmap ?? []).map((day) => day.focusMinutes)), [stats]);
  const heatmap = stats?.heatmap ?? [];

  return (
    <main id="main-content" className="shell shell--dashboard productivity-shell">
      <header className="app-header">
        <div className="app-header__top">
          <div className="app-header__brand"><Logo className="app-header__logo" size={32} onClick={() => navigate('/')} /></div>
          <div className="header-actions">
            <WorkspaceSwitcher variant="compact" />
            <button type="button" className="ghost calendar-nav-link" onClick={() => navigate('/knowledge')}>Knowledge</button>
            <button type="button" className="ghost calendar-nav-link" onClick={() => navigate('/tasks')}>Tasks</button>
            <NotificationBell count={unreadCount} />
            <button type="button" className="menu-button profile-menu__trigger" aria-label="Open profile and settings" onClick={() => navigate('/profile')}><UserIcon size={22} /></button>
          </div>
        </div>
      </header>

      <div className="page-heading productivity-heading">
        <h1>Your <em className="heading-accent">progress</em></h1>
        <p className="muted">Private to {user?.email}</p>
        <label className="productivity-date"><span>Planning day</span><input type="date" value={date} onChange={(event) => setDate(event.target.value || todayKey())} aria-label="Planning day" /></label>
      </div>

      <div className="productivity-grid">
        <section className="knowledge-card productivity-timer" aria-label="Focus timer">
          <h2>Focus timer</h2>
          <div className="productivity-timer__clock">{formatClock(remaining)}</div>
          <div className="productivity-timer__controls">
            <label htmlFor="focus-minutes">Minutes</label>
            <input id="focus-minutes" type="number" min="1" max="240" value={timerMinutes} disabled={running} onChange={(event) => { const value = Math.min(240, Math.max(1, Number(event.target.value) || 1)); setTimerMinutes(value); if (!running) setRemaining(value * 60); }} />
            <input value={timerLabel} onChange={(event) => setTimerLabel(event.target.value)} placeholder="What are you focusing on?" aria-label="Focus label" maxLength={120} />
          </div>
          <div className="productivity-timer__actions">
            {running ? (
              <button type="button" className="btn btn--ghost" onClick={() => setRunning(false)}>Pause</button>
            ) : (
              <button type="button" className="btn btn--primary" onClick={startTimer}>Start focus</button>
            )}
            <button type="button" className="btn btn--ghost" disabled={running || busy} onClick={() => { setRemaining(timerMinutes * 60); startedAtRef.current = null; }}>Reset</button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={logManualSession}>Log session</button>
          </div>
          <p className="muted">Focused today: {overview?.focusMinutes ?? 0} min · {overview?.focusSessions ?? 0} sessions</p>
        </section>

        <section className="knowledge-card productivity-today" aria-label="Today plan">
          <h2>Plan for {date}</h2>
          {loading || !overview ? <p className="muted">Loading plan…</p> : (
            <>
              <div className="productivity-today__section">
                <h3>Tasks due and overdue</h3>
                {overview.tasks.length === 0 ? <p className="muted">No open tasks due.</p> : (
                  <ul className="productivity-list">
                    {overview.tasks.map((task) => (
                      <li key={task.id}><button type="button" className="link-btn" onClick={() => navigate('/tasks')}>{task.title}</button><span className="muted">{task.dueDate === date ? 'Today' : `Due ${task.dueDate}`}</span></li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="productivity-today__section">
                <h3>Events</h3>
                {overview.events.length === 0 ? <p className="muted">Nothing scheduled.</p> : (
                  <ul className="productivity-list">
                    {overview.events.map((event) => <li key={event.id}><button type="button" className="link-btn" onClick={() => navigate('/calendar')}>{event.title}</button></li>)}
                  </ul>
                )}
              </div>
              <div className="productivity-today__section">
                <h3>Daily goals</h3>
                {overview.goals.length === 0 ? <p className="muted">No goals set for this day.</p> : (
                  <ul className="productivity-list">
                    {overview.goals.map((goal) => <li key={goal.id}><span className={goal.completed ? 'productivity-done' : ''}>{goal.title}</span></li>)}
                  </ul>
                )}
              </div>
              <div className="productivity-today__links">
                <button type="button" className="btn btn--ghost" onClick={() => navigate('/knowledge')}>Open daily notes</button>
                <button type="button" className="btn btn--ghost" onClick={() => navigate('/calendar')}>Open calendar</button>
              </div>
            </>
          )}
        </section>

        <section className="knowledge-card productivity-habits" aria-label="Habits">
          <h2>Habits</h2>
          <form className="knowledge-form knowledge-form--row" onSubmit={addHabit}>
            <input value={habitName} onChange={(event) => setHabitName(event.target.value)} placeholder="New habit…" maxLength={120} aria-label="New habit name" />
            <button type="submit" className="btn btn--primary" disabled={busy || !habitName.trim()}><PlusIcon size={15} /> Add</button>
          </form>
          {habits.length === 0 ? <p className="muted">Add a habit to start a streak.</p> : (
            <ul className="productivity-habit-list">
              {habits.map((habit) => (
                <li key={habit.id}>
                  <button type="button" className={`productivity-habit__check${habit.doneToday ? ' is-done' : ''}`} aria-pressed={habit.doneToday} onClick={() => handleToggleHabit(habit)}>{habit.doneToday ? '✓' : '○'}</button>
                  <span>{habit.name}</span>
                  <span className="muted">{habit.streak} day{habit.streak === 1 ? '' : 's'}</span>
                  <button type="button" className="project-column__delete" aria-label={`Delete habit ${habit.name}`} onClick={() => handleDeleteHabit(habit)}><TrashIcon size={13} /></button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="knowledge-card productivity-journal" aria-label="Daily journal">
          <h2>Journal and mood</h2>
          <form className="knowledge-form" onSubmit={handleSaveJournal}>
            <div className="knowledge-form--row">
              <label>Mood
                <select value={journal.mood} onChange={(event) => setJournal((current) => ({ ...current, mood: event.target.value }))}>
                  <option value="">Not set</option>
                  {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} · {MOOD_LABELS[value]}</option>)}
                </select>
              </label>
              <label>Energy
                <select value={journal.energy} onChange={(event) => setJournal((current) => ({ ...current, energy: event.target.value }))}>
                  <option value="">Not set</option>
                  {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
            </div>
            <label htmlFor="journal-gratitude">Gratitude</label>
            <textarea id="journal-gratitude" rows={2} value={journal.gratitude} onChange={(event) => setJournal((current) => ({ ...current, gratitude: event.target.value }))} placeholder="Three things you appreciated today" />
            <label htmlFor="journal-highlights">Highlights</label>
            <textarea id="journal-highlights" rows={2} value={journal.highlights} onChange={(event) => setJournal((current) => ({ ...current, highlights: event.target.value }))} placeholder="Wins and moments worth remembering" />
            <label htmlFor="journal-notes">Evening reflection</label>
            <textarea id="journal-notes" rows={3} value={journal.notes} onChange={(event) => setJournal((current) => ({ ...current, notes: event.target.value }))} placeholder="What went well? What will you adjust tomorrow?" />
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Save journal'}</button>
          </form>
        </section>

        <section className="knowledge-card productivity-stats" aria-label="Productivity stats">
          <h2>Consistency</h2>
          {!stats ? <p className="muted">Loading stats…</p> : (
            <>
              <div className="productivity-stats__summary">
                <div><strong>{stats.totalFocusMinutes}</strong><span>focus min</span></div>
                <div><strong>{stats.totalSessions}</strong><span>sessions</span></div>
                <div><strong>{stats.totalCompletedTasks}</strong><span>tasks done</span></div>
                <div><strong>{stats.activeDays}</strong><span>active days</span></div>
                <div><strong>{stats.averageMood ?? '—'}</strong><span>avg mood</span></div>
              </div>
              <div className="productivity-heatmap" role="img" aria-label="Focus and completed tasks over the last 12 weeks">
                {heatmap.map((day) => {
                  const intensity = Math.min(1, day.focusMinutes / maxFocus);
                  return <span key={day.date} title={`${day.date}: ${day.focusMinutes} focus min, ${day.completedTasks} tasks`} className="productivity-heatmap__cell" style={{ opacity: 0.15 + intensity * 0.85 }} />;
                })}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

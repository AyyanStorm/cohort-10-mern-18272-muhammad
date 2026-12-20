import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { getUpcomingEvents } from '../api/events.js';
import { createGoal, deleteGoal, listGoals, updateGoal } from '../api/goals.js';
import { getInboxCounts, listInbox } from '../api/inbox.js';
import { getRecentNotes } from '../api/notes.js';
import { listTasks, updateTask } from '../api/tasks.js';
import {
  CalendarIcon,
  CheckCircleIcon,
  CheckSquareIcon,
  CircleIcon,
  ClockIcon,
  FileTextIcon,
  InboxIcon,
  PaperclipIcon,
  PlusIcon,
  TargetIcon,
  TrashIcon,
} from './Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { formatDate } from '../utils/format.js';
import { formatEventDate, formatEventTime } from '../utils/calendar.js';
import { describeDueDate, todayDateString } from '../utils/tasks.js';

const INBOX_TYPE_LABELS = {
  note: 'Note',
  task: 'Task',
  link: 'Link',
  idea: 'Idea',
  file: 'File',
};

function inboxTypeIcon(type) {
  if (type === 'task') return <CheckSquareIcon size={14} />;
  if (type === 'link') return <FileTextIcon size={14} />;
  if (type === 'idea') return <TargetIcon size={14} />;
  if (type === 'file') return <PaperclipIcon size={14} />;
  return <FileTextIcon size={14} />;
}

function greetingForNow() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Smart Daily Dashboard: today's/overdue tasks, daily goals, upcoming events,
 * recently edited notes and a Universal Inbox pulse — all persisted through
 * the domain APIs and connectable to the rest of MemoSpace.
 */
export default function DailyDashboard() {
  const navigate = useNavigate();
  const todayKey = useMemo(() => todayDateString(), []);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const [todayTasks, setTodayTasks] = useState([]);
  const [overdueTasks, setOverdueTasks] = useState([]);
  const [events, setEvents] = useState([]);
  const [recentNotes, setRecentNotes] = useState([]);
  const [goals, setGoals] = useState([]);
  const [inboxItems, setInboxItems] = useState([]);
  const [inboxCount, setInboxCount] = useState(0);
  const [goalTitle, setGoalTitle] = useState('');
  const [addingGoal, setAddingGoal] = useState(false);
  const [goalError, setGoalError] = useState('');
  const [busyGoalId, setBusyGoalId] = useState(null);
  const [busyTaskId, setBusyTaskId] = useState(null);
  const [sectionErrors, setSectionErrors] = useState({});

  useEffect(() => {
    const onRefresh = () => setReloadTick((tick) => tick + 1);
    window.addEventListener('memospace:quick-add-created', onRefresh);
    window.addEventListener('memospace:inbox-updated', onRefresh);
    return () => {
      window.removeEventListener('memospace:quick-add-created', onRefresh);
      window.removeEventListener('memospace:inbox-updated', onRefresh);
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const [todayResult, overdueResult, eventsResult, notesResult, goalsResult, inboxResult, countsResult] =
        await Promise.allSettled([
          Promise.resolve().then(() =>
            listTasks({ view: 'today', sort: 'due_asc', limit: 8 }),
          ),
          Promise.resolve().then(() =>
            listTasks({ view: 'active', due: 'overdue', sort: 'due_asc', limit: 4 }),
          ),
          Promise.resolve().then(() => getUpcomingEvents({ limit: 4 })),
          Promise.resolve().then(() => getRecentNotes(4)),
          Promise.resolve().then(() => listGoals(todayKey)),
          Promise.resolve().then(() => listInbox({ status: 'pending', limit: 3 })),
          Promise.resolve().then(() => getInboxCounts()),
        ]);
      if (!active) return;

      const errors = {};
      if (todayResult.status === 'fulfilled') {
        const rows = todayResult.value?.tasks ?? [];
        setTodayTasks(
          rows
            .filter((task) => !(task.due_date && task.due_date < todayKey))
            .slice(0, 4),
        );
      } else {
        errors.tasks = 'Tasks are unavailable right now.';
      }
      if (overdueResult.status === 'fulfilled') {
        setOverdueTasks((overdueResult.value?.tasks ?? []).slice(0, 4));
      } else {
        errors.overdue = 'Overdue tasks are unavailable right now.';
      }
      if (eventsResult.status === 'fulfilled') {
        setEvents((eventsResult.value?.events ?? []).slice(0, 4));
      } else {
        errors.events = 'Events are unavailable right now.';
      }
      if (notesResult.status === 'fulfilled') {
        const recentValue = notesResult.value;
        const recentRows = Array.isArray(recentValue) ? recentValue : recentValue?.notes ?? [];
        setRecentNotes(recentRows.slice(0, 4));
      } else {
        errors.notes = 'Recent notes are unavailable right now.';
      }
      if (goalsResult.status === 'fulfilled') {
        setGoals(goalsResult.value?.goals ?? []);
      } else {
        errors.goals = 'Goals are unavailable right now.';
      }
      if (inboxResult.status === 'fulfilled') {
        setInboxItems((inboxResult.value?.items ?? []).slice(0, 3));
      } else {
        errors.inbox = 'Inbox preview is unavailable right now.';
      }
      if (countsResult.status === 'fulfilled') {
        setInboxCount(Number(countsResult.value?.pending ?? 0));
      } else if (inboxResult.status === 'fulfilled') {
        setInboxCount(Number(inboxResult.value?.pagination?.total ?? 0));
      }
      setSectionErrors(errors);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [todayKey, reloadTick]);

  async function handleToggleTask(task) {
    setBusyTaskId(task.id);
    try {
      await updateTask(task.id, { status: 'completed' });
      setTodayTasks((rows) => rows.filter((item) => item.id !== task.id));
      setOverdueTasks((rows) => rows.filter((item) => item.id !== task.id));
      toast.success('Task completed');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not complete this task.'));
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleAddGoal(event) {
    event.preventDefault();
    const title = goalTitle.trim();
    if (!title) {
      setGoalError('Give your goal a short name first.');
      return;
    }
    setAddingGoal(true);
    setGoalError('');
    try {
      const created = await createGoal({ title, goalDate: todayKey });
      setGoals((current) => [...current, created]);
      setGoalTitle('');
      toast.success('Daily goal added');
    } catch (err) {
      setGoalError(getErrorMessage(err, 'Could not add this goal.'));
    } finally {
      setAddingGoal(false);
    }
  }

  async function handleToggleGoal(goal) {
    setBusyGoalId(goal.id);
    try {
      const updated = await updateGoal(goal.id, { completed: !goal.completed });
      setGoals((current) => current.map((item) => (item.id === goal.id ? updated : item)));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update this goal.'));
    } finally {
      setBusyGoalId(null);
    }
  }

  async function handleDeleteGoal(goal) {
    setBusyGoalId(goal.id);
    try {
      await deleteGoal(goal.id);
      setGoals((current) => current.filter((item) => item.id !== goal.id));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not remove this goal.'));
    } finally {
      setBusyGoalId(null);
    }
  }

  const completedGoals = goals.filter((goal) => goal.completed).length;
  const goalProgress = goals.length > 0 ? Math.round((completedGoals / goals.length) * 100) : 0;
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <section className="daily-dashboard" aria-label="Daily dashboard">
      <div className="daily-dashboard__head">
        <div>
          <p className="eyebrow">Today · {todayLabel}</p>
          <h2 className="daily-dashboard__title">
            {greetingForNow()}, let&apos;s make <em className="heading-accent">today count</em>
          </h2>
        </div>
        <div className="daily-dashboard__head-actions">
          <button type="button" className="ghost" onClick={() => navigate('/tasks')}>
            Open Tasks
          </button>
          <button type="button" onClick={() => navigate('/inbox?capture=1')}>
            <PlusIcon size={17} />
            <span>Capture</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        className={`daily-inbox-bar${inboxCount > 0 ? ' daily-inbox-bar--has-items' : ''}`}
        onClick={() => navigate('/inbox')}
      >
        <span className="daily-inbox-bar__icon" aria-hidden="true">
          <InboxIcon size={19} />
        </span>
        <span className="daily-inbox-bar__copy">
          <span className="daily-inbox-bar__eyebrow">Universal Inbox</span>
          <span className="daily-inbox-bar__title">
            {inboxCount > 0
              ? `${inboxCount} ${inboxCount === 1 ? 'capture is' : 'captures are'} waiting to be organized`
              : 'Inbox zero — capture anything and sort it later'}
          </span>
        </span>
        <span className="daily-inbox-bar__preview" aria-hidden="true">
          {(loading ? [] : inboxItems).slice(0, 2).map((item) => (
            <span key={item.id} className={`inbox-chip inbox-chip--${item.type}`}>
              {inboxTypeIcon(item.type)}
              <span>{item.title || INBOX_TYPE_LABELS[item.type]}</span>
            </span>
          ))}
        </span>
        <span className="daily-inbox-bar__count" aria-hidden="true">
          {inboxCount}
        </span>
      </button>

      <div className="daily-dashboard__grid">
        <section className="card daily-card daily-card--tasks" aria-label="Today's tasks">
          <div className="daily-card__head">
            <h3>
              <span className="daily-card__icon daily-card__icon--accent" aria-hidden="true">
                <CheckSquareIcon size={17} />
              </span>
              Today&apos;s tasks
            </h3>
            <button type="button" className="ghost daily-card__link" onClick={() => navigate('/tasks')}>
              All tasks
            </button>
          </div>

          {loading ? (
            <div className="daily-card__skeleton" aria-hidden="true">
              <span className="skeleton skeleton--line" />
              <span className="skeleton skeleton--line skeleton--short" />
            </div>
          ) : sectionErrors.tasks ? (
            <p className="muted daily-card__state">{sectionErrors.tasks}</p>
          ) : todayTasks.length === 0 ? (
            <p className="muted daily-card__state">
              Nothing due today. Open Tasks to plan your next step.
            </p>
          ) : (
            <ul className="daily-task-list">
              {todayTasks.map((task) => {
                const due = describeDueDate(task);
                return (
                  <li key={task.id} className="daily-task">
                    <button
                      type="button"
                      className="daily-task__check"
                      aria-label={`Complete task: ${task.title}`}
                      disabled={busyTaskId === task.id}
                      onClick={() => handleToggleTask(task)}
                    >
                      <CircleIcon size={18} />
                    </button>
                    <span className="daily-task__title">{task.title}</span>
                    {task.status === 'in_progress' ? (
                      <span className="task-chip task-chip--progress">In progress</span>
                    ) : due ? (
                      <span className={`task-due task-due--${due.tone}`}>{due.label}</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="daily-card__overdue">
            <div className="daily-card__subhead">
              <span className="daily-card__subhead-label daily-card__subhead-label--warn">
                <ClockIcon size={14} />
                Overdue
              </span>
              <span className="daily-card__count">{overdueTasks.length}</span>
            </div>
            {loading ? (
              <div className="daily-card__skeleton" aria-hidden="true">
                <span className="skeleton skeleton--line skeleton--short" />
              </div>
            ) : sectionErrors.overdue ? (
              <p className="muted daily-card__state">{sectionErrors.overdue}</p>
            ) : overdueTasks.length === 0 ? (
              <p className="muted daily-card__state daily-card__state--ok">
                <CheckCircleIcon size={15} />
                Nothing overdue — nice work.
              </p>
            ) : (
              <ul className="daily-task-list">
                {overdueTasks.map((task) => (
                  <li key={task.id} className="daily-task daily-task--overdue">
                    <button
                      type="button"
                      className="daily-task__check"
                      aria-label={`Complete task: ${task.title}`}
                      disabled={busyTaskId === task.id}
                      onClick={() => handleToggleTask(task)}
                    >
                      <CircleIcon size={18} />
                    </button>
                    <span className="daily-task__title">{task.title}</span>
                    <span className="task-due task-due--overdue">
                      {describeDueDate(task)?.label || task.due_date}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="card daily-card daily-card--goals" aria-label="Daily goals">
          <div className="daily-card__head">
            <h3>
              <span className="daily-card__icon" aria-hidden="true">
                <TargetIcon size={17} />
              </span>
              Daily goals
            </h3>
            <span className="daily-card__count">
              {completedGoals}/{goals.length}
            </span>
          </div>

          <div
            className="daily-goal-progress"
            role="progressbar"
            aria-label="Daily goal progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={goalProgress}
          >
            <span style={{ width: `${goalProgress}%` }} />
          </div>

          {sectionErrors.goals ? (
            <p className="muted daily-card__state">{sectionErrors.goals}</p>
          ) : loading ? (
            <div className="daily-card__skeleton" aria-hidden="true">
              <span className="skeleton skeleton--line" />
              <span className="skeleton skeleton--line skeleton--short" />
            </div>
          ) : goals.length === 0 ? (
            <p className="muted daily-card__state">
              No goals yet. Add one small win for today below.
            </p>
          ) : (
            <ul className="daily-goal-list">
              {goals.map((goal) => (
                <li key={goal.id} className={`daily-goal${goal.completed ? ' daily-goal--done' : ''}`}>
                  <label className="daily-goal__label">
                    <input
                      type="checkbox"
                      checked={goal.completed}
                      disabled={busyGoalId === goal.id}
                      onChange={() => handleToggleGoal(goal)}
                    />
                    <span>{goal.title}</span>
                  </label>
                  <button
                    type="button"
                    className="daily-goal__delete"
                    aria-label={`Delete goal: ${goal.title}`}
                    title="Delete goal"
                    disabled={busyGoalId === goal.id}
                    onClick={() => handleDeleteGoal(goal)}
                  >
                    <TrashIcon size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form className="daily-goal-form" onSubmit={handleAddGoal} noValidate>
            <label className="visually-hidden" htmlFor="daily-goal-input">
              Add a goal for today
            </label>
            <input
              id="daily-goal-input"
              type="text"
              value={goalTitle}
              maxLength={255}
              placeholder="Add a goal for today…"
              onChange={(event) => {
                setGoalTitle(event.target.value);
                if (goalError) setGoalError('');
              }}
            />
            <button type="submit" disabled={addingGoal}>
              {addingGoal ? 'Adding…' : 'Add goal'}
            </button>
          </form>
          {goalError && (
            <p className="field-error" role="alert">
              {goalError}
            </p>
          )}
        </section>

        <section className="card daily-card daily-card--events" aria-label="Upcoming events">
          <div className="daily-card__head">
            <h3>
              <span className="daily-card__icon daily-card__icon--accent" aria-hidden="true">
                <CalendarIcon size={17} />
              </span>
              Upcoming events
            </h3>
            <button
              type="button"
              className="ghost daily-card__link"
              onClick={() => navigate('/calendar')}
            >
              Calendar
            </button>
          </div>
          {loading ? (
            <div className="daily-card__skeleton" aria-hidden="true">
              <span className="skeleton skeleton--line" />
              <span className="skeleton skeleton--line skeleton--short" />
            </div>
          ) : sectionErrors.events ? (
            <p className="muted daily-card__state">{sectionErrors.events}</p>
          ) : events.length === 0 ? (
            <p className="muted daily-card__state">No upcoming events yet.</p>
          ) : (
            <ul className="daily-event-list">
              {events.map((event) => (
                <li key={event.id}>
                  <button type="button" onClick={() => navigate('/calendar')}>
                    <span
                      className={`calendar-event-dot calendar-event-dot--${event.color}`}
                      aria-hidden="true"
                    />
                    <span className="daily-event__info">
                      <span className="daily-event__title">{event.title}</span>
                      <span className="daily-event__meta">
                        {formatEventDate(event)} · {formatEventTime(event)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card daily-card daily-card--recent" aria-label="Recently edited notes">
          <div className="daily-card__head">
            <h3>
              <span className="daily-card__icon" aria-hidden="true">
                <FileTextIcon size={17} />
              </span>
              Recently edited
            </h3>
            <button
              type="button"
              className="ghost daily-card__link"
              onClick={() => navigate('/')}
            >
              All notes
            </button>
          </div>
          {loading ? (
            <div className="daily-card__skeleton" aria-hidden="true">
              <span className="skeleton skeleton--line" />
              <span className="skeleton skeleton--line skeleton--short" />
            </div>
          ) : sectionErrors.notes ? (
            <p className="muted daily-card__state">{sectionErrors.notes}</p>
          ) : recentNotes.length === 0 ? (
            <p className="muted daily-card__state">No notes yet. Write your first one.</p>
          ) : (
            <ul className="daily-recent-list">
              {recentNotes.map((note) => (
                <li key={note.id}>
                  <button type="button" onClick={() => navigate(`/notes/${note.id}`)}>
                    <span className="daily-recent__title">{note.title || 'Untitled note'}</span>
                    <span className="daily-recent__meta">
                      {note.folder || 'Unfiled'}
                      {note.updated_at ? ` · ${formatDate(note.updated_at)}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}

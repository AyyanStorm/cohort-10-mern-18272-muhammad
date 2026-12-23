import { useNavigate } from 'react-router-dom';

import {
  CheckCircleIcon,
  CheckSquareIcon,
  ClockIcon,
  PlusIcon,
} from './Icons.jsx';
import { describeDueDate } from '../utils/tasks.js';

function SkeletonStrip() {
  return (
    <div className="tasks-overview tasks-overview--loading" aria-hidden="true">
      <span className="skeleton skeleton--title" />
      <span className="skeleton skeleton--line" />
      <span className="skeleton skeleton--line skeleton--short" />
    </div>
  );
}

export default function TasksOverview({ summary, loading, error, onRetry }) {
  const navigate = useNavigate();

  if (loading && !summary) return <SkeletonStrip />;

  const counts = summary?.counts ?? {
    active: 0,
    pending: 0,
    in_progress: 0,
    completed: 0,
    overdue: 0,
    due_today: 0,
    upcoming: 0,
    archive: 0,
    trash: 0,
  };
  const upcomingTasks = summary?.upcomingTasks ?? [];
  const completionRate = summary?.completionRate ?? 0;

  return (
    <section className="tasks-overview" aria-label="Tasks overview">
      <div className="tasks-overview__intro">
        <div>
          <p className="eyebrow">Tasks</p>
          <h2 className="tasks-overview__title">
            Tasks <em className="heading-accent">at a glance</em>
          </h2>
          <p className="tasks-overview__subtitle">
            {counts.overdue > 0
              ? `${counts.overdue} overdue ${counts.overdue === 1 ? 'task needs' : 'tasks need'} attention.`
              : counts.due_today > 0
                ? `${counts.due_today} due today.`
                : counts.active === 0
                  ? 'Nothing on the board yet. Add your first task.'
                  : 'No tasks are overdue or due today.'}
          </p>
        </div>
        <div className="tasks-overview__actions">
          <button
            type="button"
            className="ghost"
            onClick={() => navigate('/tasks')}
          >
            Open Tasks
          </button>
          <button type="button" onClick={() => navigate('/tasks?new=1')}>
            <PlusIcon size={17} />
            <span>New task</span>
          </button>
        </div>
      </div>

      {error && !summary && (
        <p className="tasks-overview__error" role="alert">
          {error}
          {onRetry && (
            <button type="button" className="ghost" onClick={onRetry}>
              Retry
            </button>
          )}
        </p>
      )}

      <div className="tasks-overview__body">
        <div className="tasks-overview__stats">
          <button
            type="button"
            className="tasks-stat tasks-stat--pending"
            onClick={() => navigate('/tasks?status=pending')}
          >
            <span className="tasks-stat__label">Pending</span>
            <strong className="tasks-stat__value">{counts.pending}</strong>
          </button>
          <button
            type="button"
            className="tasks-stat tasks-stat--progress"
            onClick={() => navigate('/tasks?status=in_progress')}
          >
            <span className="tasks-stat__label">In Progress</span>
            <strong className="tasks-stat__value">{counts.in_progress}</strong>
          </button>
          <button
            type="button"
            className="tasks-stat tasks-stat--completed"
            onClick={() => navigate('/tasks?status=completed')}
          >
            <span className="tasks-stat__label">Completed</span>
            <strong className="tasks-stat__value">{counts.completed}</strong>
          </button>
          <button
            type="button"
            className={`tasks-stat tasks-stat--overdue${counts.overdue > 0 ? ' tasks-stat--alert' : ''}`}
            onClick={() => navigate('/tasks?view=today')}
          >
            <span className="tasks-stat__label">Overdue</span>
            <strong className="tasks-stat__value">{counts.overdue}</strong>
          </button>
        </div>

        <div className="tasks-overview__focus">
          <div className="tasks-progress">
            <div className="tasks-progress__head">
              <span>
                <CheckCircleIcon size={16} />
                Progress
              </span>
              <strong>{completionRate}%</strong>
            </div>
            <div
              className="tasks-progress__track"
              role="progressbar"
              aria-label="Task completion"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={completionRate}
            >
              <span style={{ width: `${completionRate}%` }} />
            </div>
            <p className="tasks-progress__meta">
              {counts.completed} of {counts.active} active{' '}
              {counts.active === 1 ? 'task' : 'tasks'} completed
            </p>
          </div>

          <div className="tasks-overview__upcoming">
            <div className="tasks-overview__upcoming-head">
              <span>
                <ClockIcon size={16} />
                Upcoming &amp; overdue
              </span>
              {counts.due_today > 0 && (
                <span className="task-chip task-chip--warning">{counts.due_today} today</span>
              )}
            </div>
            {upcomingTasks.length === 0 ? (
              <p className="tasks-overview__empty">
                <CheckSquareIcon size={16} />
                <span>No dated tasks waiting. Add a due date to see it here.</span>
              </p>
            ) : (
              <ul className="tasks-overview__list">
                {upcomingTasks.slice(0, 3).map((task) => {
                  const due = describeDueDate(task);
                  return (
                    <li key={task.id}>
                      <span className="tasks-overview__item-title">{task.title}</span>
                      {due && (
                        <span className={`task-due task-due--${due.tone}`}>
                          {due.label}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

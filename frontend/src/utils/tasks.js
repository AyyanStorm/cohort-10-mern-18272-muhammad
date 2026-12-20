export const TASK_STATUSES = ['pending', 'in_progress', 'completed'];

export const STATUS_LABELS = {
  pending: 'Pending',
  in_progress: 'In Progress',
  completed: 'Completed',
};

export const STATUS_DESCRIPTIONS = {
  pending: 'Not started yet',
  in_progress: 'Currently being worked on',
  completed: 'Finished',
};

export const PRIORITIES = ['none', 'low', 'medium', 'high', 'urgent'];

export const PRIORITY_LABELS = {
  none: 'No priority',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export const SORT_OPTIONS = [
  { value: 'due_asc', label: 'Due date · nearest first' },
  { value: 'due_desc', label: 'Due date · latest first' },
  { value: 'priority_desc', label: 'Priority · high to low' },
  { value: 'priority_asc', label: 'Priority · low to high' },
  { value: 'updated_desc', label: 'Recently updated' },
  { value: 'created_desc', label: 'Newest created' },
  { value: 'title_asc', label: 'Title · A to Z' },
];

export const EMPTY_TASK_FILTERS = {
  search: '',
  status: '',
  priority: '',
  due: '',
  categoryId: '',
  tagId: '',
  taskCategoryId: '',
  taskTagId: '',
};

export function todayDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateOnly(value) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function daysFromToday(value) {
  const parsed = parseDateOnly(value);
  if (!parsed) return null;
  const today = parseDateOnly(todayDateString());
  return Math.round((parsed.getTime() - today.getTime()) / 86_400_000);
}

export function formatTaskDate(value) {
  if (!value) return '';
  const parsed = parseDateOnly(value);
  if (!parsed) return String(value);
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: parsed.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function describeDueDate(task) {
  if (!task?.due_date) return null;
  const days = daysFromToday(task.due_date);
  if (days === null) return null;
  const completed = task.status === 'completed';
  const label = formatTaskDate(task.due_date);

  if (completed) {
    return { label, tone: 'done', text: `Due ${label}` };
  }
  if (days < 0) {
    const overdueBy = Math.abs(days);
    return {
      label,
      tone: 'overdue',
      text: overdueBy === 1 ? 'Overdue by 1 day' : `Overdue by ${overdueBy} days`,
    };
  }
  if (days === 0) return { label, tone: 'today', text: 'Due today' };
  if (days === 1) return { label, tone: 'soon', text: 'Due tomorrow' };
  if (days <= 7) return { label, tone: 'soon', text: `Due in ${days} days` };
  return { label, tone: 'upcoming', text: `Due ${label}` };
}

export function emptyTaskForm() {
  return {
    title: '',
    description: '',
    noteMode: 'none',
    task_category: '',
    task_tags: '',
    status: 'pending',
    priority: 'none',
    progress: 0,
    start_date: '',
    due_date: '',
    recurrence_rule: 'none',
    recurrence_until: '',
    blocked_by_task_id: '',
    subtasks: [],
  };
}

export function taskToForm(task) {
  return {
    title: task.title ?? '',
    description: task.description ?? '',
    noteMode: task.note_id ? String(task.note_id) : 'none',
    task_category: task.task_category?.name ?? '',
    task_tags: (task.task_tags ?? []).map((tag) => tag.name).join(', '),
    status: task.status ?? 'pending',
    priority: task.priority ?? 'none',
    progress: Number(task.progress ?? 0),
    start_date: task.start_date ?? '',
    due_date: task.due_date ?? '',
    recurrence_rule: task.recurrence_rule ?? 'none',
    recurrence_until: task.recurrence_until ?? '',
    blocked_by_task_id: task.blocked_by_task_id ? String(task.blocked_by_task_id) : '',
    subtasks: (task.subtasks ?? []).map((item) => ({
      key: `sub-${item.id}`,
      id: item.id,
      title: item.title,
      is_completed: Boolean(item.is_completed),
    })),
  };
}

export function parseTaskTags(raw) {
  const seen = new Set();
  const names = [];
  for (const part of String(raw ?? '').split(',')) {
    const name = part.trim().replace(/^#+/, '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

export function completionPercentage(task) {
  if (task?.status === 'completed') return 100;
  if (task?.subtask_count > 0) {
    return Math.round(
      (Number(task.completed_subtask_count ?? 0) / Number(task.subtask_count)) * 100,
    );
  }
  if (task?.completion_percentage !== undefined) return Number(task.completion_percentage) || 0;
  return Math.min(100, Math.max(0, Number(task?.progress ?? 0) || 0));
}

export default {
  TASK_STATUSES,
  STATUS_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  SORT_OPTIONS,
};

import goalRepository from '../repositories/goalRepository.js';
import { AppError } from '../utils/AppError.js';

const MAX_GOALS_PER_DAY = 20;

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function ensureGoal(goal) {
  if (!goal) throw new AppError('Goal not found', 404, 'GOAL_NOT_FOUND');
  return goal;
}

function cleanTitle(value) {
  const title = String(value ?? '').trim().slice(0, 255);
  if (!title) throw new AppError('Goal title is required', 400, 'VALIDATION_ERROR');
  return title;
}

async function list(userId, query = {}) {
  const date = query.date || todayKey();
  const goals = await goalRepository.listForUser(userId, date);
  return { date, goals };
}

async function create(userId, payload) {
  const date = payload.goalDate || todayKey();
  const count = await goalRepository.countForDate(userId, date);
  if (count >= MAX_GOALS_PER_DAY) {
    throw new AppError(
      `You can set up to ${MAX_GOALS_PER_DAY} goals for a day`,
      400,
      'GOAL_LIMIT_REACHED',
    );
  }
  return goalRepository.create({ userId, title: cleanTitle(payload.title), goalDate: date });
}

async function update(userId, goalId, payload) {
  ensureGoal(await goalRepository.findByIdForUser(goalId, userId));
  const patch = {};
  if (payload.title !== undefined) patch.title = cleanTitle(payload.title);
  if (payload.completed !== undefined) patch.completed = Boolean(payload.completed);
  if (Object.keys(patch).length === 0) {
    throw new AppError('No fields to update', 400, 'NO_FIELDS');
  }
  return goalRepository.update(goalId, userId, patch);
}

async function remove(userId, goalId) {
  ensureGoal(await goalRepository.findByIdForUser(goalId, userId));
  await goalRepository.remove(goalId, userId);
  return { id: goalId };
}

export const goalService = {
  list,
  create,
  update,
  remove,
  MAX_GOALS_PER_DAY,
};

export default goalService;

import quickLinkRepository from '../repositories/quickLinkRepository.js';
import { AppError } from '../utils/AppError.js';

const MAX_QUICK_LINKS_PER_USER = 30;

function ensureLink(link) {
  if (!link) throw new AppError('Quick link not found', 404, 'QUICK_LINK_NOT_FOUND');
  return link;
}

async function list(userId) {
  return { quickLinks: await quickLinkRepository.listForUser(userId) };
}

async function create(userId, payload) {
  const existing = await quickLinkRepository.listForUser(userId);
  if (existing.length >= MAX_QUICK_LINKS_PER_USER) {
    throw new AppError(
      `You can keep up to ${MAX_QUICK_LINKS_PER_USER} quick links per workspace`,
      400,
      'QUICK_LINK_LIMIT_REACHED',
    );
  }
  return quickLinkRepository.create({
    userId,
    label: payload.label,
    url: payload.url,
  });
}

async function update(userId, linkId, payload) {
  ensureLink(await quickLinkRepository.findByIdForUser(linkId, userId));
  const patch = {};
  if (payload.label !== undefined) patch.label = payload.label;
  if (payload.url !== undefined) patch.url = payload.url;
  if (payload.sortOrder !== undefined) patch.sortOrder = payload.sortOrder;
  if (Object.keys(patch).length === 0) {
    throw new AppError('No fields to update', 400, 'NO_FIELDS');
  }
  return quickLinkRepository.update(linkId, userId, patch);
}

async function remove(userId, linkId) {
  ensureLink(await quickLinkRepository.findByIdForUser(linkId, userId));
  await quickLinkRepository.remove(linkId, userId);
  return { id: linkId };
}

export const quickLinkService = { list, create, update, remove };
export default quickLinkService;

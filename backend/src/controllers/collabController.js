import collabService from '../services/collabService.js';

function noteId(req) {
  return Number(req.params.id);
}

export async function listComments(req, res) {
  const data = await collabService.listComments(req.user.id, noteId(req));
  return res.json({ success: true, data });
}

export async function createComment(req, res) {
  const data = await collabService.createComment(req.user.id, noteId(req), req.body);
  return res.status(201).json({ success: true, data });
}

export async function deleteComment(req, res) {
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid comment id' } });
  }
  const data = await collabService.deleteComment(req.user.id, noteId(req), commentId);
  return res.json({ success: true, data });
}

export async function listSnapshots(req, res) {
  const data = await collabService.listSnapshots(req.user.id, noteId(req));
  return res.json({ success: true, data });
}

export async function createSnapshot(req, res) {
  const data = await collabService.createSnapshot(req.user.id, noteId(req), req.body);
  return res.status(201).json({ success: true, data });
}

export async function restoreSnapshot(req, res) {
  const snapshotId = Number(req.params.snapshotId);
  if (!Number.isInteger(snapshotId) || snapshotId <= 0) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid snapshot id' } });
  }
  const data = await collabService.restoreSnapshot(req.user.id, noteId(req), snapshotId);
  return res.json({ success: true, data });
}

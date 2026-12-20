// Folder hierarchy helpers shared by the sidebar, pickers, breadcrumbs and the
// bulk-move bar. Root folders are depth 0; the backend allows depth 0..4.
export const MAX_FOLDER_DEPTH = 4;

function parentIdOf(folder) {
  return folder?.parentId ?? folder?.parent_id ?? null;
}

function wouldCreateCycle(nodes, nodeId, parentId) {
  const seen = new Set([nodeId]);
  let currentId = parentId;
  while (currentId != null) {
    if (seen.has(currentId)) return true;
    seen.add(currentId);
    const current = nodes.get(currentId);
    if (!current) return false;
    currentId = current.parentId;
  }
  return false;
}

export function buildFolderTree(categories = []) {
  const nodes = new Map();
  for (const category of categories) {
    if (category?.id == null) continue;
    nodes.set(category.id, {
      ...category,
      parentId: parentIdOf(category),
      children: [],
    });
  }

  for (const node of nodes.values()) {
    if (node.parentId != null) {
      if (!nodes.has(node.parentId) || wouldCreateCycle(nodes, node.id, node.parentId)) {
        node.parentId = null;
      }
    }
  }

  const roots = [];
  for (const node of nodes.values()) {
    if (node.parentId != null) {
      nodes.get(node.parentId).children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortTree = (list) => {
    list.sort((a, b) => {
      const pinnedDelta = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinnedDelta !== 0) return pinnedDelta;
      const favoriteDelta = Number(Boolean(b.favorite)) - Number(Boolean(a.favorite));
      if (favoriteDelta !== 0) return favoriteDelta;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
    for (const node of list) sortTree(node.children);
  };
  sortTree(roots);
  return roots;
}

export function flattenFolderTree(tree = []) {
  const out = [];
  const walk = (nodes, depth, ancestors) => {
    for (const node of nodes) {
      const pathNames = [...ancestors, node.name];
      const { children, ...rest } = node;
      out.push({
        ...rest,
        depth,
        path: pathNames.join(' / '),
        hasChildren: children.length > 0,
      });
      walk(children, depth + 1, pathNames);
    }
  };
  walk(tree, 0, []);
  return out;
}

export function folderBreadcrumbs(categories = [], folderId) {
  if (folderId == null) return [];
  const byId = new Map(categories.map((folder) => [folder.id, folder]));
  const trail = [];
  const seen = new Set();
  let current = byId.get(folderId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    trail.unshift(current);
    const parentId = parentIdOf(current);
    current = parentId != null ? byId.get(parentId) : null;
  }
  return trail;
}

export function folderPath(categories = [], folderId) {
  return folderBreadcrumbs(categories, folderId)
    .map((folder) => folder.name)
    .join(' / ');
}

export function folderDescendantIds(categories = [], folderId) {
  if (folderId == null) return [];
  const childrenByParent = new Map();
  for (const folder of categories) {
    const parentId = parentIdOf(folder);
    if (parentId == null) continue;
    const list = childrenByParent.get(parentId) ?? [];
    list.push(folder.id);
    childrenByParent.set(parentId, list);
  }
  const out = [];
  const seen = new Set();
  const stack = [...(childrenByParent.get(folderId) ?? [])];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    stack.push(...(childrenByParent.get(id) ?? []));
  }
  return out;
}

/**
 * Flat, ordered list for a <select>. By default only valid parent targets are
 * returned (depth < MAX_FOLDER_DEPTH) and the excluded folder plus its subtree
 * are removed; pass includeAll for filter/picker selects.
 */
export function folderOptionList(
  categories = [],
  { excludeId = null, maxDepth = MAX_FOLDER_DEPTH, includeAll = false } = {},
) {
  const excluded = new Set();
  if (excludeId != null) {
    excluded.add(excludeId);
    for (const id of folderDescendantIds(categories, excludeId)) excluded.add(id);
  }

  const out = [];
  const walk = (nodes, ancestors) => {
    for (const node of nodes) {
      if (excluded.has(node.id)) continue;
      const depth = ancestors.length;
      if (includeAll || depth < maxDepth) {
        const pathNames = [...ancestors, node.name];
        out.push({
          id: node.id,
          name: node.name,
          parentId: node.parentId,
          depth,
          path: pathNames.join(' / '),
          label: depth > 0 ? `${'— '.repeat(depth)}${node.name}` : node.name,
        });
      }
      if ((includeAll || depth < maxDepth) && node.children.length) {
        walk(node.children, [...ancestors, node.name]);
      }
    }
  };
  walk(buildFolderTree(categories), []);
  return out;
}

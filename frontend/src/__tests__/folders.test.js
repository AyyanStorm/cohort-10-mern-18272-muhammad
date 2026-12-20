import {
  buildFolderTree,
  flattenFolderTree,
  folderBreadcrumbs,
  folderDescendantIds,
  folderOptionList,
  folderPath,
  MAX_FOLDER_DEPTH,
} from '../utils/folders';

const categories = [
  { id: 1, name: 'Work', parentId: null },
  { id: 2, name: 'Personal', parentId: null },
  { id: 3, name: 'Projects', parentId: 1 },
  { id: 4, name: 'Website', parentId: 3 },
  { id: 5, name: 'Archive', parentId: 1 },
];

describe('folder hierarchy helpers', () => {
  it('builds a sorted tree and flattens it with depths and paths', () => {
    const tree = buildFolderTree(categories);
    expect(tree.map((node) => node.name)).toEqual(['Personal', 'Work']);
    expect(tree[1].children.map((node) => node.name)).toEqual(['Archive', 'Projects']);
    expect(tree[1].children[1].children[0].name).toBe('Website');

    const flat = flattenFolderTree(tree);
    expect(flat.map((node) => [node.name, node.depth, node.path])).toEqual([
      ['Personal', 0, 'Personal'],
      ['Work', 0, 'Work'],
      ['Archive', 1, 'Work / Archive'],
      ['Projects', 1, 'Work / Projects'],
      ['Website', 2, 'Work / Projects / Website'],
    ]);
  });

  it('returns root-to-folder breadcrumbs and a readable path', () => {
    expect(folderBreadcrumbs(categories, 4).map((folder) => folder.name)).toEqual([
      'Work',
      'Projects',
      'Website',
    ]);
    expect(folderPath(categories, 4)).toBe('Work / Projects / Website');
    expect(folderBreadcrumbs(categories, 999)).toEqual([]);
    expect(folderPath(categories, null)).toBe('');
  });

  it('lists descendants and excludes a folder plus its subtree from parent choices', () => {
    expect(folderDescendantIds(categories, 1).sort()).toEqual([3, 4, 5]);
    const options = folderOptionList(categories, { excludeId: 1 });
    expect(options.map((option) => option.id)).toEqual([2]);

    const all = folderOptionList(categories, { includeAll: true });
    expect(all.map((option) => option.label)).toEqual([
      'Personal',
      'Work',
      '— Archive',
      '— Projects',
      '— — Website',
    ]);
    expect(all.find((option) => option.id === 4).path).toBe('Work / Projects / Website');
  });

  it('caps parent options so adding a child never exceeds the depth limit', () => {
    const deep = [];
    for (let index = 0; index <= MAX_FOLDER_DEPTH; index += 1) {
      deep.push({
        id: index + 1,
        name: `Level ${index}`,
        parentId: index === 0 ? null : index,
      });
    }
    const parents = folderOptionList(deep);
    expect(parents.map((option) => option.depth)).toEqual([0, 1, 2, 3]);
    expect(parents.some((option) => option.name === `Level ${MAX_FOLDER_DEPTH}`)).toBe(false);
  });

  it('sorts pinned and favorite folders ahead of plain alphabetical siblings', () => {
    const tree = buildFolderTree([
      { id: 1, name: 'Alpha' },
      { id: 2, name: 'Zeta', pinned: true },
      { id: 3, name: 'Beta', favorite: true },
    ]);
    expect(tree.map((node) => node.name)).toEqual(['Zeta', 'Beta', 'Alpha']);
  });

  it('survives orphaned parents and cyclic data defensively', () => {
    const tree = buildFolderTree([
      { id: 1, name: 'A', parentId: 2 },
      { id: 2, name: 'B', parentId: 1 },
      { id: 3, name: 'Orphan', parentId: 99 },
    ]);
    expect(tree.length).toBeGreaterThan(0);
    const flat = flattenFolderTree(tree);
    expect(new Set(flat.map((node) => node.name))).toEqual(new Set(['A', 'B', 'Orphan']));
  });
});

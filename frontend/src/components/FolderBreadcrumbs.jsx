import { folderBreadcrumbs } from '../utils/folders';

export default function FolderBreadcrumbs({ categories = [], activeId, onSelect, onAll }) {
  const trail = folderBreadcrumbs(categories, activeId);
  if (trail.length === 0) return null;

  return (
    <nav className="folder-breadcrumbs" aria-label="Folder path">
      <button type="button" className="folder-breadcrumbs__item" onClick={onAll}>
        All notes
      </button>
      {trail.map((folder, index) => {
        const isCurrent = index === trail.length - 1;
        return (
          <span key={folder.id} className="folder-breadcrumbs__segment">
            <span className="folder-breadcrumbs__sep" aria-hidden="true">
              /
            </span>
            <button
              type="button"
              className={`folder-breadcrumbs__item${
                isCurrent ? ' folder-breadcrumbs__item--current' : ''
              }`}
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => onSelect?.(folder.id)}
            >
              {folder.name}
            </button>
          </span>
        );
      })}
    </nav>
  );
}

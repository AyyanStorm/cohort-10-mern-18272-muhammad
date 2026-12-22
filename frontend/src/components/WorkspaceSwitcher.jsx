import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';

import WorkspaceDialog from './WorkspaceDialog.jsx';
import {
  BriefcaseIcon,
  CheckIcon,
  ChevronDownIcon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  UserIcon,
} from './Icons.jsx';
import { useWorkspaceOptional } from '../context/WorkspaceContext.jsx';

function typeLabel(type) {
  if (type === 'professional') return 'Professional';
  if (type === 'team') return 'Team';
  return 'Personal';
}

function WorkspaceTypeIcon({ type, size = 16 }) {
  return type === 'professional' || type === 'team' ? (
    <BriefcaseIcon size={size} aria-hidden="true" />
  ) : (
    <UserIcon size={size} aria-hidden="true" />
  );
}

export default function WorkspaceSwitcher({ variant = 'sidebar' }) {
  const workspace = useWorkspaceOptional();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!workspace?.activeWorkspace) return null;

  const { workspaces, activeWorkspace, switchWorkspace } = workspace;

  function handleSwitch(item) {
    if (item.id === activeWorkspace.id) {
      setOpen(false);
      return;
    }
    switchWorkspace(item.id);
    setOpen(false);
    toast.success(`Switched to ${item.name}`);
  }

  return (
    <div className={`workspace-switcher workspace-switcher--${variant}`} ref={rootRef}>
      <button
        type="button"
        className="workspace-switcher__button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Workspace: ${activeWorkspace.name}. Switch workspace`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="workspace-switcher__icon">
          <WorkspaceTypeIcon type={activeWorkspace.type} size={17} />
        </span>
        <span className="workspace-switcher__text">
          <span className="workspace-switcher__name">{activeWorkspace.name}</span>
          <span className="workspace-switcher__meta">{typeLabel(activeWorkspace.type)}</span>
        </span>
        <ChevronDownIcon size={15} aria-hidden="true" />
      </button>

      {open && (
        <div className="workspace-switcher__menu" role="menu" aria-label="Switch workspace">
          <p className="workspace-switcher__menu-label">Your workspaces</p>
          <div className="workspace-switcher__list">
            {workspaces.map((item) => {
              const active = item.id === activeWorkspace.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  className={`workspace-switcher__option${active ? ' workspace-switcher__option--active' : ''}`}
                  onClick={() => handleSwitch(item)}
                >
                  <span className="workspace-switcher__option-icon">
                    <WorkspaceTypeIcon type={item.type} size={16} />
                  </span>
                  <span className="workspace-switcher__option-text">
                    <span className="workspace-switcher__option-name">{item.name}</span>
                    <span className="workspace-switcher__option-meta">{typeLabel(item.type)}</span>
                  </span>
                  {active && <CheckIcon size={15} aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <div className="workspace-switcher__divider" />

          <button
            type="button"
            role="menuitem"
            className="workspace-switcher__action"
            onClick={() => {
              setOpen(false);
              setDialog({ mode: 'create' });
            }}
          >
            <PlusIcon size={16} aria-hidden="true" />
            <span>New workspace</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="workspace-switcher__action"
            onClick={() => {
              setOpen(false);
              setDialog({ mode: 'settings', workspace: activeWorkspace });
            }}
          >
            <PencilIcon size={15} aria-hidden="true" />
            <span>Workspace settings</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="workspace-switcher__action"
            onClick={() => {
              setOpen(false);
              window.location.assign('/team');
            }}
          >
            <UserIcon size={15} aria-hidden="true" />
            <span>Team &amp; activity</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="workspace-switcher__action"
            onClick={() => {
              setOpen(false);
              window.location.assign('/developer');
            }}
          >
            <BriefcaseIcon size={15} aria-hidden="true" />
            <span>Developer &amp; API</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="workspace-switcher__action"
            onClick={() => {
              setOpen(false);
              window.location.assign('/automations');
            }}
          >
            <SparklesIcon size={15} aria-hidden="true" />
            <span>Automations</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="workspace-switcher__action"
            onClick={() => {
              setOpen(false);
              window.location.assign('/integrations');
            }}
          >
            <BriefcaseIcon size={15} aria-hidden="true" />
            <span>Integrations</span>
          </button>
        </div>
      )}

      {dialog && (
        <WorkspaceDialog
          key={`${dialog.mode}-${dialog.workspace?.id ?? 'new'}`}
          mode={dialog.mode}
          workspace={dialog.workspace ?? null}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

import Modal from './Modal.jsx';
import { CloseIcon, KeyboardIcon } from './Icons.jsx';

const SHORTCUTS = [
  { keys: ['N'], label: 'Create a new task' },
  { keys: ['/'], label: 'Focus task search' },
  { keys: ['Esc'], label: 'Close a dialog, menu or drawer' },
  { keys: ['?'], label: 'Open this shortcuts panel' },
];

export default function TasksShortcutsDialog({ open, onClose }) {
  return (
    <Modal
      open={open}
      titleId="tasks-shortcuts-title"
      onClose={onClose}
      initialFocusSelector=".modal-close"
      className="shortcuts-dialog"
    >
      <div className="shortcuts-dialog__head">
        <span className="shortcuts-dialog__icon" aria-hidden="true">
          <KeyboardIcon size={20} />
        </span>
        <div>
          <h2 id="tasks-shortcuts-title">Task shortcuts</h2>
          <p className="muted">Keep your hands on the keyboard while you plan.</p>
        </div>
        <button
          type="button"
          className="modal-close"
          aria-label="Close task shortcuts"
          onClick={onClose}
        >
          <CloseIcon size={18} />
        </button>
      </div>
      <ul className="shortcuts-list">
        {SHORTCUTS.map((shortcut) => (
          <li key={shortcut.label}>
            <span>{shortcut.label}</span>
            <span className="shortcuts-list__keys">
              {shortcut.keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

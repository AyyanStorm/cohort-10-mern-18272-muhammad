import Modal from './Modal.jsx';
import { CloseIcon, KeyboardIcon } from './Icons.jsx';

const SHORTCUTS = [
  { keys: ['N'], label: 'Create a new note' },
  { keys: ['/'], label: 'Focus search' },
  { keys: ['Esc'], label: 'Close a dialog, menu or drawer' },
  { keys: ['Ctrl/⌘', 'S'], label: 'Save the current note' },
  { keys: ['Ctrl/⌘', 'Enter'], label: 'Save the current note' },
  { keys: ['?'], label: 'Open this shortcuts panel' },
];

export default function ShortcutsDialog({ open, onClose }) {
  return (
    <Modal
      open={open}
      titleId="shortcuts-dialog-title"
      onClose={onClose}
      initialFocusSelector=".modal-close"
      className="shortcuts-dialog"
    >
      <div className="shortcuts-dialog__head">
        <span className="shortcuts-dialog__icon" aria-hidden="true">
          <KeyboardIcon size={20} />
        </span>
        <div>
          <h2 id="shortcuts-dialog-title">Keyboard shortcuts</h2>
          <p className="muted">Move around MemoSpace without leaving the keyboard.</p>
        </div>
        <button type="button" className="modal-close" aria-label="Close shortcuts" onClick={onClose}>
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

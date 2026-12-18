import { Node, mergeAttributes } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, useState } from 'react';

import { uploadAttachment } from '../api/notes.js';
import { getErrorMessage } from '../utils/errors.js';

// Small inline-image node so notes can embed images uploaded to our attachment
// endpoint. Kept local instead of adding @tiptap/extension-image.
const Image = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: 'img[src]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['img', mergeAttributes(HTMLAttributes)];
  },
});

const TOOLBAR = [
  { label: 'Bold', action: (chain) => chain.toggleBold(), isActive: (editor) => editor.isActive('bold') },
  { label: 'Italic', action: (chain) => chain.toggleItalic(), isActive: (editor) => editor.isActive('italic') },
  {
    label: 'Underline',
    action: (chain) => chain.toggleUnderline(),
    isActive: (editor) => editor.isActive('underline'),
  },
  { label: 'H2', action: (chain) => chain.toggleHeading({ level: 2 }), isActive: (editor) => editor.isActive('heading', { level: 2 }) },
  { label: 'H3', action: (chain) => chain.toggleHeading({ level: 3 }), isActive: (editor) => editor.isActive('heading', { level: 3 }) },
  {
    label: 'Bullets',
    action: (chain) => chain.toggleBulletList(),
    isActive: (editor) => editor.isActive('bulletList'),
  },
  {
    label: 'Numbers',
    action: (chain) => chain.toggleOrderedList(),
    isActive: (editor) => editor.isActive('orderedList'),
  },
  {
    label: 'Checklist',
    action: (chain) => chain.toggleTaskList(),
    isActive: (editor) => editor.isActive('taskList'),
  },
  {
    label: 'Link',
    action: (chain) => chain.extendMarkRange('link').setLink({ href: window.prompt('Link URL') || '' }),
    isActive: (editor) => editor.isActive('link'),
  },
  { label: 'Undo', action: (chain) => chain.undo(), isActive: () => false },
  { label: 'Redo', action: (chain) => chain.redo(), isActive: () => false },
];

function imageFilesFrom(dataTransfer) {
  if (!dataTransfer) return [];
  const files = Array.from(dataTransfer.files || []);
  const items = files.length
    ? files
    : Array.from(dataTransfer.items || [])
        .filter((item) => item.kind === 'file')
        .map((item) => (typeof item.getAsFile === 'function' ? item.getAsFile() : null))
        .filter(Boolean);
  return items.filter((file) => typeof file.type === 'string' && file.type.startsWith('image/'));
}

export default function RichTextEditor({ initialContent = '', onChange, noteId = null }) {
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const noteIdRef = useRef(noteId);

  useEffect(() => {
    noteIdRef.current = noteId;
  }, [noteId]);

  // Uploads one image and inserts it (at `pos` when dropping, otherwise at the
  // current selection). The placeholder stays up until every upload settles.
  async function uploadImage(view, file, pos = null) {
    if (!noteIdRef.current) {
      setUploadError('Save this note before adding images');
      return;
    }
    setUploadError('');
    setUploadingCount((count) => count + 1);
    try {
      const attachment = await uploadAttachment(noteIdRef.current, file);
      const { state } = view;
      const imageNode = state.schema.nodes.image.create({
        src: attachment.url,
        alt: file.name || 'Attached image',
      });
      const rawPos = pos ?? state.selection.from;
      const insertPos = Math.max(0, Math.min(rawPos, state.doc.content.size));
      view.dispatch(state.tr.insert(insertPos, imageNode));
    } catch (error) {
      setUploadError(getErrorMessage(error, 'Could not upload the image'));
    } finally {
      setUploadingCount((count) => Math.max(0, count - 1));
    }
  }

  const editor = useEditor({
    // StarterKit (v3) already bundles Link and Underline; configure rather than re-add them.
    // TaskList/TaskItem already ship inside @tiptap/extension-list (a StarterKit
    // dependency), so checklists need no extra editor package.
    extensions: [
      StarterKit.configure({ link: { openOnClick: false } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Image,
    ],
    content: initialContent,
    onUpdate: ({ editor: instance }) => onChange(instance.getHTML()),
    editorProps: {
      attributes: {
        class: 'rich-editor__content',
        role: 'textbox',
        'aria-label': 'Note content',
        'aria-multiline': 'true',
      },
      handlePaste: (view, event) => {
        const files = imageFilesFrom(event.clipboardData);
        if (files.length === 0) return false;
        event.preventDefault();
        (async () => {
          for (const file of files) {
            await uploadImage(view, file);
          }
        })();
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = imageFilesFrom(event.dataTransfer);
        if (files.length === 0) return false;
        event.preventDefault();
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
        const dropPos = coords?.pos ?? view.state.selection.from;
        (async () => {
          for (const file of files) {
            await uploadImage(view, file, dropPos);
          }
        })();
        return true;
      },
    },
  });

  if (!editor) {
    return <div className="rich-editor">Loading editor…</div>;
  }

  return (
    <div className="rich-editor">
      <div className="rich-editor__toolbar" role="toolbar" aria-label="Formatting">
        {TOOLBAR.map((item) => (
          <button
            key={item.label}
            type="button"
            className={item.isActive(editor) ? 'active' : ''}
            onClick={() => item.action(editor.chain().focus()).run()}
            aria-pressed={item.isActive(editor)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <EditorContent editor={editor} />
      {uploadingCount > 0 && (
        <div className="rich-editor__placeholder" role="status" data-testid="image-uploading">
          Uploading image…
        </div>
      )}
      {uploadError && (
        <p className="field-error" role="alert">
          {uploadError}
        </p>
      )}
    </div>
  );
}

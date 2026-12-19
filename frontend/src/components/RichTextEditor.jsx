import { Node, mergeAttributes } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, useState } from 'react';

import { uploadAttachment } from '../api/notes.js';
import { getErrorMessage } from '../utils/errors.js';
import { htmlToMarkdown, markdownToHtml } from '../utils/markdown.js';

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
  { label: 'H1', action: (chain) => chain.toggleHeading({ level: 1 }), isActive: (editor) => editor.isActive('heading', { level: 1 }) },
  { label: 'H2', action: (chain) => chain.toggleHeading({ level: 2 }), isActive: (editor) => editor.isActive('heading', { level: 2 }) },
  { label: 'H3', action: (chain) => chain.toggleHeading({ level: 3 }), isActive: (editor) => editor.isActive('heading', { level: 3 }) },
  {
    label: 'Strike',
    action: (chain) => chain.toggleStrike(),
    isActive: (editor) => editor.isActive('strike'),
  },
  {
    label: 'Quote',
    action: (chain) => chain.toggleBlockquote(),
    isActive: (editor) => editor.isActive('blockquote'),
  },
  {
    label: 'Code',
    action: (chain) => chain.toggleCode(),
    isActive: (editor) => editor.isActive('code'),
  },
  {
    label: 'Code block',
    action: (chain) => chain.toggleCodeBlock(),
    isActive: (editor) => editor.isActive('codeBlock'),
  },
  {
    label: 'Divider',
    action: (chain) => chain.setHorizontalRule(),
    isActive: () => false,
  },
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

function selectedTaskText(editor) {
  const { state } = editor;
  const { from, to, empty } = state.selection;
  if (!empty) {
    const text = state.doc.textBetween(from, to, ' ').trim();
    if (text) return text;
  }
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === 'taskItem') {
      const text = node.textContent.trim();
      if (text) return text;
    }
  }
  return '';
}

export default function RichTextEditor({
  initialContent = '',
  onChange,
  noteId = null,
  onCreateTask = null,
}) {
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [markdownMode, setMarkdownMode] = useState(false);
  const [markdownText, setMarkdownText] = useState('');
  const [, setSelectionTick] = useState(0);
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
    onSelectionUpdate: () => setSelectionTick((tick) => tick + 1),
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

  const taskText = onCreateTask ? selectedTaskText(editor) : '';

  function toggleMarkdownMode() {
    if (!markdownMode) {
      setMarkdownText(htmlToMarkdown(editor.getHTML()));
      setMarkdownMode(true);
      return;
    }
    const html = markdownToHtml(markdownText) || '<p></p>';
    editor.commands.setContent(html, { emitUpdate: false });
    onChange?.(editor.getHTML());
    setMarkdownMode(false);
  }

  function handleMarkdownChange(event) {
    const value = event.target.value;
    setMarkdownText(value);
    const html = markdownToHtml(value) || '<p></p>';
    editor.commands.setContent(html, { emitUpdate: false });
    onChange?.(editor.getHTML());
  }

  return (
    <div className="rich-editor">
      <div className="rich-editor__toolbar" role="toolbar" aria-label="Formatting">
        {!markdownMode &&
          TOOLBAR.map((item) => (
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
        <button
          type="button"
          className={`rich-editor__markdown-toggle${markdownMode ? ' active' : ''}`}
          aria-pressed={markdownMode}
          title={
            markdownMode
              ? 'Switch back to the rich text editor'
              : 'Edit this note as Markdown'
          }
          onClick={toggleMarkdownMode}
        >
          {markdownMode ? 'Rich text' : 'Markdown'}
        </button>
        {onCreateTask && !markdownMode && (
          <button
            type="button"
            className="rich-editor__task-create"
            disabled={!taskText}
            title={
              taskText
                ? 'Turn the selected text or checklist item into a task linked to this note'
                : 'Select text or place the cursor in a checklist item first'
            }
            onClick={() => {
              if (taskText) onCreateTask({ text: taskText });
            }}
          >
            Turn into task
          </button>
        )}
      </div>
      {markdownMode ? (
        <div className="rich-editor__markdown">
          <label className="visually-hidden" htmlFor="note-markdown-editor">
            Markdown content
          </label>
          <textarea
            id="note-markdown-editor"
            value={markdownText}
            onChange={handleMarkdownChange}
            spellCheck="false"
            placeholder="Write Markdown here — # headings, **bold**, - lists, [links](https://…), ```code```"
          />
          <p className="muted rich-editor__markdown-hint">
            Markdown is converted back to rich text as you type. Saved notes stay formatted for the
            editor and preview.
          </p>
        </div>
      ) : (
        <EditorContent editor={editor} />
      )}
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

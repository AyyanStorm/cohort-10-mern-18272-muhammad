import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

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
    label: 'Link',
    action: (chain) => chain.extendMarkRange('link').setLink({ href: window.prompt('Link URL') || '' }),
    isActive: (editor) => editor.isActive('link'),
  },
  { label: 'Undo', action: (chain) => chain.undo(), isActive: () => false },
  { label: 'Redo', action: (chain) => chain.redo(), isActive: () => false },
];

export default function RichTextEditor({ initialContent = '', onChange }) {
  const editor = useEditor({
    // StarterKit (v3) already bundles Link and Underline; configure rather than re-add them.
    extensions: [StarterKit.configure({ link: { openOnClick: false } })],
    content: initialContent,
    onUpdate: ({ editor: instance }) => onChange(instance.getHTML()),
    editorProps: {
      attributes: {
        class: 'rich-editor__content',
        role: 'textbox',
        'aria-label': 'Note content',
        'aria-multiline': 'true',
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
    </div>
  );
}

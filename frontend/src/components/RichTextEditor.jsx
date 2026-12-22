import { Color, TextStyle } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import { TableKit } from '@tiptap/extension-table';
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight';
import { Node, Extension, mergeAttributes } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import katex from 'katex';
import { createLowlight, common } from 'lowlight';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import * as Y from 'yjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import 'katex/dist/katex.min.css';

import { uploadAttachment } from '../api/notes.js';
import { createSocketCollabProvider } from '../lib/collabProvider.js';
import { getErrorMessage } from '../utils/errors.js';
import { canConvertToMarkdown, htmlToMarkdown, markdownToHtml } from '../utils/markdown.js';

const lowlight = createLowlight(common);

const CODE_LANGUAGES = [
  'plaintext',
  'javascript',
  'typescript',
  'python',
  'bash',
  'json',
  'sql',
  'html',
  'css',
  'markdown',
];

const CALLOUT_KINDS = ['info', 'warning', 'success', 'danger'];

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

// Inline equation stored as data-latex so the backend can keep it safe; the
// editor renders it with KaTeX and clicking opens a prompt to change the LaTeX.
const Equation = Node.create({
  name: 'equation',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { latex: { default: '' } };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-equation]',
        getAttrs: (element) => ({
          latex: element.getAttribute('data-latex') || element.textContent || '',
        }),
      },
    ];
  },

  renderHTML({ node }) {
    return [
      'span',
      {
        'data-equation': '',
        'data-latex': node.attrs.latex,
        class: 'equation-node',
      },
      node.attrs.latex,
    ];
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node;
      const dom = document.createElement('span');
      dom.className = 'equation-node';
      dom.dataset.equation = '';
      dom.setAttribute('contenteditable', 'false');
      dom.title = 'Click to edit equation';

      const render = (latex) => {
        dom.dataset.latex = latex || '';
        try {
          katex.render(latex || '', dom, { throwOnError: false, displayMode: false, trust: false });
        } catch {
          dom.textContent = latex || '';
        }
      };
      render(current.attrs.latex);

      dom.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const next = window.prompt('LaTeX equation', current.attrs.latex || '');
        if (next === null) return;
        const pos = getPos();
        if (typeof pos !== 'number') return;
        editor
          .chain()
          .focus()
          .command(({ tr }) => {
            tr.setNodeMarkup(pos, undefined, { ...current.attrs, latex: next.trim() });
            return true;
          })
          .run();
      });

      return {
        dom,
        update: (updated) => {
          if (updated.type.name !== 'equation') return false;
          current = updated;
          if (updated.attrs.latex !== dom.dataset.latex) render(updated.attrs.latex);
          return true;
        },
        ignoreMutation: () => true,
      };
    };
  },
});

// Callout container: a block wrapper with a semantic kind attribute.
const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return { kind: { default: 'info' } };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-callout]',
        getAttrs: (element) => ({
          kind: CALLOUT_KINDS.includes(element.getAttribute('data-callout'))
            ? element.getAttribute('data-callout')
            : 'info',
        }),
      },
    ];
  },

  renderHTML({ node }) {
    const kind = CALLOUT_KINDS.includes(node.attrs.kind) ? node.attrs.kind : 'info';
    return ['div', { 'data-callout': kind, class: `callout callout--${kind}` }, 0];
  },

  addCommands() {
    return {
      toggleCallout:
        (attrs = {}) =>
        ({ editor, commands }) => {
          if (editor.isActive(this.name)) return commands.lift(this.name);
          return commands.wrapIn(this.name, { kind: 'info', ...attrs });
        },
    };
  },
});

// Collapsible section with an editable title; the summary toggles open state
// and double-clicking it renames the section.
const Collapsible = Node.create({
  name: 'collapsible',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      title: { default: 'Details' },
      open: { default: true },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'details[data-collapsible]',
        getAttrs: (element) => ({
          title: element.querySelector('summary')?.textContent?.trim() || 'Details',
          open: element.hasAttribute('open'),
        }),
        contentElement: (element) =>
          element.querySelector('.collapsible__content') || element,
      },
    ];
  },

  renderHTML({ node }) {
    return [
      'details',
      {
        'data-collapsible': '',
        class: 'collapsible',
        open: node.attrs.open ? 'open' : null,
      },
      ['summary', { class: 'collapsible__summary' }, node.attrs.title || 'Details'],
      ['div', { class: 'collapsible__content' }, 0],
    ];
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node;
      const details = document.createElement('details');
      details.className = 'collapsible';
      details.dataset.collapsible = '';
      details.open = Boolean(current.attrs.open);

      const summary = document.createElement('summary');
      summary.className = 'collapsible__summary';
      summary.setAttribute('contenteditable', 'false');
      summary.textContent = current.attrs.title || 'Details';

      const content = document.createElement('div');
      content.className = 'collapsible__content';
      details.append(summary, content);

      const updateAttrs = (attrs) => {
        const pos = getPos();
        if (typeof pos !== 'number') return;
        editor
          .chain()
          .focus()
          .command(({ tr }) => {
            tr.setNodeMarkup(pos, undefined, { ...current.attrs, ...attrs });
            return true;
          })
          .run();
      };

      summary.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const next = !details.open;
        details.open = next;
        updateAttrs({ open: next });
      });

      summary.addEventListener('dblclick', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const next = window.prompt('Section title', current.attrs.title || 'Details');
        if (next === null) return;
        updateAttrs({ title: next.trim() || 'Details' });
      });

      return {
        dom: details,
        contentDOM: content,
        stopEvent: (event) => event.target === summary,
        update: (updated) => {
          if (updated.type.name !== 'collapsible') return false;
          current = updated;
          details.open = Boolean(updated.attrs.open);
          summary.textContent = updated.attrs.title || 'Details';
          return true;
        },
      };
    };
  },
});

// Move the top-level block containing the cursor up or down.
const BlockMove = Extension.create({
  name: 'blockMove',

  addCommands() {
    return {
      moveBlockUp:
        () =>
        ({ state, dispatch }) => {
          const { $from } = state.selection;
          if ($from.depth < 1) return false;
          const index = $from.index(0);
          if (index <= 0) return false;
          const start = $from.before(1);
          if (start < 0) return false;
          const node = state.doc.child(index);
          const previous = state.doc.child(index - 1);
          if (dispatch) {
            const offset = Math.min(state.selection.from - start, node.nodeSize - 1);
            const tr = state.tr;
            tr.delete(start, start + node.nodeSize);
            const newStart = start - previous.nodeSize;
            tr.insert(newStart, node);
            tr.setSelection(TextSelection.near(tr.doc.resolve(newStart + offset)));
            dispatch(tr.scrollIntoView());
          }
          return true;
        },
      moveBlockDown:
        () =>
        ({ state, dispatch }) => {
          const { $from } = state.selection;
          if ($from.depth < 1) return false;
          const index = $from.index(0);
          if (index >= state.doc.childCount - 1) return false;
          const start = $from.before(1);
          if (start < 0) return false;
          const node = state.doc.child(index);
          const next = state.doc.child(index + 1);
          if (dispatch) {
            const offset = Math.min(state.selection.from - start, node.nodeSize - 1);
            const tr = state.tr;
            tr.delete(start, start + node.nodeSize);
            const newStart = start + next.nodeSize;
            tr.insert(newStart, node);
            tr.setSelection(TextSelection.near(tr.doc.resolve(newStart + offset)));
            dispatch(tr.scrollIntoView());
          }
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      'Alt-ArrowUp': () => this.editor.commands.moveBlockUp(),
      'Alt-ArrowDown': () => this.editor.commands.moveBlockDown(),
    };
  },
});

function buildToolbar() {
  return [
    {
      label: 'Bold',
      action: (editor) => editor.chain().focus().toggleBold().run(),
      isActive: (editor) => editor.isActive('bold'),
    },
    {
      label: 'Italic',
      action: (editor) => editor.chain().focus().toggleItalic().run(),
      isActive: (editor) => editor.isActive('italic'),
    },
    {
      label: 'Underline',
      action: (editor) => editor.chain().focus().toggleUnderline().run(),
      isActive: (editor) => editor.isActive('underline'),
    },
    {
      label: 'H1',
      action: (editor) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
      isActive: (editor) => editor.isActive('heading', { level: 1 }),
    },
    {
      label: 'H2',
      action: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
      isActive: (editor) => editor.isActive('heading', { level: 2 }),
    },
    {
      label: 'H3',
      action: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
      isActive: (editor) => editor.isActive('heading', { level: 3 }),
    },
    {
      label: 'Strike',
      action: (editor) => editor.chain().focus().toggleStrike().run(),
      isActive: (editor) => editor.isActive('strike'),
    },
    {
      label: 'Highlight',
      action: (editor) => editor.chain().focus().toggleHighlight({ color: '#F5D76E' }).run(),
      isActive: (editor) => editor.isActive('highlight'),
    },
    {
      label: 'Quote',
      action: (editor) => editor.chain().focus().toggleBlockquote().run(),
      isActive: (editor) => editor.isActive('blockquote'),
    },
    {
      label: 'Callout',
      action: (editor) => editor.chain().focus().toggleCallout({ kind: 'info' }).run(),
      isActive: (editor) => editor.isActive('callout'),
    },
    {
      label: 'Collapsible',
      action: (editor) => {
        if (editor.isActive('collapsible')) {
          const next = window.prompt(
            'Section title',
            editor.getAttributes('collapsible').title || 'Details',
          );
          if (next === null) return;
          editor
            .chain()
            .focus()
            .updateAttributes('collapsible', { title: next.trim() || 'Details' })
            .run();
          return;
        }
        const title = window.prompt('Section title', 'Details');
        if (title === null) return;
        editor
          .chain()
          .focus()
          .insertContent({
            type: 'collapsible',
            attrs: { title: title.trim() || 'Details', open: true },
            content: [{ type: 'paragraph' }],
          })
          .command(({ tr, state }) => {
            const from = state.selection.from;
            let nearest = null;
            tr.doc.descendants((node, pos) => {
              if (node.type.name === 'collapsible') {
                if (nearest === null || Math.abs(pos - from) < Math.abs(nearest - from)) {
                  nearest = pos;
                }
              }
            });
            if (nearest !== null) {
              tr.setSelection(TextSelection.near(tr.doc.resolve(nearest + 2)));
            }
            return true;
          })
          .run();
      },
      isActive: (editor) => editor.isActive('collapsible'),
    },
    {
      label: 'Code',
      action: (editor) => editor.chain().focus().toggleCode().run(),
      isActive: (editor) => editor.isActive('code'),
    },
    {
      label: 'Code block',
      action: (editor) => editor.chain().focus().toggleCodeBlock().run(),
      isActive: (editor) => editor.isActive('codeBlock'),
    },
    {
      label: 'Equation',
      action: (editor) => {
        const next = window.prompt('LaTeX equation (for example E = mc^2)');
        if (next === null) return;
        const latex = next.trim();
        if (!latex) return;
        editor.chain().focus().insertContent({ type: 'equation', attrs: { latex } }).run();
      },
      isActive: (editor) => editor.isActive('equation'),
    },
    {
      label: 'Table',
      action: (editor) =>
        editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      isActive: (editor) => editor.isActive('table'),
    },
    {
      label: 'Move up',
      action: (editor) => editor.chain().focus().moveBlockUp().run(),
      isActive: () => false,
    },
    {
      label: 'Move down',
      action: (editor) => editor.chain().focus().moveBlockDown().run(),
      isActive: () => false,
    },
    {
      label: 'Divider',
      action: (editor) => editor.chain().focus().setHorizontalRule().run(),
      isActive: () => false,
    },
    {
      label: 'Bullets',
      action: (editor) => editor.chain().focus().toggleBulletList().run(),
      isActive: (editor) => editor.isActive('bulletList'),
    },
    {
      label: 'Numbers',
      action: (editor) => editor.chain().focus().toggleOrderedList().run(),
      isActive: (editor) => editor.isActive('orderedList'),
    },
    {
      label: 'Checklist',
      action: (editor) => editor.chain().focus().toggleTaskList().run(),
      isActive: (editor) => editor.isActive('taskList'),
    },
    {
      label: 'Link',
      action: (editor) =>
        editor
          .chain()
          .focus()
          .extendMarkRange('link')
          .setLink({ href: window.prompt('Link URL') || '' })
          .run(),
      isActive: (editor) => editor.isActive('link'),
    },
    {
      label: 'Undo',
      action: (editor) => editor.chain().focus().undo().run(),
      isActive: () => false,
    },
    {
      label: 'Redo',
      action: (editor) => editor.chain().focus().redo().run(),
      isActive: () => false,
    },
  ];
}

const TOOLBAR = buildToolbar();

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
  collab = null,
}) {
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [markdownMode, setMarkdownMode] = useState(false);
  const [markdownText, setMarkdownText] = useState('');
  const [textColor, setTextColor] = useState('#F3F0EA');
  const [highlightColor, setHighlightColor] = useState('#F5D76E');
  const [, setSelectionTick] = useState(0);
  const [blockHandle, setBlockHandle] = useState(null);
  const noteIdRef = useRef(noteId);
  const canvasRef = useRef(null);
  const dragIndexRef = useRef(null);

  const collabEnabled = Boolean(collab?.enabled && collab?.noteId && collab?.socket);
  const collabNoteId = collab?.noteId ?? null;
  const collabSocket = collab?.socket ?? null;
  const collabUser = collab?.user ?? null;
  const collabBundle = useMemo(() => {
    if (!collabEnabled) return null;
    const doc = new Y.Doc();
    const provider = createSocketCollabProvider(doc, collabSocket, collabNoteId, collabUser);
    return { doc, provider };
  }, [collabEnabled, collabNoteId, collabSocket, collabUser]);

  useEffect(
    () => () => {
      collabBundle?.provider?.destroy();
    },
    [collabBundle],
  );

  useEffect(() => {
    noteIdRef.current = noteId;
  }, [noteId]);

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

  const editor = useEditor(
    {
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false },
        codeBlock: false,
        undoRedo: !collabBundle,
      }),
      CodeBlockLowlight.configure({ lowlight, defaultLanguage: 'plaintext' }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Image,
      Equation,
      Callout,
      Collapsible,
      BlockMove,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      TableKit.configure({ table: { resizable: false } }),
      ...(collabBundle
        ? [
            Collaboration.configure({ document: collabBundle.doc, field: 'default' }),
            CollaborationCaret.configure({ provider: collabBundle.provider }),
          ]
        : []),
    ],
    content: collabBundle ? undefined : initialContent,
    onUpdate: ({ editor: instance }) => {
      onChange(instance.getHTML());
      setSelectionTick((tick) => tick + 1);
    },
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
    },
    [collabBundle],
  );

  useEffect(() => {
    if (!editor || !collabBundle) return undefined;
    const { provider, doc } = collabBundle;
    const seedIfNeeded = () => {
      if (provider.role !== 'owner') return;
      const fragment = doc.getXmlFragment('default');
      if (fragment.length === 0 && initialContent) {
        editor.commands.setContent(initialContent, { emitUpdate: true });
      }
    };
    const offSynced = provider.on('synced', seedIfNeeded);
    return offSynced;
  }, [editor, collabBundle, initialContent]);

  if (!editor) {
    return <div className="rich-editor">Loading editor…</div>;
  }

  const taskText = onCreateTask ? selectedTaskText(editor) : '';
  const inTable = editor.isActive('table');
  const inCodeBlock = editor.isActive('codeBlock');
  const inCallout = editor.isActive('callout');
  const inCollapsible = editor.isActive('collapsible');
  const activeCodeLanguage = editor.getAttributes('codeBlock').language || 'plaintext';
  const activeCalloutKind = editor.getAttributes('callout').kind || 'info';

  function toggleMarkdownMode() {
    if (!markdownMode) {
      if (!canConvertToMarkdown(editor.getHTML())) {
        toast.error(
          'Markdown mode does not support tables, equations, callouts, collapsibles or colours yet.',
        );
        return;
      }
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

  function handleTextColor(value) {
    setTextColor(value);
    editor.chain().focus().setColor(value).run();
  }

  function handleHighlightColor(value) {
    setHighlightColor(value);
    editor.chain().focus().setHighlight({ color: value }).run();
  }

  function topLevelBlocks(doc) {
    const blocks = [];
    let pos = 0;
    doc.forEach((node) => {
      blocks.push({ node, pos, size: node.nodeSize });
      pos += node.nodeSize;
    });
    return blocks;
  }

  // Move top-level block `fromIndex` before/after `toIndex`, keeping the
  // cursor inside the moved block.
  function relocateBlock(fromIndex, toIndex, after) {
    const { doc } = editor.state;
    const blocks = topLevelBlocks(doc);
    const source = blocks[fromIndex];
    const target = blocks[toIndex];
    if (!source || !target || fromIndex === toIndex) return;
    const sourceBeforeTarget = fromIndex < toIndex;
    let newPos;
    if (after) {
      newPos = sourceBeforeTarget
        ? target.pos + target.size - source.size
        : target.pos + target.size;
    } else {
      newPos = sourceBeforeTarget ? target.pos - source.size : target.pos;
    }
    const tr = editor.state.tr;
    tr.delete(source.pos, source.pos + source.size);
    tr.insert(newPos, source.node);
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(newPos + 1, tr.doc.content.size))));
    editor.view.dispatch(tr.scrollIntoView());
    setBlockHandle(null);
  }

  function blockIndexForEventTarget(event) {
    const canvas = canvasRef.current;
    if (!canvas) return -1;
    const contentEl = canvas.querySelector('.rich-editor__content');
    if (!contentEl || !contentEl.contains(event.target)) return -1;
    let node = event.target;
    while (node && node.parentElement !== contentEl) node = node.parentElement;
    if (!node) return -1;
    return Array.from(contentEl.children).indexOf(node);
  }

  function handleCanvasMouseMove(event) {
    if (markdownMode) return;
    if (event.target.closest?.('.rich-editor__block-handle')) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const contentEl = canvas.querySelector('.rich-editor__content');
    if (!contentEl) return;
    if (!contentEl.contains(event.target)) {
      setBlockHandle(null);
      return;
    }
    const index = blockIndexForEventTarget(event);
    if (index < 0 || !contentEl.children[index]) {
      setBlockHandle(null);
      return;
    }
    const blockRect = contentEl.children[index].getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    setBlockHandle((previous) =>
      previous && previous.index === index
        ? previous
        : { index, top: Math.max(0, blockRect.top - canvasRect.top) },
    );
  }

  function handleCanvasMouseLeave() {
    if (dragIndexRef.current !== null) return;
    setBlockHandle(null);
  }

  function handleBlockDragStart(event) {
    if (!blockHandle) return;
    dragIndexRef.current = blockHandle.index;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(blockHandle.index));
  }

  function handleBlockDragEnd() {
    dragIndexRef.current = null;
  }

  function handleCanvasDragOver(event) {
    if (dragIndexRef.current === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }

  function handleCanvasDrop(event) {
    if (dragIndexRef.current === null) return;
    event.preventDefault();
    const sourceIndex = dragIndexRef.current;
    dragIndexRef.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const contentEl = canvas.querySelector('.rich-editor__content');
    if (!contentEl) return;
    const pointTarget = document.elementFromPoint?.(event.clientX, event.clientY);
    const targetEl = pointTarget?.closest?.('.rich-editor__content > *');
    let targetIndex = contentEl.children.length - 1;
    let after = true;
    if (targetEl && contentEl.contains(targetEl)) {
      targetIndex = Array.from(contentEl.children).indexOf(targetEl);
      const rect = targetEl.getBoundingClientRect();
      after = event.clientY > rect.top + rect.height / 2;
    }
    relocateBlock(sourceIndex, targetIndex, after);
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
              onClick={() => item.action(editor)}
              aria-pressed={item.isActive(editor)}
            >
              {item.label}
            </button>
          ))}
        {!markdownMode && (
          <label className="rich-editor__color" title="Text colour">
            <span aria-hidden="true" style={{ color: textColor }}>
              A
            </span>
            <input
              type="color"
              aria-label="Text colour"
              value={textColor}
              onChange={(event) => handleTextColor(event.target.value)}
            />
          </label>
        )}
        {!markdownMode && (
          <label className="rich-editor__color" title="Highlight colour">
            <span
              aria-hidden="true"
              className="rich-editor__color-highlight"
              style={{ background: highlightColor }}
            />
            <input
              type="color"
              aria-label="Highlight colour"
              value={highlightColor}
              onChange={(event) => handleHighlightColor(event.target.value)}
            />
          </label>
        )}
        {!markdownMode && (
          <button
            type="button"
            onClick={() => editor.chain().focus().unsetColor().unsetHighlight().run()}
            title="Remove text and highlight colours"
          >
            Clear colour
          </button>
        )}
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

      {!markdownMode && (inTable || inCodeBlock || inCallout || inCollapsible) && (
        <div className="rich-editor__context" role="group" aria-label="Block options">
          {inCodeBlock && (
            <label className="rich-editor__context-field">
              <span>Language</span>
              <select
                aria-label="Code language"
                value={activeCodeLanguage}
                onChange={(event) =>
                  editor
                    .chain()
                    .focus()
                    .updateAttributes('codeBlock', { language: event.target.value })
                    .run()
                }
              >
                {CODE_LANGUAGES.map((language) => (
                  <option key={language} value={language}>
                    {language}
                  </option>
                ))}
              </select>
            </label>
          )}
          {inCallout && (
            <label className="rich-editor__context-field">
              <span>Callout type</span>
              <select
                aria-label="Callout type"
                value={activeCalloutKind}
                onChange={(event) =>
                  editor
                    .chain()
                    .focus()
                    .updateAttributes('callout', { kind: event.target.value })
                    .run()
                }
              >
                {CALLOUT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            </label>
          )}
          {inCollapsible && (
            <button
              type="button"
              onClick={() => {
                const next = window.prompt(
                  'Section title',
                  editor.getAttributes('collapsible').title || 'Details',
                );
                if (next === null) return;
                editor
                  .chain()
                  .focus()
                  .updateAttributes('collapsible', { title: next.trim() || 'Details' })
                  .run();
              }}
            >
              Rename section
            </button>
          )}
          {inTable && (
            <>
              <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()}>
                Add row
              </button>
              <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()}>
                Add column
              </button>
              <button type="button" onClick={() => editor.chain().focus().deleteRow().run()}>
                Delete row
              </button>
              <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()}>
                Delete column
              </button>
              <button
                type="button"
                className="rich-editor__danger"
                onClick={() => editor.chain().focus().deleteTable().run()}
              >
                Delete table
              </button>
            </>
          )}
        </div>
      )}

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
        <div
          className="rich-editor__canvas"
          ref={canvasRef}
          onMouseMove={handleCanvasMouseMove}
          onMouseLeave={handleCanvasMouseLeave}
          onDragOver={handleCanvasDragOver}
          onDrop={handleCanvasDrop}
        >
          <EditorContent editor={editor} />
          {blockHandle && !markdownMode && (
            <div
              className="rich-editor__block-handle"
              style={{ top: blockHandle.top + 4 }}
              contentEditable={false}
              aria-label="Block controls"
            >
              <span
                role="button"
                tabIndex={0}
                draggable
                className="rich-editor__block-grip"
                aria-label="Drag to reorder block"
                title="Drag to reorder block"
                onDragStart={handleBlockDragStart}
                onDragEnd={handleBlockDragEnd}
              >
                ⋮⋮
              </span>
              <button
                type="button"
                aria-label="Move this block up"
                title="Move block up"
                disabled={blockHandle.index === 0}
                onClick={() => relocateBlock(blockHandle.index, blockHandle.index - 1, false)}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label="Move this block down"
                title="Move block down"
                disabled={blockHandle.index === editor.state.doc.childCount - 1}
                onClick={() => relocateBlock(blockHandle.index, blockHandle.index + 1, true)}
              >
                ↓
              </button>
            </div>
          )}
        </div>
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

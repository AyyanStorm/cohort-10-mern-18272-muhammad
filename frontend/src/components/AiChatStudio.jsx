import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import {
  createAiConversation,
  deleteAiConversation,
  getAiConversation,
  listAiConversations,
  postAiChatMessage,
} from '../api/ai.js';
import { listFiles } from '../api/documents.js';
import { listNotes } from '../api/notes.js';
import { getErrorMessage } from '../utils/errors.js';

function fileLabel(file) {
  const path = file.file_path || file.filePath || '';
  return path.split('/').pop() || file.name || `Document #${file.id}`;
}

export default function AiChatStudio() {
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [scopeType, setScopeType] = useState('notes');
  const [notes, setNotes] = useState([]);
  const [files, setFiles] = useState([]);
  const [noteId, setNoteId] = useState('');
  const [attachmentId, setAttachmentId] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      listAiConversations().catch(() => []),
      listNotes({ limit: 50, sort: 'updated' }).catch(() => ({ notes: [] })),
      listFiles().catch(() => []),
    ]).then(([items, notesData, fileList]) => {
      if (!active) return;
      setConversations(Array.isArray(items) ? items : []);
      const availableNotes = (notesData.notes ?? []).filter((note) => !note.locked);
      setNotes(availableNotes);
      if (availableNotes.length) setNoteId(String(availableNotes[0].id));
      const list = Array.isArray(fileList) ? fileList : [];
      setFiles(list);
      if (list.length) setAttachmentId(String(list[0].id));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (endRef.current && typeof endRef.current.scrollIntoView === 'function') {
      endRef.current.scrollIntoView({ block: 'end' });
    }
  }, [messages]);

  const openConversation = async (id) => {
    setActiveId(id);
    setLoadingThread(true);
    try {
      const data = await getAiConversation(id);
      setMessages(data.messages ?? []);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not open the conversation'));
      setMessages([]);
    } finally {
      setLoadingThread(false);
    }
  };

  const handleNewChat = async () => {
    const payload = {};
    if (scopeType === 'note' && noteId) payload.noteId = Number(noteId);
    if (scopeType === 'document' && attachmentId) payload.attachmentId = Number(attachmentId);
    if (scopeType === 'note' && !noteId) {
      toast.error('Choose a note first');
      return;
    }
    if (scopeType === 'document' && !attachmentId) {
      toast.error('Choose a document first');
      return;
    }
    setBusy(true);
    try {
      const conversation = await createAiConversation(payload);
      setConversations((items) => [{ ...conversation, messageCount: 0 }, ...items]);
      setActiveId(conversation.id);
      setMessages([]);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not start a conversation'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!activeId) return;
    try {
      await deleteAiConversation(activeId);
      setConversations((items) => items.filter((item) => item.id !== activeId));
      setActiveId(null);
      setMessages([]);
      toast.success('Conversation deleted');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the conversation'));
    }
  };

  const handleSend = async (event) => {
    event.preventDefault();
    const content = question.trim();
    if (!content || !activeId) return;
    setBusy(true);
    try {
      const data = await postAiChatMessage(activeId, content);
      setMessages((items) => [...items, data.userMessage, data.assistantMessage]);
      setConversations((items) =>
        items.map((item) =>
          item.id === activeId
            ? { ...item, title: data.conversation.title, updatedAt: data.conversation.updatedAt, messageCount: (item.messageCount ?? 0) + 2 }
            : item,
        ),
      );
      setQuestion('');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not send the message'));
    } finally {
      setBusy(false);
    }
  };

  const openCitation = (citation) => {
    if (citation.noteId) navigate(`/notes/${citation.noteId}`);
  };

  return (
    <div className="ai-studio-tab-body ai-chat-layout">
      <aside className="ai-card ai-chat-sidebar">
        <div className="ai-section-head">
          <h2>Conversations</h2>
          <span className="ai-chip">{conversations.length}</span>
        </div>
        <div className="ai-form">
          <label htmlFor="ai-chat-scope">New chat about</label>
          <select id="ai-chat-scope" value={scopeType} onChange={(event) => setScopeType(event.target.value)}>
            <option value="notes">All my notes</option>
            <option value="note">One note</option>
            <option value="document">One document</option>
          </select>
          {scopeType === 'note' && (
            <>
              <label htmlFor="ai-chat-note">Note</label>
              <select id="ai-chat-note" value={noteId} onChange={(event) => setNoteId(event.target.value)}>
                {notes.length === 0 && <option value="">No notes available</option>}
                {notes.map((note) => (
                  <option key={note.id} value={note.id}>{note.title || `Untitled #${note.id}`}</option>
                ))}
              </select>
            </>
          )}
          {scopeType === 'document' && (
            <>
              <label htmlFor="ai-chat-document">Document</label>
              <select id="ai-chat-document" value={attachmentId} onChange={(event) => setAttachmentId(event.target.value)}>
                {files.length === 0 && <option value="">No documents available</option>}
                {files.map((file) => (
                  <option key={file.id} value={file.id}>{fileLabel(file)}</option>
                ))}
              </select>
            </>
          )}
          <button type="button" className="btn btn--primary" onClick={handleNewChat} disabled={busy}>
            Start new chat
          </button>
        </div>
        <ul className="ai-list">
          {conversations.length === 0 && <li className="ai-empty">No conversations yet. Start one above.</li>}
          {conversations.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`ai-chat-conversation${item.id === activeId ? ' ai-chat-conversation--active' : ''}`}
                onClick={() => openConversation(item.id)}
              >
                <strong>{item.title}</strong>
                <span className="ai-meta-line">
                  {item.kind === 'notes' ? 'All notes' : item.kind === 'note' ? 'Note chat' : 'Document chat'} · {item.messageCount ?? 0} messages
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="ai-card ai-chat-panel">
        <div className="ai-section-head">
          <div>
            <h2>{conversations.find((item) => item.id === activeId)?.title ?? 'Doc chat'}</h2>
            <p className="muted">Ask questions about your own notes and extracted documents. Answers cite the page they came from.</p>
          </div>
          {activeId && (
            <button type="button" className="btn btn--ghost" onClick={handleDelete}>Delete chat</button>
          )}
        </div>

        {!activeId ? (
          <p className="ai-empty">Start a new chat or pick an existing conversation from the list.</p>
        ) : loadingThread ? (
          <p className="ai-empty">Loading messages…</p>
        ) : (
          <>
            <div className="ai-chat-messages">
              {messages.length === 0 && <p className="ai-empty">Ask the first question about this scope.</p>}
              {messages.map((message) => (
                <div key={message.id} className={`ai-chat-message ai-chat-message--${message.role}`}>
                  <span className="ai-chat-role">{message.role === 'user' ? 'You' : 'MemoSpace AI'}</span>
                  <p>{message.content}</p>
                  {message.citations?.length > 0 && (
                    <div className="ai-actions" style={{ marginTop: 8 }}>
                      {message.citations.map((citation, index) => (
                        <button
                          key={`${message.id}-${index}`}
                          type="button"
                          className="ai-chip ai-citation-button"
                          onClick={() => openCitation(citation)}
                          disabled={!citation.noteId}
                        >
                          {citation.title || 'Source'} · p.{citation.page ?? '?'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <div ref={endRef} />
            </div>
            <form className="ai-chat-form" onSubmit={handleSend}>
              <label htmlFor="ai-chat-question" className="sr-only">Question</label>
              <textarea
                id="ai-chat-question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Ask about your notes…"
                maxLength={2000}
                rows={2}
              />
              <button type="submit" className="btn btn--primary" disabled={busy || !question.trim()}>
                {busy ? 'Thinking…' : 'Send'}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}

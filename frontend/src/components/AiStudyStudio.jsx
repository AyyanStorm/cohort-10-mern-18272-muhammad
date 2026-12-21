import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import {
  deleteStudyItem,
  generateStudySet,
  listStudyItems,
  planAiDay,
  prioritizeAiTasks,
  saveStudyItem,
  summarizeAiProject,
} from '../api/ai.js';
import { listNotes } from '../api/notes.js';
import { listProjects } from '../api/projects.js';
import { getErrorMessage } from '../utils/errors.js';

const KIND_LABELS = {
  flashcards: 'Flashcards',
  quiz: 'Quiz',
  study_guide: 'Study guide',
  mindmap: 'Mindmap',
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export default function AiStudyStudio() {
  const navigate = useNavigate();
  const [sourceType, setSourceType] = useState('note');
  const [notes, setNotes] = useState([]);
  const [noteId, setNoteId] = useState('');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [study, setStudy] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const [savedItems, setSavedItems] = useState([]);
  const [savingKind, setSavingKind] = useState('');

  const [date, setDate] = useState(todayIso);
  const [plan, setPlan] = useState(null);
  const [priorities, setPriorities] = useState(null);
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [projectSummary, setProjectSummary] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      listNotes({ limit: 50, sort: 'updated' }).catch(() => ({ notes: [] })),
      listStudyItems().catch(() => []),
      listProjects().catch(() => []),
    ]).then(([notesData, items, projectList]) => {
      if (!active) return;
      const available = (notesData.notes ?? []).filter((note) => !note.locked);
      setNotes(available);
      setSavedItems(Array.isArray(items) ? items : []);
      const list = Array.isArray(projectList) ? projectList : [];
      setProjects(list);
      if (available.length) setNoteId((current) => current || String(available[0].id));
      if (list.length) setProjectId((current) => current || String(list[0].id));
    });
    return () => {
      active = false;
    };
  }, []);

  const buildPayload = () => {
    if (sourceType === 'note') return { noteId: Number(noteId), title };
    return { text, title };
  };

  const canGenerate = sourceType === 'note' ? Boolean(noteId) : text.trim().length >= 3;

  const handleGenerate = async (event) => {
    event.preventDefault();
    if (!canGenerate) return;
    setBusy('generate');
    setError('');
    try {
      setStudy(await generateStudySet(buildPayload()));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not generate the study set'));
    } finally {
      setBusy('');
    }
  };

  const saveKind = async (kind) => {
    if (!study) return;
    const dataByKind = {
      flashcards: { flashcards: study.flashcards },
      quiz: { quiz: study.quiz },
      study_guide: { studyGuide: study.studyGuide },
      mindmap: { mindmap: study.mindmap },
    };
    setSavingKind(kind);
    try {
      const item = await saveStudyItem({
        noteId: sourceType === 'note' && noteId ? Number(noteId) : undefined,
        title: `${study.title} — ${KIND_LABELS[kind]}`.slice(0, 160),
        kind,
        data: dataByKind[kind],
      });
      setSavedItems((items) => [item, ...items]);
      toast.success(`${KIND_LABELS[kind]} saved`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the study item'));
    } finally {
      setSavingKind('');
    }
  };

  const handleDeleteSaved = async (id) => {
    try {
      await deleteStudyItem(id);
      setSavedItems((items) => items.filter((item) => item.id !== id));
      toast.success('Study item deleted');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the study item'));
    }
  };

  const handlePlan = async () => {
    setBusy('plan');
    try {
      setPlan(await planAiDay(date));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not plan the day'));
    } finally {
      setBusy('');
    }
  };

  const handlePrioritize = async () => {
    setBusy('prioritize');
    try {
      setPriorities(await prioritizeAiTasks());
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not prioritise tasks'));
    } finally {
      setBusy('');
    }
  };

  const handleProjectSummary = async () => {
    if (!projectId) return;
    setBusy('project');
    try {
      setProjectSummary(await summarizeAiProject(projectId));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not summarise the project'));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="ai-studio-tab-body">
      <section className="ai-card">
        <div className="ai-section-head">
          <div>
            <h2>Study tools</h2>
            <p className="muted">Generate flashcards, a quiz, a study guide and a mindmap from one of your notes.</p>
          </div>
        </div>
        <form className="ai-form" onSubmit={handleGenerate}>
          <div className="ai-form-row">
            <div>
              <label htmlFor="ai-study-source">Source</label>
              <select id="ai-study-source" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
                <option value="note">Note</option>
                <option value="text">Paste text</option>
              </select>
            </div>
            {sourceType === 'note' ? (
              <div>
                <label htmlFor="ai-study-note">Note</label>
                <select id="ai-study-note" value={noteId} onChange={(event) => setNoteId(event.target.value)}>
                  {notes.length === 0 && <option value="">No notes available</option>}
                  {notes.map((note) => (
                    <option key={note.id} value={note.id}>{note.title || `Untitled #${note.id}`}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="ai-study-title">Title (optional)</label>
                <input
                  id="ai-study-title"
                  type="text"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={160}
                  placeholder="Study set title"
                />
              </div>
            )}
          </div>
          {sourceType === 'text' && (
            <div>
              <label htmlFor="ai-study-text">Text</label>
              <textarea
                id="ai-study-text"
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="Paste notes or a passage to study…"
                maxLength={20000}
              />
            </div>
          )}
          <div className="ai-actions">
            <button type="submit" className="btn btn--primary" disabled={!canGenerate || Boolean(busy)}>
              {busy === 'generate' ? 'Building study set…' : 'Generate study set'}
            </button>
            <span className="ai-meta-line" style={{ margin: 0 }}>Study sets are saved only when you click a Save button.</span>
          </div>
        </form>
        {error && <p role="alert" className="form-error">{error}</p>}
        {study && (
          <div style={{ marginTop: 14 }}>
            <div className="ai-section-head">
              <div>
                <h2>{study.title}</h2>
                <p className="muted">{study.notice}</p>
              </div>
              <span className="ai-chip">{study.meta?.local ? 'Local engine' : study.meta?.provider}</span>
            </div>

            {study.flashcards?.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div className="ai-section-head">
                  <h3>Flashcards ({study.flashcards.length})</h3>
                  <button type="button" className="btn btn--ghost" onClick={() => saveKind('flashcards')} disabled={Boolean(savingKind)}>
                    {savingKind === 'flashcards' ? 'Saving…' : 'Save flashcards'}
                  </button>
                </div>
                <div className="ai-card-grid">
                  {study.flashcards.map((card, index) => (
                    <div className="ai-flashcard" key={index}>
                      <strong>{card.front}</strong>
                      <p>{card.back}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {study.quiz?.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div className="ai-section-head">
                  <h3>Quiz ({study.quiz.length})</h3>
                  <button type="button" className="btn btn--ghost" onClick={() => saveKind('quiz')} disabled={Boolean(savingKind)}>
                    {savingKind === 'quiz' ? 'Saving…' : 'Save quiz'}
                  </button>
                </div>
                <ul className="ai-list">
                  {study.quiz.map((item, index) => (
                    <li className="ai-list-item" key={index}>
                      <strong>{index + 1}. {item.question}</strong>
                      {item.options.map((option, optionIndex) => (
                        <span
                          key={optionIndex}
                          className={`ai-quiz-option${optionIndex === item.answerIndex ? ' ai-quiz-option--correct' : ''}`}
                        >
                          {String.fromCharCode(65 + optionIndex)}. {option}
                        </span>
                      ))}
                      {item.explanation && <p className="ai-meta-line">Answer: {item.options[item.answerIndex]} — {item.explanation}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {study.studyGuide && (
              <div style={{ marginTop: 14 }}>
                <div className="ai-section-head">
                  <h3>Study guide</h3>
                  <button type="button" className="btn btn--ghost" onClick={() => saveKind('study_guide')} disabled={Boolean(savingKind)}>
                    {savingKind === 'study_guide' ? 'Saving…' : 'Save study guide'}
                  </button>
                </div>
                <div className="ai-result">
                  <p>{study.studyGuide.summary}</p>
                  {study.studyGuide.sections.map((section) => (
                    <div key={section.heading}>
                      <p className="ai-stat__label">{section.heading}</p>
                      <p>{section.content}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {study.mindmap?.nodes?.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div className="ai-section-head">
                  <h3>Mindmap</h3>
                  <button type="button" className="btn btn--ghost" onClick={() => saveKind('mindmap')} disabled={Boolean(savingKind)}>
                    {savingKind === 'mindmap' ? 'Saving…' : 'Save mindmap'}
                  </button>
                </div>
                <div className="ai-result">
                  {study.mindmap.edges.map((edge) => {
                    const from = study.mindmap.nodes.find((node) => node.id === edge.from);
                    const to = study.mindmap.nodes.find((node) => node.id === edge.to);
                    return (
                      <p key={edge.id}>
                        <strong>{from?.label}</strong> → {to?.label}
                        {edge.label ? ` (${edge.label})` : ''}
                      </p>
                    );
                  })}
                  <div className="ai-actions" style={{ marginTop: 8 }}>
                    {study.mindmap.nodes.map((node) => (
                      <span className="ai-chip" key={node.id}>{node.label}</span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="ai-card">
        <div className="ai-section-head">
          <div>
            <h2>Saved study library</h2>
            <p className="muted">Saved sets are tied to your account and can be reopened or removed any time.</p>
          </div>
          <span className="ai-chip">{savedItems.length} saved</span>
        </div>
        {savedItems.length === 0 ? (
          <p className="ai-empty">No saved study items yet. Generate a set above and save the parts you want to keep.</p>
        ) : (
          <ul className="ai-list">
            {savedItems.map((item) => (
              <li className="ai-list-item" key={item.id}>
                <div className="ai-actions" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <strong>{item.title}</strong>
                    <p>{KIND_LABELS[item.kind] ?? item.kind}{item.noteId ? ` · linked to note #${item.noteId}` : ''}</p>
                  </div>
                  <button type="button" className="admin-link-button" onClick={() => handleDeleteSaved(item.id)}>Delete</button>
                </div>
                <button
                  type="button"
                  className="admin-link-button"
                  style={{ marginTop: 6 }}
                  onClick={() => item.noteId && navigate(`/notes/${item.noteId}`)}
                  disabled={!item.noteId}
                >
                  {item.noteId ? 'Open source note' : 'Saved from pasted text'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ai-card">
        <div className="ai-section-head">
          <div>
            <h2>Daily planning &amp; priorities</h2>
            <p className="muted">Suggestions only — events and tasks are never changed automatically.</p>
          </div>
        </div>
        <div className="ai-form-row">
          <div className="ai-form">
            <label htmlFor="ai-plan-date">Day to plan</label>
            <input id="ai-plan-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            <div className="ai-actions">
              <button type="button" className="btn btn--primary" onClick={handlePlan} disabled={busy === 'plan'}>
                {busy === 'plan' ? 'Planning…' : 'Plan my day'}
              </button>
              <button type="button" className="btn btn--ghost" onClick={handlePrioritize} disabled={busy === 'prioritize'}>
                {busy === 'prioritize' ? 'Sorting…' : 'Prioritize my tasks'}
              </button>
            </div>
          </div>
          <div className="ai-form">
            <label htmlFor="ai-plan-project">Project summary</label>
            <select id="ai-plan-project" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              {projects.length === 0 && <option value="">No projects available</option>}
              {projects.map((project) => (
                <option key={project.id} value={project.id}>{project.name}</option>
              ))}
            </select>
            <div className="ai-actions">
              <button type="button" className="btn btn--ghost" onClick={handleProjectSummary} disabled={!projectId || busy === 'project'}>
                {busy === 'project' ? 'Summarising…' : 'Summarize project'}
              </button>
            </div>
          </div>
        </div>

        {plan && (
          <div style={{ marginTop: 14 }}>
            <p className="ai-stat__label">Plan for {plan.date}</p>
            <div className="ai-result">{plan.summary}</div>
            {plan.priorities?.length > 0 && (
              <>
                <p className="ai-stat__label" style={{ marginTop: 10 }}>Priorities</p>
                <ul className="ai-list">
                  {plan.priorities.map((item) => (
                    <li className="ai-list-item" key={item.id}>
                      <strong>{item.title}</strong>
                      <p>{item.reason} · score {item.score}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {plan.blocks?.length > 0 && (
              <>
                <p className="ai-stat__label" style={{ marginTop: 10 }}>Suggested time blocks</p>
                <ul className="ai-list">
                  {plan.blocks.map((block, index) => (
                    <li className="ai-list-item" key={`${block.start}-${index}`}>
                      <strong>{block.title}</strong>
                      <p>{String(block.start).slice(11, 16)} – {String(block.end).slice(11, 16)} · {block.kind} · {block.reason}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="ai-meta-line">{plan.notice}</p>
          </div>
        )}

        {priorities && (
          <div style={{ marginTop: 14 }}>
            <p className="ai-stat__label">Tasks ordered by importance</p>
            {priorities.items.length === 0 ? (
              <p className="ai-empty">No active tasks to prioritise.</p>
            ) : (
              <ul className="ai-list">
                {priorities.items.map((item) => (
                  <li className="ai-list-item" key={item.id}>
                    <strong>
                      {item.title}{' '}
                      <span className={`ai-badge ai-badge--${item.priority}`}>{item.priority}</span>
                    </strong>
                    <p>{item.reason} · score {item.score}</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="ai-meta-line">{priorities.notice}</p>
          </div>
        )}

        {projectSummary && (
          <div style={{ marginTop: 14 }}>
            <p className="ai-stat__label">Project: {projectSummary.title}</p>
            <div className="ai-result">{projectSummary.summary}</div>
            {projectSummary.stats && (
              <p className="ai-meta-line">
                Progress {projectSummary.stats.progress}% · {projectSummary.stats.done}/{projectSummary.stats.total} done ·{' '}
                {projectSummary.stats.active} active · {projectSummary.stats.overdue} overdue
              </p>
            )}
            <p className="ai-meta-line">{projectSummary.notice}</p>
          </div>
        )}
      </section>
    </div>
  );
}

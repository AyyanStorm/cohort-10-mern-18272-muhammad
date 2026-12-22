import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { createTask } from '../api/tasks.js';
import {
  archiveProject,
  createProject,
  createProjectColumn,
  deleteProject,
  deleteProjectColumn,
  deleteProjectView,
  duplicateProject,
  getProject,
  listProjectTasks,
  listProjects,
  moveProjectTask,
  unarchiveProject,
  updateProject,
} from '../api/projects.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Logo from '../components/Logo.jsx';
import Modal from '../components/Modal.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import {
  ArchiveIcon,
  CheckCircleIcon,
  CloseIcon,
  CopyIcon,
  EditIcon,
  FileTextIcon,
  FolderIcon,
  PlusIcon,
  RestoreIcon,
  TrashIcon,
} from '../components/Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { NOTEBOOK_COVERS, notebookCoverStyle } from '../utils/customization.js';
import { ViewEditor, ProjectViews } from '../components/ProjectViews.jsx';
import { applyTemplate, createTemplate, listTemplates } from '../api/templates.js';

const STATUS_LABELS = { active: 'Active', paused: 'Paused', completed: 'Completed', archived: 'Archived' };

function formatDeadline(value) {
  if (!value) return 'No deadline';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function ProjectDialog({ open, project, onClose, onSaved }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [deadline, setDeadline] = useState('');
  const [color, setColor] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    Promise.resolve().then(() => {
      setName(project?.name ?? '');
      setDescription(project?.description ?? '');
      setDeadline(project?.deadline ?? '');
      setColor(project?.color ?? null);
      setSaving(false);
    });
  }, [open, project]);

  if (!open) return null;

  async function submit(event) {
    event.preventDefault();
    if (!name.trim()) {
      toast.error('Project name is required');
      return;
    }
    setSaving(true);
    try {
      const payload = { name: name.trim(), description: description.trim(), deadline: deadline || null, color };
      if (project) await updateProject(project.id, payload);
      else await createProject(payload);
      toast.success(project ? 'Project updated' : 'Project created');
      onSaved();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the project'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} titleId="project-dialog-title" onClose={onClose} initialFocusSelector=".project-form__name" className="project-dialog">
      <div className="project-dialog__head">
        <h2 id="project-dialog-title">{project ? 'Edit project' : 'New project'}</h2>
        <button type="button" className="modal-close" aria-label="Close project dialog" onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </div>
      <form className="project-form" onSubmit={submit}>
        <label htmlFor="project-name">Name</label>
        <input id="project-name" className="project-form__name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} disabled={saving} placeholder="Website launch" />
        <label htmlFor="project-description">Description</label>
        <textarea id="project-description" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} disabled={saving} placeholder="What is this project about?" />
        <label htmlFor="project-deadline">Deadline</label>
        <input id="project-deadline" type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} disabled={saving} />
        <span className="project-form__label">Colour</span>
        <div className="cover-picker" role="group" aria-label="Project colour">
          <button type="button" className={`cover-swatch cover-swatch--none${color === null ? ' cover-swatch--selected' : ''}`} onClick={() => setColor(null)} aria-pressed={color === null}>None</button>
          {NOTEBOOK_COVERS.map((cover) => (
            <button key={cover.value} type="button" className={`cover-swatch${color === cover.value ? ' cover-swatch--selected' : ''}`} style={notebookCoverStyle(cover.value)} aria-label={`${cover.label} colour`} aria-pressed={color === cover.value} onClick={() => setColor(cover.value)} />
          ))}
        </div>
        <div className="project-form__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={saving}>{project ? 'Save project' : 'Create project'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Projects() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [archivedView, setArchivedView] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [newColumnName, setNewColumnName] = useState('');
  const [activeViewId, setActiveViewId] = useState('board');
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [boardTemplates, setBoardTemplates] = useState([]);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [taskDrafts, setTaskDrafts] = useState({});
  const [dragTaskId, setDragTaskId] = useState(null);
  const [dropColumnId, setDropColumnId] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadProjects = useCallback(async (archived = archivedView) => {
    setLoading(true);
    setError('');
    try {
      const list = await listProjects({ archived: archived ? 'true' : 'false' });
      setProjects(list);
      setSelectedId((current) => (current && list.some((item) => item.id === current) ? current : list[0]?.id ?? null));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load projects'));
    } finally {
      setLoading(false);
    }
  }, [archivedView]);

  useEffect(() => {
    const timer = setTimeout(() => loadProjects(archivedView), 0);
    return () => clearTimeout(timer);
  }, [loadProjects, archivedView]);

  const loadDetail = useCallback(async (projectId) => {
    if (!projectId) {
      setDetail(null);
      setTasks([]);
      return;
    }
    setDetailLoading(true);
    try {
      const [projectData, projectTasks] = await Promise.all([getProject(projectId), listProjectTasks(projectId)]);
      setDetail(projectData);
      setTasks(projectTasks);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load the project board'));
      setDetail(null);
      setTasks([]);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      await Promise.resolve();
      if (!active) return;
      await loadDetail(selectedId);
    }
    load();
    return () => {
      active = false;
    };
  }, [selectedId, loadDetail]);

  useEffect(() => {
    let active = true;
    async function sync() {
      await Promise.resolve();
      if (!active) return;
      const views = detail?.views ?? [];
      const preferred = views.find((view) => view.isDefault);
      setActiveViewId((current) => {
        if (current === 'board') return current;
        if (views.some((view) => view.id === current)) return current;
        return preferred?.id ?? 'board';
      });
    }
    sync();
    return () => { active = false; };
  }, [detail]);

  const columns = useMemo(() => detail?.columns ?? [], [detail]);
  const project = detail?.project ?? null;
  const tasksByColumn = useMemo(() => {
    const grouped = new Map();
    for (const column of columns) grouped.set(column.id, []);
    for (const task of tasks) {
      if (task.board_column_id && grouped.has(task.board_column_id)) {
        grouped.get(task.board_column_id).push(task);
      } else if (columns.length > 0) {
        grouped.get(columns[0].id).push(task);
      }
    }
    return grouped;
  }, [columns, tasks]);

  async function refreshSelected() {
    await Promise.all([loadProjects(archivedView), loadDetail(selectedId)]);
  }

  async function handleCreateColumn(event) {
    event.preventDefault();
    const name = newColumnName.trim();
    if (!name || !selectedId) return;
    setBusy(true);
    try {
      await createProjectColumn(selectedId, { name });
      setNewColumnName('');
      toast.success('Column added');
      await loadDetail(selectedId);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add the column'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteColumn(column) {
    if (!selectedId || busy) return;
    setBusy(true);
    try {
      await deleteProjectColumn(selectedId, column.id);
      toast.success('Column deleted');
      await loadDetail(selectedId);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the column'));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddTask(event, columnId) {
    event.preventDefault();
    const title = (taskDrafts[columnId] ?? '').trim();
    if (!title || !selectedId) return;
    setBusy(true);
    try {
      await createTask({ title, project_id: selectedId, board_column_id: columnId });
      setTaskDrafts((current) => ({ ...current, [columnId]: '' }));
      toast.success('Task added');
      await refreshSelected();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add the task'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDrop(columnId) {
    if (!selectedId || !dragTaskId) return;
    const task = tasks.find((item) => item.id === dragTaskId);
    setDragTaskId(null);
    setDropColumnId(null);
    if (!task || task.board_column_id === columnId) return;
    try {
      await moveProjectTask(selectedId, task.id, columnId);
      await refreshSelected();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not move the task'));
    }
  }

  async function runProjectAction(action, successMessage) {
    if (!project || busy) return;
    setBusy(true);
    try {
      await action(project.id);
      toast.success(successMessage);
      await refreshSelected();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the project'));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteProject() {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      await deleteProject(pendingDelete.id);
      toast.success('Project deleted');
      setPendingDelete(null);
      setSelectedId(null);
      await loadProjects(archivedView);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the project'));
    } finally {
      setBusy(false);
    }
  }

  async function openTemplates() {
    setTemplatesOpen(true);
    setTemplateBusy(true);
    try {
      const templates = await listTemplates();
      setBoardTemplates(templates.filter((item) => item.kind === 'board' || item.kind === 'project'));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load templates'));
    } finally {
      setTemplateBusy(false);
    }
  }

  async function applyBoardTemplate(template) {
    setTemplateBusy(true);
    try {
      const created = await applyTemplate(template.id);
      toast.success('Project created from template');
      setTemplatesOpen(false);
      await loadProjects(archivedView);
      setSelectedId(created.project.id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not apply the template'));
    } finally {
      setTemplateBusy(false);
    }
  }

  async function saveAsTemplate() {
    if (!project || busy) return;
    setBusy(true);
    try {
      await createTemplate({
        name: `${project.name} template`,
        kind: 'board',
        description: project.description ?? '',
        data: {
          description: project.description ?? '',
          color: project.color ?? null,
          columns: columns.map((column) => ({ name: column.name, color: column.color, isDone: column.isDone, position: column.position })),
        },
      });
      toast.success('Board saved as template');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the template'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main-content" className="shell shell--dashboard projects-shell">
      <header className="app-header projects-header">
        <div className="app-header__top">
          <div className="app-header__brand">
            <button
              type="button"
              className="menu-button"
              onClick={() => navigate('/')}
              aria-label="Back to notes"
              title="Back to notes"
            >
              <FileTextIcon size={20} />
            </button>
            <Logo className="app-header__logo" size={32} onClick={() => navigate('/')} />
          </div>
          <div className="header-actions">
            <WorkspaceSwitcher variant="compact" />
            <button type="button" className="projects-header__template" onClick={openTemplates}>
              <FolderIcon size={16} />
              <span>From template</span>
            </button>
            <button type="button" className="new-note-button" onClick={() => setDialog({ project: null })}>
              <PlusIcon size={18} />
              <span>New project</span>
            </button>
          </div>
        </div>
      </header>

      <div className="projects-layout">
        <aside className="projects-sidebar" aria-label="Project list">
          <div className="projects-sidebar__head">
            <h2>Projects</h2>
            <button type="button" className={`chip-btn${!archivedView ? ' chip-btn--active' : ''}`} onClick={() => setArchivedView(false)}>Active</button>
            <button type="button" className={`chip-btn${archivedView ? ' chip-btn--active' : ''}`} onClick={() => setArchivedView(true)}>Archived</button>
          </div>
          {loading && <p className="muted">Loading projects…</p>}
          {error && <p role="alert" className="form-error">{error}</p>}
          {!loading && projects.length === 0 && (
            <p className="muted">No {archivedView ? 'archived ' : ''}projects yet. Create one to start a board.</p>
          )}
          <ul className="project-list">
            {projects.map((item) => (
              <li key={item.id}>
                <button type="button" className={`project-list__item${selectedId === item.id ? ' project-list__item--active' : ''}`} onClick={() => setSelectedId(item.id)}>
                  <span className="project-list__swatch" style={notebookCoverStyle(item.color)} />
                  <span className="project-list__body">
                    <strong>{item.name}</strong>
                    <small>{item.taskCount} {item.taskCount === 1 ? 'task' : 'tasks'} · {item.progress}%</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="projects-main" aria-label="Project board">
          {!selectedId && !loading && (
            <div className="projects-empty">
              <FolderIcon size={36} />
              <h2>Select or create a project</h2>
              <p className="muted">Projects group tasks into boards with custom columns, progress and deadlines.</p>
            </div>
          )}
          {selectedId && detailLoading && !detail && <p className="muted">Loading board…</p>}
          {project && (
            <>
              <div className="project-overview">
                <div>
                  <h1>{project.name}</h1>
                  <p className="muted">{project.description || 'No description yet.'}</p>
                  <div className="project-overview__meta">
                    <span>{STATUS_LABELS[project.status] ?? project.status}</span>
                    {detail?.overview && (
                      <>
                        <span>{detail.overview.overdue} overdue</span>
                        <span>{detail.overview.dueSoon} due soon</span>
                        <span>{detail.overview.highPriority} high priority</span>
                      </>
                    )}
                    <span>Deadline: {formatDeadline(project.deadline)}</span>
                    {project.archived && <span className="badge">Archived</span>}
                  </div>
                </div>
                <div className="project-overview__actions">
                  <button type="button" className="icon-text-btn" onClick={() => setDialog({ project })} disabled={busy}><EditIcon size={15} /> Edit</button>
                  <button type="button" className="icon-text-btn" onClick={() => runProjectAction(duplicateProject, 'Project duplicated')} disabled={busy}><CopyIcon size={15} /> Duplicate</button>
                  <button type="button" className="icon-text-btn" onClick={saveAsTemplate} disabled={busy}>Save as template</button>
                  {project.archived ? (
                    <button type="button" className="icon-text-btn" onClick={() => runProjectAction(unarchiveProject, 'Project restored')} disabled={busy}><RestoreIcon size={15} /> Restore</button>
                  ) : (
                    <button type="button" className="icon-text-btn" onClick={() => runProjectAction(archiveProject, 'Project archived')} disabled={busy}><ArchiveIcon size={15} /> Archive</button>
                  )}
                  <button type="button" className="icon-text-btn icon-text-btn--danger" onClick={() => setPendingDelete(project)} disabled={busy}><TrashIcon size={15} /> Delete</button>
                </div>
              </div>
              <div className="project-progress" aria-label={`Project progress ${project.progress}%`}>
                <div className="project-progress__track"><span style={{ width: `${project.progress}%` }} /></div>
                <span>{project.completedCount}/{project.taskCount} tasks complete · {project.progress}%</span>
              </div>
              <div className="project-view-bar" role="tablist" aria-label="Project views">
                <button type="button" role="tab" aria-selected={activeViewId === 'board'} className={`project-view-tab${activeViewId === 'board' ? ' project-view-tab--active' : ''}`} onClick={() => setActiveViewId('board')}>Board</button>
                {(detail?.views ?? []).map((view) => (
                  <button key={view.id} type="button" role="tab" aria-selected={activeViewId === view.id} className={`project-view-tab${activeViewId === view.id ? ' project-view-tab--active' : ''}`} onClick={() => setActiveViewId(view.id)}>
                    {view.name}
                    {view.isDefault && <span className="project-view-tab__star" aria-label="Default view">★</span>}
                  </button>
                ))}
                <button type="button" className="icon-text-btn project-view-bar__new" onClick={() => setViewDialogOpen(true)}><PlusIcon size={14} /> Add view</button>
              </div>
              {activeViewId === 'board' ? (
              <div className="project-board" aria-label={`${project.name} board`}>
                {columns.map((column) => (
                  <section
                    key={column.id}
                    className={`project-column${dropColumnId === column.id ? ' project-column--drop' : ''}`}
                    aria-label={column.name}
                    onDragOver={(event) => { event.preventDefault(); setDropColumnId(column.id); }}
                    onDragLeave={() => setDropColumnId((current) => (current === column.id ? null : current))}
                    onDrop={(event) => { event.preventDefault(); handleDrop(column.id); }}
                  >
                    <header className="project-column__head">
                      <span className="project-column__title">
                        {column.isDone && <CheckCircleIcon size={15} />}
                        {column.name}
                        <small>{tasksByColumn.get(column.id)?.length ?? 0}</small>
                      </span>
                      {columns.length > 1 && (
                        <button type="button" className="project-column__delete" aria-label={`Delete ${column.name} column`} onClick={() => handleDeleteColumn(column)} disabled={busy}>
                          <TrashIcon size={14} />
                        </button>
                      )}
                    </header>
                    <ul className="project-column__tasks">
                      {(tasksByColumn.get(column.id) ?? []).map((task) => (
                        <li
                          key={task.id}
                          className={`project-task${dragTaskId === task.id ? ' project-task--dragging' : ''}`}
                          draggable
                          onDragStart={(event) => { event.dataTransfer?.setData('text/plain', String(task.id)); setDragTaskId(task.id); }}
                          onDragEnd={() => { setDragTaskId(null); setDropColumnId(null); }}
                        >
                          <button type="button" className="project-task__open" onClick={() => navigate(`/tasks?status=${task.status}`)}>
                            <strong>{task.title}</strong>
                            <span className="project-task__meta">
                              {task.priority && task.priority !== 'none' ? <span className={`priority priority--${task.priority}`}>{task.priority}</span> : null}
                              {task.due_date ? <span>Due {formatDeadline(task.due_date)}</span> : null}
                              {task.subtask_count > 0 ? <span>{task.completed_subtask_count}/{task.subtask_count} subtasks</span> : null}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <form className="project-column__add" onSubmit={(event) => handleAddTask(event, column.id)}>
                      <input
                        type="text"
                        value={taskDrafts[column.id] ?? ''}
                        onChange={(event) => setTaskDrafts((current) => ({ ...current, [column.id]: event.target.value }))}
                        placeholder="Add a task…"
                        aria-label={`Add task to ${column.name}`}
                        maxLength={255}
                        disabled={busy}
                      />
                      <button type="submit" aria-label={`Add task to ${column.name}`} disabled={busy || !(taskDrafts[column.id] ?? '').trim()}>
                        <PlusIcon size={16} />
                      </button>
                    </form>
                  </section>
                ))}
                <form className="project-column project-column--new" onSubmit={handleCreateColumn}>
                  <label htmlFor="new-column-name">Add column</label>
                  <div className="project-column__add">
                    <input id="new-column-name" value={newColumnName} onChange={(event) => setNewColumnName(event.target.value)} placeholder="Column name" maxLength={80} disabled={busy} />
                    <button type="submit" aria-label="Add column" disabled={busy || !newColumnName.trim()}><PlusIcon size={16} /></button>
                  </div>
                </form>
              </div>
              ) : (
                <ProjectViews
                  projectId={project.id}
                  views={detail?.views ?? []}
                  activeViewId={activeViewId}
                  tasks={tasks}
                  columns={columns}
                  onViewUpdated={() => Promise.all([loadDetail(project.id), loadProjects(archivedView)])}
                  onDeleteView={async (viewId) => {
                    if (busy) return;
                    setBusy(true);
                    try {
                      await deleteProjectView(project.id, viewId);
                      toast.success('View deleted');
                      setActiveViewId('board');
                      await Promise.all([loadDetail(project.id), loadProjects(archivedView)]);
                    } catch (err) {
                      toast.error(getErrorMessage(err, 'Could not delete the view'));
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              )}
              {detail?.activity?.length > 0 && (
                <section className="project-activity" aria-label="Project activity">
                  <h2>Recent activity</h2>
                  <ul>
                    {detail.activity.slice(0, 6).map((entry) => (
                      <li key={entry.id}><span>{entry.action.replace('project.', '').replace('column.', 'column ').replace('task.', 'task ')}</span> {entry.detail && <em>{entry.detail}</em>}</li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </section>
      </div>

      {templatesOpen && (
        <Modal open={templatesOpen} titleId="board-templates-title" onClose={() => setTemplatesOpen(false)} className="project-dialog">
          <div className="project-dialog__head">
            <h2 id="board-templates-title">Project templates</h2>
            <button type="button" className="modal-close" aria-label="Close templates" onClick={() => setTemplatesOpen(false)}><CloseIcon size={18} /></button>
          </div>
          {templateBusy && boardTemplates.length === 0 ? (
            <p className="muted">Loading templates…</p>
          ) : boardTemplates.length === 0 ? (
            <p className="muted">No board templates yet. Open a project and choose “Save as template” to create one.</p>
          ) : (
            <ul className="project-template-list">
              {boardTemplates.map((template) => (
                <li key={template.id}>
                  <div>
                    <strong>{template.name}</strong>
                    <small>{template.description || `${template.data?.columns?.length ?? 0} columns`}</small>
                  </div>
                  <button type="button" className="btn btn--primary" disabled={templateBusy} onClick={() => applyBoardTemplate(template)}>Use template</button>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}

      {viewDialogOpen && project && (
        <ViewEditor
          open={viewDialogOpen}
          onClose={() => setViewDialogOpen(false)}
          onSaved={async (view) => {
            await Promise.all([loadDetail(project.id), loadProjects(archivedView)]);
            if (view) setActiveViewId(view.id);
          }}
          projectId={project.id}
        />
      )}
      <ProjectDialog open={Boolean(dialog)} project={dialog?.project ?? null} onClose={() => setDialog(null)} onSaved={() => loadProjects(archivedView)} />
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete project?"
        message={pendingDelete ? `“${pendingDelete.name}” and its board columns will be deleted. Tasks will stay in your task list but lose their project.` : ''}
        confirmLabel="Delete project"
        busy={busy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDeleteProject}
      />
    </main>
  );
}

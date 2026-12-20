import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { createCanvas, deleteCanvas, listCanvases, updateCanvas } from '../api/canvases.js';
import { listNotes } from '../api/notes.js';
import Logo from '../components/Logo.jsx';
import { FileTextIcon, PlusIcon, TrashIcon } from '../components/Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';

export default function Canvas() {
  const navigate = useNavigate();
  const [canvases, setCanvases] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [canvas, setCanvas] = useState(null);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('mindmap');
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [connectTo, setConnectTo] = useState('');
  const [notes, setNotes] = useState([]);
  const [busy, setBusy] = useState(false);
  const dragRef = useRef(null);
  const boardRef = useRef(null);

  const loadList = useCallback(async (selectId = null) => {
    try {
      const [list, noteList] = await Promise.all([listCanvases(), listNotes({ limit: 50, sort: 'updated' })]);
      setCanvases(list);
      setNotes(Array.isArray(noteList) ? noteList : noteList?.notes ?? []);
      setSelectedId((current) => selectId ?? current ?? list[0]?.id ?? null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load canvases'));
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (active) await loadList();
    }
    init();
    return () => { active = false; };
  }, [loadList]);

  useEffect(() => {
    let active = true;
    async function loadCanvas() {
      await Promise.resolve();
      if (!active) return;
      if (!selectedId) {
        setCanvas(null);
        setNodes([]);
        setEdges([]);
        return;
      }
      const found = canvases.find((item) => item.id === selectedId);
      if (found) {
        setCanvas(found);
        setNodes(found.data?.nodes ?? []);
        setEdges(found.data?.edges ?? []);
        setSelectedNodeId(null);
      }
    }
    loadCanvas();
    return () => { active = false; };
  }, [selectedId, canvases]);

  const selectedNode = useMemo(() => nodes.find((node) => String(node.id) === String(selectedNodeId)) ?? null, [nodes, selectedNodeId]);

  async function handleCreate(event) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const created = await createCanvas({ name: name.trim(), template });
      toast.success('Canvas created');
      setName('');
      await loadList(created.id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create canvas'));
    } finally {
      setBusy(false);
    }
  }

  function updateNode(id, patch) {
    setNodes((current) => current.map((node) => (String(node.id) === String(id) ? { ...node, ...patch } : node)));
  }

  function addNode() {
    const id = `node-${Date.now()}`;
    setNodes((current) => [...current, { id, text: 'New idea', x: 80 + (current.length % 5) * 60, y: 80 + (current.length % 4) * 50, color: null, note_id: null }]);
    setSelectedNodeId(id);
  }

  function removeNode(id) {
    setNodes((current) => current.filter((node) => String(node.id) !== String(id)));
    setEdges((current) => current.filter((edge) => String(edge.from) !== String(id) && String(edge.to) !== String(id)));
    setSelectedNodeId((current) => (String(current) === String(id) ? null : current));
  }

  function addEdge() {
    if (!selectedNodeId || !connectTo) return;
    const from = String(selectedNodeId);
    const to = String(connectTo);
    if (from === to) {
      toast.error('Choose a different node to connect');
      return;
    }
    if (edges.some((edge) => String(edge.from) === from && String(edge.to) === to)) return;
    setEdges((current) => [...current, { id: `edge-${Date.now()}`, from, to, label: '' }]);
    setConnectTo('');
  }

  function handleBoardPointerMove(event) {
    if (!dragRef.current || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(3000, event.clientX - rect.left + boardRef.current.scrollLeft - dragRef.current.offsetX));
    const y = Math.max(0, Math.min(3000, event.clientY - rect.top + boardRef.current.scrollTop - dragRef.current.offsetY));
    updateNode(dragRef.current.id, { x: Math.round(x), y: Math.round(y) });
  }

  async function saveCanvas() {
    if (!canvas) return;
    setBusy(true);
    try {
      const updated = await updateCanvas(canvas.id, { data: { nodes, edges } });
      setCanvas(updated);
      setCanvases((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      toast.success('Canvas saved');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save canvas'));
    } finally {
      setBusy(false);
    }
  }

  async function removeCanvas() {
    if (!canvas) return;
    setBusy(true);
    try {
      await deleteCanvas(canvas.id);
      toast.success('Canvas deleted');
      const next = canvases.filter((item) => item.id !== canvas.id);
      setCanvases(next);
      setSelectedId(next[0]?.id ?? null);
      setCanvas(null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete canvas'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main-content" className="shell shell--dashboard knowledge-shell">
      <header className="app-header projects-header">
        <button type="button" className="menu-btn" onClick={() => navigate('/knowledge')} aria-label="Back to knowledge hub"><FileTextIcon size={18} /><span>Knowledge</span></button>
        <div className="brand"><Logo /><span className="brand__name">Canvas</span></div>
        <div className="header-actions"><button type="button" className="btn btn--ghost" onClick={() => navigate('/knowledge/graph')}>Open graph</button></div>
      </header>
      <div className="canvas-layout">
        <aside className="knowledge-card canvas-sidebar">
          <h2>Canvases</h2>
          <form className="knowledge-form" onSubmit={handleCreate}>
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Canvas name" maxLength={120} aria-label="Canvas name" />
            <select value={template} onChange={(event) => setTemplate(event.target.value)} aria-label="Canvas template">
              <option value="mindmap">Mind map</option>
              <option value="blank">Blank canvas</option>
            </select>
            <button type="submit" className="btn btn--primary" disabled={busy || !name.trim()}><PlusIcon size={15} /> New canvas</button>
          </form>
          <ul className="knowledge-collection-list">
            {canvases.map((item) => (
              <li key={item.id}>
                <button type="button" className={`link-btn${selectedId === item.id ? ' link-btn--active' : ''}`} onClick={() => setSelectedId(item.id)}>{item.name}</button>
              </li>
            ))}
          </ul>
        </aside>
        <section className="knowledge-card canvas-main">
          {!canvas ? <p className="muted">Create or select a canvas to start mapping ideas.</p> : (
            <>
              <div className="project-view__toolbar">
                <strong>{canvas.name}</strong>
                <button type="button" className="icon-text-btn" onClick={addNode}><PlusIcon size={14} /> Add node</button>
                <button type="button" className="icon-text-btn" onClick={saveCanvas} disabled={busy}>Save canvas</button>
                <button type="button" className="icon-text-btn icon-text-btn--danger project-view__delete" onClick={removeCanvas} disabled={busy}><TrashIcon size={14} /> Delete canvas</button>
              </div>
              <div
                ref={boardRef}
                className="canvas-board"
                onPointerMove={handleBoardPointerMove}
                onPointerUp={() => { dragRef.current = null; }}
                onPointerLeave={() => { dragRef.current = null; }}
              >
                <svg className="canvas-edges" width="3000" height="2400" aria-hidden="true">
                  {edges.map((edge) => {
                    const from = nodes.find((node) => String(node.id) === String(edge.from));
                    const to = nodes.find((node) => String(node.id) === String(edge.to));
                    if (!from || !to) return null;
                    return <line key={edge.id} x1={from.x + 70} y1={from.y + 22} x2={to.x + 70} y2={to.y + 22} />;
                  })}
                </svg>
                {nodes.map((node) => (
                  <div
                    key={node.id}
                    className={`canvas-node${String(selectedNodeId) === String(node.id) ? ' canvas-node--selected' : ''}`}
                    style={{ left: node.x, top: node.y }}
                    onPointerDown={(event) => {
                      if (event.target.closest('button')) return;
                      const rect = event.currentTarget.getBoundingClientRect();
                      dragRef.current = { id: node.id, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
                      setSelectedNodeId(node.id);
                    }}
                    onClick={() => setSelectedNodeId(node.id)}
                  >
                    <span>{node.text || 'Untitled node'}</span>
                  </div>
                ))}
              </div>
              {selectedNode && (
                <div className="canvas-inspector">
                  <label htmlFor="canvas-node-text">Node text</label>
                  <input id="canvas-node-text" value={selectedNode.text} maxLength={255} onChange={(event) => updateNode(selectedNode.id, { text: event.target.value })} />
                  <label htmlFor="canvas-node-note">Linked note</label>
                  <select id="canvas-node-note" value={selectedNode.note_id ?? ''} onChange={(event) => updateNode(selectedNode.id, { note_id: event.target.value ? Number(event.target.value) : null })}>
                    <option value="">No linked note</option>
                    {notes.map((note) => <option key={note.id} value={String(note.id)}>{note.title || 'Untitled note'}</option>)}
                  </select>
                  <label htmlFor="canvas-connect">Connect to</label>
                  <div className="project-column__add">
                    <select id="canvas-connect" value={connectTo} onChange={(event) => setConnectTo(event.target.value)}>
                      <option value="">Choose node…</option>
                      {nodes.filter((node) => String(node.id) !== String(selectedNode.id)).map((node) => <option key={node.id} value={String(node.id)}>{node.text || 'Untitled node'}</option>)}
                    </select>
                    <button type="button" className="icon-text-btn" onClick={addEdge} disabled={!connectTo}>Connect</button>
                  </div>
                  <button type="button" className="icon-text-btn icon-text-btn--danger" onClick={() => removeNode(selectedNode.id)}><TrashIcon size={14} /> Delete node</button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}

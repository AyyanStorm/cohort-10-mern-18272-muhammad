import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { getGraph } from '../api/knowledge.js';
import Logo from '../components/Logo.jsx';
import { FileTextIcon } from '../components/Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';

const TYPE_LABELS = { all: 'All notes', note: 'Notes', wiki: 'Wiki pages', daily: 'Daily notes', weekly: 'Weekly notes', monthly: 'Monthly notes' };

function layoutNodes(nodes) {
  const count = nodes.length;
  const positions = new Map();
  nodes.forEach((node, index) => {
    if (count === 1) {
      positions.set(node.id, { x: 500, y: 330 });
      return;
    }
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    const radius = count > 14 ? 270 : 240;
    positions.set(node.id, {
      x: 500 + Math.cos(angle) * radius * 1.45,
      y: 330 + Math.sin(angle) * radius,
    });
  });
  return positions;
}

export default function KnowledgeGraph() {
  const navigate = useNavigate();
  const [graph, setGraph] = useState({ nodes: [], edges: [] });
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (nextType = type) => {
    setLoading(true);
    try {
      const data = await getGraph(nextType === 'all' ? {} : { type: nextType });
      setGraph(data);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load the graph'));
    } finally {
      setLoading(false);
    }
  }, [type]);

  useEffect(() => {
    let active = true;
    async function fetchGraph() {
      await Promise.resolve();
      if (active) await load(type);
    }
    fetchGraph();
    return () => { active = false; };
  }, [load, type]);

  const visibleNodes = useMemo(() => {
    const term = search.trim().toLowerCase();
    return graph.nodes.filter((node) => !term || String(node.title ?? '').toLowerCase().includes(term));
  }, [graph.nodes, search]);
  const visibleIds = useMemo(() => new Set(visibleNodes.map((node) => node.id)), [visibleNodes]);
  const edges = useMemo(() => graph.edges.filter((edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target)), [graph.edges, visibleIds]);
  const positions = useMemo(() => layoutNodes(visibleNodes), [visibleNodes]);

  return (
    <main id="main-content" className="shell shell--dashboard knowledge-shell">
      <header className="app-header projects-header">
        <button type="button" className="menu-btn" onClick={() => navigate('/knowledge')} aria-label="Back to knowledge hub"><FileTextIcon size={18} /><span>Knowledge</span></button>
        <div className="brand"><Logo /><span className="brand__name">Note graph</span></div>
        <div className="header-actions">
          <button type="button" className="btn btn--ghost" onClick={() => navigate('/knowledge/canvas')}>Open canvas</button>
        </div>
      </header>
      <section className="knowledge-card">
        <div className="project-view__toolbar">
          <label className="project-view__filter"><span>Type</span>
            <select value={type} onChange={(event) => setType(event.target.value)} aria-label="Graph note type filter">
              {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter nodes by title…" aria-label="Filter graph nodes" className="knowledge-graph__search" />
          <span className="muted">{visibleNodes.length} nodes · {edges.length} links</span>
        </div>
        {loading ? <p className="muted">Loading graph…</p> : visibleNodes.length === 0 ? (
          <p className="muted">No notes to graph yet. Create notes and link them with [[Note title]].</p>
        ) : (
          <div className="knowledge-graph" role="img" aria-label="Knowledge graph of notes and links">
            <svg viewBox="0 0 1000 660" preserveAspectRatio="xMidYMid meet">
              {edges.map((edge, index) => {
                const from = positions.get(edge.source);
                const to = positions.get(edge.target);
                if (!from || !to) return null;
                return <line key={`${edge.source}-${edge.target}-${index}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="knowledge-graph__edge" />;
              })}
              {visibleNodes.map((node) => {
                const point = positions.get(node.id);
                if (!point) return null;
                return (
                  <g key={node.id} className="knowledge-graph__node" transform={`translate(${point.x}, ${point.y})`} onClick={() => navigate(`/notes/${node.id}`)} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter') navigate(`/notes/${node.id}`); }}>
                    <circle r={node.type === 'wiki' ? 26 : 20} className={`knowledge-graph__dot knowledge-graph__dot--${node.type}`} />
                    <text y={node.type === 'wiki' ? 42 : 36} textAnchor="middle">{node.title?.slice(0, 22) || 'Untitled'}</text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </section>
    </main>
  );
}

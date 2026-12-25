import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import {
  createDatabase,
  createDatabaseProperty,
  createDatabaseRow,
  createDatabaseView,
  deleteDatabase,
  deleteDatabaseProperty,
  deleteDatabaseRow,
  deleteDatabaseView,
  exportDatabaseFile,
  getDatabase,
  getDatabaseRows,
  importDatabaseFile,
  listDatabases,
  updateDatabaseRow,
} from '../api/databases.js';
import Logo from '../components/Logo.jsx';
import {
  DownloadIcon,
  FileTextIcon,
  PlusIcon,
  TrashIcon,
} from '../components/Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { useEscapeClose } from '../utils/useEscapeClose.js';

const PROPERTY_TYPES = [
  ['text', 'Text'],
  ['number', 'Number'],
  ['date', 'Date'],
  ['checkbox', 'Checkbox'],
  ['select', 'Select'],
  ['multi_select', 'Multi-select'],
  ['url', 'URL'],
  ['email', 'Email'],
  ['status', 'Status'],
  ['relation', 'Relation'],
  ['rollup', 'Rollup'],
  ['formula', 'Formula'],
];
const VIEW_OPTIONS = [
  ['table', 'Table'],
  ['board', 'Board'],
  ['calendar', 'Calendar'],
  ['gallery', 'Gallery'],
];
const FILTER_OPS = [
  ['contains', 'contains'],
  ['equals', 'is'],
  ['not_equals', 'is not'],
  ['gt', '>'],
  ['lt', '<'],
  ['gte', '≥'],
  ['lte', '≤'],
  ['empty', 'is empty'],
  ['not_empty', 'is not empty'],
];
const AGGREGATES = [
  ['sum', 'Sum'],
  ['avg', 'Average'],
  ['min', 'Min'],
  ['max', 'Max'],
  ['count', 'Count linked rows'],
  ['percent', 'Percent filled'],
];

function displayValue(property, value) {
  if (value === null || value === undefined || value === '') return '';
  if (property.type === 'checkbox') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.join(', ');
  if (property.type === 'url') {
    try {
      return new URL(value).hostname.replace(/^www\./, '');
    } catch {
      return value;
    }
  }
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '');
  return String(value);
}

function dateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function monthLabel(year, month) {
  return new Date(Date.UTC(year, month, 1)).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function defaultGroupProperty(properties) {
  return properties.find((property) => ['status', 'select'].includes(property.type)) ?? null;
}

function RowModal({ dbId, properties, row, rows, prefill, onSave, onClose }) {
  useEscapeClose(true, onClose);
  const editable = properties.filter((property) => !['formula', 'rollup'].includes(property.type));
  const [values, setValues] = useState(() => {
    const initial = {};
    for (const property of properties) {
      const existing = row?.values?.[String(property.id)] ?? prefill?.[String(property.id)];
      if (property.type === 'checkbox') initial[String(property.id)] = Boolean(existing);
      else if (['multi_select', 'relation'].includes(property.type)) initial[String(property.id)] = Array.isArray(existing) ? existing : [];
      else initial[String(property.id)] = existing ?? '';
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [relationData, setRelationData] = useState({});

  const relationProperties = useMemo(
    () => properties.filter((property) => property.type === 'relation'),
    [properties],
  );

  useEffect(() => {
    const external = relationProperties.filter((property) => {
      const target = property.config?.databaseId;
      return target && Number(target) !== Number(dbId);
    });
    if (!external.length) return undefined;
    let active = true;
    async function load() {
      const updates = {};
      for (const property of external) {
        const targetId = Number(property.config.databaseId);
        if (updates[targetId]) continue;
        try {
          const [detail, data] = await Promise.all([getDatabase(targetId), getDatabaseRows(targetId, { limit: 500 })]);
          updates[targetId] = { properties: detail.properties ?? [], rows: data.rows ?? [] };
        } catch {
          updates[targetId] = { properties: [], rows: [] };
        }
      }
      if (active) setRelationData(updates);
    }
    load();
    return () => {
      active = false;
    };
  }, [relationProperties, dbId]);

  function setValue(propertyId, value) {
    setValues((current) => ({ ...current, [propertyId]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    const payload = {};
    for (const property of editable) {
      const raw = values[String(property.id)];
      if (property.type === 'checkbox') payload[String(property.id)] = Boolean(raw);
      else if (property.type === 'number') payload[String(property.id)] = raw === '' || raw === null ? null : Number(raw);
      else if (property.type === 'multi_select') payload[String(property.id)] = Array.isArray(raw) ? raw : [];
      else if (property.type === 'relation') payload[String(property.id)] = (Array.isArray(raw) ? raw : []).map(Number);
      else payload[String(property.id)] = raw === '' ? null : raw;
    }
    setSaving(true);
    try {
      await onSave(payload);
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the row'));
    } finally {
      setSaving(false);
    }
  }

  function relationOptions(property) {
    const targetId = Number(property.config?.databaseId || dbId);
    if (targetId === Number(dbId)) return { properties, rows };
    return relationData[targetId] ?? { properties: [], rows: [] };
  }

  function optionLabel(property, target) {
    const labelProperty = target.properties.find((candidate) => candidate.type === 'text');
    if (!labelProperty) return `Row #${property.id}`;
    const text = target.rows.find((candidate) => candidate.id === property.id)?.values?.[String(labelProperty.id)];
    return text ? String(text) : `Row #${property.id}`;
  }

  return (
    <div className="modal-backdrop modal-backdrop--blur" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal card databases-modal" role="dialog" aria-modal="true" aria-label={row ? 'Edit row' : 'New row'}>
        <div className="modal-header">
          <div>
            <h2>{row ? 'Edit row' : 'New row'}</h2>
            <p className="muted">Fields validate on save. Formula and rollup columns are computed automatically.</p>
          </div>
          <button type="button" className="ghost" onClick={onClose}>Close</button>
        </div>
        <form onSubmit={handleSubmit} className="databases-form">
          {properties.map((property) => {
            const id = String(property.id);
            const value = values[id];
            if (['formula', 'rollup'].includes(property.type)) {
              const computed = row?.values?.[id];
              return (
                <label key={id} className="databases-field">
                  <span>{property.name} <small className="muted">({property.type})</small></span>
                  <input value={computed === null || computed === undefined ? '' : displayValue(property, computed)} readOnly />
                </label>
              );
            }
            if (property.type === 'checkbox') {
              return (
                <label key={id} className="databases-check">
                  <input type="checkbox" checked={Boolean(value)} onChange={(event) => setValue(id, event.target.checked)} />
                  <span>{property.name}</span>
                </label>
              );
            }
            if (['select', 'status'].includes(property.type)) {
              return (
                <label key={id} className="databases-field">
                  <span>{property.name}</span>
                  <select value={value ?? ''} onChange={(event) => setValue(id, event.target.value)}>
                    <option value="">No value</option>
                    {(property.config?.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                </label>
              );
            }
            if (property.type === 'multi_select') {
              const selected = Array.isArray(value) ? value : [];
              return (
                <fieldset key={id} className="databases-multi">
                  <legend>{property.name}</legend>
                  <div className="databases-multi__options">
                    {(property.config?.options ?? []).map((option) => (
                      <label key={option} className="databases-check">
                        <input
                          type="checkbox"
                          checked={selected.includes(option)}
                          onChange={(event) => {
                            const next = event.target.checked
                              ? [...selected, option]
                              : selected.filter((item) => item !== option);
                            setValue(id, next);
                          }}
                        />
                        <span>{option}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              );
            }
            if (property.type === 'relation') {
              const target = relationOptions(property);
              const selected = Array.isArray(value) ? value.map(Number) : [];
              return (
                <label key={id} className="databases-field">
                  <span>{property.name} <small className="muted">(linked rows)</small></span>
                  <select
                    multiple
                    size={Math.min(5, Math.max(2, target.rows.length))}
                    value={selected.map(String)}
                    onChange={(event) => setValue(id, Array.from(event.target.selectedOptions).map((option) => Number(option.value)))}
                  >
                    {target.rows.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>{optionLabel(candidate, target)}</option>
                    ))}
                  </select>
                </label>
              );
            }
            return (
              <label key={id} className="databases-field">
                <span>{property.name}</span>
                <input
                  type={property.type === 'number' ? 'number' : property.type === 'date' ? 'date' : property.type === 'email' ? 'email' : property.type === 'url' ? 'url' : 'text'}
                  value={value ?? ''}
                  step={property.type === 'number' ? 'any' : undefined}
                  onChange={(event) => setValue(id, event.target.value)}
                  placeholder={property.type === 'url' ? 'https://…' : undefined}
                />
              </label>
            );
          })}
          <div className="modal-actions">
            <button type="button" className="ghost" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="btn btn--primary" disabled={saving}>{saving ? 'Saving…' : row ? 'Save row' : 'Add row'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Databases() {
  const navigate = useNavigate();
  const importInputRef = useRef(null);
  const [databases, setDatabases] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [rows, setRows] = useState([]);
  const [groups, setGroups] = useState(null);
  const [total, setTotal] = useState(0);
  const [views, setViews] = useState([]);
  const [viewId, setViewId] = useState('');
  const [viewType, setViewType] = useState('table');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('');
  const [direction, setDirection] = useState('asc');
  const [groupBy, setGroupBy] = useState('');
  const [filters, setFilters] = useState([]);
  const [datePropertyId, setDatePropertyId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [newDbName, setNewDbName] = useState('');
  const [newDbTemplate, setNewDbTemplate] = useState('blank');
  const [creating, setCreating] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [newViewName, setNewViewName] = useState('');
  const [form, setForm] = useState({ name: '', type: 'text', options: '', formula: '', relationDb: '', rollupRelation: '', rollupTarget: '', rollupAgg: 'sum' });
  const [busy, setBusy] = useState(false);
  const [rowModal, setRowModal] = useState(null);
  const [calendarDate, setCalendarDate] = useState(() => { const now = new Date(); return { year: now.getFullYear(), month: now.getMonth() }; });

  const openDatabase = useCallback(async (database) => {
    setSelectedId(database.id);
    setDetail(null);
    setRows([]);
    setGroups(null);
    setViewId('');
    setViews([]);
    setFilters([]);
    setPropsOpen(false);
    setViewType(database.defaultView || 'table');
    setSearch(database.viewConfig?.search || '');
    setSort(database.viewConfig?.sort ? String(database.viewConfig.sort) : '');
    setDirection(database.viewConfig?.direction || 'asc');
    setGroupBy(database.viewConfig?.groupBy ? String(database.viewConfig.groupBy) : '');
    setDatePropertyId(database.viewConfig?.datePropertyId ? String(database.viewConfig.datePropertyId) : '');
    setFilters(Array.isArray(database.viewConfig?.filters) ? database.viewConfig.filters : []);
    try {
      const data = await getDatabase(database.id);
      setDetail(data);
      setViews(data.views ?? []);
      const type = data.database.defaultView || 'table';
      setViewType(type);
      if (type === 'board' && !database.viewConfig?.groupBy) {
        const groupProperty = defaultGroupProperty(data.properties ?? []);
        if (groupProperty) setGroupBy(String(groupProperty.id));
      }
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not open that database'));
    }
  }, []);

  const loadDatabaseList = useCallback(async () => {
    const data = await listDatabases();
    setDatabases(data.databases);
    setTemplates(data.templates);
    return data;
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const data = await listDatabases();
        if (!active) return;
        setDatabases(data.databases);
        setTemplates(data.templates);
        if (data.databases[0]) await openDatabase(data.databases[0]);
      } catch (error) {
        if (active) toast.error(getErrorMessage(error, 'Could not load databases'));
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [openDatabase]);

  useEffect(() => {
    if (!selectedId) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      async function loadRows() {
        try {
          const params = {};
          if (viewId) params.viewId = viewId;
          if (search.trim()) params.search = search.trim();
          if (sort) params.sort = sort;
          params.direction = direction;
          if (groupBy) params.groupBy = groupBy;
          if (datePropertyId) params.datePropertyId = Number(datePropertyId);
          if (filters.length) {
            params.filters = JSON.stringify(
              filters.map((filter) => ({
                propertyId: Number.isFinite(Number(filter.propertyId)) ? Number(filter.propertyId) : filter.propertyId,
                op: filter.op,
                value: filter.value,
              })),
            );
          }
          const data = await getDatabaseRows(selectedId, params);
          if (!active) return;
          setRows(data.rows ?? []);
          setGroups(data.groups ?? null);
          setTotal(data.total ?? 0);
        } catch (error) {
          if (active) toast.error(getErrorMessage(error, 'Could not load rows'));
        }
      }
      loadRows();
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [selectedId, viewId, search, sort, direction, groupBy, filters, datePropertyId, reloadKey]);

  const properties = useMemo(() => detail?.properties ?? [], [detail]);
  const byId = useMemo(() => Object.fromEntries(properties.map((property) => [String(property.id), property])), [properties]);
  const database = detail?.database ?? databases.find((item) => item.id === selectedId) ?? null;
  const titleProperty = properties.find((property) => property.type === 'text') ?? properties[0] ?? null;
  const dateProperty =
    properties.find((property) => String(property.id) === String(datePropertyId)) ??
    properties.find((property) => property.type === 'date') ??
    null;
  const groupProperty = byId[String(groupBy)] ?? null;

  async function handleCreateDatabase(event) {
    event.preventDefault();
    if (!newDbName.trim() || creating) return;
    setCreating(true);
    try {
      const data = await createDatabase({ name: newDbName.trim(), template: newDbTemplate });
      setNewDbName('');
      await loadDatabaseList();
      await openDatabase(data.database);
      toast.success('Database created');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not create the database'));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteDatabase() {
    if (!database) return;
    const confirmed = typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm(`Delete "${database.name}" and all of its rows? This cannot be undone.`)
      : false;
    if (!confirmed) return;
    try {
      await deleteDatabase(database.id);
      toast.success('Database deleted');
      const data = await loadDatabaseList();
      if (data.databases[0]) {
        await openDatabase(data.databases[0]);
      } else {
        setSelectedId(null);
        setDetail(null);
        setRows([]);
        setGroups(null);
        setViews([]);
      }
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not delete the database'));
    }
  }

  async function reloadDetail() {
    if (!selectedId) return;
    const data = await getDatabase(selectedId);
    setDetail(data);
    setViews(data.views ?? []);
  }

  async function handleAddProperty(event) {
    event.preventDefault();
    if (!form.name.trim() || busy) return;
    const config = {};
    if (['select', 'status', 'multi_select'].includes(form.type)) {
      config.options = form.options.split(',').map((option) => option.trim()).filter(Boolean);
    }
    if (form.type === 'formula') config.expression = form.formula.trim();
    if (form.type === 'relation' && form.relationDb) config.databaseId = Number(form.relationDb);
    if (form.type === 'rollup') {
      config.relationPropertyId = Number(form.rollupRelation);
      config.aggregate = form.rollupAgg;
      if (form.rollupAgg !== 'count' && form.rollupTarget) config.targetPropertyId = Number(form.rollupTarget);
    }
    setBusy(true);
    try {
      await createDatabaseProperty(selectedId, { name: form.name.trim(), type: form.type, config });
      setForm({ name: '', type: 'text', options: '', formula: '', relationDb: '', rollupRelation: '', rollupTarget: '', rollupAgg: 'sum' });
      await reloadDetail();
      setReloadKey((key) => key + 1);
      toast.success('Property added');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not add the property'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteProperty(property) {
    const confirmed = typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm(`Delete the "${property.name}" column and its values?`)
      : false;
    if (!confirmed) return;
    try {
      await deleteDatabaseProperty(selectedId, property.id);
      await reloadDetail();
      setReloadKey((key) => key + 1);
      toast.success('Property deleted');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not delete the property'));
    }
  }

  async function handleSaveRow(values) {
    if (rowModal?.row) {
      await updateDatabaseRow(selectedId, rowModal.row.id, values);
      toast.success('Row updated');
    } else {
      await createDatabaseRow(selectedId, values);
      toast.success('Row added');
    }
    setReloadKey((key) => key + 1);
    loadDatabaseList().catch(() => {});
  }

  async function handleDeleteRow(row) {
    const confirmed = typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm('Delete this row?')
      : false;
    if (!confirmed) return;
    try {
      await deleteDatabaseRow(selectedId, row.id);
      setRows((current) => current.filter((item) => item.id !== row.id));
      toast.success('Row deleted');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not delete the row'));
    }
  }

  function changeViewType(next) {
    setViewType(next);
    setViewId('');
    if (next === 'board' && !groupBy && !groupProperty) {
      const candidate = defaultGroupProperty(properties);
      if (candidate) setGroupBy(String(candidate.id));
    }
    if (next === 'calendar' && !datePropertyId) {
      const candidate = properties.find((property) => property.type === 'date');
      if (candidate) setDatePropertyId(String(candidate.id));
    }
  }

  function selectSavedView(id) {
    if (!id) {
      setViewId('');
      return;
    }
    const view = views.find((item) => item.id === Number(id));
    if (!view) return;
    setViewId(String(view.id));
    setViewType(view.type || 'table');
    setSearch(view.config?.search || '');
    setSort(view.config?.sort ? String(view.config.sort) : '');
    setDirection(view.config?.direction || 'asc');
    setGroupBy(view.config?.groupBy ? String(view.config.groupBy) : '');
    setDatePropertyId(view.config?.datePropertyId ? String(view.config.datePropertyId) : '');
    setFilters(Array.isArray(view.config?.filters) ? view.config.filters : []);
  }

  async function handleSaveView(event) {
    event.preventDefault();
    if (!newViewName.trim()) return;
    try {
      const view = await createDatabaseView(selectedId, {
        name: newViewName.trim(),
        type: viewType,
        config: {
          search: search.trim(),
          sort: sort || undefined,
          direction,
          groupBy: groupBy || undefined,
          datePropertyId: datePropertyId ? Number(datePropertyId) : undefined,
          filters,
        },
      });
      setNewViewName('');
      setViews((current) => [...current, view]);
      setViewId(String(view.id));
      toast.success('View saved');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the view'));
    }
  }

  async function handleDeleteView() {
    if (!viewId) return;
    try {
      await deleteDatabaseView(selectedId, Number(viewId));
      setViews((current) => current.filter((view) => view.id !== Number(viewId)));
      setViewId('');
      toast.success('View deleted');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not delete the view'));
    }
  }

  async function handleExport(format) {
    if (!selectedId) return;
    try {
      const { blob, filename } = await exportDatabaseFile(selectedId, format);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${format.toUpperCase()}`);
    } catch (error) {
      toast.error(getErrorMessage(error, `Could not export ${format.toUpperCase()}`));
    }
  }

  async function handleImport(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !selectedId) return;
    try {
      const result = await importDatabaseFile(selectedId, file);
      setReloadKey((key) => key + 1);
      await reloadDetail();
      const extras = result.createdProperties?.length ? ` New columns: ${result.createdProperties.join(', ')}.` : '';
      const errors = result.errors?.length ? ` ${result.errors.length} issue(s): ${result.errors[0].message}` : '';
      toast.success(`Imported ${result.imported}, skipped ${result.skipped}.${extras}${errors}`);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not import that file'));
    }
  }

  function updateFilter(index, patch) {
    setFilters((current) => current.map((filter, position) => (position === index ? { ...filter, ...patch } : filter)));
    setViewId('');
  }

  const boardColumns = useMemo(() => {
    if (!groupProperty) return [];
    if (groups?.length) return groups;
    const options = groupProperty.config?.options ?? [];
    const map = new Map();
    for (const option of options) map.set(option, { value: option, label: option, rowIds: [] });
    for (const row of rows) {
      const value = row.values[String(groupProperty.id)];
      const keys = Array.isArray(value) && value.length ? value : [value ?? null];
      for (const key of keys) {
        const label = key === null || key === undefined || key === '' ? 'No value' : String(key);
        if (!map.has(label)) map.set(label, { value: key, label, rowIds: [] });
        map.get(label).rowIds.push(row.id);
      }
    }
    return [...map.values()];
  }, [groupProperty, groups, rows]);

  const calendarCells = useMemo(() => {
    const { year, month } = calendarDate;
    const firstDay = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cells = [];
    for (let index = 0; index < firstDay; index += 1) cells.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) cells.push(dateKey(year, month, day));
    return cells;
  }, [calendarDate]);

  const openRowModal = (row = null, prefill = null) => {
    setRowModal({ row, prefill });
  };

  return (
    <main id="main-content" className="shell shell--dashboard knowledge-shell databases-shell">
      <header className="app-header projects-header">
        <button type="button" className="menu-btn" onClick={() => navigate('/views')}><FileTextIcon size={18} /><span>Views</span></button>
        <div className="brand"><Logo /><span className="brand__name">Databases</span></div>
        <div className="header-actions">
          <button type="button" className="btn btn--ghost" onClick={() => navigate('/data')}>Import &amp; export</button>
        </div>
      </header>

      <div className="databases-layout">
        <aside className="knowledge-card databases-sidebar">
          <h2>Your databases</h2>
          <form className="databases-create" onSubmit={handleCreateDatabase}>
            <label htmlFor="new-db-name">New database</label>
            <input id="new-db-name" value={newDbName} onChange={(event) => setNewDbName(event.target.value)} placeholder="e.g. Reading list" maxLength={120} />
            <label htmlFor="new-db-template">Template</label>
            <select id="new-db-template" value={newDbTemplate} onChange={(event) => setNewDbTemplate(event.target.value)}>
              {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
            </select>
            <button type="submit" className="btn btn--primary" disabled={creating || !newDbName.trim()}><PlusIcon size={15} /> {creating ? 'Creating…' : 'Create database'}</button>
          </form>
          <ul className="databases-list">
            {databases.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`databases-list__item${selectedId === item.id ? ' databases-list__item--active' : ''}`}
                  onClick={() => openDatabase(item)}
                >
                  <strong>{item.name}</strong>
                  <small>{item.propertyCount} columns · {item.rowCount} rows</small>
                </button>
              </li>
            ))}
          </ul>
          {!databases.length && <p className="muted">Create a database from a template to get started.</p>}
        </aside>

        <section className="knowledge-card databases-main">
          {!database ? (
            <p className="muted">Choose or create a database to view its rows.</p>
          ) : (
            <>
              <div className="databases-header">
                <div>
                  <h2>{database.name}</h2>
                  <p className="muted">{database.description || 'Custom database'}</p>
                </div>
                <div className="databases-header__actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setPropsOpen((open) => !open)}>{propsOpen ? 'Hide columns' : 'Columns'}</button>
                  <button type="button" className="btn btn--primary" onClick={() => openRowModal()}><PlusIcon size={15} /> New row</button>
                  <button type="button" className="ghost databases-danger" onClick={handleDeleteDatabase}><TrashIcon size={15} /> Delete database</button>
                </div>
              </div>

              {propsOpen && (
                <div className="databases-properties">
                  <div className="databases-properties__list">
                    {properties.map((property) => (
                      <span key={property.id} className="databases-chip">
                        {property.name} <small>{property.type.replace('_', ' ')}</small>
                        <button type="button" aria-label={`Delete ${property.name}`} onClick={() => handleDeleteProperty(property)}>×</button>
                      </span>
                    ))}
                  </div>
                  <form className="databases-property-form" onSubmit={handleAddProperty}>
                    <input aria-label="New column name" placeholder="Column name" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} maxLength={120} />
                    <select aria-label="Column type" value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value }))}>
                      {PROPERTY_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                    {['select', 'status', 'multi_select'].includes(form.type) && (
                      <input aria-label="Column options" placeholder="Options, comma separated" value={form.options} onChange={(event) => setForm((current) => ({ ...current, options: event.target.value }))} />
                    )}
                    {form.type === 'formula' && (
                      <input aria-label="Formula expression" placeholder="e.g. DATEDIFF({Start date}, {End date})" value={form.formula} onChange={(event) => setForm((current) => ({ ...current, formula: event.target.value }))} />
                    )}
                    {form.type === 'relation' && (
                      <select aria-label="Relation target database" value={form.relationDb} onChange={(event) => setForm((current) => ({ ...current, relationDb: event.target.value }))}>
                        <option value="">This database</option>
                        {databases.filter((item) => item.id !== selectedId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </select>
                    )}
                    {form.type === 'rollup' && (
                      <>
                        <select aria-label="Rollup relation column" value={form.rollupRelation} onChange={(event) => setForm((current) => ({ ...current, rollupRelation: event.target.value }))}>
                          <option value="">Relation column…</option>
                          {properties.filter((property) => property.type === 'relation').map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
                        </select>
                        <select aria-label="Rollup aggregate" value={form.rollupAgg} onChange={(event) => setForm((current) => ({ ...current, rollupAgg: event.target.value }))}>
                          {AGGREGATES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                        {form.rollupAgg !== 'count' && (
                          <select aria-label="Rollup target column" value={form.rollupTarget} onChange={(event) => setForm((current) => ({ ...current, rollupTarget: event.target.value }))}>
                            <option value="">Target column…</option>
                            {properties.filter((property) => !['formula', 'rollup', 'relation'].includes(property.type)).map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
                          </select>
                        )}
                      </>
                    )}
                    <button type="submit" className="btn btn--primary" disabled={busy || !form.name.trim()}>Add column</button>
                  </form>
                </div>
              )}

              <div className="databases-toolbar">
                <div className="databases-view-tabs" role="tablist" aria-label="Database view">
                  {VIEW_OPTIONS.map(([value, label]) => (
                    <button key={value} type="button" role="tab" aria-selected={viewType === value} className={viewType === value ? 'active' : ''} onClick={() => changeViewType(value)}>{label}</button>
                  ))}
                </div>
                <input type="search" aria-label="Search database rows" placeholder="Search rows…" value={search} onChange={(event) => { setSearch(event.target.value); setViewId(''); }} />
                <select aria-label="Sort by" value={sort} onChange={(event) => { setSort(event.target.value); setViewId(''); }}>
                  <option value="">Sort: default</option>
                  {properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
                </select>
                <select aria-label="Sort direction" value={direction} onChange={(event) => { setDirection(event.target.value); setViewId(''); }}>
                  <option value="asc">Ascending</option>
                  <option value="desc">Descending</option>
                </select>
                <select aria-label="Group by" value={groupBy} onChange={(event) => { setGroupBy(event.target.value); setViewId(''); }}>
                  <option value="">Group: none</option>
                  {properties.filter((property) => ['select', 'status', 'checkbox', 'date'].includes(property.type)).map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
                </select>
                {viewType === 'calendar' && (
                  <select aria-label="Calendar date column" value={dateProperty ? String(dateProperty.id) : ''} onChange={(event) => { setDatePropertyId(event.target.value); setViewId(''); }}>
                    <option value="">Date column…</option>
                    {properties.filter((property) => property.type === 'date').map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
                  </select>
                )}
              </div>

              <div className="databases-views-row">
                <label className="databases-saved-view">
                  <span>Saved views</span>
                  <select aria-label="Saved view" value={viewId} onChange={(event) => selectSavedView(event.target.value)}>
                    <option value="">Current filters</option>
                    {views.map((view) => <option key={view.id} value={view.id}>{view.name} ({view.type})</option>)}
                  </select>
                </label>
                <form className="databases-save-view" onSubmit={handleSaveView}>
                  <input aria-label="New view name" placeholder="Save view as…" value={newViewName} onChange={(event) => setNewViewName(event.target.value)} maxLength={120} />
                  <button type="submit" className="ghost" disabled={!newViewName.trim()}>Save view</button>
                </form>
                {viewId && <button type="button" className="ghost databases-danger" onClick={handleDeleteView}>Delete view</button>}
                <div className="databases-io">
                  <button type="button" className="ghost" onClick={() => handleExport('csv')}><DownloadIcon size={14} /> CSV</button>
                  <button type="button" className="ghost" onClick={() => handleExport('json')}><DownloadIcon size={14} /> JSON</button>
                  <button type="button" className="ghost" onClick={() => importInputRef.current?.click()}>Import</button>
                  <input ref={importInputRef} type="file" accept=".csv,.json" className="visually-hidden" aria-label="Import CSV or JSON" onChange={handleImport} />
                </div>
              </div>

              <div className="databases-filters">
                {filters.map((filter, index) => {
                  const property = byId[String(filter.propertyId)];
                  return (
                    <div key={index} className="databases-filter-row">
                      <select aria-label="Filter column" value={filter.propertyId} onChange={(event) => updateFilter(index, { propertyId: event.target.value })}>
                        <option value="">Column…</option>
                        {properties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </select>
                      <select aria-label="Filter operator" value={filter.op} onChange={(event) => updateFilter(index, { op: event.target.value })}>
                        {FILTER_OPS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                      {!['empty', 'not_empty'].includes(filter.op) && (
                        <input aria-label="Filter value" value={filter.value ?? ''} onChange={(event) => updateFilter(index, { value: event.target.value })} placeholder="Value" type={property?.type === 'date' ? 'date' : 'text'} />
                      )}
                      <button type="button" className="ghost" aria-label="Remove filter" onClick={() => { setFilters((current) => current.filter((_, position) => position !== index)); setViewId(''); }}>×</button>
                    </div>
                  );
                })}
                <button type="button" className="ghost" onClick={() => { setFilters((current) => [...current, { propertyId: '', op: 'contains', value: '' }]); setViewId(''); }}>+ Add filter</button>
                <span className="muted">{total} row{total === 1 ? '' : 's'}</span>
              </div>

              {viewType === 'table' && (
                <div className="views-table-wrap databases-table-wrap">
                  <table className="views-table databases-table">
                    <thead>
                      <tr>
                        {properties.map((property) => <th key={property.id}>{property.name}</th>)}
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id}>
                          {properties.map((property) => {
                            const value = row.values?.[String(property.id)];
                            return (
                              <td key={property.id}>
                                {['select', 'status'].includes(property.type) && value ? <span className="databases-badge">{String(value)}</span> : displayValue(property, value)}
                                {row.formulaErrors?.[property.id] && <small className="databases-error" title={row.formulaErrors[property.id]}>formula error</small>}
                              </td>
                            );
                          })}
                          <td>
                            <div className="databases-row-actions">
                              <button type="button" className="ghost" onClick={() => openRowModal(row)}>Edit</button>
                              <button type="button" className="ghost databases-danger" aria-label={`Delete row ${row.id}`} onClick={() => handleDeleteRow(row)}><TrashIcon size={14} /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!rows.length && <p className="muted">No rows yet. Add one or import a CSV.</p>}
                </div>
              )}

              {viewType === 'board' && (
                <div className="views-board databases-board">
                  {!groupProperty && <p className="muted">Add a select, status or checkbox column and choose it under Group by to build a board.</p>}
                  {groupProperty && boardColumns.map((column) => {
                    const columnRows = rows.filter((row) => {
                      const value = row.values[String(groupProperty.id)];
                      if (Array.isArray(value)) return value.includes(column.value);
                      return value === column.value || (String(value ?? '') === String(column.value ?? '')) || (column.label === 'No value' && (value === null || value === undefined || value === ''));
                    });
                    return (
                      <div key={column.label} className="views-board__column databases-board__column">
                        <h3>{column.label} <small>{columnRows.length}</small></h3>
                        {columnRows.map((row) => (
                          <button key={row.id} type="button" className="views-board__card databases-board__card" onClick={() => openRowModal(row)}>
                            <strong>{titleProperty ? displayValue(titleProperty, row.values?.[String(titleProperty.id)]) || 'Untitled row' : `Row #${row.id}`}</strong>
                            {properties.filter((property) => property.id !== titleProperty?.id && !['checkbox'].includes(property.type)).slice(0, 3).map((property) => (
                              <span key={property.id}><small>{property.name}:</small> {displayValue(property, row.values?.[String(property.id)]) || '—'}</span>
                            ))}
                          </button>
                        ))}
                        <button type="button" className="ghost databases-board__add" onClick={() => openRowModal(null, { [String(groupProperty.id)]: column.value ?? '' })}>+ Add row</button>
                      </div>
                    );
                  })}
                </div>
              )}

              {viewType === 'calendar' && (
                <div className="databases-calendar">
                  {!dateProperty ? (
                    <p className="muted">Add a date column and pick it above to show records on the calendar.</p>
                  ) : (
                    <>
                      <div className="databases-calendar__bar">
                        <button type="button" className="ghost" onClick={() => setCalendarDate(({ year, month }) => (month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 }))}>← Prev</button>
                        <strong>{monthLabel(calendarDate.year, calendarDate.month)}</strong>
                        <button type="button" className="ghost" onClick={() => setCalendarDate(({ year, month }) => (month === 11 ? { year: year + 1, month: 0 } : { year, month: month + 1 }))}>Next →</button>
                        <button type="button" className="ghost" onClick={() => { const now = new Date(); setCalendarDate({ year: now.getFullYear(), month: now.getMonth() }); }}>Today</button>
                      </div>
                      <div className="databases-calendar__weekdays">
                        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day}>{day}</span>)}
                      </div>
                      <div className="databases-calendar__grid">
                        {calendarCells.map((key, index) => {
                          if (!key) return <div key={`empty-${index}`} className="databases-calendar__cell databases-calendar__cell--empty" />;
                          const dayRows = rows.filter((row) => String(row.values?.[String(dateProperty.id)] ?? '').startsWith(key));
                          return (
                            <div key={key} className="databases-calendar__cell">
                              <div className="databases-calendar__day"><span>{Number(key.slice(8))}</span><button type="button" className="ghost" aria-label={`Add row on ${key}`} onClick={() => openRowModal(null, { [String(dateProperty.id)]: key })}>+</button></div>
                              {dayRows.map((row) => (
                                <button key={row.id} type="button" className="databases-calendar__event" onClick={() => openRowModal(row)}>
                                  {titleProperty ? displayValue(titleProperty, row.values?.[String(titleProperty.id)]) || 'Untitled row' : `Row #${row.id}`}
                                </button>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {viewType === 'gallery' && (
                <div className="views-gallery databases-gallery">
                  {rows.map((row) => (
                    <button key={row.id} type="button" className="views-gallery__card databases-gallery__card" onClick={() => openRowModal(row)}>
                      <strong>{titleProperty ? displayValue(titleProperty, row.values?.[String(titleProperty.id)]) || 'Untitled row' : `Row #${row.id}`}</strong>
                      {properties.filter((property) => property.id !== titleProperty?.id).slice(0, 5).map((property) => (
                        <span key={property.id}><small>{property.name}:</small> {displayValue(property, row.values?.[String(property.id)]) || '—'}</span>
                      ))}
                    </button>
                  ))}
                  {!rows.length && <p className="muted">No rows yet.</p>}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {rowModal && detail && (
        <RowModal
          dbId={selectedId}
          properties={properties}
          row={rowModal.row}
          rows={rows}
          prefill={rowModal.prefill}
          onSave={handleSaveRow}
          onClose={() => setRowModal(null)}
        />
      )}
    </main>
  );
}

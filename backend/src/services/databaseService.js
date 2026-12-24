import { logger } from '../config/logger.js';
import databaseRepository from '../repositories/databaseRepository.js';
import { AppError } from '../utils/AppError.js';
import { compileFormula, evaluateFormula } from '../utils/databaseFormula.js';

const MAX_PROPERTIES = 40;
const MAX_ROWS = 2000;
const MAX_VIEWS = 30;
const MAX_TEXT = 5000;

export const DATABASE_TEMPLATES = [
  {
    id: 'blank',
    name: 'Blank database',
    icon: 'grid',
    description: 'Start with a single name column.',
    properties: [{ name: 'Name', type: 'text' }],
  },
  {
    id: 'tasks',
    name: 'Task tracker',
    icon: 'check',
    description: 'Status, priority and due dates for a simple workflow.',
    properties: [
      { name: 'Name', type: 'text' },
      { name: 'Status', type: 'status', config: { options: ['Todo', 'In progress', 'Done'] } },
      { name: 'Priority', type: 'select', config: { options: ['Low', 'Medium', 'High'] } },
      { name: 'Due date', type: 'date' },
      { name: 'Done', type: 'checkbox' },
    ],
  },
  {
    id: 'reading',
    name: 'Reading list',
    icon: 'book',
    description: 'Track books, authors and reading status.',
    properties: [
      { name: 'Title', type: 'text' },
      { name: 'Author', type: 'text' },
      { name: 'Status', type: 'status', config: { options: ['Want to read', 'Reading', 'Finished'] } },
      { name: 'Rating', type: 'number' },
      { name: 'Link', type: 'url' },
    ],
  },
  {
    id: 'crm',
    name: 'Contact list',
    icon: 'users',
    description: 'People, companies and pipeline stage.',
    properties: [
      { name: 'Name', type: 'text' },
      { name: 'Email', type: 'email' },
      { name: 'Company', type: 'text' },
      { name: 'Stage', type: 'status', config: { options: ['Lead', 'Contacted', 'Customer'] } },
      { name: 'Website', type: 'url' },
    ],
  },
  {
    id: 'projects',
    name: 'Project tracker',
    icon: 'folder',
    description: 'Dates, budget and a formula column for project length.',
    properties: [
      { name: 'Name', type: 'text' },
      { name: 'Status', type: 'status', config: { options: ['Planned', 'Active', 'Done'] } },
      { name: 'Budget', type: 'number' },
      { name: 'Start date', type: 'date' },
      { name: 'End date', type: 'date' },
      { name: 'Days', type: 'formula', config: { expression: 'DATEDIFF({Start date}, {End date})' } },
    ],
  },
];
const TEMPLATE_MAP = new Map(DATABASE_TEMPLATES.map((template) => [template.id, template]));

function ensureDatabase(database) {
  if (!database) throw new AppError('Database not found', 404, 'DATABASE_NOT_FOUND');
  return database;
}

function ensureProperty(property) {
  if (!property) throw new AppError('Property not found', 404, 'PROPERTY_NOT_FOUND');
  return property;
}

function ensureRow(row) {
  if (!row) throw new AppError('Row not found', 404, 'ROW_NOT_FOUND');
  return row;
}

function ensureView(view) {
  if (!view) throw new AppError('View not found', 404, 'DATABASE_VIEW_NOT_FOUND');
  return view;
}

function isValidDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  const [year, month, day] = String(value).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function normalizeConfig(type, config, propertyName) {
  const next = { ...(config ?? {}) };
  if (['select', 'status', 'multi_select'].includes(type)) {
    const options = Array.isArray(next.options)
      ? next.options.map((option) => String(option).trim()).filter(Boolean)
      : [];
    if (!options.length) {
      throw new AppError(
        `${propertyName}: add at least one option for a ${type.replace('_', ' ')} property`,
        400,
        'VALIDATION_ERROR',
      );
    }
    const seen = new Set();
    const unique = [];
    for (const option of options) {
      const key = option.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(option.slice(0, 80));
    }
    next.options = unique;
  }
  if (type === 'formula') {
    try {
      compileFormula(next.expression);
    } catch (error) {
      throw new AppError(`${propertyName}: ${error.message}`, 400, 'INVALID_FORMULA');
    }
  }
  if (type === 'relation' && next.databaseId !== undefined && next.databaseId !== null) {
    const id = Number(next.databaseId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(`${propertyName}: invalid relation database`, 400, 'VALIDATION_ERROR');
    }
    next.databaseId = id;
  }
  if (type === 'rollup') {
    if (!Number.isInteger(Number(next.relationPropertyId)) || Number(next.relationPropertyId) <= 0) {
      throw new AppError(`${propertyName}: choose a relation property to roll up`, 400, 'VALIDATION_ERROR');
    }
    next.relationPropertyId = Number(next.relationPropertyId);
    const aggregate = next.aggregate || 'count';
    if (!['sum', 'avg', 'min', 'max', 'count', 'percent'].includes(aggregate)) {
      throw new AppError(`${propertyName}: invalid rollup aggregate`, 400, 'VALIDATION_ERROR');
    }
    next.aggregate = aggregate;
    if (aggregate !== 'count') {
      if (!Number.isInteger(Number(next.targetPropertyId)) || Number(next.targetPropertyId) <= 0) {
        throw new AppError(`${propertyName}: choose a target property for the rollup`, 400, 'VALIDATION_ERROR');
      }
      next.targetPropertyId = Number(next.targetPropertyId);
    }
  }
  return next;
}

function valueKey(property) {
  return String(property.id);
}

function relationTargetIds(property, ownDatabaseId) {
  return property.config?.databaseId ?? ownDatabaseId;
}

function normalizeCellValue(property, raw, context = {}) {
  const { ownDatabaseId } = context;
  const label = property.name;
  if (['formula', 'rollup'].includes(property.type)) return undefined;
  if (raw === null || raw === undefined || raw === '') {
    return property.type === 'multi_select' || property.type === 'relation' ? [] : null;
  }
  switch (property.type) {
    case 'text': {
      const text = String(raw).trim().slice(0, MAX_TEXT);
      return text || null;
    }
    case 'number': {
      const number = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, '').trim());
      if (!Number.isFinite(number)) {
        throw new AppError(`${label} must be a number`, 400, 'VALIDATION_ERROR');
      }
      return number;
    }
    case 'date': {
      const value = String(raw).slice(0, 10);
      if (!isValidDateKey(value)) {
        throw new AppError(`${label} must be a valid date (YYYY-MM-DD)`, 400, 'VALIDATION_ERROR');
      }
      return value;
    }
    case 'checkbox':
      if (typeof raw === 'boolean') return raw;
      return ['true', '1', 'yes', 'on'].includes(String(raw).toLowerCase());
    case 'select':
    case 'status': {
      const value = String(raw);
      const options = property.config?.options ?? [];
      if (!options.includes(value)) {
        throw new AppError(`${label} must be one of: ${options.join(', ')}`, 400, 'VALIDATION_ERROR');
      }
      return value;
    }
    case 'multi_select': {
      const values = Array.isArray(raw) ? raw.map(String) : String(raw).split(';');
      const options = property.config?.options ?? [];
      const unique = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
      for (const value of unique) {
        if (!options.includes(value)) {
          throw new AppError(`${label} contains an unknown option "${value}"`, 400, 'VALIDATION_ERROR');
        }
      }
      return unique.slice(0, 50);
    }
    case 'url': {
      const value = String(raw).trim();
      if (value.length > 2000) throw new AppError(`${label} is too long`, 400, 'VALIDATION_ERROR');
      let url;
      try {
        url = new URL(value);
      } catch {
        throw new AppError(`${label} must be a valid URL`, 400, 'VALIDATION_ERROR');
      }
      if (!['http:', 'https:'].includes(url.protocol)) {
        throw new AppError(`${label} must start with http:// or https://`, 400, 'VALIDATION_ERROR');
      }
      return url.toString();
    }
    case 'email': {
      const value = String(raw).trim().toLowerCase();
      if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        throw new AppError(`${label} must be a valid email address`, 400, 'VALIDATION_ERROR');
      }
      return value;
    }
    case 'relation': {
      const values = Array.isArray(raw)
        ? raw
        : String(raw)
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean);
      const ids = [...new Set(values.map((value) => Number(value)))].filter((value) =>
        Number.isInteger(value) && value > 0,
      );
      if (ids.length !== new Set(values.map((value) => Number(value))).size) {
        throw new AppError(`${label} has an invalid linked row`, 400, 'VALIDATION_ERROR');
      }
      if (ids.length > 50) {
        throw new AppError(`${label} can link up to 50 rows`, 400, 'VALIDATION_ERROR');
      }
      context.relationChecks?.push({ property, ids, targetDatabaseId: relationTargetIds(property, ownDatabaseId) });
      return ids;
    }
    default:
      throw new AppError(`${label} has an unsupported type`, 400, 'VALIDATION_ERROR');
  }
}

async function assertRelationsOwned(userId, checks) {
  for (const check of checks) {
    if (!check.ids.length) continue;
    const rows = await databaseRepository.findOwnedRowsByIds(
      check.ids,
      userId,
      check.targetDatabaseId,
    );
    if (rows.length !== check.ids.length) {
      throw new AppError(
        `${check.property.name}: one or more linked rows do not exist`,
        400,
        'VALIDATION_ERROR',
      );
    }
  }
}

function validateRowValues(properties, input, context) {
  const source = input && typeof input === 'object' ? input : {};
  const values = {};
  const relationChecks = [];
  const nextContext = { ...context, relationChecks };
  for (const property of properties) {
    const key = valueKey(property);
    const raw = source[key] ?? source[property.name];
    const normalized = normalizeCellValue(property, raw, nextContext);
    if (normalized !== undefined) values[key] = normalized;
  }
  return { values, relationChecks };
}

async function validateAndSaveRowValues(userId, databaseId, properties, input) {
  const { values, relationChecks } = validateRowValues(properties, input, {
    ownDatabaseId: databaseId,
    userId,
  });
  await assertRelationsOwned(userId, relationChecks);
  return values;
}

async function computeRows(userId, databaseId, properties, rawRows) {
  const rows = rawRows.map((row) => ({ ...row, values: { ...(row.values ?? {}) } }));
  const allIds = new Set();
  const rollups = properties.filter((property) => property.type === 'rollup');
  const relationByPropertyId = new Map(
    properties.filter((property) => property.type === 'relation').map((p) => [p.id, p]),
  );
  for (const property of rollups) {
    const relation = relationByPropertyId.get(property.config?.relationPropertyId);
    if (!relation) continue;
    for (const row of rows) {
      const linked = row.values[String(relation.id)];
      if (Array.isArray(linked)) linked.forEach((id) => allIds.add(Number(id)));
    }
  }
  const relatedById = new Map();
  if (allIds.size) {
    const related = await databaseRepository.findRowsByIds([...allIds], userId);
    related.forEach((row) => relatedById.set(row.id, row));
  }

  for (const property of rollups) {
    const relation = relationByPropertyId.get(property.config?.relationPropertyId);
    const aggregate = property.config?.aggregate ?? 'count';
    const targetDb = relation ? relationTargetIds(relation, databaseId) : databaseId;
    const targetProps =
      targetDb === databaseId
        ? properties
        : await databaseRepository.listProperties(targetDb, userId);
    const targetProp = property.config?.targetPropertyId
      ? targetProps.find((candidate) => candidate.id === Number(property.config.targetPropertyId)) ?? null
      : null;
    if (!relation) continue;
    for (const row of rows) {
      const linked = row.values[String(relation.id)];
      const ids = Array.isArray(linked) ? linked : [];
      const items = ids
        .map((id) => {
          const found = relatedById.get(Number(id));
          if (!found) return null;
          if (targetDb !== databaseId && found.databaseId !== targetDb) return null;
          return found;
        })
        .filter(Boolean);
      if (aggregate === 'count') {
        row.values[String(property.id)] = items.length;
        continue;
      }
      const values = items
        .map((item) => (targetProp ? item.values[String(targetProp.id)] : null))
        .filter((value) => value !== null && value !== undefined && value !== '');
      const numeric = values.map(Number).filter(Number.isFinite);
      if (aggregate === 'sum') {
        row.values[String(property.id)] = numeric.reduce((total, value) => total + value, 0);
      } else if (aggregate === 'avg') {
        row.values[String(property.id)] = numeric.length
          ? numeric.reduce((total, value) => total + value, 0) / numeric.length
          : null;
      } else if (aggregate === 'min') {
        row.values[String(property.id)] = numeric.length ? Math.min(...numeric) : null;
      } else if (aggregate === 'max') {
        row.values[String(property.id)] = numeric.length ? Math.max(...numeric) : null;
      } else if (aggregate === 'percent') {
        row.values[String(property.id)] = values.length
          ? Math.round((numeric.length / values.length) * 100)
          : null;
      }
    }
  }

  const formulaProperties = properties.filter((property) => property.type === 'formula');
  const compiled = new Map();
  for (const property of formulaProperties) {
    try {
      compiled.set(property.id, compileFormula(property.config?.expression));
    } catch {
      compiled.set(property.id, null);
    }
  }
  for (const row of rows) {
    // Two passes let formulas reference other formula columns regardless of order.
    for (let pass = 0; pass < 2; pass += 1) {
      const scope = {};
      for (const property of properties) {
        scope[property.name] = row.values[String(property.id)] ?? null;
      }
      for (const property of formulaProperties) {
        const ast = compiled.get(property.id);
        if (!ast) {
          row.values[String(property.id)] = null;
          row.formulaErrors = { ...(row.formulaErrors ?? {}), [property.id]: 'Invalid formula' };
          continue;
        }
        try {
          row.values[String(property.id)] = evaluateFormula(ast, scope);
          scope[property.name] = row.values[String(property.id)];
        } catch (error) {
          row.values[String(property.id)] = null;
          row.formulaErrors = { ...(row.formulaErrors ?? {}), [property.id]: error.message };
        }
      }
    }
  }
  return rows;
}

function propertyByNameOrId(properties, key) {
  if (key === null || key === undefined || key === '') return null;
  const text = String(key);
  return (
    properties.find((property) => String(property.id) === text) ||
    properties.find((property) => property.name.toLowerCase() === text.toLowerCase()) ||
    null
  );
}

function displayValue(value) {
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return value ?? '';
}

function compareValues(left, right) {
  if (left === null || left === undefined || left === '') return 1;
  if (right === null || right === undefined || right === '') return -1;
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  if (typeof left === 'boolean' && typeof right === 'boolean') return Number(left) - Number(right);
  return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: 'base' });
}

function matchesFilter(actual, op, expected) {
  const actualText = displayValue(actual).toLowerCase();
  const expectedText = displayValue(expected).toLowerCase();
  switch (op) {
    case 'contains':
      return actualText.includes(expectedText);
    case 'equals':
      return actualText === expectedText;
    case 'not_equals':
      return actualText !== expectedText;
    case 'gt':
      return compareValues(actual, expected) > 0;
    case 'lt':
      return compareValues(actual, expected) < 0;
    case 'gte':
      return compareValues(actual, expected) >= 0;
    case 'lte':
      return compareValues(actual, expected) <= 0;
    case 'empty':
      return actual === null || actual === undefined || actual === '' || (Array.isArray(actual) && !actual.length);
    case 'not_empty':
      return !(actual === null || actual === undefined || actual === '' || (Array.isArray(actual) && !actual.length));
    default:
      return true;
  }
}

function applyRowQuery(properties, computedRows, query) {
  let filters = [];
  if (Array.isArray(query.filters)) filters = query.filters;
  else if (typeof query.filters === 'string' && query.filters.trim()) {
    try {
      const parsed = JSON.parse(query.filters);
      if (Array.isArray(parsed)) filters = parsed;
    } catch {
      filters = [];
    }
  }
  const search = String(query.search ?? '').trim().toLowerCase();
  let rows = computedRows.filter((row) => {
    if (search) {
      const haystack = properties
        .map((property) => displayValue(row.values[String(property.id)]))
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    for (const filter of filters) {
      const property = propertyByNameOrId(properties, filter.propertyId);
      if (!property) continue;
      if (!matchesFilter(row.values[String(property.id)], filter.op, filter.value)) return false;
    }
    return true;
  });

  const sortProperty = propertyByNameOrId(properties, query.sort);
  if (query.sort === 'created_at' || query.sort === 'created' || query.sort === 'id') {
    rows = [...rows].sort((a, b) => {
      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return query.direction === 'desc' ? -diff : diff;
    });
  } else if (query.sort === 'updated_at' || query.sort === 'updated') {
    rows = [...rows].sort((a, b) => {
      const diff = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      return query.direction === 'desc' ? -diff : diff;
    });
  } else if (sortProperty) {
    rows = [...rows].sort((a, b) => {
      const diff = compareValues(a.values[String(sortProperty.id)], b.values[String(sortProperty.id)]);
      return query.direction === 'desc' ? -diff : diff;
    });
  }

  const groupProperty = propertyByNameOrId(properties, query.groupBy);
  let groups = null;
  if (groupProperty) {
    const map = new Map();
    for (const row of rows) {
      const value = row.values[String(groupProperty.id)];
      const keys = Array.isArray(value) && value.length ? value : [value ?? null];
      for (const key of keys) {
        const label = key === null || key === undefined || key === '' ? 'No value' : displayValue(key);
        if (!map.has(label)) map.set(label, { value: key ?? null, label, rowIds: [] });
        map.get(label).rowIds.push(row.id);
      }
    }
    groups = [...map.values()].sort((a, b) => compareValues(a.value, b.value));
  }
  const limit = Math.min(500, Math.max(1, Number(query.limit) || 200));
  return { rows: rows.slice(0, limit), total: rows.length, groups, filters };
}

function csvEscape(value) {
  const text = displayValue(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => String(cell).trim()));
}

function templateProperties(template) {
  return template.properties.map((property) => ({
    name: property.name,
    type: property.type,
    config: normalizeConfig(property.type, property.config ?? {}, property.name),
  }));
}

async function list(userId) {
  return { databases: await databaseRepository.listForUser(userId), templates: DATABASE_TEMPLATES };
}

async function detail(userId, databaseId) {
  const database = ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  const [properties, views] = await Promise.all([
    databaseRepository.listProperties(databaseId, userId),
    databaseRepository.listViews(databaseId, userId),
  ]);
  return { database, properties, views };
}

async function create(userId, payload) {
  const count = await databaseRepository.countForUser(userId);
  if (count >= databaseRepository.MAX_DATABASES_PER_USER) {
    throw new AppError(
      `You can keep up to ${databaseRepository.MAX_DATABASES_PER_USER} databases`,
      400,
      'DATABASE_LIMIT_REACHED',
    );
  }
  const template = payload.template ? TEMPLATE_MAP.get(payload.template) : null;
  if (payload.template && !template) {
    throw new AppError('Unknown database template', 400, 'INVALID_TEMPLATE');
  }
  const predefined = template ? templateProperties(template) : [{ name: 'Name', type: 'text', config: {} }];
  const database = await databaseRepository.create({
    userId,
    name: payload.name,
    description: payload.description ?? '',
    icon: payload.icon ?? template?.icon ?? null,
    template: template?.id ?? null,
    defaultView: payload.defaultView ?? 'table',
    viewConfig: payload.viewConfig ?? {},
  });
  for (let index = 0; index < predefined.length; index += 1) {
    await databaseRepository.createProperty({
      databaseId: database.id,
      userId,
      name: predefined[index].name,
      type: predefined[index].type,
      config: predefined[index].config,
      position: index,
    });
  }
  logger.info({ event: 'database.created', userId, databaseId: database.id }, 'custom database created');
  return detail(userId, database.id);
}

async function update(userId, databaseId, payload) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  const patch = {};
  if (payload.name !== undefined) patch.name = payload.name;
  if (payload.description !== undefined) patch.description = payload.description ?? '';
  if (payload.icon !== undefined) patch.icon = payload.icon ?? null;
  if (payload.defaultView !== undefined) patch.defaultView = payload.defaultView;
  if (payload.viewConfig !== undefined) patch.viewConfig = payload.viewConfig;
  const database = await databaseRepository.update(databaseId, userId, patch);
  return { database };
}

async function remove(userId, databaseId) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  await databaseRepository.remove(databaseId, userId);
  return { id: databaseId };
}

async function listProperties(userId, databaseId) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  return databaseRepository.listProperties(databaseId, userId);
}

async function assertPropertyConfig(userId, databaseId, property, existingProperties) {
  const config = normalizeConfig(property.type, property.config, property.name);
  if (['select', 'status', 'multi_select'].includes(property.type)) {
    const duplicateOptions = new Set(config.options.map((o) => o.toLowerCase()));
    config.options = [...duplicateOptions].map((lower) => config.options.find((o) => o.toLowerCase() === lower));
  }
  if (property.type === 'relation' && config.databaseId) {
    const target = await databaseRepository.findByIdForUser(config.databaseId, userId);
    if (!target) throw new AppError(`${property.name}: relation target database not found`, 404, 'DATABASE_NOT_FOUND');
  }
  if (property.type === 'rollup') {
    const relation = existingProperties.find((candidate) => candidate.id === config.relationPropertyId);
    if (!relation || relation.type !== 'relation') {
      throw new AppError(`${property.name}: rollup needs an existing relation property`, 400, 'VALIDATION_ERROR');
    }
    if (config.aggregate !== 'count' && config.targetPropertyId) {
      const targetDb = relationTargetIds(relation, databaseId);
      const candidates =
        targetDb === databaseId
          ? existingProperties
          : await databaseRepository.listProperties(targetDb, userId);
      const target = candidates.find((candidate) => candidate.id === config.targetPropertyId);
      if (!target) throw new AppError(`${property.name}: rollup target property not found`, 400, 'VALIDATION_ERROR');
      if (['formula', 'rollup', 'relation'].includes(target.type)) {
        throw new AppError(`${property.name}: rollup target must be a value property`, 400, 'VALIDATION_ERROR');
      }
    }
  }
  return config;
}

async function createProperty(userId, databaseId, payload) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  const properties = await databaseRepository.listProperties(databaseId, userId);
  if (properties.length >= MAX_PROPERTIES) {
    throw new AppError(`A database can have up to ${MAX_PROPERTIES} properties`, 400, 'PROPERTY_LIMIT_REACHED');
  }
  const name = String(payload.name ?? '').trim().slice(0, 120);
  if (!name) throw new AppError('Property name is required', 400, 'VALIDATION_ERROR');
  if (properties.some((property) => property.name.toLowerCase() === name.toLowerCase())) {
    throw new AppError('A property with that name already exists', 409, 'PROPERTY_NAME_IN_USE');
  }
  const config = await assertPropertyConfig(userId, databaseId, { ...payload, name }, properties);
  const property = await databaseRepository.createProperty({
    databaseId,
    userId,
    name,
    type: payload.type,
    config,
    position: payload.position ?? properties.length,
  });
  return { property };
}

async function updateProperty(userId, databaseId, propertyId, payload) {
  const database = ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  const properties = await databaseRepository.listProperties(databaseId, userId);
  const existing = ensureProperty(properties.find((property) => property.id === propertyId));
  const next = { ...existing, ...payload };
  if (payload.name && properties.some((property) => property.id !== propertyId && property.name.toLowerCase() === payload.name.toLowerCase())) {
    throw new AppError('A property with that name already exists', 409, 'PROPERTY_NAME_IN_USE');
  }
  if (payload.type && payload.type !== existing.type) {
    const rows = await databaseRepository.listRows(databaseId, userId);
    if (rows.some((row) => !['', null, undefined].includes(row.values[String(propertyId)]))) {
      throw new AppError('Clear this column before changing its type', 409, 'PROPERTY_HAS_VALUES');
    }
  }
  const config = await assertPropertyConfig(userId, databaseId, next, properties);
  const patch = { ...payload, config };
  const property = await databaseRepository.updateProperty(propertyId, databaseId, userId, patch);
  await databaseRepository.touch(database.id, userId);
  return { property };
}

async function removeProperty(userId, databaseId, propertyId) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  const properties = await databaseRepository.listProperties(databaseId, userId);
  const existing = ensureProperty(properties.find((property) => property.id === propertyId));
  const dependents = properties.filter(
    (property) =>
      property.type === 'rollup' && Number(property.config?.relationPropertyId) === propertyId,
  );
  if (dependents.length) {
    throw new AppError(
      `Remove or update the rollup column(s) that use ${existing.name} first`,
      409,
      'PROPERTY_IN_USE',
    );
  }
  const rows = await databaseRepository.listRows(databaseId, userId);
  for (const row of rows) {
    if (row.values && Object.prototype.hasOwnProperty.call(row.values, String(propertyId))) {
      const values = { ...row.values };
      delete values[String(propertyId)];
      await databaseRepository.updateRow(row.id, databaseId, userId, values);
    }
  }
  await databaseRepository.removeProperty(propertyId, databaseId, userId);
  return { id: propertyId };
}

async function listRows(userId, databaseId, query = {}) {
  const database = ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  const properties = await databaseRepository.listProperties(databaseId, userId);
  let effectiveQuery = { ...query };
  if (query.viewId) {
    const view = ensureView(
      await databaseRepository.findViewById(Number(query.viewId), databaseId, userId),
    );
    effectiveQuery = { ...(view.config ?? {}), ...query };
  } else if (!query.sort && !query.groupBy && !query.search && !query.filters && !query.datePropertyId) {
    effectiveQuery = { ...(database.viewConfig ?? {}), ...query };
  }
  const rawRows = await databaseRepository.listRows(databaseId, userId);
  const computed = await computeRows(userId, databaseId, properties, rawRows);
  const result = applyRowQuery(properties, computed, effectiveQuery);
  return { ...result, properties, database, viewConfig: effectiveQuery };
}

async function computedRow(userId, databaseId, properties, rowId) {
  const rawRows = await databaseRepository.listRows(databaseId, userId);
  const rows = await computeRows(userId, databaseId, properties, rawRows);
  return rows.find((row) => row.id === rowId) ?? null;
}

async function createRow(userId, databaseId, payload) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  const count = await databaseRepository.countRows(databaseId, userId);
  if (count >= MAX_ROWS) {
    throw new AppError(`A database can have up to ${MAX_ROWS} rows`, 400, 'ROW_LIMIT_REACHED');
  }
  const properties = await databaseRepository.listProperties(databaseId, userId);
  const values = await validateAndSaveRowValues(userId, databaseId, properties, payload.values ?? {});
  const row = await databaseRepository.createRow({ databaseId, userId, values });
  await databaseRepository.touch(databaseId, userId);
  return { row: await computedRow(userId, databaseId, properties, row.id) };
}

async function updateRow(userId, databaseId, rowId, payload) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  const properties = await databaseRepository.listProperties(databaseId, userId);
  const existing = ensureRow(await databaseRepository.findRowById(rowId, databaseId, userId));
  const incoming = payload.values ?? {};
  const merged = { ...existing.values };
  for (const [key, value] of Object.entries(incoming)) {
    const property = propertyByNameOrId(properties, key);
    if (property) merged[String(property.id)] = value;
  }
  const values = await validateAndSaveRowValues(userId, databaseId, properties, merged);
  const row = await databaseRepository.updateRow(rowId, databaseId, userId, values);
  await databaseRepository.touch(databaseId, userId);
  return { row: await computedRow(userId, databaseId, properties, row.id) };
}

async function removeRow(userId, databaseId, rowId) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  ensureRow(await databaseRepository.findRowById(rowId, databaseId, userId));
  await databaseRepository.removeRow(rowId, databaseId, userId);
  await databaseRepository.touch(databaseId, userId);
  return { id: rowId };
}

async function exportDatabase(userId, databaseId, format = 'csv') {
  const database = ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  const properties = await databaseRepository.listProperties(databaseId, userId);
  const rawRows = await databaseRepository.listRows(databaseId, userId);
  const rows = await computeRows(userId, databaseId, properties, rawRows);
  if (format === 'json') {
    const payload = {
      format: 'memospace-database',
      version: 1,
      exportedAt: new Date().toISOString(),
      database: {
        name: database.name,
        description: database.description,
        icon: database.icon,
        template: database.template,
      },
      properties: properties.map(({ id, name, type, config, position }) => ({
        id,
        name,
        type,
        config,
        position,
      })),
      rows: rows.map((row) => ({
        id: row.id,
        values: Object.fromEntries(properties.map((property) => [property.name, row.values[String(property.id)] ?? null])),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
    };
    return { buffer: Buffer.from(JSON.stringify(payload, null, 2)), contentType: 'application/json', extension: 'json', fileName: `${slug(database.name)}.json` };
  }
  const headers = properties.map((property) => property.name);
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) {
    lines.push(
      properties
        .map((property) => {
          const value = row.values[String(property.id)];
          if (property.type === 'multi_select') return csvEscape(Array.isArray(value) ? value.join('; ') : value);
          if (property.type === 'relation') return csvEscape(Array.isArray(value) ? value.join(', ') : value);
          return csvEscape(value);
        })
        .join(','),
    );
  }
  return { buffer: Buffer.from(`${lines.join('\r\n')}\r\n`, 'utf8'), contentType: 'text/csv', extension: 'csv', fileName: `${slug(database.name)}.csv` };
}

function slug(value) {
  return (
    String(value || 'database')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'database'
  );
}

function cellForCsvImport(property, raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  switch (property.type) {
    case 'number':
      return Number(text.replace(/,/g, ''));
    case 'checkbox':
      return ['true', '1', 'yes', 'on'].includes(text.toLowerCase());
    case 'multi_select':
      return text.split(';').map((part) => part.trim()).filter(Boolean);
    case 'relation':
      return text.split(/[,;]/).map((part) => part.trim()).filter(Boolean).map(Number);
    default:
      return text;
  }
}

async function importFile(userId, databaseId, file) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  if (!file || !file.buffer) throw new AppError('A CSV or JSON file is required', 400, 'FILE_REQUIRED');
  if (file.size > 2 * 1024 * 1024) throw new AppError('Import files must be 2 MB or smaller', 413, 'FILE_TOO_LARGE');
  const name = String(file.originalname || '').toLowerCase();
  const isJson = name.endsWith('.json') || file.mimetype === 'application/json';
  let properties = await databaseRepository.listProperties(databaseId, userId);
  const existingCount = await databaseRepository.countRows(databaseId, userId);
  const errors = [];
  let imported = 0;
  const createdProperties = [];

  async function ensurePropertyForName(header) {
    const clean = String(header ?? '').trim().slice(0, 120);
    if (!clean) return null;
    let property = properties.find((candidate) => candidate.name.toLowerCase() === clean.toLowerCase());
    if (property) return property;
    if (properties.length >= MAX_PROPERTIES) {
      throw new AppError(`A database can have up to ${MAX_PROPERTIES} properties`, 400, 'PROPERTY_LIMIT_REACHED');
    }
    const created = await databaseRepository.createProperty({
      databaseId,
      userId,
      name: clean,
      type: 'text',
      config: {},
      position: properties.length,
    });
    properties = [...properties, created];
    createdProperties.push(created.name);
    return created;
  }

  if (isJson) {
    let manifest;
    try {
      manifest = JSON.parse(file.buffer.toString('utf8'));
    } catch {
      throw new AppError('The JSON import file is not valid JSON', 400, 'INVALID_IMPORT_FILE');
    }
    if (manifest?.format !== 'memospace-database' || !Array.isArray(manifest.rows)) {
      throw new AppError('This JSON file is not a MemoSpace database export', 400, 'INVALID_IMPORT_FILE');
    }
    const incomingProps = Array.isArray(manifest.properties) ? manifest.properties : [];
    const map = new Map();
    for (const incoming of incomingProps) {
      const cleanName = String(incoming.name ?? '').trim().slice(0, 120);
      if (!cleanName) continue;
      const nameKey = cleanName.toLowerCase();
      let property = properties.find((candidate) => candidate.name.toLowerCase() === nameKey);
      if (!property && ['text', 'number', 'date', 'checkbox', 'select', 'multi_select', 'url', 'email', 'status', 'relation', 'rollup', 'formula'].includes(incoming.type)) {
        try {
          const config = await assertPropertyConfig(userId, databaseId, { ...incoming, name: cleanName }, properties);
          property = await databaseRepository.createProperty({
            databaseId,
            userId,
            name: cleanName,
            type: incoming.type,
            config,
            position: properties.length,
          });
          properties = [...properties, property];
          createdProperties.push(property.name);
        } catch (error) {
          errors.push({ row: 0, message: `${cleanName}: ${error.message}` });
        }
      }
      if (property) map.set(nameKey, property);
    }
    const rowsToImport = manifest.rows.slice(0, Math.max(0, MAX_ROWS - existingCount));
    for (let index = 0; index < rowsToImport.length; index += 1) {
      const raw = rowsToImport[index]?.values ?? rowsToImport[index] ?? {};
      const keyed = {};
      for (const [nameKey, value] of Object.entries(raw)) {
        const property = map.get(String(nameKey).toLowerCase());
        if (property) keyed[String(property.id)] = value;
      }
      try {
        const values = await validateAndSaveRowValues(userId, databaseId, properties, keyed);
        await databaseRepository.createRow({ databaseId, userId, values });
        imported += 1;
      } catch (error) {
        if (errors.length < 50) errors.push({ row: index + 1, message: error.message });
      }
    }
    if (rowsToImport.length < manifest.rows.length) {
      errors.push({ row: 0, message: `Stopped at the ${MAX_ROWS}-row limit` });
    }
    await databaseRepository.touch(databaseId, userId);
    return { imported, skipped: errors.filter((error) => error.row > 0).length, errors, createdProperties, format: 'json' };
  }

  const table = parseCsv(file.buffer.toString('utf8'));
  if (table.length < 2) throw new AppError('The CSV needs a header row and at least one data row', 400, 'INVALID_IMPORT_FILE');
  const headers = table[0].map((header) => String(header).trim());
  const headerProperties = [];
  for (const header of headers) {
    headerProperties.push(await ensurePropertyForName(header));
  }
  const dataRows = table.slice(1, Math.max(0, MAX_ROWS - existingCount) + 1);
  for (let index = 0; index < dataRows.length; index += 1) {
    const cells = dataRows[index];
    const keyed = {};
    for (let column = 0; column < headerProperties.length; column += 1) {
      const property = headerProperties[column];
      if (!property) continue;
      keyed[String(property.id)] = cellForCsvImport(property, cells[column] ?? '');
    }
    try {
      const values = await validateAndSaveRowValues(userId, databaseId, properties, keyed);
      await databaseRepository.createRow({ databaseId, userId, values });
      imported += 1;
    } catch (error) {
      if (errors.length < 50) errors.push({ row: index + 2, message: error.message });
    }
  }
  if (table.length - 1 > dataRows.length) {
    errors.push({ row: 0, message: `Stopped at the ${MAX_ROWS}-row limit` });
  }
  await databaseRepository.touch(databaseId, userId);
  return { imported, skipped: errors.filter((error) => error.row > 0).length, errors, createdProperties, format: 'csv' };
}

async function listViews(userId, databaseId) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  return databaseRepository.listViews(databaseId, userId);
}

async function createView(userId, databaseId, payload) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  const views = await databaseRepository.listViews(databaseId, userId);
  if (views.length >= MAX_VIEWS) {
    throw new AppError(`A database can have up to ${MAX_VIEWS} saved views`, 400, 'VIEW_LIMIT_REACHED');
  }
  const view = await databaseRepository.createView({
    databaseId,
    userId,
    name: payload.name,
    type: payload.type ?? 'table',
    config: payload.config ?? {},
    position: payload.position ?? views.length,
  });
  return { view };
}

async function updateView(userId, databaseId, viewId, payload) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  ensureView(await databaseRepository.findViewById(viewId, databaseId, userId));
  const view = await databaseRepository.updateView(viewId, databaseId, userId, payload);
  return { view };
}

async function removeView(userId, databaseId, viewId) {
  ensureDatabase(await databaseRepository.findByIdForUser(databaseId, userId));
  ensureView(await databaseRepository.findViewById(viewId, databaseId, userId));
  await databaseRepository.removeView(viewId, databaseId, userId);
  return { id: viewId };
}

export const databaseService = {
  list,
  detail,
  create,
  update,
  remove,
  listProperties,
  createProperty,
  updateProperty,
  removeProperty,
  listRows,
  createRow,
  updateRow,
  removeRow,
  exportDatabase,
  importFile,
  listViews,
  createView,
  updateView,
  removeView,
  DATABASE_TEMPLATES,
  MAX_PROPERTIES,
  MAX_ROWS,
};

export default databaseService;

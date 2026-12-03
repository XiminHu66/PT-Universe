export const categories = {
  web: '网页', chrome: 'Chrome 插件', desktop: '本地工具', server: 'VPS / NAS',
  hardware: '硬件 / 固件', research: '研究 / 数据', workflow: '工作流'
};

export const statuses = {
  active: '开发中', verification: '验收中', live: '已交付', planned: '待开始',
  paused: '已暂停', archived: '已归档'
};

export const fields = {
  name: ['项目名称', 100], summary: ['项目简介', 450], progress: ['当前进展', 750],
  outcome: ['产品 / 成果', 850], next: ['下一步', 750]
};

export function safeLink(value) {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return '';
}

function requiredText(value, limit) {
  if (typeof value !== 'string' || value.trim().length > limit) throw Error('项目字段缺失或超出长度限制。');
  return value.trim();
}

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d\.\d{3}Z)?$/.test(value)
    || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value.slice(0, 10)) {
    throw Error('项目日期格式无效。');
  }
  return value;
}

export function normalizeProject(value) {
  if (!value || typeof value.id !== "string" || !/^[a-z0-9-]{1,100}$/i.test(value.id) || !Object.hasOwn(categories, value.category)
    || !Object.hasOwn(statuses, value.status) || !Array.isArray(value.history) || !Array.isArray(value.links)) {
    throw Error('项目、分类或状态格式无效。');
  }
  const project = {id: value.id, category: value.category, status: value.status};
  for (const [key, [, limit]] of Object.entries(fields)) project[key] = requiredText(value[key], limit);
  if (!project.name) throw Error('请输入项目名称。');
  project.updatedAt = timestamp(value.updatedAt);
  project.links = value.links.map(link => {
    const label = requiredText(link?.label, 80);
    const url = safeLink(link?.url);
    if (!label || !url || url.length > 1200) throw Error('请输入链接名称以及有效的 HTTPS 或 HTTP 地址。');
    return {label, url};
  });
  if (project.links.length > 8) throw Error('每个项目最多保存 8 条链接。');
  project.history = value.history.map(item => {
    const note = requiredText(item?.note, 1200);
    if (!note) throw Error('更新记录需要填写内容。');
    return {at: timestamp(item.at), note};
  });
  return project;
}

export function normalizeBoard(value) {
  if (value?.version !== 1 || !Array.isArray(value.projects) || value.projects.length > 300) {
    throw Error('请选择有效的项目追踪备份（最多 300 个项目）。');
  }
  const projects = value.projects.map(normalizeProject);
  if (new Set(projects.map(p => p.id)).size !== projects.length) throw Error('备份中有重复项目。');
  return {version: 1, projects};
}

export function matchesProject(project, query) {
  const searchable = [project.name, project.summary, project.progress, project.outcome, project.next,
    categories[project.category], statuses[project.status], ...project.links.map(link => link.label)].join(' ').toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(term => searchable.includes(term));
}

export function reviseProject(before, input, note, now = new Date().toISOString()) {
  const updated = normalizeProject({...input, updatedAt: now, history: before?.history ?? []});
  const changes = Object.entries(fields).filter(([key]) => before && before[key] !== updated[key])
    .map(([, [label]]) => label);
  if (before?.category !== updated.category && before) changes.push('分类：' + categories[before.category] + ' → ' + categories[updated.category]);
  if (before?.status !== updated.status && before) changes.push('状态：' + statuses[before.status] + ' → ' + statuses[updated.status]);
  if (before && JSON.stringify(before.links) !== JSON.stringify(updated.links)) changes.push('链接');
  if (before && !changes.length && !note) return before;
  const description = before ? (changes.length ? '更新 ' + changes.join('、') : '') : '建立项目';
  updated.history.unshift({at: now, note: [description, note].filter(Boolean).join('。')});
  return updated;
}

export function applyProject(board, previous, project) {
  const current = board.projects.find(p => p.id === project.id);
  if (JSON.stringify(current ?? null) !== JSON.stringify(previous ?? null)) {
    throw Error('这个项目已在另一处更新。请复制本次修改，刷新项目后再保存。');
  }
  return normalizeBoard({version: 1, projects: current
    ? board.projects.map(p => p.id === project.id ? project : p) : [...board.projects, project]});
}

export function importProjects(board, incoming) {
  const projects = new Map(board.projects.map(project => [project.id, project]));
  let added = 0;
  let updated = 0;
  let kept = 0;
  for (const project of incoming.projects) {
    const previous = projects.get(project.id);
    if (!previous) {
      projects.set(project.id, project);
      added++;
    } else if (Date.parse(project.updatedAt) > Date.parse(previous.updatedAt)) {
      const entries = new Map([...project.history, ...previous.history].map(item => [JSON.stringify(item), item]));
      projects.set(project.id, {...project, history: [...entries.values()]});
      updated++;
    } else {
      kept++;
    }
  }
  return {board: normalizeBoard({version: 1, projects: [...projects.values()]}), added, updated, kept};
}

export const byId = name => document.getElementById(name);

export function element(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(options)) {
    if (key === 'text') node.textContent = value;
    else if (key in node && key !== 'form') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

export function button(label, callback, className = 'secondary') {
  const node = element('button', {type: 'button', className, text: label});
  node.addEventListener('click', callback);
  return node;
}

export async function api(type, payload = {}) {
  const response = await chrome.runtime.sendMessage({type, ...payload});
  if (!response?.ok) throw new Error(response?.error ?? '扩展未响应，请重试。');
  return response.result;
}

export function openManager(options = {}) {
  const url = chrome.runtime.getURL('manager.html') + '?' + new URLSearchParams(options);
  return chrome.tabs.create({url});
}

export function status(message, isError = false) {
  const node = byId('status');
  node.textContent = message;
  node.classList.toggle('error', isError);
}

export async function activate(type, payload = {}) {
  let result = await api(type, payload);
  if (result.conflicts) {
    const selected = await chooseMatches(result.conflicts);
    if (selected === null) return null;
    result = await api(type, {...payload, matchPolicy: 'select', selected});
  }
  return result;
}

async function chooseMatches(conflicts) {
  const dialog = byId('matches');
  const list = byId('match-list');
  const uses = new Map();
  for (const row of conflicts) {
    for (const candidate of row.matches) uses.set(candidate.id, (uses.get(candidate.id) ?? 0) + 1);
  }
  const fields = conflicts.map((row, index) => {
    const choose = element('select', {name: row.slot}, [element('option', {value: '', text: '新开一个窗口'})]);
    for (const candidate of row.matches) choose.append(element('option', {value: candidate.id, text: candidate.title}));
    if (row.matches.length === 1 && uses.get(row.matches[0].id) === 1) choose.value = String(row.matches[0].id);
    return {row, choose, field: element('label', {className: 'stack'}, ['窗口 ' + (index + 1), choose])};
  });
  list.replaceChildren(...fields.map(field => field.field));
  byId('match-error').textContent = '';
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise(resolve => {
    byId('match-confirm').onclick = () => {
      const pairs = fields.filter(field => field.choose.value).map(field => [field.row.slot, Number(field.choose.value)]);
      if (new Set(pairs.map(([, windowId]) => windowId)).size !== pairs.length) {
        byId('match-error').textContent = '同一个窗口只能关联一次。';
        return;
      }
      dialog.close('apply');
    };
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'apply'
        ? Object.fromEntries(fields.filter(field => field.choose.value).map(field => [field.row.slot, Number(field.choose.value)]))
        : null);
    }, {once: true});
  });
}

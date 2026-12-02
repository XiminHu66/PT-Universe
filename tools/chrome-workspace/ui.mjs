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

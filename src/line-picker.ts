import { codesFor, lines, tubeLines } from './network.ts';

const key = 'tube-trainer:lines:v1';
const ids = lines.map(line => line.id);

export function loadLines(): ReadonlySet<string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (Array.isArray(value)) {
      const selected = new Set(ids.filter(id => value.includes(id)));
      if (codesFor(selected).size) return selected;
    }
  } catch { /* Missing or unreadable preferences do not block practice. */ }
  return new Set(tubeLines);
}

export function saveLines(selection: ReadonlySet<string>): boolean {
  if (!codesFor(selection).size) return false;
  try {
    const bytes = JSON.stringify(ids.filter(id => selection.has(id)));
    if (localStorage.getItem(key) !== bytes) localStorage.setItem(key, bytes);
    return localStorage.getItem(key) === bytes;
  } catch { return false; }
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(label: string, action: () => void, className = '') {
  const node = element('button', className, label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function checkbox(label: string, className: string, color?: string) {
  const caption = element('label', className);
  const input = element('input');
  input.type = 'checkbox';
  caption.append(input);
  if (color) {
    const swatch = element('span', 'line-picker__swatch');
    swatch.style.setProperty('--route-color', color);
    swatch.setAttribute('aria-hidden', 'true');
    caption.append(swatch);
  }
  caption.append(element('span', '', label));
  return { caption, input };
}

export function createLinePicker(initial: ReadonlySet<string>, commit: (ids: ReadonlySet<string>) => boolean) {
  let selected = initial;
  let draft = new Set(selected);
  let busy = false;
  const dialog = element('dialog', 'line-picker');
  dialog.id = 'line-picker';
  const heading = element('h2', '', 'Lines');
  heading.id = 'line-picker-title';
  dialog.setAttribute('aria-labelledby', heading.id);

  const control = button('Lines', () => {
    if (dialog.open) return;
    draft = new Set(selected);
    update();
    dialog.showModal();
    content.scrollTop = 0;
  }, 'lines-trigger secondary');
  control.setAttribute('aria-haspopup', 'dialog');
  control.setAttribute('aria-controls', dialog.id);
  dialog.addEventListener('close', () => { if (!dialog.open) control.focus({ preventScroll: true }); });

  const count = element('p', 'line-picker__count');
  count.setAttribute('role', 'status');
  const error = element('p', 'line-picker__error');
  error.setAttribute('role', 'alert');
  const actions = element('div', 'line-picker__actions');
  const apply = button('Apply', () => {
    if (!dialog.open || apply.disabled) return;
    if (!commit(draft)) {
      error.textContent = 'Couldn’t save lines. Try again.';
      return;
    }
    selected = draft;
    dialog.close();
  });
  actions.append(button('Cancel', () => dialog.close(), 'secondary'), apply);
  const footer = element('div', 'line-picker__footer');
  footer.append(count, actions, error);

  const presets = element('div', 'line-picker__presets');
  function preset(label: string, values: readonly string[]) {
    return button(label, () => { draft = new Set(values); update(); }, 'secondary');
  }
  const all = preset('All', ids);
  all.autofocus = true;
  presets.append(all, preset('None', []), preset('Tube only', tubeLines));

  const groups = new Map<string, (typeof lines)[number][]>([
    ['Other rail', []], ['Underground', []], ['Overground', []], ['River', []],
  ]);
  for (const line of lines) {
    const group = groups.get(line.group);
    if (group) group.push(line);
    else groups.set(line.group, [line]);
  }
  const content = element('div', 'line-picker__content');
  const groupToggles = new Map<HTMLInputElement, readonly string[]>();
  const toggles = new Map<string, HTMLInputElement>();
  function toggle(options: readonly string[], checked: boolean) {
    for (const id of options) {
      if (checked) draft.add(id);
      else draft.delete(id);
    }
    update();
  }
  for (const [label, group] of groups) {
    if (!group.length) continue;
    const section = element('fieldset', 'line-picker__group');
    const legend = element('legend');
    const network = checkbox(label, 'line-picker__network');
    network.input.dataset.network = label;
    const options = group.map(line => line.id);
    groupToggles.set(network.input, options);
    network.input.addEventListener('change', () => toggle(options, network.input.checked));
    legend.append(network.caption);
    const list = element('div', 'line-picker__choices');
    for (const { id, label, color } of group) {
      const line = checkbox(label, 'line-picker__choice', color);
      line.input.dataset.lineId = id;
      toggles.set(id, line.input);
      line.input.addEventListener('change', () => toggle([id], line.input.checked));
      list.append(line.caption);
    }
    section.append(legend, list);
    content.append(section);
  }

  function update() {
    for (const [id, input] of toggles) input.checked = draft.has(id);
    for (const [input, options] of groupToggles) {
      const checked = options.filter(id => draft.has(id)).length;
      input.checked = checked === options.length;
      input.indeterminate = checked > 0 && !input.checked;
    }
    const n = codesFor(draft).size;
    count.textContent = `${n} ${n === 1 ? 'location' : 'locations'} selected`;
    apply.disabled = busy || !n;
    error.textContent = '';
  }

  const top = element('div', 'line-picker__top');
  top.append(heading, presets);
  const frame = element('div', 'line-picker__frame');
  frame.append(top, content, footer);
  dialog.append(frame);
  return { control, dialog, setBusy(value: boolean) {
    if (busy === value) return;
    busy = value;
    if (dialog.open) update();
  } };
}

// Shared shell for the HTML overlays drawn over the game canvas (feedback form, hero rating).
// While one is open the game gets no input: the game keyboard is suspended (src/input/keyboard.ts), pad menu
// presses are blocked (src/input/gamepad.ts), and a window capture listener stops key and touch events before
// the game's own listeners (keyboard, touch controls) see them. Default actions (typing, scrolling) still work.

import { padMenu } from '../input/gamepad';
import { keyboard } from '../input/keyboard';

const STYLE_ID = 'bk-ov-style';
const CSS = `
.bk-ov{position:fixed;inset:0;z-index:1000;background:rgba(5,6,12,.82);overflow-y:auto;-webkit-overflow-scrolling:touch;
  overscroll-behavior:contain;touch-action:pan-y;padding:max(12px,var(--st,0px)) max(10px,var(--sr,0px)) max(12px,var(--sb,0px)) max(10px,var(--sl,0px));
  box-sizing:border-box;font:15px/1.4 "Courier New",ui-monospace,monospace;color:#e9edf6;-webkit-user-select:text;user-select:text}
.bk-ov *{box-sizing:border-box;-webkit-user-select:text;user-select:text}
.bk-panel{position:relative;max-width:560px;margin:0 auto;background:#101523;border:2px solid #6a5a9a;box-shadow:4px 5px 0 #000;padding:0 14px 16px}
.bk-head{display:flex;align-items:center;justify-content:space-between;margin:0 -14px 12px;padding:6px 6px 6px 14px;background:#3a3054;border-bottom:2px solid #f8c840}
.bk-head h2{margin:0;font-size:18px;letter-spacing:1px;color:#f8c840;text-transform:uppercase}
.bk-x{min-width:44px;min-height:44px;font-size:20px}
.bk-ov button{font:inherit;font-weight:bold;color:#e9edf6;background:#2a3048;border:2px solid #8d95b0;min-height:44px;padding:8px 14px;cursor:pointer;
  box-shadow:2px 2px 0 #000;text-transform:uppercase;letter-spacing:.5px;touch-action:manipulation}
.bk-ov button:hover,.bk-ov button:focus-visible{border-color:#f8c840;outline:none}
.bk-ov button:disabled{opacity:.5;cursor:default}
.bk-ov button.bk-primary{background:#f8c840;color:#162337;border-color:#ffe5ac}
.bk-ov button.bk-on{background:#385973;border-color:#ffe5ac;color:#ffe9c5}
.bk-tabs{display:flex;gap:6px;margin-bottom:12px}
.bk-tabs button{flex:1}
.bk-ov label{display:block;margin:10px 0 4px;color:#a5b7cc;font-size:13px;text-transform:uppercase;letter-spacing:.5px}
.bk-ov input[type=text],.bk-ov textarea,.bk-ov select{width:100%;font:16px "Courier New",ui-monospace,monospace;color:#fff;background:#0a0c14;
  border:2px solid #3d4666;padding:10px;min-height:44px;border-radius:0}
.bk-ov input[type=text]:focus,.bk-ov textarea:focus,.bk-ov select:focus{border-color:#f8c840;outline:none}
.bk-ov textarea{resize:vertical;min-height:90px}
.bk-ov input[type=file]{width:100%;font-size:14px;color:#c3c9dc;min-height:44px;padding:8px 0}
.bk-count{text-align:right;font-size:12px;color:#8d95b0}
.bk-box{border:2px solid #2a3048;background:#0d111c;padding:8px 10px 10px;margin:10px 0}
.bk-box h3{margin:0 0 4px;font-size:14px;color:#ffc77b;text-transform:uppercase}
.bk-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.bk-prev{display:block;max-width:100%;max-height:140px;margin-top:6px;border:2px solid #3d4666;image-rendering:pixelated}
.bk-ov .bk-check{display:flex;gap:10px;align-items:flex-start;margin:12px 0;text-transform:none;font-size:14px;color:#e9edf6}
.bk-ov .bk-check input{width:24px;height:24px;flex:none;margin:0}
.bk-msg{min-height:20px;margin:10px 0 0;font-weight:bold}
.bk-err{color:#ff7a6a}.bk-ok{color:#8af08a}
.bk-note{font-size:12px;color:#8d95b0;margin-top:10px}
.bk-actions{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
.bk-actions .bk-primary{flex:1}
.bk-stars button{min-width:44px;padding:6px;font-size:20px;color:#5a5668}
.bk-stars button.bk-on{color:#f8c840;background:#2a3048;border-color:#f8c840}
.bk-review{border-top:1px solid #2a3048;padding:8px 0}
.bk-review .bk-meta{font-size:12px;color:#8d95b0}
.bk-review .st{color:#f8c840;letter-spacing:1px}
.bk-ov p{margin:6px 0}
`;

let open: { close: () => void } | null = null;

/** Is an overlay open (scenes can skip their own input while it is). */
export function overlayOpen(): boolean {
  return open !== null;
}

/** document.createElement with a class and text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export function button(text: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

const STOP = ['keydown', 'keyup', 'keypress', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'selectstart', 'selectionchange', 'dblclick', 'contextmenu'];

/**
 * Open an empty panel with a title bar and an X button. Esc or X closes it. Only one overlay at a time:
 * opening a new one closes the old one. Returns the panel body and a close function.
 */
export function openShell(title: string, onClose?: () => void): { body: HTMLElement; close: () => void } {
  open?.close();
  if (!document.getElementById(STYLE_ID)) {
    const st = el('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  const root = el('div', 'bk-ov');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', title);
  const panel = el('div', 'bk-panel');
  const head = el('div', 'bk-head');
  head.appendChild(el('h2', '', title));
  const body = el('div');
  panel.append(head, body);
  root.appendChild(panel);

  // events stop here, before the game's window / document listeners (keyboard, touch controls) get them
  const guard = (e: Event) => {
    e.stopPropagation();
    if (e.type === 'keydown' && (e as KeyboardEvent).key === 'Escape') {
      e.preventDefault();
      close();
    }
  };
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    for (const t of STOP) window.removeEventListener(t, guard, true);
    root.remove();
    if (open === handle) open = null;
    // let this frame's events pass first, then give the keys back to the game
    setTimeout(() => {
      if (open) return;
      keyboard.suspend(false);
      padMenu.blocked = false;
    }, 0);
    onClose?.();
  };
  const handle = { close };
  head.appendChild(button('X', close, 'bk-x'));
  // a click on the dark area outside the panel closes too
  root.addEventListener('click', (e) => {
    if (e.target === root) close();
  });
  for (const t of STOP) window.addEventListener(t, guard, true);
  keyboard.suspend(true);
  padMenu.blocked = true;
  document.body.appendChild(root);
  open = handle;
  panel.tabIndex = -1;
  panel.focus({ preventScroll: true });
  return { body, close };
}

/** A text field with a character counter. */
export function textField(opts: { label: string; max: number; multiline?: boolean; placeholder?: string }): { wrap: HTMLElement; input: HTMLInputElement | HTMLTextAreaElement } {
  const wrap = el('div');
  const id = 'bk-' + Math.random().toString(36).slice(2);
  const label = el('label', '', opts.label);
  label.htmlFor = id;
  const input = opts.multiline ? el('textarea') : el('input');
  if (input instanceof HTMLInputElement) input.type = 'text';
  input.id = id;
  input.maxLength = opts.max;
  if (opts.placeholder) input.placeholder = opts.placeholder;
  const count = el('div', 'bk-count');
  const upd = () => (count.textContent = `${input.value.length} / ${opts.max}`);
  input.addEventListener('input', upd);
  upd();
  wrap.append(label, input, count);
  return { wrap, input };
}

/** A status line for errors and success text. */
export function statusLine(): { el: HTMLElement; error: (t: string) => void; ok: (t: string) => void; clear: () => void } {
  const e = el('div', 'bk-msg');
  e.setAttribute('role', 'status');
  e.setAttribute('aria-live', 'polite');
  return {
    el: e,
    error: (t) => {
      e.className = 'bk-msg bk-err';
      e.textContent = t;
    },
    ok: (t) => {
      e.className = 'bk-msg bk-ok';
      e.textContent = t;
    },
    clear: () => {
      e.className = 'bk-msg';
      e.textContent = '';
    },
  };
}

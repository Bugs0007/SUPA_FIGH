// "Feedback" overlay (title menu): tab 1 sends feedback (type, message, contact, screenshot), tab 2 requests a
// new character (anime, character, base form + 4 power forms with pictures, 1..8 abilities, notes).
// Pictures are resized (src/online/images.ts) and uploaded to the private `requests` bucket first, then the
// row is inserted. docs/ONLINE-FEATURES.md has the tables and limits.

import { online } from '../online/config';
import { deviceId, uuid } from '../online/ids';
import { imageExt, resizeImage } from '../online/images';
import { insert, upload } from '../online/rest';
import { currentCountry, trackScreen } from '../online/telemetry';
import { button, el, openShell, statusLine, textField } from './overlayBase';
import { FEEDBACK_KINDS, LIMITS, validateCharRequest, validateFeedback } from './validate';

export { validateCharRequest } from './validate';

const PRIVACY = 'We store your request and an anonymous device id. No account, no IP address.';
const KIND_LABELS: Record<(typeof FEEDBACK_KINDS)[number], string> = { bug: 'Bug', idea: 'Idea', balance: 'Balance', other: 'Other' };

interface ImagePick {
  wrap: HTMLElement;
  blob: () => Blob | null;
}

/** A file picker that resizes the chosen picture and shows a preview. */
function imagePicker(label: string, onError: (t: string) => void): ImagePick {
  const wrap = el('div');
  const id = 'bk-' + Math.random().toString(36).slice(2);
  const l = el('label', '', label);
  l.htmlFor = id;
  const input = el('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/webp,image/*';
  input.id = id;
  const prev = el('img', 'bk-prev');
  prev.alt = label + ' preview';
  prev.style.display = 'none';
  let blob: Blob | null = null;
  let url = '';
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    blob = null;
    if (url) URL.revokeObjectURL(url);
    url = '';
    prev.style.display = 'none';
    if (!file) return;
    resizeImage(file)
      .then((b) => {
        blob = b;
        url = URL.createObjectURL(b);
        prev.src = url;
        prev.style.display = 'block';
      })
      .catch((e: unknown) => {
        input.value = '';
        onError(e instanceof Error ? e.message : 'Could not read the picture.');
      });
  });
  wrap.append(l, input, prev);
  return { wrap, blob: () => blob };
}

async function uploadImage(blob: Blob, prefix = ''): Promise<string> {
  return upload('requests', `${deviceId()}/${prefix}${uuid()}.${imageExt(blob.type)}`, blob);
}

function sendError(e: unknown): string {
  const m = e instanceof Error ? e.message : '';
  return 'Could not send. ' + (m ? m : 'Please try again later.');
}

function feedbackTab(root: HTMLElement): void {
  const status = statusLine();
  const kindWrap = el('div');
  const kl = el('label', '', 'Type');
  const kind = el('select');
  kind.id = 'bk-kind';
  kl.htmlFor = kind.id;
  for (const k of FEEDBACK_KINDS) {
    const o = el('option', '', KIND_LABELS[k]);
    o.value = k;
    kind.appendChild(o);
  }
  kindWrap.append(kl, kind);
  const msg = textField({ label: 'Message', max: LIMITS.message, multiline: true, placeholder: 'What happened? What should change?' });
  const contact = textField({ label: 'Contact (optional: email or Discord, if you want a reply)', max: LIMITS.contact });
  const shot = imagePicker('Screenshot (optional)', status.error);
  const send = button('Send feedback', () => void submit(), 'bk-primary');
  const actions = el('div', 'bk-actions');
  actions.appendChild(send);
  root.append(kindWrap, msg.wrap, contact.wrap, shot.wrap, actions, status.el, el('p', 'bk-note', PRIVACY));

  async function submit(): Promise<void> {
    const draft = { kind: kind.value, message: msg.input.value, contact: contact.input.value };
    const err = validateFeedback(draft);
    if (err) return status.error(err);
    send.disabled = true;
    send.textContent = 'Sending...';
    status.clear();
    try {
      const b = shot.blob();
      const screenshot_path = b ? await uploadImage(b, 'fb-') : null;
      await insert('feedback', {
        device_id: deviceId(),
        kind: draft.kind,
        message: draft.message.trim(),
        contact: draft.contact.trim() || null,
        screenshot_path,
        country: currentCountry(),
      });
      root.replaceChildren(el('p', 'bk-msg bk-ok', 'Thanks! We got your feedback.'), button('Send more', () => {
        root.replaceChildren();
        feedbackTab(root);
      }));
    } catch (e) {
      status.error(sendError(e));
      send.disabled = false;
      send.textContent = 'Send feedback';
    }
  }
}

function charTab(root: HTMLElement): void {
  const status = statusLine();
  const anime = textField({ label: 'Anime', max: LIMITS.anime, placeholder: 'e.g. Jujutsu Kaisen' });
  const character = textField({ label: 'Character', max: LIMITS.character, placeholder: 'e.g. Gojo' });
  const baseBox = el('div', 'bk-box');
  baseBox.appendChild(el('h3', '', 'Base form'));
  const base = imagePicker('Base form picture (required)', status.error);
  baseBox.appendChild(base.wrap);

  const forms = [0, 1, 2, 3].map((i) => {
    const box = el('div', 'bk-box');
    box.appendChild(el('h3', '', `Power form ${i + 1}`));
    const name = textField({ label: 'Form name', max: LIMITS.formName });
    const img = imagePicker('Form picture (required)', status.error);
    box.append(name.wrap, img.wrap);
    return { box, name, img };
  });

  const abilBox = el('div', 'bk-box');
  abilBox.appendChild(el('h3', '', `Abilities (1 to ${LIMITS.maxAbilities})`));
  const abilList = el('div');
  const abilities: { box: HTMLElement; name: ReturnType<typeof textField>; desc: ReturnType<typeof textField> }[] = [];
  const add = button('+ Add ability', () => addAbility());
  const renumber = () => {
    abilities.forEach((a, i) => {
      (a.box.firstChild as HTMLElement).textContent = `Ability ${i + 1}`;
      (a.box.lastChild as HTMLButtonElement).disabled = abilities.length <= LIMITS.minAbilities;
    });
    add.disabled = abilities.length >= LIMITS.maxAbilities;
  };
  function addAbility(): void {
    if (abilities.length >= LIMITS.maxAbilities) return;
    const box = el('div', 'bk-box');
    const name = textField({ label: 'Name', max: LIMITS.abilityName });
    const desc = textField({ label: 'What it does', max: LIMITS.abilityDesc, multiline: true });
    const entry = { box, name, desc };
    const remove = button('Remove', () => {
      if (abilities.length <= LIMITS.minAbilities) return;
      abilities.splice(abilities.indexOf(entry), 1);
      box.remove();
      renumber();
    });
    box.append(el('h3'), name.wrap, desc.wrap, remove);
    abilities.push(entry);
    abilList.appendChild(box);
    renumber();
  }
  addAbility();
  abilBox.append(abilList, add);

  const notes = textField({ label: 'Notes (optional)', max: LIMITS.notes, multiline: true });
  const consentLabel = el('label', 'bk-check');
  const consent = el('input');
  consent.type = 'checkbox';
  consentLabel.append(consent, document.createTextNode('I only upload reference pictures, not my own personal photos.'));
  const send = button('Send request', () => void submit(), 'bk-primary');
  const actions = el('div', 'bk-actions');
  actions.appendChild(send);
  root.append(anime.wrap, character.wrap, baseBox, ...forms.map((f) => f.box), abilBox, notes.wrap, consentLabel, actions, status.el, el('p', 'bk-note', PRIVACY));

  async function submit(): Promise<void> {
    const err = validateCharRequest({
      anime: anime.input.value,
      character: character.input.value,
      baseImage: !!base.blob(),
      forms: forms.map((f) => ({ name: f.name.input.value, image: !!f.img.blob() })),
      abilities: abilities.map((a) => ({ name: a.name.input.value, description: a.desc.input.value })),
      notes: notes.input.value,
      consent: consent.checked,
    });
    if (err) return status.error(err);
    send.disabled = true;
    send.textContent = 'Sending...';
    status.clear();
    try {
      const baseImage = await uploadImage(base.blob()!);
      const formRows: { name: string; image: string }[] = [];
      for (const f of forms) formRows.push({ name: f.name.input.value.trim(), image: await uploadImage(f.img.blob()!) });
      await insert('char_requests', {
        device_id: deviceId(),
        anime: anime.input.value.trim(),
        character: character.input.value.trim(),
        base_image: baseImage,
        forms: formRows,
        abilities: abilities.map((a) => ({ name: a.name.input.value.trim(), description: a.desc.input.value.trim() })),
        notes: notes.input.value.trim() || null,
        country: currentCountry(),
      });
      root.replaceChildren(el('p', 'bk-msg bk-ok', 'Thanks! We got your character request.'), button('Request another', () => {
        root.replaceChildren();
        charTab(root);
      }));
    } catch (e) {
      status.error(sendError(e));
      send.disabled = false;
      send.textContent = 'Send request';
    }
  }
}

/** Open the Feedback overlay. `onClose` runs when it closes (Esc, X, or a click outside). */
export function openFeedback(onClose?: () => void): void {
  const { body, close } = openShell('Feedback', onClose);
  trackScreen('feedback');
  if (!online.enabled) {
    body.append(el('p', '', 'Feedback is not available right now.'), button('Close', close));
    return;
  }
  const tabs = el('div', 'bk-tabs');
  const pane = el('div');
  const tabFeedback = button('Feedback', () => show(0));
  const tabChar = button('Request a character', () => show(1));
  tabs.append(tabFeedback, tabChar);
  body.append(tabs, pane);
  // the two forms are built once, so switching tabs keeps what was typed
  const panes = [el('div'), el('div')];
  feedbackTab(panes[0]);
  charTab(panes[1]);
  pane.append(...panes);
  function show(i: number): void {
    panes.forEach((p, n) => (p.style.display = n === i ? '' : 'none'));
    tabFeedback.classList.toggle('bk-on', i === 0);
    tabChar.classList.toggle('bk-on', i === 1);
  }
  show(0);
}

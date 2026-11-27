// Hero rating overlay (Fighters screen, key R or the RATE button): like / dislike with totals
// (view hero_vote_totals), approved reviews, and a form to add a review (shown after an admin check).
// The player's own last vote per hero is kept in localStorage brawlkai.votes.

import { online } from '../online/config';
import { deviceId } from '../online/ids';
import { insert, select, upsert } from '../online/rest';
import { button, el, openShell, statusLine, textField } from './overlayBase';
import { LIMITS, validateReview } from './validate';

const VOTES_KEY = 'brawlkai.votes';

interface Totals {
  hero_id: string;
  likes: number;
  dislikes: number;
}

interface Review {
  stars: number;
  body: string;
  name: string | null;
  at: string;
}

function loadVotes(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(VOTES_KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function saveVote(hero: string, vote: number): void {
  try {
    const all = loadVotes();
    all[hero] = vote;
    localStorage.setItem(VOTES_KEY, JSON.stringify(all));
  } catch {
    /* storage blocked */
  }
}

function stars(n: number): string {
  const s = Math.max(0, Math.min(5, Math.round(n)));
  return '★'.repeat(s) + '☆'.repeat(5 - s);
}

function date(at: string): string {
  const d = new Date(at);
  return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

/** Open the rating overlay for one hero. `onClose` runs when it closes. */
export function openHeroRating(heroId: string, heroName: string, onClose?: () => void): void {
  const { body, close } = openShell(`Rate ${heroName}`, onClose);
  if (!online.enabled) {
    body.append(el('p', '', 'Ratings are not available right now.'), button('Close', close));
    return;
  }

  // ---- like / dislike
  let mine = loadVotes()[heroId] ?? 0;
  let likes = 0, dislikes = 0;
  const voteStatus = statusLine();
  const like = button('', () => void vote(1));
  const dislike = button('', () => void vote(-1));
  const draw = () => {
    like.textContent = `▲ Like  ${likes}`;
    dislike.textContent = `▼ Dislike  ${dislikes}`;
    like.classList.toggle('bk-on', mine === 1);
    dislike.classList.toggle('bk-on', mine === -1);
    like.setAttribute('aria-pressed', String(mine === 1));
    dislike.setAttribute('aria-pressed', String(mine === -1));
  };
  draw();
  const voteRow = el('div', 'bk-row');
  voteRow.append(like, dislike);
  body.append(voteRow, voteStatus.el);

  select<Totals>('hero_vote_totals?select=*')
    .then((rows) => {
      const t = rows.find((r) => r.hero_id === heroId);
      likes = Number(t?.likes ?? 0);
      dislikes = Number(t?.dislikes ?? 0);
      draw();
    })
    .catch(() => voteStatus.error('Could not load the likes.'));

  async function vote(v: 1 | -1): Promise<void> {
    if (mine === v) return;
    const before = { mine, likes, dislikes };
    if (mine === 1) likes--;
    if (mine === -1) dislikes--;
    if (v === 1) likes++;
    else dislikes++;
    mine = v;
    draw();
    voteStatus.clear();
    try {
      await upsert('hero_votes', { device_id: deviceId(), hero_id: heroId, vote: v }, 'device_id,hero_id');
      saveVote(heroId, v);
    } catch {
      ({ mine, likes, dislikes } = before);
      draw();
      voteStatus.error('Could not save your vote. Please try again.');
    }
  }

  // ---- reviews
  const listBox = el('div', 'bk-box');
  listBox.appendChild(el('h3', '', 'Reviews'));
  const list = el('div');
  list.appendChild(el('p', 'bk-note', 'Loading...'));
  listBox.appendChild(list);
  body.appendChild(listBox);
  select<Review>(`hero_reviews?hero_id=eq.${encodeURIComponent(heroId)}&approved=eq.true&order=at.desc&limit=20&select=stars,body,name,at`)
    .then((rows) => {
      list.replaceChildren();
      if (!rows.length) list.appendChild(el('p', 'bk-note', 'No reviews yet. Be the first!'));
      for (const r of rows) {
        const item = el('div', 'bk-review');
        const meta = el('div', 'bk-meta');
        meta.append(el('span', 'st', stars(r.stars)), document.createTextNode(`  ${r.name?.trim() || 'Anonymous'}  ${date(r.at)}`));
        item.append(meta, el('div', '', r.body));
        list.appendChild(item);
      }
    })
    .catch(() => list.replaceChildren(el('p', 'bk-err', 'Could not load the reviews.')));

  // ---- add a review
  const form = el('div', 'bk-box');
  form.appendChild(el('h3', '', 'Write a review'));
  let rating = 0;
  const starRow = el('div', 'bk-row bk-stars');
  starRow.setAttribute('role', 'radiogroup');
  starRow.setAttribute('aria-label', 'Stars');
  const starBtns = [1, 2, 3, 4, 5].map((n) => {
    const b = button('★', () => {
      rating = n;
      starBtns.forEach((s, i) => {
        s.classList.toggle('bk-on', i < n);
        s.setAttribute('aria-checked', String(i + 1 === n));
      });
    });
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', 'false');
    b.setAttribute('aria-label', `${n} star${n > 1 ? 's' : ''}`);
    return b;
  });
  starRow.append(...starBtns);
  const text = textField({ label: 'Your review', max: LIMITS.reviewBody, multiline: true });
  const name = textField({ label: 'Name (optional)', max: LIMITS.reviewName });
  const status = statusLine();
  const send = button('Send review', () => void submit(), 'bk-primary');
  const actions = el('div', 'bk-actions');
  actions.appendChild(send);
  form.append(starRow, text.wrap, name.wrap, actions, status.el, el('p', 'bk-note', 'Reviews show after a check.'));
  body.appendChild(form);

  async function submit(): Promise<void> {
    const draft = { stars: rating, body: text.input.value, name: name.input.value };
    const err = validateReview(draft);
    if (err) return status.error(err);
    send.disabled = true;
    send.textContent = 'Sending...';
    status.clear();
    try {
      await insert('hero_reviews', {
        device_id: deviceId(),
        hero_id: heroId,
        stars: draft.stars,
        body: draft.body.trim(),
        name: draft.name.trim() || null,
      });
      form.replaceChildren(el('p', 'bk-msg bk-ok', 'Thanks! Your review shows after a check.'));
    } catch (e) {
      status.error('Could not send. ' + (e instanceof Error && e.message ? e.message : 'Please try again later.'));
      send.disabled = false;
      send.textContent = 'Send review';
    }
  }
}

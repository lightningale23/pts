// Accounts: signing in (a username and password, or Google) and the Account page. The data itself is kept in step
// by js/sync.js; the server is the presence Worker (worker/presence/src/accounts.js, CONFIG.accountApi).
//
// Google: the page goes to Google's sign-in and comes back with a signed ID token after the # (OpenID Connect,
// response_type=id_token), which the Worker checks. No Google script on the site, no pop-ups (they fail in iPhone
// home-screen apps), and no secret; only the client ID, which the Worker tells the page (/account/config).
import { $, el, store, timeAgo, NO_AUTOCORRECT } from './util.js';
import { CONFIG } from './config.js';
import { Sync } from './sync.js';
import { avatar, choosePicture } from './picture.js';
import { setName } from './sets.js';
import { myReports, reportStates, REASONS } from './report.js';

const API = CONFIG.accountApi || '';
export const accountsOn = () => !!API;

const ERRORS = {
  offline: "Couldn't reach the account server. Check your internet and try again.",
  wrong: "That username and password don't match.",
  'wrong-code': "That username and recovery code don't match.",
  'wrong-current': "That isn't your current password.",
  locked: 'Too many wrong tries. Wait 15 minutes and try again.',
  taken: 'That username is taken. Try another one.',
  'bad-username': 'Usernames are 3 to 24 letters and numbers; . _ and - can go in the middle.',
  'short-password': 'Use at least 8 characters for the password.',
  'long-password': 'That password is too long (200 characters at most).',
  'weak-password': 'That password is too easy to guess. Try another one.',
  'google-failed': "Google's sign-in didn't go through. Try again.",
  'google-taken': 'That Google account is already connected to another pts account.',
  'no-google': "Google sign-in isn't set up yet.",
  busy: 'Too many new accounts today. Try again tomorrow.',
  'bad-picture': "That file isn't a picture this browser can open. Try a JPEG, PNG or GIF.",
  'picture-file': 'That file is over 40 MB. Try a smaller one.',
  'picture-too-big': 'That picture is too big. Try a smaller one.',
  'big-gif': "That GIF is too big. Try one under 2 MB (Chrome, Edge and Firefox can shrink bigger ones).",
  'picture-limit': 'You changed your picture a lot today. Try again tomorrow.',
  'signed-out': 'This device was signed out. Sign in again.',
  'no-storage': "This browser isn't letting pts save anything (private browsing, or storage is full), so it can't stay signed in.",
};
const say = err => ERRORS[err] || `Something went wrong (${err}). Try again.`;

async function post(what, body = {}, { uid = '', keepalive = false } = {}) {
  let r;
  try {
    // text/plain: no CORS preflight, so one request instead of two
    r = await fetch(`${API}/${what}${uid ? `?u=${encodeURIComponent(uid)}` : ''}`, {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'text/plain' }, keepalive,
      signal: keepalive || typeof AbortSignal.timeout !== 'function' ? undefined : AbortSignal.timeout(30000),
    });
  } catch { throw new Error('offline'); }
  const out = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  return { status: r.status, body: out };
}
// → the answer; throws Error(code) when it isn't ok
async function ask(what, body, opts) {
  const r = await post(what, body, opts);
  if (r.status !== 200 || !r.body?.ok) throw Object.assign(new Error(r.body?.error || `HTTP ${r.status}`), { info: r.body });
  return r.body;
}
const askMine = (what, body = {}) => {
  const st = sync.state;
  return ask(what, { ...body, token: st?.token }, { uid: st?.uid }).catch(err => {
    if (err.message === 'signed-out') sync.signedOutElsewhere();
    throw err;
  });
};

export const sync = new Sync({
  post,
  openSocket: uid => new WebSocket(`${API.replace(/^http/, 'ws')}/live?u=${encodeURIComponent(uid)}`),
});

// Tells a room's host that this is the same account as before, without saying which: a new code for every room.
export async function roomKey(code) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pts-room|${sync.state?.uid}|${code}`));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ── Google ──────────────────────────────────────────────────────────────
const G_TRY = 'pts.account.google';     // the try under way: { state, nonce, why, at }
const G_ID = 'pts.account.googleId';    // the client ID, remembered so the button doesn't pop in late
let googleId = store.get(G_ID, '');
let pendingGoogle = null;               // came back from Google with a token; finished once the page is up
let configAsked = false;
async function askConfig(redraw) {
  if (configAsked) return;
  configAsked = true;
  try {
    const r = await (await fetch(`${API}/config`)).json();
    if ((r.google || '') !== googleId) { googleId = r.google || ''; store.set(G_ID, googleId); redraw(); }
    document.querySelector('[data-google]')?.toggleAttribute('hidden', !googleId);
  } catch { configAsked = false; }
}
const pageUrl = () => `${location.origin}${location.pathname.replace(/index\.html$/, '')}`;
const random = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');

function goToGoogle(why) {              // why: signin | link
  const t = { state: random(), nonce: random(), why, at: Date.now() };
  store.set(G_TRY, t);
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({
    client_id: googleId, redirect_uri: pageUrl(), response_type: 'id_token', scope: 'openid email profile',
    state: t.state, nonce: t.nonce, prompt: 'select_account',
  });
  location.assign(u);
}
// Back from Google: take the token out of the address bar before anything else reads the #.
function takeGoogleReturn() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has('state') || !(h.has('id_token') || h.has('error'))) return;
  history.replaceState(null, '', `${location.pathname}${location.search}#account`);
  const t = store.get(G_TRY, null);
  store.remove(G_TRY);
  // only the answer to a try started here in the last 10 minutes
  if (!t || t.state !== h.get('state') || Date.now() - t.at > 600e3) { pendingGoogle = { error: 'google-failed' }; return; }
  if (h.has('error')) { pendingGoogle = h.get('error') === 'access_denied' ? null : { error: 'google-failed' }; return; }
  pendingGoogle = { idToken: h.get('id_token'), nonce: t.nonce, why: t.why };
}

// What Google's token says about the picture, to show it before the account is made (the Worker checks the token).
function pictureIn(idToken) {
  try {
    const bytes = Uint8Array.from(atob(idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const u = new URL(JSON.parse(new TextDecoder().decode(bytes)).picture);
    return u.protocol === 'https:' && u.hostname.endsWith('.googleusercontent.com') ? u.href : '';
  } catch { return ''; }
}
const FROM_GOOGLE = 'Your picture is the one from your Google account. Players in your rooms see it; you can change or remove it here.';

const googleLogo = () => el('span', { class: 'google-g', 'aria-hidden': 'true', html: '<svg viewBox="0 0 48 48" width="18" height="18"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>' });
const googleButton = (text, why) => el('button', { class: 'btn google-btn', type: 'button', onclick: () => goToGoogle(why) }, googleLogo(), text);

// ── The Account page ────────────────────────────────────────────────────
// What the page shows when signed out: signin | signup | recover | google-new | merge. Signed in: the account.
const ui = { mode: 'signin', error: '', note: '', code: '', merge: null, google: null, confirm: '', busy: false, username: '' };
let root = null;
const visible = () => root && !root.closest('.view')?.hidden;
const go = (mode, more = {}) => { Object.assign(ui, { mode, error: '', note: '', confirm: '' }, more); draw(); };

// Runs a button's work once at a time, showing what went wrong under the form.
async function work(fn, rename = {}) {
  if (ui.busy) return;
  ui.busy = true;
  ui.error = '';
  root?.querySelectorAll('button').forEach(b => { b.disabled = true; });
  try { await fn(); }
  catch (err) { ui.error = rename[err.message] || err.message; if (!/^[\w-]+$|^HTTP/.test(ui.error)) console.error(err); }
  ui.busy = false;
  draw();
}

// Signed in on the server; take this device's data along, or ask first when the account has data of its own.
async function enter(res) {
  if (res.recovery) ui.code = res.recovery;
  if (!res.created && sync.mustAsk(res.me)) { Object.assign(ui, { mode: 'merge', merge: res, error: '' }); return; }
  await finish(res, true);
}
async function finish(res, keep) {
  await sync.start(res, { keep });
  Object.assign(ui, { mode: 'signin', merge: null, google: null, error: '', note: res.googlePic ? FROM_GOOGLE : '', username: '' });
}

const field = (label, attrs, hint) => el('label', { class: 'field' }, label, el('input', { ...NO_AUTOCORRECT, ...attrs }), hint ? el('small', {}, hint) : null);
const userField = (attrs = {}, hint = null) => field('Username', { name: 'username', autocomplete: 'username', maxlength: 24, required: true, value: ui.username, oninput: e => { ui.username = e.target.value; }, ...attrs }, hint);
const passField = (label, name, auto, hint) => field(label, { name, type: 'password', autocomplete: auto, maxlength: 200, required: true }, hint);
const errorLine = () => (ui.error ? el('p', { class: 'account-error', role: 'alert' }, say(ui.error)) : null);
const link = (text, onclick) => el('button', { class: 'link-btn', type: 'button', onclick }, text);
function form(onsubmit, ...children) {
  return el('form', {
    class: 'account-form', onsubmit: e => { e.preventDefault(); onsubmit(Object.fromEntries(new FormData(e.target))); },
  }, ...children);
}
const plural = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const localText = () => { const { stats, saved } = sync.localCounts(); return [stats ? plural(stats, 'result') : '', saved ? plural(saved, 'saved question') : ''].filter(Boolean).join(' and '); };

function signedOutView() {
  const google = why => (googleId ? [googleButton(why, 'signin'), el('div', { class: 'or' }, 'or')] : []);
  const st = sync.state;
  const again = st && !st.token ? el('p', { class: 'account-note' }, `This device was signed out of ${st.me.username || st.me.google}. Sign in again to keep syncing; nothing here was lost.`) : null;
  const intro = el('p', { class: 'lede' }, 'Sign in on your phone, laptop or any other device to get the same stats, saved questions and settings on all of them. You don\'t need an account to practice.');

  if (ui.mode === 'merge') {
    return [el('h1', {}, 'One more thing'), el('div', { class: 'account-card' },
      el('p', {}, `This device already has ${localText()} from before you signed in. Add them to your account?`),
      el('div', { class: 'actions' },
        el('button', { class: 'btn primary', type: 'button', onclick: () => work(() => finish(ui.merge, true)) }, 'Add them to my account'),
        el('button', { class: 'btn', type: 'button', onclick: () => work(() => finish(ui.merge, false)) }, "They're not mine: remove them")),
      el('p', { class: 'small-note' }, 'Either way your account\'s own data and settings are used here. Removing deletes them from this device for good.'),
      errorLine())];
  }
  if (ui.mode === 'google-new') {
    const g = ui.google;
    return [el('h1', {}, 'Pick a username'), el('div', { class: 'account-card' },
      el('p', {}, 'There\'s no pts account for ', el('b', {}, g.email || 'this Google account'), ' yet. Choose a username to make one.'),
      form(f => work(async () => enter(await ask('google', { idToken: g.idToken, nonce: g.nonce, create: true, username: f.username, picture: !!g.usePicture }))),
        userField({ minlength: 3 }, 'Other players can see it, so it doesn\'t have to be your real name.'),
        g.picture ? el('label', { class: 'check google-pic' },
          el('input', { type: 'checkbox', checked: g.usePicture, onchange: e => { g.usePicture = e.target.checked; } }),
          el('img', { src: g.picture, alt: '', width: 40, height: 40, referrerpolicy: 'no-referrer', onerror: e => e.target.remove() }),
          el('span', {}, 'Use my Google picture', el('small', {}, 'Players in your rooms see it. You can change it any time.'))) : null,
        errorLine(),
        el('button', { class: 'btn primary', type: 'submit' }, 'Create my account')),
      el('p', { class: 'small-note' }, el('a', { href: 'privacy.html' }, 'What\'s kept'), ' · ', el('a', { href: 'terms.html' }, 'Terms')),
      el('p', { class: 'account-switch' }, 'Already have a pts account? ', link('Sign in to it', () => go('signin', { google: null, username: '', note: 'Sign in with your username, then connect Google from the account page.' }))))];
  }
  if (ui.mode === 'signup') {
    return [el('h1', {}, 'Create an account'), intro, el('div', { class: 'account-card' }, ...google('Continue with Google'),
      form(f => {
        if (f.password !== f.again) { ui.error = ''; root.querySelector('.account-error')?.remove(); root.querySelector('form').append(el('p', { class: 'account-error', role: 'alert' }, "The two passwords don't match.")); return; }
        work(async () => enter(await ask('signup', { username: f.username, password: f.password })));
      },
      userField({ minlength: 3 }),
      passField('Password', 'password', 'new-password', 'At least 8 characters. Don\'t reuse your school password.'),
      passField('Password again', 'again', 'new-password'),
      errorLine(),
      el('button', { class: 'btn primary', type: 'submit' }, 'Create account')),
      el('p', { class: 'small-note' }, 'No email needed. ', el('a', { href: 'privacy.html' }, 'What\'s kept'), ' · ', el('a', { href: 'terms.html' }, 'Terms')),
      el('p', { class: 'account-switch' }, 'Have an account? ', link('Sign in', () => go('signin'))))];
  }
  if (ui.mode === 'recover') {
    return [el('h1', {}, 'Forgot your password?'), el('div', { class: 'account-card' },
      el('p', {}, 'Type the recovery code you got when you made the account, and pick a new password. All your devices will be signed out.',
        googleId ? ' If you connected Google, you can just sign in with it instead.' : ''),
      form(f => work(async () => enter(await ask('recover', { username: f.username, code: f.code, password: f.password })), { wrong: 'wrong-code' }),
        userField(),
        field('Recovery code', { name: 'code', autocomplete: 'off', required: true, placeholder: 'XXXX-XXXX-XXXX-XXXX', maxlength: 40 }),
        passField('New password', 'password', 'new-password', 'At least 8 characters.'),
        errorLine(),
        el('button', { class: 'btn primary', type: 'submit' }, 'Change password and sign in')),
      el('p', { class: 'account-switch' }, link('Back to sign in', () => go('signin'))))];
  }
  return [el('h1', {}, 'Sign in'), again || intro, el('div', { class: 'account-card' },
    ui.note ? el('p', { class: 'account-note' }, ui.note) : null,
    ...google('Sign in with Google'),
    form(f => work(async () => enter(await ask('signin', { username: f.username, password: f.password }))),
      userField(), passField('Password', 'password', 'current-password'),
      errorLine(),
      el('button', { class: 'btn primary', type: 'submit' }, 'Sign in')),
    el('p', { class: 'account-switch' }, 'New here? ', link('Create an account', () => go('signup')), ' · ', link('Forgot password', () => go('recover'))))];
}

function statusText() {
  const st = sync.state, n = sync.pending;
  if (sync.status === 'syncing') return 'Syncing…';
  if (sync.status === 'offline' || navigator.onLine === false) return n ? `Offline: ${plural(n, 'change')} will sync when you're back online.` : "Can't reach the account server right now. Trying again soon.";
  return st?.at ? `Everything is synced (${timeAgo(st.at)}).` : 'Syncing…';
}

const copyButton = text => {
  const b = el('button', { class: 'btn small', type: 'button' }, 'Copy');
  b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { prompt('Copy this code:', text); } });
  return b;
};
const codeCard = () => el('div', { class: 'account-card code-card' },
  el('h2', {}, 'Save your recovery code'),
  el('p', {}, "If you forget your password, this code is the only way back in. Write it down or screenshot it; it won't be shown again."),
  el('p', { class: 'recovery-code' }, el('code', {}, ui.code), copyButton(ui.code)),
  el('button', { class: 'btn primary', type: 'button', onclick: () => { ui.code = ''; draw(); } }, 'I saved it'));

// Name and picture: what the other players in a room see.
function profileCard(me, setMe) {
  const name = store.get('lockout.name', '') || me.username || '';
  const save = async data => { setMe(await askMine('picture', { ...data, tab: sync.tab })); sync.emit('account'); };
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) work(async () => { const p = await choosePicture(f); if (p) { ui.saving = 'Uploading your picture…'; status(); try { await save({ data: p.base64 }); } finally { ui.saving = ''; } } });
  } });
  const status = () => { const s = root.querySelector('.profile-status'); if (s) s.textContent = ui.saving || ''; };
  const pick = () => file.click();
  const input = el('input', { ...NO_AUTOCORRECT, name: 'nickname', maxlength: 24, value: name, placeholder: 'e.g. Toby', onchange: e => {
    const v = e.target.value.trim();
    if (!v) { e.target.value = name; return; }
    store.set('lockout.name', v);
    sync.emit('account');
  } });
  return el('div', { class: 'account-card profile' },
    el('button', { class: 'profile-pic', type: 'button', onclick: pick, 'aria-label': me.pic ? 'Change your picture' : 'Add a picture' }, avatar({ name, pic: me.pic }, { big: true, even: true })),
    el('div', { class: 'profile-body' },
      el('label', { class: 'field' }, 'Name in rooms', input),
      el('div', { class: 'actions' },
        el('button', { class: 'btn', type: 'button', onclick: pick }, me.pic ? 'Change picture' : 'Add a picture'),
        me.pic ? el('button', { class: 'btn', type: 'button', onclick: () => work(() => save({ remove: true })) }, 'Remove picture') : null),
      el('p', { class: 'small-note profile-status', role: 'status' }, ui.saving || ''),
      el('p', { class: 'small-note' }, 'A photo or a GIF. Players in your rooms see it, so pick one you\'re fine with strangers seeing.'),
      file));
}

// What this person reported and what came of it (looked up on the site's public GitHub issues).
const redrawPage = () => draw();
const STATES = { open: 'Not fixed yet', fixed: 'Fixed', closed: 'Closed, not changed' };
let lookUp = null, looked = 0;
function reportsCard() {
  const all = myReports();
  if (!all.length) return null;
  const list = el('ul', { class: 'device-list my-reports' });
  const draw = (find, failed) => list.replaceChildren(...all.slice(0, ui.allReports ? 300 : 5).map(r => {
    const at = find?.(r), [set, round, num] = (r.src || '').split('|');
    const where = set ? [setName(set), round && (/^\d+$/.test(round) ? `Round ${round}` : round), num && `#${num}`].filter(Boolean).join(', ') : `Question ${r.id}`;
    return el('li', {},
      el('span', {}, el('a', { href: `${r.comp ? `?comp=${r.comp}` : ''}#questions?id=${r.id}` }, where),
        el('small', {}, [REASONS.find(([k]) => k === r.reason)?.[1], `reported ${timeAgo(r.at)}`].filter(Boolean).join(' · '))),
      at ? el('a', { class: 'report-state', 'data-state': at.state, href: `https://github.com/${CONFIG.repo}/issues/${at.number}`, target: '_blank', rel: 'noopener', title: 'See it on GitHub' }, STATES[at.state])
        : el('span', { class: 'report-state' }, find ? '' : failed ? 'Can\'t check right now' : '…'));
  }));
  draw(null);
  if (!lookUp || Date.now() - looked > 60e3) { lookUp = reportStates(); looked = Date.now(); }
  lookUp.then(find => draw(find), () => { lookUp = null; draw(null, true); });
  return el('div', { class: 'account-card' }, el('h2', {}, 'Your question reports'), list,
    all.length > 5 && !ui.allReports ? el('button', { class: 'btn small', type: 'button', onclick: () => { ui.allReports = true; redrawPage(); } }, `Show all ${all.length}`) : null);
}

function signedInView() {
  const me = sync.state.me;
  const setMe = r => { sync.edit(st => { st.me = r.me; }); if (r.recovery) ui.code = r.recovery; };
  const open = (key, title, ...body) => el('details', { class: 'account-more', open: ui.confirm === key, ontoggle: e => { if (e.target.open) ui.confirm = key; else if (ui.confirm === key) ui.confirm = ''; } },
    el('summary', {}, title), el('div', { class: 'account-more-body' }, ...body, ui.confirm === key ? errorLine() : null));
  const signOut = clear => work(async () => {
    await sync.run();
    if (sync.pending && !confirm(`${plural(sync.pending, 'change')} on this device couldn't be synced yet. Sign out anyway?`)) return;
    await askMine('signout').catch(err => { if (!['offline', 'signed-out'].includes(err.message)) throw err; });
    sync.stop({ clear });
    go('signin');
  });

  return [
    el('div', { class: 'account-top' }, el('h1', {}, me.username || me.google || 'Your account'),
      el('p', { class: 'account-status', role: 'status' }, statusText())),
    ui.code ? codeCard() : null,
    ui.note ? el('p', { class: 'account-note' }, ui.note) : null,
    !ui.confirm ? errorLine() : null,
    profileCard(me, setMe),
    el('div', { class: 'account-card' },
      el('h2', {}, 'What syncs'),
      el('p', {}, 'Your stats, saved questions, question reports, practice and room settings, name, picture, theme and SB/OSB choice. Changes show up on your other devices within a few seconds. The read-aloud voice stays separate on each device, since devices have different voices.'),
      el('div', { class: 'actions' },
        el('button', { class: 'btn', type: 'button', onclick: () => work(() => sync.run()) }, 'Sync now'),
        el('button', { class: 'btn', type: 'button', onclick: () => signOut(false) }, 'Sign out'),
        el('button', { class: 'btn', type: 'button', onclick: () => signOut(true), title: 'For a shared computer: also removes your stats, saved questions and settings from this device. They stay in your account.' }, 'Sign out and clear this device'))),
    reportsCard(),
    el('div', { class: 'account-card' },
      el('h2', {}, 'Devices'),
      el('ul', { class: 'device-list' }, me.devices.map(d => el('li', {},
        el('span', {}, el('b', {}, d.device), d.here ? ' (this one)' : '', el('small', {}, d.here ? 'Signed in now' : `Last used ${timeAgo(d.seen)}`)),
        d.here ? null : el('button', { class: 'btn small', type: 'button', onclick: () => work(async () => setMe(await askMine('signout', { device: d.id }))) }, 'Sign out')))),
      me.devices.length > 2 ? el('button', { class: 'btn small', type: 'button', onclick: () => work(async () => setMe(await askMine('signout', { others: true }))) }, 'Sign out all the others') : null),
    el('div', { class: 'account-card' },
      el('h2', {}, 'Signing in'),
      me.google ? el('p', {}, 'Google: ', el('b', {}, me.google))
        : googleId ? el('div', { class: 'row-line' }, googleButton('Connect Google', 'link'), el('small', {}, 'Then you can sign in with either one.')) : null,
      me.password
        ? open('password', 'Change password', form(f => work(async () => { setMe(await askMine('password', { current: f.current, next: f.next })); ui.confirm = ''; ui.note = 'Password changed. Your other devices were signed out.'; }, { wrong: 'wrong-current' }),
          el('input', { type: 'text', name: 'username', autocomplete: 'username', value: me.username, hidden: true }),
          passField('Current password', 'current', 'current-password'), passField('New password', 'next', 'new-password', 'At least 8 characters.'),
          el('button', { class: 'btn primary', type: 'submit' }, 'Change password')))
        : open('password', me.username ? 'Add a password' : 'Add a username and password', el('p', {}, 'For devices where Google sign-in is blocked, like some school Chromebooks.'),
          form(f => work(async () => { setMe(await askMine('password', { username: f.username, next: f.next })); ui.confirm = ''; }),
            me.username ? el('input', { type: 'text', name: 'username', autocomplete: 'username', value: me.username, hidden: true }) : userField({ minlength: 3 }), passField('Password', 'next', 'new-password', 'At least 8 characters.'),
            el('button', { class: 'btn primary', type: 'submit' }, 'Add'))),
      me.password ? open('recovery', 'Get a new recovery code', el('p', {}, 'The old one stops working.'),
        form(f => work(async () => { setMe(await askMine('recovery', { current: f.current })); ui.confirm = ''; scrollTo(0, 0); }, { wrong: 'wrong-current' }),
          passField('Current password', 'current', 'current-password'), el('button', { class: 'btn primary', type: 'submit' }, 'Get a new code'))) : null,
      open('delete', 'Delete account', el('p', {}, 'Deletes the account and everything synced to it, for good. What\'s on this device stays on this device.'),
        form(f => work(async () => { await askMine('delete', { current: f.current }); sync.stop(); go('signin', { note: 'Your account was deleted.' }); }, { wrong: 'wrong-current' }),
          me.password ? passField('Current password', 'current', 'current-password') : el('label', { class: 'check' }, el('input', { type: 'checkbox', required: true }), ' Yes, delete my account'),
          el('button', { class: 'btn bad', type: 'submit' }, 'Delete my account'))),
      el('p', { class: 'small-note' }, el('a', { href: 'privacy.html' }, "What's kept about your account")))];
}

// Another form, or signing in or out, starts at the top: on a phone the button that led there is far down.
let shown = '';
function draw() {
  drawButton();
  if (!visible()) return;
  const parts = sync.signedIn ? signedInView() : signedOutView();
  root.replaceChildren(...parts.filter(Boolean));
  const now = sync.signedIn ? 'account' : ui.mode;
  if (shown && now !== shown) scrollTo(0, 0);
  shown = now;
}
// For news from the server that comes in while someone may be typing: keeps what they typed and where they are.
const typing = () => visible() && root.contains(document.activeElement) && document.activeElement.matches('input:not([type="checkbox"])');
function drawKeeping() {
  const inputs = () => [...(root?.querySelectorAll('input[name]') || [])];
  const old = inputs().map(i => i.value), at = typing() ? inputs().indexOf(document.activeElement) : -1;
  draw();
  inputs().forEach((i, k) => { if (old[k]) i.value = old[k]; });
  if (at >= 0) inputs()[at]?.focus({ preventScroll: true });
}

// The top bar's button (Stats and the account): a person, or the account's first letter with a dot for how syncing is going.
function drawButton() {
  const b = $('#account-btn');
  if (!b) return;
  const st = sync.state, name = st?.token ? st.me.username || st.me.google || '' : '';
  // It opens Stats, with the account a tab away; a device that was signed out needs the sign-in page.
  b.href = st && !st.token ? '#account' : '#stats';
  b.hidden = false;   // hidden in pages from before 2027-01-02
  const tab = $('#me-account');
  if (tab) tab.textContent = st?.token ? 'Account' : 'Sign in';
  b.classList.toggle('in', !!st?.token);
  b.dataset.sync = !st ? '' : !st.token ? 'out' : sync.status === 'offline' ? 'offline' : 'ok';
  const pic = st?.token ? st.me.pic || '' : '', letter = b.querySelector('.account-letter');
  if (letter.dataset.is !== `${name}|${pic}`) {
    letter.dataset.is = `${name}|${pic}`;
    letter.replaceChildren(...(pic ? [avatar({ name, pic }, { even: true })] : [name ? name[0].toUpperCase() : '']));
  }
  b.title = name ? `Your stats and account: ${name}` : st ? 'Signed out: sign in again' : 'Your stats, or sign in';
  b.setAttribute('aria-label', b.title);
}

export function drawAccount() {
  draw();
  askConfig(drawKeeping);
  // the devices list, as of now
  if (sync.signedIn && !pendingGoogle) askMine('me').then(r => { sync.edit(st => { st.me = r.me; }); if (!ui.confirm && !ui.busy && !typing()) draw(); }).catch(() => {});
}

async function finishGoogle() {
  const g = pendingGoogle;
  pendingGoogle = null;
  if (!g) return;
  if (g.error) { ui.error = g.error; draw(); return; }
  if (g.why === 'link' && sync.signedIn) {
    await work(async () => { const r = await askMine('link', g); sync.edit(st => { st.me = r.me; }); ui.note = `Google is connected: you can sign in with ${r.me.google} now.${r.googlePic ? ` ${FROM_GOOGLE}` : ''}`; sync.emit('account'); });
    return;
  }
  await work(async () => {
    try { await enter(await ask('google', { idToken: g.idToken, nonce: g.nonce })); }
    catch (err) {
      if (err.message !== 'no-account') throw err;
      Object.assign(ui, { mode: 'google-new', username: '', google: { ...g, email: err.info?.email, picture: pictureIn(g.idToken), usePicture: true } });
    }
  });
}

// Call before the first route(). onApplied({keys, stats}) runs when other devices' changes came in.
export function initAccount({ onApplied, onChange }) {
  if (!API) { $('#me-account')?.remove(); return; }
  root = $('#account-root');
  takeGoogleReturn();
  sync.on('applied', onApplied);
  sync.on('account', () => { draw(); onChange?.(); });
  sync.on('status', () => {
    drawButton();
    const line = visible() && root.querySelector('.account-status');
    if (line) line.textContent = statusText();
  });
  sync.install();
  drawButton();
  $('[data-google]')?.toggleAttribute('hidden', !googleId);
  addEventListener('hashchange', () => { if (location.hash !== '#account') Object.assign(ui, { error: '', note: '', confirm: '' }); });
  if (pendingGoogle) setTimeout(finishGoogle);
}

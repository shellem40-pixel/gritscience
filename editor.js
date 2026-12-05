'use strict';
/* =========================================================
   편집 모드: 홈페이지 화면에서 글자와 카드를 바로 고치기
   ---------------------------------------------------------
   ■ 방문자: data/edits.json 에 저장된 수정 글자를 불러와 기본 글자 대신 보여 줍니다.
   ■ 원장님: 주소 뒤에 ?edit 를 붙여 들어오면 편집 모드가 켜집니다.
       예) https://gritscience.kr/?edit
           https://shellem40-pixel.github.io/gritscience/?edit
   ■ 저장소 찾기
       - github.io 주소: 주소에 들어 있는 저장소 이름을 씀 (gritscience-new 주소면 gritscience-new)
       - gritscience.kr 같은 도메인 주소: 주소에 저장소 이름이 없으므로 아래 CONFIG.repo(gritscience)를 씀
   ■ 고칠 수 있는 곳
       - data-edit="이름" 글자 → data/edits.json 에 저장
         ('@'로 시작하면 여러 페이지가 함께 쓰는 글자)
       - 겨울방학 특강 카드(data-wf="카드id|칸") → data/winter.json 에 저장
         카드 추가·삭제·순서 바꾸기·그림 넣기·홈에 표시도 여기서 합니다.
       - 카드 그림 → assets/uploads/ 폴더에 저장
   ■ 위 파일들은 이 앱의 "깃허브에 올려줘"가 덮어쓰지 않으므로 화면에서 고친 내용이 지워지지 않습니다.
   ■ 토큰은 이 브라우저(localStorage)에만 보관하고, 홈페이지 파일에는 넣지 않습니다.
   ■ app.js 가 화면을 다 그렸다는 신호(window.GRIT_READY)를 기다린 뒤 시작합니다.
   ========================================================= */
(function () {
  const CONFIG = {
    owner: 'shellem40-pixel',      // github.io 주소가 아닐 때(도메인 주소, 미리보기) 쓰는 기본 저장소
    repo: 'gritscience',
    branch: 'main',
    file: 'data/edits.json',
    winterFile: 'data/winter.json',
    uploadDir: 'assets/uploads',
    tokenKey: 'grit-editor-token',
    modeKey: 'grit-editor-on',
    tokenUrl: 'https://github.com/settings/personal-access-tokens/new',
    revealAfter: 1500,             // 수정 글자를 못 불러와도 이 시간(ms) 뒤에는 글자를 보여 줌
    readyWait: 6000,               // 화면 그리기 신호를 최대 이 시간(ms)까지 기다림
    imageMax: 1080,                // 올리는 그림의 긴 변 최대 크기(px)
    gifKeepBytes: 1.5 * 1024 * 1024 // 이보다 작은 GIF 는 움직임을 살리려고 줄이지 않음
  };

  const PAGE_NAMES = { home: '홈', schedule: '시간표&커리큘럼', curriculum: '커리큘럼', notice: '공지사항', blog: '블로그' };

  /* ----- 1. 불러오는 동안 원래 글자가 깜빡이지 않게 잠깐 숨김 ----- */
  const root = document.documentElement;
  root.classList.add('edits-pending');
  const revealTimer = setTimeout(reveal, CONFIG.revealAfter);
  function reveal() {
    clearTimeout(revealTimer);
    root.classList.remove('edits-pending');
  }

  /* ----- 저장소(브라우저) 안전하게 쓰기: 막힌 환경에서도 오류 없이 ----- */
  function safeStore(type) {
    let s = null;
    try { s = window[type]; s.getItem('x'); } catch (e) { s = null; }
    return {
      get(k) { try { return s ? s.getItem(k) : null; } catch (e) { return null; } },
      set(k, v) { try { if (s) s.setItem(k, v); } catch (e) { /* 무시 */ } },
      del(k) { try { if (s) s.removeItem(k); } catch (e) { /* 무시 */ } }
    };
  }
  const local = safeStore('localStorage');
  const session = safeStore('sessionStorage');

  const params = new URLSearchParams(location.search);
  if (params.has('edit')) session.set(CONFIG.modeKey, '1');
  const editMode = params.has('edit') || session.get(CONFIG.modeKey) === '1';

  const REPO = detectRepo();
  const API = `https://api.github.com/repos/${REPO.owner}/${REPO.repo}`;
  const RAW = `https://raw.githubusercontent.com/${REPO.owner}/${REPO.repo}/${REPO.branch}/`;

  /* github.io 주소면 주소에서 저장소 이름을 읽음 (저장소 이름을 바꿔도 그대로 동작)
     도메인 주소(gritscience.kr)에는 저장소 이름이 없으므로 기본 저장소(gritscience)를 씀 */
  function detectRepo() {
    const host = location.hostname;
    if (host.endsWith('.github.io')) {
      const owner = host.replace(/\.github\.io$/, '');
      const first = location.pathname.split('/').filter(Boolean)[0];
      const repo = first && !first.includes('.') ? first : host;
      return { owner, repo, branch: CONFIG.branch };
    }
    return { owner: CONFIG.owner, repo: CONFIG.repo, branch: CONFIG.branch };
  }

  /* ----- app.js 가 쓰는 도구 ----- */
  window.GRIT_EDIT = {
    on: editMode,
    /* 편집 모드에서는 방금 올린 그림도 바로 보이게 GitHub 원본 주소를 씀 */
    assetUrl(p) {
      if (!p) return '';
      if (/^(https?:|data:|blob:)/i.test(p)) return p;
      return editMode ? RAW + p.replace(/^\.?\//, '') : p;
    },
    /* 편집 모드에서는 GitHub에서 바로 읽어 방금 저장한 내용도 보이게 함. 파일이 없으면 null */
    async readJson(path) {
      if (editMode) {
        try {
          const r = await readFile(path, getToken());
          if (!r.exists) return null;
          return JSON.parse(r.text);
        } catch (e) { /* 아래 방법으로 다시 시도 */ }
      }
      const res = await fetch(`${path}?v=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return null;
      return res.json();
    }
  };

  /* ----- 상태 ----- */
  const state = {
    page: 'page',
    els: [],
    defaults: {},   // 처음 화면에 그려진 글자
    baseline: {},   // 마지막으로 저장된(또는 불러온) 글자
    data: emptyData(),
    token: null,    // 브라우저 저장이 막혔을 때 임시 보관
    saving: false,
    leaving: false
  };

  /* 겨울방학 특강 카드 편집 상태 */
  const W = { ready: false, dirty: false, pending: {}, target: null, file: null };

  function emptyData() { return { version: 1, pages: {}, shared: {} }; }
  function normalize(d) {
    if (!d || typeof d !== 'object') return emptyData();
    if (!d.pages || typeof d.pages !== 'object') d.pages = {};
    if (!d.shared || typeof d.shared !== 'object') d.shared = {};
    return d;
  }
  function keyOf(el) { return el.dataset.edit; }
  function isShared(key) { return key.charAt(0) === '@'; }
  function pageName() { return PAGE_NAMES[state.page] || state.page; }
  function uniqueKeys() { return [...new Set(state.els.map(keyOf))]; }
  function firstEl(key) { return state.els.find((el) => keyOf(el) === key); }

  /* =========================================================
     글자 정리: 허용한 꾸밈(줄바꿈, 굵게, 강조, 작은 글씨, 링크)만 남김
     ========================================================= */
  const TAGS = { EM: 'em', I: 'em', STRONG: 'strong', B: 'strong', SMALL: 'small', A: 'a' };

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function escAttr(s) { return esc(s).replace(/"/g, '&quot;'); }
  function safeHref(h) {
    h = (h || '').trim();
    return /^(https?:|tel:|mailto:|#|[\w.\-/]+\.html)/i.test(h) ? h : '';
  }
  function safeClass(c) {
    c = (c || '').trim();
    return /^[\w\s-]+$/.test(c) ? c : '';
  }

  function walk(node) {
    let out = '';
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) { out += esc(n.nodeValue.replace(/[ \t\r\n]+/g, ' ')); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === 'BR') { out += '<br>'; return; }
      if (tag === 'DIV' || tag === 'P') {
        if (out && !/<br>$/.test(out)) out += '<br>';
        out += walk(n);
        return;
      }
      const t = TAGS[tag];
      if (!t) { out += walk(n); return; }
      let attrs = '';
      const cls = safeClass(n.getAttribute('class'));
      if (cls) attrs += ` class="${escAttr(cls)}"`;
      if (t === 'a') {
        const href = safeHref(n.getAttribute('href'));
        if (href) attrs += ` href="${escAttr(href)}"`;
        if (n.getAttribute('target') === '_blank') attrs += ' target="_blank" rel="noopener"';
      }
      const inner = walk(n);
      if (!inner) return;
      out += `<${t}${attrs}>${inner}</${t}>`;
    });
    return out;
  }

  function clean(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    return walk(tpl.content).replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '');
  }

  /* 전화번호·이메일 글자를 고치면 누를 때 연결되는 주소도 함께 맞춤 */
  function fixLinks(el) {
    const links = el.matches('a') ? [el] : Array.from(el.querySelectorAll('a'));
    links.forEach(a => {
      const href = a.getAttribute('href') || '';
      const text = a.textContent.trim();
      if (href.startsWith('tel:')) {
        const digits = text.replace(/[^\d+]/g, '');
        if (digits.length >= 8) a.setAttribute('href', 'tel:' + digits);
      } else if (href.startsWith('mailto:') && /^[^\s@]+@[^\s@]+$/.test(text)) {
        a.setAttribute('href', 'mailto:' + text);
      }
    });
  }

  /* 같은 이름의 다른 글자도 똑같이 맞춤 */
  function syncSame(el) {
    const key = keyOf(el);
    state.els.forEach(o => {
      if (o !== el && keyOf(o) === key && o.innerHTML !== el.innerHTML) {
        o.innerHTML = el.innerHTML;
        fixLinks(o);
      }
    });
  }

  /* =========================================================
     2. 시작: 화면이 다 그려진 뒤(app.js 다음) → 저장된 수정 글자 불러오기 → 적용
     ========================================================= */
  function boot() { setTimeout(init, 0); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  async function waitForPage() {
    if (!window.GRIT_READY) return;
    try {
      await Promise.race([
        window.GRIT_READY,
        new Promise(r => setTimeout(r, CONFIG.readyWait))
      ]);
    } catch (e) { /* 그대로 진행 */ }
  }

  async function init() {
    await waitForPage();
    state.page = (document.body && document.body.dataset.page) || 'page';
    state.els = Array.from(document.querySelectorAll('[data-edit]'));
    state.els.forEach(el => {
      const key = keyOf(el);
      if (!(key in state.defaults)) state.defaults[key] = clean(el.innerHTML);
    });

    try {
      state.data = editMode ? await loadForEditor() : await loadFromSite();
    } catch (e) {
      state.data = emptyData();
    }
    applyEdits();
    reveal();
    document.dispatchEvent(new CustomEvent('edits:applied', { detail: { shared: state.data.shared || {} } }));
    if (editMode) startEditor();
  }

  async function loadFromSite() {
    const res = await fetch(`${CONFIG.file}?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return emptyData();
    return normalize(await res.json());
  }

  async function loadForEditor() {
    try {
      const remote = await readRemote(getToken());
      return remote.data;
    } catch (e) {
      try { return await loadFromSite(); } catch (e2) { return emptyData(); }
    }
  }

  function applyEdits() {
    const mine = state.data.pages[state.page] || {};
    const shared = state.data.shared || {};
    state.els.forEach(el => {
      const key = keyOf(el);
      const src = isShared(key) ? shared : mine;
      if (Object.prototype.hasOwnProperty.call(src, key)) {
        const html = clean(src[key]);
        if (html) el.innerHTML = html;
      }
      fixLinks(el);
    });
  }

  /* =========================================================
     3. GitHub 읽기·쓰기
     ========================================================= */
  function getToken() { return local.get(CONFIG.tokenKey) || state.token; }
  function setToken(t) { state.token = t; local.set(CONFIG.tokenKey, t); }
  function forgetToken() { state.token = null; local.del(CONFIG.tokenKey); }

  async function gh(method, path, token, body) {
    const headers = { Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    try {
      return await fetch(API + path, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store'
      });
    } catch (e) {
      throw editorError(0);
    }
  }

  function editorError(status) {
    const messages = {
      0: '인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
      401: '토큰이 맞지 않거나 기간이 끝났어요. 토큰을 다시 넣어 주세요.',
      403: '이 토큰에는 저장 권한이 없어요. Contents 권한을 Read and write로 만들었는지 확인해 주세요.',
      404: `저장소를 찾지 못했어요. 토큰을 만들 때 ${REPO.repo} 저장소를 골랐는지 확인해 주세요.`,
      413: '그림 파일이 너무 커요. 더 작은 그림으로 다시 넣어 주세요.'
    };
    const err = new Error(messages[status] || `저장하지 못했어요. (오류 ${status}) 잠시 뒤 다시 시도해 주세요.`);
    err.status = status;
    return err;
  }

  function b64encode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  function b64decode(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  /* 파일 하나 읽기: { exists, text, sha } */
  async function readFile(path, token) {
    const res = await gh('GET', `/contents/${path}?ref=${encodeURIComponent(REPO.branch)}&t=${Date.now()}`, token);
    if (res.status === 404) return { exists: false, text: '', sha: null };
    if (!res.ok) throw editorError(res.status);
    const json = await res.json();
    return { exists: true, text: json.content ? b64decode(json.content) : '', sha: json.sha || null };
  }

  /* 파일 하나 쓰기 (content 는 base64) */
  function putFile(path, content, message, sha, token) {
    const body = { message, content, branch: REPO.branch };
    if (sha) body.sha = sha;
    return gh('PUT', `/contents/${path}`, token, body);
  }

  async function readRemote(token) {
    const r = await readFile(CONFIG.file, token);
    if (!r.exists) return { data: emptyData(), sha: null };
    let data = emptyData();
    try { data = normalize(JSON.parse(r.text)); } catch (e) { /* 빈 파일로 취급 */ }
    return { data, sha: r.sha };
  }

  /* 이 페이지에서 처음 글자와 다른 것만 모음 (페이지 전용 / 함께 쓰는 글자 나눠서) */
  function collectEdits() {
    const page = {};
    const shared = {};
    const sharedKeys = [];
    uniqueKeys().forEach(key => {
      const el = firstEl(key);
      const html = clean(el.innerHTML);
      const changed = html && html !== state.defaults[key];
      if (isShared(key)) {
        sharedKeys.push(key);
        if (changed) shared[key] = html;
      } else if (changed) {
        page[key] = html;
      }
    });
    return { page, shared, sharedKeys };
  }

  async function writeRemote(token, attempt) {
    attempt = attempt || 0;
    const remote = await readRemote(token);
    const data = remote.data;
    const mine = collectEdits();

    if (Object.keys(mine.page).length) data.pages[state.page] = mine.page;
    else delete data.pages[state.page];

    mine.sharedKeys.forEach(k => {
      if (Object.prototype.hasOwnProperty.call(mine.shared, k)) data.shared[k] = mine.shared[k];
      else delete data.shared[k];
    });
    data.updated = new Date().toISOString();

    const res = await putFile(CONFIG.file, b64encode(JSON.stringify(data, null, 2) + '\n'),
      `홈페이지 글자 수정: ${pageName()}`, remote.sha, token);
    if ((res.status === 409 || res.status === 422) && attempt < 2) return writeRemote(token, attempt + 1);
    if (!res.ok) throw editorError(res.status);
    state.data = data;
  }

  /* =========================================================
     4. 겨울방학 특강 카드 편집 (data/winter.json)
     ========================================================= */
  const WF_SINGLE = ['grade', 'status', 'name', 'period', 'target', 'book'];
  const WF_REQUIRED = ['grade', 'name'];
  const WF_EMPTY = {
    times: '추후 안내', period: '추후 안내', book: '추후 안내',
    target: '상담 시 안내', feat: '상담 시 안내',
    goal: '과정 목표는 상담 시 안내드립니다.'
  };
  const PLACEHOLDERS = ['추후 안내', '상담 시 안내', '과정 목표는 상담 시 안내드립니다.'];

  function wfKey(el) { return el.dataset.wf || ''; }
  function wfId(el) { return wfKey(el).split('|')[0]; }
  function wfField(el) { return wfKey(el).split('|')[1] || ''; }
  function wfEl(id, f) { return document.querySelector(`[data-wf="${id}|${f}"]`); }
  function cardEl(id) { return document.getElementById(`wc-${id}`); }

  function bindWf(el) {
    if (el.dataset.wfBound) return;
    el.dataset.wfBound = '1';
    el.contentEditable = 'true';
    el.spellcheck = false;
    el.setAttribute('title', '눌러서 글자를 고치세요');
    el.addEventListener('focus', () => { el.dataset.prev = el.innerHTML; });
    el.addEventListener('input', () => { syncWf(el); setWinterDirty(); });
    el.addEventListener('keydown', onWfKey);
    el.addEventListener('paste', onPaste);
    el.addEventListener('blur', onWfBlur);
  }

  /* 커리큘럼 쪽에 함께 보이는 이름·대상·시간 맞추기 */
  function syncWf(el) {
    const key = wfKey(el);
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    document.querySelectorAll(`[data-wmirror="${key}"]`).forEach(m => { m.textContent = text; });
    document.querySelectorAll(`[data-wmirror-html="${key}"]`).forEach(m => { m.innerHTML = clean(el.innerHTML) || '추후 안내'; });
  }

  function onWfKey(e) {
    const el = e.currentTarget;
    if (e.key === 'Escape') { el.blur(); return; }
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    if (WF_SINGLE.includes(wfField(el))) { el.blur(); return; }
    if (!document.execCommand('insertLineBreak')) document.execCommand('insertHTML', false, '<br>');
  }

  function onWfBlur(e) {
    const el = e.currentTarget;
    const f = wfField(el);
    const id = wfId(el);
    let html = clean(el.innerHTML);
    if (WF_SINGLE.includes(f)) html = esc(el.textContent.replace(/\s+/g, ' ').trim());
    if (!html) {
      if (WF_REQUIRED.includes(f)) {
        el.innerHTML = el.dataset.prev || '';
        toast('이 칸은 비워 둘 수 없어서 원래 글자로 돌렸어요.');
      } else if (WF_EMPTY[f] || /^w\d+$/.test(f)) {
        el.textContent = WF_EMPTY[f] || '추후 안내';
      } else {
        el.innerHTML = '';
      }
    } else if (html !== el.innerHTML) {
      el.innerHTML = html;
    }
    syncWf(el);

    const card = cardEl(id);
    if (card && f === 'grade') {
      card.dataset.grade = el.textContent.trim();
      if (window.GRIT_WINTER) window.GRIT_WINTER.refreshFilter();
    }
    if (f === 'status' && window.GRIT_WINTER) {
      el.className = 'wc-status ' + window.GRIT_WINTER.statusClass(el.textContent);
    }
  }

  function setWinterDirty() {
    W.dirty = true;
    updateBar();
  }

  function initWinterEditor() {
    const grid = document.querySelector('.winter-grid');
    if (!grid || !window.GRIT_WINTER) return;
    W.ready = true;

    document.querySelectorAll('[data-wf]').forEach(bindWf);
    grid.querySelectorAll('.wc[data-card]').forEach(decorateCard);

    const addBar = document.createElement('div');
    addBar.className = 'wc-addbar';
    addBar.innerHTML = `
      <button type="button" class="wc-add">+ 특강 카드 추가</button>
      <p class="wc-add-help">카드를 추가·삭제하거나 그림을 넣은 뒤 아래 <b>저장하기</b>를 누르세요.<br>
      <b>홈에 표시</b>를 켠 카드는 홈 "특강 · 학원 소식" 슬라이드에 이 순서대로 나와요.</p>`;
    grid.after(addBar);
    addBar.querySelector('.wc-add').addEventListener('click', addCard);

    grid.addEventListener('click', onCardTool);

    W.file = document.createElement('input');
    W.file.type = 'file';
    W.file.accept = 'image/*';
    W.file.hidden = true;
    document.body.appendChild(W.file);
    W.file.addEventListener('change', onImagePicked);
  }

  function decorateCard(card) {
    if (card.querySelector('.wc-tools')) return;
    const tools = document.createElement('div');
    tools.className = 'wc-tools';
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', '카드 관리');
    tools.innerHTML = `
      <button type="button" class="wc-tool" data-tool="home" aria-pressed="false">홈에 표시</button>
      <button type="button" class="wc-tool" data-tool="img">그림 넣기</button>
      <button type="button" class="wc-tool" data-tool="noimg">그림 빼기</button>
      <button type="button" class="wc-tool" data-tool="up" aria-label="앞으로 옮기기">↑</button>
      <button type="button" class="wc-tool" data-tool="down" aria-label="뒤로 옮기기">↓</button>
      <button type="button" class="wc-tool is-danger" data-tool="del">삭제</button>`;
    card.appendChild(tools);
    refreshTools(card);
  }

  function hasImage(card) { return !!(W.pending[card.dataset.card] || card.dataset.image); }

  function refreshTools(card) {
    const on = card.dataset.home === '1';
    const homeBtn = card.querySelector('[data-tool="home"]');
    homeBtn.setAttribute('aria-pressed', String(on));
    homeBtn.textContent = on ? '✓ 홈에 표시 중' : '홈에 표시';
    card.querySelector('[data-tool="img"]').textContent = hasImage(card) ? '그림 바꾸기' : '그림 넣기';
    card.querySelector('[data-tool="noimg"]').disabled = !hasImage(card);
    card.classList.toggle('is-home', on);
  }

  function setCardImage(card, src) {
    const box = card.querySelector('.wc-img');
    if (!box) return;
    if (src) {
      const name = (wfEl(card.dataset.card, 'name') || {}).textContent || '특강';
      box.innerHTML = `<img src="${escAttr(src)}" alt="${escAttr(name)} 안내 그림">`;
      box.classList.remove('is-empty');
      box.hidden = false;
    } else {
      box.innerHTML = '';
      box.hidden = true;
    }
  }

  function onCardTool(e) {
    const btn = e.target.closest('[data-tool]');
    if (!btn) return;
    const card = btn.closest('.wc');
    if (!card) return;
    const id = card.dataset.card;
    const tool = btn.dataset.tool;

    if (tool === 'home') {
      card.dataset.home = card.dataset.home === '1' ? '0' : '1';
      toast(card.dataset.home === '1' ? '홈 슬라이드에 표시해요. 저장하기를 눌러야 반영돼요.' : '홈 슬라이드에서 뺐어요.');
    } else if (tool === 'img') {
      W.target = card;
      W.file.value = '';
      W.file.click();
      return;
    } else if (tool === 'noimg') {
      delete W.pending[id];
      card.dataset.image = '';
      setCardImage(card, '');
    } else if (tool === 'up' || tool === 'down') {
      const sib = tool === 'up' ? card.previousElementSibling : card.nextElementSibling;
      if (!sib || !sib.classList.contains('wc')) { toast(tool === 'up' ? '이미 맨 앞이에요.' : '이미 맨 뒤예요.'); return; }
      if (tool === 'up') sib.before(card); else sib.after(card);
      btn.focus();
    } else if (tool === 'del') {
      const name = ((wfEl(id, 'name') || {}).textContent || '이').trim();
      if (!window.confirm(`"${name}" 카드를 지울까요?\n저장하기를 눌러야 홈페이지에 반영돼요.`)) return;
      delete W.pending[id];
      window.GRIT_WINTER.removeCard(id);
      setWinterDirty();
      toast('카드를 지웠어요. 저장하기를 눌러야 반영돼요.');
      return;
    }
    refreshTools(card);
    setWinterDirty();
  }

  function addCard() {
    const id = 'w-' + Date.now().toString(36);
    const card = window.GRIT_WINTER.addCard({
      id, grade: '학년', name: '새 특강', status: '모집중',
      times: '<b>요일</b> 시간', period: '6주', target: '대상',
      image: '', caption: '', home: false,
      goal: '', book: '', feat: '', weeks: ['', '', '', '', '', '']
    });
    if (!card) return;
    document.querySelectorAll(`[data-wf^="${id}|"]`).forEach(bindWf);
    decorateCard(card);
    setWinterDirty();
    card.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const nameEl = wfEl(id, 'name');
    if (nameEl) {
      setTimeout(() => {
        nameEl.focus();
        const range = document.createRange();
        range.selectNodeContents(nameEl);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }, 300);
    }
    toast('새 카드를 만들었어요. 글자를 고치고 그림을 넣은 뒤 저장하세요.');
  }

  /* ----- 그림: 크기를 줄여서 준비 (GIF 는 작으면 그대로) ----- */
  function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('그림을 읽지 못했어요. 다른 파일로 시도해 주세요.'));
      r.readAsDataURL(file);
    });
  }

  async function prepareImage(file) {
    if (!file || !/^image\//.test(file.type)) throw new Error('그림 파일(jpg, png, gif)만 넣을 수 있어요.');
    if (file.type === 'image/gif' && file.size <= CONFIG.gifKeepBytes) {
      return { dataUrl: await readAsDataUrl(file), ext: 'gif' };
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('그림을 열지 못했어요. 다른 파일로 시도해 주세요.'));
        i.src = url;
      });
      const scale = Math.min(1, CONFIG.imageMax / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return { dataUrl: cv.toDataURL('image/jpeg', 0.86), ext: 'jpg' };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function onImagePicked() {
    const file = W.file.files && W.file.files[0];
    const card = W.target;
    W.target = null;
    if (!file || !card) return;
    try {
      toast('그림을 준비하는 중이에요…');
      const img = await prepareImage(file);
      W.pending[card.dataset.card] = img;
      setCardImage(card, img.dataUrl);
      refreshTools(card);
      setWinterDirty();
      toast('그림을 넣었어요. 저장하기를 누르면 올라가요.');
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function uploadPending(token) {
    for (const id of Object.keys(W.pending)) {
      const card = cardEl(id);
      const img = W.pending[id];
      if (!card) { delete W.pending[id]; continue; }
      const path = `${CONFIG.uploadDir}/winter-${id}-${Date.now().toString(36)}.${img.ext}`;
      const content = img.dataUrl.split(',')[1];
      const res = await putFile(path, content, `특강 카드 그림 올리기: ${id}`, null, token);
      if (!res.ok) throw editorError(res.status);
      card.dataset.image = path;
      delete W.pending[id];
    }
  }

  /* ----- 화면의 카드 → winter.json 내용 ----- */
  function wfVal(id, f, keepHtml) {
    const el = wfEl(id, f);
    if (!el) return '';
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    if (PLACEHOLDERS.includes(text)) return '';
    return keepHtml ? clean(el.innerHTML) : text;
  }

  function collectCards() {
    return Array.from(document.querySelectorAll('.winter-grid .wc[data-card]')).map(card => {
      const id = card.dataset.card;
      const weeks = [];
      for (let k = 1; wfEl(id, 'w' + k); k++) weeks.push(wfVal(id, 'w' + k, true));
      return {
        id,
        grade: wfVal(id, 'grade'),
        name: wfVal(id, 'name') || '특강',
        status: wfVal(id, 'status'),
        times: wfVal(id, 'times', true),
        period: wfVal(id, 'period'),
        target: wfVal(id, 'target'),
        image: card.dataset.image || '',
        caption: wfVal(id, 'caption', true),
        home: card.dataset.home === '1',
        goal: wfVal(id, 'goal', true),
        book: wfVal(id, 'book'),
        feat: wfVal(id, 'feat', true),
        weeks: weeks.length ? weeks : ['', '', '', '', '', '']
      };
    });
  }

  async function saveWinter(token, attempt) {
    attempt = attempt || 0;
    await uploadPending(token);
    const remote = await readFile(CONFIG.winterFile, token);
    const data = { version: 1, classes: collectCards(), updated: new Date().toISOString() };
    const res = await putFile(CONFIG.winterFile, b64encode(JSON.stringify(data, null, 2) + '\n'),
      '겨울방학 특강 카드 수정', remote.sha, token);
    if ((res.status === 409 || res.status === 422) && attempt < 2) return saveWinter(token, attempt + 1);
    if (!res.ok) throw editorError(res.status);
    W.dirty = false;
  }

  /* =========================================================
     5. 편집 모드 화면
     ========================================================= */
  let bar, statusEl, undoBtn, saveBtn, toastEl, toastTimer;

  /* 링크 안에 고칠 글자가 있으면 편집 모드 동안 링크를 꺼 둠 */
  function unlinkEditableLinks() {
    document.querySelectorAll('a[href]').forEach(a => {
      if (a.matches('[data-edit]') || !a.querySelector('[data-edit]')) return;
      a.dataset.edHref = a.getAttribute('href');
      a.removeAttribute('href');
      a.setAttribute('draggable', 'false');
      a.classList.add('ed-unlinked');
    });
  }

  function startEditor() {
    root.classList.add('is-editing');
    unlinkEditableLinks();

    state.els.forEach(el => {
      const key = keyOf(el);
      state.baseline[key] = clean(el.innerHTML);
      el.contentEditable = 'true';
      el.spellcheck = false;
      el.setAttribute('title', '눌러서 글자를 고치세요');
      el.addEventListener('input', onChange);
      el.addEventListener('keydown', onKey);
      el.addEventListener('paste', onPaste);
      el.addEventListener('blur', onBlur);
    });

    /* 편집 중인 글자 안의 링크는 눌러도 이동하지 않게 */
    document.addEventListener('click', e => {
      if (e.target.closest('[data-edit],[data-wf]') && e.target.closest('a')) e.preventDefault();
    }, true);

    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
    });

    window.addEventListener('beforeunload', e => {
      if (!state.leaving && dirtyCount()) { e.preventDefault(); e.returnValue = ''; }
    });

    buildBar();
    initWinterEditor();
    markChanged();
    updateBar();
    if (W.ready) toast('편집 모드예요. 특강 카드를 추가·삭제하거나 그림을 넣을 수 있어요.');
    else if (state.els.length) toast('편집 모드예요. 점선 글자를 눌러 고친 뒤 저장하기를 누르세요.');
  }

  function buildBar() {
    bar = document.createElement('div');
    bar.className = 'ed-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', '편집 모드');
    bar.innerHTML = `
      <div class="ed-info">
        <span class="ed-badge">편집 모드</span>
        <span class="ed-status" aria-live="polite"></span>
      </div>
      <div class="ed-actions">
        <button type="button" class="ed-btn" data-act="undo">되돌리기</button>
        <button type="button" class="ed-btn is-primary" data-act="save">저장하기</button>
        <button type="button" class="ed-btn" data-act="settings">설정</button>
        <button type="button" class="ed-btn is-ghost" data-act="exit">편집 끝내기</button>
      </div>`;
    document.body.appendChild(bar);

    toastEl = document.createElement('div');
    toastEl.className = 'ed-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);

    statusEl = bar.querySelector('.ed-status');
    undoBtn = bar.querySelector('[data-act="undo"]');
    saveBtn = bar.querySelector('[data-act="save"]');

    bar.addEventListener('click', e => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'undo') undo();
      else if (act === 'save') save();
      else if (act === 'settings') openSettings();
      else if (act === 'exit') exitEditor();
    });
  }

  function unsavedCount() {
    return uniqueKeys().filter(key => clean(firstEl(key).innerHTML) !== state.baseline[key]).length;
  }
  function dirtyCount() { return unsavedCount() + (W.dirty ? 1 : 0); }

  function markChanged() {
    state.els.forEach(el => {
      el.classList.toggle('edit-changed', clean(el.innerHTML) !== state.baseline[keyOf(el)]);
    });
  }

  function updateBar() {
    if (!bar) return;
    const n = unsavedCount();
    const total = dirtyCount();
    if (!state.els.length && !W.ready) statusEl.textContent = '이 페이지에는 고칠 수 있는 글자가 없어요.';
    else if (total) statusEl.textContent = `저장하지 않은 수정 ${n ? n + '곳' : ''}${n && W.dirty ? ' + ' : ''}${W.dirty ? '특강 카드 변경' : ''}`;
    else statusEl.textContent = '점선 글자를 눌러 고치세요';
    statusEl.classList.toggle('is-dirty', total > 0);
    undoBtn.disabled = !total || state.saving;
    saveBtn.disabled = !total || state.saving;
    saveBtn.textContent = state.saving ? '저장하는 중…' : '저장하기';
  }

  /* ----- 글자 입력 처리 ----- */
  function isSingleLine(el) { return ['A', 'SPAN', 'STRONG', 'DD'].includes(el.tagName); }

  function onChange(e) {
    if (e && e.currentTarget) syncSame(e.currentTarget);
    markChanged();
    updateBar();
  }

  function onKey(e) {
    const el = e.currentTarget;
    if (e.key === 'Escape') { el.blur(); return; }
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    if (isSingleLine(el)) { el.blur(); return; }
    if (!document.execCommand('insertLineBreak')) document.execCommand('insertHTML', false, '<br>');
  }

  function onPaste(e) {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text);
  }

  function onBlur(e) {
    const el = e.currentTarget;
    const key = keyOf(el);
    const html = clean(el.innerHTML);
    if (!html) {
      el.innerHTML = state.baseline[key] || state.defaults[key];
      toast('빈칸으로 둘 수 없어서 원래 글자로 돌렸어요.');
    } else if (html !== el.innerHTML) {
      el.innerHTML = html;
    }
    fixLinks(el);
    syncSame(el);
    markChanged();
    updateBar();
  }

  /* ----- 버튼 동작 ----- */
  function undo() {
    if (W.dirty) {
      if (!window.confirm('특강 카드 변경까지 모두 되돌리려면 페이지를 다시 불러와요. 저장하지 않은 수정이 모두 사라져요. 계속할까요?')) return;
      state.leaving = true;
      location.reload();
      return;
    }
    state.els.forEach(el => {
      el.innerHTML = state.baseline[keyOf(el)];
      fixLinks(el);
    });
    markChanged();
    updateBar();
    toast('저장하지 않은 수정을 되돌렸어요.');
  }

  async function save() {
    if (state.saving || !dirtyCount()) return;
    let token = getToken();
    if (!token) {
      token = await askToken();
      if (!token) return;
    }

    state.saving = true;
    updateBar();
    let needNewToken = false;
    try {
      if (unsavedCount()) {
        await writeRemote(token);
        state.els.forEach(el => { state.baseline[keyOf(el)] = clean(el.innerHTML); });
        markChanged();
      }
      if (W.dirty) await saveWinter(token);
      toast('저장했어요. 1~2분 뒤 모든 방문자에게 보여요.');
    } catch (err) {
      if (err.status === 401) { forgetToken(); needNewToken = true; }
      else toast(err.message, true);
    } finally {
      state.saving = false;
      updateBar();
    }

    if (needNewToken) {
      const t = await askToken('토큰이 맞지 않거나 기간이 끝났어요. 새 토큰을 넣어 주세요.');
      if (t) save();
    }
  }

  function exitEditor() {
    if (dirtyCount() && !window.confirm('저장하지 않은 수정이 있어요. 그래도 편집을 끝낼까요?')) return;
    state.leaving = true;
    session.del(CONFIG.modeKey);
    const url = new URL(location.href);
    url.searchParams.delete('edit');
    location.href = url.toString();
  }

  function toast(msg, isError) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.toggle('is-error', !!isError);
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-show'), isError ? 6000 : 3500);
  }

  /* =========================================================
     6. 창(모달): 토큰 넣기, 설정
     ========================================================= */
  function openModal(html, onClose) {
    const wrap = document.createElement('div');
    wrap.className = 'ed-modal';
    wrap.innerHTML = `<div class="ed-modal-box" role="dialog" aria-modal="true" aria-labelledby="ed-modal-title">${html}</div>`;
    document.body.appendChild(wrap);
    const box = wrap.querySelector('.ed-modal-box');

    function close() {
      document.removeEventListener('keydown', onEsc);
      wrap.remove();
      if (onClose) onClose();
    }
    function onEsc(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onEsc);
    wrap.addEventListener('click', e => { if (e.target === wrap) close(); });

    return { box, close, remove() { document.removeEventListener('keydown', onEsc); wrap.remove(); } };
  }

  function askToken(message) {
    return new Promise(resolve => {
      let finished = false;
      function done(value) {
        if (finished) return;
        finished = true;
        resolve(value);
      }

      const m = openModal(`
        <h2 class="ed-title" id="ed-modal-title">GitHub 토큰 넣기</h2>
        <p class="ed-text">처음 한 번만 넣으면 돼요. 토큰은 <b>이 컴퓨터의 브라우저에만</b> 저장되고, 홈페이지 파일에는 들어가지 않아요.</p>
        <ol class="ed-steps">
          <li>아래 <b>토큰 만들기 화면 열기</b>를 눌러요.</li>
          <li>Token name에 <b>홈페이지 편집</b>이라고 적어요.</li>
          <li>Repository access에서 <b>Only select repositories</b>를 누르고 <b>${esc(REPO.repo)}</b>를 골라요.</li>
          <li>Permissions에서 <b>Contents</b>를 <b>Read and write</b>로 바꿔요.</li>
          <li><b>Generate token</b>을 누르고, 나온 글자를 복사해서 아래에 붙여넣어요.</li>
        </ol>
        <a class="ed-link" href="${CONFIG.tokenUrl}" target="_blank" rel="noopener">토큰 만들기 화면 열기 ↗</a>
        <label class="ed-label" for="ed-token">토큰</label>
        <input class="ed-input" id="ed-token" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_ 로 시작하는 글자">
        <p class="ed-error" role="alert"${message ? '' : ' hidden'}>${esc(message || '')}</p>
        <div class="ed-modal-actions">
          <button type="button" class="ed-mbtn" data-act="cancel">취소</button>
          <button type="button" class="ed-mbtn is-primary" data-act="ok">확인</button>
        </div>`, () => done(null));

      const input = m.box.querySelector('#ed-token');
      const errEl = m.box.querySelector('.ed-error');
      const okBtn = m.box.querySelector('[data-act="ok"]');

      function showErr(text) { errEl.textContent = text; errEl.hidden = false; }

      async function submit() {
        const val = input.value.trim();
        if (!val) { showErr('토큰을 붙여넣어 주세요.'); return; }
        okBtn.disabled = true;
        okBtn.textContent = '확인하는 중…';
        try {
          const res = await gh('GET', '', val);
          if (!res.ok) throw editorError(res.status);
          setToken(val);
          m.remove();
          done(val);
          toast('토큰을 저장했어요.');
        } catch (err) {
          showErr(err.message);
          okBtn.disabled = false;
          okBtn.textContent = '확인';
        }
      }

      okBtn.addEventListener('click', submit);
      input.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
      m.box.querySelector('[data-act="cancel"]').addEventListener('click', () => m.close());
      setTimeout(() => input.focus(), 30);
    });
  }

  function openSettings() {
    const hasToken = !!getToken();
    const m = openModal(`
      <h2 class="ed-title" id="ed-modal-title">편집 설정</h2>
      <dl class="ed-meta">
        <div><dt>저장소</dt><dd>${esc(REPO.owner)}/${esc(REPO.repo)}</dd></div>
        <div><dt>토큰</dt><dd>${hasToken ? '이 컴퓨터에 저장됨' : '아직 없음'}</dd></div>
        <div><dt>지금 페이지</dt><dd>${esc(pageName())}</dd></div>
      </dl>
      <div class="ed-menu">
        <button type="button" class="ed-mbtn" data-act="token">토큰 ${hasToken ? '바꾸기' : '넣기'}</button>
        <button type="button" class="ed-mbtn" data-act="forget"${hasToken ? '' : ' disabled'}>이 컴퓨터에서 토큰 지우기</button>
        <button type="button" class="ed-mbtn" data-act="reset"${state.els.length ? '' : ' disabled'}>이 페이지 글자를 처음 상태로 되돌리기</button>
      </div>
      <p class="ed-text is-small">처음 상태로 되돌린 뒤 <b>저장하기</b>를 눌러야 홈페이지에 반영돼요. 특강 카드는 이 기능으로 되돌아가지 않아요.</p>
      <div class="ed-modal-actions">
        <button type="button" class="ed-mbtn is-primary" data-act="close">닫기</button>
      </div>`);

    m.box.addEventListener('click', async e => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'close') { m.close(); return; }
      if (act === 'token') { m.close(); await askToken(); return; }
      if (act === 'forget') {
        if (!window.confirm('이 컴퓨터에 저장된 토큰을 지울까요? 다음에 저장할 때 다시 넣어야 해요.')) return;
        forgetToken();
        m.close();
        toast('토큰을 지웠어요.');
        return;
      }
      if (act === 'reset') {
        if (!window.confirm('이 페이지에서 고친 글자를 모두 처음 상태로 되돌릴까요?')) return;
        state.els.forEach(el => {
          el.innerHTML = state.defaults[keyOf(el)];
          fixLinks(el);
        });
        markChanged();
        updateBar();
        m.close();
        toast('처음 글자로 바꿨어요. 저장하기를 눌러야 반영돼요.');
      }
    });
    setTimeout(() => { const b = m.box.querySelector('[data-act="close"]'); if (b) b.focus(); }, 30);
  }
})();
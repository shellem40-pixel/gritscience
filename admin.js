'use strict';
/* =========================================================
   글 관리 페이지 (admin.html)
   ---------------------------------------------------------
   ■ 공지사항과 블로그 글을 쓰고, 고치고, 지웁니다. 그림도 올릴 수 있습니다.
   ■ [발행하기]를 누르면 GitHub에 바로 저장되고 1~2분 뒤 홈페이지에 반영됩니다.
       - 공지사항: data/notices.json
       - 블로그:   data/posts.json (분류 목록도 함께)
       - 그림:     assets/uploads/notice/, assets/uploads/blog/
     위 파일은 이 앱의 "깃허브에 올려줘"가 덮어쓰지 않습니다.
   ■ 위 JSON 파일이 아직 없으면 data/notices.js, data/posts.js 의 글을 기본 글로 보여 주고,
     처음 발행하거나 지울 때 함께 옮깁니다.
   ■ 토큰은 편집 모드(?edit)와 같은 것을 씁니다. 이 브라우저에만 보관합니다.
   ========================================================= */
(function () {
  const CFG = {
    owner: 'shellem40-pixel',   // github.io 주소가 아닐 때(gritscience.kr) 쓰는 저장소
    repo: 'gritscience',
    branch: 'main',
    files: { notice: 'data/notices.json', post: 'data/posts.json' },
    uploadDir: { notice: 'assets/uploads/notice', post: 'assets/uploads/blog' },
    tokenKey: 'grit-editor-token',
    tokenUrl: 'https://github.com/settings/personal-access-tokens/new',
    imageMax: 1280,
    gifKeepBytes: 1.5 * 1024 * 1024
  };
  const AUTHOR = '과학쟁이 원장';
  const DEFAULT_CATS = ['수능과학', '내신과학', '입시자료', '학습자극(GRIT)'];
  const CAT_RENAME = { '내신대비': '내신과학', '오답노트': '내신과학' };
  const KIND = {
    notice: { name: '공지사항', one: '공지', view: 'notice.html?id=' },
    post: { name: '블로그', one: '블로그 글', view: 'post.html?id=' }
  };

  const R = window.GRIT_RICH;
  const rootEl = document.getElementById('adm-root');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ----- 브라우저 저장소 ----- */
  function store() {
    let s = null;
    try { s = window.localStorage; s.getItem('x'); } catch (e) { s = null; }
    return {
      get(k) { try { return s ? s.getItem(k) : null; } catch (e) { return null; } },
      set(k, v) { try { if (s) s.setItem(k, v); } catch (e) { /* 무시 */ } },
      del(k) { try { if (s) s.removeItem(k); } catch (e) { /* 무시 */ } }
    };
  }
  const local = store();
  let memToken = null;
  const getToken = () => local.get(CFG.tokenKey) || memToken;
  const setToken = (t) => { memToken = t; local.set(CFG.tokenKey, t); };
  const forgetToken = () => { memToken = null; local.del(CFG.tokenKey); };

  /* ----- 저장소 찾기 (편집 모드와 같은 방식) ----- */
  function detectRepo() {
    const host = location.hostname;
    if (host.endsWith('.github.io')) {
      const owner = host.replace(/\.github\.io$/, '');
      const first = location.pathname.split('/').filter(Boolean)[0];
      const repo = first && !first.includes('.') ? first : host;
      return { owner, repo, branch: CFG.branch };
    }
    return { owner: CFG.owner, repo: CFG.repo, branch: CFG.branch };
  }
  const REPO = detectRepo();
  const API = `https://api.github.com/repos/${REPO.owner}/${REPO.repo}`;
  const RAW = `https://raw.githubusercontent.com/${REPO.owner}/${REPO.repo}/${REPO.branch}/`;

  /* ----- 상태 ----- */
  const S = {
    tab: 'notice',
    view: 'list',
    notices: [],
    posts: [],
    cats: DEFAULT_CATS.slice(),
    moved: { notice: false, post: false },
    loadError: false,
    form: null,
    pending: {},   // 아직 올리지 않은 그림 { id: { dataUrl, ext } }
    dirty: false,
    busy: false
  };

  /* ----- 날짜 ----- */
  function today() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  const fmt = (d) => String(d || '').replace(/-/g, '.');
  const byNewest = (a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id;

  /* ----- 글 정리 ----- */
  const str = (v) => (typeof v === 'string' ? v : (v == null ? '' : String(v)));
  const okDate = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today());
  function normNotice(n) {
    n = n || {};
    return { id: Number(n.id) || 0, title: str(n.title), date: okDate(n.date), important: !!n.important, image: str(n.image), body: str(n.body) };
  }
  function normPost(p) {
    p = p || {};
    const c = str(p.category);
    return {
      id: Number(p.id) || 0, title: str(p.title), category: CAT_RENAME[c] || c, date: okDate(p.date),
      image: str(p.image), fit: p.fit === 'contain' ? 'contain' : '', excerpt: str(p.excerpt), body: str(p.body)
    };
  }
  function defaultNotices() {
    return (typeof NOTICES !== 'undefined' ? NOTICES : []).map(normNotice).filter((x) => x.id);
  }
  function defaultPosts() {
    return (typeof POSTS !== 'undefined' ? POSTS : []).map(normPost).filter((x) => x.id);
  }
  function mergeCats(list) {
    (list || []).forEach((c) => {
      c = str(c).trim();
      if (c && c !== '최신글' && !S.cats.includes(c)) S.cats.push(c);
    });
  }

  /* =========================================================
     GitHub 읽기·쓰기
     ========================================================= */
  async function gh(method, path, token, body) {
    const headers = { Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    try {
      return await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    } catch (e) {
      throw err(0);
    }
  }
  function err(status) {
    const messages = {
      0: '인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
      401: '토큰이 맞지 않거나 기간이 끝났어요. 토큰을 다시 넣어 주세요.',
      403: '이 토큰에는 저장 권한이 없어요. Contents 권한을 Read and write로 만들었는지 확인해 주세요.',
      404: `저장소를 찾지 못했어요. 토큰을 만들 때 ${REPO.repo} 저장소를 골랐는지 확인해 주세요.`,
      413: '그림 파일이 너무 커요. 더 작은 그림으로 다시 넣어 주세요.'
    };
    const e = new Error(messages[status] || `저장하지 못했어요. (오류 ${status}) 잠시 뒤 다시 시도해 주세요.`);
    e.status = status;
    return e;
  }
  function b64encode(s) {
    const bytes = new TextEncoder().encode(s);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  function b64decode(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }
  async function readFile(path, token) {
    const res = await gh('GET', `/contents/${path}?ref=${encodeURIComponent(REPO.branch)}&t=${Date.now()}`, token);
    if (res.status === 404) return { exists: false, text: '', sha: null };
    if (!res.ok) throw err(res.status);
    const json = await res.json();
    return { exists: true, text: json.content ? b64decode(json.content) : '', sha: json.sha || null };
  }
  function putFile(path, content, message, sha, token) {
    const body = { message, content, branch: REPO.branch };
    if (sha) body.sha = sha;
    return gh('PUT', `/contents/${path}`, token, body);
  }

  /* =========================================================
     불러오기
     ========================================================= */
  async function loadKind(kind) {
    const file = CFG.files[kind];
    try {
      const r = await readFile(file, getToken());
      return { ok: true, data: r.exists ? JSON.parse(r.text) : null };
    } catch (e) {
      try {
        const res = await fetch(`${file}?v=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) return { ok: true, data: await res.json() };
        if (res.status === 404) return { ok: true, data: null };
      } catch (e2) { /* 아래에서 안내 */ }
      return { ok: false, data: null };
    }
  }

  async function loadAll() {
    rootEl.innerHTML = '<p class="adm-loading">글 목록을 불러오는 중이에요…</p>';
    S.loadError = false;
    const [n, p] = await Promise.all([loadKind('notice'), loadKind('post')]);
    if (!n.ok || !p.ok) S.loadError = true;

    if (n.data && Array.isArray(n.data.items)) {
      S.notices = n.data.items.map(normNotice).filter((x) => x.id);
      S.moved.notice = true;
    } else {
      S.notices = defaultNotices();
      S.moved.notice = false;
    }

    S.cats = DEFAULT_CATS.slice();
    if (p.data && Array.isArray(p.data.items)) {
      S.posts = p.data.items.map(normPost).filter((x) => x.id);
      S.moved.post = true;
      if (Array.isArray(p.data.categories) && p.data.categories.length) {
        S.cats = [];
        mergeCats(p.data.categories);
      }
    } else {
      S.posts = defaultPosts();
      S.moved.post = false;
    }
    mergeCats(S.posts.map((x) => x.category));
    render();
  }

  /* =========================================================
     저장 (읽어서 바꾸고 쓰기, 충돌하면 다시 시도)
     ========================================================= */
  async function commit(kind, mutate, token, message, attempt) {
    attempt = attempt || 0;
    const file = CFG.files[kind];
    const norm = kind === 'notice' ? normNotice : normPost;
    const r = await readFile(file, token);
    let data = null;
    if (r.exists) {
      try { data = JSON.parse(r.text); } catch (e) {
        throw new Error(`${file} 파일 내용이 깨져 있어요. 저장을 멈췄어요. 백업 파일을 확인해 주세요.`);
      }
    }
    if (!data || !Array.isArray(data.items)) {
      data = { items: kind === 'notice' ? defaultNotices() : defaultPosts() };
    }

    const items = mutate(data.items.map(norm).filter((x) => x.id));
    const out = { version: 1 };
    if (kind === 'post') {
      mergeCats(data.categories);
      mergeCats(items.map((x) => x.category));
      out.categories = S.cats.slice();
    }
    out.items = items;
    out.updated = new Date().toISOString();

    const res = await putFile(file, b64encode(JSON.stringify(out, null, 2) + '\n'), message, r.sha, token);
    if ((res.status === 409 || res.status === 422) && attempt < 2) return commit(kind, mutate, token, message, attempt + 1);
    if (!res.ok) throw err(res.status);

    if (kind === 'notice') S.notices = items; else S.posts = items;
    S.moved[kind] = true;
  }

  function upsert(item) {
    return (items) => {
      if (!item.id) {
        item.id = items.reduce((m, x) => Math.max(m, x.id), 0) + 1;
        return items.concat([item]);
      }
      const i = items.findIndex((x) => x.id === item.id);
      if (i < 0) return items.concat([item]);
      const copy = items.slice();
      copy[i] = item;
      return copy;
    };
  }

  /* =========================================================
     그림
     ========================================================= */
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
    if (file.type === 'image/gif' && file.size <= CFG.gifKeepBytes) {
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
      const scale = Math.min(1, CFG.imageMax / Math.max(img.naturalWidth, img.naturalHeight));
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

  let fileInput = null;
  let fileCb = null;
  function pickImage(cb) {
    if (!fileInput) {
      fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = 'image/*';
      fileInput.hidden = true;
      document.body.appendChild(fileInput);
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        const done = fileCb;
        fileCb = null;
        if (!file || !done) return;
        try {
          toast('그림을 준비하는 중이에요…');
          const img = await prepareImage(file);
          const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          S.pending[id] = img;
          done('pending:' + id);
          toast('그림을 넣었어요. 발행하기를 누르면 함께 올라가요.');
        } catch (e) {
          toast(e.message, true);
        }
      });
    }
    fileCb = cb;
    fileInput.value = '';
    fileInput.click();
  }

  /* 미리보기에서 그림 주소 */
  function resolveSrc(p) {
    p = str(p);
    if (!p) return '';
    if (p.startsWith('pending:')) { const img = S.pending[p.slice(8)]; return img ? img.dataUrl : ''; }
    if (/^assets\/uploads\//.test(p)) return RAW + p;   // 방금 올린 그림도 바로 보이게
    return p;
  }

  /* 발행할 때 아직 안 올린 그림을 먼저 올리고 글 안의 주소를 바꿈 */
  async function uploadPendingIn(F, token) {
    const ids = new Set();
    [F.body, F.image].forEach((t) => (str(t).match(/pending:[\w-]+/g) || []).forEach((m) => ids.add(m.slice(8))));
    const map = {};
    for (const id of ids) {
      const img = S.pending[id];
      if (!img) { map[id] = ''; continue; }
      const path = `${CFG.uploadDir[F.kind]}/${okDate(F.date)}-${id}.${img.ext}`;
      const res = await putFile(path, img.dataUrl.split(',')[1], `${KIND[F.kind].one} 그림 올리기`, null, token);
      if (!res.ok) throw err(res.status);
      map[id] = path;
      delete S.pending[id];
    }
    const rep = (t) => str(t).replace(/pending:([\w-]+)/g, (m, id) => (id in map ? map[id] : m));
    F.body = rep(F.body);
    F.image = rep(F.image);
    const ta = document.querySelector('#adm-form [name="body"]');
    if (ta) ta.value = F.body;
  }

  /* =========================================================
     화면: 목록
     ========================================================= */
  function sorted(kind) {
    if (kind === 'notice') {
      const pin = S.notices.filter((n) => n.important).sort(byNewest);
      const rest = S.notices.filter((n) => !n.important).sort(byNewest);
      return pin.concat(rest);
    }
    return S.posts.slice().sort(byNewest);
  }

  function rowHtml(k, x) {
    const badge = k === 'notice'
      ? (x.important ? '<span class="adm-badge is-pin">공지 고정</span>' : '')
      : `<span class="adm-badge">${esc(x.category || '분류 없음')}</span>`;
    return `
      <li class="adm-row">
        <div class="adm-row-main">
          ${badge}
          <strong class="adm-row-title">${esc(x.title || '(제목 없음)')}</strong>
          ${x.image ? '<span class="adm-has-img">그림</span>' : ''}
          <span class="adm-date">${fmt(x.date)}</span>
        </div>
        <div class="adm-row-acts">
          <a class="adm-btn is-sm" href="${KIND[k].view}${x.id}" target="_blank" rel="noopener">보기</a>
          <button type="button" class="adm-btn is-sm" data-act="edit" data-id="${x.id}">고치기</button>
          <button type="button" class="adm-btn is-sm is-danger" data-act="del" data-id="${x.id}">삭제</button>
        </div>
      </li>`;
  }

  function listHtml() {
    const k = S.tab;
    const list = sorted(k);
    const rows = list.length ? list.map((x) => rowHtml(k, x)).join('') : '<li class="adm-empty">아직 글이 없어요.</li>';
    return `
      ${S.loadError ? '<p class="adm-note is-warn">GitHub에서 최신 글을 불러오지 못해 홈페이지에 있는 글을 보여 주고 있어요. 인터넷 연결을 확인한 뒤 새로고침을 눌러 주세요.</p>' : ''}
      <div class="adm-tabs" role="tablist" aria-label="글 종류">
        ${['notice', 'post'].map((t) => `
          <button type="button" role="tab" class="adm-tab" data-act="tab" data-tab="${t}" aria-selected="${t === k}">
            ${KIND[t].name} <span class="adm-count">${(t === 'notice' ? S.notices : S.posts).length}</span>
          </button>`).join('')}
      </div>
      <div class="adm-bar">
        <button type="button" class="adm-btn is-primary" data-act="new">+ 새 ${KIND[k].one} 쓰기</button>
        <button type="button" class="adm-btn" data-act="backup">백업 내려받기</button>
        <button type="button" class="adm-btn" data-act="reload">새로고침</button>
      </div>
      ${S.moved[k] ? '' : `<p class="adm-note">지금 보이는 ${KIND[k].name} 글은 처음 만들 때 넣어 둔 글이에요. 처음 발행하거나 지울 때 관리용 파일(<code>${CFG.files[k]}</code>)로 함께 옮겨져요.</p>`}
      <ul class="adm-list">${rows}</ul>`;
  }

  /* =========================================================
     화면: 글쓰기
     ========================================================= */
  function catOptions() {
    const F = S.form;
    const list = S.cats.slice();
    if (F.category && !list.includes(F.category)) list.push(F.category);
    return list.map((c) => `<option value="${esc(c)}"${c === F.category ? ' selected' : ''}>${esc(c)}</option>`).join('')
      + '<option value="__new">+ 새 분류 만들기</option>';
  }

  function formHtml() {
    const F = S.form;
    const k = F.kind;
    const isPost = k === 'post';
    return `
      <div class="adm-form-head">
        <button type="button" class="adm-btn is-sm" data-act="back">← 목록으로</button>
        <h1 class="adm-h1">${F.id ? `${KIND[k].one} 고치기` : `새 ${KIND[k].one} 쓰기`}</h1>
      </div>
      <div class="adm-edit" id="adm-edit">
        <form class="adm-form" id="adm-form" novalidate>
          <label class="adm-field">
            <span class="adm-label">제목</span>
            <input class="adm-input" name="title" value="${esc(F.title)}" maxlength="120" placeholder="제목을 적어 주세요">
          </label>
          <div class="adm-grid2">
            <label class="adm-field">
              <span class="adm-label">날짜</span>
              <input class="adm-input" type="date" name="date" value="${esc(F.date)}">
            </label>
            ${isPost
              ? `<label class="adm-field"><span class="adm-label">분류</span><select class="adm-input" name="category">${catOptions()}</select></label>`
              : `<label class="adm-check"><input type="checkbox" name="important"${F.important ? ' checked' : ''}> 중요 공지로 맨 위 고정</label>`}
          </div>
          <div class="adm-field">
            <span class="adm-label">${isPost ? '대표 그림 (목록 카드에 나와요)' : '첨부 그림 (선택 · 본문 위에 나와요)'}</span>
            <div class="adm-cover-row">
              <div class="adm-cover" id="adm-cover"></div>
              <div class="adm-cover-acts">
                <button type="button" class="adm-btn is-sm" data-act="cover">그림 고르기</button>
                <button type="button" class="adm-btn is-sm" data-act="nocover">그림 빼기</button>
                ${isPost ? `<label class="adm-check is-sm"><input type="checkbox" name="fit"${F.fit === 'contain' ? ' checked' : ''}> 그림을 자르지 않고 보여 주기</label>` : ''}
              </div>
            </div>
          </div>
          <div class="adm-field">
            <span class="adm-label" id="adm-body-label">본문</span>
            <div class="adm-tools" role="toolbar" aria-label="본문 꾸미기">
              <button type="button" data-tool="bold"><b>굵게</b></button>
              <button type="button" data-tool="h">소제목</button>
              <button type="button" data-tool="link">링크</button>
              <button type="button" data-tool="img">그림 넣기</button>
              <button type="button" data-tool="yt">유튜브</button>
            </div>
            <textarea class="adm-input adm-body" name="body" rows="16" aria-labelledby="adm-body-label" placeholder="본문을 적어 주세요. 빈 줄을 넣으면 문단이 나뉘어요.">${esc(F.body)}</textarea>
            <p class="adm-help">빈 줄로 문단을 나눠요. 그림과 유튜브는 커서가 있는 자리에 들어가요. <code>**굵게**</code>, <code>## 소제목</code> 같은 표시는 홈페이지에서 꾸밈으로 바뀌어요.</p>
          </div>
          ${isPost ? `
          <label class="adm-field">
            <span class="adm-label">요약 글 (목록 카드에 나와요 · 비우면 본문 앞부분)</span>
            <textarea class="adm-input" name="excerpt" rows="3" maxlength="200">${esc(F.excerpt)}</textarea>
          </label>` : ''}
          <div class="adm-actions">
            <button type="button" class="adm-btn adm-pv-toggle" data-act="pvtoggle">미리보기</button>
            <span class="adm-actions-gap"></span>
            <button type="button" class="adm-btn" data-act="back">취소</button>
            <button type="submit" class="adm-btn is-primary" id="adm-publish">발행하기</button>
          </div>
        </form>
        <section class="adm-preview" aria-label="미리보기">
          <div class="adm-preview-head">
            <p class="adm-label">미리보기</p>
            <button type="button" class="adm-btn is-sm adm-pv-toggle" data-act="pvtoggle">← 글 쓰기로</button>
          </div>
          <div id="adm-pv"></div>
        </section>
      </div>`;
  }

  function readForm() {
    const f = document.getElementById('adm-form');
    if (!f || !S.form) return;
    const F = S.form;
    const v = (n) => f.querySelector(`[name="${n}"]`);
    F.title = v('title').value;
    F.date = v('date').value || today();
    F.body = v('body').value;
    if (F.kind === 'notice') {
      F.important = v('important').checked;
    } else {
      const c = v('category').value;
      if (c !== '__new') F.category = c;
      F.fit = v('fit').checked ? 'contain' : '';
      F.excerpt = v('excerpt').value;
    }
  }

  function previewHtml() {
    const F = S.form;
    const body = R.render(F.body, { img: resolveSrc }) || '<p class="adm-muted">본문을 쓰면 여기에 보여요.</p>';
    const title = esc(F.title.trim() || '제목');
    const date = fmt(F.date);
    const img = F.image ? resolveSrc(F.image) : '';
    if (F.kind === 'notice') {
      return `
        <article class="notice-view">
          <header class="view-head">
            ${F.important ? '<span class="badge">공지</span>' : ''}
            <h2>${title}</h2>
            <p class="view-meta">${AUTHOR} · ${date}</p>
          </header>
          ${img ? `<figure class="notice-figure"><img src="${esc(img)}" alt=""></figure>` : ''}
          <div class="view-body">${body}</div>
        </article>`;
    }
    return `
      <article class="post-article">
        <div><span class="chip">${esc(F.category)}</span></div>
        <h1>${title}</h1>
        <p class="post-meta">
          <span class="avatar" aria-hidden="true">GRIT</span>
          <span>${AUTHOR}</span><span class="sep">|</span><span>${date} 게시</span>
        </p>
        ${img ? `<div class="post-hero media${F.fit === 'contain' ? ' fit-contain' : ''}"><img src="${esc(img)}" alt=""></div>` : ''}
        <div class="prose">${body}</div>
      </article>`;
  }

  let pvTimer = null;
  function updatePreview() {
    const el = document.getElementById('adm-pv');
    if (el && S.form) el.innerHTML = previewHtml();
  }
  function schedulePreview() {
    clearTimeout(pvTimer);
    pvTimer = setTimeout(updatePreview, 200);
  }

  function renderCover() {
    const box = document.getElementById('adm-cover');
    if (!box || !S.form) return;
    const src = S.form.image ? resolveSrc(S.form.image) : '';
    box.innerHTML = src ? `<img src="${esc(src)}" alt="고른 그림">` : '<span>그림 없음</span>';
    const no = document.querySelector('[data-act="nocover"]');
    if (no) no.disabled = !S.form.image;
  }

  function bindForm() {
    const f = document.getElementById('adm-form');
    f.addEventListener('input', () => { readForm(); S.dirty = true; schedulePreview(); });
    f.addEventListener('submit', (e) => { e.preventDefault(); publish(); });
    const sel = f.querySelector('[name="category"]');
    if (sel) {
      sel.addEventListener('change', () => onCategoryChange(sel));
    }
  }

  function onCategoryChange(sel) {
    if (sel.value !== '__new') { S.form.category = sel.value; S.dirty = true; schedulePreview(); return; }
    const name = (window.prompt('새 분류 이름을 적어 주세요 (20자 이내)') || '').trim().replace(/\s+/g, ' ');
    if (name && name.length <= 20 && name !== '최신글') {
      if (!S.cats.includes(name)) S.cats.push(name);
      S.form.category = name;
      S.dirty = true;
      toast('분류를 만들었어요. 발행하면 블로그에 탭이 생겨요.');
    } else if (name) {
      toast('20자 이내로, "최신글"이 아닌 이름으로 적어 주세요.', true);
    }
    sel.innerHTML = catOptions();
    updatePreview();
  }

  /* ----- 본문 꾸미기 버튼 ----- */
  function changed(ta) {
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
  }
  function wrap(ta, a, b, ph) {
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const sel = ta.value.slice(s, e) || ph;
    ta.setRangeText(a + sel + b, s, e, 'end');
    ta.setSelectionRange(s + a.length, s + a.length + sel.length);
    changed(ta);
  }
  function insertBlock(ta, text) {
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const before = ta.value.slice(0, s);
    const after = ta.value.slice(e);
    const pre = !before ? '' : (before.endsWith('\n\n') ? '' : (before.endsWith('\n') ? '\n' : '\n\n'));
    const post = after.startsWith('\n\n') ? '' : (after.startsWith('\n') ? '\n' : '\n\n');
    ta.setRangeText(pre + text + post, s, e, 'end');
    changed(ta);
  }
  function toggleLinePrefix(ta, p) {
    const s = ta.selectionStart;
    const ls = ta.value.lastIndexOf('\n', s - 1) + 1;
    if (ta.value.startsWith(p, ls)) ta.setRangeText('', ls, ls + p.length, 'preserve');
    else ta.setRangeText(p, ls, ls, 'end');
    changed(ta);
  }

  function onTool(tool) {
    const ta = document.querySelector('#adm-form [name="body"]');
    if (!ta) return;
    if (tool === 'bold') {
      wrap(ta, '**', '**', '굵은 글씨');
    } else if (tool === 'h') {
      toggleLinePrefix(ta, '## ');
    } else if (tool === 'link') {
      const url = (window.prompt('연결할 주소를 붙여넣어 주세요 (https:// 로 시작)') || '').trim();
      if (!url) return;
      if (!/^https?:\/\/\S+$/i.test(url)) { toast('https:// 로 시작하는 주소만 넣을 수 있어요.', true); return; }
      wrap(ta, '[', `](${url.replace(/[()\s]/g, encodeURIComponent)})`, '링크 글자');
    } else if (tool === 'img') {
      const pos = [ta.selectionStart, ta.selectionEnd];
      pickImage((src) => {
        const alt = (window.prompt('그림 설명을 적어 주세요 (그림 아래에 작게 나와요 · 비워도 돼요)') || '').replace(/[[\]\n()]/g, '').trim();
        ta.setSelectionRange(pos[0], pos[1]);
        insertBlock(ta, `![${alt}](${src})`);
      });
    } else if (tool === 'yt') {
      const url = window.prompt('유튜브 영상 주소를 붙여넣어 주세요');
      if (!url) return;
      const id = R.youtubeId(url);
      if (!id) { toast('유튜브 주소를 알아보지 못했어요. 영상 주소를 다시 확인해 주세요.', true); return; }
      insertBlock(ta, `@youtube(${id})`);
    }
  }

  /* =========================================================
     동작
     ========================================================= */
  function render() {
    if (S.view === 'form' && S.form) {
      rootEl.innerHTML = formHtml();
      bindForm();
      renderCover();
      updatePreview();
    } else {
      rootEl.innerHTML = listHtml();
    }
  }

  function openForm(kind, id) {
    const list = kind === 'notice' ? S.notices : S.posts;
    const src = id ? list.find((x) => x.id === id) : null;
    if (id && !src) { toast('글을 찾지 못했어요. 새로고침해 주세요.', true); return; }
    S.form = src
      ? JSON.parse(JSON.stringify(src))
      : (kind === 'notice'
        ? { id: 0, title: '', date: today(), important: false, image: '', body: '' }
        : { id: 0, title: '', category: S.cats[0] || '', date: today(), image: '', fit: '', excerpt: '', body: '' });
    S.form.kind = kind;
    S.pending = {};
    S.dirty = false;
    S.view = 'form';
    render();
    window.scrollTo(0, 0);
  }

  function goBack() {
    if (S.dirty && !window.confirm('발행하지 않은 내용이 있어요. 그래도 목록으로 갈까요?')) return;
    S.view = 'list';
    S.form = null;
    S.pending = {};
    S.dirty = false;
    render();
    window.scrollTo(0, 0);
  }

  function setBusy(on, label) {
    S.busy = on;
    const b = document.getElementById('adm-publish');
    if (b) {
      b.disabled = on;
      b.textContent = on ? (label || '저장하는 중…') : '발행하기';
    }
    rootEl.querySelectorAll('[data-act="del"]').forEach((x) => { x.disabled = on; });
  }

  async function ensureToken(message) {
    const t = getToken();
    if (t && !message) return t;
    return askToken(message);
  }

  async function publish(retried) {
    if (S.busy || !S.form) return;
    readForm();
    const F = S.form;
    if (!F.title.trim()) { toast('제목을 적어 주세요.', true); document.querySelector('#adm-form [name="title"]').focus(); return; }
    if (!F.body.trim()) { toast('본문을 적어 주세요.', true); document.querySelector('#adm-form [name="body"]').focus(); return; }
    if (F.kind === 'post' && (!F.category || F.category === '__new')) { toast('분류를 골라 주세요.', true); return; }

    const token = await ensureToken();
    if (!token) return;

    setBusy(true, '발행하는 중…');
    try {
      await uploadPendingIn(F, token);
      const item = F.kind === 'notice'
        ? { id: F.id, title: F.title.trim(), date: okDate(F.date), important: !!F.important, image: F.image, body: F.body.trim() }
        : { id: F.id, title: F.title.trim(), category: F.category, date: okDate(F.date), image: F.image, fit: F.fit, excerpt: F.excerpt.trim(), body: F.body.trim() };
      await commit(F.kind, upsert(item), token, `${KIND[F.kind].one} ${F.id ? '수정' : '발행'}: ${item.title}`);
      S.dirty = false;
      S.pending = {};
      S.tab = F.kind;
      S.view = 'list';
      S.form = null;
      S.busy = false;
      render();
      window.scrollTo(0, 0);
      toast('발행했어요. 1~2분 뒤 홈페이지에 보여요.');
    } catch (e) {
      setBusy(false);
      if (e.status === 401 && !retried) {
        forgetToken();
        const t = await askToken('토큰이 맞지 않거나 기간이 끝났어요. 새 토큰을 넣어 주세요.');
        if (t) publish(true);
        return;
      }
      toast(e.message || '발행하지 못했어요.', true);
    } finally {
      if (S.busy) setBusy(false);
    }
  }

  async function removeItem(kind, id) {
    if (S.busy) return;
    const list = kind === 'notice' ? S.notices : S.posts;
    const item = list.find((x) => x.id === id);
    if (!item) return;
    if (!window.confirm(`"${item.title}" 글을 지울까요?\n지우면 홈페이지에서 바로 사라져요. (1~2분 뒤)`)) return;
    const token = await ensureToken();
    if (!token) return;
    setBusy(true);
    try {
      await commit(kind, (items) => items.filter((x) => x.id !== id), token, `${KIND[kind].one} 삭제: ${item.title}`);
      S.busy = false;
      render();
      toast('지웠어요. 1~2분 뒤 홈페이지에서 사라져요.');
    } catch (e) {
      if (e.status === 401) { forgetToken(); toast('토큰이 맞지 않거나 기간이 끝났어요. 다시 지우기를 누르면 새 토큰을 넣을 수 있어요.', true); }
      else toast(e.message || '지우지 못했어요.', true);
    } finally {
      setBusy(false);
    }
  }

  function backup() {
    const data = {
      exported: new Date().toISOString(),
      notices: S.notices,
      categories: S.cats,
      posts: S.posts
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `홈페이지_글_백업_${today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('백업 파일을 내려받았어요.');
  }

  /* =========================================================
     알림, 창(모달)
     ========================================================= */
  let toastEl = null;
  let toastTimer = null;
  function toast(msg, isError) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'ed-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      toastEl.style.bottom = '24px';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.toggle('is-error', !!isError);
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-show'), isError ? 6000 : 3500);
  }

  function openModal(html, onClose) {
    const wrapEl = document.createElement('div');
    wrapEl.className = 'ed-modal';
    wrapEl.innerHTML = `<div class="ed-modal-box" role="dialog" aria-modal="true" aria-labelledby="ed-modal-title">${html}</div>`;
    document.body.appendChild(wrapEl);
    const box = wrapEl.querySelector('.ed-modal-box');
    function close() {
      document.removeEventListener('keydown', onEsc);
      wrapEl.remove();
      if (onClose) onClose();
    }
    function onEsc(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onEsc);
    wrapEl.addEventListener('click', (e) => { if (e.target === wrapEl) close(); });
    return { box, close, remove() { document.removeEventListener('keydown', onEsc); wrapEl.remove(); } };
  }

  function askToken(message) {
    return new Promise((resolve) => {
      let finished = false;
      const done = (v) => { if (!finished) { finished = true; resolve(v); } };
      const m = openModal(`
        <h2 class="ed-title" id="ed-modal-title">GitHub 토큰 넣기</h2>
        <p class="ed-text">편집 모드(?edit)에서 쓰는 토큰과 같아요. 이 컴퓨터에 이미 넣으셨다면 다시 묻지 않아요. 토큰은 <b>이 브라우저에만</b> 저장돼요.</p>
        <ol class="ed-steps">
          <li>아래 <b>토큰 만들기 화면 열기</b>를 눌러요.</li>
          <li>Repository access에서 <b>Only select repositories</b>를 누르고 <b>${esc(REPO.repo)}</b>를 골라요.</li>
          <li>Permissions에서 <b>Contents</b>를 <b>Read and write</b>로 바꿔요.</li>
          <li><b>Generate token</b>을 누르고, 나온 글자를 복사해서 아래에 붙여넣어요.</li>
        </ol>
        <a class="ed-link" href="${CFG.tokenUrl}" target="_blank" rel="noopener">토큰 만들기 화면 열기 ↗</a>
        <label class="ed-label" for="adm-token">토큰</label>
        <input class="ed-input" id="adm-token" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_ 로 시작하는 글자">
        <p class="ed-error" role="alert"${message ? '' : ' hidden'}>${esc(message || '')}</p>
        <div class="ed-modal-actions">
          <button type="button" class="ed-mbtn" data-act="cancel">취소</button>
          <button type="button" class="ed-mbtn is-primary" data-act="ok">확인</button>
        </div>`, () => done(null));

      const input = m.box.querySelector('#adm-token');
      const errEl = m.box.querySelector('.ed-error');
      const okBtn = m.box.querySelector('[data-act="ok"]');
      const showErr = (t) => { errEl.textContent = t; errEl.hidden = false; };

      async function submit() {
        const val = input.value.trim();
        if (!val) { showErr('토큰을 붙여넣어 주세요.'); return; }
        okBtn.disabled = true;
        okBtn.textContent = '확인하는 중…';
        try {
          const res = await gh('GET', '', val);
          if (!res.ok) throw err(res.status);
          setToken(val);
          m.remove();
          done(val);
          toast('토큰을 저장했어요.');
        } catch (e) {
          showErr(e.message);
          okBtn.disabled = false;
          okBtn.textContent = '확인';
        }
      }
      okBtn.addEventListener('click', submit);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
      m.box.querySelector('[data-act="cancel"]').addEventListener('click', () => m.close());
      setTimeout(() => input.focus(), 30);
    });
  }

  function openSettings() {
    const hasToken = !!getToken();
    const m = openModal(`
      <h2 class="ed-title" id="ed-modal-title">글 관리 설정</h2>
      <dl class="ed-meta">
        <div><dt>저장소</dt><dd>${esc(REPO.owner)}/${esc(REPO.repo)}</dd></div>
        <div><dt>토큰</dt><dd>${hasToken ? '이 컴퓨터에 저장됨' : '아직 없음'}</dd></div>
      </dl>
      <div class="ed-menu">
        <button type="button" class="ed-mbtn" data-act="token">토큰 ${hasToken ? '바꾸기' : '넣기'}</button>
        <button type="button" class="ed-mbtn" data-act="forget"${hasToken ? '' : ' disabled'}>이 컴퓨터에서 토큰 지우기</button>
      </div>
      <p class="ed-text is-small">💡 핸드폰에서는 브라우저 메뉴의 <b>홈 화면에 추가</b>를 누르면 앱처럼 아이콘으로 열 수 있어요.</p>
      <div class="ed-modal-actions">
        <button type="button" class="ed-mbtn is-primary" data-act="close">닫기</button>
      </div>`);
    m.box.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'close') m.close();
      else if (act === 'token') { m.close(); await askToken(); }
      else if (act === 'forget') {
        if (!window.confirm('이 컴퓨터에 저장된 토큰을 지울까요? 편집 모드에서도 다시 넣어야 해요.')) return;
        forgetToken();
        m.close();
        toast('토큰을 지웠어요.');
      }
    });
  }

  /* =========================================================
     시작
     ========================================================= */
  rootEl.addEventListener('click', (e) => {
    const tool = e.target.closest('[data-tool]');
    if (tool) { e.preventDefault(); onTool(tool.dataset.tool); return; }
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'tab') { S.tab = b.dataset.tab; render(); }
    else if (act === 'new') openForm(S.tab, 0);
    else if (act === 'edit') openForm(S.tab, Number(b.dataset.id));
    else if (act === 'del') removeItem(S.tab, Number(b.dataset.id));
    else if (act === 'backup') backup();
    else if (act === 'reload') loadAll();
    else if (act === 'back') goBack();
    else if (act === 'cover') {
      pickImage((src) => { S.form.image = src; S.dirty = true; renderCover(); updatePreview(); });
    } else if (act === 'nocover') {
      S.form.image = '';
      S.dirty = true;
      renderCover();
      updatePreview();
    } else if (act === 'pvtoggle') {
      const edEl = document.getElementById('adm-edit');
      readForm();
      edEl.classList.toggle('show-preview');
      updatePreview();
      window.scrollTo(0, Math.max(0, edEl.getBoundingClientRect().top + window.scrollY - 12));
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && S.view === 'form') {
      e.preventDefault();
      publish();
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (S.dirty) { e.preventDefault(); e.returnValue = ''; }
  });

  document.getElementById('adm-repo').textContent = `${REPO.owner}/${REPO.repo}`;
  document.getElementById('adm-settings').addEventListener('click', openSettings);

  if (!R) {
    rootEl.innerHTML = '<p class="adm-note is-warn">필요한 파일(richtext.js)을 불러오지 못했어요. 새로고침해 주세요.</p>';
    return;
  }
  loadAll();
})();
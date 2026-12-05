'use strict';

/* ===== 사이트 공통 정보 ===== */
const SITE = {
  name: 'GRIT그릿과학쟁이 & 일산SP과학',
  author: '과학쟁이 원장',
  phone: '031-918-9912',
  tel: '0319189912',
  email: 'shellem40@gmail.com',
  address: '경기도 고양시 일산서구 일산로 562 (신일산연합상가)'
};

/* 오시는 길은 홈 맨 아래(index.html#location)에 있습니다. */
const LOCATION_URL = 'index.html#location';

const NAV = [
  { href: 'schedule.html', label: '시간표&커리큘럼', key: 'schedule' },
  { href: 'blog.html', label: '블로그', key: 'blog' },
  { href: 'notice.html', label: '공지사항', key: 'notice' }
];

/* 시간표 페이지의 정규수업 구분 (data/schedule.js 의 level 과 연결) */
const LEVELS = [
  { id: 'high', level: '고등', label: '정규수업 고등', title: '정규수업 고등부', desc: '고1 · 고2 · 고3 학기 중 내신과 수능을 대비하는 정규 과정입니다.' },
  { id: 'middle', level: '중등', label: '정규수업 중등', title: '정규수업 중등부', desc: '중1 · 중2 · 중3 학교 내신과 고등 선행을 함께 준비하는 정규 과정입니다.' }
];

/* ===== 겨울방학 특강 카드 =====
   편집 모드에서 추가·삭제·그림 넣기를 한 카드는 data/winter.json 에 저장됩니다.
   (이 앱의 "깃허브에 올려줘"가 덮어쓰지 않는 파일)
   data/winter.json 이 아직 없으면 data/schedule.js 의 WINTER.classes 를 기본 카드로 씁니다. */
const WINTER_FILE = 'data/winter.json';
const WINTER_WEEKS = 6;
let WINTER_CARDS = [];

/* ===== 공지사항 · 블로그 글 =====
   글 관리 페이지(admin.html)에서 쓴 글은 data/notices.json, data/posts.json 에 저장됩니다.
   (이 앱의 "깃허브에 올려줘"가 덮어쓰지 않는 파일)
   이 파일이 아직 없으면 data/notices.js, data/posts.js 의 글을 보여 줍니다. */
const BOARD_FILES = { notice: 'data/notices.json', post: 'data/posts.json' };
const DEFAULT_BLOG_CATS = ['수능과학', '내신과학', '입시자료', '학습자극(GRIT)'];
const BLOG_ALL = '최신글';
const CAT_RENAME = { '내신대비': '내신과학', '오답노트': '내신과학' };
let NOTICE_LIST = [];
let POST_LIST = [];
let BLOG_CATS = DEFAULT_BLOG_CATS.slice();

/* ===== 도우미 함수 ===== */
function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(d) { return String(d || '').replace(/-/g, '.'); }
function byNewest(a, b) { return String(b.date).localeCompare(String(a.date)) || b.id - a.id; }
function toParagraphs(text) {
  return String(text || '').trim().split(/\n\s*\n/)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}
function isNew(dateStr) {
  const diff = (Date.now() - new Date(dateStr + 'T00:00:00').getTime()) / 86400000;
  return diff >= 0 && diff < 7;
}
function getParam(name) { return new URLSearchParams(location.search).get(name); }
const hasSchedule = () => typeof REGULAR_COURSES !== 'undefined';
const hasCurriculum = () => typeof CURRICULUM !== 'undefined';
const hasWinter = () => typeof WINTER !== 'undefined' && WINTER.open !== false;
const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const editOn = () => !!(window.GRIT_EDIT && window.GRIT_EDIT.on);

/* 업로드한 그림 주소 (편집 모드에서는 GitHub에서 바로 보여 줌) */
function assetUrl(p) {
  if (!p) return '';
  if (window.GRIT_EDIT && window.GRIT_EDIT.assetUrl) return window.GRIT_EDIT.assetUrl(p);
  return p;
}

/* 글에 들어 있는 그림 주소: 저장소 안의 그림(assets/...)과 https 주소만 허용 */
function imgSrc(p) {
  p = String(p || '').trim();
  if (/^assets\/[\w\-./]+$/i.test(p)) return assetUrl(p);
  if (/^https:\/\/[^\s"'<>()]+$/i.test(p)) return p;
  return '';
}

/* 본문 그리기: 굵게, 소제목, 링크, 그림, 유튜브 (richtext.js) */
function renderBody(text) {
  if (window.GRIT_RICH) return window.GRIT_RICH.render(text, { img: imgSrc });
  return toParagraphs(text);
}
function plainText(text) {
  if (window.GRIT_RICH) return window.GRIT_RICH.plain(text);
  return String(text || '').replace(/\s+/g, ' ');
}

/* JSON 파일 읽기 (편집 모드에서는 editor.js 가 GitHub에서 바로 읽음) */
async function readJson(path) {
  if (window.GRIT_EDIT && window.GRIT_EDIT.readJson) return window.GRIT_EDIT.readJson(path);
  const res = await fetch(`${path}?v=${Date.now()}`, { cache: 'no-store' });
  return res.ok ? res.json() : null;
}

/* 저장된 글자 정리: 줄바꿈, 굵게, 강조, 작은 글씨만 남김 */
const SAFE_TAGS = { B: 'b', STRONG: 'strong', EM: 'em', I: 'em', SMALL: 'small' };
function safeHtml(html) {
  const t = document.createElement('template');
  t.innerHTML = String(html || '');
  const walk = (node) => {
    let out = '';
    node.childNodes.forEach((n) => {
      if (n.nodeType === 3) { out += esc(n.nodeValue); return; }
      if (n.nodeType !== 1) return;
      if (n.tagName === 'BR') { out += '<br>'; return; }
      if (n.tagName === 'DIV' || n.tagName === 'P') {
        if (out && !out.endsWith('<br>')) out += '<br>';
        out += walk(n);
        return;
      }
      const tg = SAFE_TAGS[n.tagName];
      const inner = walk(n);
      out += tg && inner ? `<${tg}>${inner}</${tg}>` : inner;
    });
    return out;
  };
  return walk(t.content).trim();
}

/* ===== 공지사항 · 블로그 글 불러오기 ===== */
const sstr = (v) => (typeof v === 'string' ? v : (v == null ? '' : String(v)));
const okDate = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '2000-01-01');

function autoExcerpt(body) {
  const t = plainText(body).trim();
  return t.length > 90 ? `${t.slice(0, 90)}…` : t;
}
function normNotice(n) {
  n = n || {};
  return {
    id: Number(n.id) || 0, title: sstr(n.title), date: okDate(sstr(n.date)),
    important: !!n.important, image: sstr(n.image), body: sstr(n.body)
  };
}
function normPost(p) {
  p = p || {};
  const c = sstr(p.category).trim();
  const body = sstr(p.body);
  return {
    id: Number(p.id) || 0, title: sstr(p.title), category: CAT_RENAME[c] || c,
    date: okDate(sstr(p.date)), image: sstr(p.image), fit: p.fit === 'contain' ? 'contain' : '',
    excerpt: sstr(p.excerpt).trim() || autoExcerpt(body), body
  };
}
function addCats(list) {
  (list || []).forEach((c) => {
    c = sstr(c).trim();
    if (c && c !== BLOG_ALL && !BLOG_CATS.includes(c)) BLOG_CATS.push(c);
  });
}

async function loadBoard(page) {
  const needNotice = page === 'home' || page === 'notice';
  const needPost = page === 'home' || page === 'blog' || page === 'post';
  const tryRead = async (path) => { try { return await readJson(path); } catch (e) { return null; } };
  const [n, p] = await Promise.all([
    needNotice ? tryRead(BOARD_FILES.notice) : null,
    needPost ? tryRead(BOARD_FILES.post) : null
  ]);

  if (needNotice) {
    const src = n && Array.isArray(n.items) ? n.items : (typeof NOTICES !== 'undefined' ? NOTICES : []);
    NOTICE_LIST = src.map(normNotice).filter((x) => x.id);
  }
  if (needPost) {
    const fromJson = p && Array.isArray(p.items);
    const src = fromJson ? p.items : (typeof POSTS !== 'undefined' ? POSTS : []);
    POST_LIST = src.map(normPost).filter((x) => x.id);
    BLOG_CATS = [];
    if (fromJson && Array.isArray(p.categories) && p.categories.length) addCats(p.categories);
    else addCats(DEFAULT_BLOG_CATS);
    addCats(POST_LIST.map((x) => x.category));
  }
}

/* ===== 데이터 파일 확인 =====
   시간표(data/schedule.js)나 커리큘럼(data/curriculum.js)을 못 받았으면
   한 번 더 새로 받아 보고, 그래도 안 되면 빈칸 대신 안내 문구를 보여 줍니다. */
const DATA_FILES = {
  home: [
    { src: 'data/schedule.js', ok: () => typeof HOME_COURSES !== 'undefined' && hasSchedule() }
  ],
  schedule: [
    { src: 'data/schedule.js', ok: hasSchedule },
    { src: 'data/curriculum.js', ok: hasCurriculum }
  ]
};

/* 편집 모드(editor.js)는 화면이 다 그려진 뒤에 시작하도록 이 신호를 기다립니다. */
let resolveReady = () => {};
window.GRIT_READY = new Promise((r) => { resolveReady = r; });

function loadScript(src) {
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = `${src}?retry=${Date.now()}`;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

async function ensureData(page) {
  const missing = [];
  for (const f of DATA_FILES[page] || []) {
    if (f.ok()) continue;
    console.warn(`[GRIT] ${f.src} 파일을 불러오지 못해 다시 받아 봅니다.`);
    await loadScript(f.src);
    if (!f.ok()) {
      console.error(`[GRIT] ${f.src} 파일을 끝내 불러오지 못했습니다. GitHub에 파일이 있는지 확인해 주세요.`);
      missing.push(f.src);
    }
  }
  return missing;
}

function dataErrorHtml(message, tag) {
  const t = tag || 'div';
  return `
    <${t} class="data-error" role="alert">
      <p class="data-error-title">${esc(message)}</p>
      <p>잠시 뒤 새로고침해 주세요. 계속 보이지 않으면 ${SITE.phone}로 문의해 주세요.</p>
      <button type="button" class="btn btn-primary data-reload">새로고침</button>
    </${t}>`;
}
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('.data-reload')) location.reload();
});

/* 편집 모드에서 고칠 수 있는 글자 표시. '@'로 시작하면 여러 페이지가 함께 쓰는 글자입니다. */
function ed(key) { return ` data-edit="${esc(key)}"`; }

/* 반 이름 옆 괄호 글자: sub 가 있으면 sub, 없으면 (대상 : ...) */
function classSub(c) { return c.sub || (c.target ? `대상 : ${c.target}` : ''); }
function className(c) {
  const sub = classSub(c);
  return `${esc(c.name)}${sub ? ` <small class="sub">(${esc(sub)})</small>` : ''}`;
}
function classText(c) {
  const sub = classSub(c);
  return sub ? `${c.name} (${sub})` : c.name;
}
/* "토요반 오후 2:30-5:00" → 첫 단어 굵게 */
function fmtTime(t) {
  const i = t.indexOf(' ');
  return i > 0 ? `<b>${esc(t.slice(0, i))}</b> ${esc(t.slice(i + 1))}` : esc(t);
}
/* 정규수업 시간: 요일만 있으면 한 줄, 시간이 있으면 여러 줄 */
function timesHtml(times) {
  if (!times || !times.length) return '시간 추후 안내 · 상담 문의';
  if (times.every((t) => t.trim().indexOf(' ') < 0)) return times.map(esc).join(' · ');
  return times.map(fmtTime).join('<br>');
}
/* 특강 시간: 요일 굵게 + 시간, 여러 줄 */
function sessionsHtml(list) {
  if (!list || !list.length) return '추후 안내';
  return list.map((s) => `<b>${esc(s.day)}</b> ${esc(s.time)}`).join('<br>');
}
function clsKey(c, g, i) { return c.id || c.curr || `${g.id}-${i}`; }

/* 주차별 진도 도우미 */
function weekUnits(w) { return Array.isArray(w) ? w : ((w && w.units) || []); }
function weekLabel(w, k) { return (w && !Array.isArray(w) && w.label) || `${k + 1}주차`; }
function weekWhen(w) { return (w && !Array.isArray(w) && w.when) || ''; }
function tracksOf(cur) {
  if (cur.tracks && cur.tracks.length) return cur.tracks;
  return [{ name: '', weeks: cur.weeks || cur.steps || [] }];
}
function weekCols(n) {
  return {
    cols: n <= 8 ? n : Math.ceil(n / 2),                        /* PC 넓은 화면 */
    tcols: n % 4 === 0 ? 4 : (n % 3 === 0 ? 3 : Math.min(4, n)) /* 좁은 화면 · 태블릿 · 휴대폰 */
  };
}

/* ===== 편집 글자를 다른 곳(과정 버튼 등)에도 맞춰 보여 주기 ===== */
function htmlToText(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content.textContent;
}
document.addEventListener('edits:applied', (e) => {
  const shared = (e.detail && e.detail.shared) || {};
  document.querySelectorAll('[data-mirror]').forEach((el) => {
    const key = el.dataset.mirror;
    const src = document.querySelector(`[data-edit="${key}"]`);
    const text = src ? src.textContent : (shared[key] ? htmlToText(shared[key]) : '');
    if (text.trim()) el.textContent = text.replace(/\s+/g, ' ').trim();
  });
  document.querySelectorAll('.cw-track').forEach(fillStepDetail);
});

/* 휴대폰: 고른 주차의 진도를 아래 칸에 보여 줌 */
function fillStepDetail(track) {
  const box = track.querySelector('.step-detail');
  const li = track.querySelector('.cs-steps li.is-picked') || track.querySelector('.cs-steps li');
  if (!box || !li) return;
  track.querySelectorAll('.cs-steps li').forEach((x) => x.classList.toggle('is-picked', x === li));
  const no = li.querySelector('.step-no');
  const d = li.querySelector('.step-desc');
  const w = li.querySelector('.wk-when');
  box.innerHTML = `<span class="step-no">${esc(no ? no.textContent : '')}</span>
    <div class="step-detail-body">${d ? d.innerHTML : ''}</div>
    ${w ? `<p class="wk-when">${esc(w.textContent)}</p>` : ''}`;
}

/* ===== 겨울방학 특강 카드 불러오기 ===== */
function cleanId(v, i) {
  const s = String(v || '');
  return /^[\w-]+$/.test(s) ? s : `w-card${i}`;
}
function normCard(c, i) {
  c = c || {};
  const s = (v) => (typeof v === 'string' ? v : '');
  let weeks = Array.isArray(c.weeks) ? c.weeks.map(s) : [];
  if (!weeks.length) weeks = Array(WINTER_WEEKS).fill('');
  return {
    id: cleanId(c.id, i), grade: s(c.grade), name: s(c.name) || '특강', status: s(c.status),
    times: s(c.times), period: s(c.period), target: s(c.target),
    image: s(c.image), caption: s(c.caption), home: !!c.home,
    goal: s(c.goal), book: s(c.book), feat: s(c.feat), weeks
  };
}
/* winter.json 이 없을 때: schedule.js 기본 카드 + 예전에 편집 모드로 고친 글자(edits.json)를 합침 */
function cardFromDefault(c, shared) {
  const cur = (hasCurriculum() && CURRICULUM.find((x) => x.id === c.id)) || {};
  const pick = (k, d) => (shared && typeof shared[k] === 'string' && shared[k].trim() ? shared[k] : d);
  const plain = (h) => htmlToText(h).replace(/\s+/g, ' ').trim();
  const baseWeeks = (cur.weeks && cur.weeks.length) ? cur.weeks : Array(WINTER_WEEKS).fill([]);
  const weeks = baseWeeks.map((w, k) => pick(`@cur.${c.id}.t0.w${k + 1}`, weekUnits(w).map(esc).join('<br>')));
  return normCard({
    id: c.id,
    grade: c.grade || '',
    name: plain(pick(`@w.${c.id}.name`, esc(c.name || ''))),
    status: c.status || '',
    times: pick(`@w.${c.id}.times`, sessionsHtml(c.sessions)),
    period: plain(pick(`@w.${c.id}.period`, esc(c.period || ''))),
    target: plain(pick(`@w.${c.id}.target`, esc(c.target || ''))),
    image: '', caption: '', home: false,
    goal: pick(`@cur.${c.id}.goal`, esc(cur.goal || '')),
    book: plain(pick(`@cur.${c.id}.book`, esc(cur.book || ''))),
    feat: pick(`@cur.${c.id}.feat`, esc(cur.feature || '')),
    weeks
  });
}
async function loadWinterCards() {
  if (typeof WINTER === 'undefined') return;
  let saved = null;
  try { saved = await readJson(WINTER_FILE); } catch (e) { saved = null; }
  if (saved && Array.isArray(saved.classes)) {
    WINTER_CARDS = saved.classes.map(normCard);
    return;
  }
  let shared = {};
  try {
    const edits = await readJson('data/edits.json');
    shared = (edits && edits.shared) || {};
  } catch (e) { shared = {}; }
  WINTER_CARDS = (WINTER.classes || []).map((c) => cardFromDefault(c, shared));
}

const STATUS_CLASS = { '모집중': 'is-open', '마감임박': 'is-hot', '마감': 'is-closed' };
function statusClass(s) { return STATUS_CLASS[String(s || '').trim()] || 'is-open'; }

/* 겨울방학 특강 카드 (시간표 페이지) */
function winterCardHtml(c) {
  const id = esc(c.id);
  const wf = (f) => ` data-wf="${id}|${f}"`;
  return `
    <article class="wc${c.home ? ' is-home' : ''}" id="wc-${id}" data-card="${id}" data-grade="${esc(c.grade)}" data-home="${c.home ? 1 : 0}" data-image="${esc(c.image)}">
      <div class="wc-img media"${c.image ? '' : ' hidden'}>${c.image ? `<img src="${esc(assetUrl(c.image))}" alt="${esc(c.name)} 안내 그림" loading="lazy">` : ''}</div>
      <div class="wc-top">
        <span class="wc-grade"${wf('grade')}>${esc(c.grade)}</span>
        <span class="wc-status ${statusClass(c.status)}"${wf('status')} data-ph="모집 상태">${esc(c.status)}</span>
      </div>
      <h3${wf('name')}>${esc(c.name)}</h3>
      <div class="wc-times">
        <p class="wc-label">수업 시간</p>
        <p class="time-lines"${wf('times')}>${safeHtml(c.times) || '추후 안내'}</p>
      </div>
      <dl class="wc-meta">
        <div><dt>기간</dt><dd${wf('period')}>${esc(c.period || '추후 안내')}</dd></div>
        <div><dt>대상</dt><dd${wf('target')}>${esc(c.target || '상담 시 안내')}</dd></div>
      </dl>
      <div class="wc-cap">
        <p class="wc-label">홈 카드 설명 (편집 모드에서만 보여요)</p>
        <p${wf('caption')} data-ph="비워 두면 반 이름과 수업 시간이 나와요">${safeHtml(c.caption)}</p>
      </div>
      <a class="wc-link" href="#c-${id}">커리큘럼 보기 →</a>
    </article>`;
}

/* 겨울방학 특강 커리큘럼 (이름·대상·시간은 카드에서 고치면 함께 바뀜) */
function winterCourseHtml(c) {
  const id = esc(c.id);
  const wf = (f) => ` data-wf="${id}|${f}"`;
  const weeks = c.weeks && c.weeks.length ? c.weeks : Array(WINTER_WEEKS).fill('');
  const { cols, tcols } = weekCols(weeks.length);
  return `
    <article class="cs is-winter" id="course-${id}" hidden>
      <header class="cs-head">
        <p class="eyebrow">겨울방학 특강 · <span data-wmirror="${id}|grade">${esc(c.grade)}</span></p>
        <h3 class="cs-title"><span data-wmirror="${id}|name">${esc(c.name)}</span></h3>
        <p class="cs-goal"${wf('goal')}>${safeHtml(c.goal) || '과정 목표는 상담 시 안내드립니다.'}</p>
      </header>
      <dl class="cs-facts">
        <div><dt>대상</dt><dd data-wmirror="${id}|target">${esc(c.target || '상담 시 안내')}</dd></div>
        <div><dt>수업 시간</dt><dd><p class="time-lines" data-wmirror-html="${id}|times">${safeHtml(c.times) || '추후 안내'}</p></dd></div>
        <div><dt>교재</dt><dd${wf('book')}>${esc(c.book || '추후 안내')}</dd></div>
        <div class="is-feat"><dt>수업 특징</dt><dd><p${wf('feat')}>${safeHtml(c.feat) || '상담 시 안내'}</p></dd></div>
      </dl>
      <p class="cw-heading">주차별 진도</p>
      <div class="cw-track">
        <ol class="cs-steps" style="--n:${cols};--nt:${tcols}">
          ${weeks.map((w, k) => `
            <li tabindex="0">
              <span class="step-no">${k + 1}주차<span class="wk-sfx"> 진도</span></span>
              <p class="step-desc"${wf('w' + (k + 1))}>${safeHtml(w) || '추후 안내'}</p>
            </li>`).join('')}
        </ol>
        <div class="step-detail" aria-live="polite"></div>
      </div>
      <a class="text-link cs-back" href="#wc-${id}">← 특강 시간표로 돌아가기</a>
    </article>`;
}

function winterChipHtml(c) {
  return `<a class="cp-chip" href="#c-${esc(c.id)}" data-id="${esc(c.id)}" data-wmirror="${esc(c.id)}|name">${esc(c.name)}</a>`;
}

/* ===== 헤더 ===== */
function renderHeader() {
  const el = document.getElementById('site-header');
  if (!el) return;
  const page = document.body.dataset.page;
  const activeKey = { curriculum: 'schedule', post: 'blog' }[page] || page;

  el.className = 'site-header';
  el.innerHTML = `
    <div class="container header-inner">
      <a class="logo" href="index.html" aria-label="${esc(SITE.name)} 홈">
        <span class="logo-mark">GRIT</span>
        <span class="logo-text">그릿과학쟁이 &amp; 일산SP과학</span>
      </a>
      <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="메뉴 열기">
        <span></span><span></span><span></span>
      </button>
      <nav id="site-nav" class="site-nav" aria-label="주요 메뉴">
        <ul>
          ${NAV.map((n) => `<li><a href="${n.href}"${n.key === activeKey ? ' class="is-active" aria-current="page"' : ''}>${esc(n.label)}</a></li>`).join('')}
        </ul>
        <a class="nav-call" href="tel:${SITE.tel}">상담 ${SITE.phone}</a>
      </nav>
    </div>`;

  const btn = el.querySelector('.menu-toggle');
  const setOpen = (open) => {
    el.classList.toggle('nav-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
  };
  btn.addEventListener('click', () => setOpen(!el.classList.contains('nav-open')));
  el.querySelectorAll('.site-nav a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
  window.addEventListener('resize', () => { if (window.innerWidth > 900) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
}

/* ===== 푸터 ===== */
function renderFooter() {
  const el = document.getElementById('site-footer');
  if (!el) return;
  const isHome = document.body.dataset.page === 'home';
  el.className = 'site-footer';
  el.innerHTML = `
    <div class="container footer-inner">
      <div class="footer-brand">
        <strong>${esc(SITE.name)}</strong>
        <p>새로운 과학 학습 밀착 관리 시스템 · 심화학습연구소</p>
        <p><a href="${isHome ? '#location' : LOCATION_URL}">${esc(SITE.address)}</a></p>
      </div>
      <dl class="footer-info">
        <div><dt>전화상담</dt><dd><a href="tel:${SITE.tel}">${SITE.phone}</a></dd></div>
        <div><dt>이메일</dt><dd><a href="mailto:${SITE.email}">${SITE.email}</a></dd></div>
        <div><dt>운영시간</dt><dd>평일 오후 2:00 – 오후 10:00<br>토·일 오전 10:00 – 오후 10:00</dd></div>
      </dl>
    </div>
    <div class="container">
      <p class="footer-bottom">© ${new Date().getFullYear()} ${esc(SITE.name)}. All rights reserved.</p>
    </div>`;
}

/* ===== 이미지가 없을 때 빈 자리 처리 ===== */
function initImageFallback() {
  const markEmpty = (img) => { const box = img.closest('.media'); if (box) box.classList.add('is-empty'); };
  document.addEventListener('error', (e) => {
    if (e.target && e.target.tagName === 'IMG') markEmpty(e.target);
  }, true);
  document.querySelectorAll('.media img').forEach((img) => {
    if (img.complete && img.naturalWidth === 0) markEmpty(img);
  });
}

/* ===== 블로그 카드 ===== */
function postCard(p) {
  const fit = p.fit === 'contain' ? ' fit-contain' : '';
  const src = imgSrc(p.image);
  return `
    <article class="post-card">
      <a class="post-link" href="post.html?id=${p.id}">
        ${src
          ? `<div class="post-thumb media${fit}"><img src="${esc(src)}" alt="" loading="lazy"></div>`
          : '<div class="post-thumb media is-empty"></div>'}
        <h3 class="post-title">${esc(p.title)}</h3>
        <p class="post-excerpt">${esc(p.excerpt)}</p>
      </a>
      <p class="post-meta">
        <span class="avatar" aria-hidden="true">GRIT</span>
        <span>${esc(SITE.author)}</span><span class="sep">|</span><span>${fmtDate(p.date)} 게시</span>
      </p>
    </article>`;
}

/* ===== 홈: 특강 · 학원 소식 슬라이드 ===== */
function newsCaption(c) {
  const cap = safeHtml(c.caption);
  if (cap) return cap;
  const t = safeHtml(c.times);
  return `<b>${esc(c.name)}</b>${t ? `<br>${t}` : ''}`;
}

function initNews() {
  const sec = document.getElementById('news');
  const track = document.getElementById('news-track');
  if (!sec || !track) return;
  const list = hasWinter() ? WINTER_CARDS.filter((c) => c.home) : [];

  if (!list.length) {
    if (editOn()) {
      sec.hidden = false;
      sec.querySelector('.news-viewport').innerHTML = `
        <p class="news-empty">아직 홈에 표시할 카드가 없어요.<br>
        <a href="schedule.html#winter">시간표 → 겨울방학 특강</a>에서 카드의 <b>홈에 표시</b>를 켜고 저장하세요.</p>`;
    } else {
      sec.hidden = true;
    }
    return;
  }

  sec.hidden = false;
  track.innerHTML = list.map((c) => `
    <li class="news-item">
      <a class="news-link" href="schedule.html#wc-${esc(c.id)}">
        <div class="news-media media">
          ${c.image
            ? `<img src="${esc(assetUrl(c.image))}" alt="${esc(c.name)}" loading="lazy">`
            : `<div class="news-text">
                 ${c.grade ? `<span class="nt-grade">${esc(c.grade)}</span>` : ''}
                 <strong class="nt-name">${esc(c.name)}</strong>
                 ${c.period ? `<span class="nt-period">${esc(c.period)}</span>` : ''}
               </div>`}
        </div>
        <p class="news-cap">${newsCaption(c)}</p>
      </a>
    </li>`).join('');
  startSlider(sec);
}

/* 2초마다 왼쪽으로 한 칸. 마우스를 올리거나 누르면 멈추고, 휴대폰에서는 밀어서 넘김 */
function startSlider(sec) {
  const track = sec.querySelector('.news-track');
  const vp = sec.querySelector('.news-viewport');
  const prevBtn = sec.querySelector('[data-news="prev"]');
  const nextBtn = sec.querySelector('[data-news="next"]');
  const DELAY = 2000;
  const DUR = 500;
  let busy = false;
  let paused = false;

  const per = () => parseFloat(getComputedStyle(track).getPropertyValue('--per')) || 1;
  const canSlide = () => track.children.length > Math.floor(per() + 0.001);
  const stepPx = () => {
    const first = track.firstElementChild;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    return first ? first.getBoundingClientRect().width + gap : 0;
  };
  function reset() {
    track.style.transition = 'none';
    track.style.transform = 'translateX(0)';
    void track.offsetWidth;
  }
  function slideTo(px, done) {
    if (reduceMotion()) {
      track.style.transition = 'none';
      track.style.transform = `translateX(${px}px)`;
      done();
      return;
    }
    let fin = false;
    const end = () => {
      if (fin) return;
      fin = true;
      track.removeEventListener('transitionend', end);
      done();
    };
    track.addEventListener('transitionend', end);
    track.style.transition = `transform ${DUR}ms ease`;
    track.style.transform = `translateX(${px}px)`;
    setTimeout(end, DUR + 80);
  }
  function next() {
    if (busy || !canSlide()) return;
    busy = true;
    slideTo(-stepPx(), () => {
      track.appendChild(track.firstElementChild);
      reset();
      busy = false;
    });
  }
  function prev() {
    if (busy || !canSlide()) return;
    busy = true;
    const s = stepPx();
    track.style.transition = 'none';
    track.insertBefore(track.lastElementChild, track.firstElementChild);
    track.style.transform = `translateX(${-s}px)`;
    void track.offsetWidth;
    slideTo(0, () => { reset(); busy = false; });
  }
  function updateNav() {
    const on = canSlide();
    prevBtn.hidden = !on;
    nextBtn.hidden = !on;
  }

  updateNav();
  window.addEventListener('resize', updateNav);
  prevBtn.addEventListener('click', prev);
  nextBtn.addEventListener('click', next);

  vp.addEventListener('mouseenter', () => { paused = true; });
  vp.addEventListener('mouseleave', () => { paused = false; });
  sec.addEventListener('focusin', () => { paused = true; });
  sec.addEventListener('focusout', () => { paused = false; });

  let x0 = null;
  vp.addEventListener('touchstart', (e) => { paused = true; x0 = e.touches[0].clientX; }, { passive: true });
  vp.addEventListener('touchend', (e) => {
    if (x0 !== null) {
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 40) { if (dx < 0) next(); else prev(); }
    }
    x0 = null;
    setTimeout(() => { paused = false; }, 1500);
  });

  if (!reduceMotion()) {
    setInterval(() => { if (!paused && !document.hidden) next(); }, DELAY);
  }
}

/* ===== 홈 ===== */
function initHome() {
  /* 개설 과정 카드 (data/schedule.js 의 HOME_COURSES, 편집 모드에서 글자를 고칠 수 있음) */
  const courseEl = document.getElementById('hero-courses');
  if (courseEl && typeof HOME_COURSES !== 'undefined') {
    courseEl.innerHTML = HOME_COURSES.map((h) => `
      <li>
        <a href="${esc(h.href)}">
          <span class="course-tag"${ed(h.tagKey)}>${esc(h.tag)}</span>
          <span class="course-body">
            ${h.lines.map((l) => `<span class="course-line"${ed(l.key)}>${esc(l.text)}</span>`).join('')}
          </span>
          <span class="course-arrow" aria-hidden="true">→</span>
        </a>
      </li>`).join('');
  } else if (courseEl) {
    courseEl.innerHTML = dataErrorHtml('개설 과정을 불러오지 못했습니다.', 'li');
  }
  /* 겨울방학 특강 배너 */
  const winterEl = document.getElementById('hero-winter');
  if (winterEl && hasWinter()) {
    winterEl.querySelector('.hw-text').textContent = WINTER.banner;
    winterEl.hidden = false;
  }

  /* 특강 · 학원 소식 슬라이드 */
  try { initNews(); } catch (e) { console.error('[GRIT] 소식 슬라이드를 그리지 못했습니다.', e); }

  const noticeEl = document.getElementById('home-notices');
  if (noticeEl) {
    const pinned = NOTICE_LIST.filter((n) => n.important).sort(byNewest);
    const rest = NOTICE_LIST.filter((n) => !n.important).sort(byNewest);
    const list = pinned.concat(rest).slice(0, 4);
    noticeEl.innerHTML = list.length ? list.map((n) => `
      <li>
        <a href="notice.html?id=${n.id}">
          ${n.important ? '<span class="badge">공지</span>' : ''}
          <span class="t">${esc(n.title)}</span>
        </a>
        <time datetime="${esc(n.date)}">${fmtDate(n.date)}</time>
      </li>`).join('') : '<li class="board-empty">등록된 공지가 없습니다.</li>';
  }
  const postEl = document.getElementById('home-posts');
  if (postEl) {
    postEl.innerHTML = [...POST_LIST].sort(byNewest).slice(0, 3).map(postCard).join('');
  }

  /* 다른 페이지에서 index.html#location 으로 들어왔을 때 오시는 길로 이동 */
  const target = location.hash && document.getElementById(location.hash.slice(1));
  if (target) {
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
    window.addEventListener('load', () => target.scrollIntoView({ block: 'start' }), { once: true });
  }
}

/* ===== 시간표&커리큘럼 =====
   탭: 겨울방학 특강 | 정규수업 고등 | 정규수업 중등 | 커리큘럼
   모든 내용을 한 번에 그려 두고 탭에 따라 보이기/숨기기만 합니다.
   (편집 모드에서 고친 글자가 탭을 바꿔도 사라지지 않게) */
function initSchedule() {
  const root = document.getElementById('schedule-root');
  const tabsEl = document.getElementById('sched-tabs');
  if (!root) return;
  if (!hasSchedule()) {
    root.innerHTML = `<div class="container">${dataErrorHtml('시간표를 불러오지 못했습니다.')}</div>`;
    return;
  }

  const winterOn = hasWinter();
  const winterList = winterOn ? WINTER_CARDS : [];
  const currOk = hasCurriculum();
  const CURR = currOk ? CURRICULUM : [];
  const currById = {};
  CURR.forEach((c) => { currById[c.id] = c; });
  const alias = typeof CURRICULUM_ALIAS !== 'undefined' ? CURRICULUM_ALIAS : {};
  const galias = typeof GROUP_ALIAS !== 'undefined' ? GROUP_ALIAS : {};
  const EMPTY_GRID = '<p class="empty">등록된 특강 시간표가 없습니다.</p>';

  /* 커리큘럼으로 볼 과정 (특강 → 고등 → 중등 순서) */
  const courses = [];
  winterList.forEach((w) => { courses.push({ id: w.id, kind: 'winter', cls: w }); });
  LEVELS.forEach((lv) => {
    REGULAR_COURSES.filter((g) => g.level === lv.level).forEach((g) => {
      g.classes.forEach((c, i) => {
        const id = clsKey(c, g, i);
        if (currById[id]) courses.push({ id, kind: lv.id, cls: c, group: g, cur: currById[id] });
      });
    });
  });
  const firstRegular = (courses.find((c) => c.kind !== 'winter') || courses[0] || {}).id || null;
  const nameKey = (c) => `@cls.${c.id}.name`;

  /* ---------- 1) 겨울방학 특강 ---------- */
  function filterButtons(grades) {
    return ['전체'].concat(grades).map((g, i) =>
      `<button type="button" class="wf-btn" data-grade="${esc(g)}" aria-pressed="${i === 0}">${esc(g)}</button>`).join('');
  }
  function winterPanel() {
    const grades = [...new Set(winterList.map((c) => c.grade).filter(Boolean))];
    return `
      <div class="sp-banner is-winter">
        <div class="container">
          <span class="sp-badge">WINTER SPECIAL</span>
          <h2 class="sp-title"${ed('@winter.title')}>${esc(WINTER.title)}</h2>
          <p class="sp-lead"${ed('@winter.banner')}>${esc(WINTER.banner)}</p>
          <dl class="winter-info">
            <div><dt>특강 기간</dt><dd${ed('@winter.period')}>${esc(WINTER.period || '추후 안내')}</dd></div>
            <div><dt>접수 방법</dt><dd${ed('@winter.apply')}>${esc(WINTER.apply || '전화 상담')}</dd></div>
            <div><dt>상담 문의</dt><dd><a href="tel:${SITE.tel}">${SITE.phone}</a></dd></div>
          </dl>
        </div>
      </div>
      <div class="sp-body is-tint">
        <div class="container">
          ${WINTER.notice ? `<p class="winter-note">※ <span${ed('@winter.notice')}>${esc(WINTER.notice)}</span></p>` : ''}
          <div class="winter-filter" role="group" aria-label="학년 선택">${filterButtons(grades)}</div>
          <div class="winter-grid">
            ${winterList.length ? winterList.map(winterCardHtml).join('') : EMPTY_GRID}
          </div>
        </div>
      </div>`;
  }

  /* ---------- 2) 정규수업 (고등 / 중등) ---------- */
  function regularPanel(lv, groups) {
    const block = (g, i) => {
      const rows = g.classes.map((c, j) => {
        const id = clsKey(c, g, j);
        const many = c.times && c.times.length > 4 ? ' is-many' : '';
        return `
          <div class="sched-row">
            <div class="sched-info">
              <strong class="cls-name"><span${ed(`@cls.${id}.name`)}>${className(c)}</span></strong>
              <div class="cls-detail">
                <p class="time-lines${many}"${ed(`@cls.${id}.times`)}>${timesHtml(c.times)}</p>
                <p class="cls-book"><span class="cls-book-label">교재</span><span${ed(`@cls.${id}.book`)}>${esc(c.book || '추후 안내')}</span></p>
              </div>
            </div>
            ${currById[id] ? `<a class="btn btn-primary sched-btn" href="#c-${id}">커리큘럼 보기</a>` : ''}
          </div>`;
      }).join('');
      const notes = (g.notes || []).map((n, k) => `
        <div class="sched-row no-line">
          <div class="sched-info">
            <strong class="cls-name"><span${ed(`@grp.${g.id}.n${k}.label`)}>${esc(n.label)}</span></strong>
            <p class="time-lines"${ed(`@grp.${g.id}.n${k}.text`)}>${n.items.map(esc).join(' · ')}</p>
          </div>
        </div>`).join('');
      return `
        <section class="sched-block${i % 2 ? ' is-tint' : ''}" id="blk-${g.id}">
          <div class="container">
            <h3 class="sched-title"${ed(`@grp.${g.id}.title`)}>${esc(g.title)}</h3>
            ${g.sub ? `<p class="sched-sub"${ed(`@grp.${g.id}.sub`)}>${esc(g.sub)}</p>` : ''}
            <div class="sched-rows">${rows}${notes}</div>
          </div>
        </section>`;
    };
    return `
      <div class="sp-banner is-regular">
        <div class="container">
          <span class="sp-badge">REGULAR CLASS</span>
          <h2 class="sp-title"${ed(`@panel.${lv.id}.title`)}>${esc(lv.title)}</h2>
          <p class="sp-lead"${ed(`@panel.${lv.id}.desc`)}>${esc(lv.desc)}</p>
          ${groups.length > 1 ? `
            <nav class="sp-jump" aria-label="구역 바로가기">
              ${groups.map((g) => `<a href="#${g.id}">${esc(g.tag)}</a>`).join('')}
            </nav>` : ''}
        </div>
      </div>
      ${groups.map(block).join('')}`;
  }

  /* ---------- 3) 커리큘럼 ---------- */
  function trackHtml(id, t, ti) {
    const weeks = t.weeks || [];
    const { cols, tcols } = weekCols(weeks.length || 1);
    return `
      <div class="cw-track">
        ${t.name ? `<h4 class="cw-track-name"><span${ed(`@cur.${id}.t${ti}.name`)}>${esc(t.name)}</span></h4>` : ''}
        <ol class="cs-steps" style="--n:${cols};--nt:${tcols}">
          ${weeks.map((w, k) => {
            const units = weekUnits(w);
            const when = weekWhen(w);
            return `
              <li tabindex="0">
                <span class="step-no">${esc(weekLabel(w, k))}<span class="wk-sfx"> 진도</span></span>
                <p class="step-desc"${ed(`@cur.${id}.t${ti}.w${k + 1}`)}>${units.length ? units.map(esc).join('<br>') : '추후 안내'}</p>
                ${when ? `<span class="wk-when">${esc(when)}</span>` : ''}
              </li>`;
          }).join('')}
        </ol>
        <div class="step-detail" aria-live="polite"></div>
      </div>`;
  }

  function courseHtml(c) {
    if (c.kind === 'winter') return winterCourseHtml(c.cls);
    const cur = c.cur;
    const id = c.id;
    return `
      <article class="cs is-${c.kind}" id="course-${id}" hidden>
        <header class="cs-head">
          <p class="eyebrow" data-mirror="@grp.${c.group.id}.title">${esc(c.group.title)}</p>
          <h3 class="cs-title"><span${ed(nameKey(c))}>${className(c.cls)}</span></h3>
          <p class="cs-goal"${ed(`@cur.${id}.goal`)}>${esc(cur.goal || '과정 목표는 상담 시 안내드립니다.')}</p>
        </header>
        <dl class="cs-facts">
          <div><dt>대상</dt><dd${ed(`@cur.${id}.target`)}>${esc(cur.target || c.cls.target || '상담 시 안내')}</dd></div>
          <div><dt>수업 시간</dt><dd><p class="time-lines"${ed(`@cls.${id}.times`)}>${timesHtml(c.cls.times)}</p></dd></div>
          <div><dt>교재</dt><dd${ed(`@cls.${id}.book`)}>${esc(c.cls.book || cur.book || '추후 안내')}</dd></div>
          <div class="is-feat"><dt>수업 특징</dt><dd><p${ed(`@cur.${id}.feat`)}>${esc(cur.feature || '상담 시 안내')}</p></dd></div>
        </dl>
        <p class="cw-heading">주차별 진도</p>
        ${tracksOf(cur).map((t, ti) => trackHtml(id, t, ti)).join('')}
        ${cur.note ? `<p class="cw-note">※ <span${ed(`@cur.${id}.note`)}>${esc(cur.note)}</span></p>` : ''}
        <a class="text-link cs-back" href="#${c.group.id}">← 시간표로 돌아가기</a>
      </article>`;
  }

  function curriculumPanel() {
    const chip = (c) => (c.kind === 'winter'
      ? winterChipHtml(c.cls)
      : `<a class="cp-chip" href="#c-${c.id}" data-id="${c.id}" data-mirror="${nameKey(c)}">${esc(classText(c.cls))}</a>`);
    const sections = [];
    if (winterOn) {
      sections.push({ kind: 'winter', title: '겨울방학 특강', groups: [{ label: '특강', chipsId: 'cp-winter-chips', items: courses.filter((c) => c.kind === 'winter') }] });
    }
    LEVELS.forEach((lv) => {
      const groups = REGULAR_COURSES.filter((g) => g.level === lv.level)
        .map((g) => ({ label: g.title, mirror: `@grp.${g.id}.title`, items: courses.filter((c) => c.group === g) }))
        .filter((x) => x.items.length);
      if (groups.length) sections.push({ kind: lv.id, title: lv.label, groups });
    });

    let body;
    if (!currOk) {
      body = dataErrorHtml('커리큘럼을 불러오지 못했습니다.');
    } else {
      body = `
          <div class="cp-picker">
            ${sections.map((s) => `
              <div class="cp-section is-${s.kind}">
                <p class="cp-level">${esc(s.title)}</p>
                ${s.groups.map((pg) => `
                  <div class="cp-group">
                    <p class="cp-label"${pg.mirror ? ` data-mirror="${esc(pg.mirror)}"` : ''}>${esc(pg.label)}</p>
                    <div class="cp-chips"${pg.chipsId ? ` id="${pg.chipsId}"` : ''}>${pg.items.map(chip).join('')}</div>
                  </div>`).join('')}
              </div>`).join('')}
          </div>
          ${courses.length ? courses.map(courseHtml).join('') : '<p class="empty">등록된 커리큘럼이 없습니다.</p>'}
          <p class="curr-note"${ed('@panel.curr.note')}>※ 주차별 진도는 학교 진도와 학생 수준에 따라 조정될 수 있습니다. 자세한 내용은 상담 시 안내드립니다.</p>`;
    }

    return `
      <div class="sp-banner is-regular">
        <div class="container">
          <span class="sp-badge">CURRICULUM</span>
          <h2 class="sp-title"${ed('@panel.curr.title')}>과정별 커리큘럼</h2>
          <p class="sp-lead"${ed('@panel.curr.desc')}>과정을 고르면 대상, 수업 시간, 교재, 수업 특징과 주차별 진도를 볼 수 있습니다.</p>
        </div>
      </div>
      <div class="sp-body is-tint">
        <div class="container">${body}</div>
      </div>`;
  }

  /* ---------- 탭과 패널 그리기 ---------- */
  const panels = [];
  if (winterOn) panels.push({ id: 'winter', label: '겨울방학 특강', winter: true, html: winterPanel() });
  LEVELS.forEach((lv) => {
    const groups = REGULAR_COURSES.filter((g) => g.level === lv.level);
    if (groups.length) panels.push({ id: lv.id, label: lv.label, html: regularPanel(lv, groups) });
  });
  panels.push({ id: 'curriculum', label: '커리큘럼', html: curriculumPanel() });
  const panelIds = panels.map((p) => p.id);

  root.innerHTML = panels.map((p) =>
    `<section class="sp-panel" id="panel-${p.id}" aria-label="${esc(p.label)}" hidden>${p.html}</section>`).join('');

  if (tabsEl) {
    tabsEl.innerHTML = panels.map((p, i) => {
      const sep = i > 0 && (panels[i - 1].winter || p.id === 'curriculum') ? '<span class="tab-sep" aria-hidden="true"></span>' : '';
      return `${sep}<a href="#${p.id}" data-panel="${p.id}"${p.winter ? ' class="is-winter"' : ''}>${esc(p.label)}</a>`;
    }).join('');
  }

  /* ---------- 겨울방학 특강: 학년 버튼 ---------- */
  const grid = root.querySelector('.winter-grid');
  const filterEl = root.querySelector('.winter-filter');
  if (filterEl) {
    filterEl.addEventListener('click', (e) => {
      const b = e.target.closest('.wf-btn');
      if (!b) return;
      const g = b.dataset.grade;
      filterEl.querySelectorAll('.wf-btn').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      root.querySelectorAll('.winter-grid .wc').forEach((card) => { card.hidden = !(g === '전체' || card.dataset.grade === g); });
    });
  }
  function refreshFilter() {
    if (!filterEl || !grid) return;
    const grades = [...new Set(Array.from(grid.querySelectorAll('.wc')).map((c) => c.dataset.grade).filter(Boolean))];
    filterEl.innerHTML = filterButtons(grades);
    grid.querySelectorAll('.wc').forEach((card) => { card.hidden = false; });
  }

  /* 편집 모드(editor.js)가 카드를 추가·삭제할 때 쓰는 도구 */
  if (winterOn && grid) {
    window.GRIT_WINTER = {
      statusClass,
      refreshFilter,
      addCard(c) {
        const empty = grid.querySelector('.empty');
        if (empty) empty.remove();
        grid.insertAdjacentHTML('beforeend', winterCardHtml(c));
        const html = winterCourseHtml(c);
        const lastW = Array.from(root.querySelectorAll('.cs.is-winter')).pop();
        const picker = root.querySelector('.cp-picker');
        if (lastW) lastW.insertAdjacentHTML('afterend', html);
        else if (picker) picker.insertAdjacentHTML('afterend', html);
        const chips = document.getElementById('cp-winter-chips');
        if (chips) chips.insertAdjacentHTML('beforeend', winterChipHtml(c));
        const course = document.getElementById(`course-${c.id}`);
        if (course) course.querySelectorAll('.cw-track').forEach(fillStepDetail);
        refreshFilter();
        return document.getElementById(`wc-${c.id}`);
      },
      removeCard(id) {
        [`wc-${id}`, `course-${id}`].forEach((x) => { const el = document.getElementById(x); if (el) el.remove(); });
        const chip = root.querySelector(`.cp-chip[data-id="${id}"]`);
        if (chip) chip.remove();
        if (!grid.querySelector('.wc')) grid.innerHTML = EMPTY_GRID;
        refreshFilter();
      }
    };
  }

  /* ---------- 휴대폰: 주차 칸 누르면 진도 보기 ---------- */
  const pickStep = (li) => {
    const tr = li.closest('.cw-track');
    tr.querySelectorAll('.cs-steps li').forEach((x) => x.classList.toggle('is-picked', x === li));
    fillStepDetail(tr);
  };
  root.addEventListener('click', (e) => {
    const li = e.target.closest('.cs-steps li');
    if (!li || document.documentElement.classList.contains('is-editing')) return;
    pickStep(li);
  });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const li = e.target.closest && e.target.closest('.cs-steps li');
    if (!li || e.target !== li || document.documentElement.classList.contains('is-editing')) return;
    e.preventDefault();
    pickStep(li);
  });
  root.querySelectorAll('.cw-track').forEach(fillStepDetail);

  /* ---------- 주소(#)에 따라 탭 바꾸기 ---------- */
  let currentCourse = null;

  function show(panelId) {
    panels.forEach((p) => { root.querySelector(`#panel-${p.id}`).hidden = p.id !== panelId; });
    if (!tabsEl) return;
    tabsEl.querySelectorAll('a[data-panel]').forEach((a) => {
      const on = a.dataset.panel === panelId;
      a.classList.toggle('is-active', on);
      if (on) {
        a.setAttribute('aria-current', 'true');
        tabsEl.scrollLeft = Math.max(0, a.offsetLeft - 24);
      } else {
        a.removeAttribute('aria-current');
      }
    });
  }

  function pickCourse(id) {
    root.querySelectorAll('.cs').forEach((cs) => { cs.hidden = cs.id !== `course-${id}`; });
    root.querySelectorAll('.cp-chip').forEach((ch) => {
      const on = ch.dataset.id === id;
      ch.classList.toggle('is-active', on);
      if (on) ch.setAttribute('aria-current', 'true'); else ch.removeAttribute('aria-current');
    });
    const cs = document.getElementById(`course-${id}`);
    if (cs) cs.querySelectorAll('.cw-track').forEach(fillStepDetail);
  }

  function scrollToEl(el, onlyIfAbove) {
    const header = document.getElementById('site-header');
    const tabs = document.querySelector('.sched-tabs');
    const offset = (header ? header.offsetHeight : 0) + (tabs ? tabs.offsetHeight : 0) + 8;
    const y = el.getBoundingClientRect().top + window.scrollY - offset;
    if (onlyIfAbove && window.scrollY <= y) return;
    window.scrollTo({ top: Math.max(0, y), behavior: reduceMotion() ? 'auto' : 'smooth' });
  }

  const hasCourse = (id) => !!document.getElementById(`course-${id}`);

  function route(doScroll) {
    let raw = '';
    try { raw = decodeURIComponent(location.hash.slice(1)); } catch (e) { raw = location.hash.slice(1); }
    let panel = panels[0].id;
    let focus = null;
    let course = null;

    const gid = galias[raw] || raw;
    const group = REGULAR_COURSES.find((g) => g.id === gid);
    if (panelIds.includes(raw)) {
      panel = raw;
    } else if (raw.startsWith('wc-') && document.getElementById(raw) && panelIds.includes('winter')) {
      panel = 'winter';
      focus = document.getElementById(raw);
    } else if (group) {
      const lv = LEVELS.find((l) => l.level === group.level);
      if (lv && panelIds.includes(lv.id)) {
        panel = lv.id;
        focus = document.getElementById(`blk-${group.id}`);
      }
    } else if (raw) {
      let id = raw.replace(/^c-/, '');
      id = alias[id] || id;
      if (hasCourse(id)) {
        panel = 'curriculum';
        course = id;
      }
    }

    show(panel);
    if (panel === 'curriculum') {
      if (course === null && currentCourse && !hasCourse(currentCourse)) currentCourse = null;
      course = course || currentCourse || firstRegular;
      if (course) {
        currentCourse = course;
        pickCourse(course);
        if (raw.startsWith('c-') || (raw && raw !== 'curriculum')) focus = document.getElementById(`course-${course}`);
      }
    }

    if (!doScroll) return;
    if (focus) requestAnimationFrame(() => scrollToEl(focus));
    else requestAnimationFrame(() => scrollToEl(root, true));
  }

  window.addEventListener('hashchange', () => route(true));
  route(!!location.hash);
}

/* ===== 공지사항: 리스트 ===== */
function initNotice() {
  const root = document.getElementById('notice-root');
  if (!root) return;

  const list = [...NOTICE_LIST].sort(byNewest);
  const id = Number(getParam('id'));
  if (id) { renderNoticeView(root, list, id); return; }

  const PER_PAGE = 10;
  const state = { q: '', page: 1 };

  root.innerHTML = `
    <div class="board-top">
      <p class="board-count">전체 <b id="notice-count">0</b>건</p>
      <form class="board-search" id="notice-search" role="search">
        <label class="sr-only" for="notice-q">공지 검색</label>
        <input id="notice-q" type="search" placeholder="제목 또는 내용 검색" autocomplete="off">
        <button type="submit" class="btn btn-primary">검색</button>
      </form>
    </div>
    <div class="board">
      <div class="board-head" aria-hidden="true"><span>번호</span><span>제목</span><span>작성일</span></div>
      <ul class="board-list" id="notice-list"></ul>
    </div>
    <nav class="pager" id="notice-pager" aria-label="페이지 이동"></nav>`;

  const listEl = root.querySelector('#notice-list');
  const pagerEl = root.querySelector('#notice-pager');
  const countEl = root.querySelector('#notice-count');
  const input = root.querySelector('#notice-q');

  const row = (n, numHtml, pinned) => `
    <li class="board-row${pinned ? ' is-pinned' : ''}">
      <span class="col-num">${numHtml}</span>
      <a class="col-title" href="notice.html?id=${n.id}">
        ${pinned ? '<span class="badge badge-m">공지</span>' : ''}
        <span class="t">${esc(n.title)}</span>
        ${n.image ? '<span class="sr-only">(그림 있음)</span>' : ''}
        ${isNew(n.date) ? '<span class="new" aria-label="새 글">N</span>' : ''}
      </a>
      <span class="col-date">${fmtDate(n.date)}</span>
    </li>`;

  function draw() {
    const q = state.q.trim().toLowerCase();
    const filtered = q ? list.filter((n) => (n.title + ' ' + plainText(n.body)).toLowerCase().includes(q)) : list;
    const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
    state.page = Math.min(state.page, pages);
    const start = (state.page - 1) * PER_PAGE;
    const slice = filtered.slice(start, start + PER_PAGE);
    const pinned = (!q && state.page === 1) ? list.filter((n) => n.important) : [];

    countEl.textContent = filtered.length;
    const rows = pinned.map((n) => row(n, '<span class="badge">공지</span>', true))
      .concat(slice.map((n, i) => row(n, filtered.length - (start + i), false)));
    listEl.innerHTML = rows.length ? rows.join('') : `<li class="board-empty">${q ? '검색 결과가 없습니다.' : '등록된 공지가 없습니다.'}</li>`;

    if (pages <= 1) { pagerEl.innerHTML = ''; return; }
    let html = `<button type="button" data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''} aria-label="이전 페이지">‹</button>`;
    for (let p = 1; p <= pages; p++) {
      html += `<button type="button" data-page="${p}" class="${p === state.page ? 'is-current' : ''}" ${p === state.page ? 'aria-current="page"' : ''}>${p}</button>`;
    }
    html += `<button type="button" data-page="${state.page + 1}" ${state.page === pages ? 'disabled' : ''} aria-label="다음 페이지">›</button>`;
    pagerEl.innerHTML = html;
  }

  root.querySelector('#notice-search').addEventListener('submit', (e) => {
    e.preventDefault(); state.q = input.value; state.page = 1; draw();
  });
  input.addEventListener('input', () => { state.q = input.value; state.page = 1; draw(); });
  pagerEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-page]');
    if (!b || b.disabled) return;
    state.page = Number(b.dataset.page);
    draw();
    root.scrollIntoView({ block: 'start' });
  });

  draw();
}

/* ===== 공지사항: 글 보기 ===== */
function renderNoticeView(root, list, id) {
  const idx = list.findIndex((n) => n.id === id);
  if (idx < 0) {
    root.innerHTML = `<p class="board-empty">글을 찾을 수 없습니다.</p>
      <div class="view-actions"><a class="btn btn-outline" href="notice.html">목록으로</a></div>`;
    return;
  }
  const n = list[idx];
  const newer = list[idx - 1];
  const older = list[idx + 1];
  const img = imgSrc(n.image);
  document.title = `${n.title} - ${SITE.name}`;

  root.innerHTML = `
    <article class="notice-view">
      <header class="view-head">
        ${n.important ? '<span class="badge">공지</span>' : ''}
        <h2>${esc(n.title)}</h2>
        <p class="view-meta">${esc(SITE.author)} · ${fmtDate(n.date)}</p>
      </header>
      ${img ? `<figure class="notice-figure"><img src="${esc(img)}" alt="${esc(n.title)} 안내 그림"></figure>` : ''}
      <div class="view-body">${renderBody(n.body)}</div>
      <ul class="view-nav">
        <li><span>이전글</span>${older ? `<a href="notice.html?id=${older.id}">${esc(older.title)}</a>` : '<em>이전 글이 없습니다.</em>'}</li>
        <li><span>다음글</span>${newer ? `<a href="notice.html?id=${newer.id}">${esc(newer.title)}</a>` : '<em>다음 글이 없습니다.</em>'}</li>
      </ul>
      <div class="view-actions"><a class="btn btn-outline" href="notice.html">목록으로</a></div>
    </article>`;
}

/* ===== 블로그: 목록 ===== */
function initBlog() {
  const tabsEl = document.getElementById('blog-tabs');
  const gridEl = document.getElementById('post-grid');
  if (!tabsEl || !gridEl) return;

  const form = document.getElementById('blog-search');
  const input = document.getElementById('blog-q');
  const searchBtn = document.getElementById('blog-search-btn');
  const tabs = [BLOG_ALL].concat(BLOG_CATS);
  const state = { cat: BLOG_ALL, q: '' };
  const posts = [...POST_LIST].sort(byNewest);

  tabsEl.innerHTML = tabs.map((c, i) =>
    `<button type="button" class="blog-tab" role="tab" data-cat="${esc(c)}" aria-selected="${i === 0}">${esc(c)}</button>`
  ).join('');

  function draw() {
    const q = state.q.trim().toLowerCase();
    const all = state.cat === BLOG_ALL;
    const items = posts.filter((p) =>
      (all || p.category === state.cat) &&
      (!q || (p.title + ' ' + p.excerpt + ' ' + plainText(p.body)).toLowerCase().includes(q))
    );
    gridEl.innerHTML = items.length ? items.map(postCard).join('') : '<p class="empty">해당하는 글이 없습니다.</p>';
  }

  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest('.blog-tab');
    if (!b) return;
    state.cat = b.dataset.cat;
    tabsEl.querySelectorAll('.blog-tab').forEach((t) => t.setAttribute('aria-selected', String(t === b)));
    draw();
  });

  searchBtn.addEventListener('click', () => {
    const open = !form.classList.contains('is-open');
    form.classList.toggle('is-open', open);
    searchBtn.setAttribute('aria-label', open ? '검색 닫기' : '검색 열기');
    if (open) input.focus();
    else { input.value = ''; state.q = ''; draw(); }
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  input.addEventListener('input', () => { state.q = input.value; draw(); });

  draw();
}

/* ===== 블로그: 글 보기 ===== */
function initPost() {
  const root = document.getElementById('post-root');
  if (!root) return;
  const p = POST_LIST.find((x) => x.id === Number(getParam('id')));
  if (!p) {
    root.innerHTML = `<div class="post-article"><p class="empty">글을 찾을 수 없습니다.</p>
      <div class="view-actions"><a class="btn btn-outline" href="blog.html">블로그로 돌아가기</a></div></div>`;
    return;
  }
  document.title = `${p.title} - ${SITE.name}`;
  const fit = p.fit === 'contain' ? ' fit-contain' : '';
  const img = imgSrc(p.image);
  const others = [...POST_LIST].filter((x) => x.id !== p.id).sort((a, b) =>
    (b.category === p.category) - (a.category === p.category) || byNewest(a, b)
  ).slice(0, 2);

  root.innerHTML = `
    <article class="post-article">
      <a class="back-link" href="blog.html">← 블로그 목록</a>
      <div><span class="chip">${esc(p.category)}</span></div>
      <h1>${esc(p.title)}</h1>
      <p class="post-meta">
        <span class="avatar" aria-hidden="true">GRIT</span>
        <span>${esc(SITE.author)}</span><span class="sep">|</span><span>${fmtDate(p.date)} 게시</span>
      </p>
      ${img ? `<div class="post-hero media${fit}"><img src="${esc(img)}" alt=""></div>` : ''}
      <div class="prose">${renderBody(p.body)}</div>
    </article>
    ${others.length ? `
    <section class="related">
      <h2>다른 글 읽기</h2>
      <div class="post-grid">${others.map(postCard).join('')}</div>
    </section>` : ''}`;
}

/* ===== 예전 커리큘럼 주소 → 시간표&커리큘럼 페이지의 커리큘럼 탭으로 이동 ===== */
function initCurriculum() {
  const alias = typeof CURRICULUM_ALIAS !== 'undefined' ? CURRICULUM_ALIAS : {};
  const raw = location.hash.slice(1);
  const id = alias[raw] || raw;
  location.replace(`schedule.html${id ? `#c-${id}` : '#curriculum'}`);
}

/* ===== 시작 ===== */
document.addEventListener('DOMContentLoaded', async () => {
  const page = document.body.dataset.page;
  if (page === 'curriculum') { resolveReady(); initCurriculum(); return; }
  try {
    renderHeader();
    renderFooter();
    initImageFallback();
    try { await ensureData(page); } catch (e) { /* 아래에서 안내 문구로 처리 */ }
    if (page === 'home' || page === 'schedule') {
      try { await loadWinterCards(); } catch (e) { console.warn('[GRIT] 겨울방학 특강 카드를 불러오지 못했습니다.', e); }
    }
    if (['home', 'notice', 'blog', 'post'].includes(page)) {
      try { await loadBoard(page); } catch (e) { console.warn('[GRIT] 공지·블로그 글을 불러오지 못했습니다.', e); }
    }
    if (page === 'home') initHome();
    if (page === 'schedule') initSchedule();
    if (page === 'notice') initNotice();
    if (page === 'blog') initBlog();
    if (page === 'post') initPost();
  } catch (err) {
    console.error('[GRIT] 화면을 그리는 중 문제가 생겼습니다.', err);
  } finally {
    resolveReady();
  }
});
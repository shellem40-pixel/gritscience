'use strict';
/* =========================================================
   글 본문 꾸밈 규칙 (공지사항 · 블로그 · 글 관리 페이지가 함께 씀)
   ---------------------------------------------------------
   - 빈 줄          → 문단 나누기
   - ## 소제목      → 소제목
   - **글자**       → 굵게
   - [글자](주소)   → 링크
   - ![설명](그림 주소)        → 그림 (한 줄 전체)
   - @youtube(영상아이디)      → 유튜브 영상 (한 줄 전체)
   표시가 없는 예전 글은 그대로 문단으로 보입니다.
   ========================================================= */
(function () {
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  const RE_IMG = /^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;
  const RE_YT = /^@youtube\(([\w-]{6,20})\)\s*$/;
  const RE_H = /^##\s+(.+)$/;
  const SAFE_SRC = /^(assets\/[\w\-./]+|https:\/\/[^\s"'<>()]+|pending:[\w-]+)$/i;
  const SAFE_HREF = /^(https?:\/\/[^\s"'<>]+|tel:[\d+\-]+|mailto:[^\s"'<>]+|[\w\-./]+\.html(\?[\w=&\-]*)?(#[\w-]*)?)$/i;

  function inline(t) {
    let s = esc(t);
    s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (m, txt, url) => {
      const u = url.replace(/&amp;/g, '&');
      if (!SAFE_HREF.test(u)) return m;
      const ext = /^https?:/i.test(u);
      return `<a href="${esc(u)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${txt}</a>`;
    });
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    return s;
  }

  function render(text, opt) {
    opt = opt || {};
    const img = typeof opt.img === 'function' ? opt.img : (p) => p;
    const out = [];
    let para = [];
    const flush = () => {
      if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; }
    };
    String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach((line) => {
      const t = line.trim();
      if (!t) { flush(); return; }
      let m = t.match(RE_IMG);
      if (m) {
        flush();
        const src = m[2];
        if (SAFE_SRC.test(src)) {
          const alt = m[1].trim();
          out.push(`<figure class="rt-figure"><img src="${esc(img(src))}" alt="${esc(alt)}" loading="lazy">${alt ? `<figcaption>${esc(alt)}</figcaption>` : ''}</figure>`);
        }
        return;
      }
      m = t.match(RE_YT);
      if (m) {
        flush();
        out.push(`<div class="rt-video"><iframe src="https://www.youtube-nocookie.com/embed/${m[1]}" title="유튜브 영상" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`);
        return;
      }
      m = t.match(RE_H);
      if (m) {
        flush();
        out.push(`<h3 class="rt-h">${inline(m[1])}</h3>`);
        return;
      }
      para.push(t);
    });
    flush();
    return out.join('');
  }

  /* 꾸밈 표시를 뺀 글자 (요약, 검색용) */
  function plain(text) {
    return String(text || '').split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !RE_IMG.test(l) && !RE_YT.test(l))
      .map((l) => l.replace(/^##\s+/, '').replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, '$1').replace(/\*\*/g, ''))
      .join(' ');
  }

  /* 유튜브 주소 → 영상 아이디 */
  function youtubeId(url) {
    url = String(url || '').trim();
    if (/^[\w-]{11}$/.test(url)) return url;
    const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
    return m ? m[1] : '';
  }

  window.GRIT_RICH = { render, plain, youtubeId, esc };
})();
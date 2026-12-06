'use strict';
/* =========================================================
   온라인 상담 신청 (구글폼) 버튼
   ---------------------------------------------------------
   ■ 구글폼 주소는 아래 CONSULT_URL 한 줄에만 적습니다.
     폼을 바꾸면 이 한 줄만 고치면 모든 버튼이 함께 바뀝니다.
   ■ 이 파일이 넣는 버튼
     - 모든 페이지 위쪽 메뉴: [상담 신청]
     - 모든 페이지 푸터: "온라인 상담 신청" 링크
     - 시간표 페이지 커리큘럼 상세 맨 아래: [이 과정 상담 신청하기]
     - 페이지 안에 data-consult 가 붙은 링크 (홈 타이틀, 상담 문의 카드)
   ■ 버튼을 누르면 구글폼이 새 창으로 열립니다.
   ========================================================= */
(function () {
  var CONSULT_URL = 'https://forms.gle/HgxAQBWNvwpifuR38';
  window.GRIT_CONSULT_URL = CONSULT_URL;

  function setLink(a) {
    a.href = CONSULT_URL;
    a.target = '_blank';
    a.rel = 'noopener';
  }

  function make(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  }

  function apply() {
    /* 1) 페이지 안의 상담 신청 링크 */
    document.querySelectorAll('a[data-consult]').forEach(setLink);

    /* 2) 위쪽 메뉴 */
    var nav = document.querySelector('#site-header .site-nav');
    if (nav && !nav.querySelector('.nav-consult')) {
      var btn = make('a', 'nav-consult', '상담 신청');
      btn.setAttribute('data-consult', '');
      btn.setAttribute('aria-label', '온라인 상담 신청 (새 창)');
      setLink(btn);
      nav.insertBefore(btn, nav.querySelector('.nav-call'));
    }

    /* 3) 푸터 */
    var brand = document.querySelector('#site-footer .footer-brand');
    if (brand && !brand.querySelector('.ft-consult')) {
      var p = make('p', 'ft-consult-row');
      var fa = make('a', 'ft-consult', '온라인 상담 신청 ↗');
      fa.setAttribute('data-consult', '');
      setLink(fa);
      p.appendChild(fa);
      brand.appendChild(p);
    }

    /* 4) 커리큘럼 상세 맨 아래 */
    document.querySelectorAll('article.cs').forEach(function (cs) {
      if (cs.querySelector('.cs-cta')) return;
      var box = make('div', 'cs-cta');
      box.appendChild(make('p', '', '이 과정이 궁금하신가요? 온라인으로 상담을 신청하시면 1~2일 안에 연락드립니다.'));
      var ca = make('a', 'btn btn-primary', '이 과정 상담 신청하기');
      ca.setAttribute('data-consult', '');
      setLink(ca);
      box.appendChild(ca);
      cs.insertBefore(box, cs.querySelector('.cs-back'));
    });
  }

  /* 메뉴·푸터·시간표는 app.js 가 나중에 그리므로, 화면이 바뀔 때마다 다시 확인합니다 (중복으로 넣지 않음) */
  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; apply(); });
  }

  function start() {
    apply();
    if (window.GRIT_READY && window.GRIT_READY.then) window.GRIT_READY.then(schedule);
    if (window.MutationObserver) {
      new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
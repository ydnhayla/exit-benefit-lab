/*!
 * 퇴직·실업급여 계산소 — 화면 동작
 * 서버 요청 없음 · 외부 라이브러리 없음 · 입력값은 브라우저 밖으로 나가지 않습니다.
 */
(function () {
  'use strict';
  var C = window.EBLCalc;
  if (!C) return;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var won = C.won;
  var STORE_KEY = 'ebl.checklist.v1';

  /* ---------- 날짜 기본값 ---------- */
  function todayISO() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  /* ---------- 금액 입력 서식 ---------- */
  function bindMoney(input) {
    if (!input) return;
    input.addEventListener('input', function () {
      var raw = input.value.replace(/[^0-9]/g, '').slice(0, 15);
      input.value = raw ? C.comma(Number(raw)) : '';
      calcAll();
    });
  }

  function moneyVal(id) {
    var el = document.getElementById(id);
    return el ? C.num(el.value) : 0;
  }

  function val(id) {
    var el = document.getElementById(id);
    return el ? el.value : '';
  }

  function checked(id) {
    var el = document.getElementById(id);
    return !!(el && el.checked);
  }

  /* ---------- 토스트 ---------- */
  var toastEl = null, toastTimer = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { toast('복사했습니다.'); })
        .catch(function () { fallbackCopy(text); });
    }
    fallbackCopy(text);
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('복사했습니다.'); }
    catch (e) { toast('복사에 실패했습니다. 직접 선택해 주세요.'); }
    document.body.removeChild(ta);
  }

  /* ---------- 결과 조각 ---------- */
  function kv(rows) {
    return '<dl class="kv">' + rows.map(function (r) {
      return '<div class="kv-row' + (r.minor ? ' minor' : '') + '"><dt>' + r.k + '</dt><dd' +
        (r.em ? ' class="em"' : '') + '>' + r.v + '</dd></div>';
    }).join('') + '</dl>';
  }

  function detailTable(rows) {
    return '<table class="dl"><tbody>' + rows.map(function (r) {
      return '<tr><th scope="row">' + r.k + '</th><td>' + r.v + '</td></tr>';
    }).join('') + '</tbody></table>';
  }

  function big(amount) {
    return C.comma(amount) + '<span class="won-unit">원</span>';
  }

  /* ================= 01 퇴직금 ================= */
  var sevCache = null;

  function renderSeverance() {
    var box = $('#sev-result');
    if (!box) return;
    var r = C.severance({
      start: val('sev-start'),
      end: val('sev-end'),
      gross3: moneyVal('sev-gross3'),
      bonusYear: moneyVal('sev-bonus'),
      leaveYear: moneyVal('sev-leave')
    });

    if (!r.ok) {
      box.innerHTML = '<p class="res-empty">' + r.error + '</p>';
      sevCache = null;
      return;
    }
    if (r.gross3 <= 0) {
      box.innerHTML = '<p class="res-empty">최근 3개월 급여 총액을 입력하면 퇴직금이 계산됩니다.</p>';
      sevCache = null;
      return;
    }

    var tax = C.severanceTax(r.gross, val('sev-start'), val('sev-end'));
    sevCache = { sev: r, tax: tax };

    var tag = r.eligible
      ? '<span class="res-tag green">법정 퇴직금 대상</span>'
      : '<span class="res-tag warn">1년 미만 · 법정 퇴직금 없음</span>';

    var html = '';
    html += '<div class="res-head"><p class="res-label">예상 퇴직금 (세전)</p>' + tag + '</div>';
    html += '<p class="res-big">' + big(r.gross) + '</p>';
    html += '<p class="res-sub">퇴직소득세·지방소득세를 빼면 실수령 약 <b>' + won(tax.net) + '</b></p>';
    html += '<div class="res-divider"></div>';

    html += kv([
      { k: '실수령 추정', v: won(tax.net), em: true },
      { k: '퇴직소득세 + 지방소득세', v: won(tax.totalTax) + (tax.zeroTax ? ' (면세)' : '') },
      { k: '1일 평균임금', v: won(r.avgDaily) },
      { k: '3개월 임금 총액 (상여·연차 반영)', v: won(r.wageTotal) },
      { k: '재직일수 · 근속기간', v: C.comma(r.employedDays) + '일 · ' + r.serviceLabel },
      { k: '평균임금 산정 기간', v: r.periodDays + '일' }
    ]);

    html += '<details class="bd"><summary>평균임금과 세금 계산 과정 보기</summary>' +
      detailTable([
        { k: '최근 3개월 급여', v: won(r.gross3) },
        { k: '연간 상여금 × 3/12', v: won(r.bonusPart) },
        { k: '최근 1년 연차수당 × 3/12', v: won(r.leavePart) },
        { k: '합계 ÷ ' + r.periodDays + '일', v: won(r.avgDaily) },
        { k: '× 30일 × ' + C.comma(r.employedDays) + '/365', v: won(r.gross) },
        { k: '근속연수(퇴직소득세 기준)', v: tax.years + '년' },
        { k: '근속연수공제', v: won(tax.appliedDeduction) },
        { k: '환산급여', v: won(tax.converted) },
        { k: '환산급여공제', v: won(tax.convertedDeduction) },
        { k: '과세표준', v: won(tax.taxBase) },
        { k: '적용 세율', v: (tax.rate * 100).toFixed(0) + '%' },
        { k: '퇴직소득세', v: won(tax.incomeTax) },
        { k: '지방소득세(10%)', v: won(tax.localTax) }
      ]) + '</details>';

    if (!r.eligible) {
      html += '<div class="res-note warn"><strong>1년 미만 근무</strong>입니다. 법정 퇴직금은 계속근로 1년 이상·주 15시간 이상일 때 발생합니다. 위 금액은 참고용이며, 회사 규정에 별도 정산이 있는지 확인해 보세요.</div>';
    } else {
      html += '<div class="res-note">퇴직금은 퇴직일부터 14일 안에 지급하는 것이 원칙입니다(근로기준법 제36조). 퇴직연금(IRP)으로 받으면 세금이 연금 수령 시점까지 미뤄집니다.</div>';
    }

    box.innerHTML = html;
  }

  /* ================= 02 실업급여 ================= */
  function renderJobseeker() {
    var box = $('#job-result');
    if (!box) return;
    var years = C.num(val('job-insured-y'));
    var months = C.num(val('job-insured-m'));
    var insuredMonths = Math.max(0, Math.round(years * 12 + months));

    var r = C.jobseeker({
      end: val('job-end'),
      gross3: moneyVal('job-gross3'),
      hours: C.num(val('job-hours')) || 8,
      age: C.num(val('job-age')),
      insuredMonths: insuredMonths,
      disabled: checked('job-disabled')
    });

    if (!r.ok) {
      box.innerHTML = '<p class="res-empty">' + r.error + '</p>';
      return;
    }
    if (r.gross3 <= 0) {
      box.innerHTML = '<p class="res-empty">최근 3개월 급여 총액을 입력하면 예상 수령액이 계산됩니다.</p>';
      return;
    }

    var tagText = { '60%': '평균임금의 60%', '상한액': '상한액 적용', '하한액': '하한액 적용' }[r.bound] || r.bound;
    var tagCls = r.bound === '상한액' ? 'warn' : (r.bound === '하한액' ? 'green' : '');

    var html = '';
    html += '<div class="res-head"><p class="res-label">1일 구직급여액</p><span class="res-tag ' + tagCls + '">' + tagText + '</span></div>';
    html += '<p class="res-big">' + big(r.daily) + '</p>';
    html += '<p class="res-sub">' + C.comma(r.days) + '일 수령 기준 총 <b>' + won(r.total) + '</b> · 월 환산 약 ' + won(r.monthly) + '</p>';
    html += '<div class="res-divider"></div>';

    html += kv([
      { k: '총 예상 수령액', v: won(r.total), em: true },
      { k: '소정급여일수', v: C.comma(r.days) + '일' },
      { k: '월 환산액 (30일 기준)', v: won(r.monthly) },
      { k: '급여기초임금일액(평균임금)', v: won(r.baseDaily) },
      { k: '평균임금의 60%', v: won(r.sixty) },
      { k: r.rule.year + '년 1일 하한액', v: won(r.floorDaily) + (r.hours < 8 ? ' (' + r.hours + '시간 기준)' : '') },
      { k: r.rule.year + '년 1일 상한액', v: won(r.capDaily) + (r.hours < 8 ? ' (' + r.hours + '시간 기준)' : '') },
      { k: '적용 기준', v: r.rule.year + '년 · ' + tagText },
      { k: '가입기간 · 나이', v: r.insuredLabel + ' · 만 ' + r.age + '세' }
    ]);

    html += '<details class="bd"><summary>계산 과정과 수급 조건 보기</summary>' +
      detailTable([
        { k: '최근 3개월 급여', v: won(r.gross3) },
        { k: '3개월 총일수', v: r.periodDays + '일' },
        { k: '급여기초임금일액 (상한 ' + won(r.rule.capBase) + ' 적용)', v: won(r.cappedBase) },
        { k: '× 60%', v: won(r.sixty) },
        { k: '하한액(최저임금 ' + C.comma(r.rule.minWage) + '원 × 80% × ' + r.hours + '시간)', v: won(r.floorDaily) },
        { k: '상한액 (8시간 기준 ' + won(r.rule.capDaily) + ')', v: won(r.capDaily) },
        { k: '→ 1일 구직급여액', v: won(r.daily) },
        { k: '× 소정급여일수', v: C.comma(r.days) + '일 = ' + won(r.total) }
      ]) + '</details>';

    if (!checked('job-180')) {
      html += '<div class="res-note warn"><strong>피보험 단위기간 180일 미만</strong>으로 표시되어 있습니다. 이직 전 18개월 중 피보험 단위기간이 180일 이상이어야 구직급여를 받을 수 있습니다.</div>';
    } else if (r.rule.year !== C.parseDate(val('job-end')).getUTCFullYear()) {
      html += '<div class="res-note warn">입력한 이직일의 연도 기준값이 없어 <b>' + r.rule.year + '년 기준</b>으로 계산했습니다. 실제 금액은 관할 고용센터에 확인하세요.</div>';
    } else {
      html += '<div class="res-note">수급기간은 이직일 다음 날부터 <b>12개월</b>이고, 수급자격 인정 후 <b>7일</b>은 대기기간으로 지급되지 않습니다. 워크넷 구직등록 후 고용센터에 신청하세요.</div>';
    }

    box.innerHTML = html;
  }

  /* ================= 03 연차수당 ================= */
  function renderLeave() {
    var box = $('#leave-result');
    if (!box) return;
    var r = C.annualLeave({
      start: val('leave-start'),
      asOf: val('leave-asof'),
      used: C.num(val('leave-used')),
      dailyWage: moneyVal('leave-wage')
    });

    if (!r.ok) {
      box.innerHTML = '<p class="res-empty">' + r.error + '</p>';
      return;
    }

    var html = '';
    html += '<div class="res-head"><p class="res-label">미사용 연차수당</p><span class="res-tag green">' + r.remain + '일 남음</span></div>';
    html += '<p class="res-big">' + big(r.allowance) + '</p>';
    html += '<p class="res-sub">1일 통상임금 ' + won(r.dailyWage) + ' × 미사용 ' + r.remain + '일</p>';
    html += '<div class="res-divider"></div>';

    html += kv([
      { k: '발생 연차', v: r.accrued + '일' },
      { k: '사용한 연차', v: r.used + '일' },
      { k: '미사용 연차', v: r.remain + '일', em: true },
      { k: '1일 통상임금', v: won(r.dailyWage) },
      { k: '근속기간 (기준일)', v: r.label }
    ]);

    html += '<div class="res-note">퇴직 시 지급하는 연차수당은 <b>근로소득</b>으로 과세됩니다(퇴직소득 아님). 청구권 소멸시효는 3년이므로 지급되지 않았다면 퇴직 후에도 청구할 수 있습니다.</div>';
    html += '<details class="bd"><summary>연차 발생일수 기준 보기</summary>' +
      detailTable([
        { k: '입사 1년 미만', v: '1개월 개근 시 1일 (최대 11일)' },
        { k: '1년 이상', v: '15일' },
        { k: '3년 이상', v: '최초 1년 초과 매 2년마다 1일 가산 (최대 25일)' },
        { k: '이 계산의 발생 연차', v: r.accrued + '일' }
      ]) + '</details>';

    box.innerHTML = html;
  }

  /* ================= 탭 ================= */
  function activate(name) {
    var tabs = $$('.tab');
    if (!tabs.length) return;
    var found = false;
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-panel') === name;
      if (on) found = true;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      var p = document.getElementById('panel-' + t.getAttribute('data-panel'));
      if (p) {
        p.hidden = !on;
        p.classList.toggle('is-active', on);
      }
    });
    if (!found) return;
    if (history.replaceState) history.replaceState(null, '', '#' + name);
  }

  function initTabs() {
    var tabs = $$('.tab');
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () {
        activate(t.getAttribute('data-panel'));
      });
      t.addEventListener('keydown', function (e) {
        var dir = e.key === 'ArrowRight' ? 1 : (e.key === 'ArrowLeft' ? -1 : 0);
        if (!dir) return;
        e.preventDefault();
        var next = tabs[(i + dir + tabs.length) % tabs.length];
        next.focus();
        activate(next.getAttribute('data-panel'));
      });
    });
  }

  /* ================= 공유 링크 ================= */
  var FIELDS = {
    sev: ['sev-start', 'sev-end', 'sev-gross3', 'sev-bonus', 'sev-leave'],
    job: ['job-end', 'job-age', 'job-gross3', 'job-insured-y', 'job-insured-m', 'job-hours'],
    leave: ['leave-start', 'leave-asof', 'leave-used', 'leave-wage']
  };

  function buildShare(tab) {
    var q = new URLSearchParams();
    (FIELDS[tab] || []).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) q.set(id, el.type === 'text' ? String(C.num(el.value)) : el.value);
    });
    if (tab === 'job') {
      q.set('job-disabled', checked('job-disabled') ? '1' : '0');
      q.set('job-180', checked('job-180') ? '1' : '0');
    }
    return location.origin + location.pathname + '#' + tab + '?' + q.toString();
  }

  function readShare() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    var parts = h.split('?');
    var tab = parts[0];
    if (!FIELDS[tab] || !parts[1]) { if (FIELDS[tab]) activate(tab); return; }
    var q = new URLSearchParams(parts[1]);
    var count = 0;
    (FIELDS[tab] || []).forEach(function (id) {
      var v = q.get(id);
      if (v === null) return;
      var el = document.getElementById(id);
      if (!el) return;
      if (el.classList.contains('money')) el.value = C.comma(C.num(v));
      else el.value = v;
      count++;
    });
    if (tab === 'job') {
      var d = q.get('job-disabled'), b = q.get('job-180');
      if (d !== null) $('#job-disabled').checked = d === '1';
      if (b !== null) $('#job-180').checked = b === '1';
    }
    if (count) {
      activate(tab);
      calcAll();
      toast('공유된 입력값을 불러왔습니다.');
    }
  }

  /* ================= 계산 실행 ================= */
  function calcAll() {
    renderSeverance();
    renderJobseeker();
    renderLeave();
  }

  /* ================= 복사용 요약 ================= */
  function summarySev() {
    if (!sevCache) return null;
    var s = sevCache.sev, t = sevCache.tax;
    return [
      '[퇴직금 계산]',
      '재직: ' + s.serviceLabel + ' (' + C.comma(s.employedDays) + '일)',
      '1일 평균임금: ' + won(s.avgDaily),
      '퇴직금(세전): ' + won(s.gross),
      '퇴직소득세+지방소득세: ' + won(t.totalTax),
      '실수령 추정: ' + won(t.net),
      '※ 공개 법령 기준 모의 계산, 실제 금액은 회사 정산 기준'
    ].join('\n');
  }

  function summaryJob() {
    var end = val('job-end');
    var insured = Math.round(C.num(val('job-insured-y')) * 12 + C.num(val('job-insured-m')));
    var r = C.jobseeker({
      end: end, gross3: moneyVal('job-gross3'), hours: C.num(val('job-hours')) || 8,
      age: C.num(val('job-age')), insuredMonths: insured, disabled: checked('job-disabled')
    });
    if (!r.ok || r.gross3 <= 0) return null;
    return [
      '[실업급여 예상액]',
      '이직일: ' + end + ' (' + r.rule.year + '년 기준)',
      '1일 구직급여액: ' + won(r.daily) + ' (' + r.bound + ')',
      '소정급여일수: ' + r.days + '일',
      '총 예상 수령액: ' + won(r.total),
      '월 환산: ' + won(r.monthly),
      '※ 모의 계산, 실제 금액은 고용센터 결정 기준'
    ].join('\n');
  }

  function summaryLeave() {
    var r = C.annualLeave({
      start: val('leave-start'), asOf: val('leave-asof'),
      used: C.num(val('leave-used')), dailyWage: moneyVal('leave-wage')
    });
    if (!r.ok) return null;
    return [
      '[미사용 연차수당]',
      '근속: ' + r.label,
      '발생 ' + r.accrued + '일 · 사용 ' + r.used + '일 · 미사용 ' + r.remain + '일',
      '1일 통상임금: ' + won(r.dailyWage),
      '연차수당: ' + won(r.allowance),
      '※ 근로소득으로 과세, 소멸시효 3년'
    ].join('\n');
  }

  /* ================= 체크리스트 ================= */
  function loadStore() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function saveStore(o) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(o)); } catch (e) { /* 저장 불가 시 무시 */ }
  }

  function initChecklist() {
    var items = $$('.cl-item input[type="checkbox"]');
    if (!items.length) return;
    var state = loadStore();
    items.forEach(function (el) {
      var id = el.getAttribute('data-id');
      if (state[id]) el.checked = true;
      el.addEventListener('change', function () {
        if (el.checked) state[id] = 1; else delete state[id];
        saveStore(state);
        paintProgress();
      });
    });

    function paintProgress() {
      var done = items.filter(function (i) { return i.checked; }).length;
      var pct = items.length ? Math.round(done / items.length * 100) : 0;
      var bar = $('.cl-progress span');
      var count = $('.cl-count');
      if (bar) bar.style.width = pct + '%';
      if (count) count.textContent = done + ' / ' + items.length + ' 완료';
    }
    paintProgress();

    var reset = $('#cl-reset');
    if (reset) reset.addEventListener('click', function () {
      items.forEach(function (i) { i.checked = false; });
      state = {};
      saveStore(state);
      paintProgress();
      toast('체크리스트를 초기화했습니다.');
    });

    var print = $('#cl-print');
    if (print) print.addEventListener('click', function () { window.print(); });
  }

  /* ================= 시작 ================= */
  function init() {
    var t = todayISO();
    ['sev-end', 'job-end', 'leave-asof'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && !el.value) el.value = t;
    });

    ['sev-gross3', 'sev-bonus', 'sev-leave', 'job-gross3', 'leave-wage'].forEach(function (id) {
      var el = document.getElementById(id);
      bindMoney(el);
      if (el && el.value && !/,/.test(el.value) && el.value.trim() !== '') {
        el.value = C.comma(C.num(el.value));
      }
    });

    ['sev-start', 'sev-end', 'job-end', 'job-age', 'job-gross3', 'job-hours',
      'job-insured-y', 'job-insured-m', 'leave-start', 'leave-asof', 'leave-used', 'leave-wage'
    ].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('change', calcAll);
      if (el && el.type === 'number') el.addEventListener('input', calcAll);
    });

    ['job-disabled', 'job-180'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('change', calcAll);
    });

    initTabs();
    readShare();
    calcAll();

    // 같은 탭에서 공유 링크의 주소만 바뀌는 경우에도 입력값을 불러옵니다.
    window.addEventListener('hashchange', function () {
      if (location.hash.indexOf('?') > 0) readShare();
    });

    var map = [
      ['sev-copy', function () { var s = summarySev(); s ? copyText(s) : toast('먼저 금액을 입력해 주세요.'); }],
      ['job-copy', function () { var s = summaryJob(); s ? copyText(s) : toast('먼저 금액을 입력해 주세요.'); }],
      ['leave-copy', function () { var s = summaryLeave(); s ? copyText(s) : toast('먼저 통상임금을 입력해 주세요.'); }],
      ['sev-share', function () { copyText(buildShare('sev')); }],
      ['job-share', function () { copyText(buildShare('job')); }],
      ['leave-share', function () { copyText(buildShare('leave')); }],
      ['sev-reset', function () {
        $('#sev-start').value = '2021-03-02';
        $('#sev-end').value = t;
        $('#sev-gross3').value = '15,000,000';
        $('#sev-bonus').value = '0';
        $('#sev-leave').value = '0';
        calcAll(); toast('퇴직금 입력값을 초기화했습니다.');
      }],
      ['job-reset', function () {
        $('#job-end').value = t;
        $('#job-age').value = '40';
        $('#job-gross3').value = '9,000,000';
        $('#job-insured-y').value = '4';
        $('#job-insured-m').value = '0';
        $('#job-hours').value = '8';
        $('#job-disabled').checked = false;
        $('#job-180').checked = true;
        calcAll(); toast('실업급여 입력값을 초기화했습니다.');
      }],
      ['leave-reset', function () {
        $('#leave-start').value = '2021-03-02';
        $('#leave-asof').value = t;
        $('#leave-used').value = '8';
        $('#leave-wage').value = '160,000';
        calcAll(); toast('연차수당 입력값을 초기화했습니다.');
      }]
    ];
    map.forEach(function (m) {
      var el = document.getElementById(m[0]);
      if (el) el.addEventListener('click', m[1]);
    });

    initChecklist();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

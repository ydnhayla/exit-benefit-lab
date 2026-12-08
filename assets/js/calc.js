/*!
 * 퇴직·실업급여 계산소 — 계산 엔진
 * 모든 계산은 브라우저 안에서만 실행됩니다. 서버 전송·저장 없음.
 * 기준: 근로기준법(퇴직금·연차), 고용보험법(구직급여), 소득세법(퇴직소득세)
 * 직접 작성한 코드이며 외부 라이브러리를 사용하지 않습니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.EBLCalc = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- 연도별 제도 값 ---------- */
  var RULES = {
    2025: {
      year: 2025,
      minWage: 10030,      // 2025년 최저임금 시간급
      capBase: 110000,     // 급여기초임금일액 상한
      capDaily: 66000,     // 구직급여일액 상한
      floorDaily: 64192,   // 8시간 기준 하한 = 10,030 × 8 × 80%
      note: '2025년 12월 31일 이전 이직자에게 적용됩니다.'
    },
    2026: {
      year: 2026,
      minWage: 10320,      // 2026년 최저임금 시간급
      capBase: 113500,     // 급여기초임금일액 상한(2026.1.1 시행)
      capDaily: 68100,     // 113,500 × 60%
      floorDaily: 66048,   // 10,320 × 8 × 80%
      note: '2026년 1월 1일 이후 이직자에게 적용됩니다.'
    }
  };

  /* ---------- 날짜 유틸 (UTC 기준, 시간대 영향 없음) ---------- */
  function parseDate(v) {
    if (v instanceof Date) return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()));
    if (typeof v !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
    if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return d;
  }

  function daysBetween(a, b) {
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function addMonths(d, n) {
    var y = d.getUTCFullYear();
    var m = d.getUTCMonth() + n;
    var day = d.getUTCDate();
    var target = new Date(Date.UTC(y, m, 1));
    var lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(day, lastDay)));
  }

  /** 두 날짜 사이의 만 년/월/일 */
  function diffYMD(start, end) {
    var ay = start.getUTCFullYear(), am = start.getUTCMonth(), ad = start.getUTCDate();
    var by = end.getUTCFullYear(), bm = end.getUTCMonth(), bd = end.getUTCDate();
    var months = (by - ay) * 12 + (bm - am);
    if (bd < ad) months -= 1;
    if (months < 0) return { years: 0, months: 0, days: 0, totalMonths: 0 };
    var anchor = addMonths(start, months);
    var days = daysBetween(anchor, end);
    return {
      years: Math.floor(months / 12),
      months: months % 12,
      days: days,
      totalMonths: months
    };
  }

  /** 퇴직 전 3개월의 총일수 (퇴직일 3개월 전 ~ 퇴직일 전날) */
  function threeMonthDays(endDate) {
    var from = addMonths(endDate, -3);
    return daysBetween(from, endDate);
  }

  /* ---------- 퇴직금 ---------- */
  /**
   * @param {object} o
   *  start 입사일(YYYY-MM-DD), end 퇴사일, gross3 최근 3개월 임금 총액,
   *  bonusYear 연간 상여금 총액, leaveYear 최근 1년 연차수당 총액
   */
  function severance(o) {
    var start = parseDate(o.start), end = parseDate(o.end);
    if (!start || !end) return { ok: false, error: '입사일과 퇴사일을 정확히 입력해 주세요.' };
    if (end <= start) return { ok: false, error: '퇴사일이 입사일보다 빠릅니다.' };

    var gross3 = num(o.gross3);
    var bonusYear = num(o.bonusYear);
    var leaveYear = num(o.leaveYear);

    var employedDays = daysBetween(start, end);
    var periodDays = threeMonthDays(end);
    var bonusPart = bonusYear * 3 / 12;
    var leavePart = leaveYear * 3 / 12;
    var wageTotal = gross3 + bonusPart + leavePart;
    var avgDaily = periodDays > 0 ? wageTotal / periodDays : 0;
    var gross = avgDaily * 30 * employedDays / 365;
    var service = diffYMD(start, end);

    return {
      ok: true,
      employedDays: employedDays,
      periodDays: periodDays,
      gross3: gross3,
      bonusPart: bonusPart,
      leavePart: leavePart,
      wageTotal: wageTotal,
      avgDaily: avgDaily,
      monthlyAvg: avgDaily * 30,
      gross: gross,
      serviceYears: service.years,
      serviceMonths: service.months,
      serviceLabel: service.years + '년 ' + service.months + '개월',
      eligible: employedDays >= 365
    };
  }

  /* ---------- 퇴직소득세 ---------- */
  function serviceYearsForTax(start, end) {
    // 총근속월수 기준. 1개월 미만 일수는 1개월, 1년 미만 월수는 1년으로 본다(소득세법).
    var d = diffYMD(start, end);
    var months = d.totalMonths;
    if (d.days > 0) months += 1;
    if (months < 1) months = 1;
    return Math.max(1, Math.ceil(months / 12));
  }

  function serviceDeduction(years) {
    if (years <= 5) return 1000000 * years;
    if (years <= 10) return 5000000 + 2000000 * (years - 5);
    if (years <= 20) return 15000000 + 2500000 * (years - 10);
    return 40000000 + 3000000 * (years - 20);
  }

  function convertedDeduction(converted) {
    if (converted <= 8000000) return converted;
    if (converted <= 70000000) return 8000000 + (converted - 8000000) * 0.6;
    if (converted <= 100000000) return 45200000 + (converted - 70000000) * 0.55;
    if (converted <= 300000000) return 61700000 + (converted - 100000000) * 0.45;
    return 151700000 + (converted - 300000000) * 0.35;
  }

  var TAX_BRACKETS = [
    { limit: 14000000, rate: 0.06, prog: 0 },
    { limit: 50000000, rate: 0.15, prog: 1260000 },
    { limit: 88000000, rate: 0.24, prog: 5760000 },
    { limit: 150000000, rate: 0.35, prog: 15440000 },
    { limit: 300000000, rate: 0.38, prog: 19940000 },
    { limit: 500000000, rate: 0.40, prog: 25940000 },
    { limit: 1000000000, rate: 0.42, prog: 35940000 },
    { limit: Infinity, rate: 0.45, prog: 65940000 }
  ];

  function baseRateTax(base) {
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (base <= TAX_BRACKETS[i].limit) {
        return {
          rate: TAX_BRACKETS[i].rate,
          progressive: TAX_BRACKETS[i].prog,
          tax: Math.max(0, base * TAX_BRACKETS[i].rate - TAX_BRACKETS[i].prog)
        };
      }
    }
    return { rate: 0.45, progressive: 65940000, tax: 0 };
  }

  function floor10(v) { return Math.floor(v / 10) * 10; }

  /**
   * 퇴직소득세 간이 계산
   * @param {number} gross 퇴직금(과세대상 퇴직소득)
   * @param {string} start 입사일, end 퇴사일
   */
  function severanceTax(gross, start, end) {
    var s = parseDate(start), e = parseDate(end);
    if (!s || !e || e <= s) return { ok: false, error: '근속기간을 확인해 주세요.' };
    gross = Math.max(0, num(gross));
    var years = serviceYearsForTax(s, e);
    var deduction = serviceDeduction(years);
    var appliedDeduction = Math.min(gross, deduction);
    var base = gross - appliedDeduction;
    var converted = years > 0 ? Math.floor(base * 12 / years) : 0;
    var cDeduction = convertedDeduction(converted);
    var taxBase = Math.max(0, converted - cDeduction);
    var rb = baseRateTax(taxBase);
    var convertedTax = Math.floor(rb.tax);
    var incomeTax = floor10(Math.floor(convertedTax / 12 * years));
    var localTax = floor10(Math.floor(incomeTax * 0.1));
    var totalTax = incomeTax + localTax;

    return {
      ok: true,
      years: years,
      gross: gross,
      deduction: deduction,
      appliedDeduction: appliedDeduction,
      base: base,
      converted: converted,
      convertedDeduction: cDeduction,
      taxBase: taxBase,
      rate: rb.rate,
      convertedTax: convertedTax,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: totalTax,
      net: gross - totalTax,
      effectiveRate: gross > 0 ? totalTax / gross : 0,
      zeroTax: totalTax === 0
    };
  }

  /* ---------- 실업급여(구직급여) ---------- */
  function ruleFor(endDate) {
    var y = endDate.getUTCFullYear();
    if (RULES[y]) return RULES[y];
    // 2025 이전은 2025, 2026 이후는 2026 기준으로 안내
    return y < 2025 ? RULES[2025] : RULES[2026];
  }

  /** 소정급여일수 (고용보험법 별표1) */
  function benefitDays(insuredMonths, age, disabled) {
    var older = age >= 50 || !!disabled;
    if (insuredMonths < 12) return 120;
    if (insuredMonths < 36) return older ? 180 : 150;
    if (insuredMonths < 60) return older ? 210 : 180;
    if (insuredMonths < 120) return older ? 240 : 210;
    return older ? 270 : 240;
  }

  /**
   * @param {object} o end 이직일, gross3 최근 3개월 임금 총액, hours 1일 소정근로시간,
   *  age 만 나이, insuredMonths 고용보험 가입기간(개월), disabled 장애인 여부
   */
  function jobseeker(o) {
    var end = parseDate(o.end);
    if (!end) return { ok: false, error: '이직일을 입력해 주세요.' };
    var rule = ruleFor(end);
    var hours = Math.min(8, Math.max(1, num(o.hours) || 8));
    var gross3 = Math.max(0, num(o.gross3));
    var age = Math.max(15, Math.min(99, num(o.age) || 40));
    var insuredMonths = Math.max(0, Math.floor(num(o.insuredMonths)));

    var periodDays = threeMonthDays(end);
    var baseDaily = periodDays > 0 ? gross3 / periodDays : 0;
    var cappedBase = Math.min(baseDaily, rule.capBase);
    var sixty = cappedBase * 0.6;
    var floorDaily = rule.minWage * 0.8 * hours;
    var capDaily = rule.capDaily * hours / 8;
    var raw = Math.max(sixty, floorDaily);
    var daily = Math.floor(Math.min(raw, capDaily));

    var bound = '60%';
    if (raw >= capDaily) bound = '상한액';
    else if (sixty <= floorDaily) bound = '하한액';

    var days = benefitDays(insuredMonths, age, o.disabled);
    var total = daily * days;

    return {
      ok: true,
      rule: rule,
      periodDays: periodDays,
      gross3: gross3,
      baseDaily: baseDaily,
      cappedBase: cappedBase,
      sixty: sixty,
      floorDaily: floorDaily,
      capDaily: capDaily,
      daily: daily,
      bound: bound,
      days: days,
      total: total,
      monthly: daily * 30,
      age: age,
      older: age >= 50 || !!o.disabled,
      hours: hours,
      insuredMonths: insuredMonths,
      insuredLabel: Math.floor(insuredMonths / 12) + '년 ' + (insuredMonths % 12) + '개월'
    };
  }

  /* ---------- 연차수당 ---------- */
  function annualLeave(o) {
    var start = parseDate(o.start), asOf = parseDate(o.asOf);
    if (!start || !asOf) return { ok: false, error: '입사일과 기준일을 확인해 주세요.' };
    if (asOf <= start) return { ok: false, error: '기준일이 입사일보다 빠릅니다.' };
    var d = diffYMD(start, asOf);
    var months = d.totalMonths;
    var accrued;
    if (months < 12) {
      // 1개월 개근 시 1일, 최대 11일
      accrued = Math.min(11, months);
    } else {
      var years = Math.floor(months / 12);
      accrued = Math.min(25, 15 + Math.floor((years - 1) / 2));
    }
    var used = Math.max(0, num(o.used));
    var remain = Math.max(0, accrued - used);
    var wage = Math.max(0, num(o.dailyWage));
    return {
      ok: true,
      years: d.years,
      months: d.months,
      totalMonths: months,
      accrued: accrued,
      used: used,
      remain: remain,
      dailyWage: wage,
      allowance: remain * wage,
      label: d.years + '년 ' + d.months + '개월'
    };
  }

  /* ---------- 공용 ---------- */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var n = parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function comma(n) {
    var neg = n < 0;
    var s = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return neg ? '-' + s : s;
  }

  function won(v, withUnit) {
    var s = comma(num(v));
    return withUnit === false ? s : s + '원';
  }

  /** 만 원 단위 요약 (보고용) */
  function manwon(v) {
    return comma(num(v) / 10000) + '만원';
  }

  return {
    RULES: RULES,
    parseDate: parseDate,
    daysBetween: daysBetween,
    addMonths: addMonths,
    diffYMD: diffYMD,
    threeMonthDays: threeMonthDays,
    severance: severance,
    severanceTax: severanceTax,
    serviceYearsForTax: serviceYearsForTax,
    serviceDeduction: serviceDeduction,
    convertedDeduction: convertedDeduction,
    benefitDays: benefitDays,
    jobseeker: jobseeker,
    annualLeave: annualLeave,
    num: num,
    comma: comma,
    won: won,
    manwon: manwon
  };
});

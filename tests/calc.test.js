/* 자동 테스트: node tests/calc.test.js */
'use strict';
var assert = require('assert');
var C = require('../assets/js/calc.js');
var pass = 0, fail = 0;

function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}
function eq(a, b, msg) {
  assert.strictEqual(a, b, (msg || '') + ' 기대값 ' + b + ' / 실제 ' + a);
}
function near(a, b, tol, msg) {
  assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' 기대값 ' + b + '±' + tol + ' / 실제 ' + a);
}

console.log('\n[1] 날짜 계산');
t('3개월 총일수 2026-12-08 → 91일', function () {
  eq(C.threeMonthDays(C.parseDate('2026-12-08')), 91);
});
t('3개월 총일수 2026-03-31 → 90일', function () {
  eq(C.threeMonthDays(C.parseDate('2026-03-31')), 90);
});
t('3개월 총일수 2025-03-01 → 90일', function () {
  eq(C.threeMonthDays(C.parseDate('2025-03-01')), 90);
});
t('말일 보정: 2026-05-31 -3개월 = 2026-02-28', function () {
  eq(C.addMonths(C.parseDate('2026-05-31'), -3).toISOString().slice(0, 10), '2026-02-28');
});
t('근속기간 2021-03-02 ~ 2026-12-08 = 5년 9개월', function () {
  var d = C.diffYMD(C.parseDate('2021-03-02'), C.parseDate('2026-12-08'));
  eq(d.years, 5); eq(d.months, 9); eq(d.totalMonths, 69);
});

console.log('\n[2] 퇴직금');
var sev = C.severance({ start: '2021-03-02', end: '2026-12-08', gross3: 15000000, bonusYear: 5000000, leaveYear: 1200000 });
t('재직일수 2,107일', function () { eq(sev.employedDays, 2107); });
t('3개월 총일수 91일', function () { eq(sev.periodDays, 91); });
t('상여·연차 3/12 반영 = 1,550,000', function () { eq(sev.bonusPart + sev.leavePart, 1550000); });
t('1일 평균임금 = 181,868.13', function () { near(sev.avgDaily, 16550000 / 91, 0.01); });
t('퇴직금 = 평균임금 × 30 × 2107/365', function () {
  near(sev.gross, (16550000 / 91) * 30 * 2107 / 365, 1);
});
t('1년 미만은 법정 퇴직금 대상 아님 표시', function () {
  var s = C.severance({ start: '2026-01-02', end: '2026-12-08', gross3: 6000000 });
  eq(s.eligible, false);
});
t('퇴사일이 입사일보다 빠르면 오류', function () {
  var s = C.severance({ start: '2026-05-01', end: '2026-01-01' });
  eq(s.ok, false);
});

console.log('\n[3] 퇴직소득세');
t('국세청 예시: 20년 근속, 퇴직금 1억 → 소득세 1,120,000원', function () {
  var x = C.severanceTax(100000000, '2004-01-01', '2023-12-31');
  eq(x.years, 20);
  eq(x.deduction, 40000000);
  eq(x.converted, 36000000);
  eq(x.convertedDeduction, 24800000);
  eq(x.taxBase, 11200000);
  eq(x.incomeTax, 1120000);
  eq(x.localTax, 112000);
  eq(x.totalTax, 1232000);
  eq(x.net, 98768000);
});
t('근속연수공제보다 퇴직금이 적으면 세금 0', function () {
  var x = C.severanceTax(5000000, '2021-01-01', '2026-01-01');
  eq(x.incomeTax, 0); eq(x.zeroTax, true);
});
t('근속 5년, 퇴직금 2,000만원 → 280,000원', function () {
  var x = C.severanceTax(20000000, '2021-01-01', '2026-01-01');
  eq(x.converted, 36000000);
  eq(x.taxBase, 11200000);
  eq(x.incomeTax, 280000);
  eq(x.totalTax, 308000);
});
t('근속연수공제 표 (5년/10년/20년/25년)', function () {
  eq(C.serviceDeduction(5), 5000000);
  eq(C.serviceDeduction(10), 15000000);
  eq(C.serviceDeduction(20), 40000000);
  eq(C.serviceDeduction(25), 55000000);
});
t('근속연수 올림: 5년 9개월 → 6년', function () {
  eq(C.serviceYearsForTax(C.parseDate('2021-03-02'), C.parseDate('2026-12-08')), 6);
});
t('퇴직금이 클수록 세금도 커진다', function () {
  var a = C.severanceTax(50000000, '2016-01-01', '2026-01-01');
  var b = C.severanceTax(150000000, '2016-01-01', '2026-01-01');
  assert.ok(b.totalTax > a.totalTax);
});
t('퇴직금 0원이면 세금 0원', function () {
  var x = C.severanceTax(0, '2020-01-01', '2026-01-01');
  eq(x.totalTax, 0); eq(x.net, 0);
});

console.log('\n[4] 실업급여');
var js1 = C.jobseeker({ end: '2026-06-30', gross3: 9000000, hours: 8, age: 45, insuredMonths: 48 });
t('기초일액 = 9,000,000 / 92일 = 97,826', function () { eq(js1.periodDays, 92); near(js1.baseDaily, 9000000 / 92, 0.01); });
t('2026년 하한액 66,048원 적용', function () { eq(js1.daily, 66048); eq(js1.bound, '하한액'); });
t('가입 4년·50세 미만 → 180일', function () { eq(js1.days, 180); });
t('총액 = 66,048 × 180', function () { eq(js1.total, 66048 * 180); });
t('월 환산 = 66,048 × 30', function () { eq(js1.monthly, 66048 * 30); });

var js2 = C.jobseeker({ end: '2026-06-30', gross3: 30000000, hours: 8, age: 52, insuredMonths: 130 });
t('고임금 → 상한액 68,100원', function () { eq(js2.daily, 68100); eq(js2.bound, '상한액'); });
t('가입 10년 이상·50세 이상 → 270일', function () { eq(js2.days, 270); });
t('총액 = 68,100 × 270 = 18,387,000', function () { eq(js2.total, 18387000); });

var js3 = C.jobseeker({ end: '2025-06-30', gross3: 9000000, hours: 8, age: 45, insuredMonths: 48 });
t('2025년 이직자 하한액 64,192원', function () { eq(js3.daily, 64192); });
t('2025년 총액 = 64,192 × 180', function () { eq(js3.total, 64192 * 180); });

var js4 = C.jobseeker({ end: '2026-06-30', gross3: 4500000, hours: 4, age: 45, insuredMonths: 48 });
t('단시간(4시간) 하한액 = 66,048 × 4/8 = 33,024', function () { eq(js4.daily, 33024); });

var js5 = C.jobseeker({ end: '2026-06-30', gross3: 30000000, hours: 4, age: 45, insuredMonths: 24 });
t('단시간 상한액 = 68,100 × 4/8 = 34,050', function () { eq(js5.daily, 34050); });
t('가입 2년·50세 미만 → 150일', function () { eq(js5.days, 150); });

var js6 = C.jobseeker({ end: '2026-06-30', gross3: 10200000, hours: 8, age: 40, insuredMonths: 12 });
t('60%가 그대로 적용되는 구간 (기초일액 110,869 → 66,521)', function () {
  eq(js6.daily, 66521); eq(js6.bound, '60%');
});
t('가입 1년 미만(11개월) → 120일', function () {
  eq(C.jobseeker({ end: '2026-06-30', gross3: 9000000, hours: 8, age: 40, insuredMonths: 11 }).days, 120);
});
t('가입 12개월 → 150일', function () { eq(js6.days, 150); });

t('소정급여일수 표 전체', function () {
  eq(C.benefitDays(6, 30, false), 120);
  eq(C.benefitDays(6, 55, false), 120);
  eq(C.benefitDays(24, 30, false), 150);
  eq(C.benefitDays(24, 55, false), 180);
  eq(C.benefitDays(48, 30, false), 180);
  eq(C.benefitDays(48, 55, false), 210);
  eq(C.benefitDays(100, 30, false), 210);
  eq(C.benefitDays(100, 55, false), 240);
  eq(C.benefitDays(121, 30, false), 240);
  eq(C.benefitDays(121, 55, false), 270);
  eq(C.benefitDays(121, 30, true), 270);
});

console.log('\n[5] 연차수당');
var al = C.annualLeave({ start: '2021-03-02', asOf: '2026-12-08', used: 8, dailyWage: 160000 });
t('발생 17일 (5년차 15+2)', function () { eq(al.accrued, 17); });
t('미사용 9일', function () { eq(al.remain, 9); });
t('연차수당 1,440,000원', function () { eq(al.allowance, 1440000); });
t('1년 미만: 개근 6개월 → 6일', function () {
  eq(C.annualLeave({ start: '2026-03-01', asOf: '2026-09-01', used: 0, dailyWage: 100000 }).accrued, 6);
});
t('3년차 → 16일', function () {
  eq(C.annualLeave({ start: '2023-01-01', asOf: '2026-02-01', used: 0, dailyWage: 0 }).accrued, 16);
});
t('10년 이상 → 최대 25일', function () {
  eq(C.annualLeave({ start: '2000-01-01', asOf: '2026-01-02', used: 0, dailyWage: 0 }).accrued, 25);
});

console.log('\n[6] 표시·검증');
t('금액 콤마 표기', function () { eq(C.won(1234567), '1,234,567원'); });
t('만원 요약', function () { eq(C.manwon(12345678), '1,235만원'); });
t('숫자 파싱: 콤마·원 포함', function () { eq(C.num('15,000,000원'), 15000000); });
t('잘못된 날짜 거부', function () { eq(C.parseDate('2026-02-31'), null); });

console.log('\n결과: ' + pass + '개 통과, ' + fail + '개 실패');
if (fail > 0) process.exit(1);

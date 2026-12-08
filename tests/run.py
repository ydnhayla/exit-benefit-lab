#!/usr/bin/env python3
"""의존성 없는 테스트 러너: quickjs로 calc.js와 테스트를 실행합니다."""
import pathlib
import sys
import quickjs

root = pathlib.Path(__file__).resolve().parent.parent
calc = (root / "assets/js/calc.js").read_text()
test = (root / "tests/calc.test.js").read_text()

test = test.replace("var assert = require('assert');", "")
test = test.replace("var C = require('../assets/js/calc.js');", "")
test = test.replace("if (fail > 0) process.exit(1);", "")

ctx = quickjs.Context()
ctx.add_callable("__log", lambda s: print(s))

prelude = """
var console = { log: function (s) { __log(String(s)); } };
var module = { exports: {} };
var require = function (n) { throw new Error('no module: ' + n); };
var assert = {
  strictEqual: function (a, b, m) { if (a !== b) throw new Error((m || '') + ' expected ' + b + ' got ' + a); },
  ok: function (v, m) { if (!v) throw new Error(m || 'assert.ok failed'); }
};
var __fail = 0;
function t(name, fn) {
  try { fn(); __log('  ok   ' + name); }
  catch (e) { __fail++; __log('  FAIL ' + name + ' :: ' + e.message); }
}
"""
ctx.eval(prelude)
ctx.eval(calc)
ctx.eval("var C = module.exports;")
ctx.eval(test)
ctx.eval("__log(''); __log(__fail === 0 ? 'ALL PASS' : ('FAILURES: ' + __fail));")
fail = ctx.eval("__fail")
sys.exit(0 if fail == 0 else 1)

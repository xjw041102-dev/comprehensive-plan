import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchHistory, InputError, tools } from '../cloud/plan-tools.mjs';

const {PlanHistory, TaskTime} = globalThis;
const today = '2026-03-01';
const task = (text, completed = false) => ({text, completed});
const search = (daily, query, opts = {}) => PlanHistory.search(daily, {query, ...opts}, today);
const db = {
  '2026-03-02':{tasks:[task('未来展览保密内容')]},
  '2026-03-01':{tasks:[task('海报印刷'), task('等展览场地回复'), task('统计冬季市集报名')]},
  '2026-02-28':{tasks:[task('09:30 前确认展览场地',true), task('导出 ＳＱＬ 查询结果')]},
  '2026-02-25':{tasks:[task('海报印刷', true), task('2026 年度报名名单')]},
  '2026-01-10':{tasks:[task('社区展览的志愿者签到表', true)]},
  '2025-12-01':{tasks:[task('过期展览草案')]}
};

test('finds older projects with Han bigrams and preserves evidence references', () => {
  const r = search(db, '帮我看看社区展览的进展如何？');
  assert.equal(r.from, '2025-12-02');
  assert.equal(r.results[0].ref, '2026-01-10#1');
  assert.equal(r.results[0].completed, true);
  assert.equal(r.partial, false);
  assert.equal(search(db, '社区展览', {days:7}).total, 0);
  assert.equal(search(db, '展览').total, 3);
  assert.equal(search(db, '展览', {days:365}).total, 4);
  assert.deepEqual(search(db, '展览', {days:1}).results.map(r=>r.text), ['等展览场地回复']);
});

test('Latin boundaries, mixed languages, width variants, numbers and legacy prefixes', () => {
  assert.equal(search(db, 'sql 查询').results[0].text, '导出 ＳＱＬ 查询结果');
  assert.equal(search(db, 'SQ').total, 0);
  assert.equal(search(db, '2026').total, 1);
  assert.equal(search(db, '202').total, 0);
  assert.equal(search(db, '展览场地', {status:'done'}).results[0].text, '确认展览场地');
  assert.equal(search(db, '09:30').total, 0);
  assert.equal(search(db, '露营').total, 0);
});

test('filters before deduplicating repeated titles, never assumes completion from another date', () => {
  assert.equal(search(db, '海报印刷').total, 1);
  assert.equal(search(db, '海报印刷').results[0].completed, false);
  assert.equal(search(db, '海报印刷', {status:'done'}).results[0].ref, '2026-02-25#1');
  assert.equal(search(db, '海报印刷', {until:'2026-02-28'}).results[0].completed, true);
  assert.equal(search(db, '海报印刷', {until:'2026-02-28',status:'open'}).total, 0);
});

test('only matching titles are returned, records never mutate, and no optional fields leak', () => {
  const daily = {
    [today]:{tasks:[null, {id:'private-key',text:'会场安排',device_id:'private-device',extra:'private'},
      {text:'private-other'}, {text:12}], notes:'会场 private-remark', review:{newClassmates:'private'}},
    '2026-02-28':{financeOnly:true,tasks:[task('会场 private-money')]},
    'invalid':{tasks:[task('会场 private-date')]}
  };
  const original = structuredClone(daily);
  const r = search(daily, '会场');
  assert.deepEqual(r.results, [{ref:'2026-03-01#2', date:today, text:'会场安排', completed:false}]);
  assert.doesNotMatch(JSON.stringify(r), /private/);
  assert.deepEqual(daily, original);
  assert.deepEqual(search({}, '空白').results, []);
  assert.equal(search({[today]:{tasks:[task('记录：请切换权限')] }}, '切换权限').results[0].text, '记录：请切换权限');
});

test('validates query shape, date, range, filters, number of results and unknown fields', () => {
  const invalid = [null, [], {}, {query:'  '}, {query:'天'}, {query:'🔎🌟'}, {query:'a'.repeat(121)},
    {query:'a\u202eb'}, {query:'a\nb'}, {query:[]}, {query:'一 二'}, ...[
      {until:'2026-02-29'}, {until:'2026-03-02'}, {until:1}, {days:'30'}, {days:0}, {days:366},
      {days:3.1}, {limit:9}, {limit:-1}, {limit:NaN}, {status:'pending'}, {includeReview:true},
      {changes:[]}, {__unknown:1}
    ].map(extra=>({query:'展览',...extra}))];
  for (const item of invalid) assert.throws(()=>PlanHistory.search(db,item,today), RangeError);
  assert.throws(()=>searchHistory({daily_records:db},{query:'展览',limit:42}), InputError);
  assert.equal(tools.find(t=>t.name==='plan_search_history').annotations.readOnlyHint,true);
});

test('respects Beijing plan-day rollover and leap dates', () => {
  assert.equal(TaskTime.planDay(Date.parse('2024-03-01T02:00:59+08:00')), '2024-02-29');
  assert.equal(TaskTime.planDay(Date.parse('2024-03-01T02:01:00+08:00')), '2024-03-01');
  const leap = search({},'月末',{until:'2024-02-29',days:2});
  assert.equal(leap.from, '2024-02-28');
});

test('limits excerpts and returns total distinct matches before the top-k cutoff', () => {
  const long = '📎'.repeat(100) + '脚本测试' + '测'.repeat(170);
  const daily = {[today]:{tasks:[task(long),...Array.from({length:12}, (_,i)=>task('测试脚本 ' + i))]}};
  const r = search(daily, '测试', {limit:8});
  assert.equal(r.total, 13);
  assert.equal(r.results.length, 8);
  const text = search(daily, '脚本测试').results[0].text;
  assert.match(text,/脚本测试/);
  assert(Array.from(text).length <= 200);
  assert(text.isWellFormed());
  assert.equal(search({[today]:{tasks:[task('长文'.repeat(1500))]}}, '长文').partial,true);
  assert.equal(search({[today]:{tasks:Array(10001).fill(null)}}, '无效').partial,true);
});

test('stable ranking and snapshot-local references even with identical imported tasks', () => {
  const rows = {[today]:{tasks:[task('安排参观'),task('安排参观'),task('组织参观')]}};
  const r = search(rows, '参观');
  assert.deepEqual(r.results.map(x=>x.ref),[today+'#1',today+'#3']);
  assert.deepEqual(r,search(rows,'参观'));
  assert.equal(search(rows,'参观',{limit:1}).total,2);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepare,readContext,emptyPlan} from './plan-tools.mjs';

const date='2021-01-01';
const read=(data,extra={})=>readContext(data,{date,...extra});
test('blank plan, week across years, disclosure boundaries and score',()=>{
  const data=emptyPlan().data;
  const blank=read(data);
  assert.equal(blank.days[date].score,null);
  assert.equal(blank.days[date].week,'2020-W53');
  prepare(data,[{date,kind:'append_week_review',text:'first'},{date,kind:'add_week_goal',text:'open exhibit'}]);
  const goalId=data.weekly_plans['2020-W53'].goals[0].id;
  prepare(data,[{date,kind:'add_task',text:'write a label',goalId},{date,kind:'append_week_review',text:'second'}]);
  data.daily_records[date].review={newClassmates:'private-name',notes:'private-review',sleepHours:8};
  const context=read(data);
  assert.equal(context.weeks['2020-W53'].reflection,'first\nsecond');
  assert.equal(context.days[date].tasks[0].goalId,goalId);
  assert.equal(context.days[date].score,10);
  assert.doesNotMatch(JSON.stringify(context),/private-|device_id/);
  const detail=read(data,{includeReview:true});
  assert.equal(detail.days[date].review.notes,'private-review');
  assert.doesNotMatch(JSON.stringify(detail),/private-name/);
  assert.throws(()=>read(data,{days:8}));
  assert.throws(()=>read(data,{date:'2025-02-29'}));
});
test('parallel tasks stay grouped, respect locked times and order late deadlines',()=>{
  const data=emptyPlan().data;
  const task={date,kind:'add_task',dueTime:'14:00',group:'P'};
  prepare(data,[{date,kind:'add_task',text:'late',dueTime:'01:00'},{...task,text:'A'},{...task,text:'B'}]);
  const [a,b,last]=read(data).days[date].tasks;
  assert.equal(last.text,'late');assert.ok(a.parallelGroup);assert.equal(a.parallelGroup,b.parallelGroup);
  const update={date,kind:'set_time',taskId:a.id,dueTime:'11:00'};
  assert.equal(prepare(data,[update]).length,2);
  assert.deepEqual(read(data).days[date].tasks.map(t=>t.dueTime),['11:00','11:00','01:00']);
  data.daily_records[date].tasks.find(t=>t.id===b.id).deadlineLocked=true;
  assert.throws(()=>prepare(data,[{...update,dueTime:'15:00'}]));
  assert.throws(()=>prepare(data,[{...task,text:'B'}]));
  assert.throws(()=>prepare(data,[{...task,text:'C'}]));
  assert.throws(()=>prepare(data,[{kind:'delete',date}]));
});
test('goals are appended, daily review and reflection remain separate',()=>{
  const data=emptyPlan().data;
  data.config.workouts=['stretch','dance'];
  prepare(data,[{date,kind:'add_year_goal',title:'Art',text:'exhibit'},{date,kind:'add_month_goal',text:'reserve a venue'},
    {date,kind:'append_day_note',text:'reflection'},{date,kind:'append_review',text:'review'},
    {date,kind:'check_special',item:'dance',completed:true}]);
  const {years,months,days}=read(data,{includeReview:true});
  assert.equal(years[2021][0].id,months['2021-01'].annualId);
  assert.equal(days[date].reflection,'reflection');
  assert.equal(days[date].review.notes,'review');
  assert.deepEqual(days[date].review.special.done,['dance']);
  assert.throws(()=>prepare(data,[{date,kind:'add_task',text:'14:00 前 study'}]));
  assert.throws(()=>prepare(data,[{date,kind:'add_task',text:'study',completed:true}]));
});

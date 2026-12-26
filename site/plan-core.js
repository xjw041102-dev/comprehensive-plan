// Both the web app and the assistant use these functions. One store per request.
globalThis.createPlanCore = function (STORE) {
const Preferences = {
  defaults: {rate:75, sleep:8, screen:2, taskWeight:60, sportWeight:10, habitWeight:20, screenWeight:10},
  get() { return {...this.defaults, ...STORE.getConfig().targets}; },
  weighted(task, sport, habit, screen) {
    const w = this.get();
    return (task*w.taskWeight + sport*w.sportWeight + habit*w.habitWeight + screen*w.screenWeight)/100;
  },
};
const MusclePlan = {
  legs: {front:'大腿前侧',back:'臀腿后侧',out:'双侧外抬',in:'双侧内抬'},
  other: {push:'推力',pull:'拉力',abs:'腹部',core:'核心',cardio:'有氧',stretch:'柔韧'},
  states: {rest:'计划休息',pain:'腿部疼痛',illness:'全身不适或生病'},
  status(rv = {}) {
    if (!rv.training) return rv.workout?.length ? '自定清单' : '';
    return this.states[rv.training.exemption] || '分类训练';
  },
  completed(rv = {}) {
    if (!rv.training) return (rv.workout || []).filter(i=>i.done).map(i=>i.name);
    return Object.entries({...this.legs,...this.other}).filter(([k])=>rv.training.checks?.[k]).map(([,name])=>name);
  },
  summary(rv = {}) {
    const w = Preferences.get().sportWeight;
    const done = this.completed(rv);
    const t = rv.training;
    const round = x=>Math.round(x*100)/100;
    if (!t) {
      const n = rv.workout?.length || 0;
      const score = n ? Math.round(done.length*100/n) : 0;
      return {full:!!n && n===done.length,recorded:!!n, count:done.length, hasSwim:done.some(s=>/游泳|有氧/.test(s)),
        score,points:round(score*w/100),bonus:0};
    }
    const checks = t.checks || {};
    const count = group=>Object.keys(group).filter(k=>checks[k]).length;
    const exempt = t.exemption==='rest' || t.exemption==='illness';
    const leg = t.exemption==='pain' ? 5 : count(this.legs)*1.25;
    const n = count(this.other);
    const target = checks.cardio ? 1 : 3;
    const base = exempt ? 10 : leg + Math.min(1,n/target)*5;
    const extra = exempt || !w ? 0 : Math.max(0,Math.min(5,(n-target)*2.5));
    const weighted = Math.min(15,base*w/10);
    const value = Math.min(15,weighted+extra);
    return {full:!exempt && base===10,recorded:true,count:done.length,hasSwim:!!checks.cardio,
      score:w ? value*100/w : 0, points:round(value),bonus:round(value-weighted)};
  }
};

const Score = {
  todayStr() { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; },
  dateStr(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; },

  /* 获取某周7天 */
  getWeekDays(yw) {
    const [y,w]=yw.split('-W').map(Number);
    const mon=new Date(Date.UTC(y,0,4));
    mon.setUTCDate(mon.getUTCDate()-(mon.getUTCDay()||7)+1+(w-1)*7);
    const days=[];
    for(let i=0;i<7;i++){const d=new Date(mon);d.setUTCDate(mon.getUTCDate()+i);days.push(d.toISOString().slice(0,10));}
    return days;
  },

  /* 获取某周周日 */
  weekSunday(yw) {
    const days=this.getWeekDays(yw);
    return days[6];
  },

  /* 某天属于哪周 */
  dateToYW(dateStr) {
    const d=new Date(dateStr+'T00:00:00Z');
    d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));
    const y=d.getUTCFullYear();
    const wn=Math.ceil(((d-new Date(Date.UTC(y,0,1)))/86400000+1)/7);
    return `${y}-W${wn}`;
  },

  currentYW() { return this.dateToYW(this.todayStr()); },

  formatClock(hour) {
    if(hour==null)return '—';
    const m=Math.round(hour*60)%1440;
    return [Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':');
  },

  /* 共享碎片信息评分函数 — 单日、周统计、规则弹窗共用 */
  scoreScreenTime(h) {
    if (!Number.isFinite(h) || h === null) return null;
    const limit=Preferences.get().screen;
    if (h <= limit) return 100;
    if (h >= limit+4) return 0;
    return Math.round(100 * (limit + 4 - h) / 4);
  },

  /* 手机禁用评分 */
  scorePhoneRule(v) {
    if (v === null || v === undefined) return null;
    if (v === 2) return 100;
    if (v === 1) return 50;
    return 0; // v === 0
  },

  /* 入睡时间选项（从晚上到次日凌晨） */
  sleepTimeOptions: [
    { label: '20:30', value: 8.5, scoreAxis: -3.5 },
    { label: '21:00', value: 9,   scoreAxis: -3 },
    { label: '21:30', value: 9.5, scoreAxis: -2.5 },
    { label: '22:00', value: 10,  scoreAxis: -2 },
    { label: '22:30', value: 10.5,scoreAxis: -1.5 },
    { label: '23:00', value: 11,  scoreAxis: -1 },
    { label: '23:30', value: 11.5,scoreAxis: -0.5 },
    { label: '00:00', value: 0,   scoreAxis: 0 },
    { label: '00:30', value: 0.5, scoreAxis: 0.5 },
    { label: '01:00', value: 1,   scoreAxis: 1 },
    { label: '01:30', value: 1.5, scoreAxis: 1.5 },
    { label: '02:00', value: 2,   scoreAxis: 2 },
    { label: '02:30', value: 2.5, scoreAxis: 2.5 },
    { label: '03:00', value: 3,   scoreAxis: 3 },
    { label: '03:30', value: 3.5, scoreAxis: 3.5 },
    { label: '04:00', value: 4,   scoreAxis: 4 }
  ],

  /* 入睡时间评分（统一函数，所有位置调用） */
  scoreSleepTime(rawValue) {
    if (rawValue === null || rawValue === undefined || rawValue === '') return null;
    const v = Number(rawValue);
    const option = this.sleepTimeOptions.find(o => Number(o.value) === v);
    if (!option) return null;
    const x = option.scoreAxis;
    if (x < 0) return 100;
    if (x > 2) return 0;
    return Math.round(100 * (2 - x) / 2);
  },

  /* 判断某周是否与某月有重叠（任意一天落在该月即算） */
  weekOverlapsMonth(yw, year, month) {
    const days = this.getWeekDays(yw);
    return days.some(dateStr => {
      const d = new Date(dateStr);
      return d.getFullYear() === year && d.getMonth() + 1 === month;
    });
  },

  /* 获取与某月有重叠的所有周key */
  getWeeksOverlappingMonth(year, month) {
    const keys = new Set();
    const daysInMonth = new Date(year, month, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      keys.add(this.dateToYW(this.dateStr(new Date(year, month - 1, d))));
    }
    return [...keys].sort((a, b) => this.getWeekDays(a)[0].localeCompare(this.getWeekDays(b)[0]));
  },

  /* 某周大部分天数所在的月份（>=4天即归属），返回 "YYYY-MM" */
  weekPrimaryMonth(yw) {
    const days = this.getWeekDays(yw);
    const counts = {};
    for (const dateStr of days) {
      const d = new Date(dateStr);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  },

  /* 某周是否归属于指定月份（大部分天数在该月） */
  weekBelongsToMonth(yw, year, month) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    return this.weekPrimaryMonth(yw) === key;
  },

  habitParts(rv={}) {
    const gap = Preferences.get().sleep - rv.sleepHours;
    const sleepDurScore = rv.sleepHours==null ? 0 : gap<=0 ? 100 : gap<=1 ?
      100-Math.round(20*gap) : Math.max(0,80-Math.round(40*(gap-1)));
    const sleepTimeScore = this.scoreSleepTime(rv.sleepTime) || 0;
    const skincareScore = rv.dimensions?.skincare ? 100 : 0;
    const filled = rv.sleepHours!=null || rv.sleepTime!=null || !!skincareScore;
    const habitScore=filled ? Math.round((4*sleepDurScore+3*sleepTimeScore+skincareScore)/8) : null;
    return {sleepDurScore,sleepTimeScore,skincareScore,habitScore};
  },

  /* 计算单日综合分（供统计日历使用） */
  calcDailyScore(dateStr, rec = STORE.getDaily(dateStr)) {
    const special = {applies:false};
    if (!rec && !special.applies) return { hasRecord: false, dailyScore: null };
    const safeRec = rec || {tasks:[],review:{}};
    const rv = safeRec.review || {};
    const dims = rv.dimensions || {};
    const tasks = safeRec.tasks || [];
    const done = tasks.filter(t => t.completed).length;
    const total = tasks.length;
    const hasReviewData = rv.sleepHours !== undefined || rv.sleepTime !== undefined || rv.phoneRule !== undefined || rv.screenTime !== undefined || !!dims.skincare || MusclePlan.summary(rv).recorded;

    if (total === 0 && !hasReviewData && !special.applies) return { hasRecord: false, dailyScore: null };

    // Task completion relative to the configured threshold.
    const V = total > 0 ? done / total : 0;
    const AF = V >= (Preferences.get().rate/100) ? 100 : V === 0 ? 0 : (V / (Preferences.get().rate/100)) * 100;

    // AG: Electronics = 手机30% + 碎片70%
    const phoneV = rv.phoneRule !== undefined ? rv.phoneRule : null;
    const screenV = rv.screenTime !== undefined ? rv.screenTime : null;
    const AG_daily = (this.scorePhoneRule(phoneV)||0)*0.30 + (this.scoreScreenTime(screenV)||0)*0.70;

    const AH_daily = this.habitParts(rv).habitScore ?? 0;

    const exercise=MusclePlan.summary(rv);
    const AJ_dailyV=exercise.score;

    // Weights are configured in preferences.
    const rawScore = Preferences.weighted(AF,AJ_dailyV,AH_daily,AG_daily);
    const baseScore = Math.round((rawScore-exercise.bonus)*100)/100;
    const dailyScore = Math.max(0, Math.min(100, Math.round(rawScore*100)/100));

    return { hasRecord: true, dailyScore, baseScore, specialtyScore:special.applies?special.score:null, specialtyAdjustment:special.applies?special.adjustment:0, taskScore: Math.round(AF), electronicsScore: Math.round(AG_daily), sleepScore: AH_daily, exercisePoints: exercise.points, exerciseBonus:exercise.bonus, exerciseScore: AJ_dailyV };
  },

  // 用已显示的日综合分求均值，按百分之一分累加，避免小数舍入误差。
  weekScores(yw, allDaily=STORE.getAllDaily()) {
    const today=this.todayStr();
    let sum=0, exerciseSum=0, count=0, elapsed=0;
    const average=()=>count ? Math.round(sum/count)/100 : null;
    const series=this.getWeekDays(yw).map(date=>{
      const rec=allDaily[date];
      const eligible=date<=today;
      if(eligible) elapsed++;
      const score=eligible && rec && !rec.financeOnly ? this.calcDailyScore(date,rec) : null;
      const hasRecord=!!score?.hasRecord && Number.isFinite(score.dailyScore);
      if(hasRecord){
        sum+=Math.round(score.dailyScore*100);
        exerciseSum+=score.exerciseScore;
        count++;
      }
      return {date,label:date.slice(5),hasRecord,dailyScore:hasRecord?score.dailyScore:null,
        runningAverage:eligible?average():null};
    });
    return {series,average:average(),count,elapsed,exerciseAverage:count?exerciseSum/count:0};
  },
};
return {Preferences, MusclePlan, Score};
};

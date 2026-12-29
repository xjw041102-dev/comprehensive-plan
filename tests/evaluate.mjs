// Run: node tests/evaluate.mjs [--errors]. No service, credentials or personal data.
import assert from 'node:assert/strict';
import '../site/task-time.js';
import '../site/history-search.js';
import {groups, absent} from './history-cases.mjs';

const today = '2026-04-30';
const daily = {}, corpus = [], questions = [];
for (const [g,[topic,titles,labels]] of groups.entries()) {
  const refs = [];
  for (const [i,text] of titles.entries()) {
    const age = ((g * titles.length + i) * 31) % 83;
    const date = new Date(Date.parse(today) - age * 86400000).toISOString().slice(0,10);
    const day = daily[date] ??= {tasks:[]};
    day.tasks.push({text,completed:(g+i)%3!==0});
    const ref = date+'#'+day.tasks.length;
    refs.push(ref);
    corpus.push({ref,text,date});
  }
  for (const [query,indexes] of labels) {
    const gold = indexes.map(id=>refs[id-1]);
    assert(gold.length && gold.every(Boolean) && new Set(gold).size === gold.length,topic);
    questions.push({query,gold});
  }
}
assert.equal(new Set(questions.map(q=>q.query).concat(absent)).size,questions.length+absent.length);
assert.equal(new Set(corpus.map(row=>row.text)).size,corpus.length);
corpus.sort((a,b)=>b.date.localeCompare(a.date));
const normalized = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const contains = query => corpus.filter(x=>normalized(x.text).includes(normalized(query))).slice(0,5).map(r=>r.ref);
function terms(text) {
  const set = new Set();
  for (const part of normalized(text).match(/[\p{Script=Han}]+|[a-z0-9]+/gu) || []) {
    if (/^[a-z0-9]/.test(part)) set.add(part);
    else for (let i=0; i<part.length-1; i++) set.add(part.slice(i,i+2));
  }
  return set;
}
const indexed = corpus.map(r=>({...r, words:terms(r.text)}));
function overlap(query) {
  const queryWords = [...terms(query)];
  return indexed.map(({words,ref})=>({ref,count:queryWords.filter(w=>words.has(w)).length}))
    .filter(x=>x.count>0).sort((a,b)=>b.count-a.count).slice(0,5).map(x=>x.ref);
}
const retrieve = query => PlanHistory.search(daily,{query,limit:5},today).results.map(r=>r.ref);
const pct = x => (100*x).toFixed(1)+'%';
function evaluate(search) {
  let top1=0,top3=0,mrr=0,recall=0,empty=0;
  for (const {query,gold} of questions) {
    const ranked = search(query), first = ranked.findIndex(id=>gold.includes(id));
    if (first===0) top1++;
    if (first>=0 && first<3) top3++;
    if (first>=0) mrr += 1/(first+1);
    recall += ranked.filter(id=>gold.includes(id)).length/gold.length;
    if (search===retrieve && (first<0 || first>=3) && process.argv.includes('--errors')) {
      console.log('Top-3 miss',query,'→',ranked.map(id=>corpus.find(r=>r.ref===id).text));
    }
  }
  for (const query of absent) {
    const ranked=search(query);
    if (!ranked.length) empty++;
    else if (search===retrieve && process.argv.includes('--errors')) {
      console.log('Unexpected match',query,'→',ranked.map(id=>corpus.find(r=>r.ref===id).text));
    }
  }
  const n=questions.length;
  return {'Hit@1':pct(top1/n),'Hit@3':pct(top3/n),'MRR@5':(mrr/n).toFixed(3),
    'Recall@5':pct(recall/n),'Top-3 hits':top3+'/'+n,'Empty on absent':empty+'/'+absent.length};
}
console.log(corpus.length,'synthetic titles;',questions.length,'answerable queries;',absent.length,'absent queries');
console.table({'Full phrase':evaluate(contains),'Token overlap':evaluate(overlap),'PlanHistory':evaluate(retrieve)});

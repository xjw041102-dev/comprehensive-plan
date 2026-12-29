/* Shared by the offline UI and the assistant. No persistent index, network or plan writes. */
(function (root) {
  'use strict';
  const DAY = 86400000;
  const keys = new Set(['query', 'until', 'days', 'status', 'limit']);
  const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
  const dateOK = d => typeof d === 'string' && /^(19|20|21)\d\d-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  const badChars = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
  function validate(args, today) {
    if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).some(k => !keys.has(k))) {
      throw new RangeError('仅支持关键词、截止日、天数、勾选状态和返回条数。');
    }
    const {query, until = today, days = 90, status = 'all', limit = 5} = args;
    if (typeof query !== 'string' || query.length > 120 || badChars.test(query) ||
        (query.match(/[\p{L}\p{N}]/gu) || []).length < 2) {
      throw new RangeError('请用至少两个字或字母搜索，最多 120 个字符。');
    }
    if (!dateOK(today) || !dateOK(until) || until > today) throw new RangeError('截止日须为有效日期，最晚到当前计划日。');
    if (!Number.isInteger(days) || days < 1 || days > 365) throw new RangeError('天数须在 1 至 365 之间。');
    if (!Number.isInteger(limit) || limit < 1 || limit > 8) throw new RangeError('每次可返回 1 至 8 条。');
    if (!['all', 'done', 'open'].includes(status)) throw new RangeError('请检查勾选状态。');
    return {query:query.trim(), until, days, status, limit};
  }

  // Keep the original question for generation. Strip only common framing in the retrieval query.
  function topic(text) {
    const original = normalize(text);
    const short = original
      .replace(/^(?:请|帮我|给我|我想|看一下|看看|查一下|找一下|回顾一下|复盘一下|关于|最近|之前|上次|\s)+/u, '')
      .replace(/(?:[，。！？?,!.、\s]|[的有]?(?:进展如何|进展怎么样|进度怎么样|到哪一步了|做到哪了|做了什么|还有哪些|还剩什么|下一步(?:该)?怎么做|接下来(?:该)?做什么|怎么样了|有哪些记录|相关任务|相关记录|有什么进展))+$/u, '');
    return (short.match(/[\p{L}\p{N}]/gu) || []).length >= 2 ? short : original;
  }

  // Overlapping Han bigrams preserve order without a dictionary. Latin words/numbers use word boundaries.
  function tokens(text) {
    const result = [];
    const words = text.replace(/(\p{Script=Han}+)/gu, ' $1 ').match(/[\p{L}\p{N}]+/gu) || [];
    for (const word of words) {
      if (!/\p{Script=Han}/u.test(word)) { result.push(word); continue; }
      const chars = Array.from(word);
      for (let i = 1; i < chars.length; i++) result.push(chars[i - 1] + chars[i]);
    }
    return result;
  }

  function collect(daily, args, wanted) {
    const rows = [], frequency = new Map(), start = Date.parse(args.until);
    let size = 0, length = 0, scanned = 0, partial = false;
    // Bound runtime for imported snapshots. Visit newest dates first and report incomplete coverage.
    outer: for (let age = 0; age < args.days; age++) {
      const date = new Date(start - age * DAY).toISOString().slice(0, 10);
      const record = daily?.[date];
      if (record?.financeOnly || !Array.isArray(record?.tasks)) continue;
      for (const [i, task] of record.tasks.entries()) {
        if (scanned >= 10000 || size >= 500000) { partial = true; break outer; }
        scanned++;
        if (typeof task?.text !== 'string') continue;
        const completed = task.completed === true;
        if (args.status !== 'all' && (args.status === 'done') !== completed) continue;
        const title = root.TaskTime.name(task);
        if (title.length > 2000) partial = true;
        const text = title.slice(0, 2000).replace(/[\s\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim();
        if (!text) continue;
        size += text.length;
        const normalized = normalize(text), terms = tokens(normalized), counts = new Map();
        for (const word of terms) {
          if (wanted.has(word)) counts.set(word, (counts.get(word) || 0) + 1);
        }
        for (const word of counts.keys()) frequency.set(word, (frequency.get(word) || 0) + 1);
        length += terms.length;
        rows.push({text, normalized, date, age, i, completed, counts, length:terms.length, clipped:title.length > 2000});
      }
    }
    return {rows, frequency, average:length / (rows.length || 1) || 1, partial};
  }

  function rank(corpus, wanted, phrase) {
    const {rows, frequency, average} = corpus;
    const hits = [];
    for (const row of rows) {
      const coverage = row.counts.size / wanted.size;
      if (coverage < 0.34) continue;
      let bm25 = 0;
      for (const [term, count] of row.counts) {
        const df = frequency.get(term);
        const idf = Math.log(1 + (rows.length - df + 0.5) / (df + 0.5));
        const k1 = 1.2, b = 0.75;
        bm25 += idf * count * (k1 + 1) / (count + k1 * (1 - b + b * row.length / average));
      }
      const consecutive = row.normalized.includes(phrase) && coverage === 1;
      // A recent weak hit must not swamp a close match from last month.
      const score = bm25 * (0.5 + 0.5 * coverage) * (consecutive ? 1.35 : 1) * (1 + 0.12 / (1 + row.age / 14));
      hits.push({...row, score});
    }
    return hits.sort((a, b) => b.score - a.score || a.age - b.age || a.i - b.i);
  }

  function excerpt(row) {
    if (Array.from(row.text).length <= 200 && !row.clipped) return row.text;
    const at = Math.min(...Array.from(row.counts.keys(), word => row.normalized.indexOf(word)));
    const before = Array.from(row.normalized.slice(0, at)).length;
    const chars = Array.from(row.text);
    const from = Math.max(0, Math.min(before - 60, chars.length - 196));
    return (from ? '…' : '') + chars.slice(from, from + 196).join('') + (row.clipped || from + 196 < chars.length ? '…' : '');
  }

  function search(daily, args, today = root.TaskTime.planDay()) {
    const options = validate(args, today);
    const {query, until, days, status, limit} = options;
    const phrase = topic(query), wanted = new Set(tokens(phrase));
    if (!wanted.size) throw new RangeError('请至少输入一个完整的关键词，例如“展览”。');
    const from = new Date(Date.parse(until) - (days - 1) * DAY).toISOString().slice(0, 10);
    const corpus = collect(daily, options, wanted);
    const seen = new Set(), results = [];
    for (const row of rank(corpus, wanted, phrase)) {
      // Repeated titles count once. Each citation still points to one exact occurrence within this snapshot.
      if (seen.has(row.normalized)) continue;
      seen.add(row.normalized);
      if (results.length < limit) results.push({
        ref:row.date + '#' + (row.i + 1), date:row.date, text:excerpt(row), completed:row.completed
      });
    }
    return {from, until, status, partial:corpus.partial, total:seen.size, results};
  }
  root.PlanHistory = Object.freeze({search});
})(globalThis);

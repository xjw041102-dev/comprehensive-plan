/* Lossless synchronous storage; recovery tools decode the same versioned envelope. */
(function () {
  'use strict';
  const keys = new Set(['cp_public_daily_records','cp_public_weekly_plans','cp_public_monthly_plans','cp_public_annual_goals','cp_public_special_records','cp_public_reward_log','cp_public_config','cp_public_import_sources']);
  const prefix = '\u0001CPGZ1:';
  const rawGet = Storage.prototype.getItem, rawSet = Storage.prototype.setItem;
  const cache = new Map();
  const codec = window.fflate;
  if (!codec) throw new Error('存储组件未加载，请联网重新打开综合计划。');

  function checksum(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i),16777619);
    return (hash >>> 0).toString(36);
  }
  function unpack(raw) {
    if (raw === null || !raw.startsWith(prefix)) return raw;
    try {
      const [length,hash,payload,...extra] = raw.slice(prefix.length).split(':');
      if (extra.length || !payload || !length || !hash) throw new Error();
      const binary = atob(payload);
      const bytes = Uint8Array.from(binary,c => c.charCodeAt(0));
      const value = codec.strFromU8(codec.gunzipSync(bytes));
      if (value.length.toString(36) !== length || checksum(value) !== hash) throw new Error();
      return value;
    } catch (_) {
      throw new Error('本机记录校验失败，请保留当前设备数据，暂停修改并检查备份。');
    }
  }
  function pack(value) {
    if (value.length < 4096) return value;
    // Level 1 keeps frequent edits responsive on phones; no data is summarized or dropped.
    const bytes = codec.gzipSync(codec.strToU8(value),{level:1,mtime:0});
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
    const encoded = prefix + value.length.toString(36) + ':' + checksum(value) + ':' + btoa(binary);
    if (encoded.length >= value.length * 0.95) return value;
    // Verify before the atomic replacement. A failed write leaves the prior value intact.
    if (unpack(encoded) !== value) throw new Error('本机记录压缩校验失败，原数据已保留。');
    return encoded;
  }
  Storage.prototype.getItem = function (key) {
    key = String(key);
    const raw = rawGet.call(this,key);
    if (this !== localStorage || !keys.has(key)) return raw;
    const previous = cache.get(key);
    if (previous && previous.raw === raw) return previous.value;
    const value = unpack(raw);
    cache.set(key,{raw,value});
    return value;
  };
  Storage.prototype.setItem = function (key,value) {
    key = String(key); value = String(value);
    if (this !== localStorage || !keys.has(key)) return rawSet.call(this,key,value);
    const current = rawGet.call(this,key), previous = cache.get(key);
    if (previous && previous.raw === current && previous.value === value) return;
    const raw = pack(value);
    rawSet.call(this,key,raw);
    cache.set(key,{raw,value});
  };
  function compact() {
    // Replacing existing keys requires no second localStorage copy, even at its quota.
    for (const key of keys) {
      const raw = rawGet.call(localStorage,key);
      if (raw === null) continue;
      const value = unpack(raw);
      const encoded = raw.startsWith(prefix) ? raw : pack(value);
      if (encoded !== raw) rawSet.call(localStorage,key,encoded);
      cache.set(key,{raw:encoded,value});
    }
  }
  window.PlanBrowserStorage = {version:1,compact,ready:false};
  compact();
  window.PlanBrowserStorage.ready = true;
})();

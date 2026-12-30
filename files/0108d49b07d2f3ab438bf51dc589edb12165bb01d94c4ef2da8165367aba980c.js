// 기록 옮기기 코드: 별·업적·꾸미기·모드 기록을 짧은 글자로 바꾸고, 받은 코드를 지금 기록과 합친다. 화면은 index.html에 있다
// 코드는 남이 준 글일 수 있으니 아는 항목만 숫자와 정해진 이름으로 읽고, 나머지는 버린다(화면에 그대로 넣는 값이 있다)
// 모양: OSE1/별/오늘의퍼즐/본설명/숫자들/꾸미기/업적/마지막판/확인값!   ← 칸을 더할 때는 확인값 바로 앞에 붙인다(옛 앱도 읽는다)
(function (root) {
  const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz+-', MAXLEN = 20000, DAY = 864e5, D0 = Date.UTC(2026, 0, 1), MAXDAY = 7300;
  const sum = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  // 0~3 숫자 세 개를 글자 하나로. 뒤쪽 0은 뺀다
  const pack = a => { let s = ''; for (let i = 0; i < a.length; i += 3) s += A[(a[i] || 0) + (a[i + 1] || 0) * 4 + (a[i + 2] || 0) * 16]; return s.replace(/0+$/, ''); };
  const unpack = s => [...s].flatMap(c => { const v = A.indexOf(c); if (v < 0) throw 0; return [v & 3, v >> 2 & 3, v >> 4]; });
  const dayN = k => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(k || ''); return m ? Math.round((Date.UTC(+m[1], m[2] - 1, +m[3]) - D0) / DAY) : -1; };
  const dayK = n => new Date(D0 + n * DAY).toISOString().slice(0, 10);
  const num = (v, max) => { v = Math.floor(+v); return v > 0 ? Math.min(v, max || 1e6) : 0; };
  const star = v => Math.min(3, num(v));
  const NUMS = [['endless', 'n'], ['endless', 'best'], ['time', 'best'], ['stat', 'clears'], ['stat', 'perfect'], ['stat', 'nohint'], ['stat', 'big'], ['daily', 'streak'], ['daily', 'best']];
  const SEEN = Array.from({ length: 24 }, (_, c) => [String(c), 't' + c]).flat();

  // info = { levels: [장마다 판 수], ach: [업적 id], skin: { brush: { 이름: 필요한 별 }, … }, today: 'YYYY-MM-DD' }
  function encode(S, info) {
    const stars = info.levels.map((n, c) => pack(Array.from({ length: n }, (_, l) => star(S.stars[c + '-' + l])))).join(',');
    const days = []; for (const k in S.daily.done) { const d = dayN(k); if (d >= 0 && d < MAXDAY) days[d] = star(S.daily.done[k]); }
    const from = Math.max(0, days.findIndex(v => v));
    const body = ['OSE1', stars, from.toString(36) + ':' + pack(days.slice(from)), pack(SEEN.map(k => S.seen[k] ? 1 : 0)),
      NUMS.map(([a, b]) => num(S[a] && S[a][b]).toString(36)).concat(Math.max(0, dayN(S.daily.last) + 1).toString(36)).join(','),
      ['brush', 'char', 'fx'].map(k => info.skin[k][S.skin[k]] === undefined ? '' : S.skin[k]).join(','),
      info.ach.filter(id => S.ach[id]).map(id => id + ':' + Math.max(0, dayN(S.ach[id])).toString(36)).join(','),
      /^\d+-\d+$/.test(S.at || '') ? S.at : ''].join('/') + '/';
    return body + sum(body) + '!';
  }
  // 읽지 못하면 null
  function decode(text, info) {
    try {
      text = String(text); if (text.length > MAXLEN) return null;
      const m = /OSE1\/[0-9A-Za-z+\-\/,:]*!/.exec(text.replace(/\s+/g, '')); if (!m) return null;
      const cut = m[0].lastIndexOf('/') + 1, body = m[0].slice(0, cut); if (sum(body) !== m[0].slice(cut, -1)) return null;
      const f = body.split('/'), D = { stars: {}, done: {}, seen: {}, n: {}, skin: {}, ach: {}, at: '' }; if (f.length < 9) return null;
      const last = dayN(info.today) + 1; // 시차를 하루 봐준다
      f[1].split(',').slice(0, info.levels.length).forEach((s, c) => unpack(s).slice(0, info.levels[c]).forEach((v, l) => { if (v) D.stars[c + '-' + l] = v; }));
      const [from, ds] = f[2].split(':'), d0 = num(parseInt(from, 36)); unpack(ds || '').forEach((v, i) => { if (v && d0 + i <= last) D.done[dayK(d0 + i)] = v; });
      unpack(f[3]).slice(0, SEEN.length).forEach((v, i) => { if (v) D.seen[SEEN[i]] = 1; });
      const ns = f[4].split(',').map(s => num(parseInt(s, 36))); NUMS.forEach(([a, b], i) => { D.n[a + '.' + b] = ns[i] || 0; });
      D.last = Math.min(last, (ns[NUMS.length] || 0) - 1);
      f[5].split(',').forEach((v, i) => { const k = ['brush', 'char', 'fx'][i]; if (k && Object.prototype.hasOwnProperty.call(info.skin[k], v)) D.skin[k] = v; });
      f[6].split(',').forEach(s => { const [id, d] = s.split(':'); if (info.ach.includes(id)) D.ach[id] = dayK(Math.min(last, num(parseInt(d, 36)))); });
      const at = /^(\d+)-(\d+)$/.exec(f[7]); if (at && +at[2] < info.levels[+at[1]]) D.at = f[7];
      return D;
    } catch (e) { return null; }
  }
  // S에 D를 합친다. 항목마다 더 좋은 쪽을 남기므로 지금 기록이 줄지 않고, 같은 코드를 두 번 넣어도 같다
  function merge(S, D, info) {
    for (const k in D.stars) S.stars[k] = Math.max(S.stars[k] || 0, D.stars[k]);
    for (const k in D.done) S.daily.done[k] = Math.max(S.daily.done[k] || 0, D.done[k]);
    for (const k in D.seen) S.seen[k] = 1;
    for (const k in D.ach) if (!S.ach[k] || D.ach[k] < S.ach[k]) S.ach[k] = D.ach[k];
    // 연속 기록: 더 늦게 푼 쪽을 따르고, 두 기록의 날짜가 이어지면 잇는다
    const a = { last: dayN(S.daily.last), n: S.daily.last ? S.daily.streak : 0 }, b = { last: D.last, n: D.last >= 0 ? D.n['daily.streak'] : 0 };
    const [x, y] = a.last > b.last || (a.last === b.last && a.n >= b.n) ? [a, b] : [b, a];
    if (x.last >= 0) { const s = x.last - x.n; S.daily.streak = y.n && y.last >= s ? Math.max(x.n, x.last - (y.last - y.n)) : x.n; S.daily.last = dayK(x.last); }
    S.daily.best = Math.max(S.daily.best, D.n['daily.best'], S.daily.streak);
    if (D.n['endless.n'] > S.endless.n) { S.endless.n = D.n['endless.n']; S.endless.g = null; } // 쉬운 앞 판이 남아 있지 않게 새로 고른다
    S.endless.best = Math.max(S.endless.best, D.n['endless.best']); S.time.best = Math.max(S.time.best, D.n['time.best']);
    for (const k of ['clears', 'perfect', 'nohint', 'big']) S.stat[k] = Math.max(S.stat[k] || 0, D.n['stat.' + k]);
    const tot = Object.values(S.stars).reduce((p, v) => p + v, 0), def = { brush: 'basic', char: 'sun', fx: 'spark' };
    for (const k in D.skin) if (S.skin[k] === def[k] && tot >= info.skin[k][D.skin[k]]) S.skin[k] = D.skin[k]; // 이 폰에서 고른 꾸미기는 그대로 둔다
    if (!S.at && D.at) S.at = D.at;
    return S;
  }
  const api = { encode, decode, merge };
  if (typeof module !== 'undefined') module.exports = api; else root.OSE_SAVE = api;
})(typeof window === 'undefined' ? this : window);

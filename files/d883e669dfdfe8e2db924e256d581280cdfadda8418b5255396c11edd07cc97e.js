// 한 붓 탈출 — 규칙·솔버·생성기 (브라우저와 node 공용)
// 칸 기호: # 벽  . 빈칸  S 출발  E 출구  2 두 번 밟기  ^>v< 화살표
//          a b 버튼  A B 같은 색 문  k 열쇠  L 자물쇠
//          u w x y z 번호 칸 1~5(순서대로)  p q 포털 짝  h 교차 다리(가로 한 번·세로 한 번)  i 얼음(멈출 수 없음)
//          Ā(0x100)+T 모래시계: T걸음 안에 지나야 함. 숫자가 커서 글자 코드에 담는다
(function (root) {
  'use strict';
  const ARROWS = '^>v<', NUMS = 'uwxyz', SAND0 = 0x100;
  const sandCh = t => String.fromCharCode(SAND0 + t);

  function parse(rows) {
    const H = rows.length, W = Math.max(...rows.map(r => r.length)), N = W * H;
    const cap = new Int8Array(N), arrow = new Int8Array(N).fill(-1), btn = new Int8Array(N).fill(-1),
      door = new Int8Array(N).fill(-1), key = new Uint8Array(N), lock = new Uint8Array(N), num = new Int8Array(N),
      portal = new Int32Array(N).fill(-1), bridge = new Uint8Array(N), ice = new Uint8Array(N), sand = new Int16Array(N), sands = [], ch = [];
    let start = -1, exit = -1, total = 0, nums = 0;
    const pp = { p: [], q: [] };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = rows[y][x] || '#', i = y * W + x;
      ch[i] = c;
      if (c === '#') continue;
      cap[i] = c === '2' || c === 'h' ? 2 : 1;
      if (c === 'S') start = i;
      else if (c === 'E') exit = i;
      else if (ARROWS.includes(c)) arrow[i] = ARROWS.indexOf(c);
      else if (c === 'a' || c === 'b') btn[i] = c === 'a' ? 0 : 1;
      else if (c === 'A' || c === 'B') door[i] = c === 'A' ? 0 : 1;
      else if (c === 'k') key[i] = 1;
      else if (c === 'L') lock[i] = 1;
      else if (NUMS.includes(c)) { num[i] = NUMS.indexOf(c) + 1; nums = Math.max(nums, num[i]); }
      else if (c === 'p' || c === 'q') pp[c].push(i);
      else if (c === 'h') bridge[i] = 1;
      else if (c === 'i') ice[i] = 1;
      else if (c.charCodeAt(0) > SAND0) { sand[i] = c.charCodeAt(0) - SAND0; sands.push(i); }
      total += cap[i];
    }
    for (const k of ['p', 'q']) if (pp[k].length === 2) { portal[pp[k][0]] = pp[k][1]; portal[pp[k][1]] = pp[k][0]; }
    // nbr[i*4+d]: d 방향 이웃(0 위 1 오른쪽 2 아래 3 왼쪽), 밖이면 -1
    const nbr = new Int32Array(N * 4).fill(-1), nbC = [], nbD = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (y > 0) nbr[i * 4] = i - W;
      if (x < W - 1) nbr[i * 4 + 1] = i + 1;
      if (y < H - 1) nbr[i * 4 + 2] = i + W;
      if (x > 0) nbr[i * 4 + 3] = i - 1;
      const cs = [], ds = [];
      for (let d = 0; d < 4; d++) { const j = nbr[i * 4 + d]; if (j >= 0 && (rows[(j / W) | 0][j % W] || '#') !== '#') { cs.push(j); ds.push(d); } }
      nbC[i] = cs; nbD[i] = ds;
    }
    return { W, H, N, rows, ch, cap, arrow, btn, door, key, lock, num, nums, portal, bridge, ice, sand, sands, start, exit, total, nbr, nbC, nbD, warp: portal.some(v => v >= 0) };
  }

  function dirOf(P, a, b) {
    for (let d = 0; d < 4; d++) if (P.nbr[a * 4 + d] === b) return d;
    return -1;
  }

  function newState(P) {
    const vis = new Int8Array(P.N); vis[P.start] = 1;
    return { pos: P.start, prev: -1, vis, pressed: 0, keys: 0, filled: 1, next: 1, lastDir: -1, bax: new Int8Array(P.N).fill(-1) };
  }
  const snap = st => [st.pos, st.prev, st.pressed, st.keys, st.filled, st.next, st.lastDir];
  function restore(P, st, s, seq) {
    for (let k = seq.length - 1; k >= 0; k--) { const c = seq[k]; st.vis[c]--; if (P.bridge[c] && st.vis[c] === 0) st.bax[c] = -1; }
    [st.pos, st.prev, st.pressed, st.keys, st.filled, st.next, st.lastDir] = s;
  }

  // 한 칸으로 들어갈 수 없으면 이유 문자열, 들어갈 수 있으면 null
  function check(P, st, c, d) {
    if (c < 0 || P.cap[c] === 0) return 'wall';
    if (c === st.prev) return 'back';
    if (st.vis[c] >= P.cap[c]) return P.cap[c] === 2 ? 'full2' : 'full';
    const a = P.arrow[st.pos];
    if (a >= 0 && a !== d) return 'arrowOut';
    if (P.bridge[st.pos] && d !== st.lastDir) return 'bridgeOut';
    if (P.arrow[c] >= 0 && P.arrow[c] !== d) return 'arrowIn';
    if (P.bridge[c] && st.vis[c] === 1 && (d & 1) === st.bax[c]) return 'bridgeIn';
    if (P.door[c] >= 0 && !((st.pressed >> P.door[c]) & 1)) return 'door';
    if (P.lock[c] && st.keys <= 0) return 'lock';
    if (P.num[c] && P.num[c] !== st.next) return 'num';
    if (P.sand[c] && st.filled > P.sand[c]) return 'sand';
    if (c === P.exit && st.filled + 1 !== P.total) return 'exit';
    return null;
  }

  function apply(P, st, c, d) {
    st.vis[c]++;
    if (P.btn[c] >= 0) st.pressed |= 1 << P.btn[c];
    if (P.key[c]) st.keys++;
    if (P.lock[c]) st.keys--;
    if (P.num[c]) st.next++;
    if (P.bridge[c] && st.vis[c] === 1) st.bax[c] = d & 1;
    st.filled++; st.prev = st.pos; st.pos = c; st.lastDir = d;
  }

  // 한 걸음(포털 순간이동·얼음 미끄러짐 포함). 성공: {seq}, 실패: {why}(상태는 그대로)
  function step(P, st, c, d) {
    const s = snap(st), seq = [];
    for (;;) {
      const why = check(P, st, c, d);
      if (why) { restore(P, st, s, seq); return { why: seq.length && P.ice[seq[seq.length - 1]] ? 'ice' : why, at: c }; }
      apply(P, st, c, d); seq.push(c);
      if (P.portal[c] >= 0) { const q = P.portal[c]; apply(P, st, q, -1); seq.push(q); break; }
      if (P.ice[c]) { const n = P.nbr[c * 4 + d]; if (n < 0) { restore(P, st, s, seq); return { why: 'ice', at: c }; } c = n; continue; }
      break;
    }
    return { seq };
  }
  // 이 칸에서 멈출 수 없는가(얼음, 또는 바로 다음이 짝 포털인 입구)
  const passThrough = (P, c, next) => !!P.ice[c] || (P.portal[c] >= 0 && P.portal[c] === next);

  function fromPath(P, path) {
    const st = newState(P);
    for (let i = 1; i < path.length; i++) apply(P, st, path[i], dirOf(P, path[i - 1], path[i]));
    return st;
  }

  // 막다른 칸 판정용: 칸 i에 쓸 만한 이웃이 있는가
  function cellDead(P, st, i, pos) {
    const cap = P.cap, vis = st.vis, nbr = P.nbr;
    const ok = j => j >= 0 && (j === pos || cap[j] - vis[j] > 0);
    const okOut = j => j >= 0 && cap[j] - vis[j] > 0;
    const a = P.arrow[i];
    if (a >= 0) {
      const u = nbr[i * 4 + ((a + 2) & 3)], w = nbr[i * 4 + a];
      return !ok(u) || !okOut(w) || u === P.exit || w === P.start;
    }
    if (P.ice[i] || P.bridge[i]) { // 곧장 지나가야 하는 칸: 한 축의 양쪽이 모두 살아 있어야 함
      const axisOk = ax => { const u = nbr[i * 4 + ax], w = nbr[i * 4 + ax + 2]; return (ok(u) && okOut(w)) || (ok(w) && okOut(u)); };
      if (P.bridge[i] && vis[i] === 1) return !axisOk(st.bax[i] ^ 1);
      if (P.bridge[i]) return !(axisOk(0) && axisOk(1));
      return !(axisOk(0) || axisOk(1));
    }
    const cs = P.nbC[i];
    let n = 0;
    for (let k = 0; k < cs.length; k++) if (ok(cs[k])) n++;
    return (i === P.exit || P.portal[i] >= 0) ? n < 1 : n < 2;
  }

  const sandLeft = (P, st, i) => P.sand[i] - st.filled + 1; // 남은 걸음 수. 0 이하이면 늦었다
  // 아직 못 간 모래시계 중 제때 닿을 수 없는 것(포털이 있으면 거리를 잴 수 없으니 시간만 본다)
  function sandLate(P, st, i) {
    if (st.vis[i]) return false;
    const W = P.W, far = P.warp ? 1 : Math.abs(i % W - st.pos % W) + Math.abs(((i / W) | 0) - ((st.pos / W) | 0));
    return sandLeft(P, st, i) < far;
  }

  // 편한 모드용: 지금 상태에서 더는 채울 수 없는 칸들
  function trouble(P, st) {
    const out = [], pos = st.pos;
    for (let i = 0; i < P.N; i++) if (P.cap[i] - st.vis[i] > 0 && i !== pos && (cellDead(P, st, i, pos) || (P.sand[i] && sandLate(P, st, i)))) out.push(i);
    const seen = flood(P, st, pos, new Int32Array(P.N), 1, new Int32Array(P.N));
    for (let i = 0; i < P.N; i++) if (P.cap[i] - st.vis[i] > 0 && i !== pos && seen[i] !== 1 && !out.includes(i)) out.push(i);
    return out;
  }
  function flood(P, st, pos, stamp, mark, stack) {
    let sp = 0;
    stack[sp++] = pos; stamp[pos] = mark;
    while (sp) {
      const i = stack[--sp], cs = P.nbC[i];
      for (let k = 0; k < cs.length; k++) {
        const j = cs[k];
        if (stamp[j] === mark || P.cap[j] - st.vis[j] <= 0) continue;
        stamp[j] = mark;
        if (j === P.exit) continue;
        stack[sp++] = j;
        const q = P.portal[j];
        if (q >= 0 && stamp[q] !== mark && P.cap[q] - st.vis[q] > 0) { stamp[q] = mark; stack[sp++] = q; }
      }
    }
    return stamp;
  }

  // 백트래킹 솔버: 해의 개수(limit까지)와 첫 해, 탐색 노드 수
  function solve(P, o) {
    o = o || {};
    const limit = o.limit || 1, nodeLimit = o.nodeLimit || 1e6;
    const path = o.prefix ? o.prefix.slice() : [P.start];
    const st = fromPath(P, path);
    const N = P.N, cap = P.cap, vis = st.vis, nbC = P.nbC, nbD = P.nbD;
    const stamp = new Int32Array(N), stack = new Int32Array(N);
    let mark = 0, count = 0, nodes = 0, aborted = false, first = null;
    const weak = !!o.weak; // 사람 눈높이 가지치기: 머리 근처 막다른 칸만 본다(난이도 측정용)

    function dead() {
      let need = 0;
      for (const i of P.sands) if (sandLate(P, st, i)) return true;
      const pos = st.pos, W = P.W, px = pos % W, py = (pos / W) | 0;
      for (let i = 0; i < N; i++) {
        if (cap[i] - vis[i] <= 0) continue;
        need++;
        if (weak && Math.abs(i % W - px) + Math.abs(((i / W) | 0) - py) > 2) continue;
        if (i !== pos && cellDead(P, st, i, pos)) return true;
      }
      if (weak) return false;
      // 연결성: 머리에서 남은 칸이 모두 닿아야 함(출구는 통과 불가, 포털은 짝과 이어짐)
      mark++;
      flood(P, st, pos, stamp, mark, stack);
      let got = 0;
      for (let i = 0; i < N; i++) if (cap[i] - vis[i] > 0 && stamp[i] === mark) got++;
      if (cap[pos] - vis[pos] > 0 && stamp[pos] !== mark) got++;
      return got !== need;
    }

    function dfs() {
      if (++nodes > nodeLimit) { aborted = true; return; }
      const p = st.pos;
      if (p === P.exit) {
        if (st.filled === P.total) { count++; if (!first) first = path.slice(); }
        return;
      }
      if (!o.noPrune && dead()) return;
      const cs = nbC[p], ds = nbD[p];
      for (let k = 0; k < cs.length; k++) {
        const s = snap(st), r = step(P, st, cs[k], ds[k]);
        if (!r.seq) continue;
        for (const c of r.seq) path.push(c);
        dfs();
        path.length -= r.seq.length;
        restore(P, st, s, r.seq);
        if (aborted || count >= limit) return;
      }
    }
    if (path[path.length - 1] === P.exit) { if (st.filled === P.total) { count = 1; first = path.slice(); } }
    else dfs();
    return { count, first, nodes, aborted };
  }

  // ---------- 생성기 ----------
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rint = (R, a, b) => a + Math.floor(R() * (b - a + 1));
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // Warnsdorff 무작위 걷기로 긴 길 하나(두 번 밟기·교차 다리·포털 포함 가능)
  function randomPath(W, H, R, o) {
    const N = W * H;
    const nb = (i, d) => { const x = i % W, y = (i / W) | 0; if (d === 0) return y > 0 ? i - W : -1; if (d === 1) return x < W - 1 ? i + 1 : -1; if (d === 2) return y < H - 1 ? i + W : -1; return x > 0 ? i - 1 : -1; };
    const blocked = new Uint8Array(N);
    for (let h = 0; h < (o.holes || 0); h++) blocked[Math.floor(R() * N)] = 1;
    let free = 0; for (let i = 0; i < N; i++) if (!blocked[i]) free++;
    let best = null;
    for (let t = 0; t < (o.tries || 20); t++) {
      const vis = new Int8Array(N), dbl = new Uint8Array(N), br = new Uint8Array(N), fin = new Int8Array(N).fill(-1), fout = new Int8Array(N).fill(-1);
      const por = new Int32Array(N).fill(-1);
      let s; do { s = Math.floor(R() * N); } while (blocked[s]);
      const path = [s]; vis[s] = 1; let nd = 0, nbr2 = 0, np = 0;
      const onward = n => { let k = 0; for (let d = 0; d < 4; d++) { const m = nb(n, d); if (m >= 0 && !blocked[m] && !vis[m]) k++; } return k; };
      const push = (n, d) => { const cur = path[path.length - 1]; if (d >= 0 && fout[cur] < 0 && vis[cur] === 1) fout[cur] = d; if (vis[n] === 0) fin[n] = d; vis[n]++; path.push(n); };
      for (;;) {
        const cur = path[path.length - 1], prev = path.length > 1 ? path[path.length - 2] : -1;
        let bn = -1, bs = 1e9, bd = -1, bridgeHit = false;
        for (let d = 0; d < 4; d++) {
          const n = nb(cur, d);
          if (n < 0 || blocked[n] || n === prev) continue;
          let sc, isB = false;
          if (vis[n] === 0) sc = onward(n) + R() * (o.noise == null ? 0.8 : o.noise);
          else if (vis[n] === 1 && !dbl[n] && !br[n] && por[n] < 0 && n !== s && nd < (o.doubles || 0) && R() < (o.pD || 0.35)) sc = onward(n) + R() * 1.2 + 0.3;
          else if (vis[n] === 1 && !dbl[n] && !br[n] && por[n] < 0 && n !== s && nbr2 < (o.bridges || 0) && fin[n] >= 0 && fin[n] === fout[n] && (fin[n] & 1) !== (d & 1)) {
            const m = nb(n, d);
            if (m < 0 || blocked[m] || vis[m] || R() > (o.pB || 0.85)) continue;
            sc = -10 + R(); isB = true; // 다리를 놓을 수 있으면 대체로 놓는다
          } else continue;
          if (sc < bs) { bs = sc; bn = n; bd = d; bridgeHit = isB; }
        }
        if (bn < 0) {
          // 막히면 포털로 아직 안 간 칸으로 건너뛴다
          if (np < (o.portals || 0) && path.length > 1 && vis[cur] === 1 && !dbl[cur] && !br[cur] && por[cur] < 0 && cur !== s) {
            let best2 = -1, bsc = -1;
            for (let i = 0; i < N; i++) {
              if (blocked[i] || vis[i]) continue;
              if (Math.abs(i % W - cur % W) + Math.abs(((i / W) | 0) - ((cur / W) | 0)) < 2) continue;
              const sc = onward(i) + R() * 1.5;
              if (sc > bsc) { bsc = sc; best2 = i; }
            }
            if (best2 >= 0) { por[cur] = best2; por[best2] = cur; np++; vis[best2] = 1; fin[best2] = -1; path.push(best2); continue; }
          }
          break;
        }
        if (bridgeHit) { br[bn] = 1; nbr2++; push(bn, bd); push(nb(bn, bd), bd); continue; }
        if (vis[bn] === 1) { dbl[bn] = 1; nd++; }
        push(bn, bd);
      }
      // 끝을 다듬기: 마지막이 두 번째 방문·다리 재통과·포털 도착이면 떼어 낸다
      for (;;) {
        if (path.length < 2) break;
        const l = path[path.length - 1];
        if (dbl[l]) { path.pop(); vis[l] = 1; dbl[l] = 0; nd--; continue; }
        if (br[l]) { path.pop(); vis[l] = 1; br[l] = 0; nbr2--; continue; }
        if (por[l] >= 0 && path[path.length - 2] === por[l]) { path.pop(); vis[l] = 0; const e = por[l]; por[l] = -1; por[e] = -1; np--; continue; }
        break;
      }
      // 다리 앞뒤가 떼어지며 곧은 통과가 깨졌는지 확인(다리 다음 칸이 남아 있어야 함)
      let distinct = 0; for (let i = 0; i < N; i++) if (vis[i]) distinct++;
      const score = distinct + 6 * Math.min(nbr2, o.bridges || 0) + 6 * Math.min(np, o.portals || 0);
      if (!best || score > best.score) best = { path, vis, dbl, br, por, distinct, score, nd, nb: nbr2, np };
      if (distinct >= (o.cover || 0.85) * free && nbr2 >= Math.min(1, o.bridges || 0) && np >= Math.min(1, o.portals || 0)) break;
    }
    if (!best || best.path.length < 4) return null;
    // 격자 만들기 + 테두리 다듬기
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let i = 0; i < N; i++) if (best.vis[i]) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const W2 = x1 - x0 + 1, H2 = y1 - y0 + 1;
    const map = i => (((i / W) | 0) - y0) * W2 + (i % W - x0);
    const g = [];
    let pairNo = 0; const pch = {};
    for (let i = 0; i < N; i++) if (best.por[i] >= 0 && pch[i] == null) { pch[i] = pch[best.por[i]] = 'pq'[pairNo++] || '.'; }
    for (let y = 0; y < H2; y++) { g.push([]); for (let x = 0; x < W2; x++) { const i = (y + y0) * W + (x + x0); g[y].push(!best.vis[i] ? '#' : best.dbl[i] ? '2' : best.br[i] ? 'h' : pch[i] || '.'); } }
    const path = best.path.map(map);
    const s = path[0], e = path[path.length - 1];
    g[(s / W2) | 0][s % W2] = 'S'; g[(e / W2) | 0][e % W2] = 'E';
    return { g, W: W2, H: H2, path, nd: best.nd, nb: best.nb, np: best.np };
  }

  const toRows = g => g.map(r => r.join(''));

  // spec: {w,h,holes,cells:[a,b], dbl, bridge, portal, arrow, ice, num, door, key:[min,max], colors, max, minH}
  function genLevel(spec, R, lim) {
    lim = Object.assign({ node: 250000, sample: 7, tries: 120, deadline: 0 }, lim || {});
    const CAPC = 400;
    for (let at = 0; at < lim.tries; at++) {
      if (lim.deadline && Date.now() > lim.deadline) return null;
      const W = rint(R, spec.w[0], spec.w[1]), H = rint(R, spec.h[0], spec.h[1]);
      const holes = spec.holes ? rint(R, spec.holes[0], spec.holes[1]) : 0;
      const b = randomPath(W, H, R, { holes, doubles: spec.dbl ? spec.dbl[1] : 0, pD: spec.pD || 0.4, bridges: spec.bridge ? spec.bridge[1] : 0, portals: spec.portal ? spec.portal[1] : 0, cover: spec.cover || 0.9 });
      if (!b) continue;
      if (spec.dbl && b.nd < spec.dbl[0]) continue;
      if (spec.bridge && b.nb < spec.bridge[0]) continue;
      if (spec.portal && b.np < spec.portal[0]) continue;
      const g = b.g, path = b.path;
      let cells = 0; for (const r of g) for (const c of r) if (c !== '#') cells++;
      if (spec.cells && (cells < spec.cells[0] || cells > spec.cells[1])) continue;
      if (cells < (1 - (spec.maxWall || 0.25)) * b.W * b.H) continue;
      const P0 = parse(toRows(g));
      if (!validPath(P0, path)) continue; // 생성한 길이 규칙에 맞는지(안전장치)
      const r0 = solve(P0, { limit: CAPC, nodeLimit: lim.node });
      let cnt = r0.aborted ? 1e9 : r0.count; // 너무 열려 있어 셀 수 없으면 '아주 많음'으로 두고 특성으로 줄인다
      const W2 = b.W, at2 = i => g[(i / W2) | 0][i % W2];
      const set = (i, c) => { g[(i / W2) | 0][i % W2] = c; };
      const occ = {}; path.forEach(i => { occ[i] = (occ[i] || 0) + 1; });
      const want = { arrow: spec.arrow || [0, 0], ice: spec.ice || [0, 0], num: spec.num || [0, 0], door: spec.door || [0, 0], key: spec.key || [0, 0], trim: spec.trim || [0, 4], sand: spec.sand || [0, 0] };
      const have = { arrow: 0, ice: 0, num: 0, door: 0, key: 0, trim: 0, sand: 0 };
      const colorAt = [-1, -1]; // 버튼의 경로 위치
      let numIdx = []; // 번호 칸의 경로 위치(오름차순)
      const adj = (a, c) => Math.abs(a % W2 - c % W2) + Math.abs(((a / W2) | 0) - ((c / W2) | 0)) === 1;
      const plainAt = k => k > 0 && k < path.length - 1 && at2(path[k]) === '.' && occ[path[k]] === 1;
      let L = path.length;
      const dir = (a, c) => { const d = c - a; return d === -W2 ? 0 : d === 1 ? 1 : d === W2 ? 2 : 3; };
      const straight = k => adj(path[k - 1], path[k]) && adj(path[k], path[k + 1]) && dir(path[k - 1], path[k]) === dir(path[k], path[k + 1]);
      function candidate(kind) {
        for (let t = 0; t < 30; t++) {
          if (kind === 'trim') { // 출발이나 출구 한 칸을 구멍으로 만들어 끝점을 옮긴다
            if (L - 1 <= (spec.cells ? spec.cells[0] : 8)) return null;
            if (R() < 0.5) { if (!plainAt(1) || colorAt.some(v => v >= 0) || numIdx.length || have.sand || !adj(path[0], path[1])) continue; return [[path[0], '#'], [path[1], 'S']]; }
            if (!plainAt(L - 2) || !adj(path[L - 2], path[L - 1])) continue;
            return [[path[L - 1], '#'], [path[L - 2], 'E']];
          }
          if (kind === 'arrow' || kind === 'ice') {
            const k = rint(R, 1, L - 2);
            if (!plainAt(k) || !straight(k)) continue;
            if (kind === 'ice' && (at2(path[k + 1]) === 'E' && false)) continue;
            return [[path[k], kind === 'ice' ? 'i' : ARROWS[dir(path[k], path[k + 1])]]];
          }
          if (kind === 'sand') {
            const k = rint(R, 3, L - 3);
            if (!plainAt(k)) continue;
            return [[path[k], sandCh(k + rint(R, 0, 2))]];
          }
          if (kind === 'num') {
            if (numIdx.length >= NUMS.length) return null;
            const k = rint(R, 1, L - 2);
            if (!plainAt(k)) continue;
            const idx = numIdx.concat(k).sort((x, y) => x - y);
            return idx.map((j, n) => [path[j], NUMS[n]]);
          }
          if (kind === 'door') {
            const colors = spec.colors || 1;
            let c = colorAt[0] < 0 ? 0 : (colors > 1 && colorAt[1] < 0 && R() < 0.5 ? 1 : (R() < 0.5 || colors < 2 || colorAt[1] < 0 ? 0 : 1));
            if (colorAt[c] >= 0) {
              const j = rint(R, colorAt[c] + 2, L - 2);
              if (!plainAt(j)) continue;
              return [[path[j], 'AB'[c]]];
            }
            const i = rint(R, 1, L - 4), j = rint(R, i + 2, L - 2);
            if (!plainAt(i) || !plainAt(j)) continue;
            return [[path[i], 'ab'[c]], [path[j], 'AB'[c]]];
          }
          if (kind === 'key') {
            const i = rint(R, 1, L - 4), j = rint(R, i + 2, L - 2);
            if (!plainAt(i) || !plainAt(j)) continue;
            return [[path[i], 'k'], [path[j], 'L']];
          }
        }
        return null;
      }
      let fail = false;
      for (let guard = 0; guard < 16; guard++) {
        const mand = Object.keys(want).filter(k => have[k] < want[k][0]);
        let kinds = mand;
        if (!mand.length) {
          if (cnt <= spec.max) break;
          kinds = Object.keys(want).filter(k => have[k] < want[k][1]);
          if (!kinds.length) { fail = true; break; }
        }
        let best = null;
        for (let sIdx = 0; sIdx < lim.sample; sIdx++) {
          const kind = kinds[Math.floor(R() * kinds.length)];
          const e = candidate(kind);
          if (!e) continue;
          const old = e.map(([i]) => at2(i));
          e.forEach(([i, c]) => set(i, c));
          const r = solve(parse(toRows(g)), { limit: Math.min(cnt, CAPC), nodeLimit: lim.node });
          e.forEach(([i], k) => set(i, old[k]));
          if (r.aborted) continue;
          if (!best || r.count < best.cnt) best = { cnt: r.count, e, kind };
        }
        if (!best || (!mand.length && best.cnt >= cnt)) { fail = true; break; }
        best.e.forEach(([i, c]) => {
          set(i, c);
          if (c === 'a' || c === 'b') colorAt[c === 'a' ? 0 : 1] = path.indexOf(i);
        });
        if (best.kind === 'num') numIdx = best.e.map(([i]) => path.indexOf(i));
        if (best.kind === 'trim') {
          if (best.e[1][1] === 'S') { path.shift(); colorAt.forEach((v, k) => { if (v >= 0) colorAt[k] = v - 1; }); } else path.pop();
          L = path.length;
        }
        have[best.kind] += 1;
        cnt = best.cnt;
      }
      if (fail || cnt > spec.max) continue;
      const P = parse(toRows(g));
      const fin = solve(P, { limit: 1000, nodeLimit: lim.node * 2 });
      if (fin.aborted || fin.count > spec.max || fin.count < 1) continue;
      const hw = solve(P, { limit: 1e9, weak: true, nodeLimit: lim.hnode || 2e6 });
      const h = Math.round(hw.nodes / fin.count);
      if (spec.minH && h < spec.minH) continue;
      return { g: toRows(g), n: fin.count, d: fin.nodes, h, sol: path };
    }
    return null;
  }
  // 경로가 규칙대로 한 걸음씩 이어지는지(포털·얼음 묶음 포함) 확인
  function validPath(P, path) {
    const st = newState(P);
    let i = 1;
    while (i < path.length) {
      const d = dirOf(P, st.pos, path[i]);
      if (d < 0) return false;
      const r = step(P, st, path[i], d);
      if (!r.seq) return false;
      for (const c of r.seq) if (path[i++] !== c) return false;
    }
    return st.pos === P.exit && st.filled === P.total;
  }

  // 무한 모드·오늘의 퍼즐 스펙 (정답 1개, 판이 클수록·특성이 섞일수록 어려움)
  const KINDS = ['dbl', 'arrow', 'door', 'key', 'num', 'portal', 'bridge', 'ice'];
  function setKind(spec, f) {
    if (f === 'dbl') spec.dbl = [1, 2];
    if (f === 'arrow') spec.arrow = [1, 3];
    if (f === 'door') { spec.door = [1, 2]; spec.colors = 2; }
    if (f === 'key') spec.key = [1, 2];
    if (f === 'num') spec.num = [2, 4];
    if (f === 'portal') spec.portal = [1, 1];
    if (f === 'bridge') spec.bridge = [1, 2];
    if (f === 'ice') spec.ice = [1, 3];
    if (f === 'sand') spec.sand = [1, 3];
    return spec;
  }
  function addKinds(spec, R, kinds, pool) {
    pool = (pool || KINDS).slice();
    for (let k = 0; k < kinds; k++) setKind(spec, pool.splice(Math.floor(R() * pool.length), 1)[0]);
    return spec;
  }
  function endlessSpec(n, R) {
    const w = 6 + Math.min(2, Math.floor((n - 1) / 6));
    const h = Math.min(9, w + 1 + (n > 10 ? 1 : 0));
    const spec = { w: [w - 1, w], h: [h - 1, h], holes: [1, 4], cells: [26, 72], max: 1, minH: Math.round(Math.pow(10, 1.9 + Math.min(1.2, n * 0.05))) };
    return addKinds(spec, R, n < 3 ? 0 : n < 8 ? 1 : 2);
  }

  // 회전·뒤집기(t: 0~7) — 화살표 방향도 함께 바꾼다
  function transform(rows, t) {
    let g = rows.map(r => r.split(''));
    const rot = g2 => { const h = g2.length, w = g2[0].length, o = []; for (let x = 0; x < w; x++) { o.push([]); for (let y = h - 1; y >= 0; y--) o[x].push(g2[y][x]); } return o.map(r => r.map(c => ARROWS.includes(c) ? ARROWS[(ARROWS.indexOf(c) + 1) & 3] : c)); };
    if (t & 4) g = g.map(r => r.reverse().map(c => c === '>' ? '<' : c === '<' ? '>' : c));
    for (let k = 0; k < (t & 3); k++) g = rot(g);
    return g.map(r => r.join(''));
  }

  // 묶음 판 고르기: c번 근처에서 최근에 나온 판(used)을 빼고 하나. 후보가 없으면 범위를 넓힌다
  function pickNear(L, c, w, used, rand, prefer) {
    const skip = new Set(used);
    for (; ; w += 5) {
      const lo = Math.max(0, c - w), hi = Math.min(L - 1, c + w), opts = [];
      for (let i = lo; i <= hi; i++) if (!skip.has(i)) opts.push(i);
      const good = prefer ? opts.filter(prefer) : opts, from = good.length ? good : opts;
      if (from.length) return from[Math.floor(rand() * from.length)];
      if (lo === 0 && hi === L - 1) return used.find(i => i >= 0 && i < L) || 0; // 모두 나왔으면 가장 오래된 판
    }
  }

  // 오늘의 퍼즐: 판 묶음을 난이도 순으로 일곱 토막 내어 월요일은 쉽게, 일요일은 어렵게 준다.
  // 토막 안의 판을 다 쓴 뒤에야 되풀이하므로 1년 넘게 겹치지 않는다. 묶음(pool.js)의 순서나 수를 바꾸면 지난 날짜의 판도 바뀌니 주의.
  const DAILY0 = '2026-12-01', DAILY1 = '2026-12-24', DAILY2 = '2027-01-04'; // DAILY1 전날까지는 예전 방식 그대로 둔다. DAILY2(월요일)부터 모래시계 판도 섞는다
  const dayNo = t => { const [y, m, d] = t.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
  function dailyOld(L, t) { const lo = Math.floor(L * 0.55); return { idx: lo + hashStr('day-' + t) % (L - lo), rot: hashStr('rot-' + t) % 8 }; }
  const dailyOrder = {};
  function dailyPick(L, t, ids) { // ids: DAILY2부터 쓸 판 번호(난이도 순)
    if (t < DAILY1) return dailyOld(L, t);
    if (ids && t >= DAILY2) return dailyNew(L, t, ids);
    const n = dayNo(t), wd = (n + 3) % 7, key = L + '/' + wd; // 1970-01-01은 목요일 → 월요일이 0
    if (!dailyOrder[key]) {
      const past = new Set(); // 예전 방식으로 이미 나온 판은 맨 뒤로
      for (let k = dayNo(DAILY0); k < dayNo(DAILY1); k++) past.add(dailyOld(L, new Date(k * 864e5).toISOString().slice(0, 10)).idx);
      const a = [], R = rng(hashStr('daily-' + wd));
      for (let i = Math.floor(wd * L / 7); i < Math.floor((wd + 1) * L / 7); i++) a.push(i);
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      dailyOrder[key] = a.filter(i => !past.has(i)).concat(a.filter(i => past.has(i)));
    }
    const a = dailyOrder[key], wk = Math.floor((n - dayNo(DAILY1)) / 7), idx = a[wk % a.length];
    return { idx, rot: (hashStr('rot-' + idx) + Math.floor(wk / a.length)) % 8 };
  }

  function dailyNew(L, t, ids) {
    const n = dayNo(t), wd = (n + 3) % 7, M = ids.length, key = 'new' + M + '/' + wd;
    if (!dailyOrder[key]) {
      const past = new Set(); // DAILY2 전에 이미 나온 판은 맨 뒤로
      for (let k = dayNo(DAILY0); k < dayNo(DAILY2); k++) past.add(dailyPick(L, new Date(k * 864e5).toISOString().slice(0, 10)).idx);
      const a = ids.slice(Math.floor(wd * M / 7), Math.floor((wd + 1) * M / 7)), R = rng(hashStr('daily2-' + wd));
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      dailyOrder[key] = a.filter(i => !past.has(i)).concat(a.filter(i => past.has(i)));
    }
    const a = dailyOrder[key], wk = Math.floor((n - dayNo(DAILY2)) / 7), idx = a[wk % a.length];
    return { idx, rot: (hashStr('rot-' + idx) + Math.floor(wk / a.length)) % 8 };
  }

  // 판 모음: 첫 묶음(p1) 뒤에 추가 묶음(p2)을 붙인다. 판 번호는 붙인 순서 그대로이고, 난이도 순서는 따로 둔다
  const DAY_N = 748; // 오늘의 퍼즐은 이 번호 앞의 판만 쓴다. 나중에 판을 덧붙여도 지난 날짜의 판이 바뀌지 않는다
  function makePool(p1, p2) {
    const list = p1.concat(p2 || []), N1 = p1.length, L = list.length;
    const order = list.map((_, i) => i).sort((a, b) => list[a][1] - list[b][1] || a - b), rank = [];
    order.forEach((id, r) => { rank[id] = r; });
    const at = q => rank[Math.round(q * (N1 - 1))]; // 첫 묶음에서 q(0~1) 자리의 난이도
    return {
      list, N1, L, order, rank, at,
      dayIds: order.filter(i => i < DAY_N && (i < N1 || /[\u0100-\u01ff]/.test(list[i][0].join('')))),
      // 무한 모드 n번째의 난이도 자리: 39판까지는 예전과 같고, 그 뒤로 200판쯤까지 가장 어려운 판 쪽으로 천천히 오른다
      endlessAt: n => { const a = at(Math.min(0.96, 0.03 + n * 0.024)); return n <= 39 ? a : Math.round(a + (L - 1 - a) * Math.min(1, (n - 39) / 160)); },
      endlessW: Math.max(6, Math.round(L * 0.05)), endlessKeep: 200, // 최근에 나온 판을 이만큼 기억해 되풀이를 미룬다. 더 늘리면 어려운 판이 바닥나 난이도가 내려간다
      pick: (c, w, used, rand, prefer) => order[pickNear(L, c, w, used.filter(i => i < L).map(i => rank[i]), rand, prefer && (r => prefer(order[r])))],
    };
  }

  const api = { ARROWS, NUMS, KINDS, sandCh, sandLeft, sandLate, parse, dirOf, newState, check, apply, step, snap, restore, passThrough, fromPath, trouble, solve, rng, rint, hashStr, randomPath, genLevel, validPath, setKind, addKinds, endlessSpec, transform, pickNear, dailyPick, makePool };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OSE = api;
})(typeof window !== 'undefined' ? window : this);

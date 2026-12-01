/*
 * Kronika search engine: word-level search for OCR text in old-orthography Croatian.
 * No dependencies. Works in the browser (window.KronikaSearch) and in Node (require).
 *
 * Match levels (each includes the ones before it):
 *   0  TOČNO     - the word exactly as typed (only upper/lower case ignored)
 *   1  OBLICI    - other word forms (padeži), with or without č/ć/š/ž/đ, old and new spelling
 *                  (viestnik ~ vjesnik, dvie ~ dvije, družtvo ~ društvo, sgodno ~ zgodno, gj/dj ~ đ)
 *   2  OCR       - also words the OCR probably misread (e/o/c, i/l/j/1, m/n/rn, h/b, one or two letters)
 *
 * Query syntax:  krapina   krap*   kr?pina   "gajev dom"   gaj krapina  (all words near each other)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KronikaSearch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TOKEN_RE = /[\p{L}\p{N}]+/gu;
  var QUERY_TOKEN_RE = /[\p{L}\p{N}*?]+/gu;
  var WINDOW = 30;            // max distance (in words) between words of an unquoted multi-word query
  var MAX_SUFFIX = 4;         // how many letters a word form may add after the stem
  var ENDINGS = ['ijem', 'ima', 'ama', 'ega', 'oga', 'emu', 'omu', 'iju', 'om', 'em', 'ih', 'im',
                 'oj', 'og', 'ah', 'ov', 'ev', 'a', 'e', 'i', 'o', 'u'];

  // ---------- normalisation ----------
  function lower(s) { return s.toLowerCase(); }

  // typists used letter o for zero and l for one: 19o2 -> 1902
  function fixNumber(k) {
    if (/\d/.test(k) && /^[0-9ol]+$/.test(k) && (k.match(/\d/g) || []).length >= 2)
      return k.replace(/o/g, '0').replace(/l/g, '1');
    return k;
  }
  function key0(raw) { return fixNumber(lower(raw)); }
  function fold(k) {
    return k.replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  function spelling(k) {
    k = k.replace(/gj/g, 'dj').replace(/ije/g, 'je').replace(/ie/g, 'je')
         .replace(/zt/g, 'st')        // družtvo -> društvo
         .replace(/stn/g, 'sn')       // viestnik -> vjesnik, mjestni -> mjesni, častnik -> časnik
         .replace(/bc/g, 'pc');       // obćina -> općina, uobće -> uopće
    k = k.replace(/^s(?=[bdgz])/, 'z');
    if (k === 'vu') k = 'u';                       // Kajkavian vu = u
    return k;
  }
  function key1(k0) { return spelling(fold(k0)); }
  function stem(k) {
    for (var i = 0; i < ENDINGS.length; i++) {
      var e = ENDINGS[i];
      if (k.length - e.length >= 3 && k.slice(-e.length) === e) return k.slice(0, -e.length);
    }
    return k;
  }
  // collapse letters a typewriter OCR confuses
  function skel(k) {
    return k.replace(/rn/g, 'm').replace(/[eoc]/g, 'o').replace(/[ilj1]/g, 'i')
            .replace(/m/g, 'n').replace(/h/g, 'b');
  }
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = new Array(b.length + 1), cur = new Array(b.length + 1), i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur[0] = i; var rowMin = i;
      for (j = 1; j <= b.length; j++) {
        var c = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
        if (cur[j] < rowMin) rowMin = cur[j];
      }
      if (rowMin > max) return max + 1;
      var t = prev; prev = cur; cur = t;
    }
    return prev[b.length];
  }
  // edit distance between a and the best prefix of b that leaves at most MAX_SUFFIX letters over
  function prefixLev(a, b, max) {
    if (b.length < a.length - max || b.length > a.length + max + MAX_SUFFIX) return max + 1;
    var prev = new Array(b.length + 1), cur = new Array(b.length + 1), i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur[0] = i; var rowMin = i;
      for (j = 1; j <= b.length; j++) {
        var c = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
        if (cur[j] < rowMin) rowMin = cur[j];
      }
      if (rowMin > max) return max + 1;
      var t = prev; prev = cur; cur = t;
    }
    var best = max + 1;
    for (j = Math.max(0, b.length - MAX_SUFFIX); j <= b.length; j++) if (prev[j] < best) best = prev[j];
    return best;
  }
  function formOf(k, st, q) {
    if (k === q) return true;
    if (st.length < 3 || k.lastIndexOf(st, 0) !== 0) return false;
    var suf = k.slice(st.length);
    return suf.length <= MAX_SUFFIX && (suf === '' || /^[aeiouj]/.test(suf));
  }
  // stems to try: Golubovec -> golubovec + golubovc (Golubovca, Golubovcu); Jurjevac -> jurjevc
  function stems(q) {
    var st = stem(q), out = [st];
    if (/[^aeiou][ea]c$/.test(st)) out.push(st.slice(0, -2) + 'c');
    return out;
  }
  function wildcardRe(p) {
    var s = p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    return new RegExp('^' + s + '$');
  }

  // ---------- index ----------
  function create(data) {
    var pages = data.pages;
    var T = { page: [], line: [], s: [], e: [], line2: [], e2: [], s2: [], k0: [], k1: [] };
    var pageFirst = [], pageEnd = [];
    var vocab0 = new Map(), vocab1 = new Map();

    function add(map, k, id) { var a = map.get(k); if (a) a.push(id); else map.set(k, [id]); }

    pages.forEach(function (pg, pi) {
      pageFirst.push(T.page.length);
      var lineToks = pg.l.map(function (l) {
        var out = [], m; TOKEN_RE.lastIndex = 0;
        while ((m = TOKEN_RE.exec(l[4]))) out.push([m.index, m.index + m[0].length, m[0]]);
        return out;
      });
      var skipFirst = false;
      for (var li = 0; li < pg.l.length; li++) {
        var text = pg.l[li][4], toks = lineToks[li];
        for (var ti = 0; ti < toks.length; ti++) {
          if (ti === 0 && skipFirst) continue;
          var t = toks[ti], raw = t[2], ln2 = -1, s2 = -1, e2 = -1;
          // word broken with a hyphen at the end of the line: join with the first word of the next line
          if (ti === toks.length - 1 && /^[-–¬=«~]$/.test(text.slice(t[1]).trim()) && /\p{L}$/u.test(raw) &&
              li + 1 < pg.l.length && lineToks[li + 1].length &&
              /^\p{Ll}/u.test(lineToks[li + 1][0][2]) && lineToks[li + 1][0][0] <= 2) {
            var n = lineToks[li + 1][0];
            raw = raw + n[2]; ln2 = li + 1; s2 = n[0]; e2 = n[1];
          }
          var id = T.page.length, k0 = key0(raw), k1 = key1(k0);
          T.page.push(pi); T.line.push(li); T.s.push(t[0]); T.e.push(t[1]);
          T.line2.push(ln2); T.s2.push(s2); T.e2.push(e2); T.k0.push(k0); T.k1.push(k1);
          add(vocab0, k0, id); add(vocab1, k1, id);
        }
        skipFirst = T.line2.length > 0 && T.line2[T.line2.length - 1] === li + 1 &&
                    T.page[T.page.length - 1] === pi;
      }
      pageEnd.push(T.page.length);
    });

    var keys1 = Array.from(vocab1.keys());
    var skels1 = null;   // built lazily for the OCR level

    // ---------- term expansion: token ids with a match type per token ----------
    function expandTerm(term, level) {
      var q0 = key0(term), out = [];
      var wild = /[*?]/.test(term);
      if (level === 0) {
        if (wild) {
          var re0 = wildcardRe(q0);
          vocab0.forEach(function (ids, k) { if (re0.test(k)) ids.forEach(function (id) { out.push([id, 0]); }); });
        } else (vocab0.get(q0) || []).forEach(function (id) { out.push([id, 0]); });
        return out;
      }
      var q1 = key1(q0), seen = new Set();
      function take(k, type) {
        if (seen.has(k)) return; seen.add(k);
        vocab1.get(k).forEach(function (id) {
          var t = T.k0[id] === q0 || (re0w && re0w.test(T.k0[id])) ? 0 : type;
          out.push([id, t]);
        });
      }
      var re0w = wild ? wildcardRe(q0) : null;
      if (wild) {
        var re1 = wildcardRe(q1);
        keys1.forEach(function (k) { if (re1.test(k)) take(k, 1); });
        return out;
      }
      var sts = stems(q1), st = sts[0];
      keys1.forEach(function (k) {
        for (var s = 0; s < sts.length; s++) if (formOf(k, sts[s], q1)) { take(k, 1); return; }
      });
      if (level >= 2 && q1.length >= 4) {
        if (!skels1) skels1 = keys1.map(skel);
        // letters allowed to differ beyond typical typewriter confusions
        var tol = q1.length >= 9 ? 2 : q1.length >= 6 ? 1 : 0, sst = skel(st), sq = skel(q1);
        for (var i = 0; i < keys1.length; i++) {
          var k = keys1[i];
          if (seen.has(k) || k.length < 3) continue;
          var sk = skels1[i], suf = sk.slice(sst.length);
          var confusionOnly = sk === sq || (sst.length >= 3 && sk.lastIndexOf(sst, 0) === 0 &&
                              suf.length <= MAX_SUFFIX && (suf === '' || /^[aoiu]/.test(suf)));
          if (confusionOnly) { take(k, 2); continue; }
          // real edits: only for rare words - a frequent word is a different word, not an OCR slip
          if (tol > 0 && vocab1.get(k).length <= 3 &&
              ((sk.length >= sst.length && prefixLev(sst, sk, tol) <= tol) || lev(sq, sk, tol) <= tol)) take(k, 2);
        }
      }
      return out;
    }

    // ---------- query parsing ----------
    function parse(query) {
      var clauses = [], rest = query.replace(/["„“”]([^"„“”]+)["„“”]/g, function (_, ph) {
        var terms = ph.match(QUERY_TOKEN_RE) || [];
        if (terms.length) clauses.push({ phrase: true, terms: terms });
        return ' ';
      });
      (rest.match(QUERY_TOKEN_RE) || []).forEach(function (t) {
        if (t.replace(/[*?]/g, '').length) clauses.push({ phrase: false, terms: [t] });
      });
      return clauses;
    }

    // occurrences of one clause: [startId, endId, type]
    function clauseOccurrences(cl, level) {
      var lists = cl.terms.map(function (t) {
        var m = new Map(); expandTerm(t, level).forEach(function (x) {
          var prev = m.get(x[0]); if (prev === undefined || x[1] < prev) m.set(x[0], x[1]);
        });
        return m;
      });
      var occ = [];
      lists[0].forEach(function (type, id) {
        var worst = type, ok = true;
        for (var j = 1; j < lists.length; j++) {
          var nid = id + j, tt = lists[j].get(nid);
          if (tt === undefined || T.page[nid] !== T.page[id]) { ok = false; break; }
          if (tt > worst) worst = tt;
        }
        if (ok) occ.push([id, id + lists.length - 1, worst]);
      });
      occ.sort(function (a, b) { return a[0] - b[0]; });
      return occ;
    }

    function nearest(occ, id) {          // occurrence in sorted list closest to token id
      var lo = 0, hi = occ.length - 1;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (occ[mid][0] < id) lo = mid + 1; else hi = mid; }
      var best = null, bd = Infinity;
      [lo - 1, lo].forEach(function (i) {
        if (i >= 0 && i < occ.length) { var d = Math.abs(occ[i][0] - id); if (d < bd) { bd = d; best = occ[i]; } }
      });
      return best ? { o: best, d: bd } : null;
    }

    function search(query, level) {
      var clauses = parse(query);
      if (!clauses.length) return { hits: [], clauses: clauses };
      var occs = clauses.map(function (c) { return clauseOccurrences(c, level); });
      var order = occs.map(function (o, i) { return i; }).sort(function (a, b) { return occs[a].length - occs[b].length; });
      var anchor = occs[order[0]], hits = [];
      anchor.forEach(function (a) {
        var spans = [[a[0], a[1]]], type = a[2], dist = 0;
        for (var j = 1; j < order.length; j++) {
          var n = nearest(occs[order[j]], a[0]);
          if (!n || n.d > WINDOW || T.page[n.o[0]] !== T.page[a[0]]) return;
          spans.push([n.o[0], n.o[1]]); dist += n.d; if (n.o[2] > type) type = n.o[2];
        }
        spans.sort(function (x, y) { return x[0] - y[0]; });
        hits.push({ page: T.page[a[0]], spans: spans, type: type, dist: dist, first: spans[0][0] });
      });
      // the same set of words can be reached from several anchors on one page - keep one
      var seen = new Set();
      hits = hits.filter(function (h) {
        var k = h.spans.map(function (s) { return s[0]; }).join(',');
        if (seen.has(k)) return false; seen.add(k); return true;
      });
      hits.sort(function (a, b) { return a.first - b.first; });
      return { hits: hits, clauses: clauses };
    }

    // ---------- presentation helpers ----------
    function groupByPage(hits, sortMode) {
      var map = new Map();
      hits.forEach(function (h) {
        var g = map.get(h.page);
        if (!g) { g = { page: h.page, hits: [], best: 9, first: h.first, score: 0 }; map.set(h.page, g); }
        g.hits.push(h); if (h.type < g.best) g.best = h.type;
      });
      var groups = Array.from(map.values());
      groups.forEach(function (g) {
        g.counts = [0, 0, 0]; g.hits.forEach(function (h) { g.counts[h.type]++; });
      });
      if (sortMode === 'best')
        groups.sort(function (a, b) {
          return a.best - b.best || (b.counts[a.best] - a.counts[a.best]) || a.first - b.first;
        });
      else groups.sort(function (a, b) { return a.first - b.first; });
      return groups;
    }

    function tokenRanges(id, type, acc) {      // per-line highlight ranges for one token
      (acc[T.line[id]] = acc[T.line[id]] || []).push([T.s[id], T.e[id], type]);
      if (T.line2[id] >= 0) (acc[T.line2[id]] = acc[T.line2[id]] || []).push([T.s2[id], T.e2[id], type]);
    }

    // {lineIndex: [[start, end, type], ...]} for all hits on one page
    function marksForHits(hits) {
      var acc = {};
      hits.forEach(function (h) {
        h.spans.forEach(function (sp) {
          for (var id = sp[0]; id <= sp[1]; id++) {
            var ty = h.type;
            tokenRanges(id, ty, acc);
          }
        });
      });
      Object.keys(acc).forEach(function (li) {
        var r = acc[li].sort(function (a, b) { return a[0] - b[0] || a[2] - b[2]; }), out = [];
        r.forEach(function (x) {
          var last = out[out.length - 1];
          if (last && x[0] <= last[1]) { last[1] = Math.max(last[1], x[1]); last[2] = Math.min(last[2], x[2]); }
          else out.push(x.slice());
        });
        acc[li] = out;
      });
      return acc;
    }

    function hitLines(h) {
      var ls = [];
      h.spans.forEach(function (sp) {
        for (var id = sp[0]; id <= sp[1]; id++) { ls.push(T.line[id]); if (T.line2[id] >= 0) ls.push(T.line2[id]); }
      });
      return ls;
    }

    // context windows: [{from, to}] line ranges, merged when they touch
    function snippetWindows(group, ctx) {
      var w = [];
      group.hits.forEach(function (h) {
        var ls = hitLines(h), a = Math.min.apply(null, ls), b = Math.max.apply(null, ls);
        w.push([Math.max(0, a - ctx), Math.min(pages[group.page].l.length - 1, b + ctx), a]);
      });
      w.sort(function (x, y) { return x[0] - y[0]; });
      var out = [];
      w.forEach(function (x) {
        var last = out[out.length - 1];
        if (last && x[0] <= last.to + 1) last.to = Math.max(last.to, x[1]);
        else out.push({ from: x[0], to: x[1], hitLine: x[2] });
      });
      return out;
    }

    // nearest newspaper masthead / dateline above a line (same page, else up to 4 photos back)
    function headerFor(pageIdx, line) {
      for (var p = pageIdx; p >= 0 && p >= pageIdx - 4; p--) {
        var hd = pages[p].hd; if (!hd) continue;
        for (var i = hd.length - 1; i >= 0; i--)
          if (p < pageIdx || hd[i][0] <= line) return { text: hd[i][1], page: p };
      }
      return null;
    }

    return {
      pages: pages, meta: data.meta || {}, tokenCount: T.page.length, vocabSize: vocab1.size,
      search: search, groupByPage: groupByPage, marksForHits: marksForHits, hitLines: hitLines,
      snippetWindows: snippetWindows, headerFor: headerFor, parse: parse,
      _debug: { T: T, expandTerm: expandTerm, key1: key1, stem: stem, skel: skel }
    };
  }

  return { create: create, key0: key0, key1: key1, stem: stem, skel: skel, LEVELS: ['točno', 'oblici i pravopis', 'moguća OCR greška'] };
});

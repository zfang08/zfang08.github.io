/* /creative. Behaviour ported from the main site's bundle (Home deck, nav pill, copy-email
   swap, Work strands, step-traced diagrams), in plain JS. Same constants and springs.
   Every page reads and navigates without this file. */
(function () {
  "use strict";
  var doc = document.documentElement;
  var REDUCE = "(prefers-reduced-motion: reduce)";
  var COARSE = "(pointer: coarse), (max-width: 720px)";
  var reduce = window.matchMedia(REDUCE);
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var pad2 = function (n) { return String(n).padStart(2, "0"); };
  function el(tag, cls, attrs, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    return e;
  }

  /* ------------------------------------------------------------------ springs */
  var SPR = {
    scale: { stiffness: 500, damping: 50 },
    slide: { stiffness: 500, damping: 40 },
    intro: { stiffness: 320, damping: 60, mass: 0.2 },
    line: { stiffness: 240, damping: 32, mass: 0.1 },
    scroll: { stiffness: 600, damping: 80 },
    swap: { stiffness: 280, damping: 32 }
  };
  var STEP = 1 / 120, MAXDT = 1 / 15;
  var loop = {
    instant: reduce.matches, springs: new Set(), frames: new Set(), raf: 0, last: 0, dirty: false,
    add: function (s) { this.springs.add(s); this.wake(); },
    subscribe: function (f) { var me = this; this.frames.add(f); return function () { me.frames.delete(f); }; },
    wake: function () {
      this.dirty = true;
      if (!this.raf && !document.hidden) { this.last = 0; this.raf = requestAnimationFrame(this.tick); }
    }
  };
  loop.tick = function (now) {
    loop.raf = 0;
    var dt = loop.last ? Math.min((now - loop.last) / 1e3, MAXDT) : STEP;
    for (loop.last = now; dt > 1e-6;) {
      var h = Math.min(STEP, dt);
      loop.springs.forEach(function (s) { s.step(h); });
      dt -= h;
    }
    loop.springs.forEach(function (s) { if (s.resting()) loop.springs.delete(s); });
    loop.dirty = false;
    var more = false;
    loop.frames.forEach(function (f) { if (f(now)) more = true; });
    if (more || loop.dirty || loop.springs.size) loop.raf = requestAnimationFrame(loop.tick);
    else loop.last = 0;
  };
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { cancelAnimationFrame(loop.raf); loop.raf = 0; } else loop.wake();
  });
  reduce.addEventListener("change", function () { loop.instant = reduce.matches; });
  function Spring(value, cfg, rest) {
    this.value = value; this.target = value; this.velocity = 0;
    this.k = cfg.stiffness; this.c = cfg.damping; this.m = cfg.mass || 1; this.rest = rest == null ? 1e-4 : rest;
  }
  Spring.prototype.resting = function () {
    return Math.abs(this.velocity) < this.rest && Math.abs(this.target - this.value) < this.rest;
  };
  Spring.prototype.set = function (v) { this.value = v; this.target = v; this.velocity = 0; };
  Spring.prototype.to = function (v) {
    if (v === this.target && this.resting()) return;
    this.target = v;
    if (loop.instant) this.set(v);
    loop.add(this);
  };
  Spring.prototype.step = function (dt) {
    var w = Math.sqrt(this.k / this.m);
    var n = Math.max(1, Math.ceil(Math.max(w * dt, (this.c / this.m) * dt) / 0.5));
    var h = dt / n;
    for (var i = 0; i < n; i++) {
      var a = (-this.k * (this.value - this.target) - this.c * this.velocity) / this.m;
      this.velocity += a * h; this.value += this.velocity * h;
    }
    if (this.resting()) { this.value = this.target; this.velocity = 0; }
  };

  /* ------------------------------------------------------------------ nav pill */
  var navList = document.querySelector(".nav-list");
  if (navList) {
    var movePill = function (t) {
      if (t) {
        navList.style.setProperty("--px", t.offsetLeft + "px");
        navList.style.setProperty("--pw", t.offsetWidth + "px");
        navList.style.setProperty("--po", "1");
      } else navList.style.setProperty("--po", "0");
    };
    var restPill = function () { movePill(navList.querySelector(".nav-link.active")); };
    navList.classList.add("nav-list-still");
    restPill();
    requestAnimationFrame(function () { navList.classList.remove("nav-list-still"); });
    navList.addEventListener("pointerleave", restPill);
    navList.querySelectorAll(".nav-link").forEach(function (a) {
      a.addEventListener("pointerenter", function () { movePill(a); });
      a.addEventListener("focus", function () { movePill(a); });
      a.addEventListener("blur", restPill);
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(restPill);
  }

  /* ------------------------------------------------------------------ title morph between pages */
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest && ev.target.closest("a.entry[data-slug]");
    if (!a) return;
    var slug = a.getAttribute("data-slug");
    var frame = a.closest(".deck-frame");
    var title = frame && frame.querySelector('.entry[data-slug="' + slug + '"] .entry-title');
    if (title) title.style.viewTransitionName = "title-" + slug;
  });

  /* ------------------------------------------------------------------ home deck */
  var Q = { frameW: 1200, frameH: 720, gap: 80, fitW: 1300, fitH: 1020, minScale: 0.2, floor: 0.6, zoomOut: 240 };
  var MM_SUB = 3, MM_PITCH = 10, MM_ROOM = 96, CROSS_R = 16;
  var deck = document.querySelector(".deck");

  function previews(root, rowSel, groupSel) {
    /* Fine pointers only. A row shows its project on hover or focus, in a panel that lives in viewport
       space (outside the scaled track) and follows the pointer on the deck's springs.
       Each project moves: a clip or a slow sequence of stills. Used by the home deck and the work list. */
    var GAP = 20, EDGE = 16, HOLD = 1400, FLIP = 420;
    var peek = el("div", "peek", { "aria-hidden": "true" }, '<div class="peek-in"></div>');
    document.body.appendChild(peek);
    var inner = peek.firstChild, items = new Map();
    var build = function (e) {
      if (items.has(e) || !e.hasAttribute("data-peek")) return items.get(e);
      var d = JSON.parse(e.getAttribute("data-peek")), node = el("div", "peek-item"), it = { node: node, d: d, timer: 0, i: 0 };
      if (d.video) {
        var v = el("video", "", { poster: d.poster, preload: reduce.matches ? "none" : "auto", playsinline: "", loop: "" });
        v.muted = true; if (d.pos) v.style.objectPosition = d.pos;
        v.appendChild(el("source", "", { src: d.video + ".webm", type: "video/webm" }));
        v.appendChild(el("source", "", { src: d.video + ".mp4", type: "video/mp4" }));
        node.appendChild(v); it.video = v;
      } else {
        it.imgs = [d.img].concat(d.seq || []).map(function (src) { var im = el("img", "", { alt: "", src: src, decoding: "async" }); node.appendChild(im); return im; });
        if (d.flip) { it.flip = el("div", "peek-flip", null, "<i></i>"); node.appendChild(it.flip); }
      }
      inner.appendChild(node); items.set(e, it); return it;
    };
    var start = function (it) {
      if (reduce.matches) return;
      if (it.video) { var p = it.video.play(); if (p && p.catch) p.catch(function () {}); }
      else if (it.flip) it.timer = setInterval(function () { it.i = (it.i + 1) % 11; it.flip.style.setProperty("--i", it.i); }, FLIP);
      else if (it.imgs.length > 1) it.timer = setInterval(function () {
        it.i = (it.i + 1) % it.imgs.length;
        it.imgs.forEach(function (im, k) { if (k) im.classList.toggle("is-on", k <= it.i); });
      }, HOLD);
    };
    var stop = function (it) {
      clearInterval(it.timer); it.timer = 0; it.i = 0;
      if (it.video) { it.video.pause(); try { it.video.currentTime = 0; } catch (x) {} }
      else { it.imgs.forEach(function (im) { im.classList.remove("is-on"); }); if (it.flip) it.flip.style.setProperty("--i", 0); }
    };
    (root.matches(groupSel) ? [root] : Array.prototype.slice.call(root.querySelectorAll(groupSel))).forEach(function (f) {
      var warm = function () { f.querySelectorAll(rowSel + "[data-peek]").forEach(build); };
      f.addEventListener("pointerenter", warm); f.addEventListener("focusin", warm);
    });

    var sx = new Spring(0, SPR.scale, 0.05), sy = new Spring(0, SPR.scale, 0.05), sp = new Spring(0, SPR.scale, 0.001);
    var row = null, cur = null, mode = null, mx = 0, my = 0, lx = NaN, ly = NaN, lp = NaN;
    var place = function (snap) {
      if (!row) return;
      var r = row.getBoundingClientRect(), w = peek.offsetWidth, h = peek.offsetHeight;
      var vw = doc.clientWidth, vh = window.innerHeight, x, y;
      if (mode === "focus") { x = r.right - w; y = r.bottom + GAP / 2; if (y + h > vh - EDGE) y = r.top - GAP / 2 - h; }
      else {
        x = mx + GAP; if (x + w > vw - EDGE) x = mx - GAP - w;
        y = Math.max(my + GAP, r.bottom + GAP / 2); if (y + h > vh - EDGE) y = Math.min(my - GAP, r.top - GAP / 2) - h;
      }
      x = clamp(x, EDGE, vw - EDGE - w); y = clamp(y, EDGE, vh - EDGE - h);
      if (snap || reduce.matches) { sx.set(x); sy.set(y); loop.wake(); } else { sx.to(x); sy.to(y); }
    };
    loop.subscribe(function () {
      if (row && mode === "focus") place(false);
      if (sx.value !== lx || sy.value !== ly) {
        lx = sx.value; ly = sy.value;
        peek.style.transform = "translate3d(" + lx.toFixed(1) + "px, " + ly.toFixed(1) + "px, 0)";
      }
      if (sp.value !== lp) {
        lp = sp.value;
        var v = clamp(lp, 0, 1);
        inner.style.opacity = v.toFixed(3);
        inner.style.transform = "scale(" + (0.94 + 0.06 * lp).toFixed(4) + ")";
        peek.style.visibility = v > 0.004 ? "visible" : "hidden";
        if (v <= 0.004 && !row && cur) { stop(cur); cur.node.classList.remove("is-on"); cur = null; }
      }
      return !!row && mode === "focus";
    });
    var mark = function (e, on) {
      e.classList.toggle("is-on", on);
      var list = e.closest(".index"); if (list) list.classList.toggle("has-on", on);
    };
    var show = function (e, m) {
      if (row && row !== e) mark(row, false);
      mark(e, true);
      var it = build(e);
      if (!it) { row = null; sp.to(0); return; }
      var fresh = sp.target === 0 && sp.value < 0.05;
      row = e; mode = m;
      if (cur !== it) {
        if (cur) { stop(cur); cur.node.classList.remove("is-on"); }
        cur = it; it.node.classList.add("is-on"); start(it);
      }
      place(fresh);
      sp.to(1);
    };
    var hide = function (e) {
      mark(e, false);
      if (row === e) { row = null; sp.to(0); }
    };
    root.querySelectorAll(rowSel).forEach(function (e) {
      e.addEventListener("pointerenter", function (ev) { if (ev.pointerType === "touch") return; mx = ev.clientX; my = ev.clientY; hasPtr = true; if (!scrolling) show(e, "pointer"); });
      e.addEventListener("pointermove", function (ev) { if (row !== e || mode !== "pointer") return; mx = ev.clientX; my = ev.clientY; place(false); });
      e.addEventListener("pointerleave", function () { hide(e); });
      e.addEventListener("focus", function () { if (e.matches(":focus-visible")) show(e, "focus"); });
      e.addEventListener("blur", function () { hide(e); });
    });
    /* Rows sliding under a still pointer would otherwise open, start and close a preview on
       every scroll frame. While the page moves the panel stays shut; it reopens once at rest. */
    var scrolling = false, hasPtr = false, idle = 0;
    window.addEventListener("pointermove", function (ev) { if (ev.pointerType !== "touch") { mx = ev.clientX; my = ev.clientY; hasPtr = true; } }, { passive: true });
    document.addEventListener("pointerleave", function () { hasPtr = false; });
    window.addEventListener("scroll", function () {
      scrolling = true;
      if (row && mode === "pointer") hide(row);
      clearTimeout(idle);
      idle = setTimeout(function () {
        scrolling = false;
        if (!hasPtr) return;
        var under = document.elementFromPoint(mx, my);
        under = under && under.closest(rowSel);
        if (under && root.contains(under)) show(under, "pointer");
      }, 140);
    }, { passive: true });
  }

  function stageChrome(slots, n) {
    /* The parts the main site renders only in stage mode. */
    deck.insertBefore(el("div", "deck-ghost", { "aria-hidden": "true" }), deck.firstChild);
    slots.forEach(function (slot, i) {
      slot.querySelector(".deck-label").appendChild(el("span", "deck-label-bp mono", { "aria-hidden": "true" },
        pad2(i) + " / " + pad2(n - 1) + '<span class="deck-label-dim">' + Q.frameW + " × " + slot.dataset.h + "</span>"));
      var frame = slot.querySelector(".deck-frame");
      frame.appendChild(el("div", "deck-guides", { "aria-hidden": "true" }));
      var word = frame.querySelector(".deck-word");
      if (word) {
        var text = word.textContent;
        word.appendChild(el("span", "deck-word-probe"));
        slot.appendChild(el("div", "deck-word deck-word-ghost", { "aria-hidden": "true" }, text));
      }
      slot.appendChild(el("div", "deck-dim", { "aria-hidden": "true" }, '<span class="mono">' + slot.dataset.h + "</span>"));
    });
    var ticks = "";
    for (var t = 0; t < (n - 1) * MM_SUB + 1; t++) ticks += t % MM_SUB === 0 ? '<i class="is-major"></i>' : "<i></i>";
    var items = slots.map(function (slot, i) {
      return '<li style="--i: ' + i + '"><button type="button" class="deck-mm-hit"><span aria-hidden="true" class="deck-mm-num mono">' +
        pad2(i) + '</span><span class="deck-mm-name">' + slot.dataset.label + "</span></button></li>";
    }).join("");
    deck.appendChild(el("div", "deck-veil", { "aria-hidden": "true" }));
    deck.appendChild(el("nav", "deck-minimap", { "aria-label": "Sections" },
      '<div aria-hidden="true" class="deck-mm-ticks">' + ticks + '</div><div aria-hidden="true" class="deck-mm-ticks is-ink">' + ticks +
      '</div><div aria-hidden="true" class="deck-mm-tracker"></div><ol class="deck-mm-list">' + items + "</ol>"));
    deck.appendChild(el("button", "deck-cross", { type: "button", "aria-pressed": "false", "aria-label": "Blueprint", title: "Blueprint (D)" },
      '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M0 10H20M10 0V20"/></svg>'));
    deck.appendChild(el("span", "deck-cross-ring", { "aria-hidden": "true" }));
    deck.appendChild(el("div", "deck-read mono", { "aria-hidden": "true" }, '<span data-read="k"></span><span data-read="y"></span>'));
    deck.appendChild(el("div", "deck-axes", { "aria-hidden": "true" }));
  }

  function initStage() {
    var slots = Array.prototype.slice.call(deck.querySelectorAll(".deck-slot"));
    var n = slots.length;
    doc.classList.add("home-stage");
    deck.classList.remove("is-flow"); deck.classList.add("is-stage");
    stageChrome(slots, n);

    var ghost = deck.querySelector(".deck-ghost"), track = deck.querySelector(".deck-track");
    var words = slots.map(function (s) { return s.querySelectorAll(".deck-word"); });
    var labels = slots.map(function (s) { return s.querySelector(".deck-label"); });
    var mm = deck.querySelector(".deck-minimap"), hits = Array.prototype.slice.call(mm.querySelectorAll(".deck-mm-hit"));
    var cross = deck.querySelector(".deck-cross");
    var readK = deck.querySelector('[data-read="k"]'), readY = deck.querySelector('[data-read="y"]');
    var first = slots[0].querySelector(".deck-frame");
    var lines = Array.prototype.slice.call(first.querySelectorAll("[data-line] > *"));

    /* Frame geometry in design pixels. The main site's frames are all 720 high, so its
       centres are i * (720 + 80); here each frame has its own height. */
    var H = slots.map(function (s) { return +s.dataset.h; });
    var C = [], y = 0;
    H.forEach(function (h, i) { C[i] = y + h / 2 - H[0] / 2; y += h + Q.gap; });

    var g = { vw: 0, vh: 0, nav: 64, stageH: 0, d: 1, floor: Q.floor, max: 0 };
    var over = slots.map(function () { return 0; });
    var scale = new Spring(1, SPR.scale);
    var slide = slots.map(function () { return new Spring(0, SPR.slide, 0.01); });
    var scroll = new Spring(0, SPR.scroll, 0.5);
    var driving = false, drivenY = -1, zoom = 1, blueprint = false;

    var intro = !sessionStorage.getItem("creative-intro") && !reduce.matches && window.scrollY <= 0;
    sessionStorage.setItem("creative-intro", "1");
    var introS = new Spring(intro ? 0 : 1, SPR.intro);
    var lineS = lines.map(function () { return new Spring(intro ? 1 : 0, SPR.line); });
    var timers = [];
    if (intro) {
      deck.setAttribute("data-intro", "");
      introS.to(1);
      lineS.forEach(function (s, i) { timers.push(setTimeout(function () { s.to(0); }, (0.2 + 0.1 * i) * 1e3)); });
    }
    function cancelIntro() {
      if (deck.hasAttribute("data-cancel-animation")) return;
      deck.setAttribute("data-cancel-animation", "");
      timers.forEach(clearTimeout);
      introS.set(1); lineS.forEach(function (s) { s.set(0); });
    }

    function measureWords() {
      var ctx = document.createElement("canvas").getContext("2d");
      slots.forEach(function (slot, i) {
        var w = words[i][0], frame = slot.querySelector(".deck-frame");
        if (!w || !ctx) return;
        var cs = getComputedStyle(w), text = w.textContent || "";
        ctx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
        var a = ctx.measureText(text.charAt(0)), z = ctx.measureText(text.charAt(text.length - 1));
        var ls = parseFloat(cs.letterSpacing) || 0;
        var left = -a.actualBoundingBoxLeft;
        var right = w.offsetWidth - z.width - ls + z.actualBoundingBoxRight;
        var pad = parseFloat(getComputedStyle(frame).getPropertyValue("--f-pad")) || 0;
        over[i] = Math.max(0, right - left - (frame.clientWidth - 2 * pad));
        var probe = w.querySelector(".deck-word-probe");
        slot.style.setProperty("--word-x", (pad - left).toFixed(2) + "px");
        if (probe) slot.style.setProperty("--word-base", w.offsetHeight - probe.offsetTop + "px");
        slot.style.setProperty("--word-overflow", over[i].toFixed(0));
      });
    }
    function layout() {
      g.vw = doc.clientWidth; g.vh = window.innerHeight;
      g.nav = parseFloat(getComputedStyle(doc).getPropertyValue("--nav-height")) || 64;
      g.stageH = g.vh - g.nav;
      g.d = Math.max(Q.minScale, Math.min(0.75 * g.vw / Q.frameW, 0.88 * g.stageH / Q.frameH));
      g.floor = reduce.matches ? g.d : g.d * 2 / 3;
      g.max = Math.round(g.floor * C[n - 1]);
      doc.style.setProperty("--deck-d", g.d.toFixed(5));
      ghost.style.height = g.vh + g.max + "px";
      zoom = window.scrollY > 0 ? g.floor : g.d;
      scale.set(zoom);
      measureWords();
      deck.classList.add("is-ready");
      loop.wake();
    }
    function goTo(i) {
      var yy = Math.min(g.max, i <= 0 ? 0 : Math.round(g.floor * C[i]));
      if (reduce.matches) window.scrollTo(0, yy);
      else { if (!driving) { scroll.set(window.scrollY); driving = true; } scroll.to(yy); }
    }
    function release() { driving = false; }

    var px = -1, py = -1;
    function crossHit() {
      var cx = g.vw / 2, cy = g.nav + g.stageH / 2;
      if (Math.abs(px - cx) > CROSS_R || Math.abs(py - cy) > CROSS_R) { cross.style.pointerEvents = ""; return; }
      cross.style.pointerEvents = "none";
      var under = document.elementFromPoint(px, py);
      under = under && under.closest('a, button, input, select, textarea, [tabindex], [role="slider"], canvas');
      cross.style.pointerEvents = under ? "none" : "";
    }
    function onPointer(e) { px = e.clientX; py = e.clientY; crossHit(); }
    function onScroll() {
      var s = window.scrollY;
      if (driving && Math.abs(s - drivenY) > 2) release();
      if (s <= 0) zoom = g.d;
      else {
        var t = Math.min(1, s / Q.zoomOut);
        zoom = Math.max(g.floor, Math.min(zoom, g.d - (g.d - g.floor) * t * t));
        cancelIntro();
      }
      scale.to(zoom);
      settled = false;
      clearTimeout(idleT);
      idleT = setTimeout(function () { settled = true; if (px >= 0) crossHit(); loop.wake(); }, 160);
      if (!willChange) { willChange = true; track.style.willChange = "transform"; }
      loop.wake();
    }

    var lastY = NaN, lastK = NaN, cur = -1, lastMM = "", lastSlide = slots.map(function () { return NaN; });
    var willChange = false, settled = true, idleT = 0, lastIntro = NaN, lastLine = lines.map(function () { return NaN; });
    function frame() {
      if (driving) {
        window.scrollTo(0, Math.round(scroll.value));
        drivenY = window.scrollY;
        if (scroll.resting()) driving = false;
      }
      var s = window.scrollY, k = scale.value;
      if (s !== lastY || k !== lastK) track.style.transform = "translate3d(0, " + -s + "px, 0) scale(" + k.toFixed(5) + ")";
      if (k !== lastK) {
        var ks = k.toFixed(5);
        labels.forEach(function (l) { if (l) l.style.setProperty("--lk", ks); });
        if (!willChange) { willChange = true; track.style.willChange = "transform"; }
        var room = (g.vw - Q.frameW * k) / 2 >= MM_ROOM;
        if (mm.classList.contains("is-away") === room) mm.classList.toggle("is-away", !room);
      }
      slots.forEach(function (slot, i) {
        if (!over[i]) return;
        var half = g.stageH / 2 + (k * H[i]) / 2;
        var off = -s + k * C[i];
        var p = reduce.matches ? 0 : clamp((half - off) / (2 * half), 0, 1);
        slide[i].to(p * over[i]);
        var v = slide[i].value;
        if (v !== lastSlide[i]) {
          lastSlide[i] = v;
          var tr = "translate3d(" + (-v).toFixed(2) + "px, 0, 0)";
          words[i].forEach(function (w) { w.style.transform = tr; });
        }
      });
      /* Ruler: one major tick per frame; the tracker sits on tick i when frame i is centred. */
      var pos = 0;
      if (g.max) {
        var sy = clamp(s, 0, g.max);
        for (var i = 0; i < n - 1; i++) {
          var a = g.floor * C[i], b = g.floor * C[i + 1];
          if (sy >= a) pos = i + clamp((sy - a) / (b - a), 0, 1);
        }
      }
      var mmY = (pos * MM_SUB * MM_PITCH).toFixed(2);
      if (mmY !== lastMM) { lastMM = mmY; mm.style.setProperty("--mm-y", mmY + "px"); }
      var at = s / k, best = 0;
      for (var j = 1; j < n; j++) if (Math.abs(C[j] - at) <= Math.abs(C[best] - at)) best = j;
      if (best !== cur) {
        if (hits[cur]) hits[cur].removeAttribute("aria-current");
        hits[best].setAttribute("aria-current", "true");
        cur = best;
      }
      if (blueprint) {
        readK.textContent = "× " + k.toFixed(3);
        readY.textContent = "y " + Math.round(s).toLocaleString("en-US") + " / " + g.max.toLocaleString("en-US");
      }
      if (introS.value !== lastIntro) {
        lastIntro = introS.value;
        first.style.transform = introS.value >= 1 ? "" : "scale(" + introS.value.toFixed(4) + ")";
      }
      lines.forEach(function (ln, i) {
        var v = lineS[i].value;
        if (v !== lastLine[i]) { lastLine[i] = v; ln.style.transform = v <= 0 ? "" : "translate3d(0, " + (v * 100).toFixed(2) + "%, 0)"; }
      });
      if (willChange && settled && scale.resting()) { willChange = false; track.style.willChange = ""; track.style.setProperty("--k", k.toFixed(5)); }
      lastY = s; lastK = k;
      return driving;
    }

    function setBlueprint(on) {
      blueprint = on;
      if (on) deck.setAttribute("data-blueprint", ""); else deck.removeAttribute("data-blueprint");
      cross.setAttribute("aria-pressed", String(on));
      loop.wake();
    }
    cross.addEventListener("click", function () { setBlueprint(!blueprint); });
    window.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      var t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === "Escape" && blueprint) setBlueprint(false);
      else if (e.key === "d" || e.key === "D") setBlueprint(!blueprint);
    });
    hits.forEach(function (b, i) { b.addEventListener("click", function () { goTo(i); }); });
    track.addEventListener("focusin", function (e) {
      if (!e.target.matches(":focus-visible")) return;
      var slot = e.target.closest("[data-frame]");
      if (slot) goTo(+slot.dataset.frame);
    });

    layout();
    if (window.scrollY > 0) cancelIntro();
    loop.subscribe(frame);
    var rs = 0;
    window.addEventListener("resize", function () { cancelAnimationFrame(rs); rs = requestAnimationFrame(layout); });
    var refit = function () { measureWords(); lastSlide.fill(NaN); loop.wake(); };
    if (document.fonts) { document.fonts.ready.then(refit); document.fonts.addEventListener("loadingdone", refit); }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchstart", release, { passive: true });
    loop.wake();
  }

  function initFlow() {
    /* Touch and narrow screens: frames stack in the page, and each giant word slides as its frame passes. */
    doc.classList.add("home-flow");
    if (reduce.matches) return;
    var items = [];
    deck.querySelectorAll(".deck-slot").forEach(function (slot) {
      var word = slot.querySelector(".deck-word");
      if (word) items.push({ frame: slot.querySelector(".deck-frame"), word: word, over: 0 });
    });
    var raf = 0;
    function place() {
      raf = 0;
      var vh = window.innerHeight;
      items.forEach(function (it) {
        var r = it.frame.getBoundingClientRect();
        var p = clamp((vh - r.top) / (vh + r.height), 0, 1);
        it.word.style.transform = "translate3d(" + (-p * it.over).toFixed(1) + "px, 0, 0)";
      });
    }
    function measure() {
      items.forEach(function (it) {
        var pad = parseFloat(getComputedStyle(it.frame).getPropertyValue("--f-pad")) || 0;
        it.over = Math.max(0, it.word.offsetWidth - (it.frame.clientWidth - 2 * pad));
      });
      place();
    }
    measure();
    if (document.fonts) document.fonts.ready.then(measure);
    window.addEventListener("scroll", function () { if (!raf) raf = requestAnimationFrame(place); }, { passive: true });
    window.addEventListener("resize", measure);
  }

  if (deck) {
    var coarse = window.matchMedia(COARSE);
    if (coarse.matches) initFlow(); else { initStage(); previews(deck, ".frame-kind .entry", ".frame-kind"); }
    coarse.addEventListener("change", function () { window.location.reload(); });
  }

  /* ------------------------------------------------------------------ copy email */
  var mail = document.querySelector("button.contact-email");
  if (mail) {
    var swapEl = mail.querySelector(".contact-swap"), live = document.querySelector(".contact-live");
    var address = mail.getAttribute("title"), swap = new Spring(0, SPR.swap), timer = 0, lastSwap = NaN;
    loop.subscribe(function () {
      if (swap.value !== lastSwap) { lastSwap = swap.value; swapEl.style.setProperty("--swap", swap.value.toFixed(4)); }
    });
    mail.addEventListener("click", function () {
      if (!navigator.clipboard || !navigator.clipboard.writeText) { window.location.href = "mailto:" + address; return; }
      navigator.clipboard.writeText(address).then(function () {
        swap.to(1);
        if (live) live.textContent = "Email address copied";
        clearTimeout(timer);
        timer = setTimeout(function () { swap.to(0); if (live) live.textContent = ""; }, 1000);
      }, function () { window.location.href = "mailto:" + address; });
    });
  }

  /* ------------------------------------------------------------------ work: strands index and filters */
  var strands = document.querySelector(".strands svg");
  var rows = document.querySelector(".work-rows");
  if (rows) {
    if (!window.matchMedia(COARSE).matches) previews(rows, ".row", ".work-rows");
    var items = Array.prototype.slice.call(rows.querySelectorAll(".work-item"));
    var label = document.getElementById("work-all-label");
    var clear = document.querySelector(".work-clear");
    var mfilters = Array.prototype.slice.call(document.querySelectorAll(".work-filter"));
    var active = null, hover = null;
    var matches = function (item, f) {
      if (!f) return true;
      if (f.by === "project") return item.dataset.slug === f.id;
      return (" " + item.dataset[f.by === "kind" ? "kinds" : "outputs"] + " ").indexOf(" " + f.id + " ") >= 0;
    };
    var same = function (a, b) { return !!a && !!b && a.by === b.by && a.id === b.id; };
    var paint = function () {
      var f = hover || active;
      var lit = f ? new Set(items.filter(function (i) { return matches(i, f); }).map(function (i) { return i.dataset.slug; })) : null;
      if (strands) {
        strands.querySelector(".strands-lines").classList.toggle("is-lit", !!lit);
        strands.querySelectorAll("[data-slug]").forEach(function (n) {
          n.classList.toggle("is-on", !!lit && lit.has(n.dataset.slug));
          n.classList.toggle("is-off", !!lit && !lit.has(n.dataset.slug));
        });
        strands.querySelectorAll(".strands-node").forEach(function (n) {
          var on = !lit || n.dataset.slugs.split(" ").some(function (s) { return lit.has(s); });
          n.classList.toggle("is-on", !!lit && on);
          n.classList.toggle("is-off", !!lit && !on);
          var mine = same(active, { by: n.dataset.by, id: n.dataset.id });
          n.classList.toggle("is-active", mine);
          n.setAttribute("aria-pressed", String(mine));
        });
      }
    };
    var setFilter = function (f) {
      if (f && !active) rows.style.minHeight = rows.offsetHeight + "px";
      if (!f) rows.style.minHeight = "";
      rows.classList.add("is-touched");
      active = f;
      var shown = 0;
      items.forEach(function (i) { var m = matches(i, f); i.hidden = !m; if (m) shown++; });
      label.innerHTML = f ? '<span class="work-label-on">' + f.label + "</span> · " + shown + " of " + items.length : "All work · " + items.length;
      if (clear) clear.hidden = !f;
      mfilters.forEach(function (b) {
        var id = b.getAttribute("data-mfilter");
        b.setAttribute("aria-pressed", String(id ? !!f && f.by === "kind" && f.id === id : !f));
      });
      paint();
    };
    if (clear) clear.addEventListener("click", function () { setFilter(null); });
    mfilters.forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-mfilter");
        if (!id || (active && active.by === "kind" && active.id === id)) setFilter(null);
        else setFilter({ by: "kind", id: id, label: b.querySelector(".work-filter-t").textContent });
      });
    });
    if (strands) {
      var setHover = function (f) { hover = f; paint(); };
      strands.addEventListener("pointerleave", function () { setHover(null); });
      strands.querySelectorAll(".strands-node").forEach(function (n) {
        var f = { by: n.dataset.by, id: n.dataset.id, label: n.dataset.label };
        var toggle = function () { setFilter(same(active, f) ? null : f); };
        n.addEventListener("pointerenter", function () { setHover(f); });
        n.addEventListener("focus", function () { setHover(f); });
        n.addEventListener("blur", function () { setHover(null); });
        n.addEventListener("click", toggle);
        n.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
      });
      strands.querySelectorAll(".strands-project, .strands-hitline").forEach(function (n) {
        var f = { by: "project", id: n.dataset.slug };
        n.addEventListener("pointerenter", function () { setHover(f); });
        n.addEventListener("focus", function () { setHover(f); });
        n.addEventListener("blur", function () { setHover(null); });
        if (n.classList.contains("strands-hitline")) n.addEventListener("click", function () { window.location.href = n.dataset.href; });
      });
    }
  }

  /* ------------------------------------------------------------------ step-traced diagrams */
  document.querySelectorAll("figure.dg").forEach(function (fig) {
    var steps = Array.prototype.slice.call(fig.querySelectorAll(".dg-step"));
    if (!steps.length) return;
    var parts = Array.prototype.slice.call(fig.querySelectorAll("[data-on]"));
    var pinned = null, hov = null;
    var draw = function () {
      var a = hov != null ? hov : pinned;
      parts.forEach(function (p) {
        var on = a != null && (" " + p.getAttribute("data-on") + " ").indexOf(" " + a + " ") >= 0;
        p.classList.toggle("is-on", a != null && on);
        p.classList.toggle("is-off", a != null && !on);
      });
      steps.forEach(function (s, i) {
        s.classList.toggle("is-on", a === i + 1);
        s.setAttribute("aria-pressed", String(pinned === i + 1));
      });
    };
    steps.forEach(function (s, i) {
      var k = i + 1;
      s.addEventListener("mouseenter", function () { hov = k; draw(); });
      s.addEventListener("mouseleave", function () { hov = null; draw(); });
      s.addEventListener("focus", function () { hov = k; draw(); });
      s.addEventListener("blur", function () { hov = null; draw(); });
      s.addEventListener("click", function () { pinned = pinned === k ? null : k; draw(); });
    });
    fig.querySelectorAll(".dg-badge[data-on]").forEach(function (b) {
      var k = +b.getAttribute("data-on").split(" ")[0];
      b.addEventListener("mouseenter", function () { hov = k; draw(); });
      b.addEventListener("mouseleave", function () { hov = null; draw(); });
    });
    var sc = fig.querySelector(".dg-scroll");
    if (sc && "ResizeObserver" in window) {
      var check = function () { sc.parentNode.classList.toggle("is-over", sc.scrollWidth > sc.clientWidth + 1); };
      new ResizeObserver(check).observe(sc); check();
    }
  });

  /* Wide diagrams without a narrow variant: fit to the column on small screens, full size on request. */
  document.querySelectorAll(".dg-zoomable .dg-zoom").forEach(function (b) {
    b.addEventListener("click", function () {
      var on = b.closest(".dg-zoomable").classList.toggle("is-zoomed");
      b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "Fit to screen" : "Zoom in";
    });
  });

  /* ------------------------------------------------------------------ clips and the demo video */
  function play(v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
  document.querySelectorAll("[data-clip]").forEach(function (clip) {
    var v = clip.querySelector("video"), btn = clip.querySelector("[data-toggle]");
    var wanted = !reduce.matches, inView = false;
    /* The section sequence holds each of the 11 key sections for a second (1 to 11, then back): show which. */
    var num = clip.querySelector("[data-seq-n]");
    if (num) {
      var shown = -1;
      var tick = function () {
        var step = Math.floor((v.currentTime + 0.2) % 20), i = step <= 10 ? step : 20 - step;
        if (i !== shown) { shown = i; num.textContent = String(i + 1).padStart(2, "0"); }
      };
      if (v.requestVideoFrameCallback) { var onFrame = function () { tick(); v.requestVideoFrameCallback(onFrame); }; v.requestVideoFrameCallback(onFrame); }
      else v.addEventListener("timeupdate", tick);
    }
    var sync = function () {
      if (wanted && inView) play(v); else v.pause();
      var verb = wanted ? "Pause" : "Play";
      btn.firstElementChild.textContent = verb;
      btn.setAttribute("aria-label", verb + " " + btn.getAttribute("data-toggle"));
    };
    btn.addEventListener("click", function (e) { e.preventDefault(); wanted = !wanted; sync(); });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) { inView = es[0].isIntersecting; sync(); }, { threshold: 0.25 }).observe(clip);
    } else inView = true;
    sync();
  });
  document.querySelectorAll("[data-yt]").forEach(function (a) {
    a.addEventListener("click", function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button) return;
      ev.preventDefault();
      var fr = el("iframe", "", { src: "https://www.youtube-nocookie.com/embed/" + a.getAttribute("data-yt") + "?autoplay=1&rel=0&modestbranding=1",
        title: a.getAttribute("data-title"), allow: "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" });
      fr.allowFullscreen = true;
      var box = el("div", "yt"); box.appendChild(fr); a.replaceWith(box); fr.focus();
    });
  });
})();

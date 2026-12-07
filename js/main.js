/* Small Hydro, Big Impact: page behavior + charts (no dependencies) */
(function () {
  "use strict";

  var doc = document.documentElement;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ------------------------------------------------------------
     Reveal on scroll. Elements already on screen are marked visible
     in the same pass the .js class is added, so nothing flashes.
     ------------------------------------------------------------ */
  function initReveal() {
    var items = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));
    if (!("IntersectionObserver" in window) || reduceMotion) return;

    var vh = window.innerHeight;
    var onScreen = items.map(function (el) {
      var r = el.getBoundingClientRect();
      return r.top < vh && r.bottom > 0;
    });

    items.forEach(function (el) {
      var siblings = Array.prototype.filter.call(el.parentElement.children, function (c) {
        return c.hasAttribute("data-reveal");
      });
      var idx = siblings.indexOf(el);
      if (idx > 0) el.style.transitionDelay = Math.min(idx, 5) * 70 + "ms";
    });

    doc.classList.add("js");
    items.forEach(function (el, i) { if (onScreen[i]) el.classList.add("is-visible"); });

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -40px 0px", threshold: 0.1 });

    items.forEach(function (el, i) { if (!onScreen[i]) io.observe(el); });
  }

  /* ------------------------------------------------------------
     Header: transparent over the hero, solid after scrolling.
     Mobile menu toggle. Active section in the nav.
     ------------------------------------------------------------ */
  function initHeader() {
    var header = document.getElementById("site-header");
    var toggle = header.querySelector(".nav-toggle");
    var nav = document.getElementById("site-nav");
    var links = Array.prototype.slice.call(nav.querySelectorAll("a"));

    // Sections that belong to each nav item
    var map = [
      ["overview", "overview"], ["problem", "problem"], ["solution", "solution"],
      ["how-it-works", "solution"], ["scope", "solution"], ["plan", "plan"],
      ["costs", "costs"], ["personnel", "costs"], ["feasibility", "feasibility"],
      ["benefits", "benefits"], ["conclusion", "benefits"], ["team", "team"]
    ].map(function (pair) {
      return { el: document.getElementById(pair[0]), nav: pair[1] };
    }).filter(function (s) { return s.el; });

    function setOpen(open) {
      header.classList.toggle("nav-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    }

    toggle.addEventListener("click", function () {
      setOpen(toggle.getAttribute("aria-expanded") !== "true");
    });
    links.forEach(function (a) { a.addEventListener("click", function () { setOpen(false); }); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && header.classList.contains("nav-open")) { setOpen(false); toggle.focus(); }
    });
    document.addEventListener("click", function (e) {
      if (header.classList.contains("nav-open") && !header.contains(e.target)) setOpen(false);
    });

    var ticking = false;
    function update() {
      ticking = false;
      header.classList.toggle("is-top", window.scrollY < 40);

      var line = window.innerHeight * 0.35;
      var current = null;
      for (var i = 0; i < map.length; i++) {
        if (map[i].el.getBoundingClientRect().top <= line) current = map[i].nav;
      }
      links.forEach(function (a) {
        var on = current && a.getAttribute("href") === "#" + current;
        a.classList.toggle("is-active", !!on);
        if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
      });
    }
    window.addEventListener("scroll", function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  /* ------------------------------------------------------------
     Charts: a small range / dumbbell chart renderer (SVG)
     ------------------------------------------------------------ */
  var NS = "http://www.w3.org/2000/svg";
  var css = getComputedStyle(doc);
  function token(name, fallback) { return (css.getPropertyValue(name) || "").trim() || fallback; }
  var C = {
    series: token("--series-1", "#257de0"),
    light: token("--series-1-light", "#84b9f3"),
    dark: token("--series-1-dark", "#1b64be"),
    deemph: token("--deemph", "#cdd5df"),
    grid: token("--chart-grid", "#e7e7e7"),
    axis: token("--chart-axis", "#c2c2c2"),
    surface: token("--chart-surface", "#ffffff")
  };

  function svgEl(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }
  function text(parent, attrs, str) {
    var t = svgEl("text", attrs, parent);
    t.textContent = str;
    return t;
  }

  function usdCompact(n) {
    if (n === 0) return "$0";
    if (n >= 1e6) return "$" + trim(n / 1e6) + "M";
    if (n >= 1e3) return "$" + trim(n / 1e3) + "K";
    return "$" + n;
  }
  function trim(v) { return (Math.round(v * 10) / 10).toString(); }
  function usdFull(n) {
    if (n >= 1e6) return "$" + trim(n / 1e6) + " million";
    return "$" + n.toLocaleString("en-US");
  }
  function num(n) { return n.toLocaleString("en-US"); }

  function makeScale(type, domain, r0, r1) {
    if (type === "log") {
      var l0 = Math.log10(domain[0]), l1 = Math.log10(domain[1]);
      return function (v) { return r0 + (Math.log10(v) - l0) / (l1 - l0) * (r1 - r0); };
    }
    return function (v) { return r0 + (v - domain[0]) / (domain[1] - domain[0]) * (r1 - r0); };
  }

  /**
   * opts: rows [{key,label,sub,lo,hi}], mode 'range'|'dumbbell', scale 'linear'|'log',
   *       domain [a,b], ticks [], tickFormat fn, endLabel fn(row), tooltip fn(row) -> {title, items:[{color,value,label}]},
   *       endWidth px, highlight key|null
   */
  function RangeChart(container, opts) {
    this.c = container;
    this.o = opts;
    this.tip = document.createElement("div");
    this.tip.className = "chart-tooltip";
    this.tip.setAttribute("aria-hidden", "true");
    container.appendChild(this.tip);
    var self = this;
    var raf = 0;
    var lastW = 0;
    var schedule = function () {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        var w = Math.round(container.clientWidth);
        if (w && w !== lastW) { lastW = w; self.render(); }
      });
    };
    if ("ResizeObserver" in window) new ResizeObserver(schedule).observe(container);
    else window.addEventListener("resize", schedule);
    this.render();
    lastW = Math.round(container.clientWidth);
  }

  RangeChart.prototype.setHighlight = function (key) {
    this.o.highlight = key;
    var self = this;
    (this.marks || []).forEach(function (m) {
      m.node.setAttribute("fill", self.fillFor(m.row));
    });
  };

  RangeChart.prototype.fillFor = function (row) {
    var h = this.o.highlight;
    return !h || h === row.key ? C.series : C.deemph;
  };

  RangeChart.prototype.render = function () {
    var o = this.o, c = this.c, self = this;
    var W = Math.round(c.clientWidth);
    if (!W) return;
    if (this.svg) this.svg.remove();

    var svg = svgEl("svg", { width: W, class: "chart-svg" });
    c.insertBefore(svg, this.tip);
    this.svg = svg;
    this.marks = [];

    // Measure labels to decide layout
    var measureG = svgEl("g", { visibility: "hidden" }, svg);
    var maxLabel = 0;
    o.rows.forEach(function (r) {
      var a = text(measureG, { class: "row-label" }, r.label);
      maxLabel = Math.max(maxLabel, a.getComputedTextLength());
      if (r.sub) {
        var b = text(measureG, { class: "row-sub" }, r.sub);
        maxLabel = Math.max(maxLabel, b.getComputedTextLength());
      }
    });
    measureG.remove();

    var endW = o.endWidth || 90;
    var labelW = Math.ceil(maxLabel) + 20;
    var narrow = labelW > W * 0.42 || W - labelW - endW < 160;
    if (narrow) labelW = 0;

    var x0 = labelW + (o.mode === "dumbbell" ? 8 : 0);
    var x1 = W - endW;
    var sx = makeScale(o.scale, o.domain, x0, x1);
    var barH = 16;
    var top = 4;

    // Row geometry
    var y = top;
    var geo = o.rows.map(function (r) {
      var g = { y: y };
      if (narrow) {
        g.labelY = y + 16;
        g.subY = r.sub ? y + 32 : null;
        g.cy = y + (r.sub ? 54 : 38);
        g.h = (r.sub ? 54 : 38) + 18;
      } else {
        g.h = r.sub ? 58 : 48;
        g.cy = y + g.h / 2;
        g.labelY = r.sub ? g.cy - 3 : g.cy + 5;
        g.subY = r.sub ? g.cy + 15 : null;
      }
      y += g.h;
      return g;
    });
    var plotBottom = y;
    var H = plotBottom + 26;
    svg.setAttribute("height", H);
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);

    // Grid + ticks
    var gridG = svgEl("g", {}, svg);
    o.ticks.forEach(function (t, i) {
      var x = Math.round(sx(t)) + 0.5;
      var isBase = o.scale !== "log" && t === 0;
      svgEl("line", { x1: x, x2: x, y1: top, y2: plotBottom, stroke: isBase ? C.axis : C.grid, "stroke-width": 1 }, gridG);
      var anchor = "middle";
      if (i === 0 && x - x0 < 14) anchor = "start";
      text(gridG, { class: "tick-label", x: x, y: H - 6, "text-anchor": anchor }, o.tickFormat(t));
    });

    // Rows
    o.rows.forEach(function (r, i) {
      var g = geo[i];
      var row = svgEl("g", { class: "row", tabindex: "0", role: "img", "aria-label": o.ariaRow(r) }, svg);
      svgEl("rect", { class: "hit", x: narrow ? 0 : -6, y: g.y + 2, width: narrow ? W : W + 6, height: g.h - 4, rx: 8 }, row);

      text(row, { class: "row-label", x: 0, y: g.labelY }, r.label);
      if (r.sub) text(row, { class: "row-sub", x: 0, y: g.subY }, r.sub);

      var xa = sx(r.lo), xb = sx(r.hi);
      var endX;
      if (o.mode === "dumbbell") {
        svgEl("line", { x1: xa, x2: xb, y1: g.cy, y2: g.cy, stroke: C.axis, "stroke-width": 2, "stroke-linecap": "round" }, row);
        svgEl("circle", { class: "mark", cx: xa, cy: g.cy, r: 6, fill: C.light, stroke: C.surface, "stroke-width": 2 }, row);
        svgEl("circle", { class: "mark", cx: xb, cy: g.cy, r: 6, fill: C.dark, stroke: C.surface, "stroke-width": 2 }, row);
        endX = xb + 12;
      } else {
        var w = Math.max(xb - xa, 6);
        var bar = svgEl("rect", { class: "mark", x: xa, y: g.cy - barH / 2, width: w, height: barH, rx: 4, fill: self.fillFor(r) }, row);
        self.marks.push({ node: bar, row: r });
        endX = xa + w + 10;
      }
      text(row, { class: "end-label", x: endX, y: g.cy + 4.5 }, o.endLabel(r));

      // Tooltip behaviour
      var show = function (px, py) { self.showTip(r, px, py); };
      row.addEventListener("pointermove", function (e) {
        var b = c.getBoundingClientRect();
        show(e.clientX - b.left, e.clientY - b.top);
      });
      row.addEventListener("pointerleave", function () { self.hideTip(); });
      row.addEventListener("focus", function () { show(Math.min(xb, x1), g.cy - 10); });
      row.addEventListener("blur", function () { self.hideTip(); });
    });
  };

  RangeChart.prototype.showTip = function (row, px, py) {
    var tip = this.tip;
    var data = this.o.tooltip(row);
    while (tip.firstChild) tip.removeChild(tip.firstChild);
    var title = document.createElement("div");
    title.className = "tt-title";
    title.textContent = data.title;
    tip.appendChild(title);
    data.items.forEach(function (it) {
      var line = document.createElement("div");
      line.className = "tt-row";
      if (it.color) {
        var k = document.createElement("span");
        k.className = "tt-key";
        k.style.background = it.color;
        line.appendChild(k);
      }
      var v = document.createElement("span");
      v.className = "tt-val";
      v.textContent = it.value;
      line.appendChild(v);
      if (it.label) {
        var l = document.createElement("span");
        l.textContent = it.label;
        line.appendChild(l);
      }
      tip.appendChild(line);
    });
    var W = this.c.clientWidth;
    var tw = tip.offsetWidth, th = tip.offsetHeight;
    var left = Math.max(0, Math.min(px + 14, W - tw));
    var topPos = py - th - 12;
    if (topPos < -th / 2) topPos = py + 16;
    tip.style.left = left + "px";
    tip.style.top = topPos + "px";
    tip.classList.add("is-visible");
  };

  RangeChart.prototype.hideTip = function () { this.tip.classList.remove("is-visible"); };

  /* ------------------------------------------------------------
     Chart data (from the proposal)
     ------------------------------------------------------------ */
  function initCharts() {
    // 1) CO2 emissions, 1960 vs 2019 (Global Carbon Project via Facts on Climate)
    var co2El = document.getElementById("co2-chart");
    if (co2El) {
      var co2 = [
        { key: "coal", label: "Coal", lo: 5130, hi: 14363 },
        { key: "oil", label: "Crude oil", lo: 3122, hi: 12354 },
        { key: "gas", label: "Natural gas", lo: 835, hi: 7616 },
        { key: "cement", label: "Cement production", lo: 158, hi: 1564 }
      ].map(function (r) {
        r.growth = (r.hi / r.lo).toFixed(1) + "×";
        r.sub = r.growth + " since 1960";
        return r;
      });
      new RangeChart(co2El, {
        rows: co2, mode: "dumbbell", scale: "linear", domain: [0, 15000],
        ticks: [0, 5000, 10000, 15000],
        tickFormat: function (t) { return t === 0 ? "0" : t / 1000 + "K"; },
        endLabel: function (r) { return num(r.hi); },
        endWidth: 64,
        ariaRow: function (r) { return r.label + ": " + num(r.lo) + " million tonnes in 1960, " + num(r.hi) + " in 2019, " + r.growth + " growth"; },
        tooltip: function (r) {
          return {
            title: r.label,
            items: [
              { color: C.dark, value: num(r.hi) + " Mt", label: "2019" },
              { color: C.light, value: num(r.lo) + " Mt", label: "1960" },
              { value: r.growth, label: "increase" }
            ]
          };
        }
      });
    }

    // 2) Installed cost by system size (log scale) + slider
    var tiers = [
      { key: "t1", label: "1–5 kW", lo: 5000, hi: 55000, max: 5 },
      { key: "t2", label: "5–100 kW", lo: 15000, hi: 500000, max: 100 },
      { key: "t3", label: "100 kW–1 MW", lo: 500000, hi: 10000000, max: 1000 }
    ];
    var tierEl = document.getElementById("tier-chart");
    var tierChart = null;
    if (tierEl) {
      tierChart = new RangeChart(tierEl, {
        rows: tiers, mode: "range", scale: "log", domain: [1000, 10000000],
        ticks: [1000, 10000, 100000, 1000000, 10000000],
        tickFormat: usdCompact,
        endLabel: function (r) { return usdCompact(r.lo) + "–" + usdCompact(r.hi); },
        endWidth: 104,
        highlight: "t2",
        ariaRow: function (r) { return r.label + " systems: about " + usdFull(r.lo) + " to " + usdFull(r.hi); },
        tooltip: function (r) {
          return { title: r.label + " systems", items: [{ color: C.series, value: usdFull(r.lo) + " – " + usdFull(r.hi), label: "" }] };
        }
      });
    }

    var slider = document.getElementById("kw-slider");
    var out = document.getElementById("kw-out");
    var result = document.getElementById("kw-result");
    if (slider && out && result) {
      var toKw = function (v) {
        var raw = Math.pow(10, v / 100);
        if (raw < 10) return Math.round(raw * 2) / 2;
        if (raw < 100) return Math.round(raw);
        return Math.min(1000, Math.round(raw / 5) * 5);
      };
      var kwText = function (kw) { return kw >= 1000 ? "1 MW" : num(kw) + " kW"; };
      var onInput = function () {
        var kw = toKw(Number(slider.value));
        var tier = tiers[0];
        for (var i = 0; i < tiers.length; i++) { if (kw <= tiers[i].max) { tier = tiers[i]; break; } }
        out.textContent = kwText(kw);
        slider.setAttribute("aria-valuetext", kwText(kw).replace("kW", "kilowatts").replace("MW", "megawatt"));
        result.textContent = "A " + kwText(kw) + " system falls in the " + tier.label + " class: about " +
          usdFull(tier.lo) + " to " + usdFull(tier.hi) + " installed.";
        if (tierChart) tierChart.setHighlight(tier.key);
      };
      slider.addEventListener("input", onInput);
      onInput();
    }

    // 3) Where the money goes (component cost ranges)
    var partsEl = document.getElementById("parts-chart");
    if (partsEl) {
      var parts = [
        { key: "pkg", label: "Equipment package", sub: "Turbine, generator, penstock, controls", lo: 4000, hi: 60000 },
        { key: "labor", label: "Installation labor", lo: 1000, hi: 20000 },
        { key: "sensors", label: "Sensors & safety controls", lo: 500, hi: 15000 },
        { key: "tg", label: "Turbine & generator only", sub: "For a 5 kW system", lo: 1500, hi: 8000 },
        { key: "permits", label: "Permits & grid connection", lo: 500, hi: 8000 }
      ];
      new RangeChart(partsEl, {
        rows: parts, mode: "range", scale: "linear", domain: [0, 60000],
        ticks: [0, 20000, 40000, 60000],
        tickFormat: usdCompact,
        endLabel: function (r) { return usdCompact(r.lo) + "–" + usdCompact(r.hi); },
        endWidth: 92,
        ariaRow: function (r) { return r.label + (r.sub ? " (" + r.sub + ")" : "") + ": " + usdFull(r.lo) + " to " + usdFull(r.hi); },
        tooltip: function (r) {
          return { title: r.label, items: [{ color: C.series, value: usdFull(r.lo) + " – " + usdFull(r.hi), label: r.sub || "" }] };
        }
      });
    }
  }

  function start() {
    initHeader();
    initReveal();
    var go = function () { initCharts(); };
    // Wait for web fonts so label measurements are accurate
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go, go);
    else go();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();

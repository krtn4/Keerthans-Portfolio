/* =====================================================================
   Keerthan — Portfolio interactions (vanilla JS, no dependencies)
   ===================================================================== */
(() => {
  "use strict";

  const doc = document.documentElement;
  doc.classList.add("js");

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  motionQuery.addEventListener?.("change", (e) => { reducedMotion = e.matches; });
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  /* ------------------------------------------------------------------
     SQL syntax highlighter → token list (so we can type it out)
     ------------------------------------------------------------------ */
  const KEYWORDS = new Set((
    "select from where and or not in is null as on join inner left right full outer cross using group by order having limit offset " +
    "with recursive union all distinct case when then else end over partition rows range between preceding following current row " +
    "create replace function procedure returns return language declare begin if elsif loop for into insert update delete values set " +
    "index concurrently include unique table view trigger call raise notice exists desc asc explain analyze buffers stable immutable " +
    "volatile default get diagnostics row_count primary key references constraint check true false lateral filter " +
    "vacuum verbose reindex grant revoke role nologin usage schema tables to alter"
  ).split(" "));
  const TYPES = new Set("int integer bigint numeric text varchar date timestamp timestamptz boolean void plpgsql interval".split(" "));

  function tokenize(src) {
    const tokens = [];
    const re = /(--[^\n]*)|('(?:[^']|'')*')|(\$\$)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|(::|<=|>=|<>|!=|\|\||[=<>*+\-/%])|(\s+)|(.)/g;
    let m;
    while ((m = re.exec(src))) {
      const [text, cm, str, dollar, num, word, op] = m;
      let cls = "";
      if (cm) cls = "tk-cm";
      else if (str) cls = "tk-str";
      else if (dollar) cls = "tk-op";
      else if (num) cls = "tk-num";
      else if (word) {
        const lw = word.toLowerCase();
        const next = src.slice(re.lastIndex).match(/^\s*\(/);
        if (TYPES.has(lw)) cls = "tk-type";
        else if (KEYWORDS.has(lw) && !(next && /^(replace|filter|left|right)$/.test(lw))) cls = "tk-kw";
        else if (next) cls = "tk-fn";
        else if (/^[pv]_/.test(word)) cls = "tk-var";
      } else if (op) cls = "tk-op";
      tokens.push({ cls, text });
    }
    return tokens;
  }

  // Render the first `n` characters of a token list as highlighted HTML.
  function renderTokens(tokens, n = Infinity) {
    let out = "";
    let left = n;
    for (const t of tokens) {
      if (left <= 0) break;
      const piece = t.text.length > left ? t.text.slice(0, left) : t.text;
      left -= piece.length;
      out += t.cls ? `<span class="${t.cls}">${escapeHtml(piece)}</span>` : escapeHtml(piece);
    }
    return out;
  }

  /* Generic typewriter driven by rAF. Returns a controller with stop()/finish(). */
  function typewriter({ tokens, total, onFrame, onDone, cps = 120 }) {
    let start = null, raf = 0, done = false;
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      onFrame(total);
      onDone && onDone();
    };
    if (reducedMotion) { finish(); return { stop() {}, finish }; }
    const step = (ts) => {
      if (start === null) start = ts;
      const n = Math.min(total, Math.floor(((ts - start) / 1000) * cps));
      onFrame(n);
      if (n >= total) { finish(); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return { stop() { done = true; cancelAnimationFrame(raf); }, finish };
  }

  /* ------------------------------------------------------------------
     Page load: hero text reveal
     ------------------------------------------------------------------ */
  $$(".hero__title .word").forEach((w, i) => w.style.setProperty("--i", i));
  [".hero__eyebrow", ".hero__sub", ".specialties", ".hero__ctas", ".hero__contact", ".hero__visual"].forEach((sel, i) => {
    const el = $(sel);
    if (!el) return;
    el.classList.add("hero-fade");
    el.style.setProperty("--d", `${(sel === ".hero__eyebrow" ? 0 : 450) + i * 110}ms`);
  });
  $$(".floater").forEach((f) => { f.innerHTML = `<span>${f.innerHTML}</span>`; });
  requestAnimationFrame(() => requestAnimationFrame(() => doc.classList.add("is-loaded")));
  // once the intro has played, drop the fade class so its delays don't affect parallax/hover
  setTimeout(() => $$(".hero-fade").forEach((el) => el.classList.remove("hero-fade")), reducedMotion ? 50 : 2200);

  /* ------------------------------------------------------------------
     Hero canvas — data-node particle network
     ------------------------------------------------------------------ */
  (function heroCanvas() {
    const canvas = $("#hero-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const hero = $("#home");
    let w = 0, h = 0, dpr = 1, nodes = [], running = false, raf = 0, visible = true;
    const mouse = { x: -9999, y: -9999 };
    const LINK = 130;

    function resize() {
      const rect = hero.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width; h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(90, Math.round((w * h) / 16000));
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        r: Math.random() * 1.6 + 0.8,
        hue: Math.random() < 0.72 ? "0,229,255" : "139,92,246",
        hub: Math.random() < 0.08,
      }));
    }

    function draw(move) {
      ctx.clearRect(0, 0, w, h);
      for (const n of nodes) {
        if (move) {
          n.x += n.vx; n.y += n.vy;
          if (n.x < -20) n.x = w + 20; else if (n.x > w + 20) n.x = -20;
          if (n.y < -20) n.y = h + 20; else if (n.y > h + 20) n.y = -20;
          const dx = n.x - mouse.x, dy = n.y - mouse.y, d2 = dx * dx + dy * dy;
          if (d2 < 22000) { const f = 0.6 / Math.sqrt(d2 + 1); n.x += dx * f; n.y += dy * f; }
        }
      }
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
          if (d2 < LINK * LINK) {
            const o = (1 - Math.sqrt(d2) / LINK) * 0.22;
            ctx.strokeStyle = `rgba(${a.hue},${o})`;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
        const mdx = a.x - mouse.x, mdy = a.y - mouse.y, md = Math.sqrt(mdx * mdx + mdy * mdy);
        if (md < 180) {
          ctx.strokeStyle = `rgba(0,229,255,${(1 - md / 180) * 0.45})`;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
        }
      }
      for (const n of nodes) {
        ctx.beginPath();
        ctx.fillStyle = `rgba(${n.hue},${n.hub ? 0.95 : 0.7})`;
        if (n.hub) { ctx.shadowColor = `rgba(${n.hue},1)`; ctx.shadowBlur = 12; }
        ctx.arc(n.x, n.y, n.hub ? n.r + 1.6 : n.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    function loop() {
      draw(true);
      raf = requestAnimationFrame(loop);
    }
    function start() {
      if (running || reducedMotion || !visible || document.hidden) return;
      running = true; raf = requestAnimationFrame(loop);
    }
    function stop() { running = false; cancelAnimationFrame(raf); }

    resize();
    draw(false);
    start();

    let rt;
    window.addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => { resize(); draw(false); }, 150);
    });
    hero.addEventListener("pointermove", (e) => {
      const r = hero.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
    });
    hero.addEventListener("pointerleave", () => { mouse.x = mouse.y = -9999; });
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      visible ? start() : stop();
    }).observe(hero);
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
    motionQuery.addEventListener?.("change", () => (reducedMotion ? (stop(), draw(false)) : start()));
  })();

  /* ------------------------------------------------------------------
     Hero console — cycles through short analytical queries
     ------------------------------------------------------------------ */
  (function heroConsole() {
    const codeEl = $("#hero-code"), resultEl = $("#hero-result"), fileEl = $("#hero-file");
    if (!codeEl) return;
    const demos = [
      {
        file: "revenue_by_region.sql",
        sql: "SELECT region,\n       SUM(revenue) AS total,\n       RANK() OVER (ORDER BY SUM(revenue) DESC) AS rnk\nFROM sales\nGROUP BY region;",
        cols: ["region", "total", "rnk"],
        num: [false, true, true],
        rows: [["South", "48,210", "1"], ["West", "41,975", "2"], ["North", "36,402", "3"]],
      },
      {
        file: "monthly_growth.sql",
        sql: "SELECT month,\n       orders,\n       orders - LAG(orders) OVER (ORDER BY month) AS growth\nFROM monthly_orders\nORDER BY month;",
        cols: ["month", "orders", "growth"],
        num: [false, true, true],
        rows: [["2025-01", "1,204", "—"], ["2025-02", "1,318", "114"], ["2025-03", "1,497", "179"]],
      },
      {
        file: "low_stock.sql",
        sql: "SELECT product_name, on_hand,\n       fn_reorder_point(product_id) AS reorder_at\nFROM inventory\nWHERE on_hand < fn_reorder_point(product_id);",
        cols: ["product_name", "on_hand", "reorder_at"],
        num: [false, true, true],
        rows: [["Primer 30ml", "12", "18.50"], ["Setting Spray", "4", "9.75"], ["Brush Set", "7", "11.20"]],
      },
    ];
    let idx = 0, timer = 0, tw = null, active = true;

    function showResult(d) {
      resultEl.innerHTML =
        `<table><thead><tr>${d.cols.map((c, i) => `<th class="${d.num[i] ? "num" : ""}">${c}</th>`).join("")}</tr></thead>` +
        `<tbody>${d.rows.map((r) => `<tr>${r.map((c, i) => `<td class="${d.num[i] ? "num" : ""}">${c}</td>`).join("")}</tr>`).join("")}</tbody></table>` +
        `<div class="console__meta">(${d.rows.length} rows)</div>`;
      const rows = $$("tr", resultEl);
      rows.forEach((tr, i) => setTimeout(() => tr.classList.add("in"), reducedMotion ? 0 : i * 140));
      setTimeout(() => $(".console__meta", resultEl)?.classList.add("in"), reducedMotion ? 0 : rows.length * 140);
    }

    function play() {
      const d = demos[idx];
      fileEl.textContent = d.file;
      resultEl.innerHTML = "";
      const tokens = tokenize(d.sql);
      tw = typewriter({
        tokens, total: d.sql.length, cps: 55,
        onFrame: (n) => { codeEl.innerHTML = renderTokens(tokens, n); },
        onDone: () => {
          setTimeout(() => showResult(d), reducedMotion ? 0 : 260);
          if (!reducedMotion) timer = setTimeout(next, 6500);
        },
      });
    }
    function next() {
      if (!active) return;
      idx = (idx + 1) % demos.length;
      play();
    }
    setTimeout(play, reducedMotion ? 0 : 900);

    // pause cycling when hero is off-screen
    new IntersectionObserver(([e]) => {
      const was = active;
      active = e.isIntersecting;
      if (active && !was && !reducedMotion) { clearTimeout(timer); timer = setTimeout(next, 1500); }
      if (!active) clearTimeout(timer);
    }).observe($("#home"));
  })();

  /* ------------------------------------------------------------------
     Navigation: sticky state, active section indicator, mobile menu
     ------------------------------------------------------------------ */
  const nav = $("#nav");
  const navList = $("#nav-links");
  const navLinks = $$(".nav__link");
  const indicator = $(".nav__indicator");
  const toggle = $(".nav__toggle");

  function moveIndicator(link) {
    if (!indicator || !link) return;
    if (getComputedStyle(indicator).display === "none") return;
    indicator.style.width = `${link.offsetWidth}px`;
    indicator.style.transform = `translateX(${link.offsetLeft}px)`;
    indicator.style.opacity = "1";
  }

  function setActive(id) {
    let activeLink = null;
    navLinks.forEach((a) => {
      const on = a.getAttribute("href") === `#${id}`;
      a.classList.toggle("is-active", on);
      if (on) { a.setAttribute("aria-current", "true"); activeLink = a; } else a.removeAttribute("aria-current");
    });
    moveIndicator(activeLink);
  }

  const sections = navLinks.map((a) => $(a.getAttribute("href"))).filter(Boolean);
  function updateActiveSection() {
    const probe = window.innerHeight * 0.35;
    let current = sections[0];
    for (const s of sections) {
      if (s.getBoundingClientRect().top <= probe) current = s;
    }
    // bottom of page → last section
    if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) current = sections[sections.length - 1];
    if (current && current.id !== updateActiveSection.last) {
      updateActiveSection.last = current.id;
      setActive(current.id);
    }
  }

  function closeMenu() {
    navList.classList.remove("is-open");
    nav.classList.remove("menu-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open menu");
  }
  toggle.addEventListener("click", () => {
    const open = !navList.classList.contains("is-open");
    navList.classList.toggle("is-open", open);
    nav.classList.toggle("menu-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  });
  navLinks.forEach((a) => a.addEventListener("click", closeMenu));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && navList.classList.contains("is-open")) { closeMenu(); toggle.focus(); } });
  document.addEventListener("click", (e) => {
    if (navList.classList.contains("is-open") && !nav.contains(e.target)) closeMenu();
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 1060) closeMenu();
    updateActiveSection();
    moveIndicator($(".nav__link.is-active"));
  });
  document.fonts?.ready.then(() => moveIndicator($(".nav__link.is-active")));

  /* ------------------------------------------------------------------
     Scroll-driven bits: progress bar, nav state, parallax, to-top
     ------------------------------------------------------------------ */
  const progress = $(".scroll-progress span");
  const toTop = $(".to-top");
  const floaters = $$(".floater");
  const heroVisual = $(".hero__visual");
  let mouseNX = 0, mouseNY = 0, ticking = false;

  function onScroll() {
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    nav.classList.toggle("is-scrolled", y > 10);
    toTop.classList.toggle("is-visible", y > window.innerHeight * 0.9);
    updateActiveSection();
    applyParallax();
    ticking = false;
  }
  function applyParallax() {
    if (reducedMotion) return;
    const y = window.scrollY;
    if (y > window.innerHeight * 1.2) return;
    floaters.forEach((f) => {
      const depth = parseFloat(f.dataset.depth || "0.5");
      f.style.transform = `translate3d(${mouseNX * depth * 24}px, ${-y * depth * 0.25 + mouseNY * depth * 24}px, 0)`;
    });
    if (heroVisual && window.innerWidth > 1060) {
      heroVisual.style.transform = `translate3d(${mouseNX * -8}px, ${y * 0.06 + mouseNY * -8}px, 0)`;
    }
  }
  window.addEventListener("scroll", () => {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  onScroll();

  toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" }));

  /* ------------------------------------------------------------------
     Pointer effects: cursor glow, card spotlight, hero parallax
     ------------------------------------------------------------------ */
  if (finePointer) {
    const glow = $(".cursor-glow");
    let gx = innerWidth / 2, gy = innerHeight / 2, tx = gx, ty = gy, glowRaf = 0;
    const glowLoop = () => {
      gx += (tx - gx) * 0.12; gy += (ty - gy) * 0.12;
      glow.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
      glowRaf = Math.abs(tx - gx) + Math.abs(ty - gy) > 0.5 ? requestAnimationFrame(glowLoop) : 0;
    };
    window.addEventListener("pointermove", (e) => {
      if (!doc.classList.contains("has-pointer")) doc.classList.add("has-pointer");
      tx = e.clientX; ty = e.clientY;
      if (!reducedMotion && !glowRaf) glowRaf = requestAnimationFrame(glowLoop);
      mouseNX = e.clientX / innerWidth - 0.5;
      mouseNY = e.clientY / innerHeight - 0.5;
      if (!ticking && window.scrollY < innerHeight) { ticking = true; requestAnimationFrame(onScroll); }
    }, { passive: true });
    doc.addEventListener("mouseleave", () => doc.classList.remove("has-pointer"));
  }

  document.addEventListener("pointermove", (e) => {
    const card = e.target.closest?.(".spot");
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - r.left}px`);
    card.style.setProperty("--my", `${e.clientY - r.top}px`);
  }, { passive: true });

  /* 3D tilt */
  if (finePointer) {
    $$(".tilt").forEach((el) => {
      const max = el.classList.contains("photo-frame") ? 8 : 5;
      let raf = 0;
      el.addEventListener("pointermove", (e) => {
        if (reducedMotion) return;
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          el.style.transition = "transform 0.12s ease-out, border-color .35s, box-shadow .35s";
          el.style.transform = `perspective(1000px) rotateX(${(-py * max).toFixed(2)}deg) rotateY(${(px * max).toFixed(2)}deg) translateY(-4px)`;
        });
      });
      el.addEventListener("pointerleave", () => {
        cancelAnimationFrame(raf);
        el.style.transition = "";
        el.style.transform = "";
      });
    });
  }

  /* ------------------------------------------------------------------
     Scroll reveal + stagger + counters
     ------------------------------------------------------------------ */
  $$("[data-stagger]").forEach((group) => {
    // a revealing group hands the reveal down to its children so they stagger in
    if (group.hasAttribute("data-reveal")) {
      group.removeAttribute("data-reveal");
      Array.from(group.children).forEach((el) => el.setAttribute("data-reveal", ""));
    }
    $$(":scope > [data-reveal]", group).forEach((el, i) => el.style.setProperty("--i", i));
  });

  // Years of experience, computed from the verified start date (Jul 2024).
  const expEl = $("#exp-years");
  if (expEl) {
    const startDate = new Date(2024, 6, 1);
    const now = new Date();
    const months = (now.getFullYear() - startDate.getFullYear()) * 12 + (now.getMonth() - startDate.getMonth());
    if (months > 0) expEl.dataset.count = (Math.floor((months / 12) * 10) / 10).toFixed(1);
  }

  function animateCount(el) {
    const target = parseFloat(el.dataset.count);
    const decimals = parseInt(el.dataset.decimals || "0", 10);
    if (reducedMotion) { el.textContent = target.toFixed(decimals); return; }
    const dur = 1400;
    let t0 = null;
    const step = (ts) => {
      if (t0 === null) t0 = ts;
      const p = Math.min(1, (ts - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = (target * eased).toFixed(decimals);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      el.classList.add("is-visible");
      $$("[data-count]", el).forEach(animateCount);
      revealObserver.unobserve(el);
      // after the entrance, hand transitions back to the element's own hover styles
      const i = parseFloat(el.style.getPropertyValue("--i")) || 0;
      setTimeout(() => { el.removeAttribute("data-reveal"); el.classList.remove("is-visible"); }, reducedMotion ? 0 : 1000 + i * 90);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
  $$("[data-reveal]").forEach((el) => revealObserver.observe(el));

  /* ------------------------------------------------------------------
     SQL showcase — interactive editor
     ------------------------------------------------------------------ */
  const SQL_TOPICS = [
    {
      file: "01_complex_joins.sql",
      title: "Complex JOIN operations",
      text: "Combines four related tables into one analytical view of order lines, and uses a LEFT JOIN … IS NULL anti-join to exclude refunded orders.",
      points: [
        "Inner joins follow foreign keys across a normalized schema",
        "Anti-join pattern filters rows that have no match",
        "Computed column derives line revenue in the same pass",
      ],
      usage: "<strong>Where I use it:</strong> reporting queries that stitch together normalized enterprise tables.",
      sql: `SELECT c.customer_name,
       o.order_id,
       p.product_name,
       oi.quantity * oi.unit_price AS line_total
FROM customers c
JOIN orders o        ON o.customer_id = c.customer_id
JOIN order_items oi  ON oi.order_id   = o.order_id
JOIN products p      ON p.product_id  = oi.product_id
LEFT JOIN refunds r  ON r.order_id    = o.order_id
WHERE r.order_id IS NULL
  AND o.order_date >= DATE '2024-01-01'
ORDER BY line_total DESC;`,
      output: { cols: ["customer_name", "order_id", "product_name", "line_total"], num: [0, 1, 0, 1], rows: [["Ananya R", "10482", "Bridal Kit", "12,500.00"], ["Rahul S", "10511", "Studio Lights", "8,940.00"], ["Meera K", "10377", "Primer 30ml", "1,560.00"]] },
    },
    {
      file: "02_cte_metrics.sql",
      title: "Common Table Expressions",
      text: "A CTE names an intermediate result so complex logic reads top-to-bottom. Here, department metrics are computed once and then filtered and sorted.",
      points: [
        "Breaks a large query into readable, testable steps",
        "Aggregates are computed before filtering on them",
        "Easy to extend with additional chained CTEs",
      ],
      usage: "<strong>Where I use it:</strong> multi-step business logic that would otherwise become nested subqueries.",
      sql: `WITH department_metrics AS (
    SELECT
        department_id,
        COUNT(*)    AS employee_count,
        AVG(salary) AS avg_salary
    FROM employees
    GROUP BY department_id
)
SELECT *
FROM department_metrics
WHERE avg_salary > 50000
ORDER BY avg_salary DESC;`,
      output: { cols: ["department_id", "employee_count", "avg_salary"], num: [1, 1, 1], rows: [["4", "18", "86,250.00"], ["2", "31", "72,410.50"], ["7", "12", "58,900.00"]] },
    },
    {
      file: "03_recursive_org_chart.sql",
      title: "Recursive CTEs",
      text: "Walks a self-referencing hierarchy of any depth: start from the root (anchor), then repeatedly join children onto the rows found so far.",
      points: [
        "Anchor member + recursive member joined with UNION ALL",
        "Tracks depth and builds a readable path as it goes",
        "Works for org charts, category trees and bill-of-materials",
      ],
      usage: "<strong>Where I use it:</strong> hierarchical data such as parent–child records and approval chains.",
      sql: `WITH RECURSIVE org_chart AS (
    -- anchor: top of the hierarchy
    SELECT employee_id, full_name, manager_id,
           1 AS depth, full_name::text AS path
    FROM employees
    WHERE manager_id IS NULL

    UNION ALL

    -- recursive step: attach direct reports
    SELECT e.employee_id, e.full_name, e.manager_id,
           oc.depth + 1, oc.path || ' > ' || e.full_name
    FROM employees e
    JOIN org_chart oc ON e.manager_id = oc.employee_id
)
SELECT depth, path
FROM org_chart
ORDER BY path;`,
      output: { cols: ["depth", "path"], num: [1, 0], rows: [["1", "Asha"], ["2", "Asha > Kiran"], ["3", "Asha > Kiran > Nikhil"], ["2", "Asha > Priya"]] },
    },
    {
      file: "04_window_functions.sql",
      title: "Window functions",
      text: "Calculates running totals, a 7-day moving average and day-over-day change — without collapsing rows like GROUP BY would.",
      points: [
        "SUM() OVER builds a cumulative running total",
        "A ROWS frame defines the moving-average window",
        "LAG() compares each row with the previous one",
      ],
      usage: "<strong>Where I use it:</strong> trend analysis and period-over-period reporting.",
      sql: `SELECT order_date,
       daily_revenue,
       SUM(daily_revenue) OVER (ORDER BY order_date) AS running_total,
       ROUND(AVG(daily_revenue) OVER (
           ORDER BY order_date
           ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
       ), 2) AS moving_avg_7d,
       daily_revenue
         - LAG(daily_revenue) OVER (ORDER BY order_date) AS day_over_day
FROM daily_sales
ORDER BY order_date;`,
      output: { cols: ["order_date", "daily_revenue", "running_total", "moving_avg_7d", "day_over_day"], num: [0, 1, 1, 1, 1], rows: [["2025-03-01", "4,200", "4,200", "4,200.00", "NULL"], ["2025-03-02", "3,850", "8,050", "4,025.00", "-350"], ["2025-03-03", "5,100", "13,150", "4,383.33", "1,250"]] },
    },
    {
      file: "05_ranking_top_n.sql",
      title: "Ranking & analytical queries",
      text: "Finds the top 3 products in every category and each product's share of its category's sales — a classic top-N-per-group problem.",
      points: [
        "DENSE_RANK() partitions the ranking by category",
        "Windowed SUM() gives the category total on every row",
        "Outer query filters on the rank computed inside",
      ],
      usage: "<strong>Where I use it:</strong> leaderboards, top-N reports and contribution analysis.",
      sql: `SELECT *
FROM (
    SELECT category,
           product_name,
           total_sales,
           DENSE_RANK() OVER (
               PARTITION BY category ORDER BY total_sales DESC
           ) AS sales_rank,
           ROUND(100.0 * total_sales
                 / SUM(total_sales) OVER (PARTITION BY category), 1) AS pct_of_category
    FROM product_sales
) ranked
WHERE sales_rank <= 3
ORDER BY category, sales_rank;`,
      output: { cols: ["category", "product_name", "total_sales", "sales_rank", "pct_of_category"], num: [0, 0, 1, 1, 1], rows: [["Makeup", "Foundation", "92,400", "1", "34.2"], ["Makeup", "Primer", "61,050", "2", "22.6"], ["Makeup", "Setting Spray", "40,300", "3", "14.9"], ["Tools", "Brush Set", "28,700", "1", "41.0"]] },
    },
    {
      file: "06_stored_procedure.sql",
      title: "Stored procedures",
      text: "A PL/pgSQL procedure that archives old orders as one unit of work: copy to the archive, capture the row count, delete the originals and report back.",
      points: [
        "Encapsulates a multi-statement operation in the database",
        "GET DIAGNOSTICS captures how many rows were affected",
        "Parameterised and reusable from jobs or the application",
      ],
      usage: "<strong>Where I use it:</strong> implementing business rules at the database layer — e.g. end-to-end PL/pgSQL development of the Cluster Planning module for a government platform (KRG).",
      sql: `CREATE OR REPLACE PROCEDURE archive_old_orders(p_cutoff DATE)
LANGUAGE plpgsql
AS $$
DECLARE
    v_moved INTEGER;
BEGIN
    INSERT INTO orders_archive
    SELECT * FROM orders
    WHERE order_date < p_cutoff;

    GET DIAGNOSTICS v_moved = ROW_COUNT;

    DELETE FROM orders
    WHERE order_date < p_cutoff;

    RAISE NOTICE 'Archived % orders', v_moved;
END;
$$;

CALL archive_old_orders(DATE '2023-01-01');`,
      output: { text: '<span class="notice">NOTICE:  Archived 18342 orders</span>\nCALL' },
    },
    {
      file: "07_fn_reorder_point.sql",
      title: "PostgreSQL functions",
      text: "A function that returns a reorder point for a product: average daily demand over the lead time plus a safety-stock buffer based on demand variability.",
      points: [
        "Typed parameters with a sensible DEFAULT",
        "Marked STABLE so the planner can optimise calls",
        "COALESCE guards against products with little history",
      ],
      usage: "<strong>Where I use it:</strong> analytical SQL functions for demand forecasting and reorder points.",
      sql: `CREATE OR REPLACE FUNCTION fn_reorder_point(
    p_product_id INT,
    p_lead_days  INT DEFAULT 7
) RETURNS NUMERIC
LANGUAGE plpgsql STABLE
AS $$
DECLARE
    v_avg_daily NUMERIC;
    v_std_dev   NUMERIC;
BEGIN
    SELECT AVG(qty), STDDEV_SAMP(qty)
    INTO v_avg_daily, v_std_dev
    FROM daily_demand
    WHERE product_id = p_product_id
      AND demand_date >= CURRENT_DATE - 90;

    RETURN ROUND(
        COALESCE(v_avg_daily, 0) * p_lead_days
      + 1.65 * COALESCE(v_std_dev, 0) * SQRT(p_lead_days), 2);
END;
$$;

SELECT fn_reorder_point(101);`,
      output: { cols: ["fn_reorder_point"], num: [1], rows: [["18.50"]] },
    },
    {
      file: "08_query_optimization.sql",
      title: "Query optimization",
      text: "Rewrites a correlated subquery — evaluated once per customer — into a single set-based aggregation joined back in. Same result, a shape the planner can execute far more efficiently on large tables.",
      points: [
        "Think in sets, not row-by-row loops",
        "Aggregate once, then join the summary",
        "Always confirm the improvement with EXPLAIN ANALYZE",
      ],
      usage: "<strong>Where I use it:</strong> improving query performance and database efficiency in production systems (GMRS and enterprise apps).",
      sql: `-- Before: subquery re-runs for every customer row
SELECT c.customer_id,
       (SELECT MAX(o.order_date)
        FROM orders o
        WHERE o.customer_id = c.customer_id) AS last_order
FROM customers c;

-- After: aggregate once, then join
SELECT c.customer_id,
       lo.last_order
FROM customers c
LEFT JOIN (
    SELECT customer_id, MAX(order_date) AS last_order
    FROM orders
    GROUP BY customer_id
) lo USING (customer_id);`,
      output: { cols: ["customer_id", "last_order"], num: [1, 0], rows: [["1001", "2025-03-14"], ["1002", "2025-02-27"], ["1003", "NULL"]] },
    },
    {
      file: "09_indexing_strategies.sql",
      title: "Indexing strategies",
      text: "Different index types for different access patterns — each one designed around the queries that actually run, not added blindly.",
      points: [
        "Composite index ordered to match filter + sort",
        "Partial index covers only the rows queries touch",
        "INCLUDE columns enable index-only scans",
        "Expression index supports case-insensitive lookups",
      ],
      usage: "<strong>Where I use it:</strong> improving performance with indexing strategies and execution-plan analysis.",
      sql: `-- Composite: matches WHERE customer_id = ? ORDER BY order_date DESC
CREATE INDEX CONCURRENTLY idx_orders_customer_date
    ON orders (customer_id, order_date DESC);

-- Partial: only the rows the dashboard actually queries
CREATE INDEX idx_orders_pending
    ON orders (created_at)
    WHERE status = 'PENDING';

-- Covering: enables index-only scans
CREATE INDEX idx_order_items_cover
    ON order_items (order_id) INCLUDE (quantity, unit_price);

-- Expression: case-insensitive email lookups
CREATE INDEX idx_customers_email_lower
    ON customers (LOWER(email));`,
      output: { text: "CREATE INDEX\nCREATE INDEX\nCREATE INDEX\nCREATE INDEX" },
    },
    {
      file: "10_explain_analyze.sql",
      title: "Execution plan analysis",
      text: "EXPLAIN (ANALYZE, BUFFERS) runs the query and shows the plan PostgreSQL chose, with estimated vs actual rows, timings and buffer usage.",
      points: [
        "Index Scan confirms the composite index is used",
        "LIMIT stops early — no full sort of the table",
        "Compare estimated vs actual rows to spot stale statistics",
      ],
      usage: "<strong>Where I use it:</strong> diagnosing slow production queries, then applying indexing and query-rewrite fixes.",
      sql: `EXPLAIN (ANALYZE, BUFFERS)
SELECT o.order_id,
       o.order_date,
       o.total_amount
FROM orders o
WHERE o.customer_id = 4821
ORDER BY o.order_date DESC
LIMIT 20;`,
      output: {
        text:
          '<span class="plan-node">Limit</span>  (cost=0.43..18.62 rows=20 width=22) (actual time=0.031..0.064 rows=20 loops=1)\n' +
          "  Buffers: shared hit=24\n" +
          '  -&gt;  <span class="plan-hl">Index Scan using idx_orders_customer_date on orders o</span>\n' +
          "        (cost=0.43..129.87 rows=142 width=22) (actual time=0.030..0.060 rows=20 loops=1)\n" +
          "        Index Cond: (customer_id = 4821)\n" +
          "        Buffers: shared hit=24\n" +
          "Planning Time: 0.142 ms\n" +
          "Execution Time: 0.081 ms",
      },
    },
    {
      file: "11_dba_maintenance.sql",
      title: "Database administration",
      text: "Day-to-day DBA work in SQL: find the most expensive statements with pg_stat_statements, keep tables healthy with VACUUM / ANALYZE and reindexing, and grant least-privilege access.",
      points: [
        "pg_stat_statements surfaces where time is really spent",
        "VACUUM ANALYZE reclaims space and refreshes planner statistics",
        "REINDEX CONCURRENTLY rebuilds bloated indexes without blocking writes",
        "Read-only roles follow the principle of least privilege",
      ],
      usage: "<strong>Alongside this:</strong> logical &amp; physical backups (pg_dump, pg_basebackup), pg_restore, point-in-time recovery with WAL archiving, and schema / version migrations.",
      sql: `-- Top statements by total execution time
SELECT LEFT(query, 48)                        AS query,
       calls,
       ROUND(total_exec_time::numeric, 1)     AS total_ms,
       ROUND(mean_exec_time::numeric, 2)      AS mean_ms
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 3;

-- Routine maintenance
VACUUM (ANALYZE, VERBOSE) orders;
REINDEX INDEX CONCURRENTLY idx_orders_customer_date;

-- Least-privilege access for reporting users
CREATE ROLE reporting_ro NOLOGIN;
GRANT USAGE  ON SCHEMA analytics TO reporting_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO reporting_ro;`,
      output: { cols: ["query", "calls", "total_ms", "mean_ms"], num: [0, 1, 1, 1], rows: [["SELECT o.order_id, o.order_date FROM orders o WH", "48,210", "9,642.0", "0.20"], ["UPDATE inventory SET on_hand = on_hand - $1 WHE", "12,904", "3,871.2", "0.30"], ["SELECT fn_reorder_point($1)", "3,115", "1,557.5", "0.50"]] },
    },
  ];

  (function sqlShowcase() {
    const tabsEl = $("#sql-tabs");
    if (!tabsEl) return;
    const codeEl = $("#sql-code"), gutterEl = $("#sql-gutter"), outEl = $("#sql-output");
    const fileEl = $("#sql-filename"), cursorEl = $("#sql-cursor"), statusEl = $("#sql-status");
    const titleEl = $("#sql-explain-title"), textEl = $("#sql-explain-text"), pointsEl = $("#sql-explain-points"), usageEl = $("#sql-explain-usage");
    const panel = $("#sql-panel");
    let current = 0, tw = null, started = false;

    tabsEl.innerHTML = SQL_TOPICS.map((t, i) =>
      `<button class="ide__file" type="button" role="tab" id="sql-tab-${i}" aria-controls="sql-panel" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-i="${i}">` +
      `<i class="fa-solid fa-file-code" aria-hidden="true"></i><span class="ide__file-name">${t.file}</span></button>`
    ).join("");
    const tabs = $$(".ide__file", tabsEl);

    function renderOutput(o) {
      if (o.text) return `<pre>${o.text}</pre>`;
      return `<table><thead><tr>${o.cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>` +
        o.rows.map((r) => `<tr>${r.map((c, i) => `<td class="${o.num[i] ? "num" : ""}">${escapeHtml(c)}</td>`).join("")}</tr>`).join("") +
        `</tbody></table><div class="muted" style="margin-top:8px">(${o.rows.length} row${o.rows.length > 1 ? "s" : ""})</div>`;
    }

    function updateCursor(text) {
      const lines = text.split("\n");
      cursorEl.textContent = `Ln ${lines.length}, Col ${lines[lines.length - 1].length + 1}`;
      const spans = gutterEl.children;
      for (let i = 0; i < spans.length; i++) spans[i].classList.toggle("is-current", i === lines.length - 1);
    }

    function load(i, { focus = false, animate = true } = {}) {
      current = i;
      const t = SQL_TOPICS[i];
      tabs.forEach((b, j) => {
        b.setAttribute("aria-selected", String(j === i));
        b.tabIndex = j === i ? 0 : -1;
      });
      panel.setAttribute("aria-labelledby", `sql-tab-${i}`);
      if (focus) tabs[i].focus();
      // keep the active file visible in the horizontal (mobile) file strip without scrolling the page
      if (tabsEl.scrollWidth > tabsEl.clientWidth) {
        const tb = tabs[i];
        tabsEl.scrollTo({ left: tb.offsetLeft - tabsEl.clientWidth / 2 + tb.offsetWidth / 2, behavior: reducedMotion ? "auto" : "smooth" });
      }

      fileEl.textContent = t.file;
      titleEl.textContent = t.title;
      textEl.textContent = t.text;
      pointsEl.innerHTML = t.points.map((p) => `<li>${escapeHtml(p)}</li>`).join("");
      usageEl.innerHTML = t.usage;

      const lineCount = t.sql.split("\n").length;
      gutterEl.innerHTML = Array.from({ length: lineCount }, (_, k) => `<span>${k + 1}</span>`).join("");
      outEl.classList.remove("in");
      outEl.innerHTML = renderOutput(t.output);
      panel.scrollTop = 0;
      panel.scrollLeft = 0;

      tw && tw.stop();
      const tokens = tokenize(t.sql);
      statusEl.textContent = "Typing…";
      const showAll = () => {
        statusEl.textContent = "Query OK";
        outEl.classList.add("in");
      };
      if (!animate) {
        codeEl.innerHTML = renderTokens(tokens);
        updateCursor(t.sql);
        showAll();
        return;
      }
      tw = typewriter({
        tokens, total: t.sql.length, cps: 260,
        onFrame: (n) => {
          codeEl.innerHTML = renderTokens(tokens, n) + (n < t.sql.length ? '<span class="caret" aria-hidden="true"></span>' : "");
          updateCursor(t.sql.slice(0, n));
        },
        onDone: showAll,
      });
    }

    tabsEl.addEventListener("click", (e) => {
      const b = e.target.closest(".ide__file");
      if (b) load(+b.dataset.i);
    });
    tabsEl.addEventListener("keydown", (e) => {
      const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
      if (e.key in keys) {
        e.preventDefault();
        load((current + keys[e.key] + SQL_TOPICS.length) % SQL_TOPICS.length, { focus: true });
      } else if (e.key === "Home") { e.preventDefault(); load(0, { focus: true }); }
      else if (e.key === "End") { e.preventDefault(); load(SQL_TOPICS.length - 1, { focus: true }); }
    });

    // click the editor to skip the typing animation
    panel.addEventListener("click", () => tw && tw.finish());
    $("#sql-replay").addEventListener("click", () => load(current));
    $("#sql-copy").addEventListener("click", (e) => copyText(SQL_TOPICS[current].sql, e.currentTarget));

    // static render first (no-JS-like baseline), animate when scrolled into view
    load(0, { animate: false });
    new IntersectionObserver(([entry], obs) => {
      if (entry.isIntersecting && !started) {
        started = true;
        load(current);
        obs.disconnect();
      }
    }, { threshold: 0.35 }).observe($(".ide"));
  })();

  /* ------------------------------------------------------------------
     Data engineering pipeline
     ------------------------------------------------------------------ */
  const STAGES = [
    {
      title: "Data Source",
      purpose: "Where data is born: transactional (OLTP) databases, REST APIs, CSV/JSON files and event logs. The goal here is to understand schemas, volumes and how often data changes.",
      tech: [["PostgreSQL", "pro"], ["MySQL", "pro"], ["REST APIs", "pro"], ["Operational app data", "pro"]],
    },
    {
      title: "Extraction",
      purpose: "Pulling data out of source systems reliably — full or incremental loads using timestamps or IDs — on a schedule, and landing it in a staging area without overloading production.",
      tech: [["SQL", "pro"], ["Python", "pro"], ["Apache Airflow", "pro"], ["n8n", "pro"]],
    },
    {
      title: "Transformation",
      purpose: "Cleaning, validating, deduplicating and reshaping raw data into consistent, business-ready tables. This is where data quality rules, reconciliation checks and business logic live.",
      tech: [["SQL", "pro"], ["PL/pgSQL", "pro"], ["Python", "pro"], ["Data Validation", "pro"], ["Pandas", "pro"], ["PySpark", "pro"]],
    },
    {
      title: "Data Warehouse",
      purpose: "A central, query-optimised store organised into fact and dimension tables (star schema) and layered into staging, core and mart zones for analytics.",
      tech: [["PostgreSQL", "pro"], ["Relational Data Modelling", "pro"], ["BigQuery", "pro"], ["Star Schema", "pro"]],
    },
    {
      title: "Analytics",
      purpose: "Turning modeled data into answers: analytical SQL, KPIs, reports and dashboards that business teams can trust and act on.",
      tech: [["Reporting SQL", "pro"], ["Reports & Dashboards", "pro"], ["Power BI", "pro"], ["Data Visualization", "pro"]],
    },
  ];

  (function pipeline() {
    const root = $("#pipeline");
    if (!root) return;
    const stages = $$(".stage", root);
    const detail = $("#stage-detail");
    const stepEl = $("#stage-step"), titleEl = $("#stage-title"), purposeEl = $("#stage-purpose"), techEl = $("#stage-tech");
    let current = -1;

    function select(i, focus = false) {
      if (i === current) return;
      current = i;
      stages.forEach((s, j) => {
        const on = j === i;
        s.classList.toggle("is-active", on);
        s.setAttribute("aria-selected", String(on));
        s.tabIndex = on ? 0 : -1;
      });
      if (focus) stages[i].focus();
      const s = STAGES[i];
      stepEl.textContent = `Stage ${i + 1} of ${STAGES.length}`;
      titleEl.textContent = s.title;
      purposeEl.textContent = s.purpose;
      techEl.innerHTML = s.tech.map(([name, lvl]) => `<li class="chip chip--${lvl}">${escapeHtml(name)}</li>`).join("");
      detail.setAttribute("aria-labelledby", stages[i].id || "");
      detail.classList.remove("swap");
      void detail.offsetWidth;
      detail.classList.add("swap");
    }

    stages.forEach((s, i) => {
      s.id = `stage-tab-${i}`;
      s.addEventListener("mouseenter", () => finePointer && select(i));
      s.addEventListener("focus", () => select(i));
      s.addEventListener("click", () => select(i));
    });
    root.addEventListener("keydown", (e) => {
      const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      if (e.key in keys) {
        e.preventDefault();
        select((current + keys[e.key] + stages.length) % stages.length, true);
      }
    });
    select(0);
  })();

  /* ------------------------------------------------------------------
     Clipboard helpers
     ------------------------------------------------------------------ */
  function copyText(text, btn) {
    const done = () => {
      if (!btn) return;
      const label = btn.querySelector("span");
      const icon = btn.querySelector("i");
      btn.classList.add("is-done");
      const prevLabel = label?.textContent, prevIcon = icon?.className;
      if (label) label.textContent = "Copied!";
      if (icon) icon.className = "fa-solid fa-check";
      btn.setAttribute("aria-label", "Copied");
      setTimeout(() => {
        btn.classList.remove("is-done");
        if (label) label.textContent = prevLabel;
        if (icon) icon.className = prevIcon;
        btn.setAttribute("aria-label", btn.id === "sql-copy" ? "Copy query" : "Copy email address");
      }, 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallback());
    } else fallback();
    function fallback() {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch (_) { /* ignore */ }
      ta.remove();
    }
  }
  $$("[data-copy]").forEach((b) => {
    b.setAttribute("aria-label", "Copy email address");
    b.addEventListener("click", () => copyText(b.dataset.copy, b));
  });

  /* footer year */
  const yearEl = $("#year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();
})();

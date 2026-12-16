/* ============================================================
   main.js — work filter, case-study dialogs, hash routing
   vanilla JS, no dependencies
   ============================================================ */
(function () {
  "use strict";

  /* ---------- year ---------- */
  var yr = document.getElementById("yr");
  if (yr) yr.textContent = String(new Date().getFullYear());

  /* ---------- nav scrolled state ---------- */
  var nav = document.getElementById("nav");
  function onScroll() {
    if (nav) nav.classList.toggle("scrolled", window.scrollY > 24);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- mobile menu ---------- */
  var menuBtn = document.getElementById("menuBtn");
  var navLinks = document.getElementById("navLinks");
  if (menuBtn && navLinks) {
    menuBtn.addEventListener("click", function () {
      var open = navLinks.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    navLinks.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () {
        navLinks.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* ---------- work filter ---------- */
  var CATS = ["all", "client", "product", "infra", "oss"];
  var cards = Array.prototype.slice.call(document.querySelectorAll(".card"));
  var filters = Array.prototype.slice.call(document.querySelectorAll(".filter"));
  var statusEl = document.getElementById("filterStatus");

  function setFilter(cat) {
    if (CATS.indexOf(cat) === -1) cat = "all";
    filters.forEach(function (f) {
      var on = f.getAttribute("data-filter") === cat;
      f.classList.toggle("is-on", on);
      f.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var visible = 0;
    cards.forEach(function (c) {
      var show = cat === "all" || c.getAttribute("data-cat") === cat;
      c.classList.toggle("hidden", !show);
      if (show) visible++;
    });
    if (statusEl) statusEl.textContent = visible + " / " + cards.length + " shown";
  }

  filters.forEach(function (f) {
    f.addEventListener("click", function () {
      setFilter(f.getAttribute("data-filter") || "all");
    });
  });

  /* ---------- case dialogs + hash routing ---------- */
  var dialogs = {};
  document.querySelectorAll("dialog.case").forEach(function (d) {
    var id = d.id || "";
    if (id.indexOf("case-") === 0) dialogs[id.slice(5)] = d;
  });

  var activeSlug = null;
  var lastInvoker = null;

  function slugFromHash() {
    var h = window.location.hash || "";
    if (h.indexOf("#case/") !== 0) return null;
    var raw = h.slice(6);
    try { return decodeURIComponent(raw); } catch (e) { return raw; }
  }

  function markHash(slug, push) {
    var target = "#case/" + slug;
    if (window.location.hash === target) return;
    if (push && window.history && history.pushState) {
      history.pushState({ slug: slug }, "", target);
    } else if (window.history && history.replaceState) {
      history.replaceState(null, "", target);
    }
  }

  function clearHash() {
    if ((window.location.hash || "").indexOf("#case/") !== 0) return;
    if (window.history && history.replaceState) {
      history.replaceState(null, "", window.location.pathname + window.location.search + "#work");
    }
  }

  function openCase(slug, push) {
    var d = dialogs[slug];
    if (!d) return false;
    if (activeSlug === slug) return true;
    if (activeSlug && dialogs[activeSlug] && dialogs[activeSlug].open) {
      dialogs[activeSlug].close();
    }
    activeSlug = slug;
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
    document.body.classList.add("case-open");
    markHash(slug, push !== false);
    return true;
  }

  function finishClose(slug) {
    if (activeSlug !== slug) return;
    activeSlug = null;
    document.body.classList.remove("case-open");
    clearHash();
    if (lastInvoker && typeof lastInvoker.focus === "function") {
      try { lastInvoker.focus(); } catch (e) { /* element gone */ }
    }
  }

  Object.keys(dialogs).forEach(function (slug) {
    var d = dialogs[slug];
    d.addEventListener("close", function () { finishClose(slug); });
    d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
    d.querySelectorAll("[data-close]").forEach(function (btn) {
      btn.addEventListener("click", function () { d.close(); });
    });
  });

  cards.forEach(function (card) {
    var btn = card.querySelector("[data-case]");
    if (!btn) return;
    btn.addEventListener("click", function () {
      lastInvoker = btn;
      openCase(btn.getAttribute("data-case"), true);
    });
  });

  function syncFromHash() {
    var slug = slugFromHash();
    if (slug && dialogs[slug]) {
      if (!dialogs[slug].open) openCase(slug, false);
    } else if (activeSlug && dialogs[activeSlug] && dialogs[activeSlug].open) {
      dialogs[activeSlug].close();
    }
  }
  window.addEventListener("hashchange", syncFromHash);
  window.addEventListener("popstate", syncFromHash);

  setFilter("all");
  syncFromHash();

  /* ---------- copy email ---------- */
  document.querySelectorAll(".copy-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var text = btn.getAttribute("data-copy") || "";
      function done() {
        btn.textContent = "copied";
        btn.classList.add("done");
        setTimeout(function () {
          btn.textContent = "copy";
          btn.classList.remove("done");
        }, 1600);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () {});
      } else {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); done(); } catch (e) { /* no clipboard */ }
        document.body.removeChild(ta);
      }
    });
  });

  /* ---------- scroll reveal ---------- */
  var revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var ro = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); ro.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    revealEls.forEach(function (el) { ro.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("in"); });
  }

  /* ---------- animated stat counters ---------- */
  function animateStat(el) {
    var to = parseInt(el.getAttribute("data-to"), 10) || 0;
    var suf = el.querySelector(".suf");
    var sufHTML = suf ? suf.outerHTML : "";
    var start = null, dur = 1300;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min((ts - start) / dur, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.innerHTML = Math.round(eased * to).toLocaleString("en-US") + sufHTML;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  var statsWrap = document.getElementById("stats");
  if (statsWrap && "IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var so = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          statsWrap.querySelectorAll(".val").forEach(animateStat);
          so.disconnect();
        }
      });
    }, { threshold: 0.4 });
    so.observe(statsWrap);
  }

  /* ---------- active nav link on scroll ---------- */
  var sectionIds = ["work", "services", "how", "career", "faq", "contact"];
  var sections = sectionIds.map(function (id) { return document.getElementById(id); }).filter(Boolean);
  var linkMap = {};
  document.querySelectorAll(".nav-links a").forEach(function (a) {
    var h = a.getAttribute("href");
    if (h && h.charAt(0) === "#") linkMap[h.slice(1)] = a;
  });
  if ("IntersectionObserver" in window && sections.length) {
    var ao = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          Object.keys(linkMap).forEach(function (k) { linkMap[k].classList.remove("active"); });
          if (linkMap[e.target.id]) linkMap[e.target.id].classList.add("active");
        }
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    sections.forEach(function (s) { ao.observe(s); });
  }
})();

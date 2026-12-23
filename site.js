// Dil, tema ve geri düğmesi. Oyun adresi #tr veya #en ile açar; yoksa tarayıcının dili kullanılır.
// Seçilen tema yalnız adreste (?theme=neon) taşınır, hiçbir şey saklanmaz.
(function () {
  var root = document.documentElement;
  var THEMES = ["sky", "ivory", "lavender", "dark", "neon", "ice", "forest"];
  var asked = /^#(tr|en)$/.exec(location.hash);
  var theme = new URLSearchParams(location.search).get("theme");
  root.dataset.theme = THEMES.indexOf(theme) < 0 ? "sky" : theme;
  root.dataset.lang = root.lang = asked ? asked[1] : /^tr/i.test(navigator.language) ? "tr" : "en";

  // Sayfalar arası bağlantılar dili ve temayı taşır.
  function links() {
    document.querySelectorAll("a[data-page]").forEach(function (a) {
      a.search = root.dataset.theme === "sky" ? "" : "?theme=" + root.dataset.theme;
      a.hash = root.dataset.lang;
    });
    document.querySelector("meta[name=theme-color]").content = getComputedStyle(root).getPropertyValue("--back").trim();
  }

  function show(lang) {
    root.dataset.lang = root.lang = lang;
    document.title = root.getAttribute("data-title-" + lang);
    links();
  }

  // Bölüm bağlantısı (#kvkk gibi) hangi dildeyse sayfa o dile geçer.
  function follow() {
    var id = decodeURIComponent(location.hash.slice(1)), el = document.getElementById(id), part = el && el.closest("body [lang]");
    if (id === "tr" || id === "en") show(id);
    else if (part) { show(part.lang); el.scrollIntoView(); }
  }

  // Başlığa yumuşak kayar: yol uzadıkça süre uzar (0,6–1,3 sn). Okuyucu sayfaya dokunursa hemen bırakır.
  function glide(el) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.scrollIntoView(); return; }
    var from = scrollY, room = root.scrollHeight - innerHeight;
    var to = Math.min(room, Math.max(0, from + el.getBoundingClientRect().top - parseFloat(getComputedStyle(el).scrollMarginTop)));
    var time = Math.min(1300, 600 + Math.abs(to - from) * .25), start = performance.now(), stop = new AbortController();
    ["wheel", "touchstart", "pointerdown", "keydown"].forEach(function (type) {
      addEventListener(type, function () { stop.abort(); }, { passive: true, signal: stop.signal });
    });
    requestAnimationFrame(function step(now) {
      if (stop.signal.aborted) return;
      var t = Math.min(1, Math.max(0, now - start) / time), ease = t < .5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2;
      scrollTo(0, from + (to - from) * ease);
      if (t < 1) requestAnimationFrame(step); else stop.abort();
    });
  }

  window.setTheme = function (name) {
    root.dataset.theme = name;
    var url = new URL(location.href);
    if (name === "sky") url.searchParams.delete("theme"); else url.searchParams.set("theme", name);
    history.replaceState(history.state, "", url);
    links();
  };

  document.addEventListener("DOMContentLoaded", function () {
    show(root.dataset.lang);
    follow();
    var first = root.dataset.lang;

    document.querySelector("[data-switch]").addEventListener("click", function () {
      var next = root.dataset.lang === "tr" ? "en" : "tr";
      history.replaceState(history.state, "", "#" + next);
      show(next);
      dispatchEvent(new Event("languagechange"));
    });

    // İçindekiler geçmişe kayıt eklemez; geri tuşu tek basışta önceki sayfaya döner.
    var toc = document.querySelectorAll(".toc");
    toc.forEach(function (box) {
      if (matchMedia("(max-width: 860px)").matches) box.open = false;
      box.addEventListener("click", function (e) {
        var a = e.target.closest("a");
        if (!a) return;
        e.preventDefault();
        history.replaceState(history.state, "", a.hash);
        glide(document.getElementById(decodeURIComponent(a.hash.slice(1))));
      });
    });

    // Ana sayfadan gelindiyse oraya geri dönülür; böylece yarım kalan el yerinde durur.
    var back = document.querySelector("[data-back]");
    if (back) back.addEventListener("click", function (e) {
      var home = new URL(back.href), from = document.referrer && new URL(document.referrer);
      if (!from || from.origin + from.pathname !== home.origin + home.pathname || history.length < 2 || root.dataset.lang !== first) return;
      e.preventDefault();
      history.back();
    });
  });
  addEventListener("hashchange", follow);
})();

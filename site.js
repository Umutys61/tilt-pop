// Sayfada tek dil gösterir. Oyun adresi #tr veya #en ile açar; yoksa tarayıcının dili kullanılır. Hiçbir şey saklanmaz.
(function () {
  var root = document.documentElement;

  function target() { return document.getElementById(decodeURIComponent(location.hash.slice(1))); }

  function show(lang) {
    root.dataset.lang = root.lang = lang;
    document.querySelectorAll("a[data-page]").forEach(function (a) { a.hash = lang; });
    document.title = root.getAttribute("data-title-" + lang);
  }

  // Bölüm bağlantısı (#kvkk gibi) hangi dildeyse sayfa o dile geçer.
  function follow() {
    var named = /^#(tr|en)$/.exec(location.hash), el = target(), part = el && el.closest("body [lang]");
    if (named) show(named[1]);
    else if (part) { show(part.lang); el.scrollIntoView(); }
  }

  var asked = /^#(tr|en)$/.exec(location.hash);
  root.dataset.lang = root.lang = asked ? asked[1] : /^tr/i.test(navigator.language) ? "tr" : "en";
  document.addEventListener("DOMContentLoaded", function () {
    show(root.dataset.lang);
    follow();
    document.querySelector("[data-switch]").addEventListener("click", function () {
      var next = root.dataset.lang === "tr" ? "en" : "tr";
      history.replaceState(null, "", "#" + next);
      show(next);
      dispatchEvent(new Event("languagechange"));
    });
  });
  addEventListener("hashchange", follow);
})();

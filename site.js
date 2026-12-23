// Sayfada tek dil gösterir. Oyun adresi #tr veya #en ile açar; yoksa tarayıcının dili kullanılır. Hiçbir şey saklanmaz.
(function () {
  var root = document.documentElement;

  function fromHash() {
    var id = decodeURIComponent(location.hash.slice(1));
    if (id === "tr" || id === "en") return id;
    var target = id && document.getElementById(id);
    var part = target && target.closest("body [lang]");
    return part ? part.lang : "";
  }

  function show(lang) {
    root.dataset.lang = root.lang = lang;
    document.querySelectorAll(".langs a").forEach(function (a) {
      if (a.hash === "#" + lang) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
    document.querySelectorAll("a[data-page]").forEach(function (a) { a.hash = lang; });
    var title = root.getAttribute("data-title-" + lang);
    if (title) document.title = title;
  }

  function follow() {
    var lang = fromHash();
    if (lang) show(lang);
    var id = location.hash.slice(1);
    if (id === "tr" || id === "en") scrollTo(0, 0);
    else if (lang) document.getElementById(decodeURIComponent(id)).scrollIntoView();
  }

  show(/^#(tr|en)$/.test(location.hash) ? location.hash.slice(1) : /^tr/i.test(navigator.language) ? "tr" : "en");
  document.addEventListener("DOMContentLoaded", function () { show(root.dataset.lang); follow(); });
  addEventListener("load", function () { if (/^#(tr|en)$/.test(location.hash)) scrollTo(0, 0); });
  addEventListener("hashchange", follow);
})();

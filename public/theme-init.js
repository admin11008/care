(function () {
  try {
    var t = localStorage.getItem('care_theme');
    if (t === 'dark') {
      document.documentElement.classList.add('dark');
      var m = document.querySelector('meta[name="theme-color"]');
      if (m) m.setAttribute('content', '#0F0B26');
    }
  } catch (e) {}
})();

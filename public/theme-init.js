// SPDX-License-Identifier: Apache-2.0
(function () {
  try {
    if (window.top !== window.self) {
      document.documentElement.textContent = "Framing is disabled.";
      return;
    }
    var saved = localStorage.getItem("cascade-theme");
    var t = saved === "light" || saved === "dark"
      ? saved
      : (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", t);
    // The menu stays as it was left. Before any choice it is open where there is room for it.
    var menu = localStorage.getItem("cascade-menu");
    if (menu ? menu === "open" : window.innerWidth >= 1500) document.documentElement.classList.add("rail-open");
  } catch (e) {
    document.documentElement.setAttribute("data-theme", "dark");
  }
})();

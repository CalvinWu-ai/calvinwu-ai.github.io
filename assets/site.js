"use strict";

for (const viewer of document.querySelectorAll("[data-viewer]")) {
  const list = viewer.querySelector(".choices");
  const tabs = Array.from(list.querySelectorAll("[data-choice]"));
  const panels = Array.from(viewer.querySelectorAll("[data-panel]"));
  if (!tabs.length || tabs.length !== panels.length) continue;

  list.setAttribute("role", "tablist");
  function select(index, focus = false) {
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      panels[i].hidden = !active;
    });
    if (focus) tabs[index].focus();
  }

  tabs.forEach((tab, index) => {
    const panel = panels[index];
    tab.id = panel.id + "-control";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panel.tabIndex = 0;
    tab.addEventListener("click", (event) => {
      event.preventDefault();
      select(index);
    });
    tab.addEventListener("keydown", (event) => {
      const targets = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index - 1 + tabs.length) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      };
      if (!Object.hasOwn(targets, event.key)) return;
      event.preventDefault();
      select(targets[event.key], true);
    });
  });

  const initial = panels.findIndex((panel) => "#" + panel.id === location.hash);
  select(initial < 0 ? 0 : initial);
}

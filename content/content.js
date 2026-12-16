/**
 * Page Lens — Content Script.
 * Работает в изолированном JS-мире, имеет доступ к DOM страницы.
 * Весь UI живёт в Shadow DOM (open) и не зависит от CSS сайта.
 */
(() => {
  "use strict";

  const HOST_ID = "page-lens-host";
  const WIDGET_CSS = `
    :host {
      all: initial;
      position: fixed;
      right: 18px;
      bottom: 18px;
      z-index: 2147483647;
      display: block;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif !important;
      font-size: 13px !important;
      font-weight: 400 !important;
      line-height: 1.35 !important;
      color: #1a342e !important;
      text-align: left !important;
      letter-spacing: normal !important;
      text-transform: none !important;
      direction: ltr !important;
      visibility: visible;
      opacity: 1;
    }
    *, *::before, *::after { box-sizing: border-box; }
    .panel {
      width: 310px;
      overflow: hidden;
      color: #1a342e;
      background: #fffdf8;
      border: 1px solid rgba(174, 200, 181, 0.9);
      border-radius: 21px;
      box-shadow: 0 18px 48px rgba(10, 35, 29, 0.28), 0 3px 10px rgba(10, 35, 29, 0.13);
    }
    .panel[data-collapsed="true"] { width: auto; border-radius: 999px; }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 11px 11px 11px 13px;
      color: #f8fdf4;
      background: radial-gradient(circle at 93% 0%, rgba(213,244,106,.17), transparent 8rem), linear-gradient(130deg, #163630, #0d3039);
    }
    .panel[data-collapsed="true"] .header { padding: 7px 8px 7px 9px; }
    .brand { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .brand-mark {
      display: grid; flex: none; width: 30px; height: 30px; place-items: center;
      color: #163830; background: #d5f46a; border-radius: 10px; box-shadow: 0 3px 0 rgba(2, 24, 20, .35);
      font-family: Georgia, serif; font-size: 25px; font-weight: 800; line-height: 1;
    }
    .panel[data-collapsed="true"] .brand-mark { width: 25px; height: 25px; border-radius: 8px; font-size: 20px; }
    .brand-copy { display: grid; gap: 2px; min-width: 0; }
    .brand-title { color: #f8fdf4; font-size: 14.5px; font-weight: 760; line-height: 1.05; letter-spacing: -.025em; white-space: nowrap; }
    .brand-subtitle { color: #9fc4b4; font-family: Consolas, monospace; font-size: 7.5px; font-weight: 500; letter-spacing: .09em; text-transform: uppercase; }
    .panel[data-collapsed="true"] .brand-subtitle { display: none; }
    .collapse-button {
      flex: none; display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 9px;
      color: #e4f4e9; background: rgba(255,255,255,.08); border: 1px solid rgba(208,235,220,.22); border-radius: 9px;
      font-family: inherit; font-size: 9.2px; font-weight: 650; line-height: 1; cursor: pointer; white-space: nowrap;
    }
    .collapse-button:hover { background: rgba(255,255,255,.15); }
    .collapse-button:focus-visible, .save-button:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid #1f8a7b; outline-offset: 2px; }
    .body { padding: 12px 13px 13px; }
    .panel[data-collapsed="true"] .body { display: none; }
    .site-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .site-domain {
      min-width: 0; overflow: hidden; color: #153d34; font-family: Consolas, monospace; font-size: 11px; font-weight: 700;
      text-overflow: ellipsis; white-space: nowrap;
    }
    .reading-pill { flex: none; display: inline-flex; align-items: center; min-height: 23px; padding: 0 8px; color: #173e31; background: #d5f46a; border-radius: 999px; font-size: 9.2px; font-weight: 750; white-space: nowrap; }
    .stats-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; margin-top: 10px; }
    .stat-card { display: grid; gap: 1px; min-width: 0; padding: 7px 5px 6px; text-align: center; background: #f0f6eb; border: 1px solid #dbe8d9; border-radius: 11px; }
    .stat-value { color: #163f34; font-size: 18px; font-weight: 780; line-height: 1.05; letter-spacing: -.035em; font-variant-numeric: tabular-nums; }
    .stat-label { color: #6a8278; font-size: 7.3px; font-weight: 650; line-height: 1.24; letter-spacing: .015em; }
    .stat-alert .stat-value { color: #b24838; }
    .stat-alert { background: #fff2ed; border-color: #f1cfc4; }
    .stats-note { margin: 7px 1px 0; color: #788d84; font-size: 8.4px; line-height: 1.35; }
    .section-title { margin: 12px 0 5px; color: #0c746f; font-size: 8px; font-weight: 800; letter-spacing: .115em; text-transform: uppercase; }
    .toggle-row {
      display: flex; align-items: center; gap: 8px; min-height: 36px; margin: 0 -4px; padding: 5px 5px; border-radius: 10px; cursor: pointer;
    }
    .toggle-row:hover { background: #f2f7ed; }
    .toggle-row input { flex: none; width: 16px; height: 16px; margin: 0; accent-color: #147d70; cursor: pointer; }
    .toggle-copy { display: grid; gap: 1px; min-width: 0; flex: 1; }
    .toggle-copy strong { color: #24443b; font-size: 10.8px; font-weight: 680; line-height: 1.25; }
    .toggle-copy small { color: #7a8f86; font-size: 8.2px; line-height: 1.3; }
    .toggle-mark { flex: none; display: grid; width: 18px; height: 18px; place-items: center; color: #eaffb0; background: #1a7667; border-radius: 6px; font-size: 10px; font-weight: 800; opacity: 0; transition: opacity .15s ease; }
    .toggle-row input:checked ~ .toggle-mark { opacity: 1; }
    .note-block { margin-top: 9px; padding-top: 10px; border-top: 1px solid #e1e9dd; }
    .note-label { display: block; margin-bottom: 5px; color: #284a40; font-size: 10.5px; font-weight: 680; }
    .note-domain { color: #0b766f; font-family: Consolas, monospace; font-size: 9.5px; font-weight: 700; overflow-wrap: anywhere; }
    textarea {
      display: block; width: 100%; min-height: 48px; max-height: 120px; padding: 7px 9px; resize: vertical;
      color: #203c33; background: #f8faf2; border: 1px solid #c5d8ca; border-radius: 10px;
      font-family: "Segoe UI", Arial, sans-serif; font-size: 11px; line-height: 1.42; outline: none;
    }
    textarea::placeholder { color: #91a49b; }
    textarea:focus { border-color: #278e80; box-shadow: 0 0 0 2px rgba(39,142,128,.11); }
    .note-footer { display: flex; align-items: center; justify-content: space-between; gap: 7px; margin-top: 6px; min-height: 27px; }
    .note-status { color: #667e75; font-size: 8.8px; font-weight: 600; line-height: 1.25; }
    .note-status[data-tone="success"] { color: #157254; }
    .note-status[data-tone="error"] { color: #a34234; }
    .save-button {
      flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 78px; height: 28px; padding: 0 12px;
      color: #f7fff2; background: #173b33; border: 0; border-radius: 9px; font-family: inherit; font-size: 9.5px; font-weight: 720; cursor: pointer;
    }
    .save-button:hover:not(:disabled) { background: #225f50; }
    .save-button:disabled { opacity: .6; cursor: wait; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
  `;

  // Если content script внедрён повторно, не создаём второй host.
  if (document.getElementById(HOST_ID)) return;

  const state = {
    stats: null,
    widgetVisible: true,
    collapsed: false,
    highlightHeadings: false,
    highlightImages: false,
    note: "",
    noteDirty: false,
  };
  const refs = {};
  const originalOutlines = new WeakMap();
  let host = null;
  let shadow = null;
  let noteStatusTimer = null;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /**
   * Статистика видимой страницы. Текст собственного виджета исключён:
   * Shadow DOM не входит в body.innerText, но на всякий случай временно
   * скрываем host на время синхронного замера и сразу возвращаем как было.
   */
  function collectPageStats() {
    const body = document.body;
    if (!body) {
      return { title: document.title || "", hostname: location.hostname, wordCount: 0, readingTimeMin: 1, headingsCount: 0, linksCount: 0, externalLinksCount: 0, imagesWithoutAlt: 0 };
    }
    const previousDisplay = host ? [host.style.getPropertyValue("display"), host.style.getPropertyPriority("display")] : null;
    if (host) host.style.setProperty("display", "none", "important");
    const visibleText = body.innerText || "";
    if (host) {
      if (previousDisplay[0]) host.style.setProperty("display", previousDisplay[0], previousDisplay[1]);
      else host.style.removeProperty("display");
    }
    const normalized = visibleText.replace(/\s+/g, " ").trim();
    const wordCount = normalized ? normalized.split(" ").filter((token) => /[\p{L}\p{N}]/u.test(token)).length : 0;
    const headingsCount = document.querySelectorAll("h1, h2, h3").length;
    const links = [...document.querySelectorAll("a[href]")];
    const currentHost = location.hostname.toLowerCase();
    const externalLinksCount = links.filter((link) => {
      try {
        const target = new URL(link.getAttribute("href"), location.href);
        return (target.protocol === "http:" || target.protocol === "https:") &&
          target.hostname !== "" && target.hostname.toLowerCase() !== currentHost;
      } catch {
        return false;
      }
    }).length;
    const imagesWithoutAlt = [...document.querySelectorAll("img")].filter((image) =>
      !image.hasAttribute("alt") || image.getAttribute("alt").trim() === "").length;
    return {
      title: document.title || "",
      hostname: location.hostname,
      wordCount,
      readingTimeMin: Math.max(1, Math.ceil(wordCount / 200)),
      headingsCount,
      linksCount: links.length,
      externalLinksCount,
      imagesWithoutAlt,
    };
  }

  function statCard(valueId, label, alert = false) {
    const card = el("div", `stat-card${alert ? " stat-alert" : ""}`);
    const value = el("strong", "stat-value", "—");
    value.id = valueId;
    card.append(value, el("span", "stat-label", label));
    refs[valueId] = value;
    return card;
  }

  function toggleRow(id, title, description) {
    const label = el("label", "toggle-row");
    label.htmlFor = id;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = id;
    const copy = el("span", "toggle-copy");
    copy.append(el("strong", "", title), el("small", "", description));
    label.append(input, copy, el("span", "toggle-mark", "✓"));
    return { label, input };
  }

  function mountWidget() {
    host = document.createElement("div");
    host.id = HOST_ID;
    document.body.appendChild(host);
    shadow = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = WIDGET_CSS;
    shadow.appendChild(style);

    const panel = el("section", "panel");
    panel.dataset.collapsed = "false";
    panel.setAttribute("aria-label", "Page Lens — анализатор страницы");

    const header = el("header", "header");
    const brand = el("div", "brand");
    brand.append(el("span", "brand-mark", "◉"));
    const brandCopy = el("div", "brand-copy");
    brandCopy.append(el("strong", "brand-title", "Page Lens"), el("span", "brand-subtitle", "page intelligence"));
    brand.append(brandCopy);
    const collapse = el("button", "collapse-button", "Свернуть ⌃");
    collapse.type = "button";
    collapse.setAttribute("aria-expanded", "true");
    header.append(brand, collapse);

    const body = el("div", "body");
    const siteRow = el("div", "site-row");
    refs.siteDomain = el("span", "site-domain", location.hostname || "локальная страница");
    refs.readingPill = el("span", "reading-pill", "≈ — мин");
    siteRow.append(refs.siteDomain, refs.readingPill);

    const stats = el("div", "stats-grid");
    stats.append(
      statCard("statWords", "слов на странице"),
      statCard("statHeadings", "заголовков H1–H3"),
      statCard("statExternal", "внешних ссылок"),
      statCard("statImages", "картинок без alt", true),
    );
    refs.statsNote = el("p", "stats-note", "Всего ссылок: —");

    body.append(siteRow, stats, refs.statsNote, el("p", "section-title", "Подсветка на странице"));
    const headingToggle = toggleRow("highlightHeadings", "Подсветить заголовки (H1–H3)", "Синяя рамка, без сдвига вёрстки");
    const imageToggle = toggleRow("highlightImages", "Показать img без alt", "Красная рамка — проверка доступности");
    refs.highlightHeadings = headingToggle.input;
    refs.highlightImages = imageToggle.input;
    body.append(headingToggle.label, imageToggle.label);

    const noteBlock = el("div", "note-block");
    const noteLabel = el("label", "note-label");
    noteLabel.htmlFor = "domainNote";
    noteLabel.append("Заметка для ");
    refs.noteDomain = el("span", "note-domain", location.hostname || "local");
    noteLabel.append(refs.noteDomain);
    refs.noteInput = el("textarea");
    refs.noteInput.id = "domainNote";
    refs.noteInput.placeholder = "Что важно запомнить на этом сайте?";
    refs.noteInput.maxLength = 5000;
    refs.noteInput.spellcheck = false;
    const noteFooter = el("div", "note-footer");
    refs.noteStatus = el("span", "note-status", "");
    refs.noteStatus.id = "noteStatus";
    refs.noteStatus.setAttribute("role", "status");
    refs.noteStatus.setAttribute("aria-live", "polite");
    refs.saveNote = el("button", "save-button", "Сохранить");
    refs.saveNote.type = "button";
    refs.saveNote.id = "saveNote";
    noteFooter.append(refs.noteStatus, refs.saveNote);
    noteBlock.append(noteLabel, refs.noteInput, noteFooter);
    body.append(noteBlock);
    panel.append(header, body);
    shadow.append(panel);

    refs.panel = panel;
    refs.collapse = collapse;
    refs.body = body;

    collapse.addEventListener("click", () => {
      state.collapsed = !state.collapsed;
      panel.dataset.collapsed = String(state.collapsed);
      collapse.textContent = state.collapsed ? "Развернуть ⌄" : "Свернуть ⌃";
      collapse.setAttribute("aria-expanded", String(!state.collapsed));
    });
    refs.highlightHeadings.addEventListener("change", () => {
      setHighlight("headings", refs.highlightHeadings.checked);
    });
    refs.highlightImages.addEventListener("change", () => {
      setHighlight("images", refs.highlightImages.checked);
    });
    refs.noteInput.addEventListener("input", () => {
      state.noteDirty = true;
      if (noteStatusTimer !== null) clearTimeout(noteStatusTimer);
      noteStatusTimer = null;
      setNoteStatus("Есть несохранённые изменения", "neutral");
    });
    refs.saveNote.addEventListener("click", () => {
      void saveNote().catch((error) => setNoteStatus(`Ошибка: ${error.message}`, "error"));
    });
  }

  function updateStats() {
    const stats = collectPageStats();
    state.stats = stats;
    refs.statWords.textContent = String(stats.wordCount);
    refs.statHeadings.textContent = String(stats.headingsCount);
    refs.statExternal.textContent = String(stats.externalLinksCount);
    refs.statImages.textContent = String(stats.imagesWithoutAlt);
    refs.siteDomain.textContent = stats.hostname || "локальная страница";
    refs.noteDomain.textContent = stats.hostname || "local";
    refs.readingPill.textContent = `≈ ${stats.readingTimeMin} мин чтения`;
    refs.statsNote.textContent = `Всего ссылок: ${stats.linksCount} · слов: ${stats.wordCount}`;
    return stats;
  }

  function rememberOutline(element) {
    if (originalOutlines.has(element)) return;
    originalOutlines.set(element, {
      outline: [element.style.getPropertyValue("outline"), element.style.getPropertyPriority("outline")],
      offset: [element.style.getPropertyValue("outline-offset"), element.style.getPropertyPriority("outline-offset")],
    });
  }

  function mark(element, color, width) {
    rememberOutline(element);
    element.style.setProperty("outline", `${width} solid ${color}`, "important");
    element.style.setProperty("outline-offset", "3px", "important");
  }

  function unmark(element) {
    const previous = originalOutlines.get(element);
    if (!previous) return;
    for (const [property, saved] of [["outline", previous.outline], ["outline-offset", previous.offset]]) {
      if (saved[0]) element.style.setProperty(property, saved[0], saved[1]);
      else element.style.removeProperty(property);
    }
    originalOutlines.delete(element);
  }

  function imagesWithoutAlt() {
    return [...document.querySelectorAll("img")].filter((image) => !image.hasAttribute("alt") || image.getAttribute("alt").trim() === "");
  }

  /** outline не меняет геометрию; исходные inline-значения восстанавливаются при снятии. */
  function applyHighlights() {
    for (const heading of document.querySelectorAll("h1, h2, h3")) {
      if (state.highlightHeadings) mark(heading, "#2563eb", "2px"); else unmark(heading);
    }
    for (const image of imagesWithoutAlt()) {
      if (state.highlightImages) mark(image, "#dc2626", "3px"); else unmark(image);
    }
  }

  function getPublicState() {
    return {
      widgetVisible: state.widgetVisible,
      collapsed: state.collapsed,
      highlightHeadings: state.highlightHeadings,
      highlightImages: state.highlightImages,
    };
  }

  function syncControls() {
    refs.highlightHeadings.checked = state.highlightHeadings;
    refs.highlightImages.checked = state.highlightImages;
  }

  function setHighlight(kind, enabled) {
    if (kind === "headings") state.highlightHeadings = Boolean(enabled);
    else if (kind === "images") state.highlightImages = Boolean(enabled);
    else throw new TypeError(`Неизвестный тип подсветки: ${kind}`);
    syncControls();
    applyHighlights();
    return getPublicState();
  }

  function setWidgetVisibility(visible) {
    state.widgetVisible = Boolean(visible);
    host.style.setProperty("display", state.widgetVisible ? "block" : "none", "important");
    return getPublicState();
  }

  function setNoteStatus(text, tone = "neutral") {
    refs.noteStatus.textContent = text;
    refs.noteStatus.dataset.tone = tone;
  }

  async function loadNote() {
    try {
      const response = await chrome.runtime.sendMessage({ type: "GET_DOMAIN_NOTE", payload: { hostname: location.hostname } });
      if (!response?.ok) throw new Error(response?.error || "Фоновый обработчик недоступен");
      state.note = response.note || "";
      if (!state.noteDirty) refs.noteInput.value = state.note;
      if (state.note && !state.noteDirty) setNoteStatus("Заметка загружена", "neutral");
    } catch (error) {
      if (/Extension context invalidated/i.test(String(error?.message))) {
        setNoteStatus("Расширение обновлено — обновите страницу (F5)", "error");
      } else {
        setNoteStatus(`Не удалось загрузить заметку: ${error?.message || error}`, "error");
      }
    }
  }

  async function saveNote() {
    if (refs.saveNote.disabled) return;
    refs.saveNote.disabled = true;
    setNoteStatus("Сохраняем…", "neutral");
    try {
      const text = refs.noteInput.value.trim();
      const response = await chrome.runtime.sendMessage({ type: "SAVE_DOMAIN_NOTE", payload: { hostname: location.hostname, text } });
      if (!response?.ok) throw new Error(response?.error || "Не удалось сохранить заметку");
      state.note = response.note || "";
      state.noteDirty = false;
      refs.noteInput.value = state.note;
      setNoteStatus(response.deleted ? "Заметка удалена" : "Сохранено", "success");
    } catch (error) {
      const message = /Extension context invalidated/i.test(String(error?.message))
        ? "Расширение обновлено — обновите страницу (F5)"
        : `Ошибка сохранения: ${error?.message || error}`;
      setNoteStatus(message, "error");
    } finally {
      refs.saveNote.disabled = false;
    }
  }

  // Синхронный onMessage: все операции здесь быстрые и не требуют return true.
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== "string") return false;
    try {
      if (message.type === "GET_STATS") {
        sendResponse({ ok: true, stats: updateStats(), ...getPublicState() });
        return false;
      }
      if (message.type === "TOGGLE_WIDGET") {
        const desired = typeof message.payload?.visible === "boolean" ? message.payload.visible : !state.widgetVisible;
        sendResponse({ ok: true, ...setWidgetVisibility(desired) });
        return false;
      }
      if (message.type === "SET_HIGHLIGHT") {
        const kind = message.payload?.target || message.payload?.kind;
        const publicState = setHighlight(kind, Boolean(message.payload?.enabled));
        sendResponse({ ok: true, ...publicState });
        return false;
      }
      if (message.type === "SYNC_NOTE") {
        if (message.payload?.hostname && message.payload.hostname.toLowerCase() === location.hostname.toLowerCase()) {
          state.note = typeof message.payload.note === "string" ? message.payload.note : "";
          state.noteDirty = false;
          refs.noteInput.value = state.note;
          setNoteStatus(state.note ? "Заметка обновлена" : "Заметка удалена", "success");
        }
        sendResponse({ ok: true, note: state.note });
        return false;
      }
    } catch (error) {
      sendResponse({ ok: false, error: error.message });
      return false;
    }
    return false;
  });

  mountWidget();
  updateStats();
  void loadNote();
})();

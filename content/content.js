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
      position: fixed !important;
      right: 18px !important;
      bottom: 18px !important;
      z-index: 2147483647 !important;
      display: block;
      font-family: "Segoe UI", Arial, sans-serif !important;
      font-size: 13px !important;
      font-weight: 400 !important;
      line-height: 1.4 !important;
      color: #f7fbff !important;
      text-align: left !important;
      letter-spacing: normal !important;
      text-transform: none !important;
      direction: ltr !important;
      color-scheme: dark;
    }
    *, *::before, *::after { box-sizing: border-box; }
    .panel {
      width: min(310px, calc(100vw - 36px)); max-height: calc(100vh - 36px);
      overflow: auto; scrollbar-width: thin; background: #111c34; border: 1px solid #354969;
      color: #f7fbff; border-radius: 17px; box-shadow: 0 16px 48px #101a3540,0 2px 6px #101a3525;
    }
    .header,.brand,.site-row,.toggle-row,.note-footer { display: flex; align-items: center; gap: 9px; }
    .header,.site-row,.note-footer { justify-content: space-between; }
    .header { padding: 12px 14px; border-bottom: 1px solid #30405c; }
    .brand-mark { display: block; position: relative; width: 23px; height: 23px; font-size: 0; }
    .brand-mark::before { content:""; position:absolute; inset:1px 5px 5px 1px; border:3px solid #69def6; border-radius:50%; }
    .brand-mark::after { content:""; position:absolute; width:10px; height:4px; right:0; bottom:3px; background:#ff965d; border-radius:3px; transform:rotate(45deg); }
    .brand-title { font-size: 17px; font-weight: 700; letter-spacing: -.5px; }
    .panel[data-collapsed="true"] { width: fit-content; }
    .panel[data-collapsed="true"] .header { border: 0; padding: 8px 11px; }
    .panel[data-collapsed="true"] .body { display: none; }
    button, textarea { font: inherit; }
    button { border: 0; cursor: pointer; font-weight: 600; }
    button:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid #69def6; outline-offset: 3px; }
    .collapse-button { color: #d7e4f6; background: #263753; padding: 6px 9px; border-radius: 7px; font-size: 11px; }
    .collapse-button:hover { background:#354969; }
    .body { padding: 12px 14px 14px; }
    .site-domain { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#69def6; font: 600 13px Consolas, monospace; }
    .reading-pill { color:#bfcee5; font-size:12px; white-space:nowrap; }
    .stats-grid { display:grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap:6px; margin:11px 0 8px; }
    .stat-card { display:flex; flex-direction:column; padding:9px 10px; background:#21314d; border-radius:9px; }
    .stat-value { font-size:21px; line-height:1.15; font-weight:680; overflow-wrap:anywhere; }
    .stat-label { color:#c5d2e8; font-size:11px; margin-top:3px; }
    .stat-alert .stat-value { color:#ffb184; }
    .stats-note { margin:0; font-size:11px; color:#b3c3dd; }
    .section-title { margin:13px 0 4px; padding-top:11px; border-top:1px solid #344360; font-size:11px; font-weight:600; color:#b3c3dd; }
    .toggle-row { padding:7px 0; cursor:pointer; }
    .toggle-copy { flex:1; order:-1; }
    .toggle-copy strong { font-size:12.5px; font-weight:550; }
    .toggle-copy small,.toggle-mark { display:none; }
    .toggle-row input { appearance:none; border:none; margin:0; padding:3px; width:32px; height:19px; border-radius:20px; background:#50617b; cursor:pointer; }
    .toggle-row input::before { display:block; content:""; width:13px; height:13px; border-radius:50%; background:white; }
    .toggle-row input:checked { background:#69def6; }
    .toggle-row input:checked::before { margin-left:auto; background:#111c34; }
    .note-block { margin-top:8px; padding-top:12px; border-top:1px solid #344360; }
    .note-label { display:block; overflow-wrap:anywhere; margin-bottom:8px; font-weight:600; }
    .note-domain { color:#69def6; }
    textarea { display:block; color:white; background:#1b2943; border:1px solid #425271; border-radius:9px; padding:10px; resize:vertical; width:100%; min-height:72px; max-height:155px; }
    textarea::placeholder { color:#aebfd8; }
    .note-footer { margin-top:10px; }
    .note-status { font-size:11px; color:#c0cde2; overflow-wrap:anywhere; }
    .note-status[data-tone=success] { color:#82e4bc; }
    .note-status[data-tone=error] { color:#ffac98; }
    .save-button { background:#69def6; color:#111c34; padding:8px 16px; border-radius:8px; }
    .save-button:hover { background:#a1edff; }
    .save-button:disabled { opacity:.6; }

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
    brand.append(el("span", "brand-mark"));
    const brandCopy = el("div", "brand-copy");
    brandCopy.append(el("strong", "brand-title", "Page Lens"));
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
    refs.noteInput.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        refs.saveNote.click();
      }
    });
    refs.saveNote.title = "Ctrl / Cmd + Enter";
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
    refs.statImages.parentElement.classList.toggle("stat-alert", stats.imagesWithoutAlt > 0);
    if (state.highlightHeadings || state.highlightImages) applyHighlights();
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

  /** outline не меняет геометрию; исходные inline-значения восстанавливаются при снятии. */
  function applyHighlights() {
    for (const heading of document.querySelectorAll("h1, h2, h3")) {
      if (state.highlightHeadings) mark(heading, "#2563eb", "2px"); else unmark(heading);
    }
    for (const image of document.images) {
      if (state.highlightImages && !image.alt.trim()) mark(image, "#dc2626", "3px");
      else unmark(image);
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
      if (refs.noteInput.value.trim() !== text) {
        setNoteStatus("Есть несохранённые изменения", "neutral");
        return;
      }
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

const $ = (id) => document.getElementById(id);
const state = { tab: null, hostname: "", stats: null, widgetVisible: true, highlightHeadings: false, highlightImages: false, notes: [] };
let toastTimer = null;

function showToast(text) {
  const toast = $("toast");
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1900);
}

function formatTime(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const time = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  return sameDay ? `сегодня, ${time}` : date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

function applyControlState(source) {
  state.widgetVisible = Boolean(source.widgetVisible);
  state.highlightHeadings = Boolean(source.highlightHeadings);
  state.highlightImages = Boolean(source.highlightImages);
  $("toggleWidget").setAttribute("aria-pressed", String(state.widgetVisible));
  $("toggleWidget").querySelector(".control-copy strong").textContent = state.widgetVisible ? "Скрыть виджет на странице" : "Показать виджет на странице";
  $("widgetState").textContent = state.widgetVisible ? "видим" : "скрыт";
  $("widgetState").classList.toggle("off", !state.widgetVisible);
  $("toggleHeadings").setAttribute("aria-pressed", String(state.highlightHeadings));
  $("toggleImages").setAttribute("aria-pressed", String(state.highlightImages));
}

function applyStats(response) {
  const s = response.stats;
  state.stats = s;
  state.hostname = s.hostname || "";
  $("siteDomain").textContent = s.hostname || "локальная страница";
  $("connectionBadge").textContent = "на связи";
  $("connectionBadge").classList.remove("offline");
  $("pageTitle").textContent = s.title || "Без заголовка";
  $("statWords").textContent = s.wordCount.toLocaleString("ru-RU");
  $("statReading").textContent = `${s.readingTimeMin} мин`;
  $("statHeadings").textContent = String(s.headingsCount);
  $("statExternal").textContent = String(s.externalLinksCount);
  $("statImages").textContent = String(s.imagesWithoutAlt);
  $("statImages").classList.toggle("warn", s.imagesWithoutAlt > 0);
  $("linksNote").textContent = `Всего ссылок: ${s.linksCount} · внешних: ${s.externalLinksCount} · ${s.wordCount.toLocaleString("ru-RU")} слов`;
  $("controls").hidden = false;
  $("controls").querySelectorAll("button").forEach((button) => { button.disabled = false; });
  $("unavailable").hidden = true;
  applyControlState(response);
  renderNotes();
}

function showUnavailable(tab) {
  state.stats = null;
  state.hostname = "";
  $("siteDomain").textContent = "системная страница";
  $("connectionBadge").textContent = "нет доступа";
  $("connectionBadge").classList.add("offline");
  $("pageTitle").textContent = "Инспектор страницы недоступен";
  for (const id of ["statWords", "statReading", "statHeadings", "statExternal", "statImages"]) $(id).textContent = "—";
  $("linksNote").textContent = tab?.url ? tab.url.slice(0, 80) : "Content Script не внедрён";
  $("statImages").classList.remove("warn");
  $("controls").hidden = true;
  $("unavailable").hidden = false;
  renderNotes();
}

async function sendToTab(message) {
  if (!state.tab?.id) throw new Error("Активная вкладка не найдена");
  return await chrome.tabs.sendMessage(state.tab.id, message);
}

async function refreshNotes() {
  try {
    const response = await chrome.runtime.sendMessage({ type: "GET_ALL_NOTES" });
    if (!response?.ok) throw new Error(response?.error || "Не удалось получить заметки");
    state.notes = response.notes || [];
  } catch (error) {
    state.notes = [];
    showToast(`Заметки недоступны: ${error.message}`);
  }
  renderNotes();
}

function renderNotes() {
  const list = $("notesList");
  list.replaceChildren();
  const query = $("noteSearch").value.trim().toLocaleLowerCase("ru");
  const matches = state.notes.filter(({hostname, note}) =>
    !query || [hostname, note].some(value => value.toLocaleLowerCase("ru").includes(query))
  );
  $("notesCount").textContent = query ? `${matches.length} из ${state.notes.length}` : String(state.notes.length);
  if (!state.notes.length) {
    const empty = document.createElement("div");
    empty.className = "empty-notes";
    empty.textContent = "Заметок пока нет. Откройте сайт и сохраните первую заметку в виджете Page Lens.";
    list.appendChild(empty);
    return;
  }
  if (!matches.length) {
    const empty = document.createElement("div");
    empty.className = "empty-notes";
    empty.textContent = "Нет совпадений. Попробуйте другое слово или название сайта.";
    list.appendChild(empty);
  }
  for (const note of matches) {
    const row = document.createElement("article");
    row.className = `note-row${note.hostname === state.hostname ? " current" : ""}`;
    row.dataset.hostname = note.hostname;
    const dot = document.createElement("span");
    dot.className = "note-dot";
    const copy = document.createElement("div");
    copy.className = "note-copy";
    const line = document.createElement("div");
    line.className = "note-domain-line";
    const domain = document.createElement("strong");
    domain.textContent = note.hostname;
    domain.title = note.hostname;
    const time = document.createElement("time");
    time.textContent = formatTime(note.updatedAt);
    if (note.updatedAt) time.dateTime = note.updatedAt;
    line.append(domain, time);
    const text = document.createElement("p");
    text.className = "note-text";
    text.textContent = note.note;
    text.title = note.note;
    copy.append(line, text);
    const actions = document.createElement("div");
    actions.className = "note-actions";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "note-open";
    open.dataset.action = "open";
    open.dataset.hostname = note.hostname;
    open.textContent = "Перейти ↗";
    open.title = `Открыть ${note.hostname}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "note-delete";
    remove.dataset.action = "delete";
    remove.dataset.hostname = note.hostname;
    remove.textContent = "×";
    remove.title = "Удалить заметку";
    remove.setAttribute("aria-label", `Удалить заметку для ${note.hostname}`);
    actions.append(open, remove);
    row.append(dot, copy, actions);
    list.appendChild(row);
  }
}

async function mutateActive(message, busyButton, done) {
  busyButton.disabled = true;
  try {
    const response = await sendToTab(message);
    if (!response?.ok) throw new Error(response?.error || "Команда не выполнена");
    applyControlState(response);
    done?.(response);
  } catch (error) {
    showToast(error.message);
  } finally {
    busyButton.disabled = false;
  }
}

function bindUi() {
  $("noteSearch").addEventListener("input", renderNotes);
  $("refresh").addEventListener("click", async () => {
    $("refresh").disabled = true;
    try {
      await refresh();
      if (state.stats) showToast("Статистика обновлена");
    } finally {
      $("refresh").disabled = false;
    }
  });
  $("toggleWidget").addEventListener("click", async (event) => {
    await mutateActive({ type: "TOGGLE_WIDGET" }, event.currentTarget, (response) => {
      showToast(response.widgetVisible ? "Виджет показан на странице" : "Виджет скрыт на странице");
    });
  });
  $("toggleHeadings").addEventListener("click", async (event) => {
    const enabled = !state.highlightHeadings;
    await mutateActive({ type: "SET_HIGHLIGHT", payload: { target: "headings", enabled } }, event.currentTarget, () => {
      showToast(enabled ? "Подсветка заголовков включена" : "Подсветка заголовков выключена");
    });
  });
  $("toggleImages").addEventListener("click", async (event) => {
    const enabled = !state.highlightImages;
    await mutateActive({ type: "SET_HIGHLIGHT", payload: { target: "images", enabled } }, event.currentTarget, () => {
      showToast(enabled ? "Картинки без alt подсвечены" : "Подсветка картинок выключена");
    });
  });
  $("notesList").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const { action, hostname } = button.dataset;
    if (action === "open") {
      const protocol = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(hostname) ? "http" : "https";
      await chrome.tabs.create({ url: `${protocol}://${hostname}` });
      return;
    }
    if (action === "delete") {
      button.disabled = true;
      try {
        const response = await chrome.runtime.sendMessage({ type: "SAVE_DOMAIN_NOTE", payload: { hostname, text: "" } });
        if (!response?.ok) throw new Error(response?.error || "Не удалось удалить заметку");
        if (state.tab?.id && state.hostname === hostname) {
          try {
            await chrome.tabs.sendMessage(state.tab.id, { type: "SYNC_NOTE", payload: { hostname, note: "" } });
          } catch {
            // Вкладка могла закрыться или контекст расширения обновился — список всё равно обновим.
          }
        }
        showToast(`Заметка для ${hostname} удалена`);
        await refreshNotes();
      } catch (error) {
        showToast(error.message);
        button.disabled = false;
      }
    }
  });
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.domainNotes) void refreshNotes();
  });
}

async function refresh() {
  const notesPromise = refreshNotes();
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    state.tab = tab || null;
    if (!tab?.id) {
      showUnavailable(tab);
      await notesPromise;
      return;
    }
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_STATS" });
      if (!response?.ok || !response.stats) throw new Error("Content Script не ответил");
      applyStats(response);
    } catch {
      // Ожидаемо для chrome://, edge://, chrome-extension://, Chrome Web Store, пустых вкладок.
      showUnavailable(tab);
    }
  } catch {
    showUnavailable(null);
  }
  await notesPromise;
}

bindUi();
void refresh();

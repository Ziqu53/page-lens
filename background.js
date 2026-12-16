/**
 * Page Lens — фоновый Service Worker (MV3, ES module).
 * Хранит только заметки по доменам в chrome.storage.local.
 * Слушатель onMessage синхронный и возвращает true для асинхронного sendResponse.
 */

const STORAGE_KEY = "domainNotes";
const MAX_NOTE_LENGTH = 5000;

function normalizeHostname(value) {
  if (typeof value !== "string") throw new TypeError("hostname должен быть строкой");
  const hostname = value.trim().toLowerCase();
  if (!hostname || hostname.length > 253 || /[\s/\\?#@]/.test(hostname)) {
    throw new TypeError("Некорректный hostname");
  }
  return hostname;
}

async function getNotesMap() {
  const stored = await chrome.storage.local.get({ [STORAGE_KEY]: {} });
  const map = stored[STORAGE_KEY];
  return map && typeof map === "object" && !Array.isArray(map) ? map : {};
}

async function getDomainNote(hostname) {
  const key = normalizeHostname(hostname);
  const entry = (await getNotesMap())[key];
  if (typeof entry === "string") return { hostname: key, note: entry, updatedAt: null };
  return { hostname: key, note: typeof entry?.text === "string" ? entry.text : "", updatedAt: entry?.updatedAt || null };
}

async function saveDomainNote(hostname, text) {
  const key = normalizeHostname(hostname);
  if (typeof text !== "string") throw new TypeError("text должен быть строкой");
  const trimmed = text.trim();
  const notes = { ...(await getNotesMap()) };
  if (!trimmed) {
    delete notes[key];
    await chrome.storage.local.set({ [STORAGE_KEY]: notes });
    return { hostname: key, note: "", updatedAt: null, deleted: true };
  }
  if (trimmed.length > MAX_NOTE_LENGTH) throw new RangeError(`Заметка не длиннее ${MAX_NOTE_LENGTH} символов`);
  const updatedAt = new Date().toISOString();
  notes[key] = { text: trimmed, updatedAt };
  await chrome.storage.local.set({ [STORAGE_KEY]: notes });
  return { hostname: key, note: trimmed, updatedAt, deleted: false };
}

async function getAllNotes() {
  const map = await getNotesMap();
  return Object.entries(map)
    .map(([hostname, entry]) => ({
      hostname,
      note: typeof entry === "string" ? entry : typeof entry?.text === "string" ? entry.text : "",
      updatedAt: typeof entry === "string" ? null : entry?.updatedAt || null,
    }))
    .filter((item) => item.note)
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
}

/**
 * ВАЖНО: НЕ async function. Возвращаем true синхронно, а ответ отправляем
 * позже из асинхронной IIFE. Иначе канал закрывается и popup получает undefined.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return false;
  if (message.type === "GET_DOMAIN_NOTE") {
    (async () => {
      try {
        const result = await getDomainNote(message.payload?.hostname);
        sendResponse({ ok: true, ...result });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  }
  if (message.type === "SAVE_DOMAIN_NOTE") {
    (async () => {
      try {
        const result = await saveDomainNote(message.payload?.hostname, message.payload?.text ?? "");
        sendResponse({ ok: true, ...result });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  }
  if (message.type === "GET_ALL_NOTES") {
    (async () => {
      try {
        sendResponse({ ok: true, notes: await getAllNotes() });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  }
  return false;
});

chrome.runtime.onInstalled.addListener(() => {
  void chrome.storage.local.get({ [STORAGE_KEY]: {} }).then((stored) => {
    const map = stored[STORAGE_KEY];
    if (!map || typeof map !== "object" || Array.isArray(map)) return chrome.storage.local.set({ [STORAGE_KEY]: {} });
    return undefined;
  });
});

// Для unit-тестов/диагностики в DevTools Service Worker (не влияет на работу).
globalThis.__pageLensBackground = { getDomainNote, saveDomainNote, getAllNotes, STORAGE_KEY };

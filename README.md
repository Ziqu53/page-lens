# Page Lens · Анализ страниц и заметки

Расширение Chromium Manifest V3 подсчитывает слова, заголовки и ссылки, показывает время чтения и выделяет изображения без описания. Заметки хранятся локально по доменам. Сборка и сторонние библиотеки не нужны.

[Отчёт](docs/REPORT.pdf) · [Окно расширения](docs/screenshots/05-popup.png) · [Служебная страница](docs/screenshots/06-unavailable.png) · [Исходный проект](https://github.com/oen23/8888/tree/dbf9982)

![Виджет на демонстрационной странице](docs/screenshots/04-widget.png)

## Что изменилось

- Виджет получил тёмную тему и переключатели подсветки. Заметку можно сохранить кнопкой или сочетанием Ctrl+Enter (на Mac — Cmd+Enter).
- Кнопка «Обновить» пересчитывает статистику активной вкладки, в том числе после изменения страницы.
- В окне расширения можно искать по домену или тексту заметки. Права доступа расширения остались прежними.

## Проверка обновлённого интерфейса

В тестовом профиле Edge при открытии локальной статьи «Свет у горного озера» Page Lens показал 267 слов, 2 минуты чтения, 5 заголовков и 3 ссылки, из них 2 внешние. Два изображения намеренно оставлены без непустого описания для проверки подсветки. После добавления тестового заголовка кнопка обновления показала 6 заголовков.

Проверены сворачивание, скрытие и восстановление виджета, обе подсветки, сохранение и удаление заметки, её поиск и отображение списка при недоступном инспекторе. Скриншоты 04–06 относятся к новой версии, 01–03 и исходные логи сохранены для сравнения.

## Установка и запуск

1. Распакуйте ZIP-архив. На странице `edge://extensions` или `chrome://extensions` включите **режим разработчика**. Нажмите **«Загрузить распакованное расширение»** и выберите папку, в корне которой находится `manifest.json`.
2. Откройте обычный сайт по HTTP или HTTPS. Если установлен Python, для примера из проекта можно запустить в распакованной папке локальный сервер командой `python -m http.server 8766 --bind 127.0.0.1` и перейти на `http://127.0.0.1:8766/demo/index.html`. В правом нижнем углу появится Page Lens.
3. Нажмите значок расширения на панели инструментов, чтобы открыть окно со статистикой и поиском заметок. Значок можно закрепить через меню «Расширения».
4. После изменения кода нажмите «Обновить» на карточке расширения и **F5 на открытой вкладке сайта**: иначе старый Content Script получит `Extension context invalidated`.

## Структура

```text
./
├── manifest.json              # MV3; storage, activeTab; HTTP/HTTPS; SW module
├── background.js              # заметки по доменам, onMessage, return true
├── content/content.js         # collectPageStats(), Shadow DOM, подсветки, заметки
├── popup/                     # popup.html, popup.css, popup.js
├── demo/index.html            # демонстрационная страница
├── icons/                     # значки расширения
└── docs/screenshots, docs/logs, docs/REPORT.md, docs/REPORT.pdf
```

## Часть 1. Content Script и `collectPageStats()`

`manifest.json`: `content_scripts[{matches:["https://*/*","http://*/*"], js:["content/content.js"], run_at:"document_idle"}]`. Скрипт запускается после построения DOM, на `edge://`, `chrome://`, `chrome-extension://` и Chrome Web Store не внедряется. Разрешения только `storage` и `activeTab`; `tabs` не запрашивается.

Поля ответа `collectPageStats()` и значения на статье «Поле зрения» в исходной проверке:

| Поле | Как считается |
|---|---|
| `title` | `document.title` |
| `hostname` | `location.hostname` |
| `wordCount` | `document.body.innerText`, пробелы/переносы нормализуются; токены без букв/цифр отбрасываются. На время синхронного замера Shadow Host скрывается, поэтому текст виджета в `innerText` не попадает (Shadow DOM и так не входит в световой `innerText`). |
| `readingTimeMin` | `Math.max(1, Math.ceil(wordCount / 200))` |
| `headingsCount` | `document.querySelectorAll("h1,h2,h3").length` — 5 на демо-статье |
| `linksCount` | все `a[href]` — 3 |
| `externalLinksCount` | ссылки с `http:`/`https:`, у которых `URL.hostname !== location.hostname` — 2 (MDN и Wikipedia); внутренняя относительная ссылка не считается |
| `imagesWithoutAlt` | `img`, у которого нет атрибута `alt` **или** `alt.trim()===""` — 2; картинка с непустым `alt` не считается |

Ответ Content Script на исходной тестовой странице:
```json
{"title":"Дизайн, который говорит: интерфейс без лишних слов — Поле зрения","hostname":"localhost","wordCount":267,"readingTimeMin":2,"headingsCount":5,"linksCount":3,"externalLinksCount":2,"imagesWithoutAlt":2}
```

## Часть 2. Изолированный виджет Shadow DOM

В обновлённой версии Page Lens на большом экране панель занимает 310 пикселей по ширине. На тёмно-синем фоне выделены метрики, два флажка подсветки и поле заметки для текущего домена. Панель можно свернуть, оставив доступной кнопку разворачивания.

- `#page-lens-host` — единственный добавленный элемент в `document.body` (без детей в light DOM). `host.attachShadow({mode:"open"})`, внутри — статический `<style>` и собранное через `document.createElement` дерево. В Elements виден `▼ div#page-lens-host → ▼ #shadow-root (open)`.
- `:host { all: initial; position:fixed; right:18px; bottom:18px; z-index:2147483647; display:block; font-family:…; font-size:13px; line-height:1.35; color:… }`. Наследуемые свойства дополнительно помечены `!important`. **В исходном запуске** тёмный сайт задавал `* { font-size:10px!important; color:white!important; font-family:"Comic Sans MS"!important; line-height:1.9!important }`, но исходная панель сохраняла `rgb(255,253,248)` и `"Segoe UI"`, а исходная кнопка виджета — `#173b33` с компактным padding. Кнопка самого сайта при этом оставалась жёлтой, 24px, red 4px — стили shadow не протекают наружу.
- Шапка: логотип-линза, **Page Lens**, кнопка **«Свернуть ⌃» / «Развернуть ⌄»**. В свёрнутом виде `panel[data-collapsed=true]` занимает ширину заголовка, тело скрыто, остаётся компактная плашка.
- Блок статистики в исходном запуске: `localhost` и метка `≈ 2 мин чтения`; карточки **267 слов**, **5 заголовков H1–H3**, **2 внешние ссылки**, **2 картинки без alt** (последняя выделена красным акцентом); строка «Всего ссылок: 3 · слов: 267». Сообщение `GET_STATS` запускает новый подсчёт. Обновить статистику можно кнопкой во всплывающем окне.
- Два `input[type=checkbox]`: **«Подсветить заголовки (H1–H3)»** — каждому `h1,h2,h3` inline `outline:2px solid #2563eb!important; outline-offset:3px!important`; **«Показать img без alt»** — красный `outline:3px solid #dc2626!important`. Исходные inline `outline`/`outline-offset` сохраняются в `WeakMap` и восстанавливаются. `outline` не влияет на `getBoundingClientRect` — размеры до/после совпали. Картинка с непустым `alt` не тронута.
- Быстрая заметка: `<textarea id="domainNote" maxlength="5000">` с подписью **«Заметка для localhost»**, кнопка **«Сохранить»**. При вводе статус «Есть несохранённые изменения», при сохранении — «Сохраняется…» → **«Сохранено»**, при пустом тексте — «Заметка удалена». Ошибки показываются в `#noteStatus`, не всплывают необработанными исключениями.
- Безопасный рендер: заголовок/домен/текст заметки и прочие данные страницы записываются только через `textContent`/`value`; `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval` не используются.

## Часть 3. Шина сообщений

Единый протокол `{type, payload}`. Контексты:

| Направление | API | Сообщения |
|---|---|---|
| content → background | `chrome.runtime.sendMessage` | `GET_DOMAIN_NOTE`, `SAVE_DOMAIN_NOTE` |
| popup → background | `chrome.runtime.sendMessage` | `GET_ALL_NOTES`, `SAVE_DOMAIN_NOTE` (удаление), `GET_DOMAIN_NOTE` при необходимости |
| popup → content активной вкладки | `chrome.tabs.sendMessage(tab.id, …)` | `GET_STATS`, `TOGGLE_WIDGET`, `SET_HIGHLIGHT`, `SYNC_NOTE` |
| popup → content после удаления | `chrome.tabs.sendMessage` | `SYNC_NOTE` очищает поле заметки |

### `background.js`

Хранилище: `chrome.storage.local`, ключ `domainNotes` = `{ "localhost": { "text": "…", "updatedAt": "ISO-8601" } }`. Сервис не держит заметки в глобальных переменных, поэтому переживает выгрузку SW.

- `GET_DOMAIN_NOTE {hostname}` → `{ok:true, hostname, note, updatedAt}`; для отсутствующей — `note:""`.
- `SAVE_DOMAIN_NOTE {hostname,text}`: `text.trim()`; пустой текст **удаляет** запись и возвращает `{ok:true, deleted:true, note:"", updatedAt:null}`; непустой — сохраняет `{text, updatedAt: new Date().toISOString()}` и возвращает `deleted:false`. Валидируются hostname, тип text, длина ≤5000.
- `GET_ALL_NOTES` → `{ok:true, notes:[{hostname,note,updatedAt}]}` только с непустыми заметками, сортировка по `updatedAt` новее сверху.

**Критический паттерн:** `chrome.runtime.onMessage.addListener((message, sender, sendResponse) => { if (…) { (async()=>{ try { sendResponse(await …) } catch(e){ sendResponse({ok:false,error}) } })(); return true; } return false; })`. Слушатель **не async**; `return true` выполняется синхронно, канал остаётся открытым до асинхронного `sendResponse` после `await chrome.storage.local.get/set`. Ошибки преобразуются в `{ok:false,error}`.

### `content.js`

- При загрузке `loadNote()` шлёт `GET_DOMAIN_NOTE` для `location.hostname`, подставляет `note` в textarea; после перезагрузки страницы заметка загрузилась со статусом «Заметка загружена».
- Кнопка «Сохранить» шлёт `SAVE_DOMAIN_NOTE`, обновляет значение из ответа и пишет статус внутри виджета. Реальный E2E подтвердил запись в `chrome.storage.local.domainNotes.localhost` с `updatedAt`.
- `chrome.runtime.onMessage.addListener` в content синхронный: `GET_STATS` → `{ok:true, stats: collectPageStats(), widgetVisible, collapsed, highlightHeadings, highlightImages}`; `TOGGLE_WIDGET` инвертирует/устанавливает видимость Shadow Host (`display:none/block !important`), возвращает новое состояние; `SET_HIGHLIGHT {target:'headings'|'images', enabled}` переключает подсветку и возвращает состояние; `SYNC_NOTE {hostname,note}` для совпавшего домена мгновенно очищает/обновляет textarea и статус.

### Всплывающее окно — `popup/`

В окне размером 390×600 пикселей кнопка «Обновить» запрашивает статистику активной страницы. Поиск находит заметки по домену или тексту. Числа и результаты сценариев ниже относятся к исходному запуску.

- При открытии: `chrome.tabs.query({active:true,currentWindow:true})` → `chrome.tabs.sendMessage(tab.id,{type:"GET_STATS"})`. Показывает домен, заголовок, метрики: **267 слов, 2 мин, 5 заголовков, 2 внешних, 2 без alt**, всего ссылок 3; блок управления и заметки.
- `SET_HIGHLIGHT` кнопки «Заголовки» и «Без alt» с `aria-pressed`: из popup включают подсветку на странице и синхронно ставят `checked` у чекбоксов внутри Shadow DOM. Обратный тест: сняли галочку `img без alt` в виджете → закрыли и заново открыли popup → `headings=true, images=false`. 
- `TOGGLE_WIDGET`: кнопка меняет подпись **«Скрыть виджет на странице» ↔ «Показать виджет на странице»**, состояние `видим/скрыт`, `aria-pressed`; host реально `display:none` и обратно `block`. При повторном открытии состояние берётся из `GET_STATS`, а не из памяти popup.
- Заметки: `GET_ALL_NOTES` → прокручиваемый список: цветная точка (текущий домен выделен), hostname, относительное время «сегодня, HH:MM», однострочный текст, кнопки **«Перейти ↗»** (`chrome.tabs.create({url: scheme://hostname})`; для localhost http, иначе https) и **«×»** (удалить). После сохранения в виджете `chrome.storage.onChanged` обновляет список при открытом popup.
- Удаление в popup: `SAVE_DOMAIN_NOTE {hostname,text:""}` → background удаляет запись; если домен совпадает с активной вкладкой, popup шлёт `tabs.sendMessage(tab.id,{type:"SYNC_NOTE",payload:{hostname,note:""}})` в `try/catch`; textarea открытого виджета мгновенно очистилась, статус «Заметка удалена». 
- **Системные вкладки:** отправка в `chrome.tabs.sendMessage` обёрнута в `try/catch` (внутренний около `GET_STATS`, внешний около `tabs.query`), ожидаемое исключение не выводится в консоль. Вместо падения показывается `#unavailable`: «**На этой странице инспектор недоступен**», пояснение про Content Script и Chrome Web Store, метрики `—`, контролы скрыты, список сохранённых заметок остаётся доступным. Проверено на `edge://extensions`: `pageerror=0`, необработанных `console.error=0`; заметок 3.

## Изоляция JavaScript и CSS при исходном запуске

- **Isolated World:** код content script не делит глобальные переменные со скриптами сайта, но работает с тем же DOM. В E2E page DOM видит `#page-lens-host` и `host.shadowRoot.mode === "open"`; при этом страница не может вызвать функции content script (они в замыкании IIFE) и не может читать `chrome.storage` — это доступно только расширению.
- **Светлая статья:** виджет выглядит аккуратно, заголовки обведены синим, у двух `img` без alt — красная рамка 3px, `img` с `alt` не тронут.
- **Тёмная лаборатория (`dark.html`):** глобально `*{font-size:10px!important;color:#f8fafc!important;font-family:"Comic Sans MS"!important;line-height:1.9!important} button{padding:24px!important;background:#ffbd2e!important;border:4px solid red!important} input,textarea{background:yellow!important;border:3px dashed hotpink!important}`. Кнопка сайта осталась жёлтой/24px/red4, а виджет: панель `rgb(255,253,248)`, `"Segoe UI"`, кнопка `rgb(23,59,51)`, textarea `rgb(248,250,242)` — не жёлтая. Значит, CSS сайта не проникает в Shadow Root; `:host{all:initial}` + важные inherited-свойства защищают от наследования. Доп. снимок `docs/screenshots/dark-isolation.png`.

## Проверки исходного запуска

`node --check` для `content/content.js`, `background.js`, `popup/popup.js` — без синтаксических ошибок. Полный лог **`docs/logs/browser-e2e.txt`**, итог **`ALL_PAGE_LENS_E2E_PASSED`**: реальный Edge 159, unpacked-расширение `eicflcicdcgmegbmeikjmleadkhefooo`, профиль вне репозитория.

Проверено: загрузка и `open shadowRoot`; точные метрики 267/2/5/3/2/2; `GET_STATS`; включение/снятие обеих подсветок из виджета с проверкой computed CSS и неизменности геометрии; сворачивание/разворачивание (310→207px); `TOGGLE_WIDGET` с `display:none/block` и состоянием в `GET_STATS`; сохранение заметки, запись `text/updatedAt`, перезагрузка страницы и автозагрузка заметки; агрессивный тёмный CSS; popup: все метрики и `aria-pressed`; popup→content headings/images; content→popup обратная синхронизация; скрытие/показ виджета; `GET_ALL_NOTES` — 4 домена; живое обновление списка после сохранения в виджете; удаление заметки из popup → `SYNC_NOTE` очищает textarea; «Перейти ↗» открывает `https://example.com/`; системная `edge://extensions` → недоступный инспектор, 3 заметки в списке, нулевые ошибки.

## Скриншоты расширения

### Обновлённый интерфейс

- `docs/screenshots/04-widget.png` — тёмная панель анализа на демонстрационной странице.
- `docs/screenshots/05-popup.png` — статистика активной вкладки и поиск по заметкам.
- `docs/screenshots/06-unavailable.png` — инспектор недоступен на системной вкладке.

### Исходные снимки из `docs/screenshots/`

1. **`01-widget-shadow-dom.png`** — реальный снимок экрана Windows, headed Edge 159: светлая веб-страница «Поле зрения» с плавающим виджетом Page Lens, оба переключателя включены, заголовок H1 обведён синим `outline`, внизу справа заполненная заметка со статусом «Сохранено». Справа открыта панель **DevTools → Элементы**: дерево `▼ div#page-lens-host` → `▼ #shadow-root (open)`, ниже в Styles виден `:host { all: initial; … }`. Панель развёрнута, overlay выделения снят, консольных ошибок нет.
2. **`02-popup-over-site.png`** — информативный композит: фон — реальный снимок той же страницы из E2E (синие заголовки, красные img без alt, виджет с обеими галочками), поверх в правой части — настоящий UI popup 390×600, отрендеренный Edge как Extension Page в фоновой вкладке при активной вкладке сайта. Видны заголовок страницы, статистика **267 / 2 мин / 5 / 2 / 2**, активные синхронизированные переключатели обеих подсветок, список из 4 заметок (localhost, example.com, en.wikipedia.org, developer.mozilla.org) с кнопками перехода и удаления. Исходник popup отдельно: `popup-site.png`.
3. **`03-popup-system.png`** — настоящий UI popup 390×600 в состоянии активной системной вкладки `edge://extensions`: тёмная карточка «системная страница / нет доступа / Инспектор страницы недоступен», блок с формулировкой **«На этой странице инспектор недоступен»**, метрики `—`, контролы скрыты, ниже по-прежнему доступен список из 3 сохранённых заметок. Необработанных ошибок нет.

## Примечания к исходной проверке

- В качестве Chromium-браузера использован установленный Microsoft Edge 159: Google Chrome 158 в автоматизации игнорирует `--load-extension`, а Edge — тот же Chromium с теми же `chrome.*` API. В Chrome расширение загружается вручную как unpacked.
- Исходная статья «Поле зрения» и `dark.html` — локальные тестовые страницы (`_source/page-lens-demo`, вне репозитория); приложение проверялось на обычных `http://localhost:8766`. Сетевые внешние ссылки MDN/Wikipedia считаются по href, но для офлайн-повторяемости сам анализ выполнялся на локальных страницах. Добавленная в этот проект страница `demo/index.html` служит отдельным примером. Показатели зависят от содержимого открытой страницы.
- Скриншот 01 — единый настоящий снимок экрана Windows. Скриншоты 02 (наложение popup на снимок сайта) и 03 (сам popup) — реальные Extension Pages Edge 390×600 из автоматизированного E2E; в 02 они скомпонованы в один кадр для наглядности, исходник popup — `popup-site.png`.

## Ответы на вопросы самопроверки

1. **Isolated Worlds** защищает JS-окружение content script от конфликтов глобальных переменных/прототипов с кодом сайта (у них разные JS-миры, хотя DOM общий). **Не защищает:** DOM является общим — изменения виджетом/скриптом видимы обеим сторонам; события всплывают между мирами; нельзя доверять данным страницы; CSS страницы может наследоваться в Shadow DOM и селекторы вроде `button{}` сломали бы обычный виджет без Shadow DOM; `chrome.*` API сайту из content не открываются. Изоляция JS не заменяет проверку входных данных и безопасный `textContent`.
2. Shadow DOM изолирует применение селекторов стилей (внутрь не матчатся `button`, `*`), но **наследуемые** свойства (`color`, `font-family`, `font-size`, `line-height`, `text-align` и т.п.) и CSS-переменные продолжают наследоваться через Shadow Host от `body`. На тёмном сайте без сброса белый `color` попал бы на белый фон виджета и текст стал бы нечитаем. `:host { all: initial; }` сбрасывает наследуемые свойства на границе host, после чего задаём свои значения. В тесте дополнительно важные inherited-свойства на host перекрывают агрессивный `*!important` сайта.
3. `attachShadow({mode:"open"})`: `element.shadowRoot` возвращает ShadowRoot — доступ из внешнего кода/DevTools/Playwright, удобно для отладки, тестирования, интеграций; инкапсуляция стилей при этом та же. `mode:"closed"`: `element.shadowRoot === null`, ссылка на корень доступна только коду, который вызвал `attachShadow` (если он её не сохранит/не передаст); это сокрытие ссылки, не «криптографическая» безопасность (DevTools с allow shadow roots может показать). Для Page Lens выбран `open`, требование скриншота — `#shadow-root (open)`.
4. `chrome.runtime.onMessage.addListener` ожидает синхронный обработчик. `async function` немедленно возвращает **Promise**, а не `true`; Chrome интерпретирует это как «ответа не будет» и закрывает канал, `sendResponse` после `await` теряется, отправитель получает `undefined`/ошибку. Правильно: обычная функция, запускает async IIFE/цепочку, при необходимости асинхронного `sendResponse` синхронно делает `return true`; затем `await chrome.storage…` и `sendResponse(result)`; ошибки конвертировать в `{ok:false,error}`. `return false`/ничего — только для полностью синхронного ответа или отсутствия ответа.
5. `chrome.runtime.sendMessage(message)` — отправка **внутри расширения**: всем его контекстам (background SW, popup, опционально content scripts? runtime — extension pages), доставляется обработчикам `chrome.runtime.onMessage`; используется для заметок background и запроса popup→background. `chrome.tabs.sendMessage(tabId,message)` — адресно в **контент конкретной вкладки**; доставляется `chrome.runtime.onMessage` content script этой вкладки, возвращает ответ через Promise/колбэк. Вкладку на системном URL нельзя адресовать — content script там не внедрён.
6. Content scripts внедряются только по `matches` манифеста (`http/https`); браузер не даёт расширению внедриться в защищённые `chrome://`, `edge://`, `chrome-extension://` и Chrome Web Store. `tabs.sendMessage` на такую вкладку отклоняется ошибкой `Could not establish connection. Receiving end does not exist.` / `The message port closed…`. Правильно: `await chrome.tabs.sendMessage` в `try/catch`, не логировать это как необработанную ошибку, показать пользователю понятное состояние «На этой странице инспектор недоступен», не пытаться спамить повторными запросами; заметки, не зависящие от DOM, продолжать показывать.


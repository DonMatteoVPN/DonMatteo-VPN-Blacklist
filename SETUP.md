# Руководство по установке и настройке «DonMatteo Eco System — VPN Blacklist» v6.7.24 (100% без сервера и без Cloudflare)

Платформа работает **полностью на инфраструктуре GitHub** (GitHub Pages + GitHub Actions + GitHub Issues + расширение Chrome). Ни VPS, ни Cloudflare Worker **не требуются**.

---

## 1. Миграция переменных (если ранее использовался Cloudflare Worker)

| Старая переменная Cloudflare | Куда перенести в режиме «Без сервера» | Зачем нужна |
| --- | --- | --- |
| **`TELEGRAM_BOT_TOKEN`** | **GitHub → Репозиторий → Settings → Secrets and variables → Actions → Repository secrets** (Имя: `TELEGRAM_BOT_TOKEN`) | Отправка красивых Telegram-уведомлений и кнопки «🧪 Отправить тест» через GitHub Actions |
| **`GITHUB_CLIENT_ID`** *(публичный ID вида `Ov23li...`)* | На портале: **👑 Управление → ⚙️ Настройки и уведомления → `GitHub OAuth Client ID`** (или напрямую в `data/config.json` → `"githubClientId"`) | Вход в расширении Chrome через официальный **GitHub OAuth Device Flow** (8-значный код, без `client_secret` и без сервера) |
| **`ALLOWED_ORIGIN`** | **Удалить (больше не нужна)** | Использовалась только для CORS в Cloudflare Worker |
| **`GITHUB_CLIENT_SECRET`** | **Удалить (больше не нужна)** | Device Flow и PAT не используют `client_secret` |
| **`IMGBB_API_KEY`** | **Удалить (больше не нужна)** | Доказательства загружаются напрямую в папку `evidence/` репозитория GitHub |

> В настройках форума поле **`Cloudflare Worker URL`** (`oauthWorkerUrl` в `data/config.json`) оставьте **пустым** — начиная с v6.7.24 оно пустое по умолчанию.

---

## 2. Настройка репозитория GitHub (1 раз)

1. **Включите права записи для GitHub Actions:**
   * Откройте `https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/settings/actions`
   * Прокрутите вниз до **Workflow permissions**
   * Выберите **Read and write permissions** и нажмите **Save**.
2. **Включите публикацию сайта через GitHub Actions:**
   * Откройте `https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/settings/pages`
   * В пункте **Build and deployment → Source** выберите **GitHub Actions**.
3. **Добавьте токен Telegram-бота в секреты репозитория:**
   * Откройте `https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/settings/secrets/actions`
   * Нажмите **New repository secret**
   * **Name:** `TELEGRAM_BOT_TOKEN`
   * **Secret:** токен вашего бота от `@BotFather`
   * Нажмите **Add secret**.

---

## 3. Настройка существующего GitHub OAuth App (создавать GitHub App НЕ нужно!)

Для входа в расширении Chrome без сервера используется ваш **существующий OAuth App** с включённым **Device Flow**:

1. Откройте **GitHub → Settings (ваш профиль) → Developer settings → OAuth Apps**.
2. Нажмите на ваш существующий OAuth App (тот, чей `Client ID` начинается с `Ov23li...`).
3. Прокрутите страницу вниз, поставьте галочку **☑ Enable Device Flow** и нажмите **Update application**.
4. Скопируйте публичный **Client ID** (секрет копировать НЕ нужно).
5. Укажите этот **Client ID** в настройках портала (**👑 Управление → ⚙️ Настройки и уведомления → `GitHub OAuth Client ID`**) и нажмите **Сохранить настройки**.

> Как это работает: когда вы или модератор нажимаете **«Войти через GitHub ↗»** в расширении Chrome, оно запрашивает 8-значный код у GitHub, открывает `github.com/login/device`, после подтверждения проверяет аккаунт через `api.github.com/user`, автоматически подтягивает роль (и обязательные алерты), а при открытии портала — автоматически авторизовывает вас и на сайте!

---

## 4. Настройка Telegram-уведомлений и обязательных алертов

1. Откройте портал `https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist` и войдите через GitHub (по PAT с правом `public_repo` или автоматически из расширения).
2. Перейдите в **👑 Управление → ⚙️ Настройки и уведомления**:
   * **Ссылка на Telegram-бота уведомлений:** укажите `https://t.me/<username_вашего_бота>` (покажется пользователям вверху окна колокольчика `🔔` с напоминанием нажать `/start`).
   * **GitHub OAuth Client ID:** вставьте скопированный `Client ID` из шага 3.
   * **Cloudflare Worker URL:** оставьте пустым.
   * **Матрица обязательных уведомлений по ролям:** отметьте события (например, новые жалобы, пруфы и апелляции для `admin` и `moderator`), которые команда будет получать всегда без возможности отключить.
   * Нажмите **Сохранить настройки**.
3. Нажмите на колокольчик **`🔔`** в шапке сайта:
   * Перейдите по ссылке бота и нажмите **`/start`**.
   * Введите свой числовой Telegram Chat ID (узнать можно через `@userinfobot`), выберите фильтры и нажмите **Сохранить настройки** / **🧪 Отправить тест**.
   * *Примечание:* без сервера тест и подписка обычных пользователей/модераторов (без прав записи в репо) работают автоматически через GitHub Actions (`notify-telegram.yml` + Issue с меткой `notify-prefs`) за ~15–20 секунд.

---

## 5. Подключение сторонних чёрных списков

1. Откройте **👑 Управление → 🌐 Внешние списки**.
2. Нажмите **+ Добавить источник**, укажите название, латинский ID и любую ссылку (`.txt`, `.csv`, `.json` или обычную ссылку GitHub `blob/...`).
3. GitHub Actions (`Sync External Blacklist Sources`) каждые 4 часа и сразу при сохранении объединяет вашу базу и все включённые внешние списки в `feeds/blacklist-merged.txt` и `feeds/blacklist.json` (за вычетом разбаненных).

---

## 6. Установка расширения Chrome и 1-клик автообновления (Windows и Mac)

1. Скачайте релиз **[DonMatteo-VPN-Blacklist-Chrome.zip](https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip)** и распакуйте в любую удобную папку (например, `C:\DonMatteo-Extension` на ПК или `~/DonMatteo-Extension` на Mac).
2. Откройте `chrome://extensions/` (или страницу расширений в Edge / Brave / Vivaldi / Яндекс.Браузере), включите **Режим разработчика** и нажмите **Загрузить распакованное расширение**.
3. **Подключите 1-клик автообновление (работает из любой папки, даже после перемещения):**
   * **Windows:** дважды кликните `install-autoupdate.bat` внутри папки расширения — дождитесь зелёной строки `[OK] Live PING passed`.
   * **macOS:** откройте Терминал в папке расширения и выполните:
     ```bash
     chmod +x install-autoupdate.command native-updater/*.sh && ./install-autoupdate.command
     ```
4. В окне расширения откройте вкладку **🔔 Уведомления** и нажмите **«Войти через GitHub ↗»** — подтвердите 8-значный код Device Flow.

---

## 7. Заявки на роли, сторонние списки и приватность для гостей

* **Скрытие состава команды от гостей:** в разделе **⚖️ Правила и роли** неавторизованные гости видят только правила сообщества. Список ролей и участников открывается только после входа через GitHub.
* **Подача заявок на роль:** любой авторизованный пользователь может подать заявку прямо в **⚖️ Правила и роли → «+ Подать заявку на роль»** — она появится в **👑 Управление → 👤 Выдача ролей → «📥 Входящие заявки на роли»** с кнопками одобрения/отклонения в 1 клик (а админам придёт уведомление в Telegram).
* **Заявки на сторонние чёрные списки:** в разделе **🌐 Внешние базы → «+ Предложить список банов»** пользователи могут прислать ссылку на свой чёрный список — администратор увидит её в **👑 Управление → 🌐 Внешние списки** и сможет подключить в 1 клик.

---

## 8. Делегирование прав без Cloudflare

* **Выдача/снятие банов, апелляции, добавление пруфов и настройка уведомлений** для модераторов и всех участников работают **100% без Cloudflare** (через GitHub Issues + `judge.mjs` / `notify-telegram.mjs`).
* Если вы хотите, чтобы конкретный старший модератор мог менять файлы `data/roles.json` и `data/config.json` (создавать категории, добавлять внешние базы или выдавать роли) прямо с сайта без Cloudflare — просто добавьте его в **Settings → Collaborators** вашего репозитория на GitHub.

---

## 9. Архитектура воркфлоу (Node.js 24)

| Файл воркфлоу | Когда запускается | Что делает |
| --- | --- | --- |
| `judge.yml` | Новые жалобы/апелляции, команды `/ban`/`/unban`, загрузка пруфов и батч-сверка раз в 15 мин | Подсчитывает голоса, объединяет дубли жалоб и `reporters[]`, применяет `/ban` и `/unban`, обновляет `blacklist.txt`, `feeds/emails-blacklist.txt`, `feeds/blacklist-merged.txt`, `data/index.json` и шлёт новые Telegram-алерты |
| `sync-upstream.yml` | Изменение `data/config.json`, каждые 4 ч | Скачивает и объединяет все включённые сторонние списки в `feeds/external-sources.json` и `feeds/blacklist-merged.txt` |
| `notify-telegram.yml` | Issue с меткой `notify-prefs`, изменение `data/notifications.json`, ручной тест | Сохраняет подписки пользователей без сервера, отправляет тестовые сообщения и следит за 3-уровневой защитой от дублей |
| `release-extension.yml` | Изменения в `extension/**` | Автоматически нормализует CRLF/LF, пакует `DonMatteo-VPN-Blacklist-Chrome.zip` и публикует GitHub Release |
| `pages.yml` | Только при изменении `site/**` или `assets/**` | Деплоит статику портала — **не запускается** при комментариях, пруфах и обновлениях данных (экономит минуты Actions при 1000+ пользователях) |

---

## 10. Вход через Telegram (OIDC + Mini App) на бесплатном хостинге (0 ₽)

* **Почему не только GitHub Secrets:** секреты GitHub (`TELEGRAM_BOT_TOKEN`) работают внутри GitHub Actions, но статический сайт GitHub Pages не может безопасно хранить `TELEGRAM_OIDC_CLIENT_SECRET` и принимать callback-редиректы от Telegram.
* **Бесплатный запуск за 3 минуты без VPS и без карты:** папка `telegram-miniapp-server/` уже содержит готовые конфиги для **Vercel Hobby** (`vercel.json` + `api/index.mjs`, 0 ₽, без засыпания) и **Render.com Free** (`render.yaml` + `Dockerfile`).
* **Настройка прямо в админ-панели:** в разделе **Управление → Настройки → блок 02** встроены проверка сервера `/health`, авто-копирование `Allowed Origin` / `Redirect URI` для `@BotFather → Web Login` и встроенная шпаргалка по переменным окружения.
* Подробная пошаговая инструкция — в файле **[TELEGRAM-MINIAPP.md](TELEGRAM-MINIAPP.md)**.

Портал уже содержит встроенный Telegram WebApp SDK и готовую Docker-заготовку сервера авторизации `telegram-miniapp-server/`.
Подробная пошаговая инструкция по подключению портала как Mini App в вашего бота уведомлений и запуску авторизации через Telegram находится в файле **[TELEGRAM-MINIAPP.md](TELEGRAM-MINIAPP.md)**.

---

## 11. Перенос всей платформы на свой VPS в одном Docker Compose

Если посещаемость вырастет до 1 000+ пользователей или потребуются мгновенные WebSocket/SSE-комментарии (< 50 мс) без лимитов GitHub API, в папке **`vps-docker/`** лежит готовая Docker-сборка (Node.js 24 + SQLite WAL + SSE + автоматический импорт всех существующих кейсов/пруфов из GitHub + опциональный авто-SSL Caddy). Подробная инструкция: **[VPS-DEPLOY.md](VPS-DEPLOY.md)**.

# Авторизация через Telegram (OIDC + Mini App), объединение аккаунтов и бесплатный хостинг (v6.7.11)

Портал реализует **новый официальный Telegram OpenID Connect (OIDC)** (`https://core.telegram.org/bots/telegram-login`) с **Client ID + Client Secret + PKCE (S256) + проверкой `id_token` через JWKS**, работу внутри **Telegram Mini App** и **безопасное объединение аккаунтов GitHub ↔ Telegram** (`data/links.json`).

> **Важно про роли:** роли (`admin`, `moderator`, `trusted` и кастомные) выдаются **только на аккаунты GitHub** (`data/roles.json`). Когда администратор или модератор объединяет свой GitHub и Telegram в окне профиля, он может входить через Telegram и автоматически сохраняет все свои права GitHub-роли.

---

## Почему `Client ID` и `Client Secret` нельзя хранить только в GitHub Secrets

* **GitHub Secrets** (куда добавляется `TELEGRAM_BOT_TOKEN` для рассылки) доступны **только внутри фоновых задач GitHub Actions**.
* Сам портал работает на **GitHub Pages** — это чистый статический сайт без бэкенда. Браузер пользователя не имеет доступа к GitHub Secrets и не может безопасно хранить `TELEGRAM_OIDC_CLIENT_SECRET`, а также принимать HTTP-редирект `GET /auth/telegram/callback?code=...` от Telegram.
* Поэтому для работы входа через Telegram нужен лёгкий серверный обработчик из папки **`telegram-miniapp-server/`**, который разворачивается **за 0 ₽ (бесплатно и без банковской карты)** за 3 минуты на **Vercel** или **Render.com** прямо из вашего GitHub-репозитория.

---

## Сравнение бесплатных хостингов (0 ₽)

| Хостинг | Стоимость и карта | Засыпание | HTTPS | Автодеплой из GitHub | Рекомендация |
| --- | --- | --- | --- | --- | --- |
| **Vercel (Hobby)** | **0 ₽, карта не нужна** | **Не засыпает** (мгновенный ответ) | Автоматический `*.vercel.app` | Да (`vercel.json` уже готов) | **Лучший выбор** |
| **Render.com (Free)** | **0 ₽, карта не нужна** | Спит после 15 мин простоя (~30–50 сек) | Автоматический `*.onrender.com` | Да (`render.yaml` + `Dockerfile`) | Запасной вариант |
| **Свой VPS (Docker)** | Если уже есть сервер | Не засыпает | Nginx + Certbot | Через `docker compose` | Для полного контроля |

---

## Уровень 1 — Запуск портала как Mini App в боте (БЕЗ хостинга, 1 минута)

Если вход через Telegram пока не нужен, сам портал уже открывается как Mini App прямо с GitHub Pages:

1. Откройте **`@BotFather`** → `/mybots` → выберите вашего бота уведомлений.
2. Откройте **Bot Settings → Menu Button → Configure menu button**:
   * **URL:** `https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist/?v=6`
   * **Text:** `Blacklist`

---

## Уровень 2 — Бесплатный запуск авторизации через Telegram (Vercel — 0 ₽, без карты, 3 минуты)

### Шаг 1. Подключите репозиторий к Vercel

1. Зайдите на **[vercel.com](https://vercel.com/)** и войдите через ваш аккаунт **GitHub** (бесплатный план **Hobby**, карта не требуется).
2. Нажмите **Add New → Project** → выберите репозиторий **`DonMatteoVPN/DonMatteo-VPN-Blacklist`**.
3. В настройках проекта нажмите **Edit** рядом с **Root Directory** и выберите папку **`telegram-miniapp-server`** *(файлы `vercel.json` и `api/index.mjs` уже готовы внутри!)*.
4. Откройте блок **Environment Variables** и добавьте **5 переменных**:

| Имя переменной | Где взять значение |
| --- | --- |
| `TELEGRAM_OIDC_CLIENT_ID` | `@BotFather` → `/mybots` → ваш бот → **Bot Settings → Web Login** → `Client ID` |
| `TELEGRAM_OIDC_CLIENT_SECRET` | Там же в `@BotFather → Web Login` → `Client Secret` |
| `TELEGRAM_BOT_TOKEN` | Токен этого же бота уведомлений от `@BotFather` |
| `GITHUB_REPO_TOKEN` | GitHub PAT (`github.com/settings/tokens/new`) с правами `Contents: Read & Write` и `Issues: Read & Write` для репозитория |
| `JWT_SECRET` | Любая длинная случайная строка из 32+ символов (например, сгенерируйте пароль или выполните `openssl rand -hex 32`) |

5. Нажмите **Deploy** и подождите ~20 секунд. Vercel выдаст вам постоянный HTTPS-адрес вида **`https://donmatteo-blacklist-tg.vercel.app`**.

*Проверка:* откройте в браузере `https://<ваш-адрес>.vercel.app/health` — должен вернуться JSON:
`{"ok":true,"runtime":"serverless","oidcConfigured":true,"miniAppConfigured":true,"githubConfigured":true,...}`.

### Шаг 2. Пропишите адрес в `@BotFather → Web Login`

1. Откройте **`@BotFather`** → `/mybots` → ваш бот → **Bot Settings → Web Login** *(если включён старый виджет — нажмите **Switch to OpenID Connect Login**)*.
2. Укажите два адреса (их также можно скопировать в 1 клик в **Управление → Настройки → блок 02** на портале):
   * **Allowed Origin:** `https://donmatteovpn.github.io`
   * **Redirect URI:** `https://<ваш-адрес>.vercel.app/auth/telegram/callback`

### Шаг 3. Включите сервер в админ-панели портала

1. Откройте портал под администратором → **Управление → Настройки → блок 02 («Авторизация через Telegram»)**.
2. Вставьте ваш адрес `https://<ваш-адрес>.vercel.app` в поле **URL сервера Telegram Auth**.
3. Нажмите кнопку **«Проверить сервер»** — должно появиться сообщение `Сервер готов к работе (v6.7.11, serverless) · OIDC: готов · Mini App: готов · GitHub Token: готов`.
4. Нажмите **«Сохранить все настройки»**.

---

## Альтернатива: бесплатный запуск на Render.com (0 ₽, без карты, Docker)

1. Зайдите на **[render.com](https://render.com/)** через GitHub → **New → Web Service** → выберите `DonMatteoVPN/DonMatteo-VPN-Blacklist`.
2. Укажите **Root Directory:** `telegram-miniapp-server`, **Runtime:** `Docker`, **Instance Type:** `Free`.
3. В разделе **Environment Variables** добавьте те же 5 переменных + `ENABLE_BOT_POLLING=false`.
4. После деплоя скопируйте выданный URL `https://<имя>.onrender.com`, укажите его в `@BotFather → Web Login` (`https://<имя>.onrender.com/auth/telegram/callback`) и в настройках портала.

---

## Объединение аккаунтов (GitHub ↔ Telegram)

После включения сервера нажмите на свой профиль в правом верхнем углу шапки портала:

1. **Если вошли через GitHub:** нажмите **«Привязать Telegram»** → подтвердите вход → связка сохранится в `data/links.json`.
2. **Если вошли через Telegram:** вставьте ваш GitHub Token (`read:user`) и нажмите **«Привязать GitHub»** → ваша Telegram-сессия мгновенно унаследует роль админа/модератора и все права вашего GitHub-аккаунта.
3. Пока поле URL сервера в админке пустое, обычным пользователям в профиле показывается аккуратный статус **«Неактивен»** без технических подробностей.

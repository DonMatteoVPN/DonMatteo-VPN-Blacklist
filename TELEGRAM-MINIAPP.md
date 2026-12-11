# Интеграция нового Telegram OIDC Login, Mini App и объединения аккаунтов с GitHub (v6.1.0)

Портал реализует **новый официальный стандарт Telegram OpenID Connect (OIDC)** (`https://core.telegram.org/bots/telegram-login`) с **Client ID + Client Secret + PKCE (S256) + проверкой подписи `id_token` через JWKS**, а также **Telegram Mini App** и **безопасное объединение аккаунтов GitHub ↔ Telegram**.

> **Важно про роли:** роли (`admin`, `moderator`, `trusted` и кастомные) всегда выдаются **только на аккаунты GitHub** (`data/roles.json`). Когда администратор или модератор объединяет свой GitHub и Telegram (`data/links.json`), он может входить через Telegram (в браузере по OIDC или в Mini App) и автоматически получает все свои права и роль GitHub.

---

## Уровень 1 — Запуск портала как Mini App в боте уведомлений (БЕЗ сервера, 1 мин)

1. Откройте **`@BotFather`** → `/mybots` → выберите **вашего бота уведомлений**.
2. Откройте **Bot Settings → Menu Button → Configure menu button**:
   * **URL:** `https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist/?v=6`
   * **Text:** `Blacklist`
3. Уведомления из бота автоматически приходят с кнопкой **«Открыть в Mini App»**, а кэш сбрасывается автоматически при каждом деплое GitHub Pages.

---

## Уровень 2 — Новый Telegram OIDC (Client ID + Client Secret) и объединение аккаунтов

### Шаг 1. Получите `Client ID` и `Client Secret` в `@BotFather`

1. Откройте **`@BotFather`** (или мини-приложение `@BotFather`) → `/mybots` → выберите вашего бота уведомлений.
2. Откройте **Bot Settings → Web Login** *(если бот был на старом виджете — нажмите **Switch to OpenID Connect Login**)*.
3. Зарегистрируйте:
   * **Allowed Origin:** `https://donmatteovpn.github.io`
   * **Redirect URI:** `https://bl-auth.yourdomain.ru/auth/telegram/callback` *(подставьте домен вашего VPS)*
4. Скопируйте выданные **`Client ID`** и **`Client Secret`**.

### Шаг 2. Запустите `telegram-miniapp-server` в Docker на VPS

Скопируйте папку `telegram-miniapp-server/` на ваш сервер (например, `/opt/donmatteo-tg-auth`):

```bash
cd /opt/donmatteo-tg-auth
cp .env.example .env
nano .env
```

Заполните `.env`:

```env
PORT=3080
PUBLIC_BASE_URL=https://bl-auth.yourdomain.ru
TELEGRAM_OIDC_CLIENT_ID=<Client_ID_из_BotFather_Web_Login>
TELEGRAM_OIDC_CLIENT_SECRET=<Client_Secret_из_BotFather_Web_Login>
TELEGRAM_BOT_TOKEN=<токен_вашего_бота_уведомлений>
GITHUB_REPO_TOKEN=<GitHub_PAT_с_правами_Contents_и_Issues_Read_Write>
GITHUB_REPO=DonMatteoVPN/DonMatteo-VPN-Blacklist
PORTAL_URL=https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist
JWT_SECRET=<сгенерируйте: openssl rand -hex 32>
SESSION_TTL_HOURS=168
ENABLE_BOT_POLLING=true
AUTO_SET_MENU_BUTTON=true
```

Запустите контейнер и настройте HTTPS по `nginx-example.conf`:

```bash
docker compose up -d --build
curl http://127.0.0.1:3080/health
```

*Проверка:* `curl` вернёт `"oidcConfigured": true, "miniAppConfigured": true`.

### Шаг 3. Включите Telegram OIDC на портале

1. Откройте портал под администратором → **Управление → Настройки → блок 01**:
   * **Telegram Auth / Mini App Backend URL:** `https://bl-auth.yourdomain.ru`
   * **Открывать кейсы в Telegram Mini App:** `☑`
2. Нажмите **«Сохранить все настройки»**.
3. В окнах входа на портале сразу появится кнопка **«Войти через Telegram (OIDC)»** (работает в любых браузерах, включая Safari/Firefox/Brave со строгой защитой приватности).

---

## Как работает объединение аккаунтов (GitHub ↔ Telegram)

Нажмите на свой профиль в правом верхнем углу шапки портала — откроется окно **«Аккаунты GitHub и Telegram»**:

1. **Если вы вошли через GitHub:** нажмите **«Привязать Telegram (OIDC)»** (или **«Привязать текущий Telegram (Mini App)»** внутри Telegram) → подтвердите вход в Telegram → сервер проверит обе подписи и запишет связку в `data/links.json`.
2. **Если вы вошли через Telegram:** вставьте ваш GitHub Personal Access Token (`read:user`) и нажмите **«Привязать GitHub»** → сервер проверит токен через `api.github.com/user`, запишет связку в `data/links.json`, и ваша Telegram-сессия **мгновенно получит роль и права** вашего GitHub-аккаунта (баны, разбаны, управление ролями, категориями и настройками).
3. В любой момент привязку можно безопасно снять кнопкой **«Отвязать аккаунты»**.

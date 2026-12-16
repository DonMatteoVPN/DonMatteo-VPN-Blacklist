# Авторизация через Telegram (OIDC + Mini App), объединение аккаунтов и бесплатный хостинг (v6.7.24)

Портал реализует **Telegram OpenID Connect (OIDC)** с **Client ID + Client Secret + PKCE (S256) + проверкой `id_token` через JWKS**, работу внутри **Telegram Mini App** и **объединение аккаунтов GitHub ↔ Telegram** (`data/links.json`).

> **Важно про роли:** роли (`admin`, `moderator`, `trusted` и кастомные) задаются на аккаунты GitHub (`data/roles.json`). Когда администратор или модератор объединяет свой GitHub и Telegram в окне профиля, он может входить через Telegram и сохраняет права своей GitHub-роли.

---

## Почему не GitHub Secrets

* **GitHub Secrets** доступны только фоновым задачам *GitHub Actions*.
* Статический сайт на *GitHub Pages* не имеет серверной среды и не может безопасно хранить `TELEGRAM_OIDC_CLIENT_SECRET` или принимать HTTP-редирект `/auth/telegram/callback` от Telegram.
* Для обработки авторизации используется папка **`telegram-miniapp-server/`**, которую можно запустить на **Vercel** или **Render.com**.

---

## Подготовка перед деплоем

1. **Получите Client ID и Client Secret в `@BotFather`:** откройте `@BotFather` → `/mybots` → выберите вашего бота → **Bot Settings → Web Login** (при необходимости переключите на OpenID Connect Login) и скопируйте **Client ID** и **Client Secret**.
2. **Создайте GitHub PAT (`GITHUB_REPO_TOKEN`):** на GitHub перейдите в **Settings → Developer settings → Personal access tokens → Tokens (classic)** → **Generate new token (classic)**, укажите название (например, `donmatteovpn-blacklist-tg-auth`), выберите срок действия и отметьте **`repo`**.
3. **Сгенерируйте `JWT_SECRET` (64 hex-символа):**
   * PowerShell: `-join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Minimum 0 -Maximum 256) })`
   * Linux / macOS: `openssl rand -hex 32`
   * Node.js: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

---

## Запуск на Vercel (`telegram-miniapp-server`)

1. На странице **New Project** (`vercel.com`) в блоке **Import Git Repository** нажмите **GitHub**, выдайте доступ к `DonMatteo-VPN-Blacklist` и нажмите **Import** напротив репозитория.
2. Поскольку в репозитории несколько Node-папок, в списке нажмите **Import single project →** напротив **`telegram-miniapp-server`** (поле **Root Directory** обновится на `telegram-miniapp-server`; *Import multi-service project* использовать не нужно).
3. Раскройте **Environment Variables** и добавьте 5 переменных:
   * `TELEGRAM_OIDC_CLIENT_ID`
   * `TELEGRAM_OIDC_CLIENT_SECRET`
   * `TELEGRAM_BOT_TOKEN`
   * `GITHUB_REPO_TOKEN`
   * `JWT_SECRET`
4. Нажмите **Deploy**. После завершения деплоя убедитесь, что маршрут `/health` возвращает JSON (`"ok":true`, `"oidcConfigured":true`, `"miniAppConfigured":true`, `"githubConfigured":true`), и скопируйте выданный адрес `https://...vercel.app`.
5. Если у проекта несколько доменов/превью и нужно жёстко закрепить один базовый URL, добавьте переменную `PUBLIC_BASE_URL` с вашим адресом `https://...vercel.app` (без слэша на конце) и выполните повторный деплой (**Redeploy**).

---

## Настройка `@BotFather` и включение на форуме

1. В `@BotFather` → `/mybots` → ваш бот → **Bot Settings → Web Login** укажите:
   * **Allowed Origin:** `https://donmatteovpn.github.io`
   * **Redirect URI:** `https://<ваш-проект>.vercel.app/auth/telegram/callback`
2. На форуме под администратором перейдите в **Управление → Настройки → блок 02 («Авторизация через Telegram»)**, вставьте `https://<ваш-проект>.vercel.app`, нажмите **«Проверить сервер»** и затем **«Сохранить все настройки»**.

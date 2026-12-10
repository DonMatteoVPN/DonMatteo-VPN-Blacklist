# Пошаговый запуск «DonMatteo Eco System — VPN Blacklist» (5 минут)

## Шаг 1. Создание репозитория и загрузка файлов
1. Откройте `https://github.com/DonMatteoVPN` и создайте **публичный** репозиторий с именем **`DonMatteo-VPN-Blacklist`**.
2. Распакуйте архив `DonMatteo-VPN-Blacklist-v1.0.0.zip`.
3. Загрузите **всё содержимое** папки `DonMatteo-VPN-Blacklist` (включая скрытую папку `.github`) в ветку `main`.

## Шаг 2. Включение прав GitHub Actions и GitHub Pages
1. Перейдите в **Settings → Actions → General → Workflow permissions**:
   - Включите **Read and write permissions** → нажмите **Save**.
2. Перейдите в **Settings → Pages**:
   - В разделе **Build and deployment → Source** выберите **GitHub Actions**.
3. Перейдите во вкладку **Actions** и при желании сразу нажмите **Run workflow** для:
   - `Sync BEDOLAGA-DEV/VPN-BLACKLIST` — сразу подтянет и проверит все ID из `BEDOLAGA-DEV/VPN-BLACKLIST`;
   - `Deploy VPN Blacklist Portal to GitHub Pages` — опубликует ваш сайт по адресу `https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist`;
   - `Auto-Release Chrome Extension` — соберёт и опубликует готовый архив расширения в Releases.

## Шаг 3. Бесшовный вход в 1 клик через GitHub (бесплатный Cloudflare Worker)
1. В GitHub откройте **Settings → Developer settings → OAuth Apps → New OAuth App**:
   - **Application name:** `DonMatteo Eco System — VPN Blacklist`
   - **Homepage URL:** `https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist`
   - **Authorization callback URL:** `https://donmatteo-blacklist-oauth.<ВАШ-СУБДОМЕН>.workers.dev/callback`
   - Скопируйте **Client ID** и сгенерируйте **Client Secret**.
2. Зайдите на `https://dash.cloudflare.com/` → **Workers & Pages → Create Worker** (например, `donmatteo-blacklist-oauth`).
3. Вставьте код из файла `cloudflare-worker/worker.js` и нажмите **Deploy**.
4. В настройках Worker (**Settings → Variables and Secrets**) добавьте:
   - `GITHUB_CLIENT_ID` — ваш Client ID
   - `GITHUB_CLIENT_SECRET` — ваш Client Secret *(Secret)*
   - `ALLOWED_ORIGIN` — `https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist`
   - `IMGBB_API_KEY` *(опционально)* — бесплатный ключ с `https://api.imgbb.com/`, чтобы пользователи могли загружать скриншоты прямо с компьютера.
5. Убедитесь, что в GitHub OAuth App поле **Authorization callback URL** точно совпадает с `https://<ваш-worker>.workers.dev/callback`.
6. Откройте в репозитории `data/config.json` и укажите ваш адрес в поле:
   `"oauthWorkerUrl": "https://<ваш-worker>.workers.dev"`

## Шаг 4. Настройка главных управляющих и верифицированных админов
* В файле `data/roles.json`:
  - `admins` — GitHub-логины главных управляющих (получают панель мгновенного бана/разбана на сайте и команды `/ban`, `/reject`, `/unban`, `/deny` в комментариях Issue).
  - `trusted` — GitHub-логины верифицированных владельцев VPN-сервисов с весом голоса `×3`.

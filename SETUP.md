# Пошаговый запуск «DonMatteo Eco System — VPN Blacklist» v2.0.0

## Шаг 1. Загрузка файлов в репозиторий `DonMatteoVPN/DonMatteo-VPN-Blacklist`
1. Распакуйте архив `DonMatteo-VPN-Blacklist-v2.0.0.zip`.
2. Загрузите **всё содержимое** папки `DonMatteo-VPN-Blacklist` (включая скрытую папку `.github`) в ветку `main`.
3. В репозитории откройте **Settings → Actions → General → Workflow permissions**, выберите **Read and write permissions** и нажмите **Save**.
4. В **Settings → Pages → Source** выберите **GitHub Actions**.

## Шаг 2. Настройка Cloudflare Worker (OAuth + загрузка файлов в репозиторий без сторонних сервисов)
1. В вашем Worker `donmatteo-blacklist-oauth` откройте **Edit code**, вставьте код из `cloudflare-worker/worker.js` и нажмите **Deploy**.
2. В **Settings → Variables and Secrets** проверьте/добавьте переменные:
   - `GITHUB_CLIENT_ID` *(Text)* — Client ID из GitHub OAuth App
   - `GITHUB_CLIENT_SECRET` *(Secret)* — Client Secret из GitHub OAuth App
   - `ALLOWED_ORIGIN` *(Text)* — `https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist`
   - `GITHUB_REPO_TOKEN` *(Secret, рекомендуется)* — Fine-grained токен для репозитория `DonMatteo-VPN-Blacklist` с правом `Contents: Read and write`, чтобы любой авторизованный пользователь мог загружать файлы доказательств сразу в папку `evidence/<категория>/<TelegramID>_<@username>/` основного репозитория.
3. В файле `data/config.json` убедитесь, что прописан адрес Worker:
   `"oauthWorkerUrl": "https://donmatteo-blacklist-oauth.donmatteogame.workers.dev"`

## Шаг 3. Управление правами и ролями на сайте
1. Авторизуйтесь на портале `https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist` под аккаунтом `DonMatteoVPN`.
2. Откройте вкладку **«Правила и Роли»** (`#/governance`) в верхнем меню.
3. В блоке **«Панель главного управляющего»** введите GitHub-логин пользователя, выберите роль (**Верифицированный админ VPN ×3** или **Главный управляющий**) и нажмите **«Выдать права»** — изменения сразу запишутся в `data/roles.json`.

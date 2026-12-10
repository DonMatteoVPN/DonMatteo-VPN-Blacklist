# Обновление и запуск «DonMatteo Eco System — VPN Blacklist» v3.0.0

1. Распакуйте архив `DonMatteo-VPN-Blacklist-v3.0.0.zip`.
2. Залейте содержимое папки `DonMatteo-VPN-Blacklist` в ветку `main` репозитория `DonMatteoVPN/DonMatteo-VPN-Blacklist`.
3. В **Settings → Actions → General → Workflow permissions** должно быть включено **Read and write permissions**.
4. В **Settings → Pages → Source** выберите **GitHub Actions**.
5. В Cloudflare Worker `donmatteo-blacklist-oauth` обновите код из `cloudflare-worker/worker.js` и при необходимости добавьте `GITHUB_REPO_TOKEN` (Secret, `Contents: Read and write` для `DonMatteo-VPN-Blacklist`).
6. Для автоматического обновления установленного расширения Chrome на Windows просто запускайте `update-extension.bat` в папке расширения, когда на иконке появится бейдж **UPD**.

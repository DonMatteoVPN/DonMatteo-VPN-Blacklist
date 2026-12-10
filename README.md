<div align="center">

<img src="assets/dm-blacklist-512.png" alt="DonMatteo Eco System — VPN Blacklist" width="150" />

# DonMatteo Eco System — VPN Blacklist

**Публичный форум-реестр недобросовестных пользователей VPN: карточки тем с доказательствами в репозитории, открытое голосование и комментарии, управление ролями, база `BEDOLAGA-DEV/VPN-BLACKLIST` и автообновляемое расширение Chrome.**

[![Forum](https://img.shields.io/badge/Открыть_Форум-VPN_Blacklist-ff7a18?style=for-the-badge)](https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist)
[![Extension](https://img.shields.io/badge/Расширение_Chrome-v3.0.0-10b981?style=for-the-badge)](https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip)
[![Shop](https://img.shields.io/badge/DonMatteo_Shop-Лицензии_на_Автоустановщики-a855f7?style=for-the-badge)](https://reshala-app-portal.ru/)
[![Ecosystem](https://img.shields.io/badge/GitHub-Профиль_Экосистемы-38bdf8?style=for-the-badge)](https://github.com/DonMatteoVPN)

</div>

---

## Быстрое подключение к вашему VPN-боту (`.env`)

### Вариант 1 — Только проверенные баны DonMatteo с доказательствами
```env
BLACKLIST_CHECK_ENABLED=true
BLACKLIST_GITHUB_URL=https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/blob/main/blacklist.txt
```

### Вариант 2 — Объединённый список (DonMatteo + `BEDOLAGA-DEV/VPN-BLACKLIST`)
```env
BLACKLIST_CHECK_ENABLED=true
BLACKLIST_GITHUB_URL=https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/blob/main/feeds/blacklist-merged.txt
```

---

## Экосистема DonMatteo Eco System

| Ресурс | Описание | Ссылка |
| --- | --- | --- |
| **DonMatteo Shop** | Лицензии на автоустановщики под оригинальные сборки Remnawave, VPN-ноды, Telegram-бота, веб-кабинет и форки: наши разработки для полной автоматической установки и настройки серверов под продакшен. | [**reshala-app-portal.ru ↗**](https://reshala-app-portal.ru/) |
| **GitHub Профиль Экосистемы** | Автоустановщики под оригинальные сборки и форки, независимые Go-агенты (Panel · Node · Bot), мониторинг и релизы | [**github.com/DonMatteoVPN ↗**](https://github.com/DonMatteoVPN) |

# Google и Telegram: настройка входа

Укажите `APP_PUBLIC_ORIGIN` — точный HTTPS origin опубликованного сайта, без пути, query и fragment. Например, для вашего собственного домена callback-адреса будут:

- `${APP_PUBLIC_ORIGIN}/api/auth/google/callback`
- `${APP_PUBLIC_ORIGIN}/api/auth/telegram/callback`

Эти строки — шаблоны: в кабинете провайдера подставьте реальный домен. Не используйте старые адреса Preview из исходного архива.

## Google

Создайте OAuth client типа Web application в Google Cloud / Google Auth Platform. Разрешите origin сайта и точный Google callback выше. Настройте consent screen и тестовых пользователей, если приложение в тестовом режиме. Права: только `openid email profile`.

Безопасно задайте серверные `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Эти настройки используются Node-процессом. Не добавляйте их в клиент, Git или чат.

## Telegram

В BotFather создайте/выберите бота, откройте настройки Telegram Login / OIDC и зарегистрируйте origin и точный Telegram callback. Полученные OIDC Client ID и Client Secret сохраните в серверных `TELEGRAM_CLIENT_ID`, `TELEGRAM_CLIENT_SECRET`. Токен бота не заменяет OIDC-реквизиты. Права: `openid profile`.

## База и сессии

Скрипт `bash scripts/start-db.sh` создаёт локальную MariaDB, генерирует отдельные dev-реквизиты в закрытых файлах и применяет проверенные миграции. `.env.local` игнорируется Git и не входит в архив поставки. Это локальная БД разработки; публичный сайт должен использовать собственный `DATABASE_URL`, резервные копии и HTTPS.

Для внешней MySQL задайте серверный `DATABASE_URL` и выполните штатную команду `pnpm db:migrate`. Не запускайте `db:push` для существующей production-базы без отдельного плана миграции.

OAuth client secrets должны быть настоящими серверными значениями: Telegram преобразует secret в HTTP Basic, поэтому сетевой proxy-placeholder для него не подходит. Используйте защищённые runtime-переменные среды, а не браузерные `VITE_*` переменные. В облаке Node должен использовать настроенный HTTPS-прокси и CA trust; Node 24 поддерживает `NODE_USE_ENV_PROXY=1`.

Нужные серверу HTTPS-хосты: `oauth2.googleapis.com`, `www.googleapis.com`, `oauth.telegram.org`. Перенаправления в браузере ведут на официальные страницы Google/Telegram.

## Проверка

`GET /api/auth/providers` возвращает доступные способы входа только при наличии реквизитов, DATABASE_URL и валидного APP_PUBLIC_ORIGIN. Это проверка наличия настроек, а не реальной авторизации. Войдите через каждого провайдера на опубликованном HTTPS-домене, проверьте `/api/auth/me` и выход. Проверьте отказ при неверном state. Сервер использует state/nonce, PKCE, проверку JWT и HttpOnly Secure cookies; профили не объединяются автоматически по email.

В этой задаче проверены локальная БД, миграции, UI и отказ без настроек; реальный вход Google/Telegram не выполнен из-за отсутствия реквизитов и публичного домена.

Официальные справки:
- https://developers.google.com/identity/protocols/oauth2/web-server
- https://core.telegram.org/widgets/login

Проверка форматов до входа: шаблонные домены `.example`/example.com/example.net/example.org и `.invalid`/`.test` не считаются настроенным адресом. В production localhost также не считается публичным origin. Google Client ID должен быть OAuth Web Client с окончанием `.apps.googleusercontent.com`; Telegram OIDC Client ID — только цифры. Это не подтверждает действительность client secret или регистрацию callback у провайдера. Не копируйте токен бота в поле Client ID.

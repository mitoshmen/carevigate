# Dental X AI — GitHub → Render

Полный исходный проект: интерфейс, Node.js-сервер, Google/Telegram OAuth, серверный Gemini-чат, миграции MySQL, Python API, исходники мобильной оболочки и YOLO-модель.

**Начните с [START-HERE-RU.md](START-HERE-RU.md).**

- Render: **Web Service → Docker**, Dockerfile в корне; один контейнер запускает Node и Python.
- Главная: `/` перенаправляет на актуальный интерфейс `/demo/` при настройке DENTAL_HOME_PATH=/demo/.
- Health check: `/api/health`.
- Секретов и локальных данных в поставляемом архиве нет. Все реквизиты добавляются в Render Environment.
- Для регистрации и сессий нужна внешняя постоянная **MySQL**-база. Render PostgreSQL к этой версии не подходит.
- Без ключей и базы сайт открывается, но реальные вход и чат недоступны. Локальные учебные профили не являются серверной авторизацией; их записи не синхронизируются в аккаунт.
- Платежи и карточки остаются учебными; реальные списания не реализованы.
- YOLO по умолчанию выключен в лёгком образе; исходники и веса включены. Включение: Docker build arg `INSTALL_XRAY=true` на подходящем сервере. Это не клинически проверенный диагностический сервис.

## Разработка

Node 22, pnpm 10.18.0. Выполните `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test`, `pnpm build`.

Обычный `pnpm start` запускает только Node. Команда Docker-образа `bash scripts/start-render.sh` также поднимает Python API и применяет миграции при наличии DATABASE_URL.

Python для чата: `python3 -m venv .venv`, затем `.venv/bin/pip install -r inference/requirements-web.txt`. Для полного рентген-сервиса см. inference/requirements.txt и docs/.

Исходники Android/iOS находятся в mobile-demo/. Их не нужно собирать для Render. Кэши, готовые APK и секретные подписи в архив не входят.

Происхождение модели и лицензия: inference/MODEL-SOURCE.md и inference/MODEL-SOURCE-LICENSE. У сторонних компонентов собственные лицензии; для коммерческого использования YOLO учитывайте условия Ultralytics.

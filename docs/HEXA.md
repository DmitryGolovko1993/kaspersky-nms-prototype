# Hexa UI: основа интерфейса 0.4.0

Версия 0.4.0 от 13 ноября 2026 года использует опубликованные компоненты Kaspersky Hexa UI, их шрифты, токены цветов, типографию и официальную библиотеку графиков. Прямой пользовательский запрос на переход к Hexa UI заменяет прежний выбор самостоятельной визуальной системы в исходном ТЗ. Продуктовые сценарии, данные и API прототипа сохраняются.

## Зафиксированные пакеты

| Пакет | Версия | Назначение |
|---|---|---|
| `@kaspersky/hexa-ui` | 6.430.1 | Компоненты и провайдер темы |
| `@kaspersky/hexa-ui-core` | 0.22.0 | Шрифты, цвета, типография |
| `@kaspersky/hexa-ui-icons` | 2.26.1 | Иконки |
| `@kaspersky/hexa-ui-charts` | 1.50.0 | Графики и виджеты |
| `react`, `react-dom` | 17.0.2 | Общая поддерживаемая версия React |
| `antd` | 4.18.8 | Базовая зависимость Hexa UI |
| `styled-components` | 5.3.3 | Рендеринг темы Hexa UI |

Версии и peerDependencies проверены в npm registry. Hexa UI 6.430.1 заявляет React 16/17/18; Hexa Charts 1.50.0 — React 16/17. Поэтому для согласованного набора выбран React 17.0.2. Прежний React 19 находился вне указанного диапазона. Core 0.22.0 совпадает с точной зависимостью используемого UI Kit. Это изменение совместимости, а не изменение модели демосессии.

## Подключение

`src/HexaProvider.tsx` устанавливает `ConfigProvider` с `ThemeKey.Light` и `LangVariants.RuRu`, добавляет `GlobalStyle`, локальные шрифты и токены Core. `src/hexa-base.less` подключает Less Ant Design в порядке официального примера. Vite требует `javascriptEnabled: true`, `math: 'always'` и `relativeUrls: true` для Less.

Слой алиасов палитры для Charts основан на официальном `examples/quick-start/src/chartPaletteAliases.ts`: значения алиасов ссылаются на токены Core. Собственные стили отвечают за композицию экранов и адаптацию размеров, а не заменяют стили кнопок, полей, таблиц или диалогов. Шрифты и библиотеки поставляются в локальной сборке; CDN при демонстрации не используется.

## Соответствие элементов

| Элемент прототипа | Hexa UI |
|---|---|
| Общая тема, язык и типографика | ConfigProvider, GlobalStyle, Text, Heading, H1–H3 |
| Навигация | Menu со встроенным Nav |
| Действия | Button |
| Строки и числовые поля | Textbox, Textbox.Number |
| Выбор одного или нескольких значений | Select |
| Диапазоны дат | RangePicker с временем МСК |
| Вкладки | Tabs |
| Журнал и правила | Table со встроенной пагинацией |
| Подтверждения и карточки | Modal, Card |
| Состояния, условия и уведомления | Status, Badge, Chip, Alert |
| Дашборды | LineChart, PieChart, BarChart из Hexa UI Charts; Card для компоновки |

Сложные действия продолжают вызывать существующий локальный API. Переход по сегменту графика использует исходные фильтры доменной агрегации; локальный график не пересчитывает и не придумывает продуктовые показатели.

## Композиция дашбордов

В обоих разделах сверху расположены карточки ключевых показателей. Ниже широкий временной график соседствует с кольцевым распределением; рейтинги показывают горизонтальные столбцы и строки с точными значениями. Цвета опасности и результатов берутся из Hexa Core. Точки, сегменты и текстовые строки открывают журнал с исходными условиями соответствующей агрегации. Скриншоты сторонних продуктов в интерфейс не встроены.

В официальном [описании виджетов Palo Alto ACC](https://docs.paloaltonetworks.com/ngfw/administration/monitoring/use-the-application-command-center/acc-widgets) и [изображении виджета](https://docs.paloaltonetworks.com/content/dam/techdocs/en_US/dita/_graphics/11-1/reporting/widget.png) изучены сочетание графика и таблицы точных значений, компактные карточки и переход от сводки к деталям. Изображение Palo Alto было открыто и визуально рассмотрено.

Документация [виджетов SIEM KUMA](https://support.kaspersky.com/KUMA/3.0.1/en-US/254475.htm) описывает кольцевые диаграммы, счётчики, временные графики и переходы из диаграммы или легенды к отфильтрованным событиям. [Предустановленные дашборды KUMA](https://support.kaspersky.com/KUMA/3.0.1/en-US/222445.htm) использованы как ориентир для временной динамики и рейтингов источников. Дополнительно визуально изучены страницы 50 и 58 PDF [официальной презентации KUMA](https://kaspersky.api.picvar.io/api/v1/storage/shared_link_original/2xP8k2DjkCtGyo89Mv4F7F/Kaspersky%2520Unified%2520Monitoring%2520and%2520Analysis%2520Platform%2520%28SIEM%29%2520Master%2520Presentation%25201224%2520EN.pdf): распределения с числом и долей, карточки и фильтры. Страницы отрисованы локально и просмотрены: белые карточки в две колонки, кольцевые диаграммы с центральными итогами, легенды «категория / процент / количество», фильтры периода и переходы к событиям. Это проверка референсов, а не браузерная проверка самого прототипа.

## Источники

Материалы изучены 12–13 ноября 2026 года:

- [Hexa UI Storybook](https://kasperskylab.github.io/uif/hexa-ui/).
- [Официальный репозиторий UIF](https://github.com/KasperskyLab/uif).
- [Quick Start: React, Less и провайдер темы](https://github.com/KasperskyLab/uif/tree/master/examples/quick-start).
- [Алиасы цветов графиков в официальном примере](https://github.com/KasperskyLab/uif/blob/master/examples/quick-start/src/chartPaletteAliases.ts).
- [Core: шрифты и токены](https://github.com/KasperskyLab/uif/tree/master/packages/kaspersky-hexa-ui-core).
- [Исходные типы компонентов Hexa UI](https://github.com/KasperskyLab/uif/tree/master/packages/kaspersky-hexa-ui/src).
- [Пакет Hexa UI](https://www.npmjs.com/package/@kaspersky/hexa-ui), [пакет Charts](https://www.npmjs.com/package/@kaspersky/hexa-ui-charts).

Текстовая загрузка Storybook через поисковый инструмент была недоступна. API проверены по официальному исходному коду и фактически установленным `.d.ts`. Используемые в стилях CSS-токены найдены в Core. Это проверка подключения и кода; визуальное отображение в браузере не подтверждено. Computer Use остановлен, поскольку не удалось определить URL Windows-браузера. Точный статус сборки, тестов и незавершённых проверок — в [verification.md](verification.md).

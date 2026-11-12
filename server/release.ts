import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
export const releaseVersion: string = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
export const release = { version: releaseVersion, date: '2026-11-12', title: `Прототип ${releaseVersion}`, features: ['Два пользовательских пути: аналитик SOC и администратор', 'Связанные события, исторические снимки и текущие правила', 'Сохранение политики и имитация применения на трёх NGFW', 'Состояние демосессии сохраняется при обновлении страницы'], fixes: ['Первая версия приложения'], limitations: ['Синтетические данные; интеграций с NMS и NGFW нет', 'Этап 1: сокращённый набор и базовая аналитика', 'Полный каталог искусственных сбоев — в следующем этапе'] };

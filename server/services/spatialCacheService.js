const dbConfig = require('../config/db');
const timeUtils = require('./timeUtils');

const _memCache = new Map();
const _dbL1Cache = new WeakMap();
const MAX_L1_ENTRIES = 64;

function getDbL1Map(db) {
    let map = _dbL1Cache.get(db);
    if (!map) {
        map = new Map();
        _dbL1Cache.set(db, map);
    }
    return map;
}

function setDbL1Entry(db, key, entry) {
    if (!db) return;
    const map = getDbL1Map(db);
    if (map.has(key)) {
        map.delete(key);
    }
    map.set(key, entry);
    if (map.size > MAX_L1_ENTRIES) {
        const oldestKey = map.keys().next().value;
        map.delete(oldestKey);
    }
}

function quantizeCoordinates(lat, lon, step = 0.2) {
    if (lat === undefined || lat === null || lon === undefined || lon === null) {
        throw new Error('Coordinates are required');
    }
    if (typeof lat !== 'number' || typeof lon !== 'number' || !isFinite(lat) || !isFinite(lon)) {
        throw new Error('Coordinates must be finite numbers');
    }
    if (lat < -90 || lat > 90) {
        throw new Error(`Latitude ${lat} is out of valid range [-90, 90]`);
    }
    if (lon < -180 || lon > 180) {
        throw new Error(`Longitude ${lon} is out of valid range [-180, 180]`);
    }

    const qLatRaw = Math.round(lat / step) * step;
    const qLonRaw = Math.round(lon / step) * step;

    // Устранение FP-артефактов (округление погрешностей вещественных чисел)
    const qLatNum = Math.round(qLatRaw * 100) / 100;
    const qLonNum = Math.round(qLonRaw * 100) / 100;

    const qLat = Object.is(qLatNum, -0) ? '0.00' : qLatNum.toFixed(2);
    const qLon = Object.is(qLonNum, -0) ? '0.00' : qLonNum.toFixed(2);

    return {
        qLat,
        qLon,
        cacheKey: `grid_micro_${qLat}_${qLon}`
    };
}

// ВАЖНО: getDB() — async-функция, возвращающая Promise. Без await обращение к db.get/db.run
// падало с TypeError, ошибка молча глоталась catch'ем, и пространственный кэш НИКОГДА не попадал
// в файл cache.db — после перезапуска сервера все сетки терялись.
async function getDbOrNull() {
    try {
        const db = await dbConfig.getDB();
        return db || null;
    } catch (_) {
        return null;
    }
}

function readMemCache(cacheKey, ignoreTTL) {
    const entry = _memCache.get(cacheKey);
    if (!entry) return null;
    if (!ignoreTTL && Date.now() >= entry.expiresAt) {
        _memCache.delete(cacheKey);
        return null;
    }
    return entry.data;
}

async function getSpatialCache(cacheKey, ignoreTTL = false) {
    try {
        const db = await getDbOrNull();

        if (db) {
            const l1Map = getDbL1Map(db);
            const l1Entry = l1Map.get(cacheKey);
            if (l1Entry) {
                if (ignoreTTL || Date.now() < l1Entry.expiresAt) {
                    l1Map.delete(cacheKey);
                    l1Map.set(cacheKey, l1Entry);
                    return l1Entry.data;
                }
                l1Map.delete(cacheKey);
            }

            const row = await db.get(
                'SELECT data, expires_at FROM api_cache WHERE key = ?',
                [cacheKey]
            );

            if (row) {
                if (!ignoreTTL && Date.now() >= row.expires_at) return null;
                try {
                    const parsed = JSON.parse(row.data);
                    setDbL1Entry(db, cacheKey, {
                        data: parsed,
                        expiresAt: row.expires_at,
                        updatedAt: Date.now()
                    });
                    return parsed;
                } catch (_) {
                    // Битый JSON: обычное чтение — это промах, офлайн-резерв пытается прочитать из памяти
                    if (!ignoreTTL) return null;
                }
            } else if (!ignoreTTL) {
                return null;
            }

            // Офлайн-резерв (ignoreTTL = true): если записи в БД нет, проверяем in-memory кэш процесса,
            // чтобы при недоступном Open-Meteo макросетка не пропадала с карты
            return readMemCache(cacheKey, true);
        }
    } catch (_) {
    }

    return readMemCache(cacheKey, ignoreTTL);
}


async function setSpatialCache(cacheKey, gridData, ttlSeconds = 3600) {
    const now = Date.now();
    const expiresAt = now + ttlSeconds * 1000;
    const serialized = JSON.stringify(gridData);
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

    _memCache.set(cacheKey, { data: gridData, expiresAt, updatedAt: now });

    try {
        const db = await getDbOrNull();

        if (!db) return;

        setDbL1Entry(db, cacheKey, { data: gridData, expiresAt, updatedAt: now });

        await db.run(
            'INSERT OR REPLACE INTO api_cache (key, data, expires_at, updated_at) VALUES (?, ?, ?, ?)',
            [cacheKey, serialized, expiresAt, now]
        );
        await db.run(
            'DELETE FROM api_cache WHERE updated_at < ?',
            [sevenDaysAgo]
        );
    } catch {
    }
}


async function clearSpatialCache(pattern = 'grid_%') {
    if (typeof pattern !== 'string' || !/^grid_[a-zA-Z0-9_%.-]{0,64}$/.test(pattern)) {
        throw new Error('Invalid spatial cache pattern');
    }

    let memDeleted = 0;
    const escapedPattern = pattern
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/%/g, '.*');
    const regex = new RegExp('^' + escapedPattern + '$');

    for (const key of _memCache.keys()) {
        if (regex.test(key)) {
            _memCache.delete(key);
            memDeleted++;
        }
    }

    try {
        const db = await getDbOrNull();
        if (!db) return memDeleted;

        const l1Map = getDbL1Map(db);
        for (const key of l1Map.keys()) {
            if (regex.test(key)) {
                l1Map.delete(key);
            }
        }

        const result = await db.run('DELETE FROM api_cache WHERE key LIKE ?', [pattern]);
        return result?.changes ?? 0;
    } catch {
        return memDeleted;
    }
}

async function getSpatialCacheEntry(cacheKey) {
    try {
        const db = await getDbOrNull();

        if (db) {
            const l1Map = getDbL1Map(db);
            const l1Entry = l1Map.get(cacheKey);
            if (l1Entry) {
                l1Map.delete(cacheKey);
                l1Map.set(cacheKey, l1Entry);
                return {
                    data: l1Entry.data,
                    expiresAt: l1Entry.expiresAt,
                    updatedAt: l1Entry.updatedAt
                };
            }

            const row = await db.get(
                'SELECT data, expires_at, updated_at FROM api_cache WHERE key = ?',
                [cacheKey]
            );

            if (!row) return null;

            try {
                const parsed = JSON.parse(row.data);
                setDbL1Entry(db, cacheKey, {
                    data: parsed,
                    expiresAt: row.expires_at,
                    updatedAt: row.updated_at
                });
                return {
                    data: parsed,
                    expiresAt: row.expires_at,
                    updatedAt: row.updated_at
                };
            } catch (_) {
                return null;
            }
        }
    } catch (_) {
    }

    const entry = _memCache.get(cacheKey);
    if (!entry) return null;
    return {
        data: entry.data,
        expiresAt: entry.expiresAt,
        updatedAt: entry.updatedAt || entry.expiresAt
    };
}

function isRecordSavedToday(record, updatedAt) {
    if (!record) return false;
    const todayStr = timeUtils.getTodayDateString();

    if (record.cached_date) {
        return record.cached_date === todayStr;
    }

    const timestamp = updatedAt || record.cached_at || record.updated_at;
    if (timestamp !== undefined && timestamp !== null) {
        return timeUtils.isToday(timestamp);
    }

    return true;
}

// Горизонт прогноза макросетки: batchAirService запрашивает Open-Meteo с forecast_days=5,
// т.е. сегодня + 4 дня вперёд в UTC, чтобы покрывать 3 дня прогноза в любом локальном часовом поясе.
const MACRO_COVER_DAYS_AHEAD = 4;

function getGridLastCoveredDate(gridData) {
    const time = gridData?.time;
    if (!Array.isArray(time) || time.length === 0) return null;
    const lastDate = String(time[time.length - 1] || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(lastDate) ? lastDate : null;
}

// Покрывает ли сетка прогноз как минимум на 3 дня вперёд от сегодняшнего дня (UTC).
// Пример: сетка, загруженная сегодня, покрывает сегодня+3 и отдается из кэша вплоть до конца дня,
// в том числе после перезапуска сервера.
function coversForecastHorizon(gridData) {
    const lastCoveredDate = getGridLastCoveredDate(gridData);
    if (!lastCoveredDate) return false;
    const requiredDate = timeUtils.getTodayDateString(
        Date.now() + MACRO_COVER_DAYS_AHEAD * 24 * 60 * 60 * 1000
    );
    // Строки "ГГГГ-ММ-ДД" корректно сравниваются лексикографически
    return lastCoveredDate >= requiredDate;
}

// Возвращает макросетку из кэша, только если она пригодна для отрисовки сегодня:
// 1) покрывает прогноз как минимум на 3 дня вперёд (сегодня + 3) — основное правило;
// 2) иначе — запись без массива time (legacy), сохранённая сегодня (UTC).
// TTL намеренно НЕ является основанием: сетка со вчерашнего дня покрывает только сегодня+2 и отсекается,
// чтобы первый запрос в новый день гарантированно забирал свежие точки у Open-Meteo.
async function getTodayMacroGrid(cacheKey = 'grid_macro_russia') {
    const entry = await getSpatialCacheEntry(cacheKey);
    if (!entry || !entry.data) return null;

    const data = entry.data;

    if (coversForecastHorizon(data)) return data;

    // Legacy-записи без массива time: ориентируемся на дату сохранения
    if (getGridLastCoveredDate(data) === null && !Array.isArray(data.time)
        && isRecordSavedToday(data, entry.updatedAt)) {
        return data;
    }

    return null;
}

async function isMacroGridSavedToday(cacheKey = 'grid_macro_russia') {
    const grid = await getTodayMacroGrid(cacheKey);
    return grid !== null;
}

module.exports = {
    quantizeCoordinates,
    getSpatialCache,
    setSpatialCache,
    clearSpatialCache,
    getSpatialCacheEntry,
    isRecordSavedToday,
    getTodayMacroGrid,
    isMacroGridSavedToday,
    coversForecastHorizon
};


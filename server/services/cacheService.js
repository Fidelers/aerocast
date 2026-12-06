// Если база недоступна (битый файл, нет драйвера) — кэш деградирует во in-memory Map, сервер продолжает работать.

const { getDB } = require('../config/db');

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const memory = new Map();
const _dbL1Cache = new WeakMap();
const MAX_L1_ENTRIES = 500;

function getDbL1Map(db) {
    let map = _dbL1Cache.get(db);
    if (!map) {
        map = new Map();
        _dbL1Cache.set(db, map);
    }
    return map;
}

function setDbL1Entry(db, key, entry) {
    const map = getDbL1Map(db);
    if (map.has(key)) map.delete(key);
    map.set(key, entry);
    if (map.size > MAX_L1_ENTRIES) {
        const oldestKey = map.keys().next().value;
        map.delete(oldestKey);
    }
}

async function getDbOrNull() {
    try {
        const db = await Promise.resolve(getDB());
        return db || null;
    } catch (error) {
        return null;
    }
}

function readMemoryCache(key, ignoreTTL = false) {
    const m = memory.get(key);
    if (!m) return null;
    if (!ignoreTTL && Date.now() >= m.expiresAt) {
        memory.delete(key);
        return null;
    }
    return m.data;
}

function getMemoryStats() {
    const now = Date.now();
    let expired = 0;
    for (const { expiresAt } of memory.values()) {
        if (now >= expiresAt) expired += 1;
    }
    return { entries: memory.size, expired };
}

function clearMemoryCache(key) {
    if (key === undefined) {
        const total = memory.size;
        memory.clear();
        return total;
    }
    return memory.delete(key) ? 1 : 0;
}

async function getCache(key, ignoreTTL = false) {
    const db = await getDbOrNull();
    if (!db) {
        return readMemoryCache(key, ignoreTTL);
    }

    const l1Map = getDbL1Map(db);
    const l1Entry = l1Map.get(key);
    if (l1Entry) {
        if (ignoreTTL || Date.now() < l1Entry.expiresAt) {
            l1Map.delete(key);
            l1Map.set(key, l1Entry);
            return l1Entry.data;
        }
        l1Map.delete(key);
    }

    try {
        const row = await db.get('SELECT data, expires_at FROM api_cache WHERE key = ?', [key]);
        if (!row) return readMemoryCache(key, ignoreTTL);
        if (!ignoreTTL && Date.now() >= row.expires_at) return null;
        const parsed = JSON.parse(row.data);
        setDbL1Entry(db, key, { data: parsed, expiresAt: row.expires_at });
        return parsed;
    } catch (error) {
        console.warn('Ошибка чтения кэша из SQLite, используется in-memory fallback:', error.message);
        return readMemoryCache(key, ignoreTTL);
    }
}

async function setCache(key, data, ttlSeconds) {
    const db = await getDbOrNull();
    const now = Date.now();
    const expiresAt = now + ttlSeconds * 1000;

    if (!db) {
        memory.set(key, { data, expiresAt });
        return;
    }

    setDbL1Entry(db, key, { data, expiresAt });

    try {
        await db.run(
            'INSERT OR REPLACE INTO api_cache (key, data, expires_at, updated_at) VALUES (?, ?, ?, ?)',
            [key, JSON.stringify(data), expiresAt, now]
        );
        await db.run('DELETE FROM api_cache WHERE updated_at < ?', [now - SEVEN_DAYS_MS]);
    } catch (error) {
        console.warn('Ошибка записи кэша в SQLite, используется in-memory fallback:', error.message);
        memory.set(key, { data, expiresAt });
    }
}

async function getCacheStats() {
    const db = await getDbOrNull();
    if (!db) {
        return getMemoryStats();
    }

    try {
        const entriesRow = await db.get('SELECT COUNT(*) AS count FROM api_cache');
        const expiredRow = await db.get(
            'SELECT COUNT(*) AS count FROM api_cache WHERE expires_at < ?',
            [Date.now()]
        );
        return { entries: entriesRow.count, expired: expiredRow.count };
    } catch (error) {
        console.warn('Ошибка чтения статистики кэша из SQLite, используется in-memory fallback:', error.message);
        return getMemoryStats();
    }
}

async function clear(key) {
    const db = await getDbOrNull();
    if (!db) {
        return clearMemoryCache(key);
    }

    const l1Map = getDbL1Map(db);
    try {
        if (key === undefined) {
            l1Map.clear();
            const result = await db.run('DELETE FROM api_cache');
            clearMemoryCache();
            return result ? result.changes : 0;
        }
        l1Map.delete(key);
        const result = await db.run('DELETE FROM api_cache WHERE key = ?', [key]);
        clearMemoryCache(key);
        return result ? result.changes : 0;
    } catch (error) {
        console.warn('Ошибка очистки кэша в SQLite, используется in-memory fallback:', error.message);
        if (key === undefined) {
            l1Map.clear();
        } else {
            l1Map.delete(key);
        }
        return clearMemoryCache(key);
    }
}

module.exports = { getCache, setCache, getCacheStats, clear };

// Архив хранится в SQLite (air_quality_history). В базе метки времени в UTC-миллисекундах, во внешних API — UTC.

const { getDB } = require('../config/db');
const { formatIsoHourMillis } = require('./timeUtils');

const ARCHIVE_RETENTION_MS = 8 * 24 * 60 * 60 * 1000;
const UTC_OFFSET = '+00:00';

async function getDbOrNull() {
    try {
        const db = await Promise.resolve(getDB());
        return db || null;
    } catch (error) {
        return null;
    }
}


function parseUtcHourToMillis(hourString) {
    const value = String(hourString).trim();
    if (/[zZ]$/.test(value) || /[+-]\d{2}:\d{2}$/.test(value)) {
        return Date.parse(value);
    }
    // "ГГГГ-ММ-ДДTЧЧ:00" -> дописываем секунды и смещение +00:00 (UTC)
    const withSeconds = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
        ? `${value}:00`
        : value;
    return Date.parse(`${withSeconds}${UTC_OFFSET}`);
}

// Из нормализованного ответа air-эндпоинта сохраняются только ПРОШЕДШИЕ часы
async function saveFromResponse(data) {
    const db = await getDbOrNull();
    if (!db) return;

    const { latitude, longitude, used_source, hourly } = data || {};
    if (!hourly || !Array.isArray(hourly.time)) return;

    const now = Date.now();
    const source = used_source || 'unknown';
    const pollutants = Object.keys(hourly).filter((field) => field !== 'time');

    const lat2 = Number(Number(latitude).toFixed(2));
    const lon2 = Number(Number(longitude).toFixed(2));

    try {
        const pointsToInsert = [];
        for (let i = 0; i < hourly.time.length; i += 1) {
            const timestamp = parseUtcHourToMillis(hourly.time[i]);
            if (!Number.isFinite(timestamp) || timestamp >= now) continue;

            const point = {};
            for (const field of pollutants) {
                const values = hourly[field];
                if (Array.isArray(values)) point[field] = values[i];
            }
            if (Object.keys(point).length === 0) continue;

            pointsToInsert.push([lat2, lon2, timestamp, JSON.stringify(point), source]);
        }

        if (pointsToInsert.length > 0) {
            await db.run('BEGIN TRANSACTION');
            try {
                for (const params of pointsToInsert) {
                    await db.run(
                        'INSERT OR IGNORE INTO air_quality_history (latitude, longitude, timestamp, pollutant_data, source) VALUES (?, ?, ?, ?, ?)',
                        params
                    );
                }
                await db.run('COMMIT');
            } catch (txError) {
                try {
                    await db.run('ROLLBACK');
                } catch (rollbackErr) {
                }
                throw txError;
            }
        }

        await db.run('DELETE FROM air_quality_history WHERE timestamp < ?', [now - ARCHIVE_RETENTION_MS]);
    } catch (error) {
    }
}

// Последняя запись для заданных координат.
async function getLatest(lat, lon) {
    const db = await getDbOrNull();
    if (!db) return null;

    const lat2 = Number(Number(lat).toFixed(2));
    const lon2 = Number(Number(lon).toFixed(2));

    try {
        return await db.get(
            'SELECT * FROM air_quality_history WHERE latitude = ? AND longitude = ? ORDER BY timestamp DESC LIMIT 1',
            [lat2, lon2]
        );
    } catch (error) {
        return null;
    }
}

async function mergeWithFresh(freshData, lat, lon) {
    if (!freshData || !freshData.hourly || !Array.isArray(freshData.hourly.time) || freshData.hourly.time.length === 0) {
        return freshData;
    }

    // Разрешение хранения координат в архиве: 2 знака (~1.1 км)
    const lat2 = Number(Number(lat).toFixed(2));
    const lon2 = Number(Number(lon).toFixed(2));

    const db = await getDbOrNull();
    let archiveRows = [];
    if (db) {
        try {
            archiveRows = await db.all(
                `SELECT timestamp, pollutant_data, source
                 FROM air_quality_history
                 WHERE latitude = ? AND longitude = ?
                   AND timestamp >= ?
                 ORDER BY timestamp ASC`,
                [lat2, lon2, Date.now() - ARCHIVE_RETENTION_MS]
            );
        } catch (error) {
            archiveRows = [];
        }
    }

    // Карта "ГГГГ-ММ-ДДTЧЧ:00" -> значения. Свежие данные имеют высший приоритет над архивом
    const freshTime = freshData.hourly.time;
    const pollutants = Object.keys(freshData.hourly).filter((field) => field !== 'time');

    if (archiveRows.length === 0) {
        let allArrays = true;
        for (let f = 0; f < pollutants.length; f++) {
            if (!Array.isArray(freshData.hourly[pollutants[f]])) {
                allArrays = false;
                break;
            }
        }
        if (allArrays) {
            return freshData;
        }
    }

    const byHour = new Map();

    freshTime.forEach((timeStr, i) => {
        const values = {};
        for (const field of pollutants) {
            const arr = freshData.hourly[field];
            if (Array.isArray(arr)) values[field] = arr[i];
        }
        byHour.set(String(timeStr), values);
    });

    let archiveAdded = false;
    for (const row of archiveRows) {
        const hourKey = formatIsoHourMillis(row.timestamp);
        if (byHour.has(hourKey)) continue;
        let parsed = {};
        try {
            parsed = JSON.parse(row.pollutant_data);
        } catch (error) {
            parsed = {};
        }
        byHour.set(hourKey, parsed || {});
        archiveAdded = true;
    }

    const sortedKeys = [...byHour.keys()].sort();
    const sortedRows = new Array(sortedKeys.length);
    for (let i = 0; i < sortedKeys.length; i++) {
        sortedRows[i] = byHour.get(sortedKeys[i]);
    }

    const merged = { ...freshData };
    merged.hourly = { time: sortedKeys };
    for (const field of pollutants) {
        const out = new Array(sortedRows.length);
        for (let i = 0; i < sortedRows.length; i++) {
            const rowObj = sortedRows[i];
            out[i] = Object.prototype.hasOwnProperty.call(rowObj, field) ? rowObj[field] : null;
        }
        merged.hourly[field] = out;
    }

    if (archiveAdded) merged.history_merged = true;

    return merged;
}

module.exports = { saveFromResponse, getLatest, mergeWithFresh };

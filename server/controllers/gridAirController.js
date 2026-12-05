const zlib = require('zlib');
const crypto = require('crypto');
const batchAirService = require('../services/batchAirService');
const spatialCacheService = require('../services/spatialCacheService');
const timeUtils = require('../services/timeUtils');

const _encodedPayloadCache = new WeakMap();

function getEncodedPayload(payload) {
    let encoded = _encodedPayloadCache.get(payload);
    if (!encoded) {
        const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf8');
        const gzipBuf = zlib.gzipSync(jsonBuf, { level: 1 });
        const etag = '"' + crypto.createHash('sha1').update(jsonBuf).digest('base64url') + '"';
        encoded = { jsonBuf, gzipBuf, etag };
        _encodedPayloadCache.set(payload, encoded);
    }
    return encoded;
}

function sendFastJson(req, res, statusCode, payload) {
    if (!res || typeof res.send !== 'function' || typeof res.setHeader !== 'function') {
        return res.status(statusCode).json(payload);
    }
    const { jsonBuf, gzipBuf, etag } = getEncodedPayload(payload);
    res.setHeader('ETag', etag);
    res.setHeader('Vary', 'Accept-Encoding');

    if (req?.headers?.['if-none-match'] === etag && statusCode === 200) {
        return res.status(304).send();
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const acceptEncoding = String(req?.headers?.['accept-encoding'] || '');
    if (acceptEncoding.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        return res.status(statusCode).send(gzipBuf);
    }
    return res.status(statusCode).send(jsonBuf);
}

async function getGridAirQuality(req, res) {
   try {
        let { type, lat, lon, zoom} = req.query || {};
        if  (!type){
            if (zoom !== undefined && zoom != null && !isNaN(Number(zoom))){
                type = Number(zoom) < 9 ? 'macro' : 'micro';
            }   else {
                type = 'macro';
            }
        }
        let latNum, lonNum;
        if (type === 'micro'){
            latNum = Number(lat);
            lonNum = Number(lon);

            const isInvalid = 
                lat === undefined ||
                lat === null ||
                lon === undefined ||
                lon === null ||
                isNaN(latNum) ||
                isNaN(lonNum) ||
                latNum < -90 ||
                latNum > 90 ||
                lonNum < -180 ||
                lonNum > 180;
            
            if (isInvalid){
                return res.status(400).json({error: 'Missing valid lat and lon for micro grid'});
            }
        }
        let cacheKey;
        if (type === 'macro') {
        cacheKey = 'grid_macro_russia';
        } else {
        const quantized = spatialCacheService.quantizeCoordinates(latNum, lonNum);
        cacheKey = quantized?.cacheKey || `grid_micro_${(Math.round(latNum / 0.2) * 0.2).toFixed(2)}_${(Math.round(lonNum / 0.2) * 0.2).toFixed(2)}`;
        }
        let cachedData = null;

        if (type === 'macro') {
            if (typeof spatialCacheService.getTodayMacroGrid === 'function') {
                cachedData = await spatialCacheService.getTodayMacroGrid(cacheKey);
            }
            if (!cachedData) {
                const candidate = await spatialCacheService.getSpatialCache(cacheKey, false);
                if (candidate) {
                    const isToday = typeof spatialCacheService.isRecordSavedToday === 'function'
                        ? spatialCacheService.isRecordSavedToday(candidate)
                        : (candidate.cached_date ? candidate.cached_date === timeUtils.getTodayDateString() : true);
                    if (isToday) {
                        cachedData = candidate;
                    }
                }
            }
        } else {
            cachedData = await spatialCacheService.getSpatialCache(cacheKey, false);
        }

        if (cachedData) {
            return sendFastJson(req, res, 200, cachedData);
        }

        try {
            let coordinates;
            let microData = null;
            let bbox = null;

            if (type === 'macro') {
                coordinates = batchAirService.generateMacroGridCoordinates();
                bbox = [19.5, 41.0, 190.5, 82.0];
            } else {
                microData = batchAirService.generateMicroGridCoordinates(latNum, lonNum);
                coordinates = Array.isArray(microData) ? microData : (microData?.points || microData?.coordinates || []);
                bbox = microData?.bbox || null;
            }


            const rawResponse = await batchAirService.fetchBatchAirQuality(coordinates);
            const normalized = batchAirService.normalizeBatchResponse(rawResponse, coordinates);

            // Макросетка без точек/времени непригодна для отрисовки и не должна попадать в кэш:
            // считаем ответ сбоем, чтобы сработать ветку офлайн-резерва (устаревший кэш)
            if (type === 'macro') {
                const hasPoints = Array.isArray(normalized?.points) && normalized.points.length > 0;
                const hasTime = Array.isArray(normalized?.time) && normalized.time.length > 0;
                if (!hasPoints || !hasTime) {
                    throw new Error('Open-Meteo returned an empty macro grid');
                }
            }

            const todayStr = timeUtils.getTodayDateString();
            const now = Date.now();

            const payload = {
                type,
                ...(bbox ? { bbox } : {}),
                used_source: 'open-meteo',
                points_count: normalized?.points?.length || coordinates?.length || 0,
                time: normalized?.time,
                points: normalized?.points || [],
                cached_at: now,
                cached_date: todayStr
            };

            try {
                const ttl = type === 'macro' ? 86400 : 3600;
                await spatialCacheService.setSpatialCache(cacheKey, payload, ttl);
            } catch (cacheErr) {
                console.warn('Не удалось записать в кэш:', cacheErr);
            }

            return sendFastJson(req, res, 200, payload);


        } catch (fetchError) {
            // Основной сервис (Open-Meteo) недоступен или вернул непригодные данные.
            // Явно уходим в офлайн-резерв: берём прошлые/устаревшие точки из кэша
            // (SQLite ignoreTTL=true, при недоступности БД — in-memory кэш процесса),
            // чтобы макросетка всё равно отрисовалась на карте.
            console.warn(
                'Сбой запроса к Open-Meteo, пробуем устаревший кэш:',
                fetchError?.message || fetchError
            );
        try {
            const staleGrid = await spatialCacheService.getSpatialCache(cacheKey, true);
            const hasStalePoints = Array.isArray(staleGrid?.points) && staleGrid.points.length > 0;

            if (hasStalePoints) {
                const stalePayload = {
                    ...staleGrid,
                    used_source: 'offline_database'
                };
                return sendFastJson(req, res, 200, stalePayload);
            }

            if (staleGrid) {
                console.warn('Устаревший кэш найден, но не содержит точек — считаем его промахом офлайн-резерва');
            }
        } catch (staleErr) {
            console.error('Ошибка чтения устаревшего кэша:', staleErr);
        }

        return res.status(500).json({
                    error: 'Failed to fetch grid data and no offline cache available',
                    type,
                    source: 'offline_database_miss'
                });
        }

    } catch (error) {
        console.error('Ошибка в контроллере сетки:', error);
        return res.status(500).json({ error: 'Internal server error' });
    }
}

async function getMacroGrid(req, res) {
    Object.defineProperty(req, 'query', {
        value: { ...(req.query || {}), type: 'macro' },
        writable: true,
        enumerable: true,
        configurable: true
    });
    return getGridAirQuality(req, res);
}

async function getMicroGrid(req, res) {
    Object.defineProperty(req, 'query', {
        value: { ...(req.query || {}), type: 'micro' },
        writable: true,
        enumerable: true,
        configurable: true
    });
    return getGridAirQuality(req, res);
}

async function clearGridCache(req, res) {
    try{
        const rawPattern = req.query?.pattern;
        const pattern = rawPattern === undefined ? 'grid_%' : rawPattern;
        if (typeof pattern !== 'string' || !/^grid_[a-zA-Z0-9_%.-]{0,64}$/.test(pattern)) {
            return res.status(400).json({ error: 'Invalid cache pattern' });
        }
        const deletedCount = await spatialCacheService.clearSpatialCache(pattern);
        return res.status(200).json({
            message: 'Grid cache cleared successfully',
            deleted_entries: deletedCount ?? 0
        });
        } catch (error) {
            console.error('Ошибка очистки кэша:', error);
            return res.status(500).json({ error: 'Failed to clear grid cache'});
    }
}

module.exports = {
    getGridAirQuality,
    getMacroGrid,
    getMicroGrid,
    clearGridCache
};

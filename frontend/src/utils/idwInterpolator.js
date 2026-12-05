// Пространственная интерполяция IDW с поддержкой Web Mercator для макро-сеток

const EPSILON_SQ = 1e-12; // (1e-6)^2 – порог совпадения с точкой
const DEFAULT_P = 2;
const DEFAULT_MIN_VAL = 0;
const DEFAULT_MAX_VAL = 150;

// Прямое преобразование широты в проекцию Web Mercator (EPSG:3857)
export function latToMercator(lat) {
    const latRad = (lat * Math.PI) / 180;
    // Ограничение широт пределами Web Mercator (~85.051129°)
    const clampedLatRad = Math.max(-1.4844, Math.min(1.4844, latRad));
    return Math.log(Math.tan(Math.PI / 4 + clampedLatRad / 2));
}

// Обратное преобразование Y-координаты Меркатора в географическую широту
export function mercatorToLat(mercY) {
    return (2 * Math.atan(Math.exp(mercY)) - Math.PI / 2) * (180 / Math.PI);
}

// Преобразование координат экранного пикселя (px, py) в географические (lat, lon)
export function projectPixelToGeo(px, py, width, height, bbox, useMercator = false) {
    const [minLon, minLat, maxLon, maxLat] = bbox;

    const lonRatio = width > 0 ? px / width : 0;
    const latRatio = height > 0 ? 1 - py / height : 0;

    const lon = minLon + lonRatio * (maxLon - minLon);

    let lat;
    if (useMercator) {
        const minMercY = latToMercator(minLat);
        const maxMercY = latToMercator(maxLat);
        const mercatorY = minMercY + latRatio * (maxMercY - minMercY);
        lat = mercatorToLat(mercatorY);
    } else {
        lat = minLat + latRatio * (maxLat - minLat);
    }

    return { lat, lon };
}

// Извлечение числового значения показателя из объекта точки
function extractPointValue(pt, timeIndex) {
    if (timeIndex !== null && timeIndex !== undefined && Array.isArray(pt.european_aqi)) {
        const val = pt.european_aqi[timeIndex];
        return typeof val === 'number' && !Number.isNaN(val) ? val : null;
    }

    if (typeof pt.value === 'number' && !Number.isNaN(pt.value)) {
        return pt.value;
    }

    if (Array.isArray(pt.european_aqi) && pt.european_aqi.length > 0) {
        const val = pt.european_aqi[0];
        return typeof val === 'number' && !Number.isNaN(val) ? val : null;
    }

    return null;
}

// Нормализация и фильтрация массива опорных точек
function sanitizePoints(points, timeIndex) {
    if (!Array.isArray(points) || points.length === 0) return [];

    const result = [];
    for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        if (!pt || typeof pt !== 'object') continue;

        const lat = Number(pt.lat);
        const lon = Number(pt.lon);
        if (Number.isNaN(lat) || Number.isNaN(lon)) continue;

        const val = extractPointValue(pt, timeIndex);
        if (val === null) continue;

        result.push({ lat, lon, val });
    }
    return result;
}

// Расчёт значения показателя в точке (lat, lon) по формуле IDW
export function interpolatePoint(lat, lon, points, options = {}) {
    const {
        p = DEFAULT_P,
        maxRadius = Infinity,
        decayRadius = 0,
        bgVal = 20,
        minVal = DEFAULT_MIN_VAL,
        maxVal = DEFAULT_MAX_VAL,
        timeIndex = null,
        useMercator = true,
        pixelMask = null
    } = options;

    const validPoints = sanitizePoints(points, timeIndex);
    if (validPoints.length === 0) {
        return null;
    }

    if (validPoints.length === 1 && (!decayRadius || decayRadius <= 0)) {
        return Math.max(minVal, Math.min(maxVal, validPoints[0].val));
    }

    let sumWeightVal = 0;
    let sumWeight = 0;
    let nearestVal = null;
    let minDistanceSq = Infinity;
    const maxRadiusSq = maxRadius * maxRadius;
    const isP2 = p === DEFAULT_P;
    const cosLat = useMercator ? Math.cos((lat * Math.PI) / 180) : 1;

    const bgWeight = (Number.isFinite(decayRadius) && decayRadius > 0) ? 1 / (decayRadius * decayRadius) : 0;

    for (let i = 0; i < validPoints.length; i++) {
        const pt = validPoints[i];
        const dLat = lat - pt.lat;
        const dLon = (lon - pt.lon) * cosLat;
        const distSq = dLat * dLat + dLon * dLon;

        if (distSq < minDistanceSq) {
            minDistanceSq = distSq;
            nearestVal = pt.val;
        }

        // Защита от деления на ноль: пиксель практически совпал с точкой измерения
        if (distSq < EPSILON_SQ) {
            return Math.max(minVal, Math.min(maxVal, pt.val));
        }

        // Ограничение радиуса влияния (cutoff radius)
        if (distSq > maxRadiusSq) {
            continue;
        }

        const weight = isP2 ? 1 / distSq : 1 / Math.pow(distSq, p / 2);
        sumWeightVal += weight * pt.val;
        sumWeight += weight;
    }

    if (bgWeight > 0) {
        sumWeightVal += bgWeight * bgVal;
        sumWeight += bgWeight;
    }

    if (sumWeight === 0) {
        // Все точки оказались за пределами maxRadius – возвращаем значение ближайшей
        return Math.max(minVal, Math.min(maxVal, nearestVal));
    }

    const calculated = sumWeightVal / sumWeight;
    return Math.max(minVal, Math.min(maxVal, calculated));
}

const MAX_CACHED_WEIGHT_PAIRS = 20_000_000;
const _geometryWeightCache = new WeakMap();

// Пакетная интерполяция всей сетки холста (Float32Array) по методу IDW.
// Использует пространственное сканирующее окно (two-pointer sweepline по долготе)
// и кэширует разрежённую матрицу нормализованных весов для мгновенного скролла таймлайна.
export function interpolateGrid(points, width, height, bbox, options = {}) {
    const {
        p = DEFAULT_P,
        maxRadius = Infinity,
        decayRadius = 0,
        bgVal = 20,
        minVal = DEFAULT_MIN_VAL,
        maxVal = DEFAULT_MAX_VAL,
        timeIndex = null,
        useMercator = true,
        pixelMask = null
    } = options;

    const totalPixels = width * height;
    const grid = new Float32Array(totalPixels);

    if (!Array.isArray(points) || points.length === 0 || totalPixels <= 0) {
        return grid;
    }

    const [minLon, minLat, maxLon, maxLat] = bbox;
    const hasCutoff = Number.isFinite(maxRadius) && maxRadius > 0;
    const bgWeight = (Number.isFinite(decayRadius) && decayRadius > 0) ? 1 / (decayRadius * decayRadius) : 0;

    // 1. Быстрая проверка: если все точки имеют валидные координаты и значения на текущем timeIndex,
    // можем использовать закэшированную разрежённую матрицу весов без пересчёта геометрии.
    const rawCount = points.length;
    const rawVals = new Float64Array(rawCount);
    const rawLats = new Float64Array(rawCount);
    const rawLons = new Float64Array(rawCount);
    let validCount = 0;

    for (let i = 0; i < rawCount; i++) {
        const pt = points[i];
        if (!pt || typeof pt !== 'object') continue;
        const lat = Number(pt.lat);
        const lon = Number(pt.lon);
        if (Number.isNaN(lat) || Number.isNaN(lon)) continue;
        const val = extractPointValue(pt, timeIndex);
        if (val === null) continue;
        rawLats[validCount] = lat;
        rawLons[validCount] = lon;
        rawVals[validCount] = val;
        validCount++;
    }

    if (validCount === 0) {
        return grid;
    }

    // Если точка всего одна и без затухания к фону – мгновенно заполняем весь массив её значением
    if (validCount === 1 && (!decayRadius || decayRadius <= 0)) {
        const clampedSingle = Math.max(minVal, Math.min(maxVal, rawVals[0]));
        grid.fill(clampedSingle);
        return grid;
    }

    const configKey = `${width}x${height}|${minLon},${minLat},${maxLon},${maxLat}|${p}|${hasCutoff ? maxRadius : 'Inf'}|${decayRadius}|${bgVal}|${minVal}|${maxVal}|${useMercator ? 1 : 0}|${pixelMask ? 1 : 0}`;
    const existingCache = _geometryWeightCache.get(points);

    if (
        existingCache &&
        existingCache.configKey === configKey &&
        existingCache.validCount === validCount &&
        (!pixelMask || existingCache.pixelMaskRef === pixelMask)
    ) {
        let geomMatches = true;
        const { geomLats, geomLons } = existingCache;
        for (let i = 0; i < validCount; i++) {
            if (geomLats[i] !== rawLats[i] || geomLons[i] !== rawLons[i]) {
                geomMatches = false;
                break;
            }
        }
        if (geomMatches) {
            const { exactPointIdx, offsets, ptIndices, weights, bgBias } = existingCache;
            for (let pxIdx = 0; pxIdx < totalPixels; pxIdx++) {
                if (pixelMask && pixelMask[pxIdx] === 0) continue;
                const exact = exactPointIdx[pxIdx];
                let finalValue;
                if (exact >= 0) {
                    finalValue = rawVals[exact];
                } else {
                    let acc = bgBias[pxIdx];
                    const start = offsets[pxIdx];
                    const end = offsets[pxIdx + 1];
                    for (let k = start; k < end; k++) {
                        acc += weights[k] * rawVals[ptIndices[k]];
                    }
                    finalValue = acc;
                }
                if (finalValue < minVal) finalValue = minVal;
                else if (finalValue > maxVal) finalValue = maxVal;
                grid[pxIdx] = finalValue;
            }
            return grid;
        }
    }

    // Предрасчёт долгот по X (сэмплирование строго по центрам пикселей WebGL-текстуры)
    const lons = new Float64Array(width);
    const lonSpan = maxLon - minLon;
    for (let px = 0; px < width; px++) {
        lons[px] = minLon + ((px + 0.5) / width) * lonSpan;
    }

    // Предрасчёт широт по Y (сэмплирование строго по центрам пикселей WebGL-текстуры)
    const lats = new Float64Array(height);
    if (useMercator) {
        const minMercY = latToMercator(minLat);
        const maxMercY = latToMercator(maxLat);
        const mercDiff = maxMercY - minMercY;
        for (let py = 0; py < height; py++) {
            const mercY = minMercY + (1 - (py + 0.5) / height) * mercDiff;
            lats[py] = mercatorToLat(mercY);
        }
    } else {
        const latDiff = maxLat - minLat;
        for (let py = 0; py < height; py++) {
            lats[py] = minLat + (1 - (py + 0.5) / height) * latDiff;
        }
    }

    // Сортируем валидные точки по долготе для быстрого скользящего окна O(1) амортиз. в строке
    const sortedOrder = new Int32Array(validCount);
    for (let i = 0; i < validCount; i++) sortedOrder[i] = i;
    sortedOrder.sort((a, b) => rawLons[a] - rawLons[b]);

    const sortedLats = new Float64Array(validCount);
    const sortedLons = new Float64Array(validCount);
    const sortedVals = new Float64Array(validCount);
    for (let i = 0; i < validCount; i++) {
        const orig = sortedOrder[i];
        sortedLats[i] = rawLats[orig];
        sortedLons[i] = rawLons[orig];
        sortedVals[i] = rawVals[orig];
    }

    const rowOrigIdx = new Int32Array(validCount);
    const rowLats = new Float64Array(validCount);
    const rowLons = new Float64Array(validCount);
    const rowVals = new Float64Array(validCount);

    const maxRadiusSq = maxRadius * maxRadius;
    const isP2 = p === DEFAULT_P;
    const halfP = p / 2;

    // Решаем, стоит ли строить кэш матрицы весов для мгновенных повторных кадров (скролл таймлайна / смена палитр)
    const shouldBuildWeightCache = validCount > 1 && validCount <= 65535 && totalPixels >= 10000;
    const exactPointIdx = shouldBuildWeightCache ? new Int32Array(totalPixels).fill(-1) : null;
    const offsets = shouldBuildWeightCache ? new Int32Array(totalPixels + 1) : null;
    const bgBias = shouldBuildWeightCache ? new Float32Array(totalPixels) : null;
    let cacheChunksIdx = shouldBuildWeightCache ? [] : null;
    let cacheChunksW = shouldBuildWeightCache ? [] : null;
    let curChunkIdx = shouldBuildWeightCache ? new Uint16Array(65536) : null;
    let curChunkW = shouldBuildWeightCache ? new Float32Array(65536) : null;
    let curChunkPos = 0;
    let totalCachedPairs = 0;
    let cacheAborted = false;

    const pxIndicesScratch = shouldBuildWeightCache ? new Int32Array(validCount) : null;
    const pxWeightsScratch = shouldBuildWeightCache ? new Float64Array(validCount) : null;

    for (let py = 0; py < height; py++) {
        const curLat = lats[py];
        const cosLat = useMercator ? Math.cos((curLat * Math.PI) / 180) : 1;
        const rowOffset = py * width;

        let activeCount = 0;
        if (hasCutoff) {
            const minRowLat = curLat - maxRadius;
            const maxRowLat = curLat + maxRadius;
            for (let i = 0; i < validCount; i++) {
                const ptLat = sortedLats[i];
                if (ptLat >= minRowLat && ptLat <= maxRowLat) {
                    rowOrigIdx[activeCount] = sortedOrder[i];
                    rowLats[activeCount] = ptLat;
                    rowLons[activeCount] = sortedLons[i];
                    rowVals[activeCount] = sortedVals[i];
                    activeCount++;
                }
            }
        } else {
            for (let i = 0; i < validCount; i++) {
                rowOrigIdx[i] = sortedOrder[i];
                rowLats[i] = sortedLats[i];
                rowLons[i] = sortedLons[i];
                rowVals[i] = sortedVals[i];
            }
            activeCount = validCount;
        }

        const maxLonDiff = (hasCutoff && cosLat > 0) ? maxRadius / cosLat : Infinity;
        let leftIdx = 0;
        let rightIdx = 0;

        for (let px = 0; px < width; px++) {
            const curLon = lons[px];
            const pxGlobalIdx = rowOffset + px;

            if (pixelMask && pixelMask[pxGlobalIdx] === 0) {
                if (shouldBuildWeightCache && !cacheAborted) {
                    offsets[pxGlobalIdx + 1] = totalCachedPairs;
                }
                continue;
            }

            let loopStart = 0;
            let loopEnd = activeCount;
            if (hasCutoff && Number.isFinite(maxLonDiff)) {
                const lonLower = curLon - maxLonDiff;
                const lonUpper = curLon + maxLonDiff;
                while (leftIdx < activeCount && rowLons[leftIdx] < lonLower) leftIdx++;
                if (rightIdx < leftIdx) rightIdx = leftIdx;
                while (rightIdx < activeCount && rowLons[rightIdx] <= lonUpper) rightIdx++;
                loopStart = leftIdx;
                loopEnd = rightIdx;
            }

            let sumWeightVal = 0;
            let sumWeight = 0;
            let exactMatchIdx = -1;
            let exactMatchVal = 0;
            let nearestInWindowIdx = -1;
            let minWindowDistSq = Infinity;
            let scratchCount = 0;

            for (let i = loopStart; i < loopEnd; i++) {
                const dLat = curLat - rowLats[i];
                const dLon = (curLon - rowLons[i]) * cosLat;
                const distSq = dLat * dLat + dLon * dLon;

                if (distSq < minWindowDistSq) {
                    minWindowDistSq = distSq;
                    nearestInWindowIdx = rowOrigIdx[i];
                }

                if (distSq < EPSILON_SQ) {
                    exactMatchIdx = rowOrigIdx[i];
                    exactMatchVal = rowVals[i];
                    break;
                }

                if (distSq > maxRadiusSq) {
                    continue;
                }

                const weight = isP2 ? 1 / distSq : 1 / Math.pow(distSq, halfP);
                const ptVal = rowVals[i];
                sumWeightVal += weight * ptVal;
                sumWeight += weight;

                if (shouldBuildWeightCache && !cacheAborted) {
                    pxIndicesScratch[scratchCount] = rowOrigIdx[i];
                    pxWeightsScratch[scratchCount] = weight;
                    scratchCount++;
                }
            }

            let finalValue;
            if (exactMatchIdx >= 0) {
                finalValue = exactMatchVal;
                if (shouldBuildWeightCache && !cacheAborted) {
                    exactPointIdx[pxGlobalIdx] = exactMatchIdx;
                    offsets[pxGlobalIdx + 1] = totalCachedPairs;
                }
            } else {
                if (bgWeight > 0) {
                    sumWeightVal += bgWeight * bgVal;
                    sumWeight += bgWeight;
                }

                if (sumWeight === 0) {
                    if (nearestInWindowIdx >= 0) {
                        finalValue = rawVals[nearestInWindowIdx];
                        if (shouldBuildWeightCache && !cacheAborted) {
                            exactPointIdx[pxGlobalIdx] = nearestInWindowIdx;
                            offsets[pxGlobalIdx + 1] = totalCachedPairs;
                        }
                    } else {
                        finalValue = bgVal;
                        if (shouldBuildWeightCache && !cacheAborted) {
                            bgBias[pxGlobalIdx] = bgVal;
                            offsets[pxGlobalIdx + 1] = totalCachedPairs;
                        }
                    }
                } else {
                    const invSumWeight = 1 / sumWeight;
                    finalValue = sumWeightVal * invSumWeight;
                    if (shouldBuildWeightCache && !cacheAborted) {
                        if (totalCachedPairs + scratchCount > MAX_CACHED_WEIGHT_PAIRS) {
                            cacheAborted = true;
                            cacheChunksIdx = null;
                            cacheChunksW = null;
                            curChunkIdx = null;
                            curChunkW = null;
                        } else {
                            bgBias[pxGlobalIdx] = (bgWeight > 0) ? (bgWeight * bgVal * invSumWeight) : 0;
                            for (let k = 0; k < scratchCount; k++) {
                                if (curChunkPos === 65536) {
                                    cacheChunksIdx.push(curChunkIdx);
                                    cacheChunksW.push(curChunkW);
                                    curChunkIdx = new Uint16Array(65536);
                                    curChunkW = new Float32Array(65536);
                                    curChunkPos = 0;
                                }
                                curChunkIdx[curChunkPos] = pxIndicesScratch[k];
                                curChunkW[curChunkPos] = pxWeightsScratch[k] * invSumWeight;
                                curChunkPos++;
                            }
                            totalCachedPairs += scratchCount;
                            offsets[pxGlobalIdx + 1] = totalCachedPairs;
                        }
                    }
                }
            }

            if (finalValue < minVal) finalValue = minVal;
            else if (finalValue > maxVal) finalValue = maxVal;

            grid[pxGlobalIdx] = finalValue;
        }
    }

    if (shouldBuildWeightCache && !cacheAborted) {
        const ptIndices = new Uint16Array(totalCachedPairs);
        const weights = new Float32Array(totalCachedPairs);
        let writePos = 0;
        for (let c = 0; c < cacheChunksIdx.length; c++) {
            ptIndices.set(cacheChunksIdx[c], writePos);
            weights.set(cacheChunksW[c], writePos);
            writePos += 65536;
        }
        if (curChunkPos > 0) {
            ptIndices.set(curChunkIdx.subarray(0, curChunkPos), writePos);
            weights.set(curChunkW.subarray(0, curChunkPos), writePos);
        }

        const geomLats = new Float64Array(validCount);
        const geomLons = new Float64Array(validCount);
        geomLats.set(rawLats.subarray(0, validCount));
        geomLons.set(rawLons.subarray(0, validCount));

        _geometryWeightCache.set(points, {
            configKey,
            validCount,
            pixelMaskRef: pixelMask,
            geomLats,
            geomLons,
            exactPointIdx,
            offsets,
            ptIndices,
            weights,
            bgBias
        });
    }

    return grid;
}

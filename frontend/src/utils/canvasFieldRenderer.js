import { interpolateGrid, latToMercator } from './idwInterpolator.js';

export const DEFAULT_CANVAS_WIDTH = 150;
export const DEFAULT_CANVAS_HEIGHT = 150;
export const DEFAULT_ALPHA = 166; // ~65% непрозрачности

// Контрольные точки шкалы EAQI (из types.js)
// Жёлтый сделан доминирующим: плато 40–72 EAQI + расширенные переходы.
const COLOR_STOPS = Object.freeze([
    Object.freeze({ aqi: 0,   r: 76,  g: 175, b: 80  }),  // #4CAF50 отлично
    Object.freeze({ aqi: 30,  r: 76,  g: 175, b: 80  }),  // #4CAF50 граница отлично
    Object.freeze({ aqi: 38,  r: 212, g: 225, b: 87  }),  // #D4E157 жёлто-зелёный
    Object.freeze({ aqi: 42,  r: 255, g: 235, b: 59  }),  // #FFEB3B жёлтый
    Object.freeze({ aqi: 50,  r: 255, g: 235, b: 59  }),  // #FFEB3B жёлтый (плато, 32 ед.)
    Object.freeze({ aqi: 55,  r: 255, g: 152, b: 0   }),  // #FF9800 оранжевый
    Object.freeze({ aqi: 77,  r: 244, g: 67,  b: 54  }),  // #F44336 красный
    Object.freeze({ aqi: 95,  r: 213, g: 0,   b: 0   })   // #D50000 опасно
]);

// Доступные контрольные точки шкалы для людей с цветовой слепотой (палитра Okabe-Ito).
// Совпадают с COLORBLIND_PALETTE в SettingsModal.jsx и CSS-оверрайдами в index.css.
export const COLORBLIND_COLOR_STOPS = Object.freeze([
    Object.freeze({ aqi: 0,   r: 0,   g: 114, b: 178 }),  // #0072B2 синий – отлично
    Object.freeze({ aqi: 30,  r: 0,   g: 114, b: 178 }),  // #0072B2 – граница отлично
    Object.freeze({ aqi: 38,  r: 86,  g: 180, b: 233 }),  // #56B4E9 голубой – хорошо
    Object.freeze({ aqi: 42,  r: 240, g: 228, b: 66  }),  // #F0E442 жёлтый – удовлетворительно
    Object.freeze({ aqi: 50,  r: 240, g: 228, b: 66  }),  // #F0E442 жёлтый (плато, 29 ед.)
    Object.freeze({ aqi: 55,  r: 213, g: 94,  b: 0   }),  // #D55E00 вермильон – очень плохо
    Object.freeze({ aqi: 77,  r: 204, g: 121, b: 167 }),  // #CC79A7 розово-пурпурный
    Object.freeze({ aqi: 95,  r: 123, g: 50,  b: 148 })   // #7B3294 фиолетовый – опасно
]);

// Набор контрольных точек для 4 видов дальтонизма:
// Окабе, Дейтеранопия, Протанопия, Тританопия.
export const COLORBLIND_COLOR_STOPS_MAP = Object.freeze({
    okabe: COLORBLIND_COLOR_STOPS,
    deuteranopia: Object.freeze([
        Object.freeze({ aqi: 0,   r: 30,  g: 136, b: 229 }),  // #1E88E5 синий – отлично
        Object.freeze({ aqi: 30,  r: 30,  g: 136, b: 229 }),  // #1E88E5
        Object.freeze({ aqi: 38,  r: 100, g: 181, b: 246 }),  // #64B5F6 светло-голубой – хорошо
        Object.freeze({ aqi: 42,  r: 255, g: 241, b: 118 }),  // #FFF176 светло-жёлтый – удовлетворительно
        Object.freeze({ aqi: 50,  r: 255, g: 241, b: 118 }),  // #FFF176
        Object.freeze({ aqi: 55,  r: 251, g: 140, b: 0   }),  // #FB8C00 янтарный – плохо
        Object.freeze({ aqi: 77,  r: 142, g: 36,  b: 170 }),  // #8E24AA пурпурный – очень плохо
        Object.freeze({ aqi: 95,  r: 74,  g: 20,  b: 140 })   // #4A148C глубокий тёмно-фиолетовый – опасно
    ]),
    protanopia: Object.freeze([
        Object.freeze({ aqi: 0,   r: 0,   g: 119, b: 187 }),  // #0077BB насыщенный синий – отлично
        Object.freeze({ aqi: 30,  r: 0,   g: 119, b: 187 }),  // #0077BB
        Object.freeze({ aqi: 38,  r: 51,  g: 187, b: 238 }),  // #33BBEE голубой / циан – хорошо
        Object.freeze({ aqi: 42,  r: 238, g: 204, b: 102 }),  // #EECC66 песочно-жёлтый – удовлетворительно
        Object.freeze({ aqi: 50,  r: 238, g: 204, b: 102 }),  // #EECC66
        Object.freeze({ aqi: 55,  r: 238, g: 119, b: 51  }),  // #EE7733 оранжевый – плохо
        Object.freeze({ aqi: 77,  r: 238, g: 51,  b: 119 }),  // #EE3377 малиновый / розовая фуксия – очень плохо
        Object.freeze({ aqi: 95,  r: 51,  g: 34,  b: 136 })   // #332288 темный индиго – опасно
    ]),
    tritanopia: Object.freeze([
        Object.freeze({ aqi: 0,   r: 0,   g: 158, b: 115 }),  // #009E73 изумрудно-зелёный – отлично
        Object.freeze({ aqi: 30,  r: 0,   g: 158, b: 115 }),  // #009E73
        Object.freeze({ aqi: 38,  r: 102, g: 194, b: 165 }),  // #66C2A5 морская волна – хорошо
        Object.freeze({ aqi: 42,  r: 254, g: 224, b: 139 }),  // #FEE08B песочный – удовлетворительно
        Object.freeze({ aqi: 50,  r: 254, g: 224, b: 139 }),  // #FEE08B
        Object.freeze({ aqi: 55,  r: 255, g: 112, b: 67  }),  // #FF7043 коралловый – плохо
        Object.freeze({ aqi: 77,  r: 229, g: 57,  b: 53  }),  // #E53935 ярко-красный – очень плохо
        Object.freeze({ aqi: 95,  r: 136, g: 14,  b: 79  })   // #880E4F тёмно-вишнёвый – опасно
    ])
});

export function interpolateAqiColor(aqi, alpha = DEFAULT_ALPHA, options = {}) {
    if (aqi === null || aqi === undefined || typeof aqi !== 'number' || Number.isNaN(aqi)) {
        return { r: 0, g: 0, b: 0, a: 0 };
    }

    let stops = COLOR_STOPS;
    if (options.colorBlind) {
        const type = options.colorBlindType || 'okabe';
        stops = COLORBLIND_COLOR_STOPS_MAP[type] || COLORBLIND_COLOR_STOPS;
    }

    const first = stops[0];
    const last = stops[stops.length - 1];

    // Ниже первого стопа – возвращаем его цвет (обычно «чистый» зелёный).
    // Порог берём из first.aqi, а не хардкодим 20 – нет разрыва при смене стопов.
    if (aqi <= first.aqi) {
        return { r: first.r, g: first.g, b: first.b, a: alpha };
    }

    if (aqi >= last.aqi) {
        return { r: last.r, g: last.g, b: last.b, a: alpha };
    }

    for (let i = 1; i < stops.length; i++) {
        const prev = stops[i - 1];
        const next = stops[i];

        if (i === stops.length - 1 || aqi <= next.aqi) {
            const t = (aqi - prev.aqi) / (next.aqi - prev.aqi);
            const r = Math.round(prev.r + t * (next.r - prev.r));
            const g = Math.round(prev.g + t * (next.g - prev.g));
            const b = Math.round(prev.b + t * (next.b - prev.b));
            return { r, g, b, a: alpha };
        }
    }
}


export function hasPollutedZones(grid, threshold = 40) {
    if (!grid) return false;
    for (let i = 0; i < grid.length; i++) {
        if (grid[i] > threshold) return true;
    }
    return false;
}


const _isLittleEndian = (() => {
    const u32 = new Uint32Array([0x0a0b0c0d]);
    const u8 = new Uint8Array(u32.buffer);
    return u8[0] === 0x0d;
})();

const _compiledStopsCache = new WeakMap();
const _clipMaskCache = new WeakMap();

function getCompiledStops(options) {
    let stops = COLOR_STOPS;
    if (options && options.colorBlind) {
        const type = options.colorBlindType || 'okabe';
        stops = COLORBLIND_COLOR_STOPS_MAP[type] || COLORBLIND_COLOR_STOPS;
    }
    let compiled = _compiledStopsCache.get(stops);
    if (!compiled) {
        const len = stops.length;
        const aquis = new Float64Array(len);
        const rs = new Float64Array(len);
        const gs = new Float64Array(len);
        const bs = new Float64Array(len);
        const invSpans = new Float64Array(len);
        for (let i = 0; i < len; i++) {
            aquis[i] = stops[i].aqi;
            rs[i] = stops[i].r;
            gs[i] = stops[i].g;
            bs[i] = stops[i].b;
            if (i > 0) {
                invSpans[i] = 1 / (stops[i].aqi - stops[i - 1].aqi);
            }
        }
        compiled = { len, aquis, rs, gs, bs, invSpans, firstAqi: aquis[0], lastAqi: aquis[len - 1] };
        _compiledStopsCache.set(stops, compiled);
    }
    return compiled;
}

function getOrBuildClipMaskEntry(polygons, bbox, width, height, useMercator) {
    if (!polygons || !Array.isArray(polygons) || polygons.length === 0 || !bbox || bbox.length !== 4) {
        return null;
    }
    const [minLon, minLat, maxLon, maxLat] = bbox;
    const lonSpan = maxLon - minLon;
    const latSpan = maxLat - minLat;
    if (lonSpan <= 0 || latSpan <= 0) return null;

    const minMercY = useMercator ? latToMercator(minLat) : null;
    const maxMercY = useMercator ? latToMercator(maxLat) : null;
    const mercDiff = useMercator ? maxMercY - minMercY : null;
    const hasValidMerc = useMercator && mercDiff !== null && mercDiff > 0;

    const maskKey = `${minLon},${minLat},${maxLon},${maxLat}|${width}x${height}|${useMercator ? 1 : 0}`;
    let polyCache = _clipMaskCache.get(polygons);
    let entry = polyCache ? polyCache.get(maskKey) : null;

    if (!entry) {
        const projectedRings = [];
        for (let p = 0; p < polygons.length; p++) {
            const ring = polygons[p];
            if (!ring || ring.length < 3) continue;
            const coords = new Float64Array(ring.length * 2);
            for (let i = 0; i < ring.length; i++) {
                coords[i * 2] = ((ring[i][0] - minLon) / lonSpan) * width;
                coords[i * 2 + 1] = hasValidMerc
                    ? ((maxMercY - latToMercator(ring[i][1])) / mercDiff) * height
                    : ((maxLat - ring[i][1]) / latSpan) * height;
            }
            projectedRings.push(coords);
        }

        let maskCanvas = null;
        let pixelMask = null;
        if (typeof document !== 'undefined' && typeof document.createElement === 'function' && projectedRings.length > 0) {
            const offCanvas = document.createElement('canvas');
            offCanvas.width = width;
            offCanvas.height = height;
            const offCtx = offCanvas.getContext ? offCanvas.getContext('2d') : null;
            if (offCtx && typeof offCtx.beginPath === 'function' && typeof offCtx.fill === 'function') {
                offCtx.beginPath();
                for (let r = 0; r < projectedRings.length; r++) {
                    const c = projectedRings[r];
                    offCtx.moveTo(c[0], c[1]);
                    for (let i = 2; i < c.length; i += 2) {
                        offCtx.lineTo(c[i], c[i + 1]);
                    }
                    offCtx.closePath();
                }
                offCtx.fillStyle = '#000000';
                offCtx.fill();
                maskCanvas = offCanvas;

                if (typeof offCtx.getImageData === 'function') {
                    try {
                        const maskImg = offCtx.getImageData(0, 0, width, height);
                        const raw = maskImg && maskImg.data;
                        if (raw && raw.length === width * height * 4) {
                            const totalPx = width * height;
                            const alphaArr = new Uint8Array(totalPx);
                            let nonZero = 0;
                            for (let px = 0; px < totalPx; px++) {
                                if (raw[px * 4 + 3] > 0) {
                                    alphaArr[px] = 1;
                                    nonZero++;
                                }
                            }
                            if (nonZero > 0) {
                                pixelMask = alphaArr;
                            }
                        }
                    } catch {
                    }
                }
            }
        }

        entry = { projectedRings, maskCanvas, pixelMask };
        if (!polyCache) {
            polyCache = new Map();
            _clipMaskCache.set(polygons, polyCache);
        }
        polyCache.set(maskKey, entry);
    }

    return entry;
}

export function renderFieldToBuffer(grid, imgData, width, height, options = {}) {
    const alpha = options.alpha !== undefined ? options.alpha : DEFAULT_ALPHA;
    const onlyPollution = options.onlyPollution === true;
    const pollutionThreshold = options.pollutionThreshold !== undefined ? options.pollutionThreshold : 40;
    const colorBlind = options.colorBlind === true;
    const colorBlindType = options.colorBlindType || 'okabe';
    const pixelMask = options.pixelMask || null;
    const compiled = getCompiledStops({ colorBlind, colorBlindType });
    const { len, aquis, rs, gs, bs, invSpans, firstAqi, lastAqi } = compiled;
    const firstR = rs[0], firstG = gs[0], firstB = bs[0];
    const lastR = rs[len - 1], lastG = gs[len - 1], lastB = bs[len - 1];

    const data = imgData.data;
    const totalPixels = width * height;
    const buf32 = (_isLittleEndian && data instanceof Uint8ClampedArray && data.buffer && (data.byteOffset & 3) === 0 && data.length === totalPixels * 4)
        ? new Uint32Array(data.buffer, data.byteOffset, totalPixels)
        : null;

    const firstPack = ((alpha << 24) | (firstB << 16) | (firstG << 8) | firstR) >>> 0;
    const lastPack = ((alpha << 24) | (lastB << 16) | (lastG << 8) | lastR) >>> 0;

    if (buf32) {
        for (let i = 0; i < totalPixels; i++) {
            if (pixelMask && pixelMask[i] === 0) {
                buf32[i] = 0;
                continue;
            }
            const val = grid[i];
            if (onlyPollution && val <= pollutionThreshold) {
                buf32[i] = 0;
                continue;
            }
            if (val === null || val === undefined || typeof val !== 'number' || Number.isNaN(val)) {
                buf32[i] = 0;
                continue;
            }
            if (!onlyPollution) {
                if (val <= firstAqi) {
                    buf32[i] = firstPack;
                    continue;
                }
                if (val >= lastAqi) {
                    buf32[i] = lastPack;
                    continue;
                }
            }

            let r, g, b;
            if (val <= firstAqi) {
                r = firstR; g = firstG; b = firstB;
            } else if (val >= lastAqi) {
                r = lastR; g = lastG; b = lastB;
            } else {
                for (let s = 1; s < len; s++) {
                    if (s === len - 1 || val <= aquis[s]) {
                        const prevIdx = s - 1;
                        const t = (val - aquis[prevIdx]) * invSpans[s];
                        r = Math.round(rs[prevIdx] + t * (rs[s] - rs[prevIdx]));
                        g = Math.round(gs[prevIdx] + t * (gs[s] - gs[prevIdx]));
                        b = Math.round(bs[prevIdx] + t * (bs[s] - bs[prevIdx]));
                        break;
                    }
                }
            }

            const a = onlyPollution ? Math.round(alpha * Math.min(1, (val - pollutionThreshold) / 6)) : alpha;
            buf32[i] = ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
        }
        return;
    }

    for (let i = 0; i < totalPixels; i++) {
        const idx = i * 4;
        if (pixelMask && pixelMask[i] === 0) {
            data[idx] = 0; data[idx + 1] = 0; data[idx + 2] = 0; data[idx + 3] = 0;
            continue;
        }
        const val = grid[i];

        if (onlyPollution && val <= pollutionThreshold) {
            data[idx] = 0;
            data[idx + 1] = 0;
            data[idx + 2] = 0;
            data[idx + 3] = 0;
            continue;
        }

        if (val === null || val === undefined || typeof val !== 'number' || Number.isNaN(val)) {
            data[idx] = 0;
            data[idx + 1] = 0;
            data[idx + 2] = 0;
            data[idx + 3] = 0;
            continue;
        }

        let r, g, b;
        if (val <= firstAqi) {
            r = firstR; g = firstG; b = firstB;
        } else if (val >= lastAqi) {
            r = lastR; g = lastG; b = lastB;
        } else {
            for (let s = 1; s < len; s++) {
                if (s === len - 1 || val <= aquis[s]) {
                    const prevIdx = s - 1;
                    const t = (val - aquis[prevIdx]) * invSpans[s];
                    r = Math.round(rs[prevIdx] + t * (rs[s] - rs[prevIdx]));
                    g = Math.round(gs[prevIdx] + t * (gs[s] - gs[prevIdx]));
                    b = Math.round(bs[prevIdx] + t * (bs[s] - bs[prevIdx]));
                    break;
                }
            }
        }

        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        if (onlyPollution) {
            const fade = Math.min(1, (val - pollutionThreshold) / 6);
            data[idx + 3] = Math.round(alpha * fade);
        } else {
            data[idx + 3] = alpha;
        }
    }
}



export function createFieldCanvas(width = DEFAULT_CANVAS_WIDTH, height = DEFAULT_CANVAS_HEIGHT) {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        return canvas;
    }
    if (typeof OffscreenCanvas !== 'undefined') {
        return new OffscreenCanvas(width, height);
    }
    return { width, height };
}


export function clipCanvasToPolygons(ctx, polygons, bbox, width, height, options = {}) {
    if (
        !ctx ||
        !polygons ||
        !Array.isArray(polygons) ||
        polygons.length === 0 ||
        !bbox ||
        bbox.length !== 4 ||
        typeof ctx.save !== 'function' ||
        typeof ctx.beginPath !== 'function' ||
        typeof ctx.fill !== 'function' ||
        typeof ctx.restore !== 'function'
    ) {
        return;
    }

    const [minLon, minLat, maxLon, maxLat] = bbox;
    const lonSpan = maxLon - minLon;
    const latSpan = maxLat - minLat;
    if (lonSpan <= 0 || latSpan <= 0) return;

    const useMercator = options?.useMercator !== false;
    const minMercY = useMercator ? latToMercator(minLat) : null;
    const maxMercY = useMercator ? latToMercator(maxLat) : null;
    const mercDiff = useMercator ? maxMercY - minMercY : null;
    const hasValidMerc = useMercator && mercDiff !== null && mercDiff > 0;

    const entry = getOrBuildClipMaskEntry(polygons, bbox, width, height, options?.useMercator !== false);
    if (!entry) return;

    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    if (entry.maskCanvas && typeof ctx.drawImage === 'function') {
        ctx.drawImage(entry.maskCanvas, 0, 0);
    } else {
        ctx.beginPath();
        const rings = entry.projectedRings;
        for (let r = 0; r < rings.length; r++) {
            const c = rings[r];
            ctx.moveTo(c[0], c[1]);
            for (let i = 2; i < c.length; i += 2) {
                ctx.lineTo(c[i], c[i + 1]);
            }
            ctx.closePath();
        }
        ctx.fillStyle = '#000000';
        ctx.fill();
    }
    ctx.restore();
}

export function renderFieldToCanvas(canvas, gridOrPoints, bboxOrOptions = {}, options = {}) {
    let opts = options;
    let bbox = null;

    if (Array.isArray(bboxOrOptions) && bboxOrOptions.length === 4) {
        bbox = bboxOrOptions;
    } else if (typeof bboxOrOptions === 'object' && bboxOrOptions !== null) {
        opts = { ...bboxOrOptions, ...options };
    }

    const width = opts.width || canvas.width || DEFAULT_CANVAS_WIDTH;
    const height = opts.height || canvas.height || DEFAULT_CANVAS_HEIGHT;

    const useMercator = opts.useMercator !== false;
    opts = { ...opts, useMercator };

    const maskEntry = opts.maskPolygons
        ? getOrBuildClipMaskEntry(opts.maskPolygons, bbox || [0, 0, 1, 1], width, height, useMercator)
        : null;
    const pixelMask = maskEntry ? maskEntry.pixelMask : null;

    let grid;
    if (gridOrPoints instanceof Float32Array || (Array.isArray(gridOrPoints) && typeof gridOrPoints[0] === 'number')) {
        grid = gridOrPoints;
    } else if (Array.isArray(gridOrPoints)) {
        if (!bbox && opts.bbox) {
            bbox = opts.bbox;
        }
        grid = interpolateGrid(gridOrPoints, width, height, bbox || [0, 0, 1, 1], pixelMask ? { ...opts, pixelMask } : opts);
    } else {
        grid = new Float32Array(width * height);
    }

    const ctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (ctx) {
        const imgData = ctx.createImageData(width, height);
        renderFieldToBuffer(grid, imgData, width, height, pixelMask ? { ...opts, pixelMask } : opts);
        ctx.putImageData(imgData, 0, 0);

        if (opts.maskPolygons && !pixelMask) {
            clipCanvasToPolygons(ctx, opts.maskPolygons, bbox || [0, 0, 1, 1], width, height, opts);
        }
    }

    return {
        canvas,
        width,
        height,
        grid,
        hasPollution: hasPollutedZones(grid, 40),
        toDataUrl: () => (canvas.toDataURL ? canvas.toDataURL('image/png') : '')
    };
}

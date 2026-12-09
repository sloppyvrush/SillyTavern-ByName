// Адаптер запросов к ИИ для сканера «По имени».
// Поддерживает st_main (generateQuietPrompt), profile (ConnectionManagerRequestService),
// OpenRouter, OpenAI-совместимый API и Google Gemini.

export const API_MODES = [
    ['st_main', 'Основной API SillyTavern'],
    ['profile', 'Профиль подключения таверны'],
    ['openrouter', 'OpenRouter'],
    ['openai', 'Свой адрес (OpenAI-совместимый)'],
    ['gemini', 'Google Gemini (AI Studio)'],
];

const OPENROUTER = 'https://openrouter.ai/api/v1';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';

function cleanKey(key) {
    return String(key ?? '').trim().replace(/^Bearer\s+/i, '').replace(/[^\x21-\x7e]/g, '');
}

function resolveMode(s) {
    return (s && (s.apiMode || s.apiKind)) || 'st_main';
}

/**
 * Удаляет API-ключи и токены из текстов ошибок и логов.
 * @param {string} text
 * @param {string[]} [keys]
 * @returns {string}
 */
export function scrubSecrets(text, keys = []) {
    let t = String(text || '');
    for (const k of keys) {
        const c = cleanKey(k);
        if (c.length >= 6) t = t.split(c).join('•••');
    }
    return t
        .replace(/\b(sk|rk|pk)-[A-Za-z0-9_\-]{8,}/g, '•••')
        .replace(/\bAIza[0-9A-Za-z_\-]{20,}/g, '•••')
        .replace(/\b(Bearer)\s+[A-Za-z0-9._\-]{8,}/gi, '$1 •••')
        .replace(/([?&](key|api_key|apikey|token)=)[^&\s]+/gi, '$1•••');
}

export function baseUrl(s) {
    const mode = resolveMode(s);
    if (mode === 'openrouter') return OPENROUTER;
    if (mode === 'gemini') return GEMINI;
    let url = String(s?.apiEndpoint || '').trim().replace(/\/+$/, '');
    url = url.replace(/\/chat\/completions$/i, '').replace(/\/models$/i, '');
    if (url && !/^https?:\/\//i.test(url)) return '';
    return url;
}

/**
 * Возвращает список незаполненных обязательных полей для выбранного режима API.
 * @param {object} s
 * @returns {string[]}
 */
export function missingFields(s) {
    const mode = resolveMode(s);
    if (mode === 'st_main') return [];
    if (mode === 'profile') return s?.profileId ? [] : ['профиль'];
    const out = [];
    if (mode === 'openai' && !baseUrl(s)) out.push('адрес');
    if (mode !== 'openai' && !cleanKey(s?.apiKey)) out.push('ключ');
    if (!String(s?.apiModel || '').trim()) out.push('модель');
    return out;
}

const rejectedParamsCache = new Map();

export function rejectedParamCacheKey(s, base = '') {
    const mode = resolveMode(s);
    const b = base || (s ? baseUrl(s) : '') || (s && s.profileId) || '';
    const m = (s && s.apiModel) || '';
    return `${mode}|${b}|${m}`;
}

export function clearRejectedParamCache(key = null) {
    if (key === null) rejectedParamsCache.clear();
    else rejectedParamsCache.delete(key);
}

export function rememberRejectedParam(key, param) {
    if (!key || !param) return;
    let set = rejectedParamsCache.get(key);
    if (!set) {
        set = new Set();
        rejectedParamsCache.set(key, set);
    }
    set.add(param);
}

const PARAM_RULES = [
    ['reasoning_effort', /\breasoning[_-]effort\b/i],
    ['thinkingConfig', /\b(?:thinking[_-]?config|thinking[_-]?budget|thinking[_-]?level)\b/i],
    ['top_p', /\btop[_-]?p\b/i],
    ['top_k', /\btop[_-]?k\b/i],
    ['temperature', /\btemperature\b/i],
    ['reasoning', /\breasoning\b(?!\s+tokens?\b)/i],
    ['thinking', /\bthinking\b(?!\s+tokens?\b)/i],
];
const REJECT_HINT_RE = /(deprecat|unsupport|not\s+support|not\s+allowed|not\s+permitted|unrecognized|unknown|extra\s+inputs?|unexpected|invalid|cannot\s+be|must\s+not|not\s+enabled|disabled|forbidden|not\s+valid|устарел|не\s+поддержива|недопустим|неизвестн|лишн)/i;

export function rejectedParamsFromError(errText) {
    const text = String(errText || '');
    if (!text || /^\s*(?:401|402|403|404|408|409|413|429|5\d\d)\b/.test(text)) return [];
    const hasHint = REJECT_HINT_RE.test(text);
    const found = [];
    for (const [name, re] of PARAM_RULES) {
        const m = text.match(re);
        if (!m) continue;
        const idx = m.index ?? 0;
        const before = text.slice(Math.max(0, idx - 2), idx);
        const after = text.slice(idx + m[0].length, idx + m[0].length + 14);
        const quoted = /[`'"]$/.test(before) || /^[`'"]/.test(after);
        const fieldLike = /^\s*(?::|is\b|are\b|parameter\b|field\b|option\b|argument\b)/i.test(after);
        if (hasHint || quoted || fieldLike) found.push(name);
    }
    return found;
}

function resolveParamSet(paramsOrKey) {
    if (!paramsOrKey) return null;
    if (typeof paramsOrKey === 'string') return rejectedParamsCache.get(paramsOrKey) || null;
    return paramsOrKey instanceof Set ? paramsOrKey : new Set(paramsOrKey);
}

function hasRequestParam(body, param) {
    if (!body || typeof body !== 'object') return false;
    const gc = body.generationConfig;
    if (param === 'temperature') return 'temperature' in body || !!(gc && 'temperature' in gc);
    if (param === 'top_p') return 'top_p' in body || !!(gc && ('topP' in gc || 'top_p' in gc));
    if (param === 'top_k') return 'top_k' in body || !!(gc && ('topK' in gc || 'top_k' in gc));
    if (param === 'reasoning') return 'reasoning' in body;
    if (param === 'reasoning_effort') return 'reasoning_effort' in body;
    if (param === 'thinkingConfig') return 'thinkingConfig' in body || !!(gc && 'thinkingConfig' in gc);
    if (param === 'thinking') return 'thinking' in body || 'thinkingConfig' in body || !!(gc && 'thinkingConfig' in gc);
    return param in body;
}

export function stripRejectedParams(body, paramsOrKey) {
    if (!body || typeof body !== 'object') return body;
    const set = resolveParamSet(paramsOrKey);
    if (!set || !set.size) return body;
    const out = { ...body };
    if (out.generationConfig && typeof out.generationConfig === 'object') {
        out.generationConfig = { ...out.generationConfig };
    }
    const gc = out.generationConfig;
    if (set.has('temperature')) { delete out.temperature; if (gc) delete gc.temperature; }
    if (set.has('top_p')) { delete out.top_p; if (gc) { delete gc.topP; delete gc.top_p; } }
    if (set.has('top_k')) { delete out.top_k; if (gc) { delete gc.topK; delete gc.top_k; } }
    if (set.has('reasoning')) delete out.reasoning;
    if (set.has('reasoning_effort')) delete out.reasoning_effort;
    if (set.has('thinking')) { delete out.thinking; delete out.thinkingConfig; if (gc) delete gc.thinkingConfig; }
    if (set.has('thinkingConfig')) { delete out.thinkingConfig; if (gc) delete gc.thinkingConfig; }
    return out;
}

async function readError(res, key = '') {
    let text = '';
    try {
        text = await res.text();
        const j = JSON.parse(text);
        text = (j.error && (j.error.message || j.error)) || j.message || text;
    } catch { /* как есть */ }
    return `${res.status}: ${scrubSecrets(String(text).slice(0, 300), [key])}`;
}

async function postWithParamFallback(url, headers, baseBody, cacheKey, fetchImpl, key, signal) {
    let body = stripRejectedParams(baseBody, cacheKey);
    for (let attempt = 0; attempt < 4; attempt++) {
        const res = await fetchImpl(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
            ...(signal ? { signal } : {}),
        });
        if (res.ok) return res;
        const errText = await readError(res, key);
        if (res.status === 400 && attempt < 3) {
            const params = rejectedParamsFromError(errText).filter(p => hasRequestParam(body, p));
            if (params.length) {
                for (const p of params) rememberRejectedParam(cacheKey, p);
                body = stripRejectedParams(body, params);
                continue;
            }
        }
        throw new Error(errText);
    }
}

/**
 * Возвращает список доступных профилей подключения SillyTavern.
 * @param {object} ctx
 * @returns {Array<{ id: string, name: string }>}
 */
export function listConnectionProfiles(ctx) {
    const svc = ctx?.ConnectionManagerRequestService;
    if (!svc || typeof svc.getSupportedProfiles !== 'function') return [];
    const list = svc.getSupportedProfiles();
    if (!Array.isArray(list)) return [];
    return list
        .filter(p => p && p.id)
        .map(p => ({ id: String(p.id), name: String(p.name || p.id) }));
}

/**
 * Загружает список моделей для openrouter / openai / gemini.
 * @param {object} s
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<string[]>}
 */
export async function fetchModels(s, fetchImpl = fetch) {
    const mode = resolveMode(s);
    if (mode === 'st_main' || mode === 'profile') {
        throw new Error('Для этого режима список моделей берётся из настроек SillyTavern');
    }
    const key = cleanKey(s?.apiKey);
    if (mode === 'gemini') {
        if (!key) throw new Error('сначала укажи ключ Gemini');
        const res = await fetchImpl(`${GEMINI}/models?pageSize=200`, {
            headers: { 'x-goog-api-key': key },
        });
        if (!res.ok) throw new Error(await readError(res, key));
        const data = await res.json();
        return (data.models || [])
            .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
            .map(m => String(m.name).replace(/^models\//, ''))
            .sort();
    }
    const base = baseUrl(s);
    if (!base) throw new Error('сначала укажи адрес API');
    if (mode === 'openrouter' && !key) throw new Error('сначала укажи ключ OpenRouter');
    const res = await fetchImpl(`${base}/models`, {
        headers: key ? { Authorization: `Bearer ${key}` } : {},
    });
    if (!res.ok) throw new Error(await readError(res, key));
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.data || data.models || []);
    return list.map(m => (typeof m === 'string' ? m : m.id || m.name)).filter(Boolean).sort();
}

/**
 * Выполняет запрос на генерацию текста через выбранный режим API.
 * @param {object} s
 * @param {string} system
 * @param {string} user
 * @param {number} [maxTokens]
 * @param {object} [options] - { fetchImpl, ctx, signal }
 * @returns {Promise<string>}
 */
export async function chatRequest(s, system, user, maxTokens = 900, options = {}) {
    const { fetchImpl = fetch, ctx = null, signal = undefined } = options;
    const mode = resolveMode(s);
    const missing = missingFields(s);
    if (missing.length) {
        throw new Error(`В настройках ИИ не заполнено: ${missing.join(', ')}`);
    }

    if (mode === 'st_main') {
        if (!ctx || typeof ctx.generateQuietPrompt !== 'function') {
            throw new Error('Основной генератор SillyTavern (generateQuietPrompt) недоступен');
        }
        const combined = `${system}\n\n${user}`.trim();
        let res;
        try {
            res = await ctx.generateQuietPrompt({
                quietPrompt: combined,
                quietToLoud: false,
                skipWIAN: true,
                responseLength: maxTokens,
            });
        } catch (err) {
            if (err instanceof TypeError) {
                res = await ctx.generateQuietPrompt(combined, false, true);
            } else {
                throw new Error(scrubSecrets(err?.message || String(err), [s?.apiKey]));
            }
        }
        const text = typeof res === 'string' ? res : (res && (res.content ?? res.text)) || '';
        if (!String(text).trim()) throw new Error('Основной API вернул пустой ответ');
        return String(text);
    }

    if (mode === 'profile') {
        const svc = ctx?.ConnectionManagerRequestService;
        if (!svc || typeof svc.sendRequest !== 'function') {
            throw new Error('Сервис профилей подключения (ConnectionManagerRequestService) недоступен');
        }
        const msgs = [
            { role: 'system', content: system },
            { role: 'user', content: user },
        ];
        try {
            const res = await svc.sendRequest(s.profileId, msgs, maxTokens, {
                stream: false,
                extractData: true,
                includePreset: true,
                includeInstruct: true,
                ...(signal ? { signal } : {}),
            });
            const text = typeof res === 'string' ? res : (res && (res.content ?? res.text)) || '';
            if (!String(text).trim()) throw new Error('Профиль подключения вернул пустой ответ');
            return String(text);
        } catch (err) {
            throw new Error(scrubSecrets(err?.message || String(err), [s?.apiKey]));
        }
    }

    const key = cleanKey(s?.apiKey);
    const base = baseUrl(s);
    const cacheKey = rejectedParamCacheKey(s, base);

    if (mode === 'gemini') {
        const body = {
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: user }] }],
            generationConfig: { maxOutputTokens: maxTokens, temperature: 0.2 },
        };
        const res = await postWithParamFallback(
            `${GEMINI}/models/${encodeURIComponent(s.apiModel)}:generateContent`,
            { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body,
            cacheKey,
            fetchImpl,
            key,
            signal,
        );
        const data = await res.json();
        const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
        const text = parts.filter(p => !p.thought).map(p => p.text || '').join('');
        if (!text.trim()) throw new Error('Модель Gemini вернула пустой ответ');
        return text;
    }

    const headers = { 'Content-Type': 'application/json' };
    if (key) headers.Authorization = `Bearer ${key}`;
    if (mode === 'openrouter') {
        headers['HTTP-Referer'] = 'https://github.com/sloppyvrush/SillyTavern-ByName';
        headers['X-Title'] = 'By Name (SillyTavern)';
    }

    const body = {
        model: s.apiModel,
        messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
        ],
        max_tokens: maxTokens,
        temperature: 0.2,
    };
    const res = await postWithParamFallback(
        `${base}/chat/completions`,
        headers,
        body,
        cacheKey,
        fetchImpl,
        key,
        signal,
    );
    const data = await res.json();
    const msg = data.choices && data.choices[0] && (data.choices[0].message || data.choices[0]);
    const raw = msg && (msg.content ?? msg.text);
    const text = Array.isArray(raw) ? raw.map(p => p.text || '').join('') : String(raw ?? '');
    if (!text.trim()) throw new Error('Модель вернула пустой ответ');
    return text;
}

/**
 * Удобная обёртка для запуска ИИ-сканирования из пары { system, user }.
 * @param {object} s
 * @param {{ system: string, user: string }} prompt
 * @param {object} [ctx]
 * @param {object} [options]
 * @returns {Promise<string>}
 */
export async function requestAiScan(s, prompt, ctx = {}, options = {}) {
    const system = String(prompt?.system ?? '');
    const user = String(prompt?.user ?? '');
    const maxTokens = Number(options.maxTokens) || 900;
    return chatRequest(s, system, user, maxTokens, { ...options, ctx });
}

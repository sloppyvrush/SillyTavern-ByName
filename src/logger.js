// Локальный журнал событий и ошибок расширения «По имени».
// Хранится только локально в localStorage браузера, не попадает в промпты
// и автоматически скрывает API-ключи, токены и пароли.

export const STORAGE_KEY = 'pi_debug_log_v1';
export const MAX_ENTRIES = 200;
export const MAX_STORAGE_CHARS = 150000;
const MAX_STR_LEN = 320;

const SECRET_KEY_RE = /(api[_-]?key|token|secret|password|passwd|auth|authorization|cookie|bearer|credential)/i;
const SECRET_VAL_PATTERNS = [
    /Bearer\s+[A-Za-z0-9._\-~+/]+=*/gi,
    /\b(?:sk|rk|pk)-[A-Za-z0-9_\-]{8,}\b/g,
    /\bAIza[0-9A-Za-z_\-]{20,}\b/g,
    /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g,
    /\b(https?:\/\/)([^:@/\s]+):([^@/\s]+)@/gi,
    /([?&](?:api[_-]?key|key|token|secret|auth|access_token)=)([^&#\s]+)/gi,
];

/**
 * Скрывает секретные значения в строке и ограничивает длину.
 * @param {*} value
 * @param {number} [maxLen]
 * @returns {string}
 */
export function redactString(value, maxLen = MAX_STR_LEN) {
    let s = String(value ?? '');
    for (const re of SECRET_VAL_PATTERNS) {
        s = s.replace(re, (m, p1) => {
            if (typeof p1 === 'string' && p1.startsWith('http')) return `${p1}[СКРЫТО]@`;
            if (typeof p1 === 'string' && (p1.startsWith('?') || p1.startsWith('&'))) return `${p1}[СКРЫТО]`;
            return '[СКРЫТО]';
        });
    }
    if (s.length > maxLen) s = `${s.slice(0, maxLen)}…`;
    return s;
}

/**
 * Рекурсивно очищает данные от секретов перед записью в журнал.
 * @param {*} input
 * @param {number} [depth]
 */
export function sanitizeData(input, depth = 0) {
    if (input === null || input === undefined) return input;
    if (depth > 4) return '[…]';
    if (typeof input === 'string') return redactString(input);
    if (typeof input === 'number' || typeof input === 'boolean') return input;
    if (input instanceof Error) {
        return {
            name: redactString(input.name || 'Error', 80),
            message: redactString(input.message || String(input), 300),
            stack: input.stack ? redactString(String(input.stack).split('\n').slice(0, 4).join(' | '), 400) : undefined,
        };
    }
    if (Array.isArray(input)) {
        return input.slice(0, 20).map(item => sanitizeData(item, depth + 1));
    }
    if (typeof input === 'object') {
        const out = {};
        const keys = Object.keys(input).slice(0, 25);
        for (const k of keys) {
            if (SECRET_KEY_RE.test(k)) {
                out[k] = input[k] ? '[СКРЫТО]' : '';
            } else {
                const v = sanitizeData(input[k], depth + 1);
                if (v !== undefined) out[k] = v;
            }
        }
        return out;
    }
    return redactString(String(input));
}

function loadFromStorage() {
    try {
        if (typeof localStorage === 'undefined') return [];
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter(e => e && typeof e === 'object').slice(-MAX_ENTRIES) : [];
    } catch {
        return [];
    }
}

function saveToStorage(list) {
    try {
        if (typeof localStorage === 'undefined') return;
        let arr = list.slice(-MAX_ENTRIES);
        let json = JSON.stringify(arr);
        while (json.length > MAX_STORAGE_CHARS && arr.length > 10) {
            arr = arr.slice(Math.ceil(arr.length * 0.25));
            json = JSON.stringify(arr);
        }
        localStorage.setItem(STORAGE_KEY, json);
    } catch { /* квота или приватный режим */ }
}

let entries = loadFromStorage();

export function logEvent(level, scope, message, details = null) {
    const lvl = level === 'error' || level === 'warn' ? level : 'info';
    const rec = {
        ts: new Date().toISOString(),
        level: lvl,
        scope: redactString(scope || 'app', 40),
        msg: redactString(message || '', 260),
    };
    if (details !== null && details !== undefined) {
        rec.data = sanitizeData(details);
    }
    entries.push(rec);
    if (entries.length > MAX_ENTRIES) entries = entries.slice(-MAX_ENTRIES);
    saveToStorage(entries);
    return rec;
}

export const logInfo = (scope, msg, details = null) => logEvent('info', scope, msg, details);
export const logWarn = (scope, msg, details = null) => logEvent('warn', scope, msg, details);
export const logError = (scope, msg, details = null) => logEvent('error', scope, msg, details);

export function getLogs() {
    return entries.slice();
}

export function getLogStats() {
    let errors = 0;
    let warns = 0;
    for (const e of entries) {
        if (e.level === 'error') errors++;
        else if (e.level === 'warn') warns++;
    }
    return { total: entries.length, errors, warns };
}

export function clearLogs() {
    entries = [];
    saveToStorage(entries);
}

function fmtTime(iso) {
    try {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return String(iso || '');
        const p = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    } catch {
        return String(iso || '');
    }
}

export function formatLogText(meta = {}) {
    const safeMeta = sanitizeData(meta);
    const lines = [
        '=== По имени — Лог действий и ошибок ===',
        `Экспорт: ${fmtTime(new Date().toISOString())}`,
        `Записей: ${entries.length}`,
    ];
    if (safeMeta && typeof safeMeta === 'object' && Object.keys(safeMeta).length) {
        lines.push(`Среда: ${JSON.stringify(safeMeta)}`);
    }
    lines.push('Примечание: лог локальный; API-ключи, токены, пароли и тексты чата скрыты.');
    lines.push('------------------------------------------------------------');
    if (!entries.length) {
        lines.push('(Записей пока нет)');
    } else {
        for (const e of entries) {
            const lvl = String(e.level || 'info').toUpperCase().padEnd(5, ' ');
            const tail = e.data !== undefined ? ` | ${JSON.stringify(e.data)}` : '';
            lines.push(`[${fmtTime(e.ts)}] [${lvl}] [${e.scope}] ${e.msg}${tail}`);
        }
    }
    return lines.join('\n');
}

export function renderLogPreview(limit = 40) {
    const list = entries.slice(-limit).reverse();
    if (!list.length) return [];
    return list.map(e => ({
        time: fmtTime(e.ts).slice(11),
        level: e.level || 'info',
        scope: e.scope || 'app',
        msg: e.msg || '',
        data: e.data !== undefined ? JSON.stringify(e.data) : '',
    }));
}

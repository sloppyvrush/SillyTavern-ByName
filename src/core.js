// Чистая логика расширения «По имени» без зависимостей от DOM и SillyTavern.

export const VALID_THEMES = new Set(['dark', 'light']);

export const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    theme: 'dark',
    fab: true,
    fabPos: null,
    injectDepth: 1,
    injectRole: 0,
    globalCooldown: 1,
    nickCooldown: 3,
    defaultBans: Object.freeze({
        surname: true,
        profession: true,
        petClichés: false,
        appearance: false,
    }),
    defaultRealism: Object.freeze({
        shoesOff: true,
        shoesScope: 'home_and_guests',
    }),
    apiMode: 'st_main',
    profileId: '',
    apiEndpoint: '',
    apiKey: '',
    apiModel: '',
    profiles: Object.freeze({}),
});

export const FREQ_PRESETS = Object.freeze([
    Object.freeze({ id: 'rare', label: 'Редко', weight: 15 }),
    Object.freeze({ id: 'sometimes', label: 'Иногда', weight: 35 }),
    Object.freeze({ id: 'often', label: 'Часто', weight: 65 }),
]);

export const COOLDOWN_PRESETS = Object.freeze({
    soft: Object.freeze({ label: 'Мягкий', nickCooldown: 1, globalCooldown: 0 }),
    normal: Object.freeze({ label: 'Обычный', nickCooldown: 3, globalCooldown: 1 }),
    strict: Object.freeze({ label: 'Строгий', nickCooldown: 5, globalCooldown: 2 }),
});

export const ADDRESS_FORMS = ['auto', 'ty', 'vy'];
export const SHOES_SCOPES = ['home_only', 'home_and_guests'];
export const NICK_SOURCES = ['custom', 'card', 'lorebook', 'persona', 'ai'];
export const API_MODES = ['st_main', 'profile', 'openrouter', 'openai', 'gemini'];

export const DEFAULT_CLICHE_LIST = Object.freeze([
    'детка', 'малышка', 'крошка', 'сладкая', 'куколка', 'девочка', 'красавица', 'солнышко',
]);

export const DEFAULT_APPEARANCE_LIST = Object.freeze([
    'рыжая', 'блондинка', 'брюнетка', 'белобрысая', 'коротышка', 'худышка', 'очкарик', 'мелкая',
]);

const PATRONYMIC_RE = /(?:ович|евич|ич|овна|евна|ична|инична)$/i;
const HONORIFIC_RE = /^(?:mr|mrs|ms|miss|dr|prof|sir|lady|lord|г-н|г-жа|господин|госпожа|доктор|проф)\.?$/i;

// Сортированы от длинных к коротким. Намеренно не обрезаем «-ов/-ев/-ин»,
// чтобы фамилии вроде «Волков»/«Волкова»/«Пушкин»/«Пушкина» не сливались с обычными словами.
const RU_SUFFIXES = [
    'иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими',
    'ая', 'яя', 'ое', 'ее', 'ую', 'юю', 'ие', 'ые',
    'ою', 'ею', 'ом', 'ем', 'ам', 'ям', 'ах', 'ях',
    'ий', 'ый', 'ой', 'ей', 'им', 'ым', 'их', 'ых',
    'ия', 'ья', 'ье', 'ью',
    'а', 'я', 'о', 'е', 'у', 'ю', 'ы', 'и', 'ь', 'й',
];

function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
}

function toInt(v, fallback, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return clamp(Math.round(n), min, max);
}

function cleanStringList(arr, maxItems = 100) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
        const s = String(item ?? '').trim();
        if (!s) continue;
        const key = s.toLowerCase().replace(/ё/g, 'е');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(s);
        if (out.length >= maxItems) break;
    }
    return out;
}

function parseProfessionString(str) {
    return cleanStringList(String(str ?? '').split(/[,;]+/));
}

/**
 * Разбирает строку со списком слов (через запятую, точку с запятой или перенос строки),
 * очищает пробелы и удаляет дубликаты (без учёта регистра и ё/е).
 * @param {string} str
 * @returns {string[]}
 */
export function parseCommaList(str) {
    return cleanStringList(String(str ?? '').split(/[,;\n\r]+/));
}

function normalizeBans(raw, fallback = DEFAULT_SETTINGS.defaultBans) {
    const src = isPlainObject(raw) ? raw : {};
    return {
        surname: src.surname !== undefined ? Boolean(src.surname) : Boolean(fallback.surname),
        profession: src.profession !== undefined ? Boolean(src.profession) : Boolean(fallback.profession),
        petClichés: src.petClichés !== undefined ? Boolean(src.petClichés) : Boolean(fallback.petClichés),
        appearance: src.appearance !== undefined ? Boolean(src.appearance) : Boolean(fallback.appearance),
    };
}

function normalizeRealism(raw, fallback = DEFAULT_SETTINGS.defaultRealism) {
    const src = isPlainObject(raw) ? raw : {};
    const scope = SHOES_SCOPES.includes(src.shoesScope) ? src.shoesScope : fallback.shoesScope;
    return {
        shoesOff: src.shoesOff !== undefined ? Boolean(src.shoesOff) : Boolean(fallback.shoesOff),
        shoesScope: scope,
    };
}

function sanitizeFabPos(raw) {
    if (!isPlainObject(raw)) return null;
    const x = Number(raw.x ?? raw.left);
    const y = Number(raw.y ?? raw.top);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x: Math.round(x), y: Math.round(y) };
}

function makeNickId(text, idx) {
    const slug = String(text || '')
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[^\p{L}\p{N}]+/gu, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 24);
    return `nick_${slug || 'item'}_${idx}`;
}

function normalizeNicknames(arr) {
    if (!Array.isArray(arr)) return [];
    const usedIds = new Set();
    const seenTexts = new Set();
    const out = [];
    for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        if (!isPlainObject(item)) continue;
        const text = String(item.text ?? '').trim();
        if (!text) continue;
        const normText = text.toLowerCase().replace(/ё/g, 'е');
        if (seenTexts.has(normText)) continue;
        seenTexts.add(normText);

        let id = String(item.id ?? '').trim() || makeNickId(text, i);
        while (usedIds.has(id)) id = `${id}_${i}`;
        usedIds.add(id);

        const source = NICK_SOURCES.includes(item.source) ? item.source : 'custom';
        const weight = toInt(item.weight, 35, 0, 100);
        const context = String(item.context ?? '').trim();
        const enabled = item.enabled !== false;
        out.push({ id, text, weight, context, source, enabled });
    }
    return out;
}

function sanitizeLastRoll(raw) {
    if (!isPlainObject(raw)) return null;
    if (raw.mode !== 'name' && raw.mode !== 'nickname') return null;
    return {
        mode: raw.mode,
        chosenId: raw.chosenId ? String(raw.chosenId) : null,
        chosenText: String(raw.chosenText ?? ''),
        chosenContext: String(raw.chosenContext ?? ''),
        weight: toInt(raw.weight, 0, 0, 100),
        reason: String(raw.reason ?? ''),
        chanceAny: Number.isFinite(Number(raw.chanceAny)) ? Number(raw.chanceAny) : 0,
        anyNickAgo: raw.anyNickAgo === null || raw.anyNickAgo === undefined
            ? null
            : toInt(raw.anyNickAgo, 0, 0, 999),
        onCooldownIds: Array.isArray(raw.onCooldownIds) ? raw.onCooldownIds.map(String) : [],
    };
}

/**
 * Преобразует числовой вес (0..100) в идентификатор пресета частоты.
 * @param {number} w
 * @returns {'rare' | 'sometimes' | 'often'}
 */
export function weightToFreqId(w) {
    const n = Number(w);
    if (!Number.isFinite(n)) return 'sometimes';
    if (n < 25) return 'rare';
    if (n >= 50) return 'often';
    return 'sometimes';
}

/**
 * Преобразует идентификатор пресета частоты в вес.
 * @param {string} id
 * @returns {number}
 */
export function freqIdToWeight(id) {
    const found = FREQ_PRESETS.find(p => p.id === id);
    return found ? found.weight : 35;
}

/**
 * Определяет активный пресет анти-повтора по настройкам кулдаунов.
 * @param {object} s
 * @returns {'soft' | 'normal' | 'strict'}
 */
export function cooldownPresetOf(s) {
    const nick = Number(s?.nickCooldown ?? DEFAULT_SETTINGS.nickCooldown);
    const glob = Number(s?.globalCooldown ?? DEFAULT_SETTINGS.globalCooldown);
    if (nick <= 1 && glob <= 0) return 'soft';
    if (nick >= 5 || glob >= 2) return 'strict';
    return 'normal';
}

/**
 * Извлекает имя и фамилию из строки имени персоны (`name1`).
 * @param {string} name1
 * @returns {{ firstName: string, surname: string }}
 */
export function extractFirstAndLastName(name1) {
    const cleaned = String(name1 ?? '')
        .replace(/\s*\([^)]*\)\s*/g, ' ')
        .replace(/\s*\[[^\]]*\]\s*/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned) return { firstName: '', surname: '' };

    // Формат «Фамилия, Имя»
    if (cleaned.includes(',')) {
        const parts = cleaned.split(',').map(s => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
            const firstTokens = parts[1].split(/\s+/).filter(t => !HONORIFIC_RE.test(t));
            return {
                firstName: firstTokens[0] || parts[1],
                surname: parts[0],
            };
        }
    }

    let tokens = cleaned.split(/\s+/).filter(Boolean);
    while (tokens.length > 1 && HONORIFIC_RE.test(tokens[0])) {
        tokens = tokens.slice(1);
    }
    if (tokens.length === 1) {
        return { firstName: tokens[0], surname: '' };
    }
    if (tokens.length === 3 && PATRONYMIC_RE.test(tokens[1])) {
        return { firstName: tokens[0], surname: tokens[2] };
    }
    return {
        firstName: tokens[0],
        surname: tokens[tokens.length - 1],
    };
}

/**
 * Создаёт пустой профиль правил для чата/персоны.
 * @param {string} name1
 */
export function emptyChatProfile(name1 = '') {
    const { firstName, surname } = extractFirstAndLastName(name1);
    return {
        baseName: firstName,
        addressForm: 'auto',
        detectedSurname: surname,
        surnameVariants: [],
        detectedProfessions: [],
        detectedProfession: '',
        professionVariants: [],
        bans: normalizeBans(null, DEFAULT_SETTINGS.defaultBans),
        customBans: [],
        clicheWords: [...DEFAULT_CLICHE_LIST],
        appearanceWords: [...DEFAULT_APPEARANCE_LIST],
        nicknames: [],
        realism: normalizeRealism(null, DEFAULT_SETTINGS.defaultRealism),
        scanVersion: 0,
        lastScanAt: 0,
        lastScanSummary: '',
        lastRoll: null,
    };
}

/**
 * Сливает сохранённый профиль чата с дефолтами и синхронизирует detectedProfessions / detectedProfession.
 * @param {object} raw
 * @param {string} name1
 * @param {object} [defaults]
 */
export function mergeChatProfile(raw, name1 = '', defaults = DEFAULT_SETTINGS) {
    const base = emptyChatProfile(name1);
    const defBans = normalizeBans(defaults?.defaultBans, DEFAULT_SETTINGS.defaultBans);
    const defRealism = normalizeRealism(defaults?.defaultRealism, DEFAULT_SETTINGS.defaultRealism);
    base.bans = defBans;
    base.realism = defRealism;

    if (!isPlainObject(raw)) return base;

    const rawBaseName = typeof raw.baseName === 'string' ? raw.baseName.trim() : '';
    const addressForm = ADDRESS_FORMS.includes(raw.addressForm) ? raw.addressForm : 'auto';
    const detectedSurname = typeof raw.detectedSurname === 'string'
        ? raw.detectedSurname.trim()
        : base.detectedSurname;

    const rawProfsArr = Array.isArray(raw.detectedProfessions) ? cleanStringList(raw.detectedProfessions) : null;
    const rawProfStr = typeof raw.detectedProfession === 'string' ? raw.detectedProfession.trim() : undefined;

    let detectedProfessions = [];
    if (rawProfsArr && rawProfsArr.length) {
        if (rawProfStr !== undefined && rawProfStr !== rawProfsArr.join(', ')) {
            // Если строка detectedProfession была отредактирована вручную, уважаем её (включая очистку)
            detectedProfessions = parseProfessionString(rawProfStr);
        } else {
            detectedProfessions = rawProfsArr;
        }
    } else if (rawProfStr) {
        detectedProfessions = parseProfessionString(rawProfStr);
    }

    const detectedProfession = detectedProfessions.join(', ');

    return {
        baseName: rawBaseName || base.baseName,
        addressForm,
        detectedSurname,
        surnameVariants: cleanStringList(raw.surnameVariants),
        detectedProfessions,
        detectedProfession,
        professionVariants: cleanStringList(raw.professionVariants),
        bans: normalizeBans(raw.bans, defBans),
        customBans: cleanStringList(raw.customBans),
        clicheWords: Array.isArray(raw.clicheWords) ? cleanStringList(raw.clicheWords) : [...DEFAULT_CLICHE_LIST],
        appearanceWords: Array.isArray(raw.appearanceWords) ? cleanStringList(raw.appearanceWords) : [...DEFAULT_APPEARANCE_LIST],
        nicknames: normalizeNicknames(raw.nicknames),
        realism: normalizeRealism(raw.realism, defRealism),
        scanVersion: toInt(raw.scanVersion, 0, 0, 1000),
        lastScanAt: Number.isFinite(Number(raw.lastScanAt)) && Number(raw.lastScanAt) > 0
            ? Math.round(Number(raw.lastScanAt))
            : 0,
        lastScanSummary: typeof raw.lastScanSummary === 'string' ? raw.lastScanSummary.trim() : '',
        lastRoll: sanitizeLastRoll(raw.lastRoll),
    };
}

/**
 * Санитизирует профиль перед сохранением.
 * @param {object} p
 */
export function sanitizeProfile(p) {
    return mergeChatProfile(p, '');
}

/**
 * Сливает глобальные настройки расширения с DEFAULT_SETTINGS.
 * Мигрирует устаревшие темы в 'dark'.
 * @param {object} raw
 */
export function mergeSettings(raw) {
    const src = isPlainObject(raw) ? raw : {};
    const defaultBans = normalizeBans(src.defaultBans, DEFAULT_SETTINGS.defaultBans);
    const defaultRealism = normalizeRealism(src.defaultRealism, DEFAULT_SETTINGS.defaultRealism);

    const profiles = {};
    if (isPlainObject(src.profiles)) {
        for (const [k, v] of Object.entries(src.profiles)) {
            if (!k || !isPlainObject(v)) continue;
            profiles[k] = mergeChatProfile(v, '', { defaultBans, defaultRealism });
        }
    }

    return {
        enabled: src.enabled !== undefined ? Boolean(src.enabled) : DEFAULT_SETTINGS.enabled,
        theme: VALID_THEMES.has(src.theme) ? src.theme : DEFAULT_SETTINGS.theme,
        fab: src.fab !== undefined ? Boolean(src.fab) : DEFAULT_SETTINGS.fab,
        fabPos: sanitizeFabPos(src.fabPos),
        injectDepth: toInt(src.injectDepth, DEFAULT_SETTINGS.injectDepth, 0, 20),
        injectRole: [0, 1, 2].includes(Number(src.injectRole)) ? Number(src.injectRole) : DEFAULT_SETTINGS.injectRole,
        globalCooldown: toInt(src.globalCooldown, DEFAULT_SETTINGS.globalCooldown, 0, 20),
        nickCooldown: toInt(src.nickCooldown, DEFAULT_SETTINGS.nickCooldown, 0, 30),
        defaultBans,
        defaultRealism,
        apiMode: API_MODES.includes(src.apiMode) ? src.apiMode : DEFAULT_SETTINGS.apiMode,
        profileId: typeof src.profileId === 'string' ? src.profileId.trim() : '',
        apiEndpoint: typeof src.apiEndpoint === 'string' ? src.apiEndpoint.trim() : '',
        apiKey: typeof src.apiKey === 'string' ? src.apiKey.trim() : '',
        apiModel: typeof src.apiModel === 'string' ? src.apiModel.trim() : '',
        profiles,
    };
}

/**
 * Мягкий стеммер для русского и английского языков.
 * Обрезает падежные и множественные окончания у слов от 4 букв.
 * @param {string} word
 * @returns {string}
 */
export function stemWord(word) {
    const w = String(word ?? '')
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/['’]s$/i, '')
        .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (w.length < 4) return w;

    // Кириллица: сначала нормализуем беглую гласную в суффиксах -онок/-енок (лисёнок -> лисенк)
    if (/[а-я]/i.test(w)) {
        if (w.length >= 6 && /(?:онок|енок)$/.test(w)) {
            return w.slice(0, -4) + w.slice(-4, -2) + 'к';
        }
        for (const suffix of RU_SUFFIXES) {
            if (w.endsWith(suffix) && w.length - suffix.length >= 3) {
                return w.slice(0, -suffix.length);
            }
        }
        return w;
    }

    // Латиница: притяжательные и множественные формы без повреждения существительных на -er/-or
    if (w.length >= 5 && w.endsWith('ies')) {
        return `${w.slice(0, -3)}i`;
    }
    if (w.length >= 4 && w.endsWith('ie')) {
        return `${w.slice(0, -2)}i`;
    }
    if (w.length >= 4 && w.endsWith('y') && !/[aeiou]y$/.test(w)) {
        return `${w.slice(0, -1)}i`;
    }
    if (w.length >= 5 && /(?:ches|shes|xes|zes|sses)$/.test(w)) {
        return w.slice(0, -2);
    }
    if (w.length >= 4 && w.endsWith('s') && !/(?:ss|us|is)$/.test(w)) {
        return w.slice(0, -1);
    }
    return w;
}

function tokenize(text) {
    const raw = String(text ?? '');
    if (!raw) return [];
    const matches = raw.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)?/gu);
    return matches || [];
}

/**
 * Проверяет упоминание слова или фразы в тексте с учётом границ слов и основ.
 * @param {string} text
 * @param {string} term
 * @returns {boolean}
 */
export function textMentionsTerm(text, term) {
    const termTokens = tokenize(term);
    if (!termTokens.length) return false;
    const textTokens = tokenize(text);
    if (textTokens.length < termTokens.length) return false;

    const termPairs = termTokens.map(t => ({
        norm: t.toLowerCase().replace(/ё/g, 'е').replace(/['’]s$/i, ''),
        stem: stemWord(t),
    }));
    const textPairs = textTokens.map(t => ({
        norm: t.toLowerCase().replace(/ё/g, 'е').replace(/['’]s$/i, ''),
        stem: stemWord(t),
    }));

    const limit = textPairs.length - termPairs.length;
    for (let i = 0; i <= limit; i++) {
        let matched = true;
        for (let j = 0; j < termPairs.length; j++) {
            const a = textPairs[i + j];
            const b = termPairs[j];
            if (a.norm !== b.norm && a.stem !== b.stem) {
                matched = false;
                break;
            }
        }
        if (matched) return true;
    }
    return false;
}

function extractMessageText(msg) {
    if (typeof msg === 'string') return msg;
    if (isPlainObject(msg)) return String(msg.mes ?? msg.text ?? msg.content ?? '');
    return '';
}

/**
 * Определяет недавние упоминания прозвищ в последних ответах бота.
 * @param {Array<string|object>} botMessages - ответы бота от старых к новым
 * @param {Array<object>} nicknames
 * @param {number} nickCooldown
 * @returns {{ byId: Map<string, { lastAgo: number | null, remaining: number }>, anyNickAgo: number | null, history: Array<{ ago: number, id: string, text: string }> }}
 */
export function detectRecentNicknames(botMessages, nicknames, nickCooldown = 3) {
    const list = Array.isArray(nicknames) ? nicknames : [];
    const msgs = Array.isArray(botMessages) ? botMessages : [];
    const cd = Math.max(0, Number(nickCooldown) || 0);

    const byId = new Map();
    for (const n of list) {
        if (!n || !n.id) continue;
        byId.set(n.id, { lastAgo: null, remaining: 0 });
    }

    let anyNickAgo = null;
    const history = [];

    // Идём от самого свежего сообщения бота (ago = 0) вглубь истории
    for (let idx = msgs.length - 1, ago = 0; idx >= 0; idx--, ago++) {
        const text = extractMessageText(msgs[idx]);
        if (!text) continue;
        for (const n of list) {
            if (!n || !n.id || !n.text) continue;
            if (!textMentionsTerm(text, n.text)) continue;

            const entry = byId.get(n.id);
            if (entry && entry.lastAgo === null) {
                entry.lastAgo = ago;
                entry.remaining = Math.max(0, cd - ago);
            }
            if (n.enabled !== false) {
                if (anyNickAgo === null || ago < anyNickAgo) anyNickAgo = ago;
                history.push({ ago, id: n.id, text: n.text });
            }
        }
    }

    return { byId, anyNickAgo, history };
}

/**
 * Выбирает режим обращения на текущий ход (имя или одно из активных прозвищ).
 * @param {object} profile
 * @param {Array<string|object>} botMessages
 * @param {object} settings
 * @param {() => number} [rng]
 */
export function pickNicknameForTurn(profile, botMessages, settings, rng = Math.random) {
    const nicknames = Array.isArray(profile?.nicknames) ? profile.nicknames : [];
    const active = nicknames.filter(n => n && n.enabled !== false && String(n.text ?? '').trim());
    const globalCooldown = Math.max(0, Number(settings?.globalCooldown ?? DEFAULT_SETTINGS.globalCooldown));
    const nickCooldown = Math.max(0, Number(settings?.nickCooldown ?? DEFAULT_SETTINGS.nickCooldown));

    const { byId, anyNickAgo } = detectRecentNicknames(botMessages, nicknames, nickCooldown);
    const onCooldownIds = active
        .filter(n => (byId.get(n.id)?.remaining ?? 0) > 0)
        .map(n => n.id);

    const baseResult = {
        mode: 'name',
        chosenId: null,
        chosenText: '',
        chosenContext: '',
        weight: 0,
        chanceAny: 0,
        anyNickAgo,
        onCooldownIds,
    };

    if (active.length === 0) {
        return { ...baseResult, reason: 'no_active' };
    }
    if (anyNickAgo !== null && anyNickAgo < globalCooldown) {
        return { ...baseResult, reason: 'global_cooldown' };
    }

    const available = active.filter(n => (byId.get(n.id)?.remaining ?? 0) === 0);
    if (available.length === 0) {
        return { ...baseResult, reason: 'nick_cooldown' };
    }

    const probs = available.map(n => clamp(Number(n.weight ?? 35) / 100, 0.01, 1));
    let prodNo = 1;
    for (const p of probs) prodNo *= (1 - p);
    const pAny = 1 - prodNo;

    const roll = rng();
    if (roll >= pAny) {
        return { ...baseResult, chanceAny: pAny, reason: 'roll_name' };
    }

    const sumP = probs.reduce((acc, p) => acc + p, 0);
    // Условная позиция внутри [0, pAny) даёт честный выбор пропорционально p_i за один вызов rng()
    let target = clamp(roll / pAny, 0, 0.999999999) * sumP;
    let picked = available[available.length - 1];
    for (let i = 0; i < available.length; i++) {
        target -= probs[i];
        if (target <= 0) {
            picked = available[i];
            break;
        }
    }

    return {
        mode: 'nickname',
        chosenId: picked.id,
        chosenText: picked.text,
        chosenContext: picked.context || '',
        weight: toInt(picked.weight, 35, 0, 100),
        reason: 'roll_nickname',
        chanceAny: pAny,
        anyNickAgo,
        onCooldownIds,
    };
}

/**
 * Собирает краткий системный блок инструкций на английском только из реально включённых правил.
 * Возвращает пустую строку, если расширение выключено или ничего не задано.
 * @param {object} profile
 * @param {object|null} roll
 * @param {{ name1?: string, name2?: string }} [ctxNames]
 * @param {object} [settings]
 * @returns {string}
 */
export function buildPromptInjection(profile, roll, ctxNames = {}, settings = DEFAULT_SETTINGS) {
    if (settings && settings.enabled === false) return '';
    if (!isPlainObject(profile)) return '';

    const fallbackFirst = extractFirstAndLastName(ctxNames?.name1 || '').firstName;
    const baseName = String(profile.baseName || fallbackFirst || '').trim();
    const target = baseName ? `"${baseName}"` : '{{user}}';
    const bans = isPlainObject(profile.bans) ? profile.bans : {};
    const customBans = cleanStringList(profile.customBans);
    const clicheWords = Array.isArray(profile.clicheWords)
        ? cleanStringList(profile.clicheWords)
        : [...DEFAULT_CLICHE_LIST];
    const appearanceWords = Array.isArray(profile.appearanceWords)
        ? cleanStringList(profile.appearanceWords)
        : [...DEFAULT_APPEARANCE_LIST];
    const nicknames = Array.isArray(profile.nicknames) ? profile.nicknames : [];
    const hasActiveNicks = nicknames.some(n => n && n.enabled !== false && String(n.text ?? '').trim());
    const realism = isPlainObject(profile.realism) ? profile.realism : {};

    const lines = [];
    if (baseName) {
        lines.push(`Address {{user}} by their first name "${baseName}".`);
    }
    if (profile.addressForm === 'ty') {
        lines.push(`Use informal Russian "ты" (not "вы") when speaking to ${target}.`);
    } else if (profile.addressForm === 'vy') {
        lines.push(`Use formal/polite Russian "вы" (not "ты") when speaking to ${target}.`);
    }

    if (bans.surname) {
        const surname = String(profile.detectedSurname || '').trim();
        const detail = surname
            ? ` ("${surname}", or any declined/inflected forms)`
            : ' (or any declined/inflected forms)';
        lines.push(`Do NOT call or address ${target} by their surname${detail}.`);
    }

    if (bans.profession) {
        const profs = Array.isArray(profile.detectedProfessions) && profile.detectedProfessions.length
            ? cleanStringList(profile.detectedProfessions)
            : parseProfessionString(profile.detectedProfession);
        const detail = profs.length
            ? ` ("${profs.join(', ')}", or any declined/inflected forms)`
            : ' (or any declined/inflected forms)';
        lines.push(`Do NOT use their profession or job title as a nickname or form of address${detail}.`);
    }

    if (bans.petClichés && clicheWords.length) {
        lines.push(`Do NOT use patronizing/generic pet-name clichés such as: ${clicheWords.map(w => `"${w}"`).join(', ')}.`);
    }
    if (bans.appearance && appearanceWords.length) {
        lines.push(`Do NOT use appearance-based nicknames or labels such as: ${appearanceWords.map(w => `"${w}"`).join(', ')}.`);
    }
    if (customBans.length) {
        lines.push(`Do NOT use these banned words/nicknames: ${customBans.map(w => `"${w}"`).join(', ')}.`);
    }

    const hasAnyBan = Boolean(
        bans.surname || bans.profession || bans.petClichés || bans.appearance || customBans.length,
    );
    if (roll && roll.mode === 'nickname' && roll.chosenText) {
        const ctxNote = roll.chosenContext ? ` (context: "${roll.chosenContext}")` : '';
        lines.push(`On this turn only, if it fits the tone naturally, you may address ${target} once using the nickname "${roll.chosenText}"${ctxNote}. Do not overuse it.`);
    } else if (hasActiveNicks || hasAnyBan) {
        lines.push(`On this turn, address ${target} strictly by their first name only — do NOT use any nicknames or pet names.`);
    }

    if (realism.shoesOff) {
        if (realism.shoesScope === 'home_only') {
            const ownerHome = baseName ? `"${baseName}"'s` : "{{user}}'s";
            lines.push(`Realism rule: whenever characters enter ${ownerHome} home/apartment from outside, they take off their street shoes in the entryway and do not walk around inside in outdoor footwear.`);
        } else {
            lines.push('Realism rule: whenever characters enter any residential home or apartment (their own or as guests) from outside, they take off their street shoes in the entryway and do not walk around the rooms in outdoor footwear.');
        }
    }

    if (!lines.length) return '';
    const header = baseName
        ? `[Addressing & Roleplay Rules for {{user}} ("${baseName}")]`
        : '[Addressing & Roleplay Rules for {{user}}]';
    return `${header}\n${lines.map(l => `- ${l}`).join('\n')}`;
}

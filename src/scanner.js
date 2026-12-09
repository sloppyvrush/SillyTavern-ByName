// Сканер персоны, карточки персонажа и лорбука (v0.2.0: строгая изоляция персоны и бота).

import { extractFirstAndLastName, mergeChatProfile, sanitizeProfile } from './core.js';

export const CURRENT_SCAN_VERSION = 2;

const SURNAME_LABEL_RE = /(?:^|[\n\r.;,•\-*])\s*(?:фамилия|surname|last\s*name|family\s*name)\s*[:=\-–—]\s*([^\n\r,;()[\]]{2,45})/gim;

const PROF_LABEL_RE = /(?:^|[\n\r.;,•\-*])\s*(?:профессия|работа|должность|специальность|специализация|род\s+занятий|occupation|job|profession|role|career)\s*[:=\-–—]\s*([^\n\r.[\]]{2,200})/gim;
const PROF_EDU_RE = /(?:по\s+образованию|по\s+специальности)\s+(?:[А-ЯЁ][а-яё-]+\s+){0,2}([а-яёА-ЯЁ-]{3,32}(?:\s+[а-яёА-ЯЁ-]{3,24})?)/gi;
const PROF_STUDY_RE = /(?:выучилась|выучился|училась|учился|отучилась|отучился)\s+на\s+([а-яёА-ЯЁ-]{3,32}(?:\s+[а-яёА-ЯЁ-]{3,24})?)/gi;
const PROF_WORK_RU_RE = /(?:работает|трудится|служит)\s+(?:в\s+качестве\s+)?(?:(?:сейчас|давно|недавно|удалённо|удаленно|официально|обычным|обычной|простым|простой|рядовым|рядовой|младшим|старшим|ведущим|главным|начинающим|опытным|бывшим|тайным|личным)\s+)*([а-яёА-ЯЁ-]{3,32}(?:\s+[а-яёА-ЯЁ-]{3,24})?)/gi;
const PROF_EN_PHRASE_RE = /\b(?:works?\s+as|employed\s+as|serves?\s+as)\s+(?:an?|the)\s+([a-zA-Z-]{3,28}(?:\s+[a-zA-Z-]{3,24})?)/gi;

const PERSONA_NICK_LABEL_RE = /(?:^|[\n\r.;,•\-*])\s*(?:прозвищ[еа]|кличк[аи]|обращени[ея]|ласково\s+(?:зов[её]т|называет)|nicknames?|pet\s*names?|terms?\s+of\s+endearment|alias(?:es)?)\s*[:=\-–—]\s*([^\n\r]{2,180})/gim;
const BOT_SELF_NICK_LINE_RE = /(?:^|[\n\r.;•\-*])\s*(?:прозвищ[еа]|кличк[аи]|nicknames?|alias(?:es)?)\s*[:=\-–—]\s*([^\n\r]{2,180})/gim;

const PROF_NOISE = new Set([
    'над', 'во', 'со', 'за', 'под', 'при', 'без', 'для', 'до', 'после', 'через', 'около', 'между',
    'уже', 'давно', 'недавно', 'сейчас', 'потом', 'тогда', 'здесь', 'тут', 'там', 'где', 'куда',
    'как', 'что', 'или', 'либо', 'чтобы', 'пока', 'если', 'хотя', 'вместе', 'рядом', 'очень',
    'дома', 'удаленно', 'удалённо', 'много', 'мало', 'хорошо', 'плохо', 'отлично', 'ужасно',
    'усердно', 'круглосуточно', 'счастливо', 'тихо', 'быстро', 'онлайн', 'официально',
    'обычный', 'обычная', 'простой', 'простая', 'хороший', 'хорошая', 'плохой', 'плохая',
    'добрый', 'добрая', 'милый', 'милая', 'тихий', 'тихая', 'настоящий', 'настоящая',
    'альбинос', 'альбиноска', 'петербуржец', 'петербурженка', 'москвич', 'москвичка',
    'россиянин', 'россиянка', 'сибиряк', 'сибирячка', 'иностранец', 'иностранка',
    'человек', 'личность', 'персона', 'особа', 'натура', 'душа', 'одиночка', 'интроверт', 'экстраверт',
    'девушка', 'парень', 'мужчина', 'женщина', 'девочка', 'мальчик', 'подросток', 'взрослая', 'взрослый',
    'подруга', 'друг', 'жена', 'муж', 'невеста', 'жених', 'сестра', 'брат', 'мать', 'отец', 'дочь', 'сын',
    'сирота', 'вдова', 'вдовец', 'любовница', 'любовник', 'блондинка', 'брюнетка', 'шатенка', 'рыжая',
    'красавица', 'умница', 'пятерки', 'пятёрки', 'тройки', 'бюджет', 'заочно', 'очно',
    'good', 'nice', 'kind', 'real', 'true', 'best', 'only', 'just', 'very', 'person', 'ordinary',
    'human', 'man', 'woman', 'girl', 'boy', 'friend', 'partner', 'stranger', 'guest', 'wife', 'husband',
    'home', 'here', 'there', 'hard', 'alone', 'together', 'remotely', 'online', 'now', 'then',
    'currently', 'job-hunting', 'unemployed', 'graduate', 'university', 'state', 'firm', 'trading',
    'trigger', 'background', 'sign', 'rare', 'jealous', 'native', 'petersburger',
]);

const TRAILING_STOP_WORDS = new Set([
    'уже', 'давно', 'недавно', 'сейчас', 'там', 'тут', 'здесь', 'без', 'для', 'при', 'под', 'над',
    'про', 'что', 'как', 'где', 'пока', 'если', 'хотя', 'чтобы', 'вместе', 'рядом', 'очень', 'много',
    'мало', 'почти', 'всегда', 'иногда', 'редко', 'часто', 'либо', 'или', 'но', 'да', 'же', 'ли',
    'in', 'at', 'on', 'for', 'with', 'without', 'near', 'here', 'there', 'now', 'then', 'very', 'and',
]);

const NICK_NOISE = new Set([
    'по имени', 'на ты', 'на вы', 'по фамилии', 'по отчеству', 'так', 'иначе', 'никак',
    'его', 'её', 'ее', 'тебя', 'вас', 'имя', 'прозвище', 'кличка', 'нежно', 'ласково',
    'грубо', 'строго', 'официально', 'уважительно', 'дружески', 'иногда', 'часто', 'всегда',
    'бандит', 'шатун', 'семёныч', 'семеныч', 'витя', 'персонаж', 'собеседник',
    'by name', 'first name', 'last name', 'nickname', 'pet name', 'affectionately',
    'softly', 'gently', 'sweetly', 'harshly', 'formally', 'casually', 'sometimes',
    'him', 'her', 'them', 'you', 'that', 'this', 'none', 'no', 'yes', 'user', 'char',
]);

function normKey(s) {
    return String(s ?? '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function dedupeStrings(arr) {
    const seen = new Set();
    const out = [];
    for (const raw of arr) {
        const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
        if (!s) continue;
        const k = normKey(s);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(s);
    }
    return out;
}

function addYoVariants(str, list) {
    if (/[ёЁ]/.test(str)) list.push(str.replace(/ё/g, 'е').replace(/Ё/g, 'Е'));
}

function cleanCapturedPhrase(raw) {
    return String(raw ?? '')
        .trim()
        .replace(/^[«"“'([\-–—]+|[»"”')\].,;!?]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Генерирует падежные и родовые варианты фамилии.
 * @param {string} surname
 * @returns {string[]}
 */
export function buildSurnameVariants(surname) {
    const base = String(surname ?? '').trim();
    if (!base) return [];
    const out = [];
    addYoVariants(base, out);

    if (/[а-яё]/i.test(base)) {
        const lower = base.toLowerCase();
        if (/(?:ова|ева|ёва|ина)$/.test(lower) && base.length >= 4) {
            const stem = base.slice(0, -1);
            out.push(stem, `${stem}ой`, `${stem}у`, `${stem}ы`);
        } else if (/(?:ов|ев|ёв|ин)$/.test(lower) && base.length >= 4) {
            out.push(`${base}а`, `${base}у`, `${base}ым`, `${base}е`, `${base}ой`, `${base}ы`);
        } else if (/(?:ская|цкая)$/.test(lower) && base.length >= 5) {
            const stem = base.slice(0, -2);
            out.push(`${stem}ой`, `${stem}ую`, `${stem}ий`, `${stem}ого`);
        } else if (/(?:ский|цкий)$/.test(lower) && base.length >= 5) {
            const stem = base.slice(0, -2);
            out.push(`${stem}ого`, `${stem}ому`, `${stem}им`, `${stem}ая`, `${stem}ой`);
        } else if (/[бвгджзклмнпрстфхцчшщ]$/i.test(lower)) {
            out.push(`${base}а`, `${base}у`, `${base}ом`, `${base}е`);
        }
    } else if (/^[a-zA-Z-]+$/.test(base)) {
        out.push(`${base}'s`);
    }

    const baseKey = normKey(base);
    return dedupeStrings(out).filter(v => normKey(v) !== baseKey);
}

function normalizeRuWordToNom(word, mode = 'inst') {
    const w = String(word ?? '').trim();
    if (!w || w.length < 4) return w;
    const lower = w.toLowerCase();

    if (mode === 'inst') {
        if (/(?:ителем|ателем|ятелем)$/.test(lower)) return `${w.slice(0, -2)}ь`;
        if (/(?:ителём|ателём|ятелём)$/.test(lower)) return `${w.slice(0, -2)}ь`;
        if (/(?:арём|арем)$/.test(lower) && lower.length >= 6) return `${w.slice(0, -2)}ь`;
        if (/(?:ницей|ицей)$/.test(lower)) return `${w.slice(0, -2)}а`;
        if (/(?:исой|ассой|ессой)$/.test(lower)) return `${w.slice(0, -2)}а`;
        if (/(?:истом|атом|ором|ером|ёром|ачом|иком|ником|ологом|авцем)$/.test(lower)) return w.slice(0, -2);
        if (lower.endsWith('ом') && !/(?:дом|гном|хром|атом)$/.test(lower) && lower.length >= 5) {
            return w.slice(0, -2);
        }
        if (lower.endsWith('ем') && lower.length >= 6) return w.slice(0, -2);
        if (/(?:кой|той|ной|рой|лой)$/.test(lower) && lower.length >= 6) return `${w.slice(0, -2)}а`;
        if (lower.endsWith('ой') && lower.length >= 6) return `${w.slice(0, -2)}а`;
        return w;
    }

    // Режим 'acc' для «училась на юриста / врача / переводчицу / медсестру»
    if (/(?:ителя|ателя|ятеля)$/.test(lower)) return `${w.slice(0, -1)}ь`;
    if (/(?:ицу|ницу)$/.test(lower)) return `${w.slice(0, -1)}а`;
    if (/(?:ку|ту|ну|ру|су)$/.test(lower) && lower.length >= 5) return `${w.slice(0, -1)}а`;
    if (/(?:иста|ата|ора|ера|ёра|ача|ика|ника|олога|гера|джера)$/.test(lower)) return w.slice(0, -1);
    if (lower.endsWith('а') && lower.length >= 5 && !/(?:ица|иса|есса|асса|стка|нтка)$/.test(lower)) {
        return w.slice(0, -1);
    }
    return w;
}

function normalizeRuProfessionToNom(raw, mode = 'inst') {
    const words = String(raw ?? '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '';
    if (words.length >= 2 && TRAILING_STOP_WORDS.has(normKey(words[words.length - 1]))) {
        words.pop();
    }
    if (!words.length) return '';

    const lastIdx = words.length - 1;
    if (words.length === 2) {
        const w0 = words[0].toLowerCase();
        if (mode === 'inst' && /(?:им|ым)$/.test(w0) && w0.length >= 5) {
            words[0] = `${words[0].slice(0, -2)}${w0.endsWith('им') ? 'ий' : 'ый'}`;
        } else if (mode === 'inst' && /(?:ой|ей)$/.test(w0) && w0.length >= 5) {
            words[0] = `${words[0].slice(0, -2)}ая`;
        }
    }
    words[lastIdx] = normalizeRuWordToNom(words[lastIdx], mode);
    return words.join(' ').toLowerCase();
}

function buildProfessionVariants(prof) {
    const clean = String(prof ?? '').trim();
    if (!clean) return [];
    const out = [];
    addYoVariants(clean, out);

    if (/[а-яё]/i.test(clean) && !clean.includes(' ')) {
        const lower = clean.toLowerCase();
        if (/[бвгджзклмнпрстфхцчшщ]$/i.test(lower) && clean.length >= 4) {
            out.push(`${clean}а`, `${clean}у`, `${clean}ом`, `${clean}е`, `${clean}ы`);
        } else if (lower.endsWith('а') && clean.length >= 4) {
            const stem = clean.slice(0, -1);
            out.push(`${stem}ы`, `${stem}е`, `${stem}у`, `${stem}ой`);
        } else if (lower.endsWith('ь') && clean.length >= 5) {
            const stem = clean.slice(0, -1);
            out.push(`${stem}я`, `${stem}ю`, `${stem}ем`);
        }
    } else if (/^[a-zA-Z-]+$/.test(clean) && !clean.endsWith('s')) {
        out.push(`${clean}s`);
    }

    const baseKey = normKey(clean);
    return dedupeStrings(out).filter(v => normKey(v) !== baseKey);
}

function isValidProfession(phrase, blockedKeys) {
    if (!phrase || phrase.length < 3 || phrase.length > 42) return false;
    const words = phrase.split(/\s+/);
    if (words.length > 3) return false;
    const key = normKey(phrase);
    if (PROF_NOISE.has(key) || blockedKeys.has(key)) return false;
    if (words.some(w => PROF_NOISE.has(normKey(w)) || blockedKeys.has(normKey(w)))) return false;
    return true;
}

function extractProfessionsFromPersona(text, blockedKeys, professions, variants) {
    if (!text) return;
    let m;

    const addProf = (candidate, rawForm = '') => {
        const clean = cleanCapturedPhrase(candidate);
        if (!isValidProfession(clean, blockedKeys)) return;
        professions.push(clean);
        if (rawForm && normKey(rawForm) !== normKey(clean)) variants.push(rawForm);
        variants.push(...buildProfessionVariants(clean));
    };

    PROF_LABEL_RE.lastIndex = 0;
    while ((m = PROF_LABEL_RE.exec(text)) !== null) {
        const cleanedLine = m[1].replace(/\([^)]*\)/g, ' ');
        const parts = cleanedLine
            .split(/[,/;|]|\s+and\s+|\s+и\s+/i)
            .map(s => cleanCapturedPhrase(s)
                .replace(/^(?:ex-|former\s+|currently\s+|бывш(?:ая|ий)\s+)/i, '')
                .replace(/\s+(?:at|of|in|near)\s+.*$/i, '')
                .trim())
            .filter(Boolean);
        for (const part of parts) {
            const nom = /[а-яё]/i.test(part) ? normalizeRuProfessionToNom(part, 'inst') : part.toLowerCase();
            addProf(nom, part);
        }
    }

    PROF_EDU_RE.lastIndex = 0;
    while ((m = PROF_EDU_RE.exec(text)) !== null) {
        const raw = cleanCapturedPhrase(m[1]);
        const words = raw.split(/\s+/);
        if (words.length === 2 && TRAILING_STOP_WORDS.has(normKey(words[1]))) words.pop();
        const nom = normalizeRuProfessionToNom(words.join(' '), 'inst');
        addProf(nom, raw);
    }

    PROF_STUDY_RE.lastIndex = 0;
    while ((m = PROF_STUDY_RE.exec(text)) !== null) {
        const raw = cleanCapturedPhrase(m[1]);
        const nom = normalizeRuProfessionToNom(raw, 'acc');
        addProf(nom, raw);
    }

    PROF_WORK_RU_RE.lastIndex = 0;
    while ((m = PROF_WORK_RU_RE.exec(text)) !== null) {
        const raw = cleanCapturedPhrase(m[1]);
        const nom = normalizeRuProfessionToNom(raw, 'inst');
        addProf(nom, raw);
    }

    PROF_EN_PHRASE_RE.lastIndex = 0;
    while ((m = PROF_EN_PHRASE_RE.exec(text)) !== null) {
        const raw = cleanCapturedPhrase(m[1]);
        const words = raw.split(/\s+/);
        if (words.length === 2 && TRAILING_STOP_WORDS.has(normKey(words[1]))) words.pop();
        const phrase = words.join(' ').toLowerCase();
        addProf(phrase);
    }
}

function addNickCandidate(rawText, { context = '', weight = 35, source = 'card' }, blockedKeys, outMap) {
    let text = String(rawText ?? '').trim();
    if (!text) return;

    let ctx = String(context ?? '').trim();
    const parenMatch = text.match(/\(([^)]{2,36})\)/);
    if (parenMatch) {
        if (!ctx) ctx = cleanCapturedPhrase(parenMatch[1]);
        text = text.replace(parenMatch[0], ' ');
    }

    text = cleanCapturedPhrase(text)
        .replace(/\{\{(?:user|char)\}\}|<(?:user|char)>/gi, '')
        .trim();

    if (!text || text.length < 2 || text.length > 28) return;
    if (text.split(/\s+/).length > 3) return;
    if (/^\d+$/.test(text)) return;

    const key = normKey(text);
    if (blockedKeys.has(key) || NICK_NOISE.has(key)) return;

    const existing = outMap.get(key);
    if (!existing) {
        outMap.set(key, { text, context: ctx, weight, source });
    } else {
        if (ctx && !existing.context) existing.context = ctx;
        if (weight !== 35 && existing.weight === 35) existing.weight = weight;
    }
}

function detectCueModifier(segmentText) {
    const s = String(segmentText ?? '').toLowerCase();
    if (/\b(?:rarely|seldom)\b|редко|изредка/i.test(s)) {
        return { context: 'редко', weight: 15 };
    }
    if (/\b(?:jokingly|teasing(?:ly)?)\b|в\s+шутку|шутливо|дразня|поддразнивая|иронично/i.test(s)) {
        return { context: 'в шутку', weight: 35 };
    }
    if (/\b(?:once\s+close|when\s+close|affectionately|tenderly)\b|при\s+близости|когда\s+сблизятся|ласково|нежно/i.test(s)) {
        return { context: 'при близости', weight: 35 };
    }
    return null;
}

function parseTargetedNicknameLine(body, source, blockedKeys, outMap) {
    const clauses = String(body ?? '').split(/;/);
    let anyQuoted = false;

    for (const clause of clauses) {
        let activeCtx = '';
        let activeWeight = 35;

        const tokenRe = /[«"“]([^»"”\n\r]{2,36})[»"”]|([^«"”;]+)/g;
        let part;
        while ((part = tokenRe.exec(clause)) !== null) {
            if (part[1]) {
                anyQuoted = true;
                addNickCandidate(part[1], { context: activeCtx, weight: activeWeight, source }, blockedKeys, outMap);
            } else if (part[2]) {
                const cue = detectCueModifier(part[2]);
                if (cue) {
                    activeCtx = cue.context;
                    activeWeight = cue.weight;
                }
            }
        }
    }

    if (!anyQuoted) {
        const cleanBody = String(body ?? '').split(/[.\n\r]/)[0];
        const cue = detectCueModifier(cleanBody);
        const items = cleanBody.split(/[,/|]|\s+(?:или|or)\s+/i);
        for (const item of items) {
            const stripped = item
                .replace(/\b(?:first|once\s+close|when\s+close|rarely|jokingly|teasing|as)\b/gi, '')
                .replace(/(?:сначала|редко|в\s+шутку|при\s+близости|ласково|как)/gi, '')
                .trim();
            addNickCandidate(
                stripped,
                { context: cue?.context || '', weight: cue?.weight ?? 35, source },
                blockedKeys,
                outMap,
            );
        }
    }
}

function buildTargetActorPattern(firstName) {
    const parts = ['\\{\\{user\\}\\}', '<user>'];
    const fn = String(firstName ?? '').trim();
    if (fn && fn.length >= 2) {
        parts.push(`(?<![\\p{L}\\p{N}])${escapeRegExp(fn)}(?![\\p{L}\\p{N}])`);
    }
    return `(?:${parts.join('|')})`;
}

function extractNicknamesFromBotSource(text, source, firstName, blockedKeys, outMap) {
    if (!text) return;
    const actor = buildTargetActorPattern(firstName);
    let m;

    // 1. Строки вида «To {{user}}: ...», «К {{user}}: ...», «Nicknames for {{user}}: ...»
    const targetedLineRe = new RegExp(
        `(?:^|[\\n\\r.;•\\-*])\\s*(?:to|for|к|для|обращени[ея]\\s+к|nicknames?\\s+for|pet\\s*names?\\s+for)\\s+${actor}\\s*[:\\-–—]\\s*([^\\n\\r]{2,260})`,
        'giu',
    );
    while ((m = targetedLineRe.exec(text)) !== null) {
        parseTargetedNicknameLine(m[1], source, blockedKeys, outMap);
    }

    // 2. Явные глагольные конструкции с {{user}} / <user> / firstName
    const ruVerbRe = new RegExp(
        `((?:ласково\\s+|нежно\\s+|в\\s+шутку\\s+|шутливо\\s+|редко\\s+)?)(?:зов[её]т|называет|окликает|обращается\\s+к)\\s+${actor}\\s+(?:как\\s+)?(?:[«"“]([^»"”\\n\\r]{2,32})[»"”]|([а-яёА-ЯЁa-zA-Z-]{3,24}))`,
        'giu',
    );
    while ((m = ruVerbRe.exec(text)) !== null) {
        const cue = detectCueModifier(m[1] || '');
        const candidate = m[2] || m[3] || '';
        addNickCandidate(
            candidate,
            { context: cue?.context || '', weight: cue?.weight ?? 35, source },
            blockedKeys,
            outMap,
        );
    }

    const enVerbRe = new RegExp(
        `((?:affectionately\\s+|jokingly\\s+|teasingly\\s+|rarely\\s+)?)(?:calls?|nicknames?|refers?\\s+to)\\s+${actor}\\s+(?:as\\s+)?(?:[«"“]([^»"”\\n\\r]{2,32})[»"”]|([a-zA-Z-]{3,24}))`,
        'giu',
    );
    while ((m = enVerbRe.exec(text)) !== null) {
        const cue = detectCueModifier(m[1] || '');
        const candidate = m[2] || m[3] || '';
        addNickCandidate(
            candidate,
            { context: cue?.context || '', weight: cue?.weight ?? 35, source },
            blockedKeys,
            outMap,
        );
    }
}

function extractNicknamesFromPersonaSource(text, source, firstName, blockedKeys, outMap) {
    if (!text) return;
    let m;

    PERSONA_NICK_LABEL_RE.lastIndex = 0;
    while ((m = PERSONA_NICK_LABEL_RE.exec(text)) !== null) {
        const listRaw = m[1].split(/[.;\n\r]/)[0];
        const items = listRaw.split(/[,/|]|\s+или\s+|\s+or\s+/i);
        for (const item of items) {
            addNickCandidate(item, { source }, blockedKeys, outMap);
        }
    }

    extractNicknamesFromBotSource(text, source, firstName, blockedKeys, outMap);
}

function collectPersonaBlockedTokens(personaSources, firstName, surname, blockedKeys) {
    const ruToLat = {
        а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
        и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
        с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
        ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
    };
    const translit = s => String(s || '').toLowerCase().split('').map(c => ruToLat[c] ?? c).join('');
    if (firstName) blockedKeys.add(normKey(translit(firstName)));
    if (surname) blockedKeys.add(normKey(translit(surname)));

    const fullNameRe = /(?:^|[\n\r.;•\-*])\s*(?:full\s*name|полное\s*имя)\s*[:=\-–—]\s*([^\n\r]+)/gim;
    for (const item of personaSources) {
        if (!item?.text) continue;
        fullNameRe.lastIndex = 0;
        let m;
        while ((m = fullNameRe.exec(item.text)) !== null) {
            const tokens = m[1].match(/[\p{L}\p{N}-]{2,}/gu) || [];
            for (const tok of tokens) blockedKeys.add(normKey(tok));
        }
    }
}

function collectBotBlockedTokens(name2, botTexts, blockedKeys) {
    const nameTokens = String(name2 ?? '').match(/[\p{L}\p{N}-]{2,}/gu) || [];
    for (const tok of nameTokens) blockedKeys.add(normKey(tok));

    for (const text of botTexts) {
        if (!text) continue;
        BOT_SELF_NICK_LINE_RE.lastIndex = 0;
        let m;
        while ((m = BOT_SELF_NICK_LINE_RE.exec(text)) !== null) {
            // Не блокируем, если на той же строке явно написано "for {{user}}" / "для {{user}}"
            if (/for\s+(?:\{\{user\}\}|<user>)|для\s+(?:\{\{user\}\}|<user>)/i.test(m[0])) continue;
            const tokens = m[1].match(/[\p{L}\p{N}-]{2,}/gu) || [];
            for (const tok of tokens) blockedKeys.add(normKey(tok));
        }
    }
}

function normalizeLoreEntries(loreEntries) {
    if (typeof loreEntries === 'string') return loreEntries.trim() ? [loreEntries] : [];
    if (!Array.isArray(loreEntries)) return [];
    const out = [];
    for (const entry of loreEntries) {
        if (typeof entry === 'string') {
            if (entry.trim()) out.push(entry);
        } else if (entry && typeof entry === 'object') {
            if (entry.disable || entry.disabled || entry.enabled === false) continue;
            const text = String(entry.content ?? entry.entry ?? entry.text ?? '').trim();
            if (text) out.push(text);
        }
    }
    return out;
}

/**
 * Локально сканирует источники: фамилию и профессии берёт строго из персоны,
 * прозвища — из персоны и прицельных строк про {{user}} в карточке/лорбуке бота.
 */
export function scanLocalSources({
    name1 = '',
    name2 = '',
    personaText = '',
    personaLoreEntries = [],
    cardText = '',
    botLoreEntries = [],
    loreEntries = [],
} = {}) {
    const { firstName, surname: nameSurname } = extractFirstAndLastName(name1);
    const persona = String(personaText ?? '');
    const card = String(cardText ?? '');
    const personaLore = normalizeLoreEntries(personaLoreEntries);
    const botLore = [...normalizeLoreEntries(botLoreEntries), ...normalizeLoreEntries(loreEntries)];

    const personaSources = [
        { source: 'persona', text: persona },
        ...personaLore.map(text => ({ source: 'lorebook', text })),
    ];
    const botSources = [
        { source: 'card', text: card },
        ...botLore.map(text => ({ source: 'lorebook', text })),
    ];

    const blockedKeys = new Set();
    if (firstName) blockedKeys.add(normKey(firstName));

    let surname = nameSurname;
    if (!surname) {
        for (const item of personaSources) {
            SURNAME_LABEL_RE.lastIndex = 0;
            const m = SURNAME_LABEL_RE.exec(item.text);
            if (m) {
                const candidate = cleanCapturedPhrase(m[1]).split(/\s+/)[0];
                if (candidate && candidate.length >= 2 && normKey(candidate) !== normKey(firstName)) {
                    surname = candidate;
                    break;
                }
            }
        }
    }

    const surnameVariants = buildSurnameVariants(surname);
    if (surname) blockedKeys.add(normKey(surname));
    for (const sv of surnameVariants) blockedKeys.add(normKey(sv));

    // Исключаем полное имя и транслитерацию самой персоны (например, Eva при Ева Гринёва)
    collectPersonaBlockedTokens(personaSources, firstName, surname, blockedKeys);

    // Профессии ищутся ТОЛЬКО в персоне и лорбуке персоны
    const rawProfessions = [];
    const rawProfVariants = [];
    for (const item of personaSources) {
        extractProfessionsFromPersona(item.text, blockedKeys, rawProfessions, rawProfVariants);
    }
    const professions = dedupeStrings(rawProfessions);
    const profKeys = new Set(professions.map(normKey));
    const professionVariants = dedupeStrings(rawProfVariants).filter(v => !profKeys.has(normKey(v)));

    // Исключаем имя и клички самого бота
    collectBotBlockedTokens(name2, botSources.map(s => s.text), blockedKeys);

    const nickMap = new Map();
    for (const item of personaSources) {
        extractNicknamesFromPersonaSource(item.text, item.source, firstName, blockedKeys, nickMap);
    }
    for (const item of botSources) {
        extractNicknamesFromBotSource(item.text, item.source, firstName, blockedKeys, nickMap);
    }
    const nicknames = Array.from(nickMap.values());

    return {
        firstName,
        surname,
        surnameVariants,
        professions,
        professionVariants,
        nicknames,
        stats: {
            personaChars: persona.length,
            cardChars: card.length,
            personaLoreCount: personaLore.length,
            botLoreCount: botLore.length,
            loreCount: personaLore.length + botLore.length,
            hasSurname: Boolean(surname),
            foundProfessions: professions.length,
            foundNicknames: nicknames.length,
        },
    };
}

function truncateSection(text, maxChars) {
    const s = String(text ?? '').trim();
    if (!s) return '—';
    return s.length <= maxChars ? s : `${s.slice(0, maxChars)}\n…[truncated]`;
}

/**
 * Готовит промпт для ИИ-сканирования на английском с жёстким разделением {{user}} и {{char}}.
 */
export function buildAiScanPrompt({ name1 = '', name2 = '', personaText = '', cardText = '', loreText = '' } = {}) {
    const system = [
        'You are a strict JSON data extractor for SillyTavern roleplay.',
        'Your task is to extract addressing and identity details ONLY for the player character ({{user}}), strictly separating {{user}} from the bot ({{char}}) and any NPCs.',
        'Rules:',
        '1. Preserve the EXACT original language and script (e.g., Russian Cyrillic) of every extracted word. NEVER translate Russian names, surnames, professions, or nicknames into English.',
        '2. Extract "firstName", "surname", and "professions" ONLY for {{user}} from the "PLAYER PERSONA" section. NEVER extract professions, titles, or traits belonging to {{char}} or NPCs.',
        '3. Write professions concisely in their base/nominative form (e.g., "юрист", "офис-менеджер", "lawyer"), excluding appearance traits, cities, or personality adjectives.',
        '4. In the "CHARACTER/BOT CARD & LORE" section, extract ONLY "nicknames" and terms of endearment that {{char}} explicitly uses to address {{user}} (plus any {{user}} nicknames listed in PLAYER PERSONA).',
        '5. NEVER return nicknames, aliases, or professions of the bot ({{char}}) or NPCs. Never include {{user}}\'s first name in "nicknames", and omit phrases longer than 3 words.',
        '6. Respond ONLY with a valid JSON object (no markdown fences, no commentary):',
        '{',
        '  "firstName": "string",',
        '  "surname": "string",',
        '  "surnameVariants": ["string"],',
        '  "professions": ["string"],',
        '  "professionVariants": ["string"],',
        '  "nicknames": [{ "text": "string", "context": "string", "weight": 35 }]',
        '}',
    ].join('\n');

    const user = [
        `{{user}} name: ${String(name1 || 'unspecified').trim()}`,
        `{{char}} name (bot — do NOT extract {{char}}'s professions or nicknames!): ${String(name2 || 'unspecified').trim()}`,
        '',
        '=== PLAYER PERSONA ({{user}}) ===',
        truncateSection(personaText, 3500),
        '',
        '=== CHARACTER/BOT CARD & LORE ({{char}}) ===',
        truncateSection(cardText, 5000),
        '',
        '=== LOREBOOK ===',
        truncateSection(loreText, 4000),
    ].join('\n');

    return { system, user };
}

/**
 * Безопасно разбирает JSON-ответ ИИ (переживает markdown ```json и блоки <think>).
 * @param {string} rawText
 */
export function parseAiScanResult(rawText) {
    let text = String(rawText ?? '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .trim();
    if (!text) {
        throw new Error('ИИ вернул пустой ответ');
    }

    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch) {
        text = fenceMatch[1].trim();
    }

    let parsed = null;
    try {
        parsed = JSON.parse(text);
    } catch {
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        if (start >= 0 && end > start) {
            try {
                parsed = JSON.parse(text.slice(start, end + 1));
            } catch { /* обработаем ниже */ }
        }
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Не удалось разобрать JSON из ответа ИИ');
    }

    const firstName = typeof parsed.firstName === 'string' ? parsed.firstName.trim() : '';
    const surname = typeof parsed.surname === 'string' ? parsed.surname.trim() : '';
    const surnameVariants = dedupeStrings(
        (Array.isArray(parsed.surnameVariants) ? parsed.surnameVariants : []).concat(buildSurnameVariants(surname)),
    ).filter(v => normKey(v) !== normKey(surname));

    const professions = dedupeStrings(Array.isArray(parsed.professions) ? parsed.professions : [])
        .filter(p => !PROF_NOISE.has(normKey(p)));
    const profKeys = new Set(professions.map(normKey));
    const professionVariants = dedupeStrings(
        Array.isArray(parsed.professionVariants) ? parsed.professionVariants : [],
    ).filter(v => !profKeys.has(normKey(v)));

    const blocked = new Set();
    if (firstName) blocked.add(normKey(firstName));
    if (surname) blocked.add(normKey(surname));

    const nickMap = new Map();
    const rawNicks = Array.isArray(parsed.nicknames) ? parsed.nicknames : [];
    for (const item of rawNicks) {
        const nText = typeof item === 'string'
            ? cleanCapturedPhrase(item)
            : cleanCapturedPhrase(item?.text ?? item?.name ?? '');
        const nCtx = typeof item === 'object' && item ? cleanCapturedPhrase(item.context ?? '') : '';
        const nWeight = typeof item === 'object' && item && Number.isFinite(Number(item.weight))
            ? Math.min(100, Math.max(5, Math.round(Number(item.weight))))
            : 35;
        if (!nText || nText.length < 2 || nText.length > 28) continue;
        if (nText.split(/\s+/).length > 3) continue;
        const k = normKey(nText);
        if (blocked.has(k) || NICK_NOISE.has(k)) continue;
        if (!nickMap.has(k)) {
            nickMap.set(k, { text: nText, context: nCtx, weight: nWeight, source: 'ai' });
        }
    }

    return {
        firstName,
        surname,
        surnameVariants,
        professions,
        professionVariants,
        nicknames: Array.from(nickMap.values()),
    };
}

/**
 * Сливает результаты сканирования в профиль.
 * При `resetAuto: true` заменяет авто-прозвища (`source !== 'custom'`) и обновляет
 * `detectedProfessions` / `detectedSurname`, сохраняя `source === 'custom'` и `customBans`.
 * @param {object} profile
 * @param {object} scanResult
 * @param {{ resetAuto?: boolean, replaceAi?: boolean }} [options]
 */
export function mergeScannedIntoProfile(profile, scanResult, { resetAuto = false, replaceAi = false } = {}) {
    const next = mergeChatProfile(profile);
    if (!scanResult || typeof scanResult !== 'object') return next;

    const incomingSurname = typeof scanResult.surname === 'string' ? scanResult.surname.trim() : '';
    if (resetAuto) {
        next.detectedSurname = incomingSurname;
        next.surnameVariants = dedupeStrings(scanResult.surnameVariants || [])
            .filter(v => normKey(v) !== normKey(next.detectedSurname));
    } else if (incomingSurname) {
        if (!next.detectedSurname) next.detectedSurname = incomingSurname;
        next.surnameVariants = dedupeStrings([
            ...(next.surnameVariants || []),
            ...(normKey(incomingSurname) !== normKey(next.detectedSurname) ? [incomingSurname] : []),
            ...(Array.isArray(scanResult.surnameVariants) ? scanResult.surnameVariants : []),
        ]).filter(v => normKey(v) !== normKey(next.detectedSurname));
    }

    const incomingProfs = dedupeStrings(scanResult.professions || []);
    if (resetAuto) {
        next.detectedProfessions = incomingProfs;
        next.detectedProfession = incomingProfs.join(', ');
        const profKeys = new Set(incomingProfs.map(normKey));
        next.professionVariants = dedupeStrings(scanResult.professionVariants || [])
            .filter(v => !profKeys.has(normKey(v)));
    } else if (incomingProfs.length) {
        next.detectedProfessions = dedupeStrings([
            ...(next.detectedProfessions || []),
            ...incomingProfs,
        ]);
        next.detectedProfession = next.detectedProfessions.join(', ');
        const profKeys = new Set(next.detectedProfessions.map(normKey));
        next.professionVariants = dedupeStrings([
            ...(next.professionVariants || []),
            ...(Array.isArray(scanResult.professionVariants) ? scanResult.professionVariants : []),
        ]).filter(v => !profKeys.has(normKey(v)));
    }

    const existingList = Array.isArray(next.nicknames) ? next.nicknames : [];
    const preservedByKey = new Map();
    const kept = [];

    for (const item of existingList) {
        const k = normKey(item.text);
        if (resetAuto && item.source !== 'custom') {
            continue;
        }
        if (replaceAi && item.source === 'ai') {
            preservedByKey.set(k, item);
            continue;
        }
        kept.push(item);
        preservedByKey.set(k, item);
    }

    let addedNicks = 0;
    const incomingNicks = Array.isArray(scanResult.nicknames) ? scanResult.nicknames : [];
    for (const inc of incomingNicks) {
        const text = String(inc?.text ?? '').trim();
        if (!text) continue;
        const k = normKey(text);
        const prev = preservedByKey.get(k);
        if (prev) {
            if (replaceAi && prev.source === 'ai') {
                kept.push({
                    ...prev,
                    context: prev.context || String(inc.context ?? '').trim(),
                });
            } else if (!prev.context && inc?.context) {
                prev.context = String(inc.context).trim();
            }
            continue;
        }
        const weight = Number.isFinite(Number(inc?.weight))
            ? Math.min(100, Math.max(5, Math.round(Number(inc.weight))))
            : 35;
        const newItem = {
            id: `nick_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            text,
            weight,
            context: String(inc?.context ?? '').trim(),
            source: ['custom', 'card', 'lorebook', 'persona', 'ai'].includes(inc?.source) ? inc.source : 'card',
            enabled: true,
        };
        kept.push(newItem);
        preservedByKey.set(k, newItem);
        addedNicks += 1;
    }

    next.nicknames = kept;
    next.scanVersion = CURRENT_SCAN_VERSION;
    next.lastScanAt = Date.now();

    const parts = [];
    if (next.detectedSurname) parts.push(`фамилия: ${next.detectedSurname}`);
    if (next.detectedProfessions.length) parts.push(`профессии: ${next.detectedProfessions.join(', ')}`);
    if (addedNicks > 0) parts.push(`прозвищ: ${addedNicks}`);

    next.lastScanSummary = parts.length
        ? `Найдено (${parts.join(' · ')})`
        : 'Совпадений не найдено';

    return sanitizeProfile(next);
}

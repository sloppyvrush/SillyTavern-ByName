import test from 'node:test';
import assert from 'node:assert/strict';

import {
    DEFAULT_SETTINGS,
    VALID_THEMES,
    FREQ_PRESETS,
    COOLDOWN_PRESETS,
    DEFAULT_CLICHE_LIST,
    DEFAULT_APPEARANCE_LIST,
    parseCommaList,
    weightToFreqId,
    freqIdToWeight,
    cooldownPresetOf,
    mergeSettings,
    extractFirstAndLastName,
    emptyChatProfile,
    mergeChatProfile,
    stemWord,
    textMentionsTerm,
    pickNicknameForTurn,
    buildPromptInjection,
} from '../src/core.js';

import {
    CURRENT_SCAN_VERSION,
    scanLocalSources,
    buildAiScanPrompt,
    parseAiScanResult,
    mergeScannedIntoProfile,
} from '../src/scanner.js';

import {
    MAX_ENTRIES,
    redactString,
    logInfo,
    logWarn,
    logError,
    getLogs,
    getLogStats,
    clearLogs,
    formatLogText,
} from '../src/logger.js';

test('extractFirstAndLastName: русские и английские имена, одно слово, двойные имена', () => {
    assert.deepEqual(extractFirstAndLastName('Ева'), { firstName: 'Ева', surname: '' });
    assert.deepEqual(extractFirstAndLastName('Ева Гринёва'), { firstName: 'Ева', surname: 'Гринёва' });
    assert.deepEqual(extractFirstAndLastName('Ева-Мария Воронцова'), { firstName: 'Ева-Мария', surname: 'Воронцова' });
    assert.deepEqual(extractFirstAndLastName('Анна Мария Смирнова'), { firstName: 'Анна', surname: 'Смирнова' });
    assert.deepEqual(extractFirstAndLastName('Иван Петрович Сидоров'), { firstName: 'Иван', surname: 'Сидоров' });
    assert.deepEqual(extractFirstAndLastName('Гринёва, Ева'), { firstName: 'Ева', surname: 'Гринёва' });

    assert.deepEqual(extractFirstAndLastName('Alice'), { firstName: 'Alice', surname: '' });
    assert.deepEqual(extractFirstAndLastName('Alice Vance'), { firstName: 'Alice', surname: 'Vance' });
    assert.deepEqual(extractFirstAndLastName('Mary-Jane Watson (AU)'), { firstName: 'Mary-Jane', surname: 'Watson' });
    assert.deepEqual(extractFirstAndLastName('Dr. John Henry Doe [90s]'), { firstName: 'John', surname: 'Doe' });
    assert.deepEqual(extractFirstAndLastName(''), { firstName: '', surname: '' });
});

test('stemWord и textMentionsTerm: морфология и границы слов', () => {
    assert.equal(stemWord('юрист'), stemWord('юристом'));
    assert.equal(stemWord('юриста'), stemWord('юристом'));

    assert.equal(stemWord('лисёнок'), stemWord('лисёнка'));
    assert.equal(stemWord('лисёнок'), stemWord('лисёнком'));
    assert.equal(stemWord('лисенок'), stemWord('лисёнка'));

    assert.equal(textMentionsTerm('Ты хороший юрист, Ева.', 'юристом'), true);
    assert.equal(textMentionsTerm('Зачем спорить с юристом?', 'юрист'), true);
    assert.equal(textMentionsTerm('Привет, лисёнок мой!', 'лисёнка'), true);
    assert.equal(textMentionsTerm('Он улыбнулся лисёнку.', 'лисёнок'), true);
    assert.equal(textMentionsTerm('Позвал лисёнком на ужин.', 'лисёнок'), true);

    assert.equal(textMentionsTerm('Кириллица и юриспруденция сложны.', 'юрист'), false);
    assert.equal(textMentionsTerm('Закатное солнце скрылось за лесом.', 'кот'), false);
    assert.equal(textMentionsTerm('Котёл закипел на плите.', 'кот'), false);
    assert.equal(textMentionsTerm('My little fox!', 'foxes'), true);
    assert.equal(textMentionsTerm('The foxhole was dark.', 'fox'), false);
});

test('регрессия Виктор Громов + Ева Гринёва (изоляция персоны и бота, без дублей и мусора)', () => {
    const res = scanLocalSources({
        name1: 'Ева Гринёва',
        name2: 'Виктор Громов',
        personaText: 'Ева Гринёва — альбиноска и петербурженка. По образованию Ева юрист, но сейчас работает обычным офис-менеджером.',
        cardText: [
            '- Name: Виктор Громов (Витя, Семёныч).',
            '- Nickname: «Shatun» («Шатун»; ONLY bandits, behind his back). Also «Semyonych» («Семёныч»).',
            '- Occupation: former criminal authority, now runs an auto repair shop.',
            '- To {{user}}: first jokingly «гражданочка» or «подозреваемая»; once close — «родная», «хорошая моя», «солнце моё», «пташка», rarely «радость моя», «глупая моя», teasing «товарищ начальник».',
        ].join('\n'),
        botLoreEntries: [
            { content: 'Old crew: bandits and former smugglers still remember Shatun.', enabled: true },
            { content: 'Masha works as a hairdresser near the metro.', enabled: true },
            { content: 'Elena Ivanovna is a literature teacher at school.', enabled: true },
        ],
    });

    assert.equal(res.firstName, 'Ева');
    assert.equal(res.surname, 'Гринёва');
    assert.ok(res.professions.includes('юрист'));
    assert.ok(res.professions.includes('офис-менеджер'));
    assert.equal(res.professions.some(p => /бандит|bandit|hairdresser|teacher|альбинос|петербуржен/i.test(p)), false);
    assert.equal(res.professionVariants.some(v => v.toLowerCase().includes('обычным')), false);

    const lowerNicks = res.nicknames.map(n => n.text.toLowerCase());
    assert.equal(new Set(lowerNicks).size, lowerNicks.length, 'Не должно быть дублей прозвищ');

    for (const expected of ['гражданочка', 'подозреваемая', 'родная', 'хорошая моя', 'солнце моё', 'пташка', 'радость моя', 'глупая моя', 'товарищ начальник']) {
        assert.ok(lowerNicks.includes(expected), `Ожидалось прозвище «${expected}»`);
    }
    for (const forbidden of ['шатун', 'shatun', 'семёныч', 'семеныч', 'semyonych', 'витя', 'виктор', 'громов', 'бандит']) {
        assert.equal(lowerNicks.includes(forbidden), false, `Мусорное прозвище не должно попадать: «${forbidden}»`);
    }

    const rarelyNick = res.nicknames.find(n => n.text.toLowerCase() === 'радость моя');
    assert.equal(rarelyNick?.weight, 15);
    assert.equal(rarelyNick?.context, 'редко');

    const resRealEva = scanLocalSources({
        name1: 'Ева Гринёва',
        name2: 'Виктор Громов',
        personaText: [
            'Eva is a native Petersburger. A night ring is a trigger. Kirill is an active background threat.',
            'Any sign that he does is a rare, major story beat. She is a little jealous.',
            '- Full Name: Eva Andreyevna Grineva (Ева Андреевна Гринёва)',
            '- Nickname: Eva; Evochka / Evka to close people',
            '- Occupation: Law graduate of Leningrad State University (her parents\' choice, not hers); ex-secretary at a trading firm; ex-night radio host and photographer; currently job-hunting.',
        ].join('\n'),
        cardText: 'To {{user}}: «гражданочка», «пташка».',
    });

    for (const bad of ['native petersburger', 'trigger', 'active background', 'rare', 'sign', 'little jealous']) {
        assert.equal(resRealEva.professions.includes(bad), false, `Ложная профессия не должна ловиться: «${bad}»`);
    }
    assert.ok(resRealEva.professions.includes('secretary'));
    assert.ok(resRealEva.professions.includes('photographer'));
    assert.equal(resRealEva.nicknames.some(n => n.text.toLowerCase() === 'eva'), false, 'Латинское имя Eva не должно считаться прозвищем');
});

test('FREQ_PRESETS, COOLDOWN_PRESETS и миграция старых тем в dark', () => {
    assert.equal(DEFAULT_SETTINGS.theme, 'dark');
    assert.deepEqual([...VALID_THEMES], ['dark', 'light']);

    assert.deepEqual(FREQ_PRESETS.map(p => p.id), ['rare', 'sometimes', 'often']);
    assert.equal(weightToFreqId(15), 'rare');
    assert.equal(weightToFreqId(35), 'sometimes');
    assert.equal(weightToFreqId(65), 'often');
    assert.equal(freqIdToWeight('rare'), 15);
    assert.equal(freqIdToWeight('sometimes'), 35);
    assert.equal(freqIdToWeight('often'), 65);

    assert.equal(cooldownPresetOf(COOLDOWN_PRESETS.soft), 'soft');
    assert.equal(cooldownPresetOf(COOLDOWN_PRESETS.normal), 'normal');
    assert.equal(cooldownPresetOf(COOLDOWN_PRESETS.strict), 'strict');

    for (const oldTheme of ['diary', 'dossier', 'noir', 'tavern', 'unknown']) {
        assert.equal(mergeSettings({ theme: oldTheme }).theme, 'dark');
    }
    assert.equal(mergeSettings({ theme: 'light' }).theme, 'light');
});

test('DEFAULT_CLICHE_LIST, DEFAULT_APPEARANCE_LIST, parseCommaList и уважение пустого []', () => {
    assert.ok(DEFAULT_CLICHE_LIST.includes('детка'));
    assert.ok(DEFAULT_CLICHE_LIST.includes('малышка'));
    assert.ok(DEFAULT_APPEARANCE_LIST.includes('рыжая'));
    assert.ok(DEFAULT_APPEARANCE_LIST.includes('блондинка'));

    const parsed = parseCommaList('детка, Малышка; крошка\nДеТкА, , ёжик, ежик');
    assert.deepEqual(parsed, ['детка', 'Малышка', 'крошка', 'ёжик']);

    // В новом профиле подставляются копии дефолтов
    const fresh = emptyChatProfile('Ева');
    assert.deepEqual(fresh.clicheWords, [...DEFAULT_CLICHE_LIST]);
    assert.deepEqual(fresh.appearanceWords, [...DEFAULT_APPEARANCE_LIST]);

    // В старом профиле без этих полей подставляются дефолты
    const legacy = mergeChatProfile({ baseName: 'Ева' }, 'Ева');
    assert.deepEqual(legacy.clicheWords, [...DEFAULT_CLICHE_LIST]);
    assert.deepEqual(legacy.appearanceWords, [...DEFAULT_APPEARANCE_LIST]);

    // Если пользователь очистил список в [], mergeChatProfile уважает []
    const cleared = mergeChatProfile({ baseName: 'Ева', clicheWords: [], appearanceWords: ['высокая'] }, 'Ева');
    assert.deepEqual(cleared.clicheWords, []);
    assert.deepEqual(cleared.appearanceWords, ['высокая']);
});

test('buildAiScanPrompt: английские инструкции и сохранение оригинального языка слов', () => {
    const { system, user } = buildAiScanPrompt({
        name1: 'Ева Гринёва',
        name2: 'Виктор Громов',
        personaText: 'Юрист по образованию.',
        cardText: 'To {{user}}: «пташка».',
        loreText: 'Дополнительный лор.',
    });

    assert.match(system, /strict JSON data extractor/i);
    assert.match(system, /Preserve the EXACT original language and script/i);
    assert.match(system, /NEVER translate Russian names/i);
    assert.match(system, /PLAYER PERSONA/);
    assert.match(system, /CHARACTER\/BOT CARD & LORE/);
    assert.match(user, /=== PLAYER PERSONA \(\{\{user\}\}\) ===/);
    assert.match(user, /=== CHARACTER\/BOT CARD & LORE \(\{\{char\}\}\) ===/);
});

test('parseAiScanResult и mergeScannedIntoProfile: scanVersion=2 и resetAuto', () => {
    assert.equal(CURRENT_SCAN_VERSION, 2);

    const cleanJson = JSON.stringify({
        firstName: 'Ева',
        surname: 'Гринёва',
        surnameVariants: ['Гриневой'],
        professions: ['юрист'],
        professionVariants: ['юристом'],
        nicknames: [{ text: 'лисёнок', context: 'наедине', weight: 65 }],
    });

    const parsed1 = parseAiScanResult(cleanJson);
    assert.equal(parsed1.surname, 'Гринёва');
    assert.deepEqual(parsed1.nicknames, [{ text: 'лисёнок', context: 'наедине', weight: 65, source: 'ai' }]);

    const fenced = `<think>анализ</think>\n\`\`\`json\n${cleanJson}\n\`\`\``;
    assert.equal(parseAiScanResult(fenced).firstName, 'Ева');

    assert.throws(() => parseAiScanResult('без json'), /JSON|пустой/i);

    const oldDirtyProfile = mergeChatProfile({
        baseName: 'Ева',
        scanVersion: 0,
        detectedSurname: 'Старая',
        detectedProfession: 'бандит',
        customBans: ['адвокатша'],
        nicknames: [
            { id: 'c1', text: 'лисёнок', weight: 65, context: 'мой контекст', source: 'custom', enabled: true },
            { id: 'old1', text: 'шатун', weight: 35, context: '', source: 'card', enabled: true },
        ],
    }, 'Ева');

    const merged = mergeScannedIntoProfile(oldDirtyProfile, {
        surname: 'Гринёва',
        professions: ['юрист', 'офис-менеджер'],
        nicknames: [
            { text: 'Лисёнок', context: 'чужой контекст', source: 'card' },
            { text: 'пташка', context: 'при близости', weight: 35, source: 'card' },
        ],
    }, { resetAuto: true });

    assert.equal(merged.scanVersion, 2);
    assert.equal(merged.detectedSurname, 'Гринёва');
    assert.deepEqual(merged.detectedProfessions, ['юрист', 'офис-менеджер']);
    assert.deepEqual(merged.customBans, ['адвокатша']);
    assert.deepEqual(merged.nicknames.map(n => n.text.toLowerCase()), ['лисёнок', 'пташка']);
});

test('pickNicknameForTurn: пустой список, cooldowns, вероятность 1 - Π(1-p_i) и веса', () => {
    const emptyRes = pickNicknameForTurn(emptyChatProfile('Ева'), [], DEFAULT_SETTINGS);
    assert.equal(emptyRes.mode, 'name');
    assert.equal(emptyRes.reason, 'no_active');

    const profile = mergeChatProfile({
        baseName: 'Ева',
        nicknames: [
            { id: 'n1', text: 'лисёнок', weight: 20, context: '', source: 'custom', enabled: true },
            { id: 'n2', text: 'солнышко', weight: 50, context: '', source: 'custom', enabled: true },
        ],
    }, 'Ева');

    const gcdRes = pickNicknameForTurn(profile, [{ mes: 'Привет, лисёнок!' }], { globalCooldown: 1, nickCooldown: 3 }, () => 0.01);
    assert.equal(gcdRes.reason, 'global_cooldown');

    const partialCdRes = pickNicknameForTurn(profile, [{ mes: 'Привет, лисёнок!' }], { globalCooldown: 0, nickCooldown: 3 }, () => 0.1);
    assert.equal(partialCdRes.mode, 'nickname');
    assert.equal(partialCdRes.chosenId, 'n2');

    const hitBelow = pickNicknameForTurn(profile, [], { globalCooldown: 0, nickCooldown: 0 }, () => 0.599);
    assert.equal(hitBelow.mode, 'nickname');
    assert.ok(Math.abs(hitBelow.chanceAny - 0.6) < 1e-9);

    const missAbove = pickNicknameForTurn(profile, [], { globalCooldown: 0, nickCooldown: 0 }, () => 0.601);
    assert.equal(missAbove.mode, 'name');
});

test('buildPromptInjection v0.3.0: полностью на английском с русскими терминами и списками клише/внешности', () => {
    const profile = mergeChatProfile({
        baseName: 'Ева',
        addressForm: 'vy',
        detectedSurname: 'Гринёва',
        detectedProfessions: ['юрист', 'офис-менеджер'],
        bans: { surname: true, profession: true, petClichés: true, appearance: true },
        clicheWords: ['детка', 'пупсик'],
        appearanceWords: ['рыжая', 'кудрявая'],
        customBans: ['адвокатша'],
        nicknames: [{ id: 'n1', text: 'лисёнок', weight: 40, context: 'в шутку', source: 'custom', enabled: true }],
        realism: { shoesOff: true, shoesScope: 'home_only' },
    }, 'Ева Гринёва');

    assert.equal(buildPromptInjection(profile, { mode: 'nickname', chosenText: 'лисёнок' }, {}, { enabled: false }), '');

    const withNick = buildPromptInjection(
        profile,
        { mode: 'nickname', chosenText: 'лисёнок', chosenContext: 'в шутку' },
        { name1: 'Ева Гринёва' },
        { enabled: true },
    );

    assert.match(withNick, /^\[Addressing & Roleplay Rules for \{\{user\}\} \("Ева"\)\]/);
    assert.match(withNick, /Address \{\{user\}\} by their first name "Ева"\./);
    assert.match(withNick, /Use formal\/polite Russian "вы" \(not "ты"\) when speaking to "Ева"\./);
    assert.match(withNick, /Do NOT call or address "Ева" by their surname \("Гринёва", or any declined\/inflected forms\)\./);
    assert.match(withNick, /Do NOT use their profession or job title as a nickname or form of address \("юрист, офис-менеджер", or any declined\/inflected forms\)\./);
    assert.match(withNick, /Do NOT use patronizing\/generic pet-name clichés such as: "детка", "пупсик"\./);
    assert.match(withNick, /Do NOT use appearance-based nicknames or labels such as: "рыжая", "кудрявая"\./);
    assert.match(withNick, /Do NOT use these banned words\/nicknames: "адвокатша"\./);
    assert.match(withNick, /On this turn only, if it fits the tone naturally, you may address "Ева" once using the nickname "лисёнок" \(context: "в шутку"\)\./);
    assert.match(withNick, /Realism rule: whenever characters enter "Ева"'s home\/apartment from outside, they take off their street shoes in the entryway/);

    // Не должно быть русских инструкций в тексте промпта (только пользовательские слова в кавычках)
    assert.doesNotMatch(withNick, /Запрет|Правила обращения|Быт \(разуваться/i);

    // Ход без прозвища + На «ты» + пустой список клише (уважает []) + home_and_guests
    const profileTyEmptyCliche = mergeChatProfile({
        ...profile,
        addressForm: 'ty',
        clicheWords: [],
        realism: { shoesOff: true, shoesScope: 'home_and_guests' },
    }, 'Ева Гринёва');

    const withoutNick = buildPromptInjection(profileTyEmptyCliche, { mode: 'name' }, {}, { enabled: true });
    assert.match(withoutNick, /Use informal Russian "ты" \(not "вы"\)/);
    assert.doesNotMatch(withoutNick, /patronizing\/generic pet-name clichés/);
    assert.match(withoutNick, /On this turn, address "Ева" strictly by their first name only/);
    assert.match(withoutNick, /any residential home or apartment \(their own or as guests\)/);

    const noShoes = buildPromptInjection(
        { ...profile, realism: { shoesOff: false, shoesScope: 'home_and_guests' } },
        { mode: 'name' },
        {},
        { enabled: true },
    );
    assert.doesNotMatch(noShoes, /Realism rule|outdoor footwear/i);
});

test('src/logger.js: логирование, getLogStats, formatLogText, маскировка секретов и лимит 200 записей', () => {
    clearLogs();
    assert.deepEqual(getLogStats(), { total: 0, errors: 0, warns: 0 });

    const masked = redactString(
        'Bearer secret_jwt_token_123 sk-1234567890abcdef AIzaSyDummyKeyValue12345678 ghp_1234567890abcdefghij1234 https://user:pass123@example.com/v1?api_key=mykey999&token=tok777',
        1000,
    );
    assert.doesNotMatch(masked, /secret_jwt_token_123|sk-1234567890|AIzaSyDummy|ghp_123456|pass123|mykey999|tok777/);
    assert.match(masked, /\[СКРЫТО\]/);

    logInfo('init', 'Старт расширения', { apiKey: 'sk-supersecret12345', safe: 'ok' });
    logWarn('lore', 'Пропущен пустой лорбук', { url: 'https://api.test/v1?api_key=abc123' });
    logError('ai', 'Ошибка запроса', new Error('Failed with Bearer tok_987654321'));

    const stats = getLogStats();
    assert.deepEqual(stats, { total: 3, errors: 1, warns: 1 });

    const text = formatLogText({ version: '0.3.0', token: 'secret_tok' });
    assert.match(text, /=== По имени — Лог действий и ошибок ===/);
    assert.doesNotMatch(text, /sk-supersecret12345|abc123|tok_987654321|secret_tok/);

    // Лимит MAX_ENTRIES = 200
    clearLogs();
    for (let i = 0; i < MAX_ENTRIES + 25; i++) {
        logInfo('stress', `Запись #${i}`);
    }
    const all = getLogs();
    assert.equal(all.length, MAX_ENTRIES);
    assert.equal(all[0].msg, 'Запись #25');
    assert.equal(all[MAX_ENTRIES - 1].msg, `Запись #${MAX_ENTRIES + 24}`);

    clearLogs();
    assert.deepEqual(getLogStats(), { total: 0, errors: 0, warns: 0 });
});

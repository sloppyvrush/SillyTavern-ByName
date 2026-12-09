// Расширение SillyTavern «По имени» v0.3.0 — обращения, прозвища, быт и лог.

import {
    COOLDOWN_PRESETS,
    DEFAULT_CLICHE_LIST,
    DEFAULT_APPEARANCE_LIST,
    parseCommaList,
    freqIdToWeight,
    mergeSettings,
    emptyChatProfile,
    mergeChatProfile,
    sanitizeProfile,
    detectRecentNicknames,
    pickNicknameForTurn,
    buildPromptInjection,
} from './src/core.js';
import {
    CURRENT_SCAN_VERSION,
    scanLocalSources,
    buildAiScanPrompt,
    parseAiScanResult,
    mergeScannedIntoProfile,
} from './src/scanner.js';
import {
    fetchModels,
    listConnectionProfiles,
    requestAiScan,
    scrubSecrets,
} from './src/api.js';
import {
    logInfo,
    logWarn,
    logError,
    clearLogs,
    formatLogText,
    getLogStats,
    renderLogPreview,
} from './src/logger.js';
import { validTheme } from './src/themes.js';
import { renderFab, renderStSettings, renderPanel } from './src/render.js';

const VERSION = '0.3.0';
const SETTINGS_KEY = 'poImeni';
const META_KEY = 'po_imeni';
const PROMPT_KEY = 'po_imeni';

const UI_CSS = new URL('./ui.css', import.meta.url).href;
const FONTS_CSS = new URL('./fonts/fonts.css', import.meta.url).href;

const ctx = () => SillyTavern.getContext();

let settingsReady = false;
let fallbackProfile = emptyChatProfile('');
let panelOpen = false;
let currentTab = 'address';
let previewOpen = false;
let scanBusy = false;
let aiScanBusy = false;
let scanStage = '';
let apiTestBusy = false;
let apiModels = [];
let toastState = null;
let toastTimer = 0;
let chatSeq = 0;

const drafts = {
    nickText: '',
    nickWeight: 35,
    customBan: '',
};

let personasMod = null;
import('/scripts/personas.js').then(m => { personasMod = m; }).catch(() => {});

let uiHost = null;
let uiShadow = null;
let uiRoot = null;

function ensureHeadFonts() {
    if (document.querySelector('link[data-pi-fonts="1"]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS_CSS;
    link.dataset.piFonts = '1';
    document.head.appendChild(link);
}

function ensureUi() {
    if (uiRoot) return uiRoot;
    ensureHeadFonts();

    uiHost = document.createElement('div');
    uiHost.id = 'pi_host';
    uiHost.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;z-index:3050;';
    document.body.appendChild(uiHost);

    uiShadow = uiHost.attachShadow({ mode: 'open' });

    const fontsLink = document.createElement('link');
    fontsLink.rel = 'stylesheet';
    fontsLink.href = FONTS_CSS;
    uiShadow.appendChild(fontsLink);

    const uiLink = document.createElement('link');
    uiLink.rel = 'stylesheet';
    uiLink.href = UI_CSS;
    uiShadow.appendChild(uiLink);

    uiRoot = document.createElement('div');
    uiShadow.appendChild(uiRoot);

    bindPanelEvents(uiRoot);
    return uiRoot;
}

function hasChat() {
    const c = ctx();
    if (c.groupId) return true;
    const id = c.characterId;
    return id !== undefined && id !== null && id !== '' && !!(c.characters && c.characters[id]);
}

function settings() {
    const c = ctx();
    if (!c.extensionSettings) c.extensionSettings = {};
    if (!settingsReady || !c.extensionSettings[SETTINGS_KEY]) {
        c.extensionSettings[SETTINGS_KEY] = mergeSettings(c.extensionSettings[SETTINGS_KEY]);
        settingsReady = true;
    }
    return c.extensionSettings[SETTINGS_KEY];
}

function saveSettings() {
    ctx().saveSettingsDebounced?.();
}

function getProfile() {
    const c = ctx();
    const s = settings();
    if (!hasChat()) {
        fallbackProfile = mergeChatProfile(fallbackProfile, c.name1 || '', s);
        return fallbackProfile;
    }
    const meta = c.chatMetadata || (c.chatMetadata = {});
    const merged = mergeChatProfile(meta[META_KEY], c.name1 || '', s);
    meta[META_KEY] = merged;
    return merged;
}

function saveProfile(profile) {
    const clean = sanitizeProfile(profile);
    if (!hasChat()) {
        fallbackProfile = clean;
        return clean;
    }
    const c = ctx();
    if (!c.chatMetadata) c.chatMetadata = {};
    c.chatMetadata[META_KEY] = clean;
    c.saveMetadataDebounced?.();
    return clean;
}

function getBotMessages({ excludeReplacingTail = false } = {}) {
    const chat = ctx().chat || [];
    const msgs = chat.filter(m => m && !m.is_system && m.mes);
    if (excludeReplacingTail && msgs.length && !msgs[msgs.length - 1].is_user) {
        msgs.pop();
    }
    return msgs.filter(m => !m.is_user);
}

function personaAvatarUrl() {
    const file = personasMod && personasMod.user_avatar;
    return file ? `/thumbnail?type=persona&file=${encodeURIComponent(file)}` : '';
}

function showToast(text, isError = false) {
    clearTimeout(toastTimer);
    toastState = text ? { text: String(text), isError } : null;
    if (panelOpen) renderPanelNow();
    if (toastState) {
        toastTimer = setTimeout(() => {
            toastState = null;
            if (panelOpen) renderPanelNow();
        }, 4200);
    }
}

function updateInjection(overrideRoll = null) {
    const c = ctx();
    const s = settings();
    const profile = getProfile();
    const roll = overrideRoll !== null ? overrideRoll : profile.lastRoll;
    const text = hasChat()
        ? buildPromptInjection(profile, roll, { name1: c.name1, name2: c.name2 }, s)
        : '';

    const depth = Number.isFinite(Number(s.injectDepth)) ? Number(s.injectDepth) : 1;
    const role = Number(s.injectRole) || 0;
    if (typeof c.setExtensionPrompt === 'function') {
        c.setExtensionPrompt(PROMPT_KEY, text, 1, depth, false, role);
    }
    markFab(Boolean(s.enabled && hasChat() && roll && roll.mode === 'nickname'));
    return text;
}

function renderPanelNow() {
    if (!panelOpen) return;
    const root = ensureUi();
    const prevTab = root.querySelector('.pi-tab.is-active')?.dataset?.piTab || '';
    const prevBodyScroll = prevTab === currentTab ? (root.querySelector('.pi-body')?.scrollTop || 0) : 0;
    const prevNickScroll = prevTab === currentTab ? (root.querySelector('.pi-nick-list')?.scrollTop || 0) : 0;

    const c = ctx();
    const s = settings();
    const profile = getProfile();
    const botMsgs = getBotMessages();
    const cooldowns = detectRecentNicknames(botMsgs, profile.nicknames, s.nickCooldown);
    const activeRoll = profile.lastRoll;
    const promptPreview = buildPromptInjection(profile, activeRoll, { name1: c.name1, name2: c.name2 }, s);

    root.innerHTML = renderPanel({
        theme: validTheme(s.theme),
        tab: currentTab,
        settings: s,
        profile,
        hasChat: hasChat(),
        ctxInfo: {
            name1: c.name1 || '',
            name2: c.name2 || '',
            avatarUrl: personaAvatarUrl(),
        },
        roll: activeRoll,
        cooldowns,
        drafts,
        promptPreview,
        previewOpen,
        toast: toastState,
        scanBusy,
        aiScanBusy,
        scanStage,
        apiTestBusy,
        apiModels,
        connectionProfiles: listConnectionProfiles(c),
        logEntries: renderLogPreview(50),
        logStats: getLogStats(),
    });

    if (prevBodyScroll > 0) {
        const bodyEl = root.querySelector('.pi-body');
        if (bodyEl) bodyEl.scrollTop = prevBodyScroll;
    }
    if (prevNickScroll > 0) {
        const nickEl = root.querySelector('.pi-nick-list');
        if (nickEl) nickEl.scrollTop = prevNickScroll;
    }
}

function openPanel(tab = null) {
    if (tab && ['address', 'life', 'settings', 'log'].includes(tab)) {
        currentTab = tab;
    }
    ensureUi();
    panelOpen = true;
    uiHost.setAttribute('data-pi-open', '1');
    renderPanelNow();
}

function closePanel() {
    panelOpen = false;
    if (uiHost) uiHost.removeAttribute('data-pi-open');
    if (uiRoot) uiRoot.innerHTML = '';
}

function togglePanel() {
    if (panelOpen) closePanel();
    else openPanel();
}

// ---------- Сбор источников и сканеры (строгое разделение персоны и бота) ----------

function normalizeLoreEntries(entries) {
    if (Array.isArray(entries)) return entries;
    if (entries && typeof entries === 'object') return Object.values(entries);
    return [];
}

function extractActiveLoreText(entries) {
    return entries
        .filter(e => e && !e.disable && !e.disabled && e.enabled !== false)
        .map(e => String(e.content ?? e.entry ?? e.text ?? '').trim())
        .filter(Boolean)
        .join('\n\n');
}

async function loadBookEntries(c, name) {
    if (!name || typeof c.loadWorldInfo !== 'function') return [];
    try {
        const data = await c.loadWorldInfo(name);
        return normalizeLoreEntries(data?.entries);
    } catch (err) {
        logWarn('lore', 'Не удалось прочитать лорбук', { book: name, err });
        return [];
    }
}

async function collectSources() {
    const c = ctx();
    const ch = (!c.groupId && c.characterId !== undefined && c.characterId !== null && c.characters)
        ? c.characters[c.characterId]
        : null;
    const d = (ch && ch.data) || {};
    const ext = d.extensions || {};

    const cardParts = [
        d.description !== undefined ? d.description : ch?.description,
        d.personality !== undefined ? d.personality : ch?.personality,
        ext.depth_prompt?.prompt,
    ].map(v => String(v ?? '').trim()).filter(Boolean);

    const personaText = String(c.powerUserSettings?.persona_description || '');
    const personaBook = c.powerUserSettings?.persona_description_lorebook || '';
    const personaLoreEntries = personaBook ? await loadBookEntries(c, personaBook) : [];

    const botBookNames = new Set();
    if (ext.world) botBookNames.add(ext.world);
    if (c.chatMetadata?.world_info) botBookNames.add(c.chatMetadata.world_info);

    if (ch?.avatar) {
        try {
            const wi = await import('/scripts/world-info.js');
            const charKey = String(ch.avatar).replace(/\.[^.]+$/, '');
            const extra = wi.world_info?.charLore?.find(e => e.name === charKey);
            for (const b of extra?.extraBooks || []) {
                if (b) botBookNames.add(b);
            }
        } catch {
            /* доп. лорбуки недоступны */
        }
    }
    if (personaBook) botBookNames.delete(personaBook);

    const botLoreEntries = [];
    for (const name of botBookNames) {
        botLoreEntries.push(...(await loadBookEntries(c, name)));
    }

    return {
        name1: c.name1 || '',
        name2: c.name2 || '',
        personaText,
        personaLoreEntries,
        cardText: cardParts.join('\n\n'),
        botLoreEntries,
    };
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function runLocalScan({ silent = false, resetAuto = true } = {}) {
    if (!hasChat() || scanBusy) return;
    const seq = chatSeq;
    const startedAt = Date.now();
    scanBusy = true;
    scanStage = silent ? '' : 'Читаю персону, карточку и лорбуки…';
    if (panelOpen && !silent) renderPanelNow();

    try {
        const sources = await collectSources();
        if (seq !== chatSeq) return;
        const result = scanLocalSources(sources);
        const updated = mergeScannedIntoProfile(getProfile(), result, { resetAuto });

        if (!silent) {
            const elapsed = Date.now() - startedAt;
            if (elapsed < 400) await sleep(400 - elapsed);
            if (seq !== chatSeq) return;
        }

        saveProfile(updated);
        updateInjection();
        syncStSettings();
        logInfo('scan', 'Быстрый анализ завершён', {
            silent,
            surname: Boolean(updated.detectedSurname),
            professions: updated.detectedProfessions.length,
            nicknames: updated.nicknames.length,
        });
        if (!silent) {
            showToast(updated.lastScanSummary || 'Анализ завершён');
        } else if (panelOpen) {
            renderPanelNow();
        }
    } catch (err) {
        logError('scan', 'Ошибка быстрого анализа', { err });
        if (!silent) showToast(`Ошибка анализа: ${err?.message || err}`, true);
    } finally {
        scanBusy = false;
        scanStage = '';
        if (panelOpen) renderPanelNow();
    }
}

async function runAiScan() {
    if (!hasChat() || aiScanBusy) return;
    const seq = chatSeq;
    const s = settings();
    aiScanBusy = true;
    scanStage = 'Собираю описание персоны и лорбуки…';
    renderPanelNow();

    try {
        const sources = await collectSources();
        if (seq !== chatSeq) return;
        const personaFull = [sources.personaText, extractActiveLoreText(sources.personaLoreEntries)]
            .filter(Boolean)
            .join('\n\n');
        const prompt = buildAiScanPrompt({
            name1: sources.name1,
            name2: sources.name2,
            personaText: personaFull,
            cardText: sources.cardText,
            loreText: extractActiveLoreText(sources.botLoreEntries),
        });

        scanStage = 'Отправляю запрос модели (ИИ)…';
        renderPanelNow();

        const raw = await requestAiScan(s, prompt, ctx());
        if (seq !== chatSeq) return;

        scanStage = 'Разбираю найденные обращения…';
        renderPanelNow();

        const parsed = parseAiScanResult(raw);
        const updated = mergeScannedIntoProfile(getProfile(), parsed, { replaceAi: true });
        saveProfile(updated);
        updateInjection();
        syncStSettings();
        logInfo('ai', 'ИИ-анализ завершён', {
            mode: s.apiMode,
            summary: updated.lastScanSummary,
            nicknames: updated.nicknames.length,
        });
        showToast(updated.lastScanSummary || 'ИИ-анализ завершён');
    } catch (err) {
        const msg = scrubSecrets(err?.message || String(err), [s.apiKey]);
        logError('ai', 'Ошибка ИИ-анализа', { mode: s.apiMode, err: msg });
        showToast(`Ошибка ИИ-анализа: ${msg}`, true);
    } finally {
        aiScanBusy = false;
        scanStage = '';
        if (panelOpen) renderPanelNow();
    }
}

async function runApiTest() {
    if (apiTestBusy) return;
    const s = settings();
    apiTestBusy = true;
    renderPanelNow();
    try {
        const reply = await requestAiScan(
            s,
            {
                system: 'Reply with one word: OK',
                user: 'Connection check.',
            },
            ctx(),
            { maxTokens: 32 },
        );
        logInfo('api', 'Проверка подключения успешна', { mode: s.apiMode });
        showToast(`Подключение работает (${String(reply).trim().slice(0, 40)})`);
    } catch (err) {
        const msg = scrubSecrets(err?.message || String(err), [s.apiKey]);
        logWarn('api', 'Проверка подключения не прошла', { mode: s.apiMode, err: msg });
        showToast(`Проверка не прошла: ${msg}`, true);
    } finally {
        apiTestBusy = false;
        if (panelOpen) renderPanelNow();
    }
}

async function loadApiModels() {
    const s = settings();
    try {
        apiModels = await fetchModels(s);
        logInfo('api', 'Список моделей загружен', { mode: s.apiMode, count: apiModels.length });
        showToast(`Загружено моделей: ${apiModels.length}`);
    } catch (err) {
        const msg = scrubSecrets(err?.message || String(err), [s.apiKey]);
        logWarn('api', 'Не удалось загрузить модели', { mode: s.apiMode, err: msg });
        showToast(`Не удалось загрузить модели: ${msg}`, true);
    }
    if (panelOpen) renderPanelNow();
}

function rerollTurn({ silent = false } = {}) {
    if (!hasChat()) return null;
    const s = settings();
    const profile = getProfile();
    const roll = pickNicknameForTurn(profile, getBotMessages(), s);
    profile.lastRoll = roll;
    saveProfile(profile);
    updateInjection(roll);
    syncStSettings();
    logInfo('roll', 'Переброс обращения', { mode: roll.mode, reason: roll.reason, chosenText: roll.chosenText || '' });

    if (!silent) {
        const msg = roll.mode === 'nickname'
            ? `Выпало прозвище: «${roll.chosenText}»`
            : 'На этот ход: строго по имени';
        showToast(msg);
    } else if (panelOpen) {
        renderPanelNow();
    }
    return roll;
}

// ---------- Обработчики панели (Shadow DOM) ----------

function addCustomBan() {
    const val = String(drafts.customBan || '').trim();
    if (!val) return;
    const profile = getProfile();
    const list = Array.isArray(profile.customBans) ? profile.customBans : [];
    list.push(val);
    profile.customBans = list;
    drafts.customBan = '';
    saveProfile(profile);
    updateInjection();
    renderPanelNow();
}

function removeCustomBan(val) {
    const profile = getProfile();
    const list = Array.isArray(profile.customBans) ? profile.customBans : [];
    profile.customBans = list.filter(item => item !== val);
    saveProfile(profile);
    updateInjection();
    renderPanelNow();
}

function addCustomNickname() {
    const text = String(drafts.nickText || '').trim();
    if (!text) {
        showToast('Введи текст прозвища', true);
        return;
    }
    const profile = getProfile();
    const list = Array.isArray(profile.nicknames) ? profile.nicknames : [];
    list.push({
        id: `nick_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        text,
        context: '',
        weight: Math.min(100, Math.max(0, Number(drafts.nickWeight) || 35)),
        source: 'custom',
        enabled: true,
    });
    profile.nicknames = list;
    drafts.nickText = '';
    saveProfile(profile);
    updateInjection();
    syncStSettings();
    renderPanelNow();
}

function downloadLogFile() {
    try {
        const s = settings();
        const text = formatLogText({
            version: VERSION,
            theme: s.theme,
            apiMode: s.apiMode,
            hasChat: hasChat(),
        });
        const date = new Date().toISOString().slice(0, 10);
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `po-imeni-log-${date}.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        logInfo('log', 'Лог скачан в файл');
        showToast('Лог скачан');
    } catch (err) {
        logError('log', 'Ошибка скачивания лога', { err });
        showToast('Не удалось скачать лог', true);
    }
}

function handleAction(action, el) {
    const s = settings();
    const profile = getProfile();

    switch (action) {
        case 'close':
            closePanel();
            return;
        case 'toggle-theme': {
            s.theme = validTheme(s.theme) === 'dark' ? 'light' : 'dark';
            saveSettings();
            refreshFabTheme();
            renderPanelNow();
            return;
        }
        case 'set-theme': {
            s.theme = validTheme(el.dataset.piTheme);
            saveSettings();
            refreshFabTheme();
            renderPanelNow();
            return;
        }
        case 'reroll':
            rerollTurn();
            return;
        case 'scan-local':
            runLocalScan({ silent: false, resetAuto: true });
            return;
        case 'scan-ai':
            runAiScan();
            return;
        case 'add-nick':
            addCustomNickname();
            return;
        case 'set-draft-freq': {
            drafts.nickWeight = freqIdToWeight(el.dataset.piFreq);
            renderPanelNow();
            return;
        }
        case 'del-nick': {
            const id = el.dataset.piNickId;
            profile.nicknames = (profile.nicknames || []).filter(n => n.id !== id);
            if (profile.lastRoll && profile.lastRoll.chosenId === id) {
                profile.lastRoll = null;
            }
            saveProfile(profile);
            updateInjection();
            syncStSettings();
            renderPanelNow();
            return;
        }
        case 'add-custom-ban':
            addCustomBan();
            return;
        case 'del-custom-ban':
            removeCustomBan(el.dataset.piVal);
            return;
        case 'reset-cliches': {
            profile.clicheWords = [...DEFAULT_CLICHE_LIST];
            saveProfile(profile);
            updateInjection();
            showToast('Стандартный список клише восстановлен');
            return;
        }
        case 'reset-appearance': {
            profile.appearanceWords = [...DEFAULT_APPEARANCE_LIST];
            saveProfile(profile);
            updateInjection();
            showToast('Стандартный список внешности восстановлен');
            return;
        }
        case 'fetch-models':
            loadApiModels();
            return;
        case 'test-api':
            runApiTest();
            return;
        case 'copy-preview': {
            const c = ctx();
            const text = buildPromptInjection(profile, profile.lastRoll, { name1: c.name1, name2: c.name2 }, s);
            if (!text) return;
            navigator.clipboard?.writeText(text)
                .then(() => showToast('Промпт скопирован в буфер'))
                .catch(() => showToast('Не удалось скопировать промпт', true));
            return;
        }
        case 'download-log':
            downloadLogFile();
            return;
        case 'copy-log': {
            const text = formatLogText({ version: VERSION, theme: s.theme, apiMode: s.apiMode });
            navigator.clipboard?.writeText(text)
                .then(() => showToast('Лог скопирован в буфер'))
                .catch(() => showToast('Не удалось скопировать лог', true));
            return;
        }
        case 'clear-log':
            clearLogs();
            showToast('Лог очищен');
            return;
        default:
            return;
    }
}

function bindPanelEvents(root) {
    root.addEventListener('click', e => {
        const target = e.target;
        if (target.dataset && target.dataset.piBackdrop === '1') {
            closePanel();
            return;
        }

        const tabBtn = target.closest('[data-pi-tab]');
        if (tabBtn) {
            currentTab = tabBtn.dataset.piTab;
            renderPanelNow();
            return;
        }

        const addrBtn = target.closest('[data-pi-address]');
        if (addrBtn) {
            const profile = getProfile();
            profile.addressForm = addrBtn.dataset.piAddress;
            saveProfile(profile);
            updateInjection();
            renderPanelNow();
            return;
        }

        const freqBtn = target.closest('[data-pi-nick-freq]');
        if (freqBtn) {
            const id = freqBtn.dataset.piNickFreq;
            const profile = getProfile();
            const item = (profile.nicknames || []).find(n => n.id === id);
            if (item) {
                item.weight = freqIdToWeight(freqBtn.dataset.piFreq);
                saveProfile(profile);
                updateInjection();
                renderPanelNow();
            }
            return;
        }

        const cdBtn = target.closest('[data-pi-cooldown]');
        if (cdBtn) {
            const preset = COOLDOWN_PRESETS[cdBtn.dataset.piCooldown];
            if (preset) {
                const s = settings();
                s.nickCooldown = preset.nickCooldown;
                s.globalCooldown = preset.globalCooldown;
                saveSettings();
                updateInjection();
                renderPanelNow();
            }
            return;
        }

        const scopeBtn = target.closest('[data-pi-shoes-scope]');
        if (scopeBtn) {
            const profile = getProfile();
            profile.realism.shoesScope = scopeBtn.dataset.piShoesScope;
            saveProfile(profile);
            updateInjection();
            renderPanelNow();
            return;
        }

        const actBtn = target.closest('[data-pi-action]');
        if (actBtn) {
            handleAction(actBtn.dataset.piAction, actBtn);
        }
    });

    root.addEventListener('input', e => {
        const el = e.target;

        if (el.dataset.piDraft !== undefined) {
            drafts[el.dataset.piDraft] = el.value;
            return;
        }

        if (el.dataset.piProfile !== undefined) {
            const profile = getProfile();
            profile[el.dataset.piProfile] = el.value;
        }
    });

    root.addEventListener('change', e => {
        const el = e.target;
        const s = settings();
        const profile = getProfile();

        if (el.dataset.piInput === 'cliche-words') {
            profile.clicheWords = parseCommaList(el.value);
            saveProfile(profile);
            updateInjection();
            renderPanelNow();
            return;
        }

        if (el.dataset.piInput === 'appearance-words') {
            profile.appearanceWords = parseCommaList(el.value);
            saveProfile(profile);
            updateInjection();
            renderPanelNow();
            return;
        }

        if (el.dataset.piNickToggle !== undefined) {
            const id = el.dataset.piNickToggle;
            const item = (profile.nicknames || []).find(n => n.id === id);
            if (item) item.enabled = el.checked;
            if (!el.checked && profile.lastRoll && profile.lastRoll.chosenId === id) {
                profile.lastRoll = null;
            }
            saveProfile(profile);
            updateInjection();
            syncStSettings();
            renderPanelNow();
            return;
        }

        if (el.dataset.piBan !== undefined) {
            profile.bans[el.dataset.piBan] = el.checked;
            saveProfile(profile);
            updateInjection();
            renderPanelNow();
            return;
        }

        if (el.dataset.piRealism === 'shoesOff') {
            profile.realism.shoesOff = el.checked;
            saveProfile(profile);
            updateInjection();
            renderPanelNow();
            return;
        }

        if (el.dataset.piProfile !== undefined) {
            profile[el.dataset.piProfile] = el.value;
            const synced = mergeChatProfile(profile, ctx().name1 || '', s);
            saveProfile(synced);
            updateInjection();
            renderPanelNow();
            return;
        }

        if (el.dataset.piSetting !== undefined) {
            const key = el.dataset.piSetting;
            if (el.type === 'checkbox') {
                s[key] = el.checked;
            } else if (key === 'injectDepth' || key === 'injectRole') {
                s[key] = Number(el.value);
            } else {
                s[key] = el.value;
            }
            const normalized = mergeSettings(s);
            Object.assign(s, normalized);
            saveSettings();

            if (key === 'theme') refreshFabTheme();
            if (key === 'fab') {
                addFab();
                syncMenuItem();
            }
            updateInjection();
            syncStSettings();
            renderPanelNow();
        }
    });

    root.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        const draftKey = e.target?.dataset?.piDraft;
        if (!draftKey) return;
        e.preventDefault();
        if (draftKey === 'nickText') addCustomNickname();
        else if (draftKey === 'customBan') addCustomBan();
    });

    root.addEventListener('toggle', e => {
        if (e.target && e.target.matches && e.target.matches('[data-pi-preview]')) {
            previewOpen = Boolean(e.target.open);
        }
    }, true);
}

// ---------- Плавающая кнопка (#pi_fab), меню и настройки ST ----------

function placeFab(btn) {
    const pos = settings().fabPos;
    const w = btn.offsetWidth || 46;
    const h = btn.offsetHeight || 46;
    const rawX = pos ? pos.x : window.innerWidth - w - 20;
    const rawY = pos ? pos.y : Math.round(window.innerHeight * 0.72);
    const x = Math.min(Math.max(rawX, 4), Math.max(4, window.innerWidth - w - 4));
    const y = Math.min(Math.max(rawY, 4), Math.max(4, window.innerHeight - h - 4));
    btn.style.left = `${x}px`;
    btn.style.top = `${y}px`;
}

function refreshFabTheme() {
    const btn = document.getElementById('pi_fab');
    if (!btn) return;
    const theme = validTheme(settings().theme);
    for (const cls of [...btn.classList]) {
        if (cls.startsWith('pi-theme-')) btn.classList.remove(cls);
    }
    btn.classList.add(`pi-theme-${theme}`);
}

function markFab(on) {
    const dot = document.querySelector('#pi_fab .pi-fab-dot');
    if (dot) dot.hidden = !on;
}

function addFab() {
    let btn = document.getElementById('pi_fab');
    const s = settings();
    if (!s.fab) {
        if (btn) btn.remove();
        return;
    }
    if (btn) {
        refreshFabTheme();
        return;
    }

    btn = document.createElement('button');
    btn.id = 'pi_fab';
    btn.type = 'button';
    btn.title = 'По имени (можно перетащить)';
    btn.setAttribute('aria-label', 'По имени');
    btn.innerHTML = renderFab(s.theme, false);
    document.body.appendChild(btn);
    refreshFabTheme();
    placeFab(btn);

    let drag = null;
    let frame = 0;
    let lastToggle = 0;

    const paint = () => {
        frame = 0;
        if (!drag) return;
        btn.style.transform = `translate3d(${drag.x - drag.bx}px, ${drag.y - drag.by}px, 0)`;
    };

    btn.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        drag = {
            id: e.pointerId,
            sx: e.clientX,
            sy: e.clientY,
            bx: btn.offsetLeft,
            by: btn.offsetTop,
            x: btn.offsetLeft,
            y: btn.offsetTop,
            w: btn.offsetWidth,
            h: btn.offsetHeight,
            moved: false,
        };
        btn.setPointerCapture(e.pointerId);
    });

    btn.addEventListener('pointermove', e => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.sx;
        const dy = e.clientY - drag.sy;
        if (!drag.moved && Math.hypot(dx, dy) < 6) return;
        if (!drag.moved) btn.classList.add('pi-dragging');
        drag.moved = true;
        drag.x = Math.min(Math.max(drag.bx + dx, 4), Math.max(4, window.innerWidth - drag.w - 4));
        drag.y = Math.min(Math.max(drag.by + dy, 4), Math.max(4, window.innerHeight - drag.h - 4));
        if (!frame) frame = requestAnimationFrame(paint);
    });

    const endDrag = e => {
        if (!drag || e.pointerId !== drag.id) return;
        const moved = drag.moved;
        const fin = drag;
        drag = null;
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        btn.classList.remove('pi-dragging');
        if (moved) {
            lastToggle = Date.now();
            btn.style.transform = '';
            btn.style.left = `${fin.x}px`;
            btn.style.top = `${fin.y}px`;
            settings().fabPos = { x: Math.round(fin.x), y: Math.round(fin.y) };
            saveSettings();
        } else if (e.type === 'pointerup') {
            lastToggle = Date.now();
            togglePanel();
        }
    };

    btn.addEventListener('click', () => {
        if (Date.now() - lastToggle < 400) return;
        lastToggle = Date.now();
        togglePanel();
    });
    btn.addEventListener('pointerup', endDrag);
    btn.addEventListener('pointercancel', endDrag);
}

function syncMenuItem() {
    const item = document.getElementById('pi_menu_item');
    if (item) item.style.display = settings().fab ? 'none' : '';
}

function addMenuAndFab() {
    addFab();
    const menu = document.getElementById('extensionsMenu');
    if (menu && !document.getElementById('pi_menu_item')) {
        const item = document.createElement('div');
        item.id = 'pi_menu_item';
        item.className = 'list-group-item flex-container flexGap5 interactable';
        item.tabIndex = 0;
        item.innerHTML = '<div class="fa-solid fa-comment-dots extensionsMenuExtensionButton"></div>🏷️ По имени';
        item.addEventListener('click', () => openPanel());
        menu.appendChild(item);
    }
    syncMenuItem();
}

function buildStCtxInfo() {
    const c = ctx();
    const profile = getProfile();
    const activeNicks = (profile.nicknames || []).filter(n => n && n.enabled !== false).length;
    return {
        hasChat: hasChat(),
        name1: c.name1 || '',
        name2: c.name2 || '',
        baseName: profile.baseName || '',
        activeNicks,
    };
}

function addStSettings() {
    const host = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (!host || host.querySelector('.pi-st-settings')) return;

    host.insertAdjacentHTML('beforeend', renderStSettings(settings(), buildStCtxInfo()));
    const root = host.querySelector('.pi-st-settings');
    if (!root) return;

    root.addEventListener('change', e => {
        const key = e.target?.dataset?.piSt;
        if (!key) return;
        const s = settings();
        s[key] = Boolean(e.target.checked);
        saveSettings();
        if (key === 'fab') {
            addFab();
            syncMenuItem();
        }
        updateInjection();
        syncStSettings();
        if (panelOpen) renderPanelNow();
    });

    root.addEventListener('click', e => {
        const act = e.target.closest('[data-pi-action]');
        if (act && act.dataset.piAction === 'open-panel') {
            openPanel();
        }
    });
}

function syncStSettings() {
    const root = document.querySelector('.pi-st-settings');
    if (!root) return;
    const temp = document.createElement('div');
    temp.innerHTML = renderStSettings(settings(), buildStCtxInfo());
    const freshBody = temp.querySelector('.pi-st-body');
    const curBody = root.querySelector('.pi-st-body');
    if (freshBody && curBody) {
        curBody.replaceWith(freshBody);
    }
}

// ---------- События SillyTavern и слэш-команды ----------

function onGenerationStarted(type, _opts, dryRun) {
    if (dryRun || !hasChat()) return;
    const s = settings();
    const profile = getProfile();
    if (!s.enabled) {
        updateInjection(null);
        return;
    }
    const excludeReplacingTail = type === 'swipe' || type === 'regenerate';
    const botMsgs = getBotMessages({ excludeReplacingTail });
    const roll = pickNicknameForTurn(profile, botMsgs, s);
    profile.lastRoll = roll;
    saveProfile(profile);
    updateInjection(roll);
    logInfo('roll', 'Выбор обращения перед ответом', {
        type: type || 'normal',
        mode: roll.mode,
        reason: roll.reason,
        chosenText: roll.chosenText || '',
    });
    if (panelOpen) renderPanelNow();
}

async function onChatChanged() {
    chatSeq += 1;
    scanBusy = false;
    aiScanBusy = false;
    scanStage = '';
    toastState = null;

    const c = ctx();
    const profile = getProfile();
    updateInjection();
    syncStSettings();
    if (hasChat()) {
        logInfo('chat', 'Открыт чат', { name1: c.name1 || '', name2: c.name2 || '', scanVersion: profile.scanVersion });
    }
    if (panelOpen) renderPanelNow();

    if (hasChat() && (profile.scanVersion < CURRENT_SCAN_VERSION || profile.lastScanAt === 0)) {
        await runLocalScan({ silent: true, resetAuto: true });
    }
}

function onHistoryMutated() {
    updateInjection();
    syncStSettings();
    if (panelOpen) renderPanelNow();
}

function registerSlashCommands() {
    try {
        const { SlashCommandParser, SlashCommand } = ctx();
        if (!SlashCommandParser || !SlashCommand) return;

        const handler = async (_args, value) => {
            const cmd = String(value || '').trim().toLowerCase();
            if (cmd === 'reroll' || cmd === 'переброс') {
                const r = rerollTurn({ silent: !panelOpen });
                if (!r) return 'Нет активного чата';
                return r.mode === 'nickname'
                    ? `Ход: прозвище «${r.chosenText}»`
                    : 'Ход: строго по имени';
            }
            if (cmd === 'scan' || cmd === 'скан') {
                await runLocalScan({ silent: !panelOpen, resetAuto: true });
                return getProfile().lastScanSummary || 'Анализ завершён';
            }
            if (cmd === 'on' || cmd === 'вкл') {
                settings().enabled = true;
                saveSettings();
                updateInjection();
                syncStSettings();
                if (panelOpen) renderPanelNow();
                return '«По имени» включено';
            }
            if (cmd === 'off' || cmd === 'выкл') {
                settings().enabled = false;
                saveSettings();
                updateInjection();
                syncStSettings();
                if (panelOpen) renderPanelNow();
                return '«По имени» выключено';
            }
            togglePanel();
            return '';
        };

        const help = 'Расширение «По имени»: /poimeni [reroll | scan | on | off]. Без аргументов — открыть или закрыть панель.';
        SlashCommandParser.addCommandObject(SlashCommand.fromProps({
            name: 'poimeni',
            aliases: ['callme'],
            callback: handler,
            helpString: help,
        }));
    } catch (e) {
        logWarn('app', 'Не удалось зарегистрировать слэш-команды', { err: e });
    }
}

function init() {
    const c = ctx();
    const ev = c.eventTypes || c.event_types;

    logInfo('app', 'Расширение запущено', { version: VERSION });
    settings();
    addMenuAndFab();
    addStSettings();
    registerSlashCommands();

    if (c.eventSource && ev) {
        if (ev.GENERATION_STARTED) c.eventSource.on(ev.GENERATION_STARTED, onGenerationStarted);
        if (ev.MESSAGE_RECEIVED) c.eventSource.on(ev.MESSAGE_RECEIVED, onHistoryMutated);
        if (ev.MESSAGE_SWIPED) c.eventSource.on(ev.MESSAGE_SWIPED, onHistoryMutated);
        if (ev.MESSAGE_DELETED) c.eventSource.on(ev.MESSAGE_DELETED, onHistoryMutated);
        if (ev.CHAT_CHANGED) c.eventSource.on(ev.CHAT_CHANGED, onChatChanged);
    }

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && panelOpen) closePanel();
    });

    window.addEventListener('resize', () => {
        const b = document.getElementById('pi_fab');
        if (b) placeFab(b);
    });

    onChatChanged();
}

jQuery(() => {
    try {
        init();
    } catch (e) {
        logError('app', 'Ошибка инициализации расширения', { err: e });
        console.error('[По имени] ошибка инициализации', e);
    }
});

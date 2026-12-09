// Чистый HTML-рендерер расширения «По имени» v0.3.0 (уютный дневниковый UI).

import { THEMES, THEME_IDS, THEME_SWATCHES, validTheme, icon } from './themes.js';
import { FREQ_PRESETS, COOLDOWN_PRESETS, weightToFreqId, cooldownPresetOf } from './core.js';
import { API_MODES } from './api.js';

const SOURCE_META = {
    card: { cls: 'is-card', label: 'Карточка' },
    lorebook: { cls: 'is-lore', label: 'Лорбук' },
    persona: { cls: 'is-persona', label: 'Персона' },
    ai: { cls: 'is-ai', label: 'ИИ' },
    custom: { cls: 'is-custom', label: 'Своё' },
};

/**
 * Экранирует строку для безопасной подстановки в HTML и атрибуты.
 * @param {*} value
 * @returns {string}
 */
export function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Возвращает внутреннюю разметку гладкой кнопки-облачка #pi_fab.
 * @param {string} _theme
 * @param {boolean} active
 * @returns {string}
 */
export function renderFab(_theme, active = false) {
    return `<span class="pi-fab-bubble">`
        + `<span class="pi-fab-ico">${icon('bubble')}</span>`
        + `<span class="pi-fab-dot"${active ? '' : ' hidden'}></span>`
        + `</span>`;
}

/**
 * Рендерит компактную карточку настроек для панели расширений SillyTavern (#extensions_settings2).
 * @param {object} settings
 * @param {object} ctxInfo
 * @returns {string}
 */
export function renderStSettings(settings, ctxInfo = {}) {
    const s = settings || {};
    const hasChat = Boolean(ctxInfo.hasChat);
    const activeNicks = Number(ctxInfo.activeNicks) || 0;
    const baseName = String(ctxInfo.baseName || ctxInfo.name1 || '').trim();
    const statusText = hasChat
        ? `Чат: ${baseName || 'персона'}${ctxInfo.name2 ? ` ↔ ${ctxInfo.name2}` : ''} · прозвищ: ${activeNicks}`
        : 'Чат не открыт — действуют общие настройки';

    return `<div class="pi-st-settings">`
        + `<div class="inline-drawer">`
        + `<div class="inline-drawer-toggle inline-drawer-header">`
        + `<b class="pi-drawer-title">`
        + `<span class="pi-dt-ico">${icon('bubble')}</span>`
        + `<span class="pi-dt-main">По имени</span>`
        + `</b>`
        + `<div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>`
        + `</div>`
        + `<div class="inline-drawer-content">`
        + `<div class="pi-st-body">`
        + `<div class="pi-st-row">`
        + `<label class="checkbox_label">`
        + `<input type="checkbox" data-pi-st="enabled"${s.enabled !== false ? ' checked' : ''}>`
        + `<span>Включить «По имени»</span>`
        + `</label>`
        + `<span class="pi-st-badge">${esc(s.enabled !== false ? 'Активно' : 'Пауза')}</span>`
        + `</div>`
        + `<div class="pi-st-row">`
        + `<label class="checkbox_label">`
        + `<input type="checkbox" data-pi-st="fab"${s.fab !== false ? ' checked' : ''}>`
        + `<span>Плавающая кнопка</span>`
        + `</label>`
        + `</div>`
        + `<div class="pi-st-actions">`
        + `<button type="button" class="menu_button" data-pi-action="open-panel">${icon('bubble')} Открыть «По имени»</button>`
        + `</div>`
        + `<p class="pi-st-hint">${esc(statusText)}</p>`
        + `</div>`
        + `</div>`
        + `</div>`
        + `</div>`;
}

function renderRollPill(roll, enabled, hasChat) {
    if (!enabled) {
        return `<span class="pi-roll-pill is-off">Выключено</span>`;
    }
    if (!hasChat) {
        return `<span class="pi-roll-pill is-off">Нет чата</span>`;
    }
    if (roll && roll.mode === 'nickname' && roll.chosenText) {
        return `<span class="pi-roll-pill is-nickname" title="На следующий ответ разрешено прозвище">${icon('spark')} «${esc(roll.chosenText)}»</span>`;
    }
    if (roll && (roll.reason === 'global_cooldown' || roll.reason === 'nick_cooldown')) {
        return `<span class="pi-roll-pill is-cooldown" title="Сработала пауза между прозвищами">По имени (пауза)</span>`;
    }
    return `<span class="pi-roll-pill is-name" title="На следующий ответ только базовое имя">По имени</span>`;
}

function renderCustomBanChips(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return `<div class="pi-chip-list">`
        + items.map(val => (
            `<span class="pi-chip">`
            + `<span>${esc(val)}</span>`
            + `<button type="button" class="pi-chip-del" data-pi-action="del-custom-ban" data-pi-val="${esc(val)}" title="Удалить" aria-label="Удалить ${esc(val)}">×</button>`
            + `</span>`
        )).join('')
        + `</div>`;
}

function renderAddressTab(vm) {
    const { profile, drafts, cooldowns, hasChat, scanBusy, aiScanBusy, scanStage } = vm;
    const bans = profile.bans || {};
    const nicks = Array.isArray(profile.nicknames) ? profile.nicknames : [];
    const cdMap = cooldowns?.byId instanceof Map ? cooldowns.byId : new Map();
    const profStr = Array.isArray(profile.detectedProfessions) && profile.detectedProfessions.length
        ? profile.detectedProfessions.join(', ')
        : (profile.detectedProfession || '');
    const clicheWords = Array.isArray(profile.clicheWords) ? profile.clicheWords : [];
    const appearanceWords = Array.isArray(profile.appearanceWords) ? profile.appearanceWords : [];
    const draftFreqId = weightToFreqId(drafts.nickWeight);

    const addressBtns = [
        ['auto', 'Авто'],
        ['ty', 'На «ты»'],
        ['vy', 'На «вы»'],
    ].map(([key, label]) => {
        const active = (profile.addressForm || 'auto') === key;
        return `<button type="button" class="pi-seg-btn${active ? ' is-active' : ''}" aria-pressed="${active}" data-pi-address="${key}">${esc(label)}</button>`;
    }).join('');

    const draftFreqBtns = FREQ_PRESETS.map(p => {
        const active = draftFreqId === p.id;
        return `<button type="button" class="pi-freq-btn${active ? ' is-active' : ''}" aria-pressed="${active}" data-pi-action="set-draft-freq" data-pi-freq="${p.id}">${esc(p.label)}</button>`;
    }).join('');

    const nicksHtml = nicks.length
        ? `<div class="pi-nick-list">` + nicks.map(n => {
            const src = SOURCE_META[n.source] || SOURCE_META.custom;
            const freqId = weightToFreqId(n.weight);
            const cd = cdMap.get(n.id);
            const remaining = cd ? Number(cd.remaining) || 0 : 0;
            const cdBadge = remaining > 0
                ? `<span class="pi-cd-badge">пауза ${remaining}</span>`
                : `<span class="pi-cd-badge is-ready">готово</span>`;
            const freqBtns = FREQ_PRESETS.map(p => {
                const active = freqId === p.id;
                return `<button type="button" class="pi-freq-btn${active ? ' is-active' : ''}" aria-pressed="${active}" data-pi-nick-freq="${esc(n.id)}" data-pi-freq="${p.id}">${esc(p.label)}</button>`;
            }).join('');

            return `<div class="pi-nick-row${n.enabled === false ? ' is-disabled' : ''}" data-pi-nick-card="${esc(n.id)}">`
                + `<div class="pi-nick-top">`
                + `<div class="pi-nick-main">`
                + `<label class="pi-switch" title="Включить или выключить прозвище">`
                + `<input type="checkbox" data-pi-nick-toggle="${esc(n.id)}"${n.enabled !== false ? ' checked' : ''}>`
                + `<span class="pi-switch-track"></span>`
                + `</label>`
                + `<span class="pi-nick-name">«${esc(n.text)}»</span>`
                + `<span class="pi-source-badge ${src.cls}">${esc(src.label)}</span>`
                + cdBadge
                + `</div>`
                + `<div class="pi-nick-actions">`
                + `<button type="button" class="pi-del-btn" data-pi-action="del-nick" data-pi-nick-id="${esc(n.id)}" title="Удалить прозвище" aria-label="Удалить ${esc(n.text)}">${icon('close')}</button>`
                + `</div>`
                + `</div>`
                + `<div class="pi-nick-bottom">`
                + `<span class="pi-nick-ctx">${n.context ? esc(n.context) : ''}</span>`
                + `<div class="pi-freq-group" role="group" aria-label="Частота">${freqBtns}</div>`
                + `</div>`
                + `</div>`;
        }).join('') + `</div>`
        : `<div class="pi-empty">Прозвищ пока нет — запусти «Быстрый анализ», «Проанализировать через ИИ» или добавь своё.</div>`;

    const progressHtml = (scanBusy || aiScanBusy)
        ? `<div class="pi-scan-progress" role="status" aria-live="polite">`
          + `<div class="pi-scan-bar-track"><div class="pi-scan-bar-fill"></div></div>`
          + `<div class="pi-scan-stage">${esc(scanStage || 'Анализирую…')}</div>`
          + `</div>`
        : '';

    return `<div class="pi-card">`
        + `<div class="pi-formality-row">`
        + `<div class="pi-field" style="flex: 1 1 180px">`
        + `<label class="pi-label" for="pi_base_name">Как обращаться</label>`
        + `<input id="pi_base_name" type="text" class="pi-input-compact" value="${esc(profile.baseName)}" placeholder="Базовое имя" data-pi-profile="baseName">`
        + `</div>`
        + `<div class="pi-field">`
        + `<span class="pi-label">Форма</span>`
        + `<div class="pi-seg" role="group" aria-label="Форма обращения">${addressBtns}</div>`
        + `</div>`
        + `</div>`
        + `</div>`

        + `<div class="pi-card">`
        + `<h3 class="pi-section-title"><span class="pi-section-title-left">${icon('stamp')} Табу — не называть</span></h3>`
        + `<div class="pi-ban-list">`

        + `<div class="pi-ban-item${bans.surname ? '' : ' is-off'}">`
        + `<div class="pi-ban-row">`
        + `<div class="pi-ban-info">`
        + `<div class="pi-ban-head">`
        + `<span class="pi-ban-title">По фамилии</span>`
        + `<span class="pi-stamp">ТАБУ</span>`
        + `</div>`
        + `<input type="text" class="pi-input-compact" value="${esc(profile.detectedSurname)}" placeholder="Фамилия" data-pi-profile="detectedSurname">`
        + `</div>`
        + `<label class="pi-switch" title="Запретить обращение по фамилии">`
        + `<input type="checkbox" data-pi-ban="surname"${bans.surname ? ' checked' : ''}>`
        + `<span class="pi-switch-track"></span>`
        + `</label>`
        + `</div>`
        + `</div>`

        + `<div class="pi-ban-item${bans.profession ? '' : ' is-off'}">`
        + `<div class="pi-ban-row">`
        + `<div class="pi-ban-info">`
        + `<div class="pi-ban-head">`
        + `<span class="pi-ban-title">По профессии</span>`
        + `<span class="pi-stamp">ТАБУ</span>`
        + `</div>`
        + `<input type="text" class="pi-input-compact" value="${esc(profStr)}" placeholder="Профессии через запятую" data-pi-profile="detectedProfession">`
        + `</div>`
        + `<label class="pi-switch" title="Запретить обращение по профессии">`
        + `<input type="checkbox" data-pi-ban="profession"${bans.profession ? ' checked' : ''}>`
        + `<span class="pi-switch-track"></span>`
        + `</label>`
        + `</div>`
        + `</div>`

        + `<div class="pi-ban-item${bans.petClichés ? '' : ' is-off'}">`
        + `<div class="pi-ban-row">`
        + `<div class="pi-ban-info">`
        + `<div class="pi-ban-head">`
        + `<span class="pi-ban-title">Фамильярные клише</span>`
        + `<span class="pi-stamp">ТАБУ</span>`
        + `</div>`
        + `<span class="pi-ban-meta">«детка», «малышка», «крошка», «сладкая»…</span>`
        + `</div>`
        + `<label class="pi-switch" title="Запретить заезженные клише">`
        + `<input type="checkbox" data-pi-ban="petClichés"${bans.petClichés ? ' checked' : ''}>`
        + `<span class="pi-switch-track"></span>`
        + `</label>`
        + `</div>`
        + (bans.petClichés
            ? `<div class="pi-ban-input-row">`
              + `<input type="text" class="pi-input-compact" value="${esc(clicheWords.join(', '))}" placeholder="Список клише через запятую…" data-pi-input="cliche-words" aria-label="Список фамильярных клише">`
              + `<button type="button" class="pi-reset-btn" data-pi-action="reset-cliches" title="Вернуть стандартный список" aria-label="Вернуть стандартный список клише">${icon('rotate')}</button>`
              + `</div>`
            : '')
        + `</div>`

        + `<div class="pi-ban-item${bans.appearance ? '' : ' is-off'}">`
        + `<div class="pi-ban-row">`
        + `<div class="pi-ban-info">`
        + `<div class="pi-ban-head">`
        + `<span class="pi-ban-title">По внешности</span>`
        + `<span class="pi-stamp">ТАБУ</span>`
        + `</div>`
        + `<span class="pi-ban-meta">«рыжая», «блондинка», «коротышка»…</span>`
        + `</div>`
        + `<label class="pi-switch" title="Запретить обращения по внешности">`
        + `<input type="checkbox" data-pi-ban="appearance"${bans.appearance ? ' checked' : ''}>`
        + `<span class="pi-switch-track"></span>`
        + `</label>`
        + `</div>`
        + (bans.appearance
            ? `<div class="pi-ban-input-row">`
              + `<input type="text" class="pi-input-compact" value="${esc(appearanceWords.join(', '))}" placeholder="Слова по внешности через запятую…" data-pi-input="appearance-words" aria-label="Список обращений по внешности">`
              + `<button type="button" class="pi-reset-btn" data-pi-action="reset-appearance" title="Вернуть стандартный список" aria-label="Вернуть стандартный список внешности">${icon('rotate')}</button>`
              + `</div>`
            : '')
        + `</div>`

        + `</div>`
        + `<div class="pi-ban-custom-row">`
        + `<input type="text" class="pi-input-compact" value="${esc(drafts.customBan)}" placeholder="Своё стоп-слово…" data-pi-draft="customBan">`
        + `<button type="button" class="pi-btn" data-pi-action="add-custom-ban" title="Добавить стоп-слово">${icon('plus')}</button>`
        + `</div>`
        + renderCustomBanChips(profile.customBans)
        + `</div>`

        + `<div class="pi-card">`
        + `<h3 class="pi-section-title"><span class="pi-section-title-left">${icon('spark')} Прозвища</span></h3>`
        + `<div class="pi-scan-bar">`
        + `<div class="pi-scan-actions">`
        + `<button type="button" class="pi-btn" data-pi-action="scan-local"${!hasChat || scanBusy || aiScanBusy ? ' disabled' : ''}>${icon('scan', scanBusy ? 'pi-spin' : '')} ${scanBusy ? 'Анализирую…' : 'Быстрый анализ'}</button>`
        + `<button type="button" class="pi-btn pi-btn-primary" data-pi-action="scan-ai"${!hasChat || scanBusy || aiScanBusy ? ' disabled' : ''}>${icon('spark', aiScanBusy ? 'pi-spin' : '')} ${aiScanBusy ? 'Анализирую…' : 'Проанализировать через ИИ'}</button>`
        + `</div>`
        + `<span class="pi-scan-status">${esc(profile.lastScanSummary || 'Персона, карточка и лорбук')}</span>`
        + `</div>`
        + `<p class="pi-scan-explain"><strong>Быстрый анализ</strong> — мгновенно и за 0 токенов ищет явные фразы. <strong>Проанализировать через ИИ</strong> — запрос к модели, глубже понимает сложные карточки и лорбуки.</p>`
        + progressHtml
        + `<div class="pi-nick-form">`
        + `<input type="text" class="pi-input-compact" value="${esc(drafts.nickText)}" placeholder="Текст прозвища…" data-pi-draft="nickText">`
        + `<div class="pi-freq-group" role="group" aria-label="Частота нового">${draftFreqBtns}</div>`
        + `<button type="button" class="pi-btn pi-btn-primary" data-pi-action="add-nick" title="Добавить прозвище">${icon('plus')}</button>`
        + `</div>`
        + nicksHtml
        + `</div>`;
}

function renderLifeTab(vm) {
    const realism = vm.profile.realism || {};
    const on = Boolean(realism.shoesOff);
    const scope = realism.shoesScope === 'home_only' ? 'home_only' : 'home_and_guests';

    const hintText = !on
        ? 'Правило выключено — в промпт ничего не добавляется.'
        : (scope === 'home_only'
            ? 'Модель получит: дома персонажи и собеседник по умолчанию снимают уличную обувь у порога.'
            : 'Модель получит: при входе в любое жилое помещение (к себе или в гости) персонажи снимают уличную обувь у порога.');

    return `<div class="pi-habit-card">`
        + `<div class="pi-habit-head">`
        + `<div class="pi-habit-title-row">`
        + `<span class="pi-habit-icon">${icon('shoes')}</span>`
        + `<div>`
        + `<h3 class="pi-habit-title">Разуваться дома</h3>`
        + `<p class="pi-habit-desc">Уличная обувь остаётся у порога</p>`
        + `</div>`
        + `</div>`
        + `<label class="pi-switch pi-switch-lg" title="Включить правило «Разуваться дома»">`
        + `<input type="checkbox" data-pi-realism="shoesOff"${on ? ' checked' : ''}>`
        + `<span class="pi-switch-track"></span>`
        + `</label>`
        + `</div>`
        + `<div class="pi-scope-grid">`
        + `<button type="button" class="pi-scope-btn${scope === 'home_only' ? ' is-active' : ''}" aria-pressed="${scope === 'home_only'}" data-pi-shoes-scope="home_only"${on ? '' : ' disabled'}>`
        + `<strong>Только дома</strong>`
        + `<span>В своём жилье</span>`
        + `</button>`
        + `<button type="button" class="pi-scope-btn${scope === 'home_and_guests' ? ' is-active' : ''}" aria-pressed="${scope === 'home_and_guests'}" data-pi-shoes-scope="home_and_guests"${on ? '' : ' disabled'}>`
        + `<strong>Дома и в гостях</strong>`
        + `<span>В любом жилом помещении</span>`
        + `</button>`
        + `</div>`
        + `<p class="pi-hint">${esc(hintText)}</p>`
        + `</div>`;
}

function renderSettingsTab(vm) {
    const { settings, theme, promptPreview, previewOpen, connectionProfiles, apiModels, apiTestBusy } = vm;
    const mode = settings.apiMode || 'st_main';
    const cdPreset = cooldownPresetOf(settings);

    const themeCards = THEME_IDS.map(id => {
        const meta = THEMES[id];
        const sw = THEME_SWATCHES[id] || THEME_SWATCHES.dark;
        const active = id === theme;
        return `<button type="button" class="pi-theme-card${active ? ' is-active' : ''}" aria-pressed="${active}" data-pi-action="set-theme" data-pi-theme="${esc(id)}" title="${esc(meta.note)}">`
            + `<span class="pi-swatches">`
            + sw.map(c => `<span class="pi-swatch" style="background:${esc(c)}"></span>`).join('')
            + `</span>`
            + `<span class="pi-theme-name">${esc(meta.name)}</span>`
            + `</button>`;
    }).join('');

    const cdBtns = Object.entries(COOLDOWN_PRESETS).map(([key, item]) => {
        const active = cdPreset === key;
        return `<button type="button" class="pi-seg-btn${active ? ' is-active' : ''}" aria-pressed="${active}" data-pi-cooldown="${esc(key)}">${esc(item.label)}</button>`;
    }).join('');

    const depthOpts = [0, 1, 2, 3, 4].map(d => (
        `<option value="${d}"${Number(settings.injectDepth) === d ? ' selected' : ''}>Глубина ${d}${d === 1 ? ' (станд.)' : ''}</option>`
    )).join('');

    const roleOpts = [
        [0, 'System'],
        [1, 'User'],
    ].map(([val, label]) => (
        `<option value="${val}"${Number(settings.injectRole) === val ? ' selected' : ''}>${esc(label)}</option>`
    )).join('');

    const apiModeOpts = API_MODES.map(([val, label]) => (
        `<option value="${esc(val)}"${mode === val ? ' selected' : ''}>${esc(label)}</option>`
    )).join('');

    let apiFields = '';
    if (mode === 'profile') {
        const profOpts = (connectionProfiles || []).map(p => (
            `<option value="${esc(p.id)}"${settings.profileId === p.id ? ' selected' : ''}>${esc(p.name)}</option>`
        )).join('');
        apiFields = `<div class="pi-field">`
            + `<label class="pi-label" for="pi_conn_profile">Профиль подключения ST</label>`
            + `<select id="pi_conn_profile" class="pi-select" data-pi-setting="profileId">`
            + `<option value="">— Выбери профиль —</option>${profOpts}`
            + `</select>`
            + `</div>`;
    } else if (mode === 'openrouter' || mode === 'openai' || mode === 'gemini') {
        const endpointRow = mode === 'openai'
            ? `<div class="pi-field">`
              + `<label class="pi-label" for="pi_api_ep">Адрес OpenAI-совместимого API</label>`
              + `<input id="pi_api_ep" type="text" class="pi-input" value="${esc(settings.apiEndpoint)}" placeholder="https://api.example.com/v1" data-pi-setting="apiEndpoint">`
              + `</div>`
            : '';
        const modelDatalist = (apiModels || []).length
            ? `<datalist id="pi_models_dl">${apiModels.map(m => `<option value="${esc(m)}">`).join('')}</datalist>`
            : '';
        apiFields = endpointRow
            + `<div class="pi-field">`
            + `<label class="pi-label" for="pi_api_key">API-ключ</label>`
            + `<input id="pi_api_key" type="password" class="pi-input" value="${esc(settings.apiKey)}" placeholder="Вставь ключ…" autocomplete="off" data-pi-setting="apiKey">`
            + `</div>`
            + `<div class="pi-field">`
            + `<label class="pi-label" for="pi_api_model">Модель</label>`
            + `<div class="pi-api-row">`
            + `<input id="pi_api_model" type="text" class="pi-input" value="${esc(settings.apiModel)}" placeholder="Название модели" list="pi_models_dl" data-pi-setting="apiModel">`
            + `<button type="button" class="pi-btn" data-pi-action="fetch-models">Список</button>`
            + `</div>`
            + modelDatalist
            + `</div>`;
    }

    return `<div class="pi-card">`
        + `<h3 class="pi-section-title"><span class="pi-section-title-left">Оформление</span></h3>`
        + `<div class="pi-theme-grid">${themeCards}</div>`
        + `</div>`

        + `<div class="pi-card">`
        + `<h3 class="pi-section-title"><span class="pi-section-title-left">${icon('settings')} Поведение и инъекция</span></h3>`
        + `<div class="pi-settings-grid">`
        + `<label class="pi-switch"><input type="checkbox" data-pi-setting="enabled"${settings.enabled !== false ? ' checked' : ''}><span class="pi-switch-track"></span><span>Расширение включено</span></label>`
        + `<label class="pi-switch"><input type="checkbox" data-pi-setting="fab"${settings.fab !== false ? ' checked' : ''}><span class="pi-switch-track"></span><span>Плавающая кнопка</span></label>`
        + `<div class="pi-field is-full">`
        + `<span class="pi-label">Анти-повтор прозвищ</span>`
        + `<div class="pi-seg" role="group" aria-label="Анти-повтор">${cdBtns}</div>`
        + `</div>`
        + `<div class="pi-field">`
        + `<label class="pi-label" for="pi_depth">Глубина инъекции</label>`
        + `<select id="pi_depth" class="pi-select" data-pi-setting="injectDepth">${depthOpts}</select>`
        + `</div>`
        + `<div class="pi-field">`
        + `<label class="pi-label" for="pi_role">Роль сообщения</label>`
        + `<select id="pi_role" class="pi-select" data-pi-setting="injectRole">${roleOpts}</select>`
        + `</div>`
        + `</div>`

        + `<div class="pi-api-box">`
        + `<h3 class="pi-section-title"><span class="pi-section-title-left">${icon('spark')} ИИ для анализа</span></h3>`
        + `<div class="pi-field">`
        + `<label class="pi-label" for="pi_api_mode">Источник</label>`
        + `<select id="pi_api_mode" class="pi-select" data-pi-setting="apiMode">${apiModeOpts}</select>`
        + `</div>`
        + apiFields
        + `<div class="pi-api-row">`
        + `<button type="button" class="pi-btn" data-pi-action="test-api"${apiTestBusy ? ' disabled' : ''}>${icon('check')} ${apiTestBusy ? 'Проверяю…' : 'Проверить'}</button>`
        + `<span class="pi-hint">«Быстрый анализ» работает локально за 0 токенов.</span>`
        + `</div>`
        + `</div>`
        + `</div>`

        + `<details class="pi-preview"${previewOpen ? ' open' : ''} data-pi-preview="1">`
        + `<summary>`
        + `<span>Предпросмотр промпта</span>`
        + `<span class="pi-hint">${promptPreview ? `${promptPreview.length} симв.` : 'пусто'}</span>`
        + `</summary>`
        + `<div class="pi-preview-body">`
        + `<div class="pi-preview-actions">`
        + `<span class="pi-hint">Текст, который получает модель перед ответом</span>`
        + `<button type="button" class="pi-btn" data-pi-action="copy-preview"${promptPreview ? '' : ' disabled'}>${icon('copy')} Копировать</button>`
        + `</div>`
        + (promptPreview
            ? `<pre class="pi-preview-pre">${esc(promptPreview)}</pre>`
            : `<p class="pi-preview-empty">Промпт пуст: расширение выключено или нет активных правил.</p>`)
        + `</div>`
        + `</details>`;
}

function renderLogTab(vm) {
    const stats = vm.logStats || { total: 0, errors: 0, warns: 0 };
    const list = Array.isArray(vm.logEntries) ? vm.logEntries : [];

    const itemsHtml = list.length
        ? `<div class="pi-log-list">` + list.map(e => {
            const lvl = e.level === 'error' || e.level === 'warn' ? e.level : 'info';
            return `<div class="pi-log-item is-${lvl}">`
                + `<div class="pi-log-top">`
                + `<span class="pi-log-time">${esc(e.time)}</span>`
                + `<span class="pi-log-lvl">${esc(lvl)}</span>`
                + `<span class="pi-log-scope">${esc(e.scope)}</span>`
                + `</div>`
                + `<div class="pi-log-msg">${esc(e.msg)}</div>`
                + (e.data ? `<pre class="pi-log-data">${esc(e.data)}</pre>` : '')
                + `</div>`;
        }).join('') + `</div>`
        : `<div class="pi-empty">Записей пока нет — здесь отображаются события анализа, роллов и ошибки.</div>`;

    return `<div class="pi-card">`
        + `<div class="pi-log-head">`
        + `<span class="pi-log-stats">Всего: ${Number(stats.total) || 0} · Ошибок: ${Number(stats.errors) || 0} · Предупреждений: ${Number(stats.warns) || 0}</span>`
        + `<div class="pi-log-actions">`
        + `<button type="button" class="pi-btn" data-pi-action="download-log">${icon('download')} Скачать лог</button>`
        + `<button type="button" class="pi-btn" data-pi-action="copy-log">${icon('copy')} Копировать</button>`
        + `<button type="button" class="pi-btn pi-btn-danger" data-pi-action="clear-log"${stats.total ? '' : ' disabled'}>${icon('trash')} Очистить</button>`
        + `</div>`
        + `</div>`
        + itemsHtml
        + `</div>`;
}

/**
 * Рендерит всю панель «По имени» для Shadow DOM.
 * @param {object} vm
 * @returns {string}
 */
export function renderPanel(vm) {
    const theme = validTheme(vm?.theme);
    const tab = ['address', 'life', 'settings', 'log'].includes(vm?.tab) ? vm.tab : 'address';
    const profile = vm?.profile || {};
    const ctxInfo = vm?.ctxInfo || {};
    const hasChat = Boolean(vm?.hasChat);
    const logStats = vm?.logStats || { total: 0, errors: 0, warns: 0 };
    const alertCount = (Number(logStats.errors) || 0) + (Number(logStats.warns) || 0);

    const displayName = profile.baseName || ctxInfo.name1 || 'Персона';
    const avatarHtml = ctxInfo.avatarUrl
        ? `<img src="${esc(ctxInfo.avatarUrl)}" alt="">`
        : icon('user');

    const profs = Array.isArray(profile.detectedProfessions) && profile.detectedProfessions.length
        ? profile.detectedProfessions.join(', ')
        : (profile.detectedProfession || '');
    const subParts = [];
    if (profile.detectedSurname) subParts.push(`фамилия: ${profile.detectedSurname}`);
    if (profs) subParts.push(`профессия: ${profs}`);
    if (!subParts.length) {
        subParts.push(hasChat ? (ctxInfo.name2 ? `Собеседник: ${ctxInfo.name2}` : 'Чат активен') : 'Чат не открыт');
    }

    const tabs = [
        ['address', 'user', 'Обращения', 0],
        ['life', 'shoes', 'Быт', 0],
        ['settings', 'settings', 'Настройки', 0],
        ['log', 'log', 'Лог', alertCount],
    ].map(([id, ico, label, badge]) => {
        const active = tab === id;
        const badgeHtml = badge > 0 ? `<span class="pi-tab-badge">${badge}</span>` : '';
        return `<button type="button" class="pi-tab${active ? ' is-active' : ''}" role="tab" aria-selected="${active}" data-pi-tab="${id}">${icon(ico)} ${esc(label)}${badgeHtml}</button>`;
    }).join('');

    let bodyHtml = '';
    if (tab === 'life') bodyHtml = renderLifeTab(vm);
    else if (tab === 'settings') bodyHtml = renderSettingsTab(vm);
    else if (tab === 'log') bodyHtml = renderLogTab(vm);
    else bodyHtml = renderAddressTab(vm);

    const toastHtml = vm?.toast
        ? `<div class="pi-toast${vm.toast.isError ? ' is-error' : ''}" role="status">${esc(vm.toast.text)}</div>`
        : '';

    return `<div class="pi-backdrop" data-pi-backdrop="1">`
        + `<section class="pi-panel pi-paper pi-theme-${esc(theme)}" role="dialog" aria-modal="true" aria-label="По имени">`
        + `<div class="pi-margin" aria-hidden="true"></div>`

        + `<header class="pi-head">`
        + `<div class="pi-brand">`
        + `<span class="pi-logo-px" aria-hidden="true">${icon('bubble')}</span>`
        + `<div class="pi-title-wrap">`
        + `<h2 class="pi-title">По имени</h2>`
        + `<div class="pi-subtitle">Обращения, табу и быт</div>`
        + `</div>`
        + `</div>`
        + `<div class="pi-tools">`
        + `<button type="button" class="pi-theme-toggle" data-pi-action="toggle-theme" title="${theme === 'dark' ? 'Дневник (светлая)' : 'Тёмный дневник'}" aria-label="Переключить тему">${icon(theme === 'dark' ? 'sun' : 'moon')}</button>`
        + `<button type="button" class="pi-tool" data-pi-tab="settings" title="Настройки" aria-label="Настройки">${icon('settings')}</button>`
        + `<button type="button" class="pi-close" data-pi-action="close" title="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button>`
        + `</div>`
        + `</header>`

        + `<nav class="pi-tabs" role="tablist" aria-label="Разделы">${tabs}</nav>`

        + `<div class="pi-body">`
        + `<div class="pi-persona-card">`
        + `<div class="pi-persona-left">`
        + `<div class="pi-avatar">${avatarHtml}</div>`
        + `<div class="pi-persona-info">`
        + `<div class="pi-persona-name">${esc(displayName)}</div>`
        + `<div class="pi-persona-sub">${esc(subParts.join(' · '))}</div>`
        + `</div>`
        + `</div>`
        + `<div class="pi-roll-box">`
        + renderRollPill(vm?.roll, vm?.settings?.enabled !== false, hasChat)
        + `<button type="button" class="pi-roll-btn" data-pi-action="reroll" title="Перебросить выбор обращения на ход" aria-label="Перебросить"${!hasChat || vm?.settings?.enabled === false ? ' disabled' : ''}>${icon('dice')}</button>`
        + `</div>`
        + `</div>`

        + toastHtml
        + `<div class="pi-tab-panel">${bodyHtml}</div>`
        + `</div>`

        + `</section>`
        + `</div>`;
}

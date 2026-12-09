// Темы оформления и гладкие векторные SVG-иконки для расширения «По имени» (v0.3.0).

export const THEMES = {
    dark: {
        name: 'Тёмный дневник',
        note: 'Ночные страницы при мягком свете',
        dark: true,
    },
    light: {
        name: 'Дневник',
        note: 'Светлая линованная бумага и пометки',
        dark: false,
    },
};

export const THEME_IDS = ['dark', 'light'];

// Палитра свотчей: [фон, чернила, акцент].
export const THEME_SWATCHES = {
    dark: ['#1f1d26', '#ece6f5', '#c6a8ff'],
    light: ['#fbf6ea', '#2b2a4a', '#6b43b5'],
};

/**
 * Возвращает 'light' только для 'light', всё остальное -> 'dark' (по умолчанию).
 * @param {string} id
 * @returns {'dark' | 'light'}
 */
export function validTheme(id) {
    return id === 'light' ? 'light' : 'dark';
}

/**
 * Возвращает метаданные темы и её палитру свотчей.
 * @param {string} id
 * @returns {{ id: 'dark' | 'light', name: string, note: string, dark: boolean, swatches: string[] }}
 */
export function themeMeta(id) {
    const key = validTheme(id);
    const meta = THEMES[key];
    return {
        id: key,
        name: meta.name,
        note: meta.note,
        dark: meta.dark,
        swatches: THEME_SWATCHES[key],
    };
}

// Гладкие векторные 24×24 контурные иконки.
const SVG_ICONS = {
    bubble: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/><path d="M12 15.1s-2.9-1.7-2.9-3.7a1.55 1.55 0 0 1 2.9-.9 1.55 1.55 0 0 1 2.9.9c0 2-2.9 3.7-2.9 3.7Z" fill="currentColor" stroke="none"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    stamp: '<path d="M5 20h14"/><path d="M4 17a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1H4v-1Z"/><path d="M9.5 15c.3-2.5-.5-4.3-1.4-5.7a3.5 3.5 0 0 1-.5-2.1 4.4 4.4 0 0 1 8.8 0c0 .8-.2 1.5-.5 2.1-.9 1.4-1.7 3.2-1.4 5.7"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>',
    shoes: '<path d="M4 17h16"/><path d="M5 14v-3.5c0-.8.7-1.5 1.5-1.5H9l2.2 2.4c.5.5 1.2.8 1.9.8H17c1.7 0 3 1.2 3 2.8V14H5Z"/><path d="M9 9.5V7"/>',
    scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M3 12h18"/>',
    spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/><path d="M18.5 3.5l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6.6-1.5Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    log: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    rotate: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
};

/**
 * Возвращает гладкий векторный inline SVG выбранной иконки.
 * @param {string} name
 * @param {string} [cls]
 * @returns {string}
 */
export function icon(name, cls = '') {
    const key = typeof name === 'string' && Object.hasOwn(SVG_ICONS, name) ? name : 'bubble';
    const extra = cls ? ` ${String(cls).trim()}` : '';
    return `<svg class="pi-ico${extra}" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG_ICONS[key]}</svg>`;
}

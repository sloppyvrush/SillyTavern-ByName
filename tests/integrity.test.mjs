import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { THEME_IDS, validTheme } from '../src/themes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walkFiles(dir, exts, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '.git' || entry.name === 'node_modules') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walkFiles(full, exts, out);
        } else if (exts.has(path.extname(entry.name).toLowerCase())) {
            out.push(full);
        }
    }
    return out;
}

function checkBraceBalance(cssText) {
    const stripped = cssText
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '');
    let depth = 0;
    for (let i = 0; i < stripped.length; i++) {
        const ch = stripped[i];
        if (ch === '{') depth++;
        else if (ch === '}') {
            depth--;
            if (depth < 0) return { ok: false, depth };
        }
    }
    return { ok: depth === 0, depth };
}

test('0 UTF-8 BOM во всех .js, .json, .css, .md, .mjs файлах', () => {
    const exts = new Set(['.js', '.json', '.css', '.md', '.mjs']);
    const files = walkFiles(ROOT, exts);
    assert.ok(files.length > 0, 'Ожидались файлы проекта');

    const withBom = [];
    for (const file of files) {
        const buf = fs.readFileSync(file);
        if (buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) {
            withBom.push(path.relative(ROOT, file));
        }
    }
    assert.deepEqual(withBom, [], `Найдены файлы с UTF-8 BOM: ${withBom.join(', ')}`);
});

test('manifest.json валиден (v0.3.0), файлы js и css из манифеста существуют', () => {
    const manifestPath = path.join(ROOT, 'manifest.json');
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const manifest = JSON.parse(raw);

    assert.equal(manifest.version, '0.3.0');
    assert.equal(typeof manifest.display_name, 'string');
    assert.ok(manifest.js, 'manifest.js должен быть указан');
    assert.ok(manifest.css, 'manifest.css должен быть указан');

    const jsFiles = Array.isArray(manifest.js) ? manifest.js : [manifest.js];
    const cssFiles = Array.isArray(manifest.css) ? manifest.css : [manifest.css];
    for (const rel of [...jsFiles, ...cssFiles]) {
        const full = path.join(ROOT, rel);
        assert.equal(fs.existsSync(full), true, `Файл из manifest.json не найден: ${rel}`);
    }
});

test('темы v0.3.0: только dark (по умолчанию) и light; без Press Start 2P и crispEdges', () => {
    assert.deepEqual(THEME_IDS, ['dark', 'light']);
    assert.equal(validTheme('light'), 'light');
    assert.equal(validTheme('dark'), 'dark');
    assert.equal(validTheme('diary'), 'dark');
    assert.equal(validTheme(undefined), 'dark');

    const themesCode = fs.readFileSync(path.join(ROOT, 'src', 'themes.js'), 'utf8');
    const uiCss = fs.readFileSync(path.join(ROOT, 'ui.css'), 'utf8');
    const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

    assert.doesNotMatch(themesCode, /crispEdges/i);
    for (const css of [uiCss, styleCss]) {
        assert.doesNotMatch(css, /Press Start 2P|PT Mono/i);
    }
});

test('локальные шрифты v0.3.0: caveat, onest, pt-sans, ibm-plex-mono в fonts/fonts.css и на диске', () => {
    const fontsDir = path.join(ROOT, 'fonts');
    const fontsCssPath = path.join(fontsDir, 'fonts.css');
    const css = fs.readFileSync(fontsCssPath, 'utf8');
    const matches = [...css.matchAll(/url\(([^)]+\.woff2)\)/gi)];
    assert.ok(matches.length > 0, 'В fonts/fonts.css должны быть ссылки на .woff2');

    const missing = [];
    const families = new Set();
    for (const m of matches) {
        const rawRef = m[1].trim().replace(/^['"]|['"]$/g, '');
        const resolved = path.resolve(fontsDir, rawRef);
        if (!fs.existsSync(resolved)) {
            missing.push(rawRef);
        }
        const base = path.basename(rawRef);
        if (base.startsWith('caveat')) families.add('caveat');
        else if (base.startsWith('onest')) families.add('onest');
        else if (base.startsWith('pt-sans')) families.add('pt-sans');
        else if (base.startsWith('ibm-plex-mono')) families.add('ibm-plex-mono');
        else assert.fail(`Неожиданный шрифт в fonts.css: ${base}`);
    }
    assert.deepEqual(missing, [], `Отсутствуют шрифты: ${missing.join(', ')}`);
    assert.deepEqual([...families].sort(), ['caveat', 'ibm-plex-mono', 'onest', 'pt-sans']);

    const diskFonts = fs.readdirSync(fontsDir);
    assert.equal(diskFonts.some(f => /press-start-2p|pt-mono/i.test(f)), false, 'Старые пиксельные шрифты должны быть удалены');
});

test('баланс фигурных скобок {} в ui.css, style.css, fonts/fonts.css', () => {
    for (const rel of ['ui.css', 'style.css', 'fonts/fonts.css']) {
        const css = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        const res = checkBraceBalance(css);
        assert.equal(res.ok, true, `Нарушен баланс {} в ${rel} (остаток depth=${res.depth})`);
    }
});

test('node --check проходит для index.js и всех src/*.js (включая src/logger.js)', () => {
    const srcFiles = fs.readdirSync(path.join(ROOT, 'src'))
        .filter(f => f.endsWith('.js'))
        .map(f => path.join(ROOT, 'src', f));
    assert.ok(srcFiles.some(f => f.endsWith('logger.js')), 'src/logger.js должен существовать');
    const targets = [path.join(ROOT, 'index.js'), ...srcFiles];

    for (const file of targets) {
        execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    }
});

test('отсутствуют внешние ссылки fonts.googleapis.com / fonts.gstatic.com в коде и CSS', () => {
    const files = walkFiles(ROOT, new Set(['.js', '.css', '.mjs']));
    const offenders = [];
    for (const file of files) {
        const rel = path.relative(ROOT, file);
        if (rel.startsWith(`tests${path.sep}`)) continue;
        const text = fs.readFileSync(file, 'utf8');
        if (/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(text)) {
            offenders.push(rel);
        }
    }
    assert.deepEqual(offenders, [], `Найдены внешние Google Fonts: ${offenders.join(', ')}`);
});

test('в src/core.js и src/render.js нет лишних бытовых привычек кроме «Разуваться дома»', () => {
    const coreCode = fs.readFileSync(path.join(ROOT, 'src', 'core.js'), 'utf8');
    const renderCode = fs.readFileSync(path.join(ROOT, 'src', 'render.js'), 'utf8');

    const realismBlock = coreCode.match(/defaultRealism:\s*Object\.freeze\(\{([\s\S]*?)\}\)/);
    assert.ok(realismBlock, 'defaultRealism должен присутствовать в src/core.js');
    const keys = [...realismBlock[1].matchAll(/^\s*([a-zA-Z0-9_]+)\s*:/gm)].map(m => m[1]);
    assert.deepEqual(keys.sort(), ['shoesOff', 'shoesScope']);

    const lifeTabBlock = renderCode.match(/function renderLifeTab[\s\S]*?\n\}/);
    assert.ok(lifeTabBlock, 'renderLifeTab должен присутствовать в src/render.js');
    const habitCards = lifeTabBlock[0].match(/pi-habit-card/g) || [];
    assert.equal(habitCards.length, 1, 'В разделе Быт должна быть ровно 1 карточка привычки');
    assert.match(lifeTabBlock[0], /Разуваться дома/);
    assert.doesNotMatch(lifeTabBlock[0], /чай|кофе|окн|посуд|мусор|свет|душ|кровать/i);
});

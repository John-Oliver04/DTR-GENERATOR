// ═══════════════════════════════════════════════════════════
//  PARSE HELPERS
// ═══════════════════════════════════════════════════════════

export function parseWorkDays(str) {
    const days = new Set();
    if (!str) return days;
    for (const part of str.split(',')) {
        const p = part.trim();
        if (p.includes('-')) {
            const [a, b] = p.split('-').map(n => parseInt(n.trim(), 10));
            if (!isNaN(a) && !isNaN(b)) for (let i = a; i <= b; i++) days.add(i);
        } else {
            const n = parseInt(p, 10);
            if (!isNaN(n)) days.add(n);
        }
    }
    return days;
}

export function parsePeriods(text) {
    return text.normalize('NFC').split('\n').map(l => l.trim()).filter(Boolean).map(t => {
        const pi       = t.indexOf('|');
        const period   = (pi >= 0 ? t.slice(0, pi) : t).trim();
        const daysText = (pi >= 0 ? t.slice(pi + 1) : '').trim();
        return period ? { period, workDays: parseWorkDays(daysText) } : null;
    }).filter(Boolean);
}

export function parseBeneficiaries(str) {
    return str.normalize('NFC').split('\n').map(l => l.trim()).filter(Boolean).map(t => {
        if (t.includes('|')) {
            const parts = t.split('|').map(s => s.trim());
            return { name: parts[0]||'', idSuffix: parts[1]||'', address: parts[2]||'', pesoManager: parts[3]||'', pesoDesignation: parts[4]||'' };
        }
        const parts = t.split(',').map(s => s.trim());
        return { name: parts[0]||'', idSuffix: parts[1]||'', address: parts.slice(2).join(', '), pesoManager: '', pesoDesignation: '' };
    }).filter(b => b.name);
}

// ═══════════════════════════════════════════════════════════
//  WEEKEND DATE DETECTION
//  Given a period string like "April 24-30, 2026" or "May 1-15, 2026"
//  returns a Set of day-numbers (1-31) that are Sat (6) or Sun (0)
// ═══════════════════════════════════════════════════════════
export function detectWeekendDays(periodText) {
    const result = { saturdays: new Set(), sundays: new Set() };
    if (!periodText) return result;

    const MONTHS = {
        january:1,february:2,march:3,april:4,may:5,june:6,
        july:7,august:8,september:9,october:10,november:11,december:12
    };

    const text = periodText.trim().toLowerCase();

    // Match "april 24-30, 2026" or "may 1-31 2026"
    const rangeMatch = text.match(/([a-z]+)\s+(\d{1,2})[–\-](\d{1,2})[,\s]+(\d{4})/);
    if (rangeMatch) {
        const mon   = MONTHS[rangeMatch[1]];
        const start = parseInt(rangeMatch[2], 10);
        const end   = parseInt(rangeMatch[3], 10);
        const year  = parseInt(rangeMatch[4], 10);
        if (mon && !isNaN(start) && !isNaN(end) && !isNaN(year)) {
            for (let d = start; d <= end; d++) {
                const date = new Date(year, mon - 1, d);
                const dow  = date.getDay(); // 0=Sun, 6=Sat
                if (dow === 6) result.saturdays.add(d);
                if (dow === 0) result.sundays.add(d);
            }
            return result;
        }
    }

    // Match "april 2026" — full month
    const fullMatch = text.match(/([a-z]+)\s+(\d{4})/);
    if (fullMatch) {
        const mon  = MONTHS[fullMatch[1]];
        const year = parseInt(fullMatch[2], 10);
        if (mon && !isNaN(year)) {
            const daysInMonth = new Date(year, mon, 0).getDate();
            for (let d = 1; d <= daysInMonth; d++) {
                const date = new Date(year, mon - 1, d);
                const dow  = date.getDay();
                if (dow === 6) result.saturdays.add(d);
                if (dow === 0) result.sundays.add(d);
            }
            return result;
        }
    }

    return result; // could not detect — empty sets
}

// ═══════════════════════════════════════════════════════════
//  TEXT NORMALIZATION
//  "Ñ" can arrive as one character (U+00D1) or as "N" + a combining
//  tilde (U+0303), typical of Excel / macOS / copy-pasted text. The
//  combining form renders badly in print and breaks PDF fonts, so we
//  always compose to the single-character form (NFC).
// ═══════════════════════════════════════════════════════════
export function normalizeText(s) {
    if (s == null) return '';
    return String(s)
        .normalize('NFC')
        .replace(/[\u2018\u2019\u201B]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}


// ═══════════════════════════════════════════════════════════
//  PDF-SAFE CHARACTER CHECK
//  The PDF uses the built-in Helvetica font (WinAnsi): Latin-1 letters
//  (incl. Ñ ñ á é í ó ú ü) plus a few punctuation marks. Anything else
//  (emoji, Ł, Ğ, Cyrillic, Chinese, look-alike letters…) cannot be drawn
//  and corrupts the whole text, so we detect it and warn the user.
// ═══════════════════════════════════════════════════════════
const WINANSI_EXTRA = new Set([...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ']);

export function isPdfSafeChar(ch) {
    const c = ch.codePointAt(0);
    return (c >= 0x20 && c <= 0x7E) || (c >= 0xA0 && c <= 0xFF) || WINANSI_EXTRA.has(ch);
}

// Returns the unique unsupported characters found in `text` ([] if all fine).
export function findUnsupportedChars(text) {
    const bad = new Set();
    for (const ch of normalizeText(text)) if (!isPdfSafeChar(ch)) bad.add(ch);
    return [...bad];
}

// Replaces unsupported characters with "?" so the PDF never gets garbled text.
export function pdfSafe(text) {
    let out = '';
    for (const ch of normalizeText(text)) out += isPdfSafeChar(ch) ? ch : '?';
    return out;
}

// Human-readable list, e.g. "😀 (U+1F600), Ł"
export function describeChars(chars) {
    return chars.map(ch => {
        const cp = ch.codePointAt(0);
        const visible = !/[\p{M}\p{Cf}\p{Cc}\uFE00-\uFE0F]/u.test(ch);
        return visible && cp > 0x2000 ? `${ch} (U+${cp.toString(16).toUpperCase()})`
             : visible ? ch : `U+${cp.toString(16).toUpperCase()}`;
    }).join(', ');
}

// Scans every field that ends up on a DTR. Returns [{ who, field, value, chars }]
export function findTextIssues({ beneficiaries, idPrefix, periodsText, verifier, verifierTitle, office, pesoManager, pesoDesignation }) {
    const issues = [];
    const check = (who, field, value) => {
        const chars = findUnsupportedChars(value);
        if (chars.length) issues.push({ who, field, value: normalizeText(value), chars });
    };
    beneficiaries.forEach((b, i) => {
        const who = b.name || `Row ${i + 1}`;
        check(who, 'Name', b.name);
        check(who, 'Address', b.address);
        check(who, 'TUPAD ID', b.idSuffix);
        check(who, 'PESO Manager', b.pesoManager);
        check(who, 'Designation', b.pesoDesignation);
    });
    check('Settings', 'ID prefix', idPrefix);
    check('Settings', 'Period', periodsText);
    check('Settings', 'PESO Manager', pesoManager);
    check('Settings', 'Designation', pesoDesignation);
    check('Settings', 'Verifier', verifier);
    check('Settings', 'Verifier title', verifierTitle);
    check('Settings', 'Office', office);
    return issues;
}

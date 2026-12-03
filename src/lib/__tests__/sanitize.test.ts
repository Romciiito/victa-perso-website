import { describe, it, expect } from 'vitest';
import { sanitizeFormString, sanitizeSingleLine, isValidEmail } from '../sanitize';

/**
 * `hasLoneSurrogate` walks the UTF-16 code units of a string and flags any
 * high surrogate not immediately followed by its low surrogate, or any low
 * surrogate not immediately preceded by its high surrogate — i.e. a string
 * that would fail to round-trip through TextEncoder/JSON/Postgres `text`
 * cleanly. This is the exact defect P2-01 describes: `sanitizeFormString`
 * used to `.slice(0, maxLen)` on raw UTF-16 code units, which can cut an
 * astral character (e.g. an emoji) directly between its two surrogates.
 */
function hasLoneSurrogate(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i++; // skip the matched low surrogate
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true; // low surrogate with no preceding high surrogate
    }
  }
  return false;
}

describe('sanitizeFormString', () => {
  it('never truncates in the middle of a surrogate pair (P2-01)', () => {
    // 4 ASCII chars + one astral emoji (2 UTF-16 code units) + 4 more ASCII —
    // truncating at the raw UTF-16 boundary of maxLen=5 used to land exactly
    // on the emoji's high surrogate.
    const raw = 'aaaa\u{1F600}bbbb';
    const result = sanitizeFormString(raw, 5);
    expect(hasLoneSurrogate(result)).toBe(false);
  });

  it('keeps the whole astral character rather than dropping it or splitting it', () => {
    const raw = 'aaaa\u{1F600}bbbb';
    const result = sanitizeFormString(raw, 5);
    expect(result).toBe('aaaa\u{1F600}');
  });

  it('bounds the result to maxLen Unicode code points, not UTF-16 units', () => {
    const raw = 'aaaa\u{1F600}bbbb';
    const result = sanitizeFormString(raw, 5);
    expect(Array.from(result).length).toBeLessThanOrEqual(5);
  });

  it('is a no-op truncation-wise when the string is already short enough', () => {
    expect(sanitizeFormString('hello', 100)).toBe('hello');
  });

  it('still trims and truncates plain ASCII the same as before (regression check)', () => {
    expect(sanitizeFormString('  hello world  ', 5)).toBe('hello');
  });

  it('still strips HTML tags and ASCII control characters', () => {
    expect(sanitizeFormString('<b>hi</b>\x01there', 100)).toBe('hithere');
  });

  it('returns an empty string for non-string input', () => {
    // @ts-expect-error — exercising the runtime guard against non-string input
    expect(sanitizeFormString(null, 10)).toBe('');
  });
});

describe('isValidEmail', () => {
  it('accepts a normal address', () => {
    expect(isValidEmail('jan@example.com')).toBe(true);
  });

  it('rejects newline/null-byte injection attempts', () => {
    expect(isValidEmail('jan@example.com\nBcc: evil@example.com')).toBe(false);
    expect(isValidEmail('jan@example.com\x00')).toBe(false);
  });
});

describe('sanitizeSingleLine', () => {
  it('CRLF, LF a CR se sloučí na jednu mezeru', () => {
    expect(sanitizeSingleLine('Jan\r\nBcc: x', 100)).toBe('Jan Bcc: x');
    expect(sanitizeSingleLine('Jan\nTo: x', 100)).toBe('Jan To: x');
    expect(sanitizeSingleLine('Jan\rX', 100)).toBe('Jan X');
    expect(sanitizeSingleLine('a\r\n\r\n\nb', 100)).toBe('a b');
  });

  it('tabulátory a U+2028 / U+2029 / U+0085 se sloučí na mezeru', () => {
    expect(sanitizeSingleLine('a\tb', 100)).toBe('a b');
    expect(sanitizeSingleLine('a\u2028b\u2029c\u0085d', 100)).toBe('a b c d');
  });

  it('výsledek nikdy neobsahuje CR/LF ani oddělovače řádků', () => {
    const out = sanitizeSingleLine('\n\r x \u2028\t y \r\n', 100);
    expect(out).toBe('x y');
    expect(out).not.toMatch(/[\r\n\t\u2028\u2029\u0085]/);
  });

  it('běžné jméno zůstává beze změny', () => {
    expect(sanitizeSingleLine('Jan Novák', 100)).toBe('Jan Novák');
  });

  it('stále stripuje HTML jako sanitizeFormString', () => {
    expect(sanitizeSingleLine('<b>Jan</b>', 100)).toBe('Jan');
  });

  it('respektuje maxLen a nerozseká emoji', () => {
    expect(sanitizeSingleLine('abcdefgh', 5)).toBe('abcde');
    const out = sanitizeSingleLine('abcd😀efgh', 5);
    expect(out).toBe('abcd😀');
    expect(hasLoneSurrogate(out)).toBe(false);
  });

  it('nestringový vstup → prázdný řetězec', () => {
    expect(sanitizeSingleLine(undefined as unknown as string, 10)).toBe('');
  });
});

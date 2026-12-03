import { describe, it, expect, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { contactConfirmationEmailHtml } = await import('../email-html');

describe('contactConfirmationEmailHtml — bez odráženého obsahu', () => {
  const NAME_MARKER = 'ZZNAME_MARKER_7431';
  const MESSAGE_MARKER = 'ZZMSG_MARKER_9120';

  it.each(['cs', 'en'] as const)('(%s) nenese jméno ani zprávu, i když je volající předá', (locale) => {
    // Cast: kdyby někdo parametry vrátil, test musí selhat, ne se nezkompilovat.
    const html = contactConfirmationEmailHtml({
      locale,
      name: NAME_MARKER,
      message: MESSAGE_MARKER,
    } as unknown as { locale: 'cs' | 'en' });
    expect(html).not.toContain(NAME_MARKER);
    expect(html).not.toContain(MESSAGE_MARKER);
    expect(html).not.toContain('<blockquote');
  });

  it('používá fixní nadpis a ponechává kontaktní řádek', () => {
    const cs = contactConfirmationEmailHtml({ locale: 'cs' });
    expect(cs).toContain('Děkujeme — zprávu máme');
    expect(cs).toContain('mailto:');
    const en = contactConfirmationEmailHtml({ locale: 'en' });
    expect(en).toContain("Thanks — we've got your message");
  });
});

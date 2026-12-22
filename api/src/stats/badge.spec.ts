import { BADGE_COLORS, renderBadge, uptimeColor } from './badge.js';

describe('renderBadge', () => {
  it('draws label and message with an accessible title', () => {
    const svg = renderBadge('Payments API', 'up', BADGE_COLORS.good);
    expect(svg).toMatch(/^<svg [^>]*role="img" aria-label="Payments API: up">/);
    expect(svg).toContain('<title>Payments API: up</title>');
    expect(svg).toContain(`fill="${BADGE_COLORS.good}"`);
    expect(svg).toContain('>Payments API</text>');
  });

  it('escapes monitor names, so a name cannot inject markup', () => {
    const svg = renderBadge('<script>"a" & \'b\'', 'up', BADGE_COLORS.good);
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;&quot;a&quot; &amp; &apos;b&apos;');
  });

  it('grows with the text', () => {
    const width = (svg: string) => Number(/width="(\d+)"/.exec(svg)![1]);
    expect(width(renderBadge('a', 'up', '#000'))).toBeLessThan(
      width(renderBadge('a much longer label', 'up', '#000')),
    );
  });
});

describe('uptimeColor', () => {
  it.each([
    [100, BADGE_COLORS.good],
    [99.9, BADGE_COLORS.good],
    [99.5, BADGE_COLORS.warning],
    [98, BADGE_COLORS.critical],
    [null, BADGE_COLORS.neutral],
  ])('%s %% is %s', (pct, color) => {
    expect(uptimeColor(pct)).toBe(color);
  });
});

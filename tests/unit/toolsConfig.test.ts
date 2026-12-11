import { describe, expect, it } from 'vitest';
import { TOOL_CONFIGS, TOOLS } from '../../src/config/tools';

describe('tool pages', () => {
  it('defines exactly the seven planned routes with unique paths and SEO text', () => {
    expect(Object.fromEntries(TOOLS.map(({ key, route }) => [key, route]))).toEqual({
      home: '/',
      discord: '/compress-gif-for-discord',
      slack: '/compress-gif-for-slack',
      'target-size': '/compress-gif-to-target-size',
      crop: '/crop-gif-online',
      speed: '/change-gif-speed',
      extractor: '/gif-frame-extractor',
    });
    for (const field of ['key', 'route', 'seoTitle', 'seoDescription'] as const) {
      expect(new Set(TOOLS.map((page) => page[field])).size).toBe(7);
    }
  });

  it.each(TOOLS)('$key defines actionable presets, references, FAQs, and valid related tools', (page) => {
    expect(page.navLabel && page.shortTitle && page.heroTitle && page.heroSubtitle).toBeTruthy();
    expect(page.presets.length).toBeGreaterThan(0);
    expect(new Set(page.presets.map(({ key }) => key)).size).toBe(page.presets.length);
    for (const preset of page.presets) {
      expect(preset.options || preset.targetBytes || preset.cropAspect || preset.action).toBeTruthy();
      if (preset.targetBytes !== undefined) {
        expect(Number.isInteger(preset.targetBytes)).toBe(true);
        expect(preset.targetBytes).toBeGreaterThan(0);
      }
    }
    if (page.defaultPresetKey) expect(page.presets.map(({ key }) => key)).toContain(page.defaultPresetKey);
    expect(page.specsTable.length).toBeGreaterThanOrEqual(3);
    expect(page.specsTable.every(({ label, value }) => label.length && value.length)).toBe(true);
    expect(page.faqs.length).toBeGreaterThanOrEqual(4);
    expect(page.faqs.length).toBeLessThanOrEqual(5);
    expect(page.faqs.every(({ question, answer }) => question.endsWith('?') && answer.length)).toBe(true);
    expect(page.relatedKeys.length).toBeGreaterThan(0);
    expect(new Set(page.relatedKeys).size).toBe(page.relatedKeys.length);
    for (const key of page.relatedKeys) {
      expect(Object.hasOwn(TOOL_CONFIGS, key)).toBe(true);
      expect(key).not.toBe(page.key);
    }
  });

  it('sets platform presets in whole bytes and uses emoji dimensions where applicable', () => {
    expect(TOOL_CONFIGS.discord.presets.map(({ targetBytes }) => targetBytes)).toEqual([262144, 524288, 10485760]);
    expect(TOOL_CONFIGS.discord.defaultOptions).toMatchObject({ resizeWidth: 128, resizeHeight: 128 });
    expect(TOOL_CONFIGS.slack.presets.map(({ targetBytes }) => targetBytes)).toEqual([131072, 131072]);
    expect(TOOL_CONFIGS.slack.defaultOptions).toMatchObject({ resizeWidth: 128, resizeHeight: 128 });
  });
});

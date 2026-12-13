import { createTemplate } from '@paso/shared';
import { describe, expect, it } from 'vitest';
import { identityBands, identityColors, identitySvg, stepNumberText } from './identity';

const measure = (text: string, size: number) => text.length * size * 0.5;
const slide = { sceneName: 'Mohr’s circle', stepTitle: 'The centre & the radius', number: 4, count: 9 };
const template = () => {
  const base = createTemplate('University');
  return { ...base, fields: { course: 'Strength of Materials', degree: 'Mechanical Engineering', author: 'A. Teacher', license: 'CC BY 4.0' } };
};

describe('the template identity on a slide', () => {
  it('sizes the header and the footer with the screen, within bounds', () => {
    const small = identityBands({ width: 320, height: 200 });
    const usual = identityBands({ width: 1600, height: 1000 });
    const huge = identityBands({ width: 7680, height: 4320 });
    expect(small.top).toBe(44);
    expect(small.bottom).toBe(24);
    expect(usual.top).toBeGreaterThan(small.top);
    expect(huge.top).toBe(150);
    expect(huge.bottom).toBe(72);
  });

  it('draws every field it shows, escaped, and leaves out what it hides', () => {
    const svg = identitySvg({ template: template() }, slide, { width: 1600, height: 1000 }, 'light', { measure });
    for (const text of ['Mohr’s circle', 'The centre &amp; the radius', 'Strength of Materials', 'Mechanical Engineering', 'A. Teacher', 'CC BY 4.0', '4 / 9'])
      expect(svg).toContain(text);
    expect(svg).not.toContain('The centre & the');
    const quiet = { ...template(), show: { ...template().show, course: false, license: false, stepNumber: false } };
    const hidden = identitySvg({ template: quiet }, slide, { width: 1600, height: 1000 }, 'light', { measure });
    expect(hidden).not.toContain('Strength of Materials');
    expect(hidden).not.toContain('CC BY 4.0');
    expect(hidden).not.toContain('4 / 9');
    expect(hidden).toContain('A. Teacher');
  });

  it('puts the logo in the header, on a white plate in the dark theme', () => {
    const logo = { dataUrl: 'data:image/png;base64,AAAA', width: 900, height: 360 };
    const light = identitySvg({ template: template(), logo }, slide, { width: 1600, height: 1000 }, 'light', { measure });
    const dark = identitySvg({ template: template(), logo }, slide, { width: 1600, height: 1000 }, 'dark', { measure });
    expect(light).toContain('data:image/png;base64,AAAA');
    expect(dark).toContain('data:image/png;base64,AAAA');
    expect(dark).toMatch(/<rect[^>]*fill="#ffffff"/);
  });

  it('keeps the colours readable on a dark slide', () => {
    const colours = template().colors;
    const dark = identityColors({ ...template(), colors: { ...colours, primary: '#00837b', text: '#1b1b1f' } }, 'dark');
    expect(dark.text).not.toBe('#1b1b1f');
    expect(identityColors(template(), 'light').primary).toBe(colours.primary);
  });

  it('cuts a title that does not fit, with an ellipsis', () => {
    const long = { ...slide, sceneName: 'A very long scene title '.repeat(20) };
    const svg = identitySvg({ template: template() }, long, { width: 800, height: 500 }, 'light', { measure });
    expect(svg).toContain('…');
    expect(stepNumberText(slide.number, slide.count)).toBe('4 / 9');
  });
});

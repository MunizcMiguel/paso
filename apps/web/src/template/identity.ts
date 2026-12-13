import type { Template } from '@paso/shared';
import type { Theme } from '../editor/thumbnails';

/**
 * The template's identity on a slide: a header and a footer that Paso paints over the presentation and its exports.
 * It is never part of a step, so a change reaches every scene at once and zooming never cuts it. It is drawn as one SVG
 * the size of the screen or the slide, opaque in its bands and empty between them, where the drawing goes.
 */
export type IdentityLogo = { dataUrl: string; width: number; height: number };
export type Identity = { template: Template; logo?: IdentityLogo };
/** What a slide says about where it is. */
export type SlideText = { sceneName: string; stepTitle?: string; number: number; count: number };
export type Size = { width: number; height: number };
/** The height of the header and of the footer, in the same units as the size they were worked out for. */
export type Bands = { top: number; bottom: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The bands keep their proportions on any screen: they follow the height of the largest 16:10 area that fits. */
export function identityBands(size: Size): Bands {
  const unit = Math.min(size.height, size.width * 0.625);
  return { top: Math.round(clamp(unit * 0.11, 44, 150)), bottom: Math.round(clamp(unit * 0.055, 24, 72)) };
}

export const FONT_STACKS: Record<Template['font'], string> = {
  serif: "Georgia, 'Times New Roman', Times, serif",
  sans: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
};

// ---------------------------------------------------------------------------------------------------------------------
// Colours

/** The paper of the bands: Present's own background in each theme. */
export const BAND_PAPER: Record<Theme, string> = { light: '#ffffff', dark: '#121212' };

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
const hexOf = (channels: number[]) => `#${channels.map((channel) => Math.round(clamp(channel, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
/** `hex` moved toward `other` by `amount`, from 0 to 1. */
export const mix = (hex: string, other: string, amount: number) => {
  const [a, b] = [rgb(hex), rgb(other)];
  return hexOf(a.map((channel, index) => channel + (b[index] - channel) * amount));
};
/** Relative luminance, from 0 for black to 1 for white. */
export function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The template is defined for light paper. On dark paper each colour is lightened until it reads, so a dark green title
 * stays green, and dark text turns light.
 */
export function identityColors(template: Template, theme: Theme) {
  const { primary, accent, text, muted } = template.colors;
  if (theme === 'light') return { paper: BAND_PAPER.light, primary, accent, text, muted, rule: mix(muted, '#ffffff', 0.55) };
  const lift = (hex: string, floor: number) => {
    let color = hex;
    for (let step = 0; step < 10 && luminance(color) < floor; step++) color = mix(color, '#ffffff', 0.18);
    return color;
  };
  return {
    paper: BAND_PAPER.dark, primary: lift(primary, 0.22), accent: lift(accent, 0.22),
    text: luminance(text) < 0.5 ? '#e8e8ec' : text, muted: lift(muted, 0.25), rule: '#3a3a40',
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Text

/** Measures text in pixels. The browser's own measure when it has one, an estimate otherwise. */
export type Measure = (text: string, size: number, family: string, weight?: number) => number;

let context: OffscreenCanvasRenderingContext2D | null | undefined;
export const measureText: Measure = (text, size, family, weight = 400) => {
  if (context === undefined) context = typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(1, 1).getContext('2d');
  if (!context) return text.length * size * 0.52;
  context.font = `${weight} ${size}px ${family}`;
  return context.measureText(text).width;
};

/** The text, cut with an ellipsis where it would pass `width`. */
export function fitText(text: string, width: number, size: number, family: string, measure: Measure, weight?: number) {
  if (width <= 0) return '';
  if (measure(text, size, family, weight) <= width) return text;
  let low = 0, high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (measure(`${text.slice(0, middle).trimEnd()}…`, size, family, weight) <= width) low = middle; else high = middle - 1;
  }
  return low ? `${text.slice(0, low).trimEnd()}…` : '';
}

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const n = (value: number) => Number(value.toFixed(2));

// ---------------------------------------------------------------------------------------------------------------------
// The picture

/** The step number as the slide shows it: "4 / 9". */
export const stepNumberText = (number: number, count: number) => `${number} / ${count}`;

/**
 * The header and footer for one slide, as SVG markup laid out for `size`. `pixels` sets the size it is drawn at, when
 * that differs, as for an export drawn at twice the size of the screen it stands for.
 */
export function identitySvg(identity: Identity, slide: SlideText, size: Size, theme: Theme, options: { measure?: Measure; pixels?: Size } = {}): string {
  const measure = options.measure ?? measureText;
  const pixels = options.pixels ?? size;
  const { template, logo } = identity;
  const { show, fields } = template;
  const colors = identityColors(template, theme);
  const family = FONT_STACKS[template.font];
  const { width, height } = size;
  const { top, bottom } = identityBands(size);
  const pad = top * 0.3;
  const parts: string[] = [];
  const text = (value: string, x: number, y: number, fontSize: number, fill: string, options: { weight?: number; anchor?: 'start' | 'end' } = {}) => {
    if (!value) return;
    parts.push(`<text x="${n(x)}" y="${n(y)}" font-size="${n(fontSize)}" font-weight="${options.weight ?? 400}" fill="${fill}"${options.anchor === 'end' ? ' text-anchor="end"' : ''}>${escape(value)}</text>`);
  };

  // Header
  parts.push(`<rect x="0" y="0" width="${n(width)}" height="${n(top)}" fill="${colors.paper}"/>`);
  let left = pad;
  if (show.logo && logo) {
    const logoHeight = top * 0.64;
    const logoWidth = Math.min(width * 0.3, logoHeight * (logo.width / logo.height));
    const drawnHeight = logoWidth / (logo.width / logo.height);
    const y = (top - drawnHeight) / 2;
    if (theme === 'dark') {
      // No institution has a negative logo for every case: on dark paper it sits on a light plate.
      const inset = top * 0.06;
      parts.push(`<rect x="${n(left - inset)}" y="${n(y - inset)}" width="${n(logoWidth + 2 * inset)}" height="${n(drawnHeight + 2 * inset)}" rx="${n(inset)}" fill="#ffffff"/>`);
    }
    parts.push(`<image href="${logo.dataUrl}" x="${n(left)}" y="${n(y)}" width="${n(logoWidth)}" height="${n(drawnHeight)}" preserveAspectRatio="xMidYMid meet"/>`);
    left += logoWidth + pad * 0.8;
    parts.push(`<rect x="${n(left)}" y="${n(top * 0.2)}" width="${n(Math.max(1.5, top * 0.018))}" height="${n(top * 0.6)}" fill="${colors.primary}"/>`);
    left += pad * 0.8;
  }
  const right = [show.course ? fields.course : '', show.degree ? fields.degree : ''];
  const rightSizes = [top * 0.18, top * 0.15];
  const rightWidth = Math.min(width * 0.32, Math.max(0, ...right.map((value, index) => value ? measure(value, rightSizes[index], family) : 0)));
  const titleWidth = width - left - pad - (rightWidth ? rightWidth + pad : 0);
  const titles = [
    show.sceneTitle ? { value: slide.sceneName, size: top * 0.27, fill: colors.primary, weight: 700 } : undefined,
    show.stepTitle && slide.stepTitle?.trim() ? { value: slide.stepTitle.trim(), size: top * 0.2, fill: colors.text, weight: 400 } : undefined,
  ].filter((title) => !!title);
  const baselines = titles.length === 2 ? [top * 0.47, top * 0.77] : [top * 0.6];
  titles.forEach((title, index) => text(fitText(title.value, titleWidth, title.size, family, measure, title.weight), left, baselines[index], title.size, title.fill, { weight: title.weight }));
  const rightLines = right.map((value, index) => ({ value, size: rightSizes[index], fill: index ? colors.muted : colors.text })).filter((line) => line.value);
  const rightBaselines = rightLines.length === 2 ? [top * 0.47, top * 0.74] : [top * 0.58];
  rightLines.forEach((line, index) => text(fitText(line.value, rightWidth, line.size, family, measure), width - pad, rightBaselines[index], line.size, line.fill, { anchor: 'end' }));
  const ruleHeight = Math.max(2, top * 0.035);
  parts.push(`<rect x="0" y="${n(top - ruleHeight)}" width="${n(width)}" height="${n(ruleHeight)}" fill="${colors.primary}"/>`);
  parts.push(`<rect x="0" y="${n(top - ruleHeight)}" width="${n(Math.min(width * 0.12, 220))}" height="${n(ruleHeight)}" fill="${colors.accent}"/>`);

  // Footer
  const footerTop = height - bottom;
  parts.push(`<rect x="0" y="${n(footerTop)}" width="${n(width)}" height="${n(bottom)}" fill="${colors.paper}"/>`);
  parts.push(`<rect x="0" y="${n(footerTop)}" width="${n(width)}" height="1" fill="${colors.rule}"/>`);
  const credit = [show.author ? fields.author.trim() : '', show.license ? fields.license.trim() : ''].filter(Boolean).join(' · ');
  const footerSize = bottom * 0.36;
  const baseline = footerTop + bottom * 0.62;
  // The middle of the footer stays free: Present shows its step indicator there.
  text(fitText(credit, width * 0.38, footerSize, family, measure), pad, baseline, footerSize, colors.muted);
  if (show.stepNumber) text(stepNumberText(slide.number, slide.count), width - pad, baseline, bottom * 0.4, colors.primary, { weight: 600, anchor: 'end' });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(pixels.width)}" height="${n(pixels.height)}" viewBox="0 0 ${n(width)} ${n(height)}" font-family="${escape(family)}">${parts.join('')}</svg>`;
}

/** The same picture as a URL an `<img>` or a canvas can load. */
export const identityUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

import { z } from 'zod';
import {
  SCHEMA_VERSION, idSchema, schemaVersionSchema, stepSchema,
  type ExcalidrawElement, type Step,
} from './format.js';

/**
 * A workspace template: an identity that Paso paints over every slide (header and footer, never stored in the steps),
 * and step layouts, which are sample slides with named Excalidraw frames as zones.
 *
 * Both live in a reserved project per workspace, kept in a hidden folder like the loose diagrams:
 *
 *   <workspace>/.template/
 *     project.json        id "_template"
 *     template.json       the identity (this schema)
 *     assets/<fileId>.<ext>   the logo, and any image a layout uses
 *     scenes/<sceneId>/steps/<stepId>.json   one step per layout
 *
 * Every project of the workspace takes the template unless it is listed in `excludedProjectIds`.
 */
export const TEMPLATE_PROJECT_ID = '_template';
/** The reserved project's folder inside the workspace. A leading dot hides it, and it is not a valid project ID. */
export const TEMPLATE_PROJECT_FOLDER = '.template';
/** The reserved project's `name`, for anyone reading `project.json`. The app never lists it as a project. */
export const TEMPLATE_PROJECT_NAME = 'Template';
/** The name of the scene that holds the layouts, one step each. */
export const TEMPLATE_LAYOUTS_SCENE_NAME = 'Layouts';
/** The identity document, inside the reserved project's folder. */
export const TEMPLATE_FILE = 'template.json';

export const isTemplateProject = (id: string | null | undefined) => id === TEMPLATE_PROJECT_ID;

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'A colour is #RRGGBB.');
const lineSchema = z.string().max(200);

export const TEMPLATE_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'] as const;

/** The logo is an asset of the reserved project. Its size in pixels keeps its proportions in every header. */
export const templateLogoSchema = z.object({
  fileId: idSchema,
  path: z.string().regex(/^assets\/[A-Za-z0-9_-]{1,128}\.[a-z0-9]+$/),
  mimeType: z.enum(TEMPLATE_LOGO_TYPES),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
}).strict().refine((logo) => logo.path.startsWith(`assets/${logo.fileId}.`), { message: 'The logo path must use its fileId as the filename.', path: ['path'] });

/** Colours with a meaning. Titles and rules use `primary`; `accent` marks highlights; `muted` is for secondary text. */
export const templateColorsSchema = z.object({
  primary: hexColorSchema,
  accent: hexColorSchema,
  text: hexColorSchema,
  muted: hexColorSchema,
}).strict();

/** Text for the header and footer. Scene and step titles come from each scene and step. */
export const templateFieldsSchema = z.object({
  course: lineSchema,
  degree: lineSchema,
  author: lineSchema,
  license: lineSchema,
}).strict();

/** Which parts of the identity each slide shows. */
export const templateShowSchema = z.object({
  logo: z.boolean(),
  sceneTitle: z.boolean(),
  stepTitle: z.boolean(),
  course: z.boolean(),
  degree: z.boolean(),
  author: z.boolean(),
  license: z.boolean(),
  stepNumber: z.boolean(),
}).strict();

/** `serif` and `sans` name font stacks the system already has, so the identity needs no font files. */
export const TEMPLATE_FONTS = ['serif', 'sans'] as const;

export const templateSchema = z.object({
  schemaVersion: schemaVersionSchema,
  name: z.string().trim().min(1).max(120),
  logo: templateLogoSchema.optional(),
  colors: templateColorsSchema,
  font: z.enum(TEMPLATE_FONTS),
  fields: templateFieldsSchema,
  show: templateShowSchema,
  excludedProjectIds: z.array(idSchema).max(1000),
}).strict();

export type Template = z.infer<typeof templateSchema>;
export type TemplateLogo = z.infer<typeof templateLogoSchema>;
export type TemplateColors = z.infer<typeof templateColorsSchema>;

export function parseTemplate(input: unknown): Template {
  return templateSchema.parse(input);
}

/** A neutral starting point: every field shown, nothing filled in. */
export function createTemplate(name: string, options: Partial<Omit<Template, 'schemaVersion' | 'name'>> = {}): Template {
  return templateSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    name,
    colors: { primary: '#1b1b1f', accent: '#2f6fde', text: '#1b1b1f', muted: '#6b6b76' },
    font: 'sans',
    fields: { course: '', degree: '', author: '', license: '' },
    show: { logo: true, sceneTitle: true, stepTitle: true, course: true, degree: true, author: true, license: true, stepNumber: true },
    excludedProjectIds: [],
    ...options,
  });
}

/** Whether a project's slides take the template. The reserved projects themselves never do. */
export function templateApplies(template: Template | null | undefined, projectId: string): template is Template {
  return !!template && projectId !== TEMPLATE_PROJECT_ID && !template.excludedProjectIds.includes(projectId);
}

// ---------------------------------------------------------------------------------------------------------------------
// Layouts and zones

/** A zone is a named Excalidraw frame in a layout. Its name says what goes in it, such as "figure" or "formulas". */
export type TemplateZone = { name: string; x: number; y: number; width: number; height: number };
export type TemplateLayout = { id: string; title: string; zones: TemplateZone[] };

/** Marks a frame that a step took from a layout: it guides the editor and is hidden in Present and the exports. */
export type ZoneMark = { layoutId: string; zone: string };

type Fields = Record<string, unknown>;
const field = (element: ExcalidrawElement) => element as unknown as Fields;
const isFrame = (element: ExcalidrawElement) => element.type === 'frame' || element.type === 'magicframe';
const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value);

/** The live, named frames of a drawing, in drawing order. A name is trimmed; frames without one are not zones. */
export function templateZones(elements: readonly ExcalidrawElement[]): TemplateZone[] {
  const zones: TemplateZone[] = [];
  for (const element of elements) {
    if (element.isDeleted || !isFrame(element)) continue;
    const { name, x, y, width, height } = field(element);
    if (typeof name !== 'string' || !name.trim() || !finite(x) || !finite(y) || !finite(width) || !finite(height)) continue;
    zones.push({ name: name.trim(), x: x as number, y: y as number, width: width as number, height: height as number });
  }
  return zones;
}

/** The zone of that name, compared without case. */
export function findZone(elements: readonly ExcalidrawElement[], name: string) {
  const wanted = name.trim().toLowerCase();
  return templateZones(elements).find((zone) => zone.name.toLowerCase() === wanted);
}

export function zoneMark(element: ExcalidrawElement): ZoneMark | undefined {
  const data = field(element).customData;
  if (!data || typeof data !== 'object') return;
  const mark = (data as { pasoZone?: Partial<ZoneMark> }).pasoZone;
  return mark && typeof mark.layoutId === 'string' && typeof mark.zone === 'string' ? { layoutId: mark.layoutId, zone: mark.zone } : undefined;
}

/** A frame that came from a layout. */
export const isZoneGuide = (element: ExcalidrawElement) => isFrame(element) && !!zoneMark(element);

/**
 * The drawing as Present and the exports show it: without the zone frames, which only guide the editor. Elements
 * inside such a frame are released from it, so the frame neither clips them nor leaves a dangling reference.
 */
export function withoutZoneGuides<Element extends ExcalidrawElement>(elements: readonly Element[]): Element[] {
  const guides = new Set(elements.filter(isZoneGuide).map((element) => element.id));
  if (!guides.size) return [...elements];
  return elements.filter((element) => !guides.has(element.id)).map((element) => {
    const frameId = field(element).frameId;
    return typeof frameId === 'string' && guides.has(frameId) ? { ...element, frameId: null } : element;
  });
}

/** A layout as tools and the app describe it: its step ID, its title and its zones. */
export function describeLayout(step: Step): TemplateLayout {
  return { id: step.id, title: step.title?.trim() || 'Untitled layout', zones: templateZones(step.elements) };
}

/**
 * The content of a new step made from a layout: a copy of the layout's drawing, background and images, with its
 * frames marked as zone guides. Element IDs are kept, as when a step is duplicated. The layout's own title and notes
 * are not copied: they describe the layout, not the new step.
 */
export function stepFromLayout(layout: Step): Pick<Step, 'elements' | 'appState' | 'files' | 'camera'> {
  const elements = structuredClone(layout.elements).map((element) => {
    if (!isFrame(element) || element.isDeleted) return element;
    const { name, customData } = field(element);
    const zone = typeof name === 'string' ? name.trim() : '';
    if (!zone) return element;
    const data = customData && typeof customData === 'object' ? customData as Fields : {};
    return { ...element, customData: { ...data, pasoZone: { layoutId: layout.id, zone } } };
  });
  return stepSchema.pick({ elements: true, appState: true, files: true, camera: true }).parse({
    elements, appState: structuredClone(layout.appState), files: structuredClone(layout.files),
    ...(layout.camera ? { camera: structuredClone(layout.camera) } : {}),
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Default layouts

/** The body of a slide the default layouts are drawn for, in canvas units. 16:10 minus a header and a footer. */
export const LAYOUT_BODY = { width: 1600, height: 830 } as const;

type Box = [number, number, number, number];
const DEFAULT_LAYOUTS: { id: string; title: string; zones: [string, Box][] }[] = [
  { id: 'layout-cover', title: 'Cover', zones: [['title', [100, 220, 1400, 220]], ['subtitle', [100, 470, 1400, 140]]] },
  { id: 'layout-figure-formulas', title: 'Figure + formulas', zones: [['figure', [40, 40, 960, 750]], ['formulas', [1040, 40, 520, 750]]] },
  { id: 'layout-figure-notes', title: 'Figure + notes', zones: [['figure', [40, 40, 1000, 750]], ['notes', [1080, 40, 480, 750]]] },
  { id: 'layout-data-figure', title: 'Data + figure', zones: [['data', [40, 40, 520, 750]], ['figure', [600, 40, 960, 750]]] },
  { id: 'layout-summary', title: 'Summary', zones: [['summary', [100, 60, 1400, 710]]] },
];

let nonce = 0x5a50;
const nextNonce = () => (nonce = (nonce * 48_271) % 2_147_483_647);

/** A complete Excalidraw frame element, as the editor would save it. */
export function frameElement(id: string, name: string, [x, y, width, height]: Box, index: string): ExcalidrawElement {
  return {
    id, type: 'frame', name, x, y, width, height, angle: 0,
    strokeColor: '#bbb', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid',
    roughness: 0, opacity: 100, groupIds: [], frameId: null, index, roundness: null,
    seed: nextNonce(), version: 1, versionNonce: nextNonce(), isDeleted: false, boundElements: null,
    updated: 1, link: null, locked: false,
  } as ExcalidrawElement;
}

/** The layouts a new template starts with: their IDs, titles and zones. */
export function defaultLayoutSteps(): Step[] {
  return DEFAULT_LAYOUTS.map(({ id, title, zones }) => stepSchema.parse({
    schemaVersion: SCHEMA_VERSION, id, title,
    speakerNotes: `Zones: ${zones.map(([name]) => name).join(', ')}.`,
    elements: zones.map(([name, box], index) => frameElement(`${id}-${name}`, name, box, `a${index}`)),
    appState: { viewBackgroundColor: '#ffffff' },
    files: {},
  }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Template files

/**
 * How an agent uses the workspace template, in the board tools' own words. It is part of the board MCP's instructions
 * and of the instructions of harnesses that do not read them.
 */
export const TEMPLATE_AGENT_GUIDE = 'The workspace may have a template: call read_template before building a new explanation. Paso draws its header and footer (logo, course, titles, step number) on every slide itself, so never draw them. Its layouts are slide types whose zones are named frames. Propose an outline in chat first, one line per step with its title and layout, and wait for the person to approve it. Then create the skeleton with create_step for each step, passing title, layoutId and speakerNotes, and draw each step, placing elements with zone and x/y measured from the zone. Keep each zone\'s content inside it, and use the zones for what their names say.';

export const TEMPLATE_BUNDLE_FORMAT = 'paso-template';

/** A template as one file, to share it or move it to another workspace: identity, layouts and their images. */
export const templateBundleSchema = z.object({
  format: z.literal(TEMPLATE_BUNDLE_FORMAT),
  schemaVersion: schemaVersionSchema,
  template: templateSchema,
  layouts: z.array(stepSchema).max(100),
  /** Base64 bytes of each asset, by its path in the reserved project (`assets/<fileId>.<ext>`). */
  assets: z.record(z.string().regex(/^assets\/[A-Za-z0-9_-]{1,128}\.[a-z0-9]+$/), z.string().max(30_000_000)),
}).strict();

export type TemplateBundle = z.infer<typeof templateBundleSchema>;

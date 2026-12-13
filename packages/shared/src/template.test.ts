import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  createTemplate, defaultLayoutSteps, describeLayout, findZone, frameElement, parseProject, parseScene, parseStep, parseTemplate,
  stepFromLayout, TEMPLATE_PROJECT_ID, templateApplies, templateSchema, templateZones, validateProjectTree, withoutZoneGuides,
  type ExcalidrawElement,
} from './index.js';

const box = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, type: 'rectangle', version: 1, versionNonce: 1, isDeleted: false, x: 0, y: 0, width: 10, height: 10, ...extra }) as ExcalidrawElement;

describe('templates', () => {
  it('start with every field shown and nothing filled in, and refuse unknown keys', () => {
    const template = createTemplate('Universidad de Oviedo');
    expect(template.show).toEqual({ logo: true, sceneTitle: true, stepTitle: true, course: true, degree: true, author: true, license: true, stepNumber: true });
    expect(templateSchema.safeParse({ ...template, footer: 'x' }).success).toBe(false);
    expect(templateSchema.safeParse({ ...template, colors: { ...template.colors, primary: '#00837' } }).success).toBe(false);
  });

  it('apply to every project but the excluded ones and the template itself', () => {
    const template = createTemplate('T', { excludedProjectIds: ['private'] });
    expect(templateApplies(template, 'mohr')).toBe(true);
    expect(templateApplies(template, 'private')).toBe(false);
    expect(templateApplies(template, '_template')).toBe(false);
    expect(templateApplies(null, 'mohr')).toBe(false);
  });
});

describe('layouts and zones', () => {
  it('ship as valid steps whose named frames are their zones', () => {
    const layouts = defaultLayoutSteps();
    for (const layout of layouts) expect(parseStep(layout)).toEqual(layout);
    expect(layouts.map((layout) => describeLayout(layout).zones.map((zone) => zone.name))).toEqual([
      ['title', 'subtitle'], ['figure', 'formulas'], ['figure', 'notes'], ['data', 'figure'], ['summary'],
    ]);
  });

  it('are found by name without case, and only among live, named frames', () => {
    const elements = [
      frameElement('a', ' Formulas ', [10, 20, 300, 400], 'a0'),
      { ...frameElement('b', 'figure', [0, 0, 1, 1], 'a1'), isDeleted: true },
      frameElement('c', '', [0, 0, 1, 1], 'a2'),
      box('d'),
    ];
    expect(templateZones(elements)).toEqual([{ name: 'Formulas', x: 10, y: 20, width: 300, height: 400 }]);
    expect(findZone(elements, 'formulas')).toMatchObject({ x: 10, y: 20 });
    expect(findZone(elements, 'figure')).toBeUndefined();
  });

  it('give a new step the layout\'s drawing, with its frames marked as guides', () => {
    const [cover] = defaultLayoutSteps();
    const content = stepFromLayout(cover);
    expect(content.elements.map((element) => element.id)).toEqual(cover.elements.map((element) => element.id));
    expect((content.elements[0] as Record<string, unknown>).customData).toEqual({ pasoZone: { layoutId: 'layout-cover', zone: 'title' } });
    expect((cover.elements[0] as Record<string, unknown>).customData).toBeUndefined();
    expect(content).not.toHaveProperty('title');
  });

  it('are hidden for Present and the exports, and release what was inside them', () => {
    const content = stepFromLayout({ ...defaultLayoutSteps()[1], elements: [...defaultLayoutSteps()[1].elements, box('inside', { frameId: 'layout-figure-formulas-figure' })] });
    const shown = withoutZoneGuides([...content.elements, frameElement('own', 'mine', [0, 0, 5, 5], 'b0')]);
    expect(shown.map((element) => element.id)).toEqual(['inside', 'own']);
    expect((shown[0] as Record<string, unknown>).frameId).toBeNull();
  });
});

describe('the Mohr example workspace on disk', () => {
  const root = new URL('../../../examples/mohr-uniovi/workspace/', import.meta.url);
  const readJson = async (url: URL): Promise<unknown> => JSON.parse(await readFile(url, 'utf8'));
  async function scene(projectRoot: URL) {
    const project = parseProject(await readJson(new URL('project.json', projectRoot)));
    const sceneRoot = new URL(`scenes/${project.sceneIds[0]}/`, projectRoot);
    const document = parseScene(await readJson(new URL('scene.json', sceneRoot)));
    const steps = await Promise.all(document.stepIds.map(async (id) => parseStep(await readJson(new URL(`steps/${id}.json`, sceneRoot)))));
    for (const step of steps) for (const asset of Object.values(step.files)) expect((await readFile(new URL(asset.path, projectRoot))).length).toBeGreaterThan(0);
    validateProjectTree({ project, scenes: [{ scene: document, steps }] });
    return { project, steps };
  }

  it('has a valid template with its logo and the default layouts', async () => {
    const template = parseTemplate(await readJson(new URL('.template/template.json', root)));
    expect(template.name).toBe('Universidad de Oviedo');
    expect((await readFile(new URL(`.template/${template.logo!.path}`, root))).length).toBeGreaterThan(0);
    const { project, steps } = await scene(new URL('.template/', root));
    expect(project.id).toBe(TEMPLATE_PROJECT_ID);
    expect(steps.map((step) => step.id)).toEqual(defaultLayoutSteps().map((step) => step.id));
  });

  it('builds the explanation from layouts: every step keeps its zones as guides, and no drawing sits in a frame', async () => {
    const { steps } = await scene(new URL('mohr-uniovi/', root));
    expect(steps).toHaveLength(10);
    for (const step of steps) {
      const guides = step.elements.filter((element) => element.type === 'frame');
      expect(guides.length).toBeGreaterThan(0);
      expect(guides.every((guide) => withoutZoneGuides([guide]).length === 0)).toBe(true);
      expect(step.elements.every((element) => !element.frameId)).toBe(true);
    }
    expect(templateZones(steps[0].elements).map((zone) => zone.name)).toEqual(['title', 'subtitle']);
    expect(templateZones(steps[1].elements).map((zone) => zone.name)).toEqual(['figure', 'formulas']);
  });
});

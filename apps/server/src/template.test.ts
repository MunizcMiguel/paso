import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createTemplate, type Template, type TemplateBundle } from '@paso/shared';
import { startServer } from './server.js';

type Service = Awaited<ReturnType<typeof startServer>>;
const token = 'template-test-token-with-at-least-32-characters';
let root: string;
let dataDir: string;
let service: Service;

const start = async () => {
  service = await startServer({
    dataDir, workspacesPath: join(root, 'app', 'workspaces.json'), runsDir: join(root, 'app', 'runs'),
    port: 0, sessionToken: token, pollIntervalMs: 50, openFolder: async () => {},
    agent: { workDir: join(root, 'app', 'agent-workspace'), sessionsPath: join(root, 'app', 'agent-sessions.json') },
    harnessRegistryPath: join(root, 'app', 'harnesses.json'),
  });
};
async function api<T = any>(path: string, method = 'GET', input?: unknown, revision?: string) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const response = await fetch(`${service.url}${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(revision ? { 'If-Match': `"${revision}"` } : {}) },
    body: input === undefined ? undefined : JSON.stringify(input),
  });
  return { status: response.status, data: (response.status === 204 ? null : await response.json()) as T };
}
const logoBytes = Buffer.from('logo-bytes-standing-in-for-a-png');
const uploadLogo = () => fetch(`${service.url}/api/projects/_template/assets/logo.png`, {
  method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: logoBytes,
});
const uniovi = (): Template => createTemplate('Universidad de Oviedo', {
  logo: { fileId: 'logo', path: 'assets/logo.png', mimeType: 'image/png', width: 902, height: 361 },
  colors: { primary: '#00837b', accent: '#00a0d8', text: '#1b1b1f', muted: '#9c9e9f' },
  font: 'serif',
  fields: { course: 'Resistencia de Materiales', degree: 'Grado en Ingeniería Mecánica', author: 'Autor', license: 'MIT' },
});
const hidden = () => join(dataDir, '.template');

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'paso-template-')));
  dataDir = join(root, 'app', 'projects');
  await start();
});
afterEach(async () => {
  await service.close();
  await rm(root, { recursive: true, force: true });
});

describe('the workspace template', () => {
  it('is null until it is saved, then lives in a hidden folder that is never listed as a project', async () => {
    expect((await api('/api/template')).data).toMatchObject({ template: null, revision: null, layouts: [] });
    expect((await uploadLogo()).status).toBe(200);
    const saved = await api('/api/template', 'PUT', uniovi());
    expect(saved.status).toBe(200);
    expect(existsSync(join(hidden(), 'template.json'))).toBe(true);
    expect(existsSync(join(hidden(), 'assets', 'logo.png'))).toBe(true);
    expect(existsSync(join(dataDir, '_template'))).toBe(false);
    expect(JSON.parse(await readFile(join(hidden(), 'template.json'), 'utf8'))).toEqual(uniovi());
    expect((await api('/api/projects')).data.projects).toEqual([]);
    const read = await api('/api/template');
    expect(read.data.template).toEqual(uniovi());
    expect(read.data.revision).toBe(saved.data.revision);
  });

  it('starts with the default layouts, each with its named zones', async () => {
    await api('/api/template', 'PUT', uniovi());
    const { layouts, layoutsSceneId } = (await api('/api/template')).data;
    expect(layoutsSceneId).toEqual(expect.any(String));
    expect(layouts.map((layout: { title: string }) => layout.title)).toEqual(['Cover', 'Figure + formulas', 'Figure + notes', 'Data + figure', 'Summary']);
    expect(layouts[1].zones.map((zone: { name: string }) => zone.name)).toEqual(['figure', 'formulas']);
    expect(layouts[1].zones[0]).toMatchObject({ x: 40, y: 40, width: 960, height: 750 });
    // The layouts are ordinary steps of the reserved project, edited like any other.
    const steps = await api(`/api/projects/_template/scenes/${layoutsSceneId}/steps`);
    expect(steps.data.steps).toHaveLength(5);
  });

  it('replaces the identity only with its current revision, and keeps the layouts when it is deleted', async () => {
    const first = await api('/api/template', 'PUT', uniovi());
    expect((await api('/api/template', 'PUT', { ...uniovi(), name: 'Otra' })).status).toBe(428);
    expect((await api('/api/template', 'PUT', { ...uniovi(), name: 'Otra' }, 'stale')).status).toBe(409);
    const second = await api('/api/template', 'PUT', { ...uniovi(), name: 'Otra' }, first.data.revision);
    expect(second.status).toBe(200);
    expect((await api('/api/template')).data.template.name).toBe('Otra');
    expect((await api('/api/template', 'DELETE', undefined, second.data.revision)).status).toBe(204);
    const after = (await api('/api/template')).data;
    expect(after.template).toBeNull();
    expect(after.layouts).toHaveLength(5);
  });

  it('refuses an invalid identity and the reserved project as an ordinary project', async () => {
    expect((await api('/api/template', 'PUT', { ...uniovi(), colors: { ...uniovi().colors, primary: 'green' } })).status).toBe(400);
    expect((await api('/api/template', 'PUT', { ...uniovi(), extra: true })).status).toBe(400);
    expect((await api('/api/projects', 'POST', { id: '_template', name: 'No' })).status).toBe(409);
    await api('/api/template', 'PUT', uniovi());
    const project = await api('/api/projects/_template');
    expect((await api('/api/projects/_template', 'PATCH', { name: 'No' }, project.data.revision)).status).toBe(400);
    expect((await api('/api/projects/_template', 'DELETE', undefined, project.data.revision)).status).toBe(400);
    expect((await api('/api/projects/_template/reveal', 'POST')).status).toBe(404);
  });

  it('makes a project step from a layout: its zones become guides, and its images the project\'s own', async () => {
    await api('/api/template', 'PUT', uniovi());
    const { layouts } = (await api('/api/template')).data;
    await api('/api/projects', 'POST', { id: 'mohr', name: 'Mohr' });
    await api('/api/projects/mohr/scenes', 'POST', { id: 'scene', name: 'Círculo de Mohr' });
    const created = await api('/api/projects/mohr/scenes/scene/steps', 'POST', { layoutId: layouts[1].id, title: '2 · Datos', speakerNotes: 'Notas' });
    expect(created.status).toBe(201);
    const step = created.data.document;
    expect(step).toMatchObject({ title: '2 · Datos', speakerNotes: 'Notas' });
    expect(step.elements.map((element: { type: string; name: string }) => [element.type, element.name])).toEqual([['frame', 'figure'], ['frame', 'formulas']]);
    expect(step.elements[0].customData).toEqual({ pasoZone: { layoutId: layouts[1].id, zone: 'figure' } });
    expect((await api('/api/projects/mohr/scenes/scene/steps', 'POST', { layoutId: 'missing' })).status).toBe(404);
  });

  it('copies a layout\'s images into the project when a step is made from it', async () => {
    await uploadLogo();
    await api('/api/template', 'PUT', uniovi());
    const { layoutsSceneId } = (await api('/api/template')).data;
    const image = { id: 'stamp', type: 'image', version: 1, versionNonce: 1, isDeleted: false, fileId: 'logo', x: 0, y: 0, width: 90, height: 36 };
    const layout = await api(`/api/projects/_template/scenes/${layoutsSceneId}/steps`, 'POST', {
      id: 'stamped', title: 'Stamped', elements: [image], files: { logo: { path: 'assets/logo.png', mimeType: 'image/png', created: 1 } },
    });
    expect(layout.status).toBe(201);
    await api('/api/projects', 'POST', { id: 'mohr', name: 'Mohr' });
    await api('/api/projects/mohr/scenes', 'POST', { id: 'scene', name: 'Escena' });
    expect((await api('/api/projects/mohr/scenes/scene/steps', 'POST', { layoutId: 'stamped' })).status).toBe(201);
    expect(await readFile(join(dataDir, 'mohr', 'assets', 'logo.png'))).toEqual(logoBytes);
  });

  it('exports itself as one file and imports it into another workspace', async () => {
    await uploadLogo();
    await api('/api/template', 'PUT', uniovi());
    const exported = await api<TemplateBundle>('/api/template/file');
    expect(exported.status).toBe(200);
    expect(exported.data.format).toBe('paso-template');
    expect(exported.data.layouts).toHaveLength(5);
    expect(Buffer.from(exported.data.assets['assets/logo.png'], 'base64')).toEqual(logoBytes);

    const other = join(root, 'Clases');
    await mkdir(other);
    const added = await api('/api/workspaces', 'POST', { path: other });
    expect((await api('/api/workspaces/active', 'PUT', { id: added.data.id })).status).toBe(200);
    expect((await api('/api/template')).data.template).toBeNull();
    const imported = await api('/api/template/file', 'PUT', exported.data);
    expect(imported.status).toBe(200);
    expect((await api('/api/template')).data.template).toEqual(uniovi());
    expect(await readFile(join(other, '.template', 'assets', 'logo.png'))).toEqual(logoBytes);
    expect((await api('/api/template')).data.layouts).toHaveLength(5);
  });

  it('refuses a template file that lacks an image it uses', async () => {
    await uploadLogo();
    await api('/api/template', 'PUT', uniovi());
    const exported = (await api<TemplateBundle>('/api/template/file')).data;
    expect((await api('/api/template/file', 'PUT', { ...exported, assets: {} })).status).toBe(422);
  });

  it('tells every open client when the identity changes', async () => {
    const socket = new WebSocket(`${service.url.replace('http', 'ws')}/api/events`, ['paso', `paso-token.${token}`]);
    const seen: string[] = [];
    await new Promise<void>((resolve, reject) => {
      socket.on('message', (data) => { const { type } = JSON.parse(String(data)); seen.push(type); if (type === 'ready') resolve(); });
      socket.on('error', reject);
    });
    await api('/api/template', 'PUT', uniovi());
    for (let tries = 0; tries < 50 && !seen.includes('template'); tries++) await new Promise((resolve) => setTimeout(resolve, 20));
    socket.close();
    expect(seen).toContain('template');
  });
});

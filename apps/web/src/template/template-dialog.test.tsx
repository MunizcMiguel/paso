// @vitest-environment jsdom
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startServer } from '@paso/server';
import { ApiClient } from '../lib/api';
import { TemplateDialog } from './TemplateDialog';

vi.setConfig({ testTimeout: 30_000 });

/** The dialog against the real service on a temporary folder. */
const token = 'template-dialog-token-with-32-chars-or-more';
let service: Awaited<ReturnType<typeof startServer>>; let dataDir: string; let api: ApiClient;
const noEvents = () => () => {};

beforeEach(async () => {
  dataDir = join(await mkdtemp(join(tmpdir(), 'paso-template-')), 'projects');
  service = await startServer({ dataDir, port: 0, sessionToken: token, allowedOrigins: [window.location.origin], pollIntervalMs: 100 });
  api = new ApiClient({ baseUrl: service.url, token });
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(async () => { cleanup(); await service.close(); await rm(dirname(dataDir), { recursive: true, force: true }); });

it('creates a template, keeps a project out of it and opens its layouts', async () => {
  const user = userEvent.setup();
  const onClose = vi.fn(); const onEditLayouts = vi.fn();
  const projects = [{ id: 'p-mohr', name: 'Mohr' }, { id: 'p-other', name: 'Other' }];
  const view = render(<TemplateDialog api={api} subscribeEvents={noEvents} projects={projects} onEditLayouts={onEditLayouts} onClose={onClose} />);
  await user.click(await screen.findByRole('button', { name: 'Create template' }));
  const name = screen.getByRole('textbox', { name: 'Name' });
  await user.clear(name); await user.type(name, 'University');
  await user.type(screen.getByRole('textbox', { name: 'Course' }), 'Strength of Materials');
  await user.click(screen.getByRole('checkbox', { name: 'Other' }));
  expect(screen.getByRole('img', { name: /Preview of the header and footer/ })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());

  const saved = JSON.parse(await readFile(join(dataDir, '.template', 'template.json'), 'utf8'));
  expect(saved).toMatchObject({ name: 'University', fields: { course: 'Strength of Materials' }, excludedProjectIds: ['p-other'] });
  const state = await api.getTemplate();
  expect(state.layouts.map((layout) => layout.title)).toEqual(['Cover', 'Figure + formulas', 'Figure + notes', 'Data + figure', 'Summary']);

  view.unmount();
  render(<TemplateDialog api={api} subscribeEvents={noEvents} projects={projects} onEditLayouts={onEditLayouts} onClose={onClose} />);
  expect(await screen.findByDisplayValue('University')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Edit layouts' }));
  await waitFor(() => expect(onEditLayouts).toHaveBeenCalledWith(state.layoutsSceneId, 'layout-cover'));
});

it('refuses a colour that is not #RRGGBB, and deletes the template after asking', async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  await api.saveTemplate((await import('@paso/shared')).createTemplate('University'));
  render(<TemplateDialog api={api} subscribeEvents={noEvents} projects={[]} onEditLayouts={vi.fn()} onClose={onClose} />);
  const hex = await screen.findByRole('textbox', { name: 'Titles and rules colour, as #RRGGBB' });
  await user.clear(hex); await user.type(hex, 'green');
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(screen.getByRole('alert')).toHaveTextContent('#RRGGBB');
  await user.click(screen.getByRole('button', { name: 'Delete template' }));
  await user.click(await screen.findByRole('button', { name: 'Delete template' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect((await api.getTemplate()).template).toBeNull();
});

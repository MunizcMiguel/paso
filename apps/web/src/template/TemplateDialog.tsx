import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download, ImagePlus, LayoutTemplate, Trash2, Upload } from 'lucide-react';
import {
  TEMPLATE_LOGO_TYPES, TEMPLATE_PROJECT_ID, createTemplate, templateSchema,
  type Template, type TemplateLogo,
} from '@paso/shared';
import { Dialog } from '../components/Dialog';
import type { ApiClient } from '../lib/api';
import type { ServiceEvent } from '../state/projects-store';
import { useTheme } from '../editor/use-theme';
import { identitySvg, identityUrl } from './identity';
import { loadLogo, useTemplate } from './use-template';
import '../styles/template.css';

type Props = {
  api: ApiClient;
  subscribeEvents: (listener: (event: ServiceEvent) => void) => () => void;
  /** The workspace's projects, to choose which of them take the template. */
  projects: ReadonlyArray<{ id: string; name: string }>;
  /** Opens the template's layouts on the Canvas, at one of them. */
  onEditLayouts: (sceneId: string, layoutId?: string) => void;
  onClose: () => void;
};

const EXTENSIONS: Record<TemplateLogo['mimeType'], string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'image/webp': 'webp' };
const SHOWN: Array<[keyof Template['show'], string]> = [
  ['logo', 'Logo'], ['sceneTitle', 'Scene title'], ['stepTitle', 'Step title'], ['course', 'Course'],
  ['degree', 'Degree'], ['author', 'Author'], ['license', 'License'], ['stepNumber', 'Step number'],
];
const COLORS: Array<[keyof Template['colors'], string]> = [['primary', 'Titles and rules'], ['accent', 'Highlights'], ['text', 'Text'], ['muted', 'Secondary text']];
const FIELDS: Array<[keyof Template['fields'], string, string]> = [
  ['course', 'Course', 'e.g. Strength of Materials'], ['degree', 'Degree', 'e.g. BSc in Mechanical Engineering'],
  ['author', 'Author', 'Your name'], ['license', 'License', 'e.g. CC BY 4.0'],
];

/** The pixel size of an image, read by the browser. An SVG without one is given a wide default. */
function imageSize(blob: Blob) {
  return new Promise<{ width: number; height: number }>((resolve) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    const done = (width: number, height: number) => { URL.revokeObjectURL(url); resolve({ width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }); };
    image.onload = () => done(image.naturalWidth || 400, image.naturalHeight || 160);
    image.onerror = () => done(400, 160);
    image.src = url;
  });
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.hidden = true;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const fileName = (name: string) => `${name.trim().replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80) || 'template'}.paso-template.json`;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="template__section"><h3 className="template__heading">{title}</h3>{children}</section>;
}

/**
 * Settings › “Template…”: the workspace's identity, edited as a form with a live preview of the header and the footer,
 * and the way to its layouts, which are drawn on the Canvas. The whole template can be exported and imported as a file.
 */
export function TemplateDialog({ api, subscribeEvents, projects, onEditLayouts, onClose }: Props) {
  const theme = useTheme();
  const { state, reload } = useTemplate(api, subscribeEvents);
  const [draft, setDraft] = useState<Template>();
  const [logoUrl, setLogoUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const importer = useRef<HTMLInputElement>(null);
  const logoPicker = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  // The form starts from the saved template once it is read, and keeps the person's edits after that.
  useEffect(() => {
    if (!state || started.current) return;
    if (state.template) { started.current = true; setDraft(state.template); }
  }, [state]);
  useEffect(() => {
    let live = true;
    if (!draft?.logo) { setLogoUrl(undefined); return; }
    void loadLogo(api, draft.logo).then((logo) => { if (live) setLogoUrl(logo?.dataUrl); });
    return () => { live = false; };
  }, [api, draft?.logo]);

  const parsed = useMemo(() => draft ? templateSchema.safeParse(draft) : undefined, [draft]);
  const preview = useMemo(() => {
    if (!draft || !parsed?.success) return undefined;
    const logo = draft.logo && logoUrl ? { dataUrl: logoUrl, width: draft.logo.width, height: draft.logo.height } : undefined;
    const svg = identitySvg({ template: draft, ...(logo ? { logo } : {}) }, { sceneName: 'Mohr’s circle', stepTitle: '4 · The centre and the radius', number: 4, count: 9 }, { width: 1600, height: 1000 }, theme);
    return identityUrl(svg);
  }, [draft, parsed, logoUrl, theme]);

  const update = (change: (template: Template) => Template) => setDraft((current) => current && change(current));
  const act = async (job: () => Promise<void>) => {
    setBusy(true); setError(undefined);
    try { await job(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Couldn't complete the action."); }
    finally { setBusy(false); }
  };

  const save = () => act(async () => {
    if (!draft || !parsed?.success) throw new Error('Check the fields: a name is needed and every colour is #RRGGBB.');
    await api.saveTemplate(parsed.data, state?.revision);
    await reload();
    onClose();
  });
  const chooseLogo = (file: File | undefined) => act(async () => {
    if (!file || !draft) return;
    const mimeType = file.type as TemplateLogo['mimeType'];
    if (!TEMPLATE_LOGO_TYPES.includes(mimeType)) throw new Error('Choose a PNG, JPEG, SVG or WebP image.');
    const fileId = crypto.randomUUID().replaceAll('-', '');
    const path = `assets/${fileId}.${EXTENSIONS[mimeType]}`;
    const size = await imageSize(file);
    await api.asset(TEMPLATE_PROJECT_ID, path, { method: 'PUT', body: file });
    update((template) => ({ ...template, logo: { fileId, path, mimeType, ...size } }));
  });
  const exportFile = () => act(async () => {
    const bundle = await api.exportTemplate();
    download(fileName(bundle.template.name), `${JSON.stringify(bundle, null, 2)}\n`);
  });
  const importFile = (file: File | undefined) => act(async () => {
    if (!file) return;
    let bundle: unknown;
    try { bundle = JSON.parse(await file.text()); } catch { throw new Error('This file is not a Paso template.'); }
    const imported = await api.importTemplate(bundle);
    await reload();
    started.current = true;
    setDraft(imported.document);
  });
  const remove = () => act(async () => {
    if (!state?.revision) return;
    await api.deleteTemplate(state.revision);
    await reload();
    onClose();
  });
  const editLayouts = () => act(async () => {
    let current = state;
    // A template that is not saved yet has no layouts: saving it makes the default ones.
    if (!current?.layoutsSceneId) {
      if (!draft || !parsed?.success) throw new Error('Save the template first.');
      await api.saveTemplate(parsed.data, current?.revision);
      current = await api.getTemplate();
    }
    if (!current.layoutsSceneId) throw new Error("The layouts couldn't be prepared.");
    onEditLayouts(current.layoutsSceneId, current.layouts[0]?.id);
    onClose();
  });

  const hidden = <>
    <input ref={importer} type="file" accept=".json,application/json" hidden onChange={(event) => { void importFile(event.target.files?.[0]); event.target.value = ''; }} />
    <input ref={logoPicker} type="file" accept={TEMPLATE_LOGO_TYPES.join(',')} hidden onChange={(event) => { void chooseLogo(event.target.files?.[0]); event.target.value = ''; }} />
  </>;

  if (confirmDelete) return <Dialog title="Delete the template?" onClose={() => setConfirmDelete(false)}>
    <p className="dialog__text">Slides lose their header and footer. The layouts stay, so a new template can use them again.</p>
    {error && <p className="dialog__error" role="alert">{error}</p>}
    <div className="dialog__actions">
      <button type="button" className="btn" data-autofocus disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</button>
      <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void remove()}>Delete template</button>
    </div>
  </Dialog>;

  return <Dialog title="Template" role="dialog" className="dialog--template" onClose={onClose}>
    {hidden}
    {!state ? <p className="dialog__text">Loading…</p> : !draft ? <>
      <p className="dialog__text">A template gives every slide of this workspace the same header and footer, in Present, the presenter view and the PDF and PowerPoint files. Its layouts are slides drawn with named frames, to start new steps from.</p>
      {state.error && <p className="dialog__error" role="alert">{state.error}</p>}
      {error && <p className="dialog__error" role="alert">{error}</p>}
      <div className="dialog__actions">
        <button type="button" className="btn" disabled={busy} onClick={() => importer.current?.click()}><Upload className="i" aria-hidden="true" />Import…</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn--primary" data-autofocus disabled={busy} onClick={() => { started.current = true; setDraft(createTemplate('My template')); }}>Create template</button>
      </div>
    </> : <>
      {preview && <img className="template__preview" src={preview} alt="Preview of the header and footer on a slide" />}
      <div className="template__form">
        <Section title="Identity">
          <label className="template__field"><span>Name</span>
            <input className="template__input" data-autofocus value={draft.name} maxLength={120} onChange={(event) => update((template) => ({ ...template, name: event.target.value }))} />
          </label>
          <div className="template__field"><span>Logo</span>
            <div className="template__logo">
              {logoUrl ? <img src={logoUrl} alt="Logo" /> : <span className="template__none">No logo</span>}
              <button type="button" className="btn" disabled={busy} onClick={() => logoPicker.current?.click()}><ImagePlus className="i" aria-hidden="true" />Choose…</button>
              {draft.logo && <button type="button" className="btn" disabled={busy} onClick={() => update((template) => { const next = { ...template }; delete next.logo; return next; })}>Remove</button>}
            </div>
          </div>
          <div className="template__field"><span>Font</span>
            <div className="template__choices" role="radiogroup" aria-label="Font">
              {(['serif', 'sans'] as const).map((font) => <label key={font} className="template__choice">
                <input type="radio" name="template-font" checked={draft.font === font} onChange={() => update((template) => ({ ...template, font }))} />
                {font === 'serif' ? 'Serif (Georgia)' : 'Sans serif'}
              </label>)}
            </div>
          </div>
        </Section>
        <Section title="Colours">
          <div className="template__colors">
            {COLORS.map(([key, label]) => <label key={key} className="template__color">
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(draft.colors[key]) ? draft.colors[key] : '#000000'} aria-label={`${label} colour`}
                onChange={(event) => update((template) => ({ ...template, colors: { ...template.colors, [key]: event.target.value } }))} />
              <span>{label}</span>
              <input className="template__input template__hex" value={draft.colors[key]} aria-label={`${label} colour, as #RRGGBB`} maxLength={7}
                onChange={(event) => update((template) => ({ ...template, colors: { ...template.colors, [key]: event.target.value.trim() } }))} />
            </label>)}
          </div>
        </Section>
        <Section title="Header and footer">
          {FIELDS.map(([key, label, placeholder]) => <label key={key} className="template__field"><span>{label}</span>
            <input className="template__input" value={draft.fields[key]} placeholder={placeholder} maxLength={200}
              onChange={(event) => update((template) => ({ ...template, fields: { ...template.fields, [key]: event.target.value } }))} />
          </label>)}
          <div className="template__checks" role="group" aria-label="Shown on each slide">
            {SHOWN.map(([key, label]) => <label key={key} className="template__choice">
              <input type="checkbox" checked={draft.show[key]} onChange={(event) => update((template) => ({ ...template, show: { ...template.show, [key]: event.target.checked } }))} />
              {label}
            </label>)}
          </div>
        </Section>
        {projects.length > 0 && <Section title="Projects that use it">
          <div className="template__checks" role="group" aria-label="Projects that use the template">
            {projects.map((project) => <label key={project.id} className="template__choice">
              <input type="checkbox" checked={!draft.excludedProjectIds.includes(project.id)} onChange={(event) => update((template) => ({
                ...template,
                excludedProjectIds: event.target.checked ? template.excludedProjectIds.filter((id) => id !== project.id) : [...template.excludedProjectIds, project.id],
              }))} />
              {project.name}
            </label>)}
          </div>
        </Section>}
        <Section title="Layouts">
          <p className="template__note">{state.layouts.length
            ? `${state.layouts.length} layouts: ${state.layouts.map((layout) => layout.title).join(', ')}. Draw them on the Canvas; their named frames are the zones new steps start from.`
            : 'Saving the template adds five layouts to start from. Draw them on the Canvas; their named frames are the zones.'}</p>
          <button type="button" className="btn" disabled={busy} onClick={() => void editLayouts()}><LayoutTemplate className="i" aria-hidden="true" />Edit layouts</button>
        </Section>
      </div>
      {state.error && <p className="dialog__error" role="alert">{state.error}</p>}
      {error && <p className="dialog__error" role="alert">{error}</p>}
      {parsed && !parsed.success && <p className="dialog__error" role="alert">Check the fields: a name is needed and every colour is #RRGGBB.</p>}
      <div className="dialog__actions template__actions">
        <div className="template__secondary">
          <button type="button" className="btn" disabled={busy} onClick={() => importer.current?.click()} title="Replace this template with one from a file"><Upload className="i" aria-hidden="true" />Import…</button>
          {state.template && <button type="button" className="btn" disabled={busy} onClick={() => void exportFile()} title="Save the template as a file"><Download className="i" aria-hidden="true" />Export…</button>}
          {state.template && <button type="button" className="btn" disabled={busy} aria-label="Delete template" title="Delete template" onClick={() => setConfirmDelete(true)}><Trash2 className="i" aria-hidden="true" /></button>}
        </div>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn--primary" disabled={busy || !parsed?.success} onClick={() => void save()}>Save</button>
      </div>
    </>}
  </Dialog>;
}

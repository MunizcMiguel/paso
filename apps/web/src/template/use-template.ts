import { useCallback, useEffect, useMemo, useState } from 'react';
import { TEMPLATE_PROJECT_ID, isTemplateProject, templateApplies, type TemplateLogo } from '@paso/shared';
import type { ApiClient, TemplateState } from '../lib/api';
import type { ServiceEvent } from '../state/projects-store';
import type { Identity, IdentityLogo } from './identity';

/** Logos by path. An asset never changes under the same file ID, so one read is enough. */
const logos = new Map<string, Promise<IdentityLogo | undefined>>();

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** The logo as a data URL, which an SVG drawn onto a canvas can carry without tainting it. */
export function loadLogo(api: ApiClient, logo: TemplateLogo): Promise<IdentityLogo | undefined> {
  const key = `${api.config.baseUrl}|${logo.path}`;
  let read = logos.get(key);
  if (!read) {
    read = api.asset(TEMPLATE_PROJECT_ID, logo.path)
      .then(async (response) => ({ dataUrl: await asDataUrl(new Blob([await response.arrayBuffer()], { type: logo.mimeType })), width: logo.width, height: logo.height }))
      .catch(() => { logos.delete(key); return undefined; });
    logos.set(key, read);
  }
  return read;
}

/** A project's identity, read once: for an export, which reads everything it needs when it starts. */
export async function loadIdentity(api: ApiClient, projectId: string): Promise<Identity | null> {
  let state: TemplateState;
  try { state = await api.getTemplate(); } catch { return null; }
  if (!templateApplies(state.template, projectId)) return null;
  const logo = state.template.logo && state.template.show.logo ? await loadLogo(api, state.template.logo) : undefined;
  return { template: state.template, ...(logo ? { logo } : {}) };
}

/** Saving one change emits several events. */
const RELOAD_DELAY_MS = 150;

/**
 * The open workspace's template, kept current: read again when the identity is saved, when a layout changes, when
 * another workspace opens and after a reconnect. `null` until the first read.
 */
export function useTemplate(api: ApiClient, subscribeEvents: (listener: (event: ServiceEvent) => void) => () => void) {
  const [state, setState] = useState<TemplateState | null>(null);
  const [logo, setLogo] = useState<IdentityLogo>();
  const reload = useCallback(async () => {
    try {
      const next = await api.getTemplate();
      setState(next);
      const wanted = next.template?.logo;
      setLogo(wanted ? await loadLogo(api, wanted) : undefined);
    } catch { /* The service is away for now: what was read stays. */ }
  }, [api]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeEvents((event) => {
      const relevant = event.type === 'ready' || event.type === 'template' || event.type === 'workspaces' || isTemplateProject(event.projectId);
      if (!relevant) return;
      clearTimeout(timer);
      timer = setTimeout(() => void reload(), RELOAD_DELAY_MS);
    });
    return () => { clearTimeout(timer); unsubscribe(); };
  }, [subscribeEvents, reload]);
  return { state, logo, reload };
}

/** What a project's slides show of the template, or null when it has none or is left out. */
export function useIdentity(api: ApiClient, projectId: string, subscribeEvents: (listener: (event: ServiceEvent) => void) => () => void): Identity | null {
  const { state, logo } = useTemplate(api, subscribeEvents);
  const template = state?.template;
  return useMemo(() => templateApplies(template, projectId)
    ? { template, ...(logo && template.show.logo ? { logo } : {}) }
    : null, [template, projectId, logo]);
}

import { useCallback, useEffect, useState } from 'react';
import { TEMPLATE_PROJECT_ID, isTemplateProject } from '@paso/shared';
import type { ApiClient } from '../lib/api';
import type { ProjectRow, ServiceEvent } from '../state/projects-store';

/** How the template's layouts are named on the Canvas. */
export const TEMPLATE_LAYOUTS_NAME = 'Template layouts';

/**
 * The template's reserved project as a row the Canvas can open, for drawing its layouts. The project list never has
 * it, so it is read here, while it is open, and read again when it changes.
 */
export function useTemplateRow(api: ApiClient, subscribeEvents: (listener: (event: ServiceEvent) => void) => () => void, enabled: boolean): ProjectRow | undefined {
  const [row, setRow] = useState<ProjectRow>();
  const read = useCallback(async () => {
    try {
      const { document, revision } = await api.getProject(TEMPLATE_PROJECT_ID);
      const { scenes, unreadable } = await api.sceneListing(TEMPLATE_PROJECT_ID);
      setRow({
        kind: 'ok', id: TEMPLATE_PROJECT_ID, project: { ...document, name: TEMPLATE_LAYOUTS_NAME }, revision,
        scenes: scenes.length, steps: scenes.reduce((total, { document: scene }) => total + scene.stepIds.length, 0),
        sceneList: scenes.map(({ document: scene }) => scene), unreadable,
      });
    } catch { setRow(undefined); }
  }, [api]);
  useEffect(() => { if (enabled) void read(); }, [enabled, read]);
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeEvents((event) => {
      if (event.type !== 'ready' && !(isTemplateProject(event.projectId) && (event.kind === 'project' || event.kind === 'scene'))) return;
      clearTimeout(timer);
      timer = setTimeout(() => void read(), 120);
    });
    return () => { clearTimeout(timer); unsubscribe(); };
  }, [enabled, subscribeEvents, read]);
  return enabled ? row : undefined;
}

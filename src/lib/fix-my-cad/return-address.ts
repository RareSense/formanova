/**
 * Where Close goes: the CAD page address it came from, exactly (path and query).
 * Only when that address does not name a run, the version's run is added so the
 * CAD page shows this design rather than an empty start.
 */
export function returnAddress(from: string, workflowId: string | null | undefined): string {
  if (!workflowId || /[?&]workflow_id=/.test(from)) return from;
  return `${from}${from.includes('?') ? '&' : '?'}workflow_id=${encodeURIComponent(workflowId)}`;
}

/**
 * Where leaving goes once changes were submitted: the same CAD page, opened on the
 * new improve run (owner 2026-12-10), so the page shows its progress and queue the
 * way an Improve press does. The old run and its model hint are replaced.
 */
export function submittedRunAddress(from: string, workflowId: string): string {
  const [path, query = ''] = from.split('?');
  const params = new URLSearchParams(query);
  params.delete('glb');
  params.delete('workflow_id');
  params.set('workflow_id', workflowId);
  return `${path}?${params.toString()}`;
}

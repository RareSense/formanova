/**
 * Where Close goes: the CAD page address it came from, exactly (path and query).
 * Only when that address does not name a run, the version's run is added so the
 * CAD page shows this design rather than an empty start.
 */
export function returnAddress(from: string, workflowId: string | null | undefined): string {
  if (!workflowId || /[?&]workflow_id=/.test(from)) return from;
  return `${from}${from.includes('?') ? '&' : '?'}workflow_id=${encodeURIComponent(workflowId)}`;
}

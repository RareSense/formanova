/**
 * The customer's improvement request on the admin CAD queue: marked pictures,
 * numbered comments, added pictures, what they edited against what they first
 * asked for, and the Ruby conversation behind it. Display only; the generic
 * "Input payload" section still shows every raw value. Renders nothing for a
 * run that carries no request.
 */
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ImageThumb } from '@/components/admin/workflow-view/ImageThumb';
import { readFixRequest } from '@/lib/admin-fix-request';

const WHERE = { view: 'Marked on the 3D view', photo: 'Marked on a photo', words: 'Words only' } as const;

export function AdminFixRequestCard({ inputPayload }: { inputPayload: unknown }) {
  const request = readFixRequest(inputPayload);
  if (!request) return null;
  return (
    <Card data-testid="admin-fix-request">
      <CardHeader>
        <CardTitle className="font-display text-2xl tracking-wide">Improvement request</CardTitle>
      </CardHeader>
      <CardContent className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
        <section aria-label="Changes" className="space-y-3">
          <h3 className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Changes ({request.changes.length})</h3>
          <ol className="space-y-4">
            {request.changes.map((change) => (
              <li key={change.n} className="grid gap-3 sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
                {change.marked
                  ? <ImageThumb url={change.marked.url} label={`Change ${change.n}: marked picture`} />
                  : <div className="flex min-h-24 items-center justify-center rounded-md border border-border text-xs text-muted-foreground">{WHERE.words}</div>}
                <div className="min-w-0">
                  <p className="whitespace-pre-line break-words text-sm"><span className="font-semibold">{change.n}.</span> {change.text}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{WHERE[change.source]}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {request.images.length > 0 && (
          <section aria-label="Added pictures" className="space-y-3">
            <h3 className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Added pictures ({request.images.length})</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {request.images.map((image) => (
                <div key={image.n} className="min-w-0 space-y-1">
                  <ImageThumb url={image.picture?.url ?? null} label={`Added picture ${image.n}`} />
                  {image.comment && <p className="text-sm">{image.comment}</p>}
                </div>
              ))}
            </div>
          </section>
        )}

        {request.edits.length > 0 && (
          <section aria-label="Request edited by the customer" className="space-y-2">
            <h3 className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Edited request against the original</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th className="py-1 pr-4 font-normal">Field</th>
                    <th className="py-1 pr-4 font-normal">Original</th>
                    <th className="py-1 font-normal">Customer edit</th>
                  </tr>
                </thead>
                <tbody>
                  {request.edits.map((edit) => (
                    <tr key={edit.field} className="border-t border-border align-top">
                      <th scope="row" className="py-2 pr-4 font-medium [overflow-wrap:normal]">{edit.field}</th>
                      <td className="py-2 pr-4">{edit.original ?? <span className="text-muted-foreground">Not on record</span>}</td>
                      <td className="py-2">{edit.edited}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {request.notes && (
          <section aria-label="Notes" className="space-y-1">
            <h3 className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Notes</h3>
            <p className="text-sm">{request.notes}</p>
          </section>
        )}

        {request.callSessionId && (
          <p className="text-sm">
            Talked it through with Ruby: call <code className="font-mono text-xs">{request.callSessionId}</code>.{' '}
            <Link to="/admin/ruby-calls" className="underline">Open Ruby calls</Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

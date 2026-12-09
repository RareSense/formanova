/** "My changes" and the Send step. Send is not connected yet. */
import { Button } from '@/components/ui/button';
import type { FixChange } from '@/lib/fix-my-cad/storage';
import { FixSheet } from './FixSheet';

export function ChangesSheet({ changes, onRemove, onClose }: {
  changes: FixChange[];
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <FixSheet title="My changes" onClose={onClose}>
      <ol className="space-y-3">
        {changes.map((change, i) => (
          <li key={change.id} className="flex items-start gap-3 border-b border-border pb-3 last:border-0 last:pb-0">
            {change.picture
              ? <img src={change.picture} alt={`Marked picture for change ${i + 1}`} className="h-20 w-20 shrink-0 border border-border bg-black object-contain" />
              : <div className="flex h-20 w-20 shrink-0 items-center justify-center border border-border text-center text-xs text-muted-foreground">Words only</div>}
            <p className="min-w-0 flex-1 break-words text-sm">{i + 1}. {change.text}</p>
            <Button type="button" variant="outline" className="h-11 px-4" onClick={() => onRemove(change.id)} aria-label={`Remove change ${i + 1}`}>
              Remove
            </Button>
          </li>
        ))}
      </ol>
    </FixSheet>
  );
}

/**
 * STUB: the improve endpoint cannot take notes yet, so nothing is started or
 * charged here. When it can, this shows the price and sends after a yes.
 */
export function SendSheet({ count, onClose }: { count: number; onClose: () => void }) {
  return (
    <FixSheet title="Send my fix" onClose={onClose}>
      <p className="text-base font-semibold">Sending is not available yet.</p>
      <p className="mt-2 text-sm text-muted-foreground">
        Nothing was sent and nothing was charged. Your {count === 1 ? '1 change is' : `${count} changes are`} saved on this device.
        When sending is switched on, you will see the price here before anything is sent.
      </p>
      <Button type="button" className="mt-4 h-11 w-full px-4" onClick={onClose}>OK</Button>
    </FixSheet>
  );
}

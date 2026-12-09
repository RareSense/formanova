/** Mute and End during a call; Call Ruby again when it dropped or never started. */
import { Button } from '@/components/ui/button';
import type { useFixCall } from '@/lib/fix-my-cad/useFixCall';

export function CallButtons({ call }: { call: ReturnType<typeof useFixCall> }) {
  if (call.status === 'live') {
    return (
      <>
        <Button type="button" variant="outline" className="h-11 px-4" onClick={call.toggleMute}>
          {call.muted ? 'Unmute' : 'Mute'}
        </Button>
        <Button type="button" variant="outline" className="h-11 px-4" onClick={call.end}>End call</Button>
      </>
    );
  }
  if (call.status === 'failed' || call.status === 'ended') {
    return (
      <Button type="button" variant="outline" className="col-span-2 h-11 px-4" onClick={() => void call.start()}>
        Call Ruby
      </Button>
    );
  }
  return null;
}

/** Ruby Studio: the call's four ability switches, each with a one-line hint. Edits the draft only (the page autosaves). */
import { Switch } from '@/components/ui/switch';
import { ABILITY_FIELDS, abilitiesOf, type SurveyCampaign } from '@/lib/ruby-survey/campaign';

interface Props {
  draft: SurveyCampaign;
  onChange: (next: SurveyCampaign) => void;
}

export function AbilitiesSection({ draft, onChange }: Props) {
  const abilities = abilitiesOf(draft);
  return (
    <section aria-label="Abilities" className="space-y-3">
      <p className="text-sm font-medium">Abilities</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {ABILITY_FIELDS.map(({ key, label, hint }) => (
          <li key={key}>
            <label className="flex h-full items-start justify-between gap-4 rounded-md border border-border px-4 py-3">
              <span className="min-w-0 space-y-0.5">
                <span className="block text-sm">{label}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
              <Switch
                className="mt-0.5 shrink-0" aria-label={label} checked={abilities[key]}
                onCheckedChange={(on) => onChange({ ...draft, abilities: { ...abilities, [key]: on } })}
              />
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

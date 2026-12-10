/**
 * /talk/:token, a Ruby survey call (signed in). The link opens only its own campaign, and the page learns only the
 * person's first name and the call length; the brief stays with Ruby (Ruby repo docs/SURVEY_DESIGN.md).
 */
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';

import { SurveyCallScreen } from '@/components/ruby-survey/SurveyCallScreen';
import { useAuth } from '@/contexts/AuthContext';
import { trackSurveyLinkOpened } from '@/lib/posthog-events';
import { pickDefaultLanguage } from '@/lib/ruby-call/call-languages';
import { getLanguages, type CallLanguage } from '@/lib/ruby-call/sales-call-api';
import { openSurvey } from '@/lib/ruby-survey-api';
import { isToken } from '@/lib/ruby-survey/campaign';

export default function TalkPage() {
  const { token = '' } = useParams();
  const { user } = useAuth();
  const valid = isToken(token);
  const opened = useQuery({ queryKey: ['survey-open', token], queryFn: () => openSurvey(token), enabled: valid, retry: 1, staleTime: Infinity });
  const [languages, setLanguages] = useState<CallLanguage[]>([{ code: 'en', name: 'English' }]);

  useEffect(() => { void getLanguages().then(setLanguages).catch(() => {}); }, []);
  useEffect(() => {
    if (opened.isSuccess) trackSurveyLinkOpened({ found: opened.data.found });
  }, [opened.isSuccess, opened.data]);

  if (valid && opened.isLoading) {
    return <div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" /></div>;
  }
  if (!valid || opened.isError || !opened.data?.found) {
    const [title, line] = opened.isError ? ['Try again later', 'Something went wrong.']
      : opened.data?.closed ? ['This survey is closed', 'Thank you for your time.'] : ['Link not active', 'Ask for a new link.'];
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
        <h1 className="font-display text-4xl uppercase tracking-wide">{title}</h1>
        <p className="text-muted-foreground">{line}</p>
      </div>
    );
  }
  const info = opened.data;
  const start = languages.some((l) => l.code === info.language) ? info.language : pickDefaultLanguage(languages, navigator.language);
  return (
    <SurveyCallScreen token={token} userId={user?.id ?? ''} personName={info.personName} maxMinutes={info.maxMinutes}
      languages={languages} startLanguage={start} />
  );
}

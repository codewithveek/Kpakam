import { useEffect, useId, useState } from 'react';
import { useAppStore } from '@/app/app-store';
import { useServices } from '@/app/services';
import type { Customer } from '@/features/ledger';
import { InferenceBadge } from '@/inference/components/inference-badge';
import { whatsAppLink, type ReminderLanguage } from '@/inference/domain/reminder';
import type { ReminderDraft } from '@/inference/text-task-service';
import { formatNaira } from '@/shared/money/format';
import { MESSAGES } from '@/shared/messages/en';
import { LeafIcon, MessageIcon, SyncIcon } from '@/shared/ui/icons';
import { Segmented } from '@/shared/ui/segmented';
import { Sheet } from '@/shared/ui/sheet';

const R = MESSAGES.reminder;

function SourceBadge({ draft }: { readonly draft: ReminderDraft }) {
  if (draft.source !== 'built_in') return <InferenceBadge source={draft.source} reason={draft.reason} />;
  return (
    <span
      className="inline-flex min-h-8 items-center gap-1.5 self-start rounded-full bg-surface-2 px-3 py-1 text-[13px] font-semibold"
      data-testid="inference-badge"
      data-source="built_in"
    >
      <LeafIcon width={16} height={16} />
      <span>{R.builtIn}</span>
      <span className="font-medium opacity-90">· {R.builtInWhy}</span>
    </span>
  );
}

/** Writes a polite WhatsApp reminder (on the phone when it can) that the trader can edit, then send. */
export function RemindSheet({ customer, open, onClose }: { readonly customer: Customer; readonly open: boolean; readonly onClose: () => void }) {
  const { textTasks } = useServices();
  const voiceLanguage = useAppStore((s) => s.settings.voiceLanguage);
  const [language, setLanguage] = useState<ReminderLanguage>(voiceLanguage === 'pcm_yo' ? 'pcm' : 'en');
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<{ readonly key: string; readonly draft: ReminderDraft } | null>(null);
  const [text, setText] = useState('');
  const textId = useId();
  const owed = formatNaira(customer.balanceKobo);
  const key = `${language}:${round}:${owed}`;
  // A result for an older request (other language, earlier round) counts as still writing.
  const draft = result?.key === key ? result.draft : null;

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    void textTasks.draftReminder({ name: customer.name, owed, language }).then((next) => {
      if (!live) return;
      setResult({ key, draft: next });
      setText(next.text);
    });
    return () => {
      live = false;
    };
  }, [open, key, language, owed, customer.name, textTasks]);

  return (
    <Sheet open={open} title={R.title(customer.name)} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Segmented
          label={R.language}
          value={language}
          options={[
            { value: 'en', label: R.english },
            { value: 'pcm', label: R.pidgin },
          ]}
          onChange={setLanguage}
        />
        {draft === null ? (
          <p role="status" className="min-h-[148px] rounded-[18px] bg-surface-2 px-4 py-3 text-[17px] text-muted">
            {R.writing}
          </p>
        ) : (
          <>
            <SourceBadge draft={draft} />
            <label htmlFor={textId} className="sr-only">
              {R.message}
            </label>
            <textarea
              id={textId}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={5}
              maxLength={600}
              data-testid="reminder-text"
              className="w-full resize-none rounded-[18px] bg-surface-2 px-4 py-3 text-[17px] leading-snug outline-none"
            />
          </>
        )}
        <p className="text-[13px] text-muted">{R.privacy}</p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={draft === null}
            onClick={() => setRound(round + 1)}
            className="press inline-flex min-h-14 items-center justify-center gap-2 rounded-full bg-surface-2 px-5 text-[16px] font-semibold disabled:opacity-50"
          >
            <SyncIcon width={18} height={18} />
            {R.again}
          </button>
          <a
            href={draft === null ? undefined : whatsAppLink(text, customer.phone)}
            target="_blank"
            rel="noreferrer"
            aria-disabled={draft === null}
            className={`press inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[16px] font-semibold text-on-primary ${draft === null ? 'pointer-events-none opacity-50' : ''}`}
          >
            <MessageIcon width={18} height={18} />
            {R.send}
          </a>
        </div>
      </div>
    </Sheet>
  );
}

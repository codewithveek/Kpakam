import { err, ok, type Result } from '@/shared/result';
import type { AiEventSink } from './ai-event';
import type { InferenceClient } from './clients/inference-client';
import { fillDataPrompt, type PromptVersion } from './domain/prompt-builder';
import { builtInReminder, checkReminder, fillName, fillReminderPrompt, type ReminderLanguage } from './domain/reminder';
import { routeJob, type QueueReason, type RouteDecision } from './domain/route-decision';
import type { SignalSource } from './signals';

export interface TextTaskDeps {
  readonly client: InferenceClient;
  readonly signals: SignalSource;
  readonly events: AiEventSink;
  readonly prompts: { readonly summary: PromptVersion; readonly reminder: PromptVersion; readonly insights: PromptVersion };
  readonly now?: () => number;
}

export type InsightsError = { readonly type: 'held'; readonly queueReason: QueueReason } | { readonly type: 'failed' };

interface TaskLog {
  readonly task: 'summary' | 'reminder' | 'insights';
  readonly decision: RouteDecision;
  readonly started: number;
  readonly source: 'on_device' | 'in_cloud' | 'none';
  readonly promptVersion: string;
  readonly escalated?: boolean;
}

/** Where a reminder was written. `built_in` means no model ran, or its message failed the check. */
export interface ReminderDraft {
  readonly text: string;
  readonly source: 'on_device' | 'in_cloud' | 'built_in';
  readonly reason: RouteDecision['reason'];
}

const clock = (deps: TextTaskDeps) => deps.now ?? (() => performance.now());

function log(deps: TextTaskDeps, entry: TaskLog): void {
  const valid = entry.source !== 'none';
  deps.events.record({
    task: entry.task,
    target: entry.decision.target,
    reason: entry.decision.reason,
    source: entry.source,
    latencyMs: Math.round(clock(deps)() - entry.started),
    valid,
    attempts: valid ? (entry.escalated === true ? 2 : 1) : 0,
    escalated: entry.escalated === true,
    queuedMs: null,
    promptVersion: entry.promptVersion,
  });
}

/**
 * Writes a one or two sentence summary of today's totals. Runs on device by default.
 * @returns The sentence, or null when it cannot run now (the dashboard numbers still show).
 */
async function summariseDay(deps: TextTaskDeps, totals: unknown): Promise<string | null> {
  const env = await deps.signals.snapshot();
  const prompt = fillDataPrompt(deps.prompts.summary.body, { placeholder: 'totals', data: totals });
  const config = { ...env.config, maxDeviceChars: Number.MAX_SAFE_INTEGER };
  const decision = routeJob({ task: 'summary', chars: prompt.length, languageScore: 0, approved: false, ...env }, config);
  if (decision.target === 'queue') return null;
  const started = clock(deps)();
  const result = await deps.client.generate(decision.target, { prompt, output: 'text' });
  log(deps, { task: 'summary', decision, started, source: result.ok ? result.value.source : 'none', promptVersion: deps.prompts.summary.id });
  return result.ok ? result.value.text.trim() : null;
}

/**
 * Writes a polite WhatsApp reminder for a customer who owes money. Runs on the phone by default.
 * The prompt holds only the amount and the language; the name is put in afterwards, on the phone.
 * A phone message that fails the check is tried once online; with nothing usable, the built-in message is used.
 */
async function draftReminder(
  deps: TextTaskDeps,
  input: { readonly name: string; readonly owed: string; readonly language: ReminderLanguage },
): Promise<ReminderDraft> {
  const env = await deps.signals.snapshot();
  const prompt = fillReminderPrompt(deps.prompts.reminder.body, input);
  const config = { ...env.config, maxDeviceChars: Number.MAX_SAFE_INTEGER };
  const decision = routeJob({ task: 'reminder', chars: prompt.length, languageScore: 0, approved: false, ...env }, config);
  const builtIn: ReminderDraft = { text: fillName(builtInReminder(input.language, input.owed), input.name), source: 'built_in', reason: decision.reason };
  if (decision.target === 'queue') return builtIn;
  const started = clock(deps)();
  const canEscalate = decision.target === 'device' && env.online && env.cloudEnabled;
  const run = await writeReminder(deps, { prompt, owed: input.owed, target: decision.target, canEscalate });
  const reason = run.escalated ? 'VALIDATION_ESCALATION' : decision.reason;
  log(deps, {
    task: 'reminder',
    decision: { ...decision, reason },
    started,
    source: run.written?.source ?? 'none',
    promptVersion: deps.prompts.reminder.id,
    escalated: run.escalated,
  });
  if (run.written === null) return builtIn;
  return { text: fillName(run.written.text, input.name), source: run.written.source, reason };
}

/** One model try, plus one online try when the phone's message fails the check. */
async function writeReminder(
  deps: TextTaskDeps,
  input: { readonly prompt: string; readonly owed: string; readonly target: 'device' | 'cloud'; readonly canEscalate: boolean },
): Promise<{ readonly written: { readonly text: string; readonly source: 'on_device' | 'in_cloud' } | null; readonly escalated: boolean }> {
  const attempt = async (target: 'device' | 'cloud') => {
    const result = await deps.client.generate(target, { prompt: input.prompt, output: 'text' });
    const text = result.ok ? checkReminder(result.value.text, input.owed) : null;
    return result.ok && text !== null ? { text, source: result.value.source } : null;
  };
  const first = await attempt(input.target);
  if (first !== null || !input.canEscalate) return { written: first, escalated: false };
  return { written: await attempt('cloud'), escalated: true };
}

/**
 * Streams the weekly report from the cloud (`LONG_CONTEXT`). With data-saver on,
 * it waits for the trader's "Send now" (`approved`).
 */
async function weeklyInsights(
  deps: TextTaskDeps,
  input: { week: unknown; approved: boolean; onChunk: (text: string) => void },
): Promise<Result<string, InsightsError>> {
  const env = await deps.signals.snapshot();
  const decision = routeJob({ task: 'insights', chars: 0, languageScore: 0, approved: input.approved, ...env }, env.config);
  if (decision.target === 'queue' && decision.queueReason !== null) return err({ type: 'held', queueReason: decision.queueReason });
  const started = clock(deps)();
  const prompt = fillDataPrompt(deps.prompts.insights.body, { placeholder: 'week', data: input.week });
  const result = await deps.client.stream({ prompt, output: 'text' }, input.onChunk);
  log(deps, { task: 'insights', decision, started, source: result.ok ? 'in_cloud' : 'none', promptVersion: deps.prompts.insights.id });
  return result.ok ? ok(result.value.text) : err({ type: 'failed' });
}

/** Short on-device summaries and streamed cloud insights (PRD hybrid table rows 6–7). */
export function createTextTaskService(deps: TextTaskDeps) {
  return {
    summariseDay: (totals: unknown) => summariseDay(deps, totals),
    draftReminder: (input: { name: string; owed: string; language: ReminderLanguage }) => draftReminder(deps, input),
    weeklyInsights: (week: unknown, options: { approved: boolean; onChunk: (text: string) => void }) => weeklyInsights(deps, { week, ...options }),
  };
}

export type TextTaskService = ReturnType<typeof createTextTaskService>;

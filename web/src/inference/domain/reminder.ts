/**
 * Debt reminders (prompts/reminder-v1.md). The customer's name never goes into a prompt:
 * the model writes the placeholder `{name}` and the app fills it in on the phone.
 */

export type ReminderLanguage = 'en' | 'pcm';

export const NAME_SLOT = '{name}';

const LANGUAGE_NAME: Readonly<Record<ReminderLanguage, string>> = { en: 'English', pcm: 'Nigerian Pidgin' };

/** Used when no model can run, or when the model's message fails the check. */
export function builtInReminder(language: ReminderLanguage, owed: string): string {
  return language === 'pcm'
    ? `${NAME_SLOT}, how body? Abeg no vex, I just wan remind you say ${owed} still dey my book. Pay when e easy for you. Thank you!`
    : `Hello ${NAME_SLOT}, I hope you are well. This is a friendly reminder that ${owed} is still on your account with me. Please pay when you can. Thank you!`;
}

/** Fills `{{language}}` and `{{owed}}` in the prompt body. */
export function fillReminderPrompt(body: string, fill: { readonly language: ReminderLanguage; readonly owed: string }): string {
  return body.replaceAll('{{language}}', LANGUAGE_NAME[fill.language]).replaceAll('{{owed}}', fill.owed);
}

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;

/**
 * A model message is usable only if it greets `{name}`, states the exact amount,
 * and adds no other number (no invented totals, dates, or deadlines).
 * @returns The trimmed message, or null when it fails the check.
 */
export function checkReminder(text: string, owed: string): string | null {
  // Small models write the slot their own way ("{Name}", "{Customer Name}", "[name]"): accept those.
  const message = text
    .trim()
    .replace(/^["“]|["”]$/g, '')
    .replace(/[{[]\s*(?:customer'?s?\s*)?name\s*[}\]]/gi, NAME_SLOT)
    // The prompt asks for no emojis; small models add them anyway.
    .replace(/\s*\p{Extended_Pictographic}️?/gu, '')
    .trim();
  if (message.length < 20 || message.length > 400) return null;
  if (!message.includes(NAME_SLOT) || !message.includes(owed)) return null;
  const owedDigits = owed.match(NUMBER)?.join('') ?? '';
  const others = (message.match(NUMBER) ?? []).filter((n) => n !== owedDigits);
  return others.length === 0 ? message : null;
}

/** Puts the customer's name into the message, on the phone. */
export function fillName(message: string, name: string): string {
  return message.replaceAll(NAME_SLOT, name.trim());
}

/** A WhatsApp link that opens a chat with the message typed in. Without a number, WhatsApp asks who to send it to. */
export function whatsAppLink(message: string, phone: string | null): string {
  const digits = phone === null ? '' : phone.replace(/\D/g, '').replace(/^0(?=\d{10}$)/, '234');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

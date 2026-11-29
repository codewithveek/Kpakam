import { describe, expect, it } from 'vitest';
import { builtInReminder, checkReminder, fillName, fillReminderPrompt, whatsAppLink } from './reminder';

describe('debt reminders', () => {
  it('accepts a message with the name slot and the exact amount', () => {
    const text = ' "Hello {name}, just a reminder that ₦10,000 is still on your account. Thank you." ';
    expect(checkReminder(text, '₦10,000')).toBe('Hello {name}, just a reminder that ₦10,000 is still on your account. Thank you.');
  });

  it('rejects a message without the name slot, with a changed amount, or with an extra number', () => {
    expect(checkReminder('Hello Mama, ₦10,000 is still on your account.', '₦10,000')).toBeNull();
    expect(checkReminder('Hello {name}, ₦12,000 is still on your account.', '₦10,000')).toBeNull();
    expect(checkReminder('Hello {name}, please pay ₦10,000 within 3 days.', '₦10,000')).toBeNull();
  });

  it('accepts the slot written the way small models write it', () => {
    expect(checkReminder('{Customer Name}, how are you? Just checking in about the ₦5,000 you owe me.', '₦5,000')).toBe(
      '{name}, how are you? Just checking in about the ₦5,000 you owe me.',
    );
    expect(checkReminder('[Name], a friendly reminder about the ₦5,000 still on your account.', '₦5,000')).toContain('{name},');
  });

  it('drops emojis the model adds', () => {
    expect(checkReminder('Mama Bisi... {name}, how are you doing? 😊 Just a reminder about the ₦30,000.', '₦30,000')).toBe(
      'Mama Bisi... {name}, how are you doing? Just a reminder about the ₦30,000.',
    );
  });

  it('keeps kobo amounts intact', () => {
    expect(checkReminder('Hello {name}, ₦12.35 is still on your account with me.', '₦12.35')).not.toBeNull();
  });

  it('built-in messages always pass the check, in both languages', () => {
    for (const language of ['en', 'pcm'] as const) expect(checkReminder(builtInReminder(language, '₦4,500'), '₦4,500')).not.toBeNull();
  });

  it('fills the prompt without the customer name', () => {
    const prompt = fillReminderPrompt('Write in {{language}}. Amount: {{owed}}.', { language: 'pcm', owed: '₦10,000' });
    expect(prompt).toBe('Write in Nigerian Pidgin. Amount: ₦10,000.');
  });

  it('puts the name in on the phone', () => {
    expect(fillName('Hello {name}, thanks {name}.', ' Mama Bisi ')).toBe('Hello Mama Bisi, thanks Mama Bisi.');
  });

  it('builds WhatsApp links, turning a local number into an international one', () => {
    expect(whatsAppLink('Hi & bye', null)).toBe('https://wa.me/?text=Hi%20%26%20bye');
    expect(whatsAppLink('Hi', '0803 123 4567')).toBe('https://wa.me/2348031234567?text=Hi');
    expect(whatsAppLink('Hi', '+234 803 123 4567')).toBe('https://wa.me/2348031234567?text=Hi');
  });
});

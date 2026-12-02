import { createTransport } from 'nodemailer';
import { getLogger } from '../logger/logger.mts';

export function createEventCreatedNotification(port: number) {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('MAILPIT_SMTP_PORT muss ein gültiger Port sein.');
  }
  const transport = createTransport({
    host: '127.0.0.1',
    port,
    secure: false,
    connectionTimeout: 2000,
    greetingTimeout: 2000,
    socketTimeout: 2000,
  });
  const logger = getLogger('mail');

  return async (id: number, title: string) => {
    try {
      await transport.sendMail({
        from: 'veranstaltung@example.test',
        to: 'demo@example.test',
        subject: `Veranstaltung #${id} angelegt`,
        text: `Die Veranstaltung „${title}“ wurde angelegt.`,
      });
    } catch (error) {
      logger.warn(
        { id, errorType: error instanceof Error ? error.name : undefined },
        'Demo-Mail konnte nicht gesendet werden.',
      );
    }
  };
}

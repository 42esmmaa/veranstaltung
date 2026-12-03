import { pino, type Logger } from 'pino';
import { getConfig } from '../config/config.mts';

const { log } = await getConfig();
export const developmentConsole = process.argv.includes('--startup-banner');

const options = { level: log.level };
const parentLogger = developmentConsole
  ? pino(
      options,
      (await import('pino-pretty')).default({
        translateTime: 'SYS:standard',
        singleLine: true,
        colorize: process.stdout.isTTY === true,
        ignore: 'pid,hostname',
        sync: true,
      }),
    )
  : pino(options);

export const getLogger = (context: string, kind = 'file') =>
  parentLogger.child({ [kind]: context });

export type LoggingVariables = {
  requestId: string;
  requestLogger: Logger;
};

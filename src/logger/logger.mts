import { pino, type Logger } from 'pino';
import { getConfig } from '../config/config.mts';

const { log } = await getConfig();
const parentLogger = pino({ level: log.level });

export const getLogger = (context: string, kind = 'file') =>
  parentLogger.child({ [kind]: context });

export type LoggingVariables = {
  requestId: string;
  requestLogger: Logger;
};

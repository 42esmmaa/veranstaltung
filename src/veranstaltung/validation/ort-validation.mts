import { z } from 'zod';
import { text } from './common-validation.mts';

export const OrtSchema = z.strictObject({
  name: text(),
  strasse: text(),
  plz: text(20),
  stadt: text(),
});

export type OrtType = z.infer<typeof OrtSchema>;

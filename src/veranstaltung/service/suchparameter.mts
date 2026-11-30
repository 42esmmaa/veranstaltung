import type { z } from 'zod';
import type { SuchparameterSchema } from '../validation/veranstaltung-validation.mts';

export type Suchparameter = Readonly<z.infer<typeof SuchparameterSchema>>;

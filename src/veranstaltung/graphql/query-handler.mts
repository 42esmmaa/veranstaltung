import type { db } from '../../config/db.mts';
import { NotFoundError } from '../service/errors.mts';
import {
  find,
  findById,
  findOrtByVeranstaltungId,
  findTicketById,
  findTicketsByVeranstaltungId,
} from '../service/veranstaltung-service.mts';
import { SuchparameterSchema } from '../validation/veranstaltung-validation.mts';
import { handleError } from './errors.mts';
import {
  type SuchParameterInput,
  toNumber,
  toSuchparameter,
  toVeranstaltungType,
} from './types.mts';

const pageableSchema = SuchparameterSchema.pick({ limit: true, offset: true });

export const veranstaltungHandler = async (database: typeof db, id: string) => {
  try {
    return toVeranstaltungType(await findById(database, toNumber(id)));
  } catch (error) {
    return handleError(error);
  }
};

export const veranstaltungenHandler = async (
  database: typeof db,
  input?: SuchParameterInput | null,
) => {
  try {
    const { content } = await find(database, toSuchparameter(input));
    return content.map(toVeranstaltungType);
  } catch (error) {
    return handleError(error);
  }
};

export const ortHandler = async (database: typeof db, id: string) => {
  try {
    return await findOrtByVeranstaltungId(database, toNumber(id));
  } catch (error) {
    if (error instanceof NotFoundError) {
      return null;
    }
    return handleError(error);
  }
};

export const ticketsHandler = async (
  database: typeof db,
  id: string,
  pageable: { limit: number; offset: number },
) => {
  try {
    return await findTicketsByVeranstaltungId(
      database,
      toNumber(id),
      pageableSchema.parse(pageable),
    );
  } catch (error) {
    return handleError(error);
  }
};

export const ticketHandler = async (database: typeof db, veranstaltungId: string, id: string) => {
  try {
    return await findTicketById(database, toNumber(veranstaltungId), toNumber(id));
  } catch (error) {
    return handleError(error);
  }
};

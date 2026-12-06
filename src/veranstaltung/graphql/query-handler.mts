import type { db } from '../../config/db.mts';
import { NotFoundError } from '../service/errors.mts';
import { find, findById } from '../service/veranstaltung-service.mts';
import { SuchparameterSchema } from '../validation/veranstaltung-validation.mts';
import { handleError } from './errors.mts';
import type { RelationLoaders } from './relation-loaders.mts';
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

export const ortHandler = async (relations: RelationLoaders, id: string) => {
  try {
    return await relations.places.load(toNumber(id));
  } catch (error) {
    return handleError(error);
  }
};

export const ticketsHandler = async (
  relations: RelationLoaders,
  id: string,
  pageable: { limit: number; offset: number },
) => {
  try {
    return await relations.loadTicketPage(toNumber(id), pageableSchema.parse(pageable));
  } catch (error) {
    return handleError(error);
  }
};

export const ticketHandler = async (
  relations: RelationLoaders,
  veranstaltungId: string,
  id: string,
) => {
  try {
    const eventId = toNumber(veranstaltungId);
    const ticket = await relations.tickets.load(toNumber(id));
    if (ticket?.veranstaltungId !== eventId) {
      throw new NotFoundError('Ressource nicht gefunden.');
    }
    return ticket;
  } catch (error) {
    return handleError(error);
  }
};

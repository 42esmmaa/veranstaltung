import DataLoader from 'dataloader';
import type { db } from '../../config/db.mts';
import type { ort, ticket } from '../../db/schema.mts';
import { NotFoundError } from '../service/errors.mts';
import type { Suchparameter } from '../service/suchparameter.mts';
import {
  findTicketsByIds,
  findVeranstaltungenMitOrt,
  findVeranstaltungenMitTickets,
} from '../service/veranstaltung-service.mts';

type Ticket = typeof ticket.$inferSelect;
type TicketPage = Pick<Suchparameter, 'limit' | 'offset'>;

export function createRelationLoaders(database: typeof db) {
  // Aufeinanderfolgende Mutationen im selben Request sollen aktuelle Daten lesen.
  const options = { cache: false };
  const places = new DataLoader<number, typeof ort.$inferSelect | null>(async (ids) => {
    const rows = await findVeranstaltungenMitOrt(database, ids);
    const byId = new Map(rows.map((row) => [row.id, row.ort]));
    return ids.map((id) => byId.get(id) ?? null);
  }, options);
  const tickets = new DataLoader<number, Ticket | undefined>(async (ids) => {
    const rows = await findTicketsByIds(database, ids);
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.map((id) => byId.get(id));
  }, options);
  const pages = new Map<string, DataLoader<number, Ticket[]>>();

  return {
    places,
    tickets,
    loadTicketPage(id: number, page: TicketPage) {
      const key = `${page.limit}:${page.offset}`;
      let loader = pages.get(key);
      if (loader === undefined) {
        loader = new DataLoader<number, Ticket[]>(async (ids) => {
          const rows = await findVeranstaltungenMitTickets(database, ids, page);
          const byId = new Map(rows.map((row) => [row.id, row.tickets]));
          return ids.map(
            (eventId) => byId.get(eventId) ?? new NotFoundError('Ressource nicht gefunden.'),
          );
        }, options);
        pages.set(key, loader);
      }
      return loader.load(id);
    },
  };
}

export type RelationLoaders = ReturnType<typeof createRelationLoaders>;

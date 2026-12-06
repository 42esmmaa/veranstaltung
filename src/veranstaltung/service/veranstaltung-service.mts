import { and, asc, count, eq, gte, ilike, sql } from 'drizzle-orm';
import type { db } from '../../config/db.mts';
import { ticket, veranstaltung } from '../../db/schema.mts';
import { NotFoundError } from './errors.mts';
import type { Slice } from './slice.mts';
import type { Suchparameter } from './suchparameter.mts';

export const findById = async (database: typeof db, id: number) => {
  const row = await database.query.veranstaltung.findFirst({ where: { id } });
  if (row === undefined) {
    throw new NotFoundError('Ressource nicht gefunden.');
  }
  return row;
};

export const findOrtByVeranstaltungId = async (database: typeof db, veranstaltungId: number) => {
  const row = await database.query.ort.findFirst({ where: { veranstaltungId } });
  if (row === undefined) {
    throw new NotFoundError('Ressource nicht gefunden.');
  }
  return row;
};

export const findTicketsByVeranstaltungId = async (
  database: typeof db,
  veranstaltungId: number,
  { limit, offset }: Pick<Suchparameter, 'limit' | 'offset'>,
) => {
  const event = await database.query.veranstaltung.findFirst({
    where: { id: veranstaltungId },
    columns: { id: true },
  });
  if (event === undefined) {
    throw new NotFoundError('Ressource nicht gefunden.');
  }
  return database
    .select()
    .from(ticket)
    .where(eq(ticket.veranstaltungId, veranstaltungId))
    .orderBy(asc(ticket.id))
    .limit(limit)
    .offset(offset);
};

export const findTicketById = async (database: typeof db, veranstaltungId: number, id: number) => {
  const row = await database.query.ticket.findFirst({ where: { id, veranstaltungId } });
  if (row === undefined) {
    throw new NotFoundError('Ressource nicht gefunden.');
  }
  return row;
};

export const findVeranstaltungenMitOrt = (database: typeof db, ids: readonly number[]) =>
  database.query.veranstaltung.findMany({
    columns: { id: true },
    where: { id: { in: [...ids] } },
    with: { ort: true },
  });

export const findVeranstaltungenMitTickets = (
  database: typeof db,
  ids: readonly number[],
  { limit, offset }: Pick<Suchparameter, 'limit' | 'offset'>,
) =>
  database.query.veranstaltung.findMany({
    columns: { id: true },
    where: { id: { in: [...ids] } },
    with: { tickets: { orderBy: { id: 'asc' }, limit, offset } },
  });

export const findTicketsByIds = (database: typeof db, ids: readonly number[]) =>
  database.query.ticket.findMany({ where: { id: { in: [...ids] } } });

export const find = async (
  database: typeof db,
  { q, kategorie, ab, schlagwort, limit, offset }: Suchparameter,
): Promise<Slice<typeof veranstaltung.$inferSelect>> => {
  const term = q === undefined ? undefined : q.replace(/[\\%_]/g, '\\$&');
  const conditions = and(
    term === undefined ? undefined : ilike(veranstaltung.titel, `%${term}%`),
    kategorie === undefined ? undefined : eq(veranstaltung.kategorie, kategorie),
    ab === undefined ? undefined : gte(veranstaltung.datum, ab),
    schlagwort === undefined
      ? undefined
      : sql`${veranstaltung.schlagwoerter} @> ${JSON.stringify([schlagwort])}::jsonb`,
  );
  const content = await database
    .select()
    .from(veranstaltung)
    .where(conditions)
    .orderBy(asc(veranstaltung.datum), asc(veranstaltung.id))
    .limit(limit)
    .offset(offset);
  const [total] = await database.select({ value: count() }).from(veranstaltung).where(conditions);
  if (total === undefined) {
    throw new Error('Trefferzahl wurde nicht ermittelt.');
  }
  return { content, totalElements: total.value };
};

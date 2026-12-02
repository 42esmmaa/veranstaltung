import { Hono } from 'hono';
import type { Organizer } from '../../security/roles-required.mts';
import type { db } from '../../config/db.mts';
import {
  deleteFn,
  deleteOrt,
  deleteTicket,
  insert,
  insertTicket,
  update,
  updateOrt,
  updateTicket,
} from '../service/veranstaltung-write-service.mts';
import { OrtSchema } from '../validation/ort-validation.mts';
import { TicketSchema } from '../validation/ticket-validation.mts';
import { VeranstaltungSchema } from '../validation/veranstaltung-validation.mts';
import { createBaseUrl } from './create-base-url.mts';
import {
  eventParams,
  formatVersionTag,
  readBody,
  readExpectedVersion,
  ticketParams,
  validate,
} from './input.mts';

export type EventCreated = (id: number, title: string) => Promise<void>;

export function createRouter(database: typeof db, eventCreated?: EventCreated) {
  const router = new Hono<{ Variables: { organizer: Organizer } }>();

  router.post('/', async (c) => {
    const values = await readBody(VeranstaltungSchema, c.req.raw);
    const row = await insert(database, values, c.get('organizer'));
    await eventCreated?.(row.id, values.titel);
    c.header('Location', `${createBaseUrl(c.req)}/${row.id}`);
    c.header('ETag', formatVersionTag(row.version));
    return c.body(null, 201);
  });

  router.put('/:id', async (c) => {
    const { id } = validate(eventParams, c.req.param());
    const expectedVersion = readExpectedVersion(c.req.header('If-Match'));
    const values = await readBody(VeranstaltungSchema, c.req.raw);
    const row = await update(database, id, expectedVersion, values, c.get('organizer'));
    c.header('ETag', formatVersionTag(row.version));
    return c.body(null, 204);
  });

  router.delete('/:id', async (c) => {
    const { id } = validate(eventParams, c.req.param());
    await deleteFn(database, id, c.get('organizer'));
    return c.body(null, 204);
  });

  router.put('/:id/ort', async (c) => {
    const { id } = validate(eventParams, c.req.param());
    const values = await readBody(OrtSchema, c.req.raw);
    const result = await updateOrt(database, id, values, c.get('organizer'));
    if (result.created) {
      c.header('Location', createBaseUrl(c.req));
    }
    return c.body(null, result.created ? 201 : 204);
  });

  router.delete('/:id/ort', async (c) => {
    const { id } = validate(eventParams, c.req.param());
    await deleteOrt(database, id, c.get('organizer'));
    return c.body(null, 204);
  });

  router.post('/:id/tickets', async (c) => {
    const { id } = validate(eventParams, c.req.param());
    const values = await readBody(TicketSchema, c.req.raw);
    const row = await insertTicket(database, id, values, c.get('organizer'));
    c.header('Location', `${createBaseUrl(c.req)}/${row.id}`);
    return c.body(null, 201);
  });

  router.put('/:id/tickets/:ticketId', async (c) => {
    const { id, ticketId } = validate(ticketParams, c.req.param());
    const values = await readBody(TicketSchema, c.req.raw);
    await updateTicket(database, id, ticketId, values, c.get('organizer'));
    return c.body(null, 204);
  });

  router.delete('/:id/tickets/:ticketId', async (c) => {
    const { id, ticketId } = validate(ticketParams, c.req.param());
    await deleteTicket(database, id, ticketId, c.get('organizer'));
    return c.body(null, 204);
  });

  return router;
}

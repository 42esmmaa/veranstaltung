import { Hono } from 'hono';
import type { db } from '../../config/db.mts';
import { createPageable } from '../service/pageable.mts';
import {
  find,
  findById,
  findOrtByVeranstaltungId,
  findTicketById,
  findTicketsByVeranstaltungId,
} from '../service/veranstaltung-service.mts';
import {
  eventParams,
  eventQuery,
  formatVersionTag,
  pagination,
  ticketParams,
  validate,
} from './input.mts';
import { createPage } from './page.mts';

export function createRouter(database: typeof db) {
  const router = new Hono();

  router.get('/', async (c) => {
    const accept = c.req.header('Accept')?.toLowerCase() ?? '*/*';
    if (accept !== '*/*' && !/(?:json|html)/u.test(accept)) {
      return c.body(null, 406);
    }
    const suchparameter = validate(eventQuery, c.req.query());
    const pageable = createPageable({ number: c.req.query('page'), size: c.req.query('size') });
    const slice = await find(database, {
      ...suchparameter,
      limit: pageable.size,
      offset: pageable.number * pageable.size,
    });
    return c.json(createPage(slice, pageable));
  });

  router.get('/:id', async (c) => {
    const accept = c.req.header('Accept')?.toLowerCase() ?? '*/*';
    if (accept !== '*/*' && !/(?:json|html)/u.test(accept)) {
      return c.body(null, 406);
    }
    const { id } = validate(eventParams, c.req.param());
    const row = await findById(database, id);
    const etag = formatVersionTag(row.version);
    // Der starke ETag muss unverändert für If-Match verwendbar bleiben.
    c.header('Cache-Control', 'no-transform');
    c.header('ETag', etag);
    const ifNoneMatch = c.req.header('If-None-Match');
    if (
      ifNoneMatch?.trim() === '*' ||
      ifNoneMatch?.split(',').some((value) => {
        const tag = value.trim();
        return tag === etag || tag === `W/${etag}`;
      })
    ) {
      return c.body(null, 304);
    }
    return c.json(row);
  });

  router.get('/:id/ort', async (c) => {
    const { id: veranstaltungId } = validate(eventParams, c.req.param());
    return c.json(await findOrtByVeranstaltungId(database, veranstaltungId));
  });

  router.get('/:id/tickets', async (c) => {
    const { id } = validate(eventParams, c.req.param());
    const pageable = validate(pagination, c.req.query());
    return c.json(await findTicketsByVeranstaltungId(database, id, pageable));
  });

  router.get('/:id/tickets/:ticketId', async (c) => {
    const { id: veranstaltungId, ticketId: id } = validate(ticketParams, c.req.param());
    return c.json(await findTicketById(database, veranstaltungId, id));
  });

  return router;
}

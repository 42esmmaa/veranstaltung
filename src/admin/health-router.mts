// Copyright (C) 2021 - present Juergen Zimmermann, Hochschule Karlsruhe
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program. If not, see <https://www.gnu.org/licenses/>.

import { Hono } from 'hono';
import type { db } from '../config/db.mts';

const readinessQuery = { text: 'select 1', query_timeout: 750 };

export function createHealthRouter(database: Pick<typeof db, '$client'>) {
  const router = new Hono();

  router.get('/', (c) => c.json({ status: 'ok' }));
  router.get('/liveness', (c) => c.json({ status: 'up' }));
  router.get('/readiness', async (c) => {
    try {
      await database.$client.query(readinessQuery);
      return c.json({ status: 'up' });
    } catch {
      return c.json({ status: 'down' }, 503);
    }
  });

  return router;
}

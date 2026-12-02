import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { eq } from 'drizzle-orm';
import type { db } from '../../config/db.mts';
import { ownerScope } from '../../db/ownership.mts';
import { veranstaltung, veranstaltungsbild } from '../../db/schema.mts';
import type { Organizer } from '../../security/roles-required.mts';
import { NotFoundError } from '../service/errors.mts';
import { eventParams, validate } from './input.mts';

const maxImageSize = 512 * 1024;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const jpegSignature = Buffer.from([255, 216, 255]);

export const imageRequestLimit = bodyLimit({
  maxSize: maxImageSize + 16_384,
  onError: () => {
    throw new HTTPException(413, { message: 'Upload zu groß.' });
  },
});

function imageExtension(mediaType: string) {
  return mediaType === 'image/png' ? 'png' : 'jpg';
}

export function createImageRouter(database: typeof db) {
  const router = new Hono<{ Variables: { organizer: Organizer } }>();

  router.get('/:id/bild', async (c) => {
    const { id } = validate(eventParams, c.req.param());
    const [image] = await database
      .select()
      .from(veranstaltungsbild)
      .where(eq(veranstaltungsbild.veranstaltungId, id));
    if (!image) {
      throw new NotFoundError('Ressource nicht gefunden.');
    }
    const filename = `veranstaltung-${id}.${imageExtension(image.medientyp)}`;
    return c.body(new Uint8Array(image.daten), 200, {
      'Content-Type': image.medientyp,
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
  });

  router.put('/:id/bild', async (c) => {
    const { id } = validate(eventParams, c.req.param());
    const form = await c.req.formData().catch(() => {
      throw new HTTPException(400, { message: 'Multipart-Formular erwartet.' });
    });
    const files = form.getAll('file');
    const [file] = files;
    if (files.length !== 1 || !(file instanceof File)) {
      throw new HTTPException(400, { message: 'Genau eine Datei im Feld file erwartet.' });
    }
    if (file.size > maxImageSize) {
      throw new HTTPException(413, { message: 'Bild überschreitet 512 KiB.' });
    }
    const daten = Buffer.from(await file.arrayBuffer());
    const medientyp = file.type;
    const valid =
      (medientyp === 'image/png' && daten.subarray(0, pngSignature.length).equals(pngSignature)) ||
      (medientyp === 'image/jpeg' && daten.subarray(0, jpegSignature.length).equals(jpegSignature));
    if (!valid) {
      throw new HTTPException(415, { message: 'Ein PNG- oder JPEG-Bild ist erforderlich.' });
    }
    await database.transaction(async (tx) => {
      const [event] = await tx
        .select({ id: veranstaltung.id })
        .from(veranstaltung)
        .where(ownerScope(tx, c.get('organizer')).veranstaltung(id))
        .for('update');
      if (!event) {
        throw new NotFoundError('Ressource nicht gefunden.');
      }
      await tx
        .insert(veranstaltungsbild)
        .values({ veranstaltungId: id, medientyp, daten })
        .onConflictDoUpdate({
          target: veranstaltungsbild.veranstaltungId,
          set: { medientyp, daten },
        });
    });
    return c.body(null, 204);
  });

  return router;
}

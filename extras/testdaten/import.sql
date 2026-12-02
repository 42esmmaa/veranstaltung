\set ON_ERROR_STOP on
DO $guard$
BEGIN
  IF current_database() <> 'veranstaltung_test' THEN
    RAISE EXCEPTION 'Der Import ist nur für die Datenbank veranstaltung_test vorgesehen.';
  END IF;
END
$guard$;

BEGIN;
CREATE TEMP TABLE csv_veranstaltung AS
SELECT id, titel, datum, kategorie, preis FROM veranstaltung.veranstaltung WITH NO DATA;
CREATE TEMP TABLE csv_ort AS
SELECT id, name, strasse, plz, stadt, veranstaltung_id FROM veranstaltung.ort WITH NO DATA;
CREATE TEMP TABLE csv_ticket AS
SELECT id, bezeichnung, preis, kontingent, veranstaltung_id FROM veranstaltung.ticket WITH NO DATA;

\copy csv_veranstaltung FROM 'extras/testdaten/veranstaltungen.csv' WITH (FORMAT csv, HEADER true)
\copy csv_ort FROM 'extras/testdaten/orte.csv' WITH (FORMAT csv, HEADER true)
\copy csv_ticket FROM 'extras/testdaten/tickets.csv' WITH (FORMAT csv, HEADER true)

INSERT INTO veranstaltung.veranstaltung (id, titel, datum, kategorie, preis, veranstalter_id)
OVERRIDING SYSTEM VALUE
SELECT id, titel, datum, kategorie, preis, 'csv-testdaten' FROM csv_veranstaltung
ON CONFLICT (id) DO NOTHING;

INSERT INTO veranstaltung.ort (id, name, strasse, plz, stadt, veranstaltung_id)
OVERRIDING SYSTEM VALUE
SELECT id, name, strasse, plz, stadt, veranstaltung_id FROM csv_ort
ON CONFLICT (id) DO NOTHING;

INSERT INTO veranstaltung.ticket (id, bezeichnung, preis, kontingent, veranstaltung_id)
OVERRIDING SYSTEM VALUE
SELECT id, bezeichnung, preis, kontingent, veranstaltung_id FROM csv_ticket
ON CONFLICT (id) DO NOTHING;

DO $check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM csv_veranstaltung c JOIN veranstaltung.veranstaltung v USING (id)
    WHERE v.veranstalter_id <> 'csv-testdaten'
  ) OR EXISTS (
    SELECT 1 FROM csv_ort c JOIN veranstaltung.ort o USING (id)
    WHERE c.veranstaltung_id <> o.veranstaltung_id
  ) OR EXISTS (
    SELECT 1 FROM csv_ticket c JOIN veranstaltung.ticket t USING (id)
    WHERE c.veranstaltung_id <> t.veranstaltung_id
  ) THEN
    RAISE EXCEPTION 'Die IDs der CSV-Testdaten kollidieren mit vorhandenen Datensätzen.';
  END IF;
END
$check$;

SELECT v.id, v.titel, o.name AS ort, count(t.id) AS tickets
FROM csv_veranstaltung c
JOIN veranstaltung.veranstaltung v USING (id)
JOIN veranstaltung.ort o ON o.veranstaltung_id = v.id
LEFT JOIN veranstaltung.ticket t ON t.veranstaltung_id = v.id
GROUP BY v.id, v.titel, o.name
ORDER BY v.id;
COMMIT;

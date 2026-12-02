CREATE TABLE "veranstaltung"."veranstaltungsbild" (
	"veranstaltung_id" integer PRIMARY KEY,
	"medientyp" text NOT NULL,
	"daten" bytea NOT NULL
);
--> statement-breakpoint
ALTER TABLE "veranstaltung"."veranstaltungsbild" ADD CONSTRAINT "veranstaltungsbild_veranstaltung_id_veranstaltung_id_fkey" FOREIGN KEY ("veranstaltung_id") REFERENCES "veranstaltung"."veranstaltung"("id") ON DELETE CASCADE;
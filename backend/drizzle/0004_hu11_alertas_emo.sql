CREATE TABLE "alertas_emo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo_entidad" varchar(50) NOT NULL,
	"entidad_id" uuid NOT NULL,
	"dias_anticipacion" integer NOT NULL,
	"enviada_en" timestamp with time zone,
	"leida" boolean DEFAULT false NOT NULL,
	"personal_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alertas_emo" ADD CONSTRAINT "alertas_emo_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_alertas_emo_personal" ON "alertas_emo" USING btree ("personal_id" uuid_ops,"dias_anticipacion" int4_ops);
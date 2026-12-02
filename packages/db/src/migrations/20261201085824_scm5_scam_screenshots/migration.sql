CREATE TABLE "scam_submission_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"image" bytea NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scam_submission_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE "public"."scam_submission_images" FROM PUBLIC;--> statement-breakpoint
ALTER TABLE "scam_submissions" ADD COLUMN "image_ref" uuid;--> statement-breakpoint
ALTER TABLE "scam_submissions" ADD CONSTRAINT "scam_submissions_image_ref_key" UNIQUE("image_ref");--> statement-breakpoint
ALTER TABLE "scam_submissions" ADD CONSTRAINT "scam_submissions_image_ref_scam_submission_images_id_fkey" FOREIGN KEY ("image_ref") REFERENCES "scam_submission_images"("id");--> statement-breakpoint
ALTER TABLE "scam_submissions" ADD CONSTRAINT "scam_submissions_image_kind_check" CHECK ("image_ref" is null or "kind" = 'image');--> statement-breakpoint
CREATE FUNCTION "public"."remove_scam_submission_image"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND OLD.image_ref IS NOT DISTINCT FROM NEW.image_ref THEN
		RETURN NULL;
	END IF;
	DELETE FROM "public"."scam_submission_images" WHERE id = OLD.image_ref;
	RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "scam_submission_image_cleanup"
AFTER DELETE OR UPDATE OF "image_ref" ON "public"."scam_submissions"
FOR EACH ROW WHEN (OLD.image_ref IS NOT NULL)
EXECUTE FUNCTION "public"."remove_scam_submission_image"();--> statement-breakpoint
REVOKE ALL PRIVILEGES ON FUNCTION "public"."remove_scam_submission_image"() FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE api_role name;
BEGIN
	FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') LOOP
		EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.scam_submission_images FROM %I', api_role);
		EXECUTE format('REVOKE ALL PRIVILEGES ON FUNCTION public.remove_scam_submission_image() FROM %I', api_role);
	END LOOP;
END;
$$;

CREATE TYPE "public"."poll_vote" AS ENUM('yes', 'maybe', 'no');--> statement-breakpoint
CREATE TABLE "date_poll_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "date_poll_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"option_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"vote" "poll_vote" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "settlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"from_user_id" uuid NOT NULL,
	"to_user_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"note" text,
	"recorded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "original_amount_minor" integer;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "original_currency" text;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "fx_rate" numeric(20, 10);--> statement-breakpoint
ALTER TABLE "lodging" ADD COLUMN "original_cost_minor" integer;--> statement-breakpoint
ALTER TABLE "lodging" ADD COLUMN "original_currency" text;--> statement-breakpoint
ALTER TABLE "lodging" ADD COLUMN "fx_rate" numeric(20, 10);--> statement-breakpoint
ALTER TABLE "lodging" ADD COLUMN "place_name" text;--> statement-breakpoint
ALTER TABLE "lodging" ADD COLUMN "place_id" text;--> statement-breakpoint
ALTER TABLE "lodging" ADD COLUMN "place_lat" real;--> statement-breakpoint
ALTER TABLE "lodging" ADD COLUMN "place_lng" real;--> statement-breakpoint
ALTER TABLE "segments" ADD COLUMN "original_cost_minor" integer;--> statement-breakpoint
ALTER TABLE "segments" ADD COLUMN "original_currency" text;--> statement-breakpoint
ALTER TABLE "segments" ADD COLUMN "fx_rate" numeric(20, 10);--> statement-breakpoint
ALTER TABLE "segments" ADD COLUMN "origin_lat" real;--> statement-breakpoint
ALTER TABLE "segments" ADD COLUMN "origin_lng" real;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "currency" text DEFAULT 'USD' NOT NULL;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "destination_place_id" text;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "destination_lat" real;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "destination_lng" real;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "last_rebalanced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "calendar_token" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "venmo_handle" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "paypal_handle" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "notify_mentions" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "notify_expenses" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "notify_trip_updates" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "date_poll_options" ADD CONSTRAINT "date_poll_options_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "date_poll_options" ADD CONSTRAINT "date_poll_options_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "date_poll_votes" ADD CONSTRAINT "date_poll_votes_option_id_date_poll_options_id_fk" FOREIGN KEY ("option_id") REFERENCES "public"."date_poll_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "date_poll_votes" ADD CONSTRAINT "date_poll_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_from_user_id_users_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_to_user_id_users_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "date_poll_options_trip_idx" ON "date_poll_options" USING btree ("trip_id");--> statement-breakpoint
CREATE UNIQUE INDEX "date_poll_votes_option_user_idx" ON "date_poll_votes" USING btree ("option_id","user_id");--> statement-breakpoint
CREATE INDEX "settlements_trip_idx" ON "settlements" USING btree ("trip_id");--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_calendar_token_unique" UNIQUE("calendar_token");--> statement-breakpoint
-- Defence in depth (see 0002): RLS on, no policies, so the anon and
-- authenticated PostgREST roles can read none of these. The app connects as
-- the table owner and is unaffected.
ALTER TABLE "settlements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "date_poll_options" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "date_poll_votes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rate_limits" ENABLE ROW LEVEL SECURITY;

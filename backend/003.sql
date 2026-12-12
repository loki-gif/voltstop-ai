ALTER TABLE reservations ADD COLUMN created_at timestamptz;
ALTER TABLE reservations ALTER COLUMN created_at SET DEFAULT now();

-- One reservation is one simulated visit. Separate JSONB snapshots are updated
-- atomically with the append-only event stream, never for a progress sample.
CREATE TABLE visits(
 id uuid PRIMARY KEY REFERENCES reservations,
 charger text NOT NULL REFERENCES chargers,
 driver text NOT NULL REFERENCES drivers,
 revision integer NOT NULL,
 state jsonb NOT NULL,
 active boolean NOT NULL
);
CREATE UNIQUE INDEX one_plug ON visits(charger) WHERE active;
CREATE UNIQUE INDEX one_car ON visits(driver) WHERE active;

CREATE TABLE visit_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 visit uuid NOT NULL REFERENCES visits,
 driver text NOT NULL,
 revision integer NOT NULL,
 kind text NOT NULL,
 at_time timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(visit,revision,kind)
);
CREATE TABLE visit_commands(
 actor text NOT NULL, key text NOT NULL, payload jsonb NOT NULL,
 PRIMARY KEY(actor,key)
);
CREATE TABLE menu_items(
 id text PRIMARY KEY, restaurant text REFERENCES restaurants,
 name text NOT NULL, paise int NOT NULL CHECK(paise>0), prep int NOT NULL CHECK(prep>0)
);
INSERT INTO menu_items SELECT id||'-meal',id,
 CASE id WHEN 'Garden' THEN 'Garden thali' WHEN 'Dosa' THEN 'Masala dosa'
 WHEN 'Grill' THEN 'Grilled platter' ELSE 'Hill sandwich' END,price,prep FROM restaurants;
INSERT INTO menu_items SELECT id||'-tea',id,'Masala chai',4000,120 FROM restaurants;
GRANT SELECT, INSERT, UPDATE ON visits TO voltstop_app;
GRANT SELECT, INSERT ON visit_events, visit_commands TO voltstop_app;
GRANT SELECT ON menu_items TO voltstop_app;
GRANT SELECT ON visit_events TO voltstop_cdc;
ALTER PUBLICATION voltstop_pub ADD TABLE visit_events;

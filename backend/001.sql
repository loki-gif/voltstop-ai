CREATE TABLE drivers(id text PRIMARY KEY, role text NOT NULL);
CREATE TABLE tokens(token_hash text PRIMARY KEY, driver text REFERENCES drivers, expires timestamptz NOT NULL);
CREATE TABLE chargers(
 id text PRIMARY KEY, station text NOT NULL, connector text NOT NULL, kw int CHECK(kw>0),
 paise int NOT NULL CHECK(paise>0), healthy boolean NOT NULL DEFAULT true,
 km int NOT NULL, drive_s int NOT NULL, onward_km int NOT NULL, onward_s int NOT NULL);
CREATE TABLE restaurants(
 id text PRIMARY KEY, station text NOT NULL, tags text[] NOT NULL,
 price int NOT NULL, outbound int NOT NULL, prep int NOT NULL, inbound int NOT NULL,
 available boolean NOT NULL DEFAULT true);
CREATE TABLE plans(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), driver text REFERENCES drivers,
 inputs jsonb NOT NULL, created timestamptz DEFAULT now());
CREATE TABLE proposals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plan uuid REFERENCES plans,
 quote jsonb NOT NULL, expires timestamptz DEFAULT now()+interval '120 seconds');
CREATE TABLE reservations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), driver text REFERENCES drivers,
 proposal uuid UNIQUE REFERENCES proposals, charger text REFERENCES chargers,
 start_at timestamptz NOT NULL, end_at timestamptz NOT NULL CHECK(end_at>start_at),
 retry_key text NOT NULL, UNIQUE(driver,retry_key));
CREATE TABLE slot_claims(charger text REFERENCES chargers, slot_start timestamptz NOT NULL,
 reservation uuid REFERENCES reservations, PRIMARY KEY(charger,slot_start));
ALTER TABLE chargers REPLICA IDENTITY FULL;
ALTER TABLE restaurants REPLICA IDENTITY FULL;
CREATE PUBLICATION voltstop_pub FOR TABLE chargers, restaurants, reservations;
GRANT SELECT ON chargers, restaurants, reservations TO voltstop_cdc;
GRANT SELECT ON drivers, chargers, restaurants, slot_claims, plans, proposals, tokens, reservations TO voltstop_app;
GRANT INSERT ON tokens, plans, proposals, reservations, slot_claims TO voltstop_app;

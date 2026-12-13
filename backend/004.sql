-- Private tables deliberately outside voltstop_pub.
CREATE TABLE accounts (
 driver text PRIMARY KEY REFERENCES drivers,
 email text UNIQUE NOT NULL CHECK(email=lower(email)),
 password_hash text NOT NULL,
 display_name text NOT NULL,
 enabled boolean NOT NULL DEFAULT true,
 role text NOT NULL DEFAULT 'driver' CHECK(role IN ('driver','cafe','operator','administrator')),
 scope text,
 CHECK((role IN ('cafe','operator')) = (scope IS NOT NULL))
);
CREATE TABLE account_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 driver text NOT NULL REFERENCES accounts,
 access_hash text UNIQUE NOT NULL,
 access_until timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 created timestamptz NOT NULL DEFAULT now(),
 expires timestamptz NOT NULL DEFAULT now()+interval '14 days',
 revoked boolean NOT NULL DEFAULT false
);
CREATE INDEX sessions_owner ON account_sessions(driver);
CREATE TABLE refresh_history (
 digest text PRIMARY KEY,
 session_id uuid NOT NULL REFERENCES account_sessions,
 consumed boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX current_refresh ON refresh_history(session_id) WHERE NOT consumed;
GRANT INSERT ON drivers TO voltstop_app;
GRANT SELECT, INSERT, UPDATE ON accounts, account_sessions, refresh_history TO voltstop_app;

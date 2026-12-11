-- One Postgres server, one database + login role per service: each service
-- can only connect to and migrate its own database. Idempotent: runs on
-- first container start. Local development credentials only.

CREATE TEMP TABLE busos_services (name text);
INSERT INTO busos_services VALUES
  ('identity'), ('fleet'), ('network'), ('scheduling'), ('inventory'), ('booking'),
  ('payment'), ('sales'), ('finance'), ('notification'),
  ('pricing'), ('platform_billing'), ('compliance'),
  ('file_storage'), ('kyc'), ('support'), ('parcel'), ('search'), ('procurement'), ('loyalty'), ('approvals'), ('integration'), ('analytics'),
  ('status_page'), ('data_ops'), ('risk');

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L CREATEDB', name || '_svc', name || '_dev')
FROM busos_services WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name || '_svc')
\gexec

SELECT format('CREATE DATABASE %I OWNER %I', name, name || '_svc')
FROM busos_services WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = name)
\gexec

SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', name) FROM busos_services
\gexec

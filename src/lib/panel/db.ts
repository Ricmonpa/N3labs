import "server-only";
import { neon, neonConfig } from "@neondatabase/serverless";

// Local development only: send queries to a Neon-compatible HTTP endpoint (e.g. a local proxy).
if (process.env.NODE_ENV !== "production" && process.env.NEON_LOCAL_FETCH_ENDPOINT) {
  neonConfig.fetchEndpoint = process.env.NEON_LOCAL_FETCH_ENDPOINT;
}

export class NotConfiguredError extends Error {}

let client: ReturnType<typeof neon> | null = null;
let schemaReady: Promise<void> | null = null;

function connectionString() {
  // The Vercel ↔ Neon integration sets DATABASE_URL (and POSTGRES_URL on older setups).
  return process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? null;
}

export function dbConfigured() {
  return !!connectionString();
}

async function ensureSchema(sql: ReturnType<typeof neon>) {
  await sql`CREATE TABLE IF NOT EXISTS geo_studies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    data jsonb NOT NULL,
    created_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE TABLE IF NOT EXISTS geo_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    study_id uuid NOT NULL REFERENCES geo_studies(id) ON DELETE CASCADE,
    study jsonb NOT NULL,
    engines text[] NOT NULL,
    runs int NOT NULL,
    simulated boolean NOT NULL DEFAULT false,
    status text NOT NULL DEFAULT 'running',
    total int NOT NULL,
    report jsonb,
    share_token text UNIQUE,
    lease_until timestamptz,
    created_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz
  )`;
  await sql`CREATE INDEX IF NOT EXISTS geo_runs_study_idx ON geo_runs (study_id, created_at DESC)`;
  // La revisión de legibilidad del sitio, tomada al arrancar cada medición.
  await sql`ALTER TABLE geo_runs ADD COLUMN IF NOT EXISTS audit jsonb`;
  // Llaves de API del cliente, cifradas (ver keys.ts). En una medición se borran al terminar.
  await sql`ALTER TABLE geo_runs ADD COLUMN IF NOT EXISTS api_keys text`;
  await sql`ALTER TABLE geo_studies ADD COLUMN IF NOT EXISTS api_keys text`;
  // Seguimiento automático: cada cuánto se vuelve a medir el estudio (ver tracking.ts).
  await sql`ALTER TABLE geo_studies ADD COLUMN IF NOT EXISTS tracking jsonb`;
  await sql`CREATE TABLE IF NOT EXISTS geo_responses (
    run_id uuid NOT NULL REFERENCES geo_runs(id) ON DELETE CASCADE,
    key text NOT NULL,
    ok boolean NOT NULL,
    record jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (run_id, key)
  )`;
  // Public scans from /geo: who asked, for which site, and the run that answers it.
  await sql`CREATE TABLE IF NOT EXISTS geo_scans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token text NOT NULL,
    status text NOT NULL DEFAULT 'preparing',
    run_id uuid REFERENCES geo_runs(id) ON DELETE SET NULL,
    error text,
    domain text NOT NULL,
    url text NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    ip text NOT NULL,
    lang text NOT NULL,
    country text NOT NULL DEFAULT 'MX',
    created_at timestamptz NOT NULL DEFAULT now()
  )`;
  // Tablas creadas antes de que el scan admitiera varios mercados.
  await sql`ALTER TABLE geo_scans ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT 'MX'`;
  // Si el prospecto midió con sus propias llaves (no le costó a N3).
  await sql`ALTER TABLE geo_scans ADD COLUMN IF NOT EXISTS own_keys boolean NOT NULL DEFAULT false`;
  // Registros para usar el N3 GeoTool.
  await sql`CREATE TABLE IF NOT EXISTS geo_tool_leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    email text NOT NULL,
    company text NOT NULL,
    whatsapp text,
    ip text NOT NULL,
    lang text NOT NULL,
    origin text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS geo_tool_leads_recent_idx ON geo_tool_leads (created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS geo_scans_recent_idx ON geo_scans (created_at DESC)`;
  // Espacios de clientes del N3 GeoTool: se entra con una liga privada (token) y agrupan varias marcas.
  await sql`CREATE TABLE IF NOT EXISTS geo_spaces (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token text NOT NULL UNIQUE,
    name text NOT NULL,
    email text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`ALTER TABLE geo_studies ADD COLUMN IF NOT EXISTS space_id uuid REFERENCES geo_spaces(id) ON DELETE SET NULL`;
  await sql`ALTER TABLE geo_scans ADD COLUMN IF NOT EXISTS space_id uuid`;
  await sql`CREATE INDEX IF NOT EXISTS geo_studies_space_idx ON geo_studies (space_id)`;
  // Borradores de artículos para las preguntas donde la marca no aparece.
  await sql`CREATE TABLE IF NOT EXISTS geo_drafts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    study_id uuid NOT NULL REFERENCES geo_studies(id) ON DELETE CASCADE,
    prompt_id text NOT NULL,
    prompt text NOT NULL,
    engine text NOT NULL,
    text text NOT NULL,
    citations jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS geo_drafts_study_idx ON geo_drafts (study_id, created_at DESC)`;
  await sql`ALTER TABLE geo_drafts ADD COLUMN IF NOT EXISTS wp_url text`;
  // Base de conocimiento de la marca (ver knowledge.ts).
  await sql`CREATE TABLE IF NOT EXISTS geo_facts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    study_id uuid NOT NULL REFERENCES geo_studies(id) ON DELETE CASCADE,
    topic text NOT NULL,
    text text NOT NULL,
    quote text,
    url text,
    stale boolean NOT NULL DEFAULT false,
    hidden boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS geo_facts_study_idx ON geo_facts (study_id)`;
  // Conexiones del cliente (WordPress, Google); el secreto va cifrado (ver links.ts).
  await sql`CREATE TABLE IF NOT EXISTS geo_links (
    study_id uuid NOT NULL REFERENCES geo_studies(id) ON DELETE CASCADE,
    kind text NOT NULL,
    secret text NOT NULL,
    info jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (study_id, kind)
  )`;
  // Uso del N3 GeoTool por cliente, para el panel (ver usage.ts). Nunca guarda llaves, solo su pista.
  await sql`CREATE TABLE IF NOT EXISTS geo_events (
    id bigserial PRIMARY KEY,
    space_id uuid,
    study_id uuid,
    kind text NOT NULL,
    engine text,
    key_source text,
    key_hint text,
    detail text,
    ok boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS geo_events_recent_idx ON geo_events (created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS geo_events_space_idx ON geo_events (space_id, created_at DESC)`;
  // Experimento: preguntas gratis a N3 AI desde el informe compartido (ver shared-chat.ts).
  await sql`CREATE TABLE IF NOT EXISTS geo_shared_chats (id bigserial PRIMARY KEY, run_id uuid NOT NULL, visitor text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`;
  await sql`CREATE INDEX IF NOT EXISTS geo_shared_chats_run_idx ON geo_shared_chats (run_id, visitor)`;
}

/** Tagged-template SQL client; creates the tables on first use. */
export async function db() {
  const url = connectionString();
  if (!url) throw new NotConfiguredError("DATABASE_URL no está configurada");
  client ??= neon(url);
  schemaReady ??= ensureSchema(client).catch((err) => {
    schemaReady = null;
    throw err;
  });
  await schemaReady;
  return client;
}

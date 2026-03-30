-- Cole no Supabase: SQL Editor → New Query → Run

CREATE TABLE IF NOT EXISTS clients (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  consultant_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  cpf_prefix      TEXT DEFAULT '',
  total           NUMERIC(15,2) DEFAULT 0,
  institutions    INT DEFAULT 0,
  last_update     DATE,
  by_class        JSONB DEFAULT '[]',
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (consultant_id, name)
);

CREATE TABLE IF NOT EXISTS positions (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id       UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  -- consultant_id duplicado aqui para simplificar as policies de RLS sem joins
  consultant_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  asset           TEXT NOT NULL,
  type            TEXT NOT NULL,
  institution     TEXT NOT NULL,
  quantity        NUMERIC(20,6) DEFAULT 1,
  unit_price      NUMERIC(15,4) DEFAULT 0,
  total           NUMERIC(15,2) DEFAULT 0,
  confidence      NUMERIC(4,3)  DEFAULT 1,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS extratos (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  consultant_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_name     TEXT NOT NULL,
  filename        TEXT NOT NULL,
  storage_path    TEXT DEFAULT '',
  status          TEXT DEFAULT 'processing',  -- processing | confirmed | error
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- RLS: cada consultor enxerga e edita apenas os próprios dados
ALTER TABLE clients   ENABLE ROW LEVEL SECURITY;
ALTER TABLE positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE extratos  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "consultores veem seus clientes"
  ON clients FOR ALL
  USING (consultant_id = auth.uid());

CREATE POLICY "consultores veem suas posições"
  ON positions FOR ALL
  USING (consultant_id = auth.uid());

CREATE POLICY "consultores veem seus extratos"
  ON extratos FOR ALL
  USING (consultant_id = auth.uid());

-- Bucket privado para armazenar os PDFs dos extratos
INSERT INTO storage.buckets (id, name, public)
VALUES ('extratos', 'extratos', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "upload extratos autenticados"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'extratos');

CREATE POLICY "leitura extratos autenticados"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'extratos');

CREATE POLICY "delete extratos autenticados"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'extratos');


-- Migration v2: entry_date e entry_price nas posições
-- entry_price separado de unit_price para preservar o preço de entrada mesmo após atualizações
ALTER TABLE positions
  ADD COLUMN IF NOT EXISTS entry_date  DATE,
  ADD COLUMN IF NOT EXISTS entry_price NUMERIC(15,4);

UPDATE positions SET entry_price = unit_price WHERE entry_price IS NULL;


-- Migration v3: valores de mercado nos clientes (atualizados pelo scheduler diário)
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS total_current       NUMERIC(15,2),
  ADD COLUMN IF NOT EXISTS total_gain_abs      NUMERIC(15,2),
  ADD COLUMN IF NOT EXISTS total_gain_pct      NUMERIC(8,4),
  ADD COLUMN IF NOT EXISTS pricing_updated_at  TIMESTAMPTZ;

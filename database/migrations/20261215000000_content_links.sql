-- 2026-12-15 00:00:00 migration: content_links
CREATE TABLE IF NOT EXISTS public.content_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_type text NOT NULL CHECK (from_type IN ('question','test','lecture','material','topic','case')),
  from_id uuid NOT NULL,
  to_type text NOT NULL CHECK (to_type IN ('question','test','lecture','material','topic','case')),
  to_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'related' CHECK (kind IN ('related','explains','tests','uses')),
  weight numeric NOT NULL DEFAULT 1 CHECK (weight > 0 AND weight <= 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (from_type, from_id, to_type, to_id, kind)
);

-- indexes for fast lookup
CREATE INDEX IF NOT EXISTS content_links_from_idx ON public.content_links (from_type, from_id);
CREATE INDEX IF NOT EXISTS content_links_to_idx ON public.content_links (to_type, to_id);

-- Row level security: allow select for any authenticated user, inserts only via service role
ALTER TABLE public.content_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY select_content_links ON public.content_links FOR SELECT USING (true);
-- No INSERT policy – rely on service role

-- Shared pharmacology library: read-only reference content, readable only by signed-in users.
REVOKE ALL ON public.library_substances FROM anon;
REVOKE ALL ON public.library_interactions FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.library_substances FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.library_interactions FROM authenticated;
GRANT SELECT ON public.library_substances TO authenticated;
GRANT SELECT ON public.library_interactions TO authenticated;
GRANT ALL ON public.library_substances TO service_role;
GRANT ALL ON public.library_interactions TO service_role;

DROP POLICY IF EXISTS library_read ON public.library_substances;
DROP POLICY IF EXISTS library_read ON public.library_interactions;

CREATE POLICY library_read ON public.library_substances
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY library_read ON public.library_interactions
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);
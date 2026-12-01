-- Permit anonymous queries to evaluate the follows subquery.
-- RLS still has no anon SELECT policy on user_follows, so no relationship rows are exposed.
GRANT SELECT ON public.user_follows TO anon;

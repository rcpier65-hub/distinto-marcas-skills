BEGIN;
CREATE TABLE public.web_assistant_reviews (
  request_id uuid PRIMARY KEY REFERENCES public.web_assistant_requests(id) ON DELETE CASCADE,
  state text NOT NULL CHECK (state IN ('pending','reviewing','resolved')),
  note text NOT NULL DEFAULT '' CHECK (length(note)<=2000),
  updated_by uuid NOT NULL REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.web_assistant_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.web_assistant_reviews FROM anon,authenticated;
GRANT ALL ON public.web_assistant_reviews TO service_role;

CREATE FUNCTION public.web_assistant_admin_summary()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.nombre),'[]'::jsonb) FROM (
  SELECT m.id,m.nombre,m.slug,b.brand_id IS NOT NULL AS configured,coalesce(b.enabled,false) AS enabled,
    b.monthly_tokens AS monthly_limit,public.web_assistant_month() AS month,
    count(r.id)::int AS total,
    count(r.id) FILTER (WHERE r.status IN ('processing','uncertain'))::int AS in_progress,
    count(r.id) FILTER (WHERE r.status='failed')::int AS failed,
    count(r.id) FILTER (WHERE (r.decision='review' OR r.result->>'kind'='agency_review') AND coalesce(v.state,'pending')<>'resolved')::int AS pending,
    coalesce(sum(coalesce(r.input_tokens,0)+coalesce(r.output_tokens,0)) FILTER (WHERE r.month=public.web_assistant_month() AND r.status NOT IN ('processing','uncertain')),0)::int AS used,
    coalesce(sum(r.reserved_tokens) FILTER (WHERE r.month=public.web_assistant_month() AND r.status IN ('processing','uncertain')),0)::int AS reserved,
    max(r.created_at) AS last_activity,
    (SELECT q.prompt FROM public.web_assistant_requests q WHERE q.brand_id=m.id ORDER BY q.created_at DESC,q.id DESC LIMIT 1) AS last_prompt
  FROM public.marcas m LEFT JOIN public.web_assistant_brands b ON b.brand_id=m.id
    LEFT JOIN public.web_assistant_requests r ON r.brand_id=m.id
    LEFT JOIN public.web_assistant_reviews v ON v.request_id=r.id
  WHERE m.activa=true GROUP BY m.id,m.nombre,m.slug,b.brand_id,b.enabled,b.monthly_tokens
 ) s;
$$;
REVOKE ALL ON FUNCTION public.web_assistant_admin_summary() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.web_assistant_admin_summary() TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;

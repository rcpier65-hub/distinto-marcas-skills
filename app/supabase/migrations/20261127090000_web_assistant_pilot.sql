BEGIN;
CREATE TABLE public.web_assistant_brands (
  brand_id uuid PRIMARY KEY REFERENCES public.marcas(id),
  enabled boolean NOT NULL DEFAULT false,
  monthly_tokens integer NOT NULL DEFAULT 100000 CHECK(monthly_tokens BETWEEN 1 AND 100000),
  monthly_usd_micros integer NOT NULL DEFAULT 1000000 CHECK(monthly_usd_micros BETWEEN 1 AND 1000000),
  draft jsonb NOT NULL DEFAULT '{"headline":"Bienvenido a nuestra página de prueba","description":"Este contenido es ficticio. Prueba aquí tus ideas antes de conectar la tienda.","button":"Conocer más"}',
  revision integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.web_assistant_requests (
  id uuid PRIMARY KEY,
  brand_id uuid NOT NULL REFERENCES public.web_assistant_brands(brand_id),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  month date NOT NULL,
  payload_hash text NOT NULL,
  prompt text NOT NULL CHECK(length(prompt) BETWEEN 1 AND 2500),
  model text NOT NULL,
  base_draft jsonb NOT NULL,
  base_revision integer NOT NULL,
  status text NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','ready','failed','uncertain')),
  reserved_tokens integer NOT NULL CHECK(reserved_tokens BETWEEN 1 AND 20000),
  input_tokens integer CHECK(input_tokens >= 0),
  cached_tokens integer CHECK(cached_tokens >= 0 AND cached_tokens <= input_tokens),
  output_tokens integer CHECK(output_tokens >= 0),
  result jsonb,
  provider_id text,
  error_code text,
  decision text CHECK(decision IN ('applied','discarded','review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  decided_at timestamptz
);
CREATE INDEX web_assistant_brand_month ON public.web_assistant_requests(brand_id,month);
CREATE INDEX web_assistant_owner_history ON public.web_assistant_requests(brand_id,user_id,created_at DESC);
ALTER TABLE public.web_assistant_brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_assistant_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.web_assistant_brands,public.web_assistant_requests FROM anon,authenticated;
GRANT ALL ON public.web_assistant_brands,public.web_assistant_requests TO service_role;

-- Atomic per-brand reservation. A retry of an ID cannot make a second API call.
CREATE FUNCTION public.web_assistant_reserve(p_id uuid,p_brand uuid,p_user uuid,p_hash text,p_prompt text,p_model text,p_tokens integer,p_revision integer,p_owner boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE b public.web_assistant_brands; r public.web_assistant_requests; used bigint; m date := date_trunc('month',now() AT TIME ZONE 'America/Lima')::date;
BEGIN
 SELECT * INTO b FROM public.web_assistant_brands WHERE brand_id=p_brand FOR UPDATE;
 IF NOT FOUND OR (NOT b.enabled AND NOT p_owner) THEN RAISE EXCEPTION 'pilot_disabled'; END IF;
 SELECT * INTO r FROM public.web_assistant_requests WHERE id=p_id;
 IF FOUND THEN
   IF r.brand_id<>p_brand OR r.user_id<>p_user OR r.payload_hash<>p_hash THEN RAISE EXCEPTION 'id_conflict'; END IF;
   RETURN jsonb_build_object('created',false,'request',to_jsonb(r));
 END IF;
 IF p_tokens<1 OR p_tokens>20000 THEN RAISE EXCEPTION 'request_limit'; END IF;
 IF b.revision<>p_revision THEN RAISE EXCEPTION 'stale_draft'; END IF;
 UPDATE public.web_assistant_requests SET status='uncertain',error_code='interrupted' WHERE brand_id=p_brand AND status='processing' AND created_at<now()-interval '2 minutes';
 IF EXISTS(SELECT 1 FROM public.web_assistant_requests WHERE brand_id=p_brand AND status='processing') THEN RAISE EXCEPTION 'busy'; END IF;
 IF EXISTS(SELECT 1 FROM public.web_assistant_requests WHERE brand_id=p_brand AND user_id=p_user AND created_at>now()-interval '3 seconds') THEN RAISE EXCEPTION 'rate_limit'; END IF;
 SELECT coalesce(sum(CASE WHEN status IN ('processing','uncertain') THEN reserved_tokens ELSE coalesce(input_tokens,0)+coalesce(output_tokens,0) END),0) INTO used FROM public.web_assistant_requests WHERE brand_id=p_brand AND month=m;
 IF used+p_tokens>b.monthly_tokens OR (used+p_tokens)*5>b.monthly_usd_micros THEN RAISE EXCEPTION 'monthly_limit'; END IF;
 INSERT INTO public.web_assistant_requests(id,brand_id,user_id,month,payload_hash,prompt,model,reserved_tokens,base_draft,base_revision)
 VALUES(p_id,p_brand,p_user,m,p_hash,p_prompt,p_model,p_tokens,b.draft,b.revision) RETURNING * INTO r;
 RETURN jsonb_build_object('created',true,'request',to_jsonb(r));
END $$;

CREATE FUNCTION public.web_assistant_settle(p_id uuid,p_brand uuid,p_user uuid,p_status text,p_input integer,p_cached integer,p_output integer,p_result jsonb,p_provider text,p_error text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.web_assistant_requests;
BEGIN
 PERFORM 1 FROM public.web_assistant_brands WHERE brand_id=p_brand FOR UPDATE;
 SELECT * INTO r FROM public.web_assistant_requests WHERE id=p_id AND brand_id=p_brand AND user_id=p_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
 IF r.status NOT IN ('processing','uncertain') THEN RETURN; END IF;
 IF p_status NOT IN ('ready','failed','uncertain') THEN RAISE EXCEPTION 'invalid_status'; END IF;
 IF p_status<>'uncertain' AND (p_input IS NULL OR p_output IS NULL OR p_cached IS NULL OR p_input<0 OR p_output<0 OR p_cached<0 OR p_cached>p_input) THEN RAISE EXCEPTION 'invalid_usage'; END IF;
 IF p_input+p_output>r.reserved_tokens THEN RAISE EXCEPTION 'usage_exceeds_reservation'; END IF;
 UPDATE public.web_assistant_requests SET status=p_status,input_tokens=p_input,cached_tokens=p_cached,output_tokens=p_output,result=p_result,provider_id=p_provider,error_code=p_error,finished_at=now() WHERE id=p_id;
END $$;

CREATE FUNCTION public.web_assistant_decide(p_id uuid,p_brand uuid,p_user uuid,p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE b public.web_assistant_brands; r public.web_assistant_requests; c jsonb; updated jsonb; seen text[] := '{}'; decision_value text;
BEGIN
 SELECT * INTO b FROM public.web_assistant_brands WHERE brand_id=p_brand FOR UPDATE;
 SELECT * INTO r FROM public.web_assistant_requests WHERE id=p_id AND brand_id=p_brand AND user_id=p_user FOR UPDATE;
 IF NOT FOUND OR r.status<>'ready' THEN RAISE EXCEPTION 'not_found'; END IF;
 decision_value:=CASE p_action WHEN 'apply' THEN 'applied' WHEN 'discard' THEN 'discarded' WHEN 'review' THEN 'review' ELSE NULL END;
 IF decision_value IS NULL THEN RAISE EXCEPTION 'invalid_action'; END IF;
 IF r.decision=decision_value THEN RETURN; END IF;
 IF r.decision IS NOT NULL THEN RAISE EXCEPTION 'already_decided'; END IF;
 IF p_action='apply' THEN
   IF r.result->>'kind'<>'proposal' OR jsonb_array_length(r.result->'changes')<1 THEN RAISE EXCEPTION 'invalid_proposal'; END IF;
   IF b.revision<>r.base_revision THEN RAISE EXCEPTION 'stale_draft'; END IF;
   updated:=b.draft;
   FOR c IN SELECT value FROM jsonb_array_elements(r.result->'changes') LOOP
     IF c->>'field' NOT IN ('headline','description','button') OR (c->>'field')=ANY(seen) OR jsonb_typeof(c->'value')<>'string' OR (c->>'value') ~ '[<>]' OR length(c->>'value')<1 OR length(c->>'value')>(CASE c->>'field' WHEN 'headline' THEN 250 WHEN 'button' THEN 80 ELSE 1600 END) THEN RAISE EXCEPTION 'invalid_change'; END IF;
     seen:=array_append(seen,c->>'field'); updated:=jsonb_set(updated,ARRAY[c->>'field'],c->'value');
   END LOOP;
   UPDATE public.web_assistant_brands SET draft=updated,revision=revision+1,updated_at=now() WHERE brand_id=p_brand;
 END IF;
 UPDATE public.web_assistant_requests SET decision=decision_value,decided_at=now() WHERE id=p_id;
END $$;
REVOKE ALL ON FUNCTION public.web_assistant_reserve(uuid,uuid,uuid,text,text,text,integer,integer,boolean),public.web_assistant_settle(uuid,uuid,uuid,text,integer,integer,integer,jsonb,text,text),public.web_assistant_decide(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.web_assistant_reserve(uuid,uuid,uuid,text,text,text,integer,integer,boolean),public.web_assistant_settle(uuid,uuid,uuid,text,integer,integer,integer,jsonb,text,text),public.web_assistant_decide(uuid,uuid,uuid,text) TO service_role;
INSERT INTO public.web_assistant_brands(brand_id) SELECT id FROM public.marcas WHERE slug IN ('little-joe','mil-ideas');
CREATE FUNCTION public.web_assistant_month() RETURNS date LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT date_trunc('month',now() AT TIME ZONE 'America/Lima')::date $$;
REVOKE ALL ON FUNCTION public.web_assistant_month() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.web_assistant_month() TO service_role;
CREATE FUNCTION public.web_assistant_usage(p_brand uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT jsonb_build_object('used',coalesce(sum(CASE WHEN status NOT IN ('processing','uncertain') THEN coalesce(input_tokens,0)+coalesce(output_tokens,0) ELSE 0 END),0),'reserved',coalesce(sum(CASE WHEN status IN ('processing','uncertain') THEN reserved_tokens ELSE 0 END),0)) FROM public.web_assistant_requests WHERE brand_id=p_brand AND month=date_trunc('month',now() AT TIME ZONE 'America/Lima')::date
$$;
REVOKE ALL ON FUNCTION public.web_assistant_usage(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.web_assistant_usage(uuid) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;

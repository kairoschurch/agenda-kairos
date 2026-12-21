-- Ajustes apontados pelo verificador de segurança do Supabase
alter function public._raise_conflicts(jsonb) set search_path = public;
-- Funções de trigger não devem ser chamadas pela API
revoke execute on function public.audit_trigger(), public.handle_new_user() from authenticated, anon, public;

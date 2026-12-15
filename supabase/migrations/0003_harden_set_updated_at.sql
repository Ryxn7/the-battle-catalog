-- 0003: hardening nit from the schema review. handle_new_user already pins
-- its search_path; set_updated_at should too (Supabase's database linter
-- flags "function_search_path_mutable" otherwise). Not urgent — the function
-- is not SECURITY DEFINER and touches only NEW — but cheap to close out.
-- Run in the Supabase SQL Editor after 0002.

alter function public.set_updated_at() set search_path = '';

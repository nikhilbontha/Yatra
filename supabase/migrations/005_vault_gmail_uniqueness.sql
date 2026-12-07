-- NIKDHARA V2.0 — Enforce Unique Personal Vault Gmail Across All Users

ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS vault_gmail TEXT;

-- Enforce case-insensitive uniqueness for non-empty vault_gmail values
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_preferences_unique_vault_gmail
  ON public.user_preferences (LOWER(vault_gmail))
  WHERE vault_gmail IS NOT NULL AND TRIM(vault_gmail) <> '';

-- Safe RPC callable by anon/authenticated clients during Sign Up without exposing user rows
CREATE OR REPLACE FUNCTION public.is_vault_gmail_taken(candidate_email TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cleaned TEXT;
  found_match BOOLEAN;
BEGIN
  cleaned := LOWER(TRIM(COALESCE(candidate_email, '')));
  IF cleaned = '' THEN
    RETURN FALSE;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_preferences
    WHERE LOWER(TRIM(COALESCE(vault_gmail, ''))) = cleaned
  ) INTO found_match;

  IF found_match THEN
    RETURN TRUE;
  END IF;

  -- Also check auth.users metadata for accounts that haven't synced user_preferences yet
  SELECT EXISTS (
    SELECT 1
    FROM auth.users
    WHERE LOWER(TRIM(COALESCE(raw_user_meta_data->>'vault_gmail', ''))) = cleaned
  ) INTO found_match;

  RETURN found_match;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_vault_gmail_taken(TEXT) TO anon, authenticated;

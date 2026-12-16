-- Keep unauthenticated access blocked
REVOKE ALL ON TABLE public.milk_records FROM PUBLIC, anon;

-- Grant schema access to authenticated users
GRANT USAGE ON SCHEMA public TO authenticated;

-- Grant required table permissions
GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.milk_records
TO authenticated;

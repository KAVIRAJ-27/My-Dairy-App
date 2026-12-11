export interface SupabaseFarmerUser {
  id: string; // Authenticated Supabase auth.users UUID
  email: string;
  fullName: string;
  avatarUrl?: string;
  provider: string;
}

export type AuthOperationStatus =
  | 'idle'
  | 'loading'
  | 'success'
  | 'cancelled'
  | 'error';

export interface AuthActionResult {
  status: 'success' | 'cancelled' | 'error' | 'redirecting';
  message?: string;
}

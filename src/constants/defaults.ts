import type { FarmerProfile } from '@/types/dairy';

export const DEFAULT_FARMER_PROFILE: FarmerProfile = {
  id: 1,
  farmerName: '',
  farmerCode: '',
  societyName: '',
  village: '',
  phone: '',
  preferredMilkType: 'Buffalo',
  currencySymbol: '₹',
  supabaseUserId: null,
  supabaseEmail: null,
  isDemoProfile: false,
  updatedAt: '',
};

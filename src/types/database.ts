export type MilkSessionDB = 'morning' | 'evening';
export type MilkTypeDB = 'cow' | 'buffalo' | 'mixed';

export interface Database {
  public: {
    Tables: {
      milk_records: {
        Row: {
          id: string;
          user_id: string;
          record_date: string;
          session: MilkSessionDB;
          milk_type: MilkTypeDB;
          bill_number: string | null;
          milk_quantity: number;
          fat_percentage: number;
          snf_percentage: number;
          protein_percentage: number | null;
          rate_per_litre: number | null;
          amount: number;
          society_name: string | null;
          farmer_name?: string | null;
          farmer_code: string | null;
          receipt_image_path: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          record_date: string;
          session: MilkSessionDB;
          milk_type?: MilkTypeDB;
          bill_number?: string | null;
          milk_quantity: number;
          fat_percentage: number;
          snf_percentage: number;
          protein_percentage?: number | null;
          rate_per_litre?: number | null;
          amount: number;
          society_name?: string | null;
          farmer_name?: string | null;
          farmer_code?: string | null;
          receipt_image_path?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          record_date?: string;
          session?: MilkSessionDB;
          milk_type?: MilkTypeDB;
          bill_number?: string | null;
          milk_quantity?: number;
          fat_percentage?: number;
          snf_percentage?: number;
          protein_percentage?: number | null;
          rate_per_litre?: number | null;
          amount?: number;
          society_name?: string | null;
          farmer_name?: string | null;
          farmer_code?: string | null;
          receipt_image_path?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
}

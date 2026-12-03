export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type InspectionStatus = "pass" | "fail" | "issue";
export type EquipmentStatus = "ok" | "maintenance" | "faulty";
export type PlanTier = "free" | "pro" | "business";

export interface Database {
  public: {
    Tables: {
      qr_codes: {
        Row: {
          id: string;
          short_code: string;
          user_id: string | null;
          title: string;
          description: string | null;
          category: string;
          type: string;
          config_json: Json;
          show_watermark: boolean;
          scan_count: number;
          last_scanned_at: string | null;
          last_scanned_by: string | null;
          current_status: EquipmentStatus;
          last_inspected_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          short_code: string;
          user_id?: string | null;
          title: string;
          description?: string | null;
          category?: string;
          type?: string;
          config_json?: Json;
          show_watermark?: boolean;
          scan_count?: number;
          last_scanned_at?: string | null;
          last_scanned_by?: string | null;
          current_status?: EquipmentStatus;
          last_inspected_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          short_code?: string;
          user_id?: string | null;
          title?: string;
          description?: string | null;
          category?: string;
          type?: string;
          config_json?: Json;
          show_watermark?: boolean;
          scan_count?: number;
          last_scanned_at?: string | null;
          last_scanned_by?: string | null;
          current_status?: EquipmentStatus;
          last_inspected_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      sop_steps: {
        Row: {
          id: string;
          qr_code_id: string;
          step_order: number;
          title: string;
          instruction: string;
          is_critical: boolean;
          timestamp_sec: number | null;
          translations_json: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          qr_code_id: string;
          step_order: number;
          title: string;
          instruction?: string;
          is_critical?: boolean;
          timestamp_sec?: number | null;
          translations_json?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          qr_code_id?: string;
          step_order?: number;
          title?: string;
          instruction?: string;
          is_critical?: boolean;
          timestamp_sec?: number | null;
          translations_json?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sop_steps_qr_code_id_fkey";
            columns: ["qr_code_id"];
            isOneToOne: false;
            referencedRelation: "qr_codes";
            referencedColumns: ["id"];
          },
        ];
      };
      inspection_logs: {
        Row: {
          id: string;
          qr_code_id: string;
          inspector_name: string;
          status: InspectionStatus;
          equipment_status: EquipmentStatus;
          notes: string | null;
          photo_url: string | null;
          photo_hash: string | null;
          is_duplicate_photo: boolean;
          verified_staff_id: string | null;
          step_results: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          qr_code_id: string;
          inspector_name: string;
          status: InspectionStatus;
          equipment_status?: EquipmentStatus;
          notes?: string | null;
          photo_url?: string | null;
          photo_hash?: string | null;
          is_duplicate_photo?: boolean;
          verified_staff_id?: string | null;
          step_results?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          qr_code_id?: string;
          inspector_name?: string;
          status?: InspectionStatus;
          equipment_status?: EquipmentStatus;
          notes?: string | null;
          photo_url?: string | null;
          photo_hash?: string | null;
          is_duplicate_photo?: boolean;
          verified_staff_id?: string | null;
          step_results?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inspection_logs_qr_code_id_fkey";
            columns: ["qr_code_id"];
            isOneToOne: false;
            referencedRelation: "qr_codes";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_settings: {
        Row: {
          owner_id: string;
          require_staff_pin: boolean;
          pin_version: number;
          updated_at: string;
        };
        Insert: {
          owner_id: string;
          require_staff_pin?: boolean;
          pin_version?: number;
          updated_at?: string;
        };
        Update: {
          owner_id?: string;
          require_staff_pin?: boolean;
          pin_version?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      staff_pins: {
        Row: {
          id: string;
          owner_id: string;
          staff_name: string;
          pin_hash: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          staff_name: string;
          pin_hash: string;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          staff_name?: string;
          pin_hash?: string;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      pin_verification_attempts: {
        Row: {
          attempt_key: string;
          failed_count: number;
          locked_until: string | null;
          updated_at: string;
        };
        Insert: {
          attempt_key: string;
          failed_count?: number;
          locked_until?: string | null;
          updated_at?: string;
        };
        Update: {
          attempt_key?: string;
          failed_count?: number;
          locked_until?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_plans: {
        Row: {
          user_id: string;
          plan: PlanTier;
          ai_sops_used: number;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
          plan_expires_at: string | null;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          plan?: PlanTier;
          ai_sops_used?: number;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          plan_expires_at?: string | null;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          plan?: PlanTier;
          ai_sops_used?: number;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          plan_expires_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      get_qr_pin_requirement: {
        Args: {
          p_owner_id: string;
        };
        Returns: {
          require_staff_pin: boolean;
          pin_version: number;
        }[];
      };
      increment_qr_scan: {
        Args: {
          p_short_code: string;
        };
        Returns: undefined;
      };
      ensure_user_plan: {
        Args: Record<string, never>;
        Returns: {
          user_id: string;
          plan: PlanTier;
          ai_sops_used: number;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
          plan_expires_at: string | null;
          updated_at: string;
        };
      };
      get_effective_user_plan: {
        Args: {
          p_user_id: string;
        };
        Returns: PlanTier;
      };
      increment_ai_sops_used: {
        Args: Record<string, never>;
        Returns: number;
      };
      apply_verified_razorpay_plan: {
        Args: {
          p_plan: string;
          p_order_id: string;
          p_payment_id: string;
          p_expires_at: string;
        };
        Returns: {
          user_id: string;
          plan: PlanTier;
          ai_sops_used: number;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
          plan_expires_at: string | null;
          updated_at: string;
        };
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

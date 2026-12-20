export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type InspectionStatus = "pass" | "fail" | "issue";
export type EquipmentStatus = "ok" | "maintenance" | "faulty";
export type IpqcDisposition = "accepted" | "hold" | "rejected";
export type PlanTier = "free" | "pro" | "business";
export type ApiKeyScope = "read" | "write";
export type WebhookEventType =
  | "inspection.logged"
  | "inspection.failed"
  | "duplicate_photo.flagged"
  | "webhook.test";
export type WebhookDeliveryStatus =
  | "pending"
  | "delivering"
  | "delivered"
  | "retrying"
  | "dead_letter";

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
          verified_pin_version: number | null;
          step_results: Json;
          report_no: string | null;
          batch_lot_no: string | null;
          disposition: IpqcDisposition | null;
          ipqc_payload: Json | null;
          product_name: string | null;
          approved_by_name: string | null;
          approved_signature_data: string | null;
          approved_at: string | null;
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
          verified_pin_version?: number | null;
          step_results?: Json;
          report_no?: string | null;
          batch_lot_no?: string | null;
          disposition?: IpqcDisposition | null;
          ipqc_payload?: Json | null;
          product_name?: string | null;
          approved_by_name?: string | null;
          approved_signature_data?: string | null;
          approved_at?: string | null;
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
          verified_pin_version?: number | null;
          step_results?: Json;
          report_no?: string | null;
          batch_lot_no?: string | null;
          disposition?: IpqcDisposition | null;
          ipqc_payload?: Json | null;
          product_name?: string | null;
          approved_by_name?: string | null;
          approved_signature_data?: string | null;
          approved_at?: string | null;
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
          deletion_started_at: string | null;
          updated_at: string;
        };
        Insert: {
          owner_id: string;
          require_staff_pin?: boolean;
          pin_version?: number;
          deletion_started_at?: string | null;
          updated_at?: string;
        };
        Update: {
          owner_id?: string;
          require_staff_pin?: boolean;
          pin_version?: number;
          deletion_started_at?: string | null;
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
      workspace_api_keys: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          key_prefix: string;
          key_hash: string;
          scopes: string[];
          last_used_at: string | null;
          revoked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          key_prefix: string;
          key_hash: string;
          scopes?: string[];
          last_used_at?: string | null;
          revoked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          key_prefix?: string;
          key_hash?: string;
          scopes?: string[];
          last_used_at?: string | null;
          revoked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      webhook_endpoints: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          url: string;
          signing_secret: string;
          secret_last4: string;
          subscribed_events: string[];
          enabled: boolean;
          consecutive_failures: number;
          circuit_open_until: string | null;
          last_delivery_at: string | null;
          last_status_code: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name?: string;
          url: string;
          signing_secret: string;
          secret_last4: string;
          subscribed_events?: string[];
          enabled?: boolean;
          consecutive_failures?: number;
          circuit_open_until?: string | null;
          last_delivery_at?: string | null;
          last_status_code?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          url?: string;
          signing_secret?: string;
          secret_last4?: string;
          subscribed_events?: string[];
          enabled?: boolean;
          consecutive_failures?: number;
          circuit_open_until?: string | null;
          last_delivery_at?: string | null;
          last_status_code?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      webhook_deliveries: {
        Row: {
          id: string;
          owner_id: string;
          endpoint_id: string;
          event_id: string;
          event_type: WebhookEventType;
          inspection_log_id: string | null;
          qr_code_id: string | null;
          idempotency_key: string;
          payload: Json;
          status: WebhookDeliveryStatus;
          attempt_count: number;
          max_attempts: number;
          next_retry_at: string | null;
          claimed_at: string | null;
          delivered_at: string | null;
          response_status: number | null;
          latency_ms: number | null;
          last_error: string | null;
          response_body_snippet: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          endpoint_id: string;
          event_id: string;
          event_type: WebhookEventType;
          inspection_log_id?: string | null;
          qr_code_id?: string | null;
          idempotency_key: string;
          payload: Json;
          status?: WebhookDeliveryStatus;
          attempt_count?: number;
          max_attempts?: number;
          next_retry_at?: string | null;
          claimed_at?: string | null;
          delivered_at?: string | null;
          response_status?: number | null;
          latency_ms?: number | null;
          last_error?: string | null;
          response_body_snippet?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          endpoint_id?: string;
          event_id?: string;
          event_type?: WebhookEventType;
          inspection_log_id?: string | null;
          qr_code_id?: string | null;
          idempotency_key?: string;
          payload?: Json;
          status?: WebhookDeliveryStatus;
          attempt_count?: number;
          max_attempts?: number;
          next_retry_at?: string | null;
          claimed_at?: string | null;
          delivered_at?: string | null;
          response_status?: number | null;
          latency_ms?: number | null;
          last_error?: string | null;
          response_body_snippet?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      api_rate_limits: {
        Row: {
          bucket_key: string;
          request_count: number;
          window_start: string;
        };
        Insert: {
          bucket_key: string;
          request_count?: number;
          window_start?: string;
        };
        Update: {
          bucket_key?: string;
          request_count?: number;
          window_start?: string;
        };
        Relationships: [];
      };
      ipqc_products: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          part_no: string | null;
          client_name: string | null;
          specs_json: Json;
          dimensions_json: Json;
          fitment_json: Json;
          master_sample_photo_url: string | null;
          master_sample_ref: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          part_no?: string | null;
          client_name?: string | null;
          specs_json?: Json;
          dimensions_json?: Json;
          fitment_json?: Json;
          master_sample_photo_url?: string | null;
          master_sample_ref?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          part_no?: string | null;
          client_name?: string | null;
          specs_json?: Json;
          dimensions_json?: Json;
          fitment_json?: Json;
          master_sample_photo_url?: string | null;
          master_sample_ref?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      workspace_ops_memory: {
        Row: {
          user_id: string;
          company_name: string | null;
          industry: string | null;
          default_languages: string[] | null;
          manager_whatsapp: string | null;
          default_report_mode: string | null;
          preferences_json: Json;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          company_name?: string | null;
          industry?: string | null;
          default_languages?: string[] | null;
          manager_whatsapp?: string | null;
          default_report_mode?: string | null;
          preferences_json?: Json;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          company_name?: string | null;
          industry?: string | null;
          default_languages?: string[] | null;
          manager_whatsapp?: string | null;
          default_report_mode?: string | null;
          preferences_json?: Json;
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
      claim_webhook_deliveries: {
        Args: {
          p_limit?: number;
          p_owner_id?: string | null;
        };
        Returns: Database["public"]["Tables"]["webhook_deliveries"]["Row"][];
      };
      record_webhook_delivery_result: {
        Args: {
          p_delivery_id: string;
          p_success: boolean;
          p_response_status?: number | null;
          p_latency_ms?: number | null;
          p_last_error?: string | null;
          p_response_snippet?: string | null;
        };
        Returns: Database["public"]["Tables"]["webhook_deliveries"]["Row"];
      };
      prepare_webhook_delivery_replay: {
        Args: {
          p_delivery_id: string;
          p_owner_id: string;
        };
        Returns: Database["public"]["Tables"]["webhook_deliveries"]["Row"] | null;
      };
      check_workspace_api_rate_limit: {
        Args: {
          p_owner_id: string;
          p_limit: number;
          p_window_seconds?: number;
        };
        Returns: {
          allowed: boolean;
          remaining: number;
          reset_at: string;
        }[];
      };
      get_qr_product_library: {
        Args: {
          p_short_code: string;
        };
        Returns: Database["public"]["Tables"]["ipqc_products"]["Row"][];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

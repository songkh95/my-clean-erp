export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      clients: {
        Row: {
          address: string | null
          address_detail: string | null
          billing_date: string | null
          business_number: string | null
          contact_person: string | null
          contract_start_date: string | null
          created_at: string | null
          email: string | null
          id: string
          is_deleted: boolean | null
          is_rollover: boolean | null
          job_title: string | null
          map_lat: number | null
          map_lng: number | null
          memo: string | null
          name: string
          office_phone: string | null
          organization_id: string | null
          parent_id: string | null
          phone: string | null
          popup_memo: string | null
          representative_name: string | null
          status: string | null
          updated_at: string | null
        }
        Insert: {
          address?: string | null
          address_detail?: string | null
          billing_date?: string | null
          business_number?: string | null
          contact_person?: string | null
          contract_start_date?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          is_deleted?: boolean | null
          is_rollover?: boolean | null
          job_title?: string | null
          map_lat?: number | null
          map_lng?: number | null
          memo?: string | null
          name: string
          office_phone?: string | null
          organization_id?: string | null
          parent_id?: string | null
          phone?: string | null
          popup_memo?: string | null
          representative_name?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          address_detail?: string | null
          billing_date?: string | null
          business_number?: string | null
          contact_person?: string | null
          contract_start_date?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          is_deleted?: boolean | null
          is_rollover?: boolean | null
          job_title?: string | null
          map_lat?: number | null
          map_lng?: number | null
          memo?: string | null
          name?: string
          office_phone?: string | null
          organization_id?: string | null
          parent_id?: string | null
          phone?: string | null
          popup_memo?: string | null
          representative_name?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clients_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      consumable_compatible_models: {
        Row: {
          consumable_id: string
          created_at: string | null
          id: string
          machine_model: string
          organization_id: string
        }
        Insert: {
          consumable_id: string
          created_at?: string | null
          id?: string
          machine_model: string
          organization_id: string
        }
        Update: {
          consumable_id?: string
          created_at?: string | null
          id?: string
          machine_model?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "consumable_compatible_models_consumable_id_fkey"
            columns: ["consumable_id"]
            isOneToOne: false
            referencedRelation: "consumables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consumable_compatible_models_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      consumables: {
        Row: {
          category: string
          code: string | null
          color: string | null
          created_at: string | null
          current_stock: number | null
          id: string
          is_active: boolean | null
          is_regenerated: boolean | null
          model_name: string
          organization_id: string
          product_group: string | null
          unit_price: number | null
          life_pages: number | null
        }
        Insert: {
          category: string
          code?: string | null
          color?: string | null
          created_at?: string | null
          current_stock?: number | null
          id?: string
          is_active?: boolean | null
          is_regenerated?: boolean | null
          model_name: string
          organization_id: string
          product_group?: string | null
          unit_price?: number | null
          life_pages?: number | null
        }
        Update: {
          category?: string
          code?: string | null
          color?: string | null
          created_at?: string | null
          current_stock?: number | null
          id?: string
          is_active?: boolean | null
          is_regenerated?: boolean | null
          model_name?: string
          organization_id?: string
          product_group?: string | null
          unit_price?: number | null
          life_pages?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "consumables_org_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_simulations: {
        Row: {
          client_id: string | null
          client_name: string | null
          created_at: string
          created_by: string | null
          id: string
          inputs: Json
          memo: string | null
          model: string | null
          name: string
          organization_id: string
          parts: Json
          summary: Json
          updated_at: string
        }
        Insert: {
          client_id?: string | null
          client_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          inputs?: Json
          memo?: string | null
          model?: string | null
          name?: string
          organization_id: string
          parts?: Json
          summary?: Json
          updated_at?: string
        }
        Update: {
          client_id?: string | null
          client_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          inputs?: Json
          memo?: string | null
          model?: string | null
          name?: string
          organization_id?: string
          parts?: Json
          summary?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_simulations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_simulations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_request_files: {
        Row: {
          uploaded_at: string | null
          created_at: string
          deleted_at: string | null
          downloaded_at: string | null
          downloaded_by: string | null
          duration_sec: number | null
          expires_at: string
          file_name: string | null
          id: string
          kind: string
          organization_id: string
          request_id: string
          size_bytes: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          uploaded_at?: string | null
          created_at?: string
          deleted_at?: string | null
          downloaded_at?: string | null
          downloaded_by?: string | null
          duration_sec?: number | null
          expires_at: string
          file_name?: string | null
          id?: string
          kind: string
          organization_id: string
          request_id: string
          size_bytes: number
          storage_path: string
        }
        Update: {
          uploaded_at?: string | null
          created_at?: string
          deleted_at?: string | null
          downloaded_at?: string | null
          downloaded_by?: string | null
          duration_sec?: number | null
          expires_at?: string
          file_name?: string | null
          id?: string
          kind?: string
          organization_id?: string
          request_id?: string
          size_bytes?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_request_files_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_request_files_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "customer_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_requests: {
        Row: {
          progress_fail_count: number
          progress_locked_until: string | null
          company_name: string | null
          is_test: boolean
          upload_token: string
          assignee_id: string | null
          client_id: string | null
          client_name: string | null
          consent_at: string | null
          content: string | null
          created_at: string
          customer_message: string | null
          done_at: string | null
          id: string
          idempotency_key: string | null
          install_location: string | null
          internal_memo: string | null
          inventory_id: string | null
          machine_label: string | null
          organization_id: string
          qr_code: string | null
          request_no: string
          request_type: string
          requester_name: string | null
          requester_phone: string | null
          scheduled_date: string | null
          service_log_id: string | null
          status: string
          status_changed_at: string
          toner_items: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          progress_fail_count?: number
          progress_locked_until?: string | null
          company_name?: string | null
          is_test?: boolean
          upload_token?: string
          assignee_id?: string | null
          client_id?: string | null
          client_name?: string | null
          consent_at?: string | null
          content?: string | null
          created_at?: string
          customer_message?: string | null
          done_at?: string | null
          id?: string
          idempotency_key?: string | null
          install_location?: string | null
          internal_memo?: string | null
          inventory_id?: string | null
          machine_label?: string | null
          organization_id: string
          qr_code?: string | null
          request_no: string
          request_type: string
          requester_name?: string | null
          requester_phone?: string | null
          scheduled_date?: string | null
          service_log_id?: string | null
          status?: string
          status_changed_at?: string
          toner_items?: Json | null
          updated_at?: string
        }
        Update: {
          progress_fail_count?: number
          progress_locked_until?: string | null
          company_name?: string | null
          is_test?: boolean
          upload_token?: string
          assignee_id?: string | null
          client_id?: string | null
          client_name?: string | null
          consent_at?: string | null
          content?: string | null
          created_at?: string
          customer_message?: string | null
          done_at?: string | null
          id?: string
          idempotency_key?: string | null
          install_location?: string | null
          internal_memo?: string | null
          inventory_id?: string | null
          machine_label?: string | null
          organization_id?: string
          qr_code?: string | null
          request_no?: string
          request_type?: string
          requester_name?: string | null
          requester_phone?: string | null
          scheduled_date?: string | null
          service_log_id?: string | null
          status?: string
          status_changed_at?: string
          toner_items?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_requests_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_requests_service_log_id_fkey"
            columns: ["service_log_id"]
            isOneToOne: false
            referencedRelation: "service_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      dashboard_todos: {
        Row: {
          created_at: string
          done: boolean
          due_date: string | null
          id: string
          organization_id: string
          text: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          done?: boolean
          due_date?: string | null
          id?: string
          organization_id: string
          text: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          done?: boolean
          due_date?: string | null
          id?: string
          organization_id?: string
          text?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dashboard_todos_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory: {
        Row: {
          billing_date: string | null
          billing_group_id: string | null
          brand: string | null
          category: string
          client_id: string | null
          contract_end_date: string | null
          contract_start_date: string | null
          contract_type: string | null
          contract_years: number | null
          created_at: string
          deleted_at: string | null
          department: string | null
          deposit: number | null
          id: string
          initial_count_bw: number | null
          initial_count_bw_a3: number | null
          initial_count_col: number | null
          initial_count_col_a3: number | null
          initial_toner_cost: number | null
          install_location: string | null
          ip_address: string | null
          is_deleted: boolean
          last_status_updated_at: string | null
          location_updated_at: string | null
          location_updated_by: string | null
          memo: string | null
          model_name: string
          organization_id: string
          plan_basic_cnt_bw: number | null
          plan_basic_cnt_col: number | null
          plan_basic_fee: number | null
          plan_price_bw: number | null
          plan_price_col: number | null
          plan_weight_a3_bw: number | null
          plan_weight_a3_col: number | null
          product_condition: string | null
          purchase_date: string | null
          purchase_price: number | null
          sale_price: number | null
          serial_number: string
          setup_cost: number | null
          status: string
          type: string
        }
        Insert: {
          billing_date?: string | null
          billing_group_id?: string | null
          brand?: string | null
          category: string
          client_id?: string | null
          contract_end_date?: string | null
          contract_start_date?: string | null
          contract_type?: string | null
          contract_years?: number | null
          created_at?: string
          deleted_at?: string | null
          department?: string | null
          deposit?: number | null
          id?: string
          initial_count_bw?: number | null
          initial_count_bw_a3?: number | null
          initial_count_col?: number | null
          initial_count_col_a3?: number | null
          initial_toner_cost?: number | null
          install_location?: string | null
          ip_address?: string | null
          is_deleted?: boolean
          last_status_updated_at?: string | null
          location_updated_at?: string | null
          location_updated_by?: string | null
          memo?: string | null
          model_name: string
          organization_id: string
          plan_basic_cnt_bw?: number | null
          plan_basic_cnt_col?: number | null
          plan_basic_fee?: number | null
          plan_price_bw?: number | null
          plan_price_col?: number | null
          plan_weight_a3_bw?: number | null
          plan_weight_a3_col?: number | null
          product_condition?: string | null
          purchase_date?: string | null
          purchase_price?: number | null
          sale_price?: number | null
          serial_number: string
          setup_cost?: number | null
          status?: string
          type: string
        }
        Update: {
          billing_date?: string | null
          billing_group_id?: string | null
          brand?: string | null
          category?: string
          client_id?: string | null
          contract_end_date?: string | null
          contract_start_date?: string | null
          contract_type?: string | null
          contract_years?: number | null
          created_at?: string
          deleted_at?: string | null
          department?: string | null
          deposit?: number | null
          id?: string
          initial_count_bw?: number | null
          initial_count_bw_a3?: number | null
          initial_count_col?: number | null
          initial_count_col_a3?: number | null
          initial_toner_cost?: number | null
          install_location?: string | null
          ip_address?: string | null
          is_deleted?: boolean
          last_status_updated_at?: string | null
          location_updated_at?: string | null
          location_updated_by?: string | null
          memo?: string | null
          model_name?: string
          organization_id?: string
          plan_basic_cnt_bw?: number | null
          plan_basic_cnt_col?: number | null
          plan_basic_fee?: number | null
          plan_price_bw?: number | null
          plan_price_col?: number | null
          plan_weight_a3_bw?: number | null
          plan_weight_a3_col?: number | null
          product_condition?: string | null
          purchase_date?: string | null
          purchase_price?: number | null
          sale_price?: number | null
          serial_number?: string
          setup_cost?: number | null
          status?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      machine_history: {
        Row: {
          action_type: string
          bw_a3_count: number | null
          bw_count: number | null
          client_id: string | null
          col_a3_count: number | null
          col_count: number | null
          id: string
          inventory_id: string | null
          is_replacement: boolean | null
          memo: string | null
          organization_id: string | null
          recorded_at: string | null
        }
        Insert: {
          action_type: string
          bw_a3_count?: number | null
          bw_count?: number | null
          client_id?: string | null
          col_a3_count?: number | null
          col_count?: number | null
          id?: string
          inventory_id?: string | null
          is_replacement?: boolean | null
          memo?: string | null
          organization_id?: string | null
          recorded_at?: string | null
        }
        Update: {
          action_type?: string
          bw_a3_count?: number | null
          bw_count?: number | null
          client_id?: string | null
          col_a3_count?: number | null
          col_count?: number | null
          id?: string
          inventory_id?: string | null
          is_replacement?: boolean | null
          memo?: string | null
          organization_id?: string | null
          recorded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "machine_history_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_history_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_history_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          address: string | null
          business_item: string | null
          business_number: string | null
          business_type: string | null
          created_at: string | null
          email: string | null
          id: string
          is_deleted: boolean | null
          name: string
          plan_type: string | null
          representative_name: string | null
          updated_at: string | null
        }
        Insert: {
          address?: string | null
          business_item?: string | null
          business_number?: string | null
          business_type?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          is_deleted?: boolean | null
          name: string
          plan_type?: string | null
          representative_name?: string | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          business_item?: string | null
          business_number?: string | null
          business_type?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          is_deleted?: boolean | null
          name?: string
          plan_type?: string | null
          representative_name?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      product_group_models: {
        Row: {
          created_at: string | null
          id: string
          machine_model: string
          organization_id: string
          product_group_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          machine_model: string
          organization_id: string
          product_group_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          machine_model?: string
          organization_id?: string
          product_group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_group_models_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_group_models_product_group_id_fkey"
            columns: ["product_group_id"]
            isOneToOne: false
            referencedRelation: "product_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      product_groups: {
        Row: {
          created_at: string | null
          id: string
          memo: string | null
          name: string
          organization_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          memo?: string | null
          name: string
          organization_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          memo?: string | null
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_groups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string | null
          id: string
          is_deleted: boolean | null
          name: string | null
          organization_id: string | null
          role: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id: string
          is_deleted?: boolean | null
          name?: string | null
          organization_id?: string | null
          role?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          is_deleted?: boolean | null
          name?: string | null
          organization_id?: string | null
          role?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_manuals: {
        Row: {
          body: string | null
          created_at: string
          id: string
          is_active: boolean
          model_name: string | null
          organization_id: string
          sort_order: number
          title: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          model_name?: string | null
          organization_id: string
          sort_order?: number
          title: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          model_name?: string | null
          organization_id?: string
          sort_order?: number
          title?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "qr_manuals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_settings: {
        Row: {
          business_hours: string | null
          consent_text: string | null
          privacy_text: string | null
          attachment_cap_mb: number
          base_url: string | null
          db_limit_mb: number
          label_note: string
          label_phone: string | null
          label_title: string | null
          organization_id: string
          retain_days_after_done: number
          retain_days_max: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_hours?: string | null
          consent_text?: string | null
          privacy_text?: string | null
          attachment_cap_mb?: number
          base_url?: string | null
          db_limit_mb?: number
          label_note?: string
          label_phone?: string | null
          label_title?: string | null
          organization_id: string
          retain_days_after_done?: number
          retain_days_max?: number
          updated_at?: string
        }
        Update: {
          business_hours?: string | null
          consent_text?: string | null
          privacy_text?: string | null
          attachment_cap_mb?: number
          base_url?: string | null
          db_limit_mb?: number
          label_note?: string
          label_phone?: string | null
          label_title?: string | null
          organization_id?: string
          retain_days_after_done?: number
          retain_days_max?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "qr_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_tag_batches: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          label_format: string
          organization_id: string
          tag_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          label_format: string
          organization_id: string
          tag_count: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          label_format?: string
          organization_id?: string
          tag_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "qr_tag_batches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_tag_events: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          from_inventory_id: string | null
          id: string
          organization_id: string
          reason: string | null
          tag_id: string
          to_inventory_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          from_inventory_id?: string | null
          id?: string
          organization_id: string
          reason?: string | null
          tag_id: string
          to_inventory_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          from_inventory_id?: string | null
          id?: string
          organization_id?: string
          reason?: string | null
          tag_id?: string
          to_inventory_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "qr_tag_events_from_inventory_id_fkey"
            columns: ["from_inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_tag_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_tag_events_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "qr_tags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_tag_events_to_inventory_id_fkey"
            columns: ["to_inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_tags: {
        Row: {
          assigned_at: string | null
          assigned_by: string | null
          batch_id: string | null
          code: string
          created_at: string
          id: string
          inventory_id: string | null
          last_scanned_at: string | null
          organization_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          assigned_by?: string | null
          batch_id?: string | null
          code: string
          created_at?: string
          id?: string
          inventory_id?: string | null
          last_scanned_at?: string | null
          organization_id: string
          status?: string
        }
        Update: {
          assigned_at?: string | null
          assigned_by?: string | null
          batch_id?: string | null
          code?: string
          created_at?: string
          id?: string
          inventory_id?: string | null
          last_scanned_at?: string | null
          organization_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "qr_tags_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "qr_tag_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_tags_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_tags_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_branding: {
        Row: {
          hq_logo_path: string | null
          organization_id: string
          stamp_path: string | null
          updated_at: string
        }
        Insert: {
          hq_logo_path?: string | null
          organization_id: string
          stamp_path?: string | null
          updated_at?: string
        }
        Update: {
          hq_logo_path?: string | null
          organization_id?: string
          stamp_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_branding_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_items: {
        Row: {
          amount_text: string | null
          created_at: string
          description: string
          exclude_from_total: boolean
          id: string
          organization_id: string
          quantity: number
          quote_id: string
          sort_order: number
          unit: string
          unit_price: number
          unit_price_text: string | null
        }
        Insert: {
          amount_text?: string | null
          created_at?: string
          description?: string
          exclude_from_total?: boolean
          id?: string
          organization_id: string
          quantity?: number
          quote_id: string
          sort_order?: number
          unit?: string
          unit_price?: number
          unit_price_text?: string | null
        }
        Update: {
          amount_text?: string | null
          created_at?: string
          description?: string
          exclude_from_total?: boolean
          id?: string
          organization_id?: string
          quantity?: number
          quote_id?: string
          sort_order?: number
          unit?: string
          unit_price?: number
          unit_price_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quote_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_items_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      quotes: {
        Row: {
          client_id: string | null
          client_name: string
          created_at: string
          created_by: string | null
          footer_notice: string | null
          id: string
          intro: string
          issuer_address: string | null
          issuer_biz_no: string | null
          issuer_blog: string | null
          issuer_ceo: string | null
          issuer_company: string | null
          issuer_homepage: string | null
          issuer_hp: string | null
          issuer_manager: string | null
          issuer_partner: string | null
          issuer_tel: string | null
          notes: string | null
          organization_id: string
          quote_date: string
          quote_no: string | null
          status: string
          title: string
          updated_at: string
          vat_rate: number
        }
        Insert: {
          client_id?: string | null
          client_name?: string
          created_at?: string
          created_by?: string | null
          footer_notice?: string | null
          id?: string
          intro?: string
          issuer_address?: string | null
          issuer_biz_no?: string | null
          issuer_blog?: string | null
          issuer_ceo?: string | null
          issuer_company?: string | null
          issuer_homepage?: string | null
          issuer_hp?: string | null
          issuer_manager?: string | null
          issuer_partner?: string | null
          issuer_tel?: string | null
          notes?: string | null
          organization_id: string
          quote_date?: string
          quote_no?: string | null
          status?: string
          title?: string
          updated_at?: string
          vat_rate?: number
        }
        Update: {
          client_id?: string | null
          client_name?: string
          created_at?: string
          created_by?: string | null
          footer_notice?: string | null
          id?: string
          intro?: string
          issuer_address?: string | null
          issuer_biz_no?: string | null
          issuer_blog?: string | null
          issuer_ceo?: string | null
          issuer_company?: string | null
          issuer_homepage?: string | null
          issuer_hp?: string | null
          issuer_manager?: string | null
          issuer_partner?: string | null
          issuer_tel?: string | null
          notes?: string | null
          organization_id?: string
          quote_date?: string
          quote_no?: string | null
          status?: string
          title?: string
          updated_at?: string
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      service_log_images: {
        Row: {
          created_at: string | null
          file_name: string | null
          id: string
          organization_id: string
          service_log_id: string
          storage_path: string
        }
        Insert: {
          created_at?: string | null
          file_name?: string | null
          id?: string
          organization_id: string
          service_log_id: string
          storage_path: string
        }
        Update: {
          created_at?: string | null
          file_name?: string | null
          id?: string
          organization_id?: string
          service_log_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_log_images_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_log_images_service_log_id_fkey"
            columns: ["service_log_id"]
            isOneToOne: false
            referencedRelation: "service_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      service_logs: {
        Row: {
          action_detail: string | null
          client_id: string | null
          client_name: string | null
          created_at: string | null
          id: string
          inventory_id: string | null
          log_kind: string
          machine_model: string | null
          manager_id: string | null
          memo: string | null
          meter_bw: number | null
          meter_col: number | null
          organization_id: string
          service_type: string
          spare_stock: string | null
          spare_stock_at: string | null
          status: string
          symptom: string | null
          updated_at: string | null
          visit_date: string
        }
        Insert: {
          action_detail?: string | null
          client_id?: string | null
          client_name?: string | null
          created_at?: string | null
          id?: string
          inventory_id?: string | null
          log_kind?: string
          machine_model?: string | null
          manager_id?: string | null
          memo?: string | null
          meter_bw?: number | null
          meter_col?: number | null
          organization_id: string
          service_type: string
          spare_stock?: string | null
          spare_stock_at?: string | null
          status?: string
          symptom?: string | null
          updated_at?: string | null
          visit_date?: string
        }
        Update: {
          action_detail?: string | null
          client_id?: string | null
          client_name?: string | null
          created_at?: string | null
          id?: string
          inventory_id?: string | null
          log_kind?: string
          machine_model?: string | null
          manager_id?: string | null
          memo?: string | null
          meter_bw?: number | null
          meter_col?: number | null
          organization_id?: string
          service_type?: string
          spare_stock?: string | null
          spare_stock_at?: string | null
          status?: string
          symptom?: string | null
          updated_at?: string | null
          visit_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_logs_client_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_logs_inventory_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_logs_manager_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_logs_org_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      service_parts_usage: {
        Row: {
          consumable_id: string
          created_at: string | null
          id: string
          quantity: number | null
          service_log_id: string
          stock_status: string
        }
        Insert: {
          consumable_id: string
          created_at?: string | null
          id?: string
          quantity?: number | null
          service_log_id: string
          stock_status?: string
        }
        Update: {
          consumable_id?: string
          created_at?: string | null
          id?: string
          quantity?: number | null
          service_log_id?: string
          stock_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "parts_usage_consumable_fkey"
            columns: ["consumable_id"]
            isOneToOne: false
            referencedRelation: "consumables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_usage_log_fkey"
            columns: ["service_log_id"]
            isOneToOne: false
            referencedRelation: "service_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      settlement_details: {
        Row: {
          calculated_amount: number | null
          converted_usage_bw: number | null
          converted_usage_col: number | null
          curr_count_bw: number | null
          curr_count_bw_a3: number | null
          curr_count_col: number | null
          curr_count_col_a3: number | null
          id: string
          inventory_id: string | null
          is_paid: boolean | null
          is_replacement_record: boolean | null
          last_modified_at: string | null
          last_modified_by: string | null
          prev_count_bw: number | null
          prev_count_bw_a3: number | null
          prev_count_col: number | null
          prev_count_col_a3: number | null
          settlement_id: string | null
          usage_bw: number | null
          usage_bw_a3: number | null
          usage_col: number | null
          usage_col_a3: number | null
        }
        Insert: {
          calculated_amount?: number | null
          converted_usage_bw?: number | null
          converted_usage_col?: number | null
          curr_count_bw?: number | null
          curr_count_bw_a3?: number | null
          curr_count_col?: number | null
          curr_count_col_a3?: number | null
          id?: string
          inventory_id?: string | null
          is_paid?: boolean | null
          is_replacement_record?: boolean | null
          last_modified_at?: string | null
          last_modified_by?: string | null
          prev_count_bw?: number | null
          prev_count_bw_a3?: number | null
          prev_count_col?: number | null
          prev_count_col_a3?: number | null
          settlement_id?: string | null
          usage_bw?: number | null
          usage_bw_a3?: number | null
          usage_col?: number | null
          usage_col_a3?: number | null
        }
        Update: {
          calculated_amount?: number | null
          converted_usage_bw?: number | null
          converted_usage_col?: number | null
          curr_count_bw?: number | null
          curr_count_bw_a3?: number | null
          curr_count_col?: number | null
          curr_count_col_a3?: number | null
          id?: string
          inventory_id?: string | null
          is_paid?: boolean | null
          is_replacement_record?: boolean | null
          last_modified_at?: string | null
          last_modified_by?: string | null
          prev_count_bw?: number | null
          prev_count_bw_a3?: number | null
          prev_count_col?: number | null
          prev_count_col_a3?: number | null
          settlement_id?: string | null
          usage_bw?: number | null
          usage_bw_a3?: number | null
          usage_col?: number | null
          usage_col_a3?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "settlement_details_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlement_details_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "settlements"
            referencedColumns: ["id"]
          },
        ]
      }
      settlements: {
        Row: {
          basic_fee_snapshot: number | null
          billing_date: string | null
          billing_month: number
          billing_year: number
          client_id: string | null
          created_at: string | null
          extra_fee: number | null
          id: string
          is_paid: boolean | null
          memo: string | null
          organization_id: string | null
          sent_at: string | null
          total_amount: number | null
          total_usage_bw: number | null
          total_usage_col: number | null
        }
        Insert: {
          basic_fee_snapshot?: number | null
          billing_date?: string | null
          billing_month: number
          billing_year: number
          client_id?: string | null
          created_at?: string | null
          extra_fee?: number | null
          id?: string
          is_paid?: boolean | null
          memo?: string | null
          organization_id?: string | null
          sent_at?: string | null
          total_amount?: number | null
          total_usage_bw?: number | null
          total_usage_col?: number | null
        }
        Update: {
          basic_fee_snapshot?: number | null
          billing_date?: string | null
          billing_month?: number
          billing_year?: number
          client_id?: string | null
          created_at?: string | null
          extra_fee?: number | null
          id?: string
          is_paid?: boolean | null
          memo?: string | null
          organization_id?: string | null
          sent_at?: string | null
          total_amount?: number | null
          total_usage_bw?: number | null
          total_usage_col?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "settlements_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_invoices: {
        Row: {
          amount: number | null
          approval_no: string | null
          created_at: string
          created_by: string | null
          id: string
          issued_at: string | null
          memo: string | null
          organization_id: string
          original_invoice_id: string | null
          settlement_id: string
          status: string
        }
        Insert: {
          amount?: number | null
          approval_no?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          issued_at?: string | null
          memo?: string | null
          organization_id: string
          original_invoice_id?: string | null
          settlement_id: string
          status?: string
        }
        Update: {
          amount?: number | null
          approval_no?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          issued_at?: string | null
          memo?: string | null
          organization_id?: string
          original_invoice_id?: string | null
          settlement_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "tax_invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_invoices_original_invoice_id_fkey"
            columns: ["original_invoice_id"]
            isOneToOne: false
            referencedRelation: "tax_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_invoices_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "settlements"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_storage_usage: { Args: never; Returns: Json }
      qr_expired_files: {
        Args: { p_org?: string; p_limit?: number }
        Returns: { id: string; storage_path: string }[]
      }
      qr_progress_detail: {
        Args: { p_code: string; p_request_id: string; p_last4: string }
        Returns: Json
      }
      qr_progress_list: { Args: { p_code: string }; Returns: Json }
      qr_confirm_upload: {
        Args: { p_file_id: string; p_token: string }
        Returns: boolean
      }
      qr_lookup: { Args: { p_code: string }; Returns: Json }
      qr_request_upload: {
        Args: {
          p_request_id: string
          p_token: string
          p_kind: string
          p_size: number
          p_ext: string
          p_duration?: number
        }
        Returns: Json
      }
      qr_submit_request: {
        Args: {
          p_code: string
          p_type: string
          p_toner: Json
          p_name: string
          p_phone: string
          p_content: string
          p_company: string
          p_consent: boolean
          p_key: string
          p_test?: boolean
        }
        Returns: Json
      }
      qr_upload_slot_ok: { Args: { p_path: string }; Returns: boolean }
      assign_qr_tag: {
        Args: {
          p_code: string
          p_inventory_id: string
          p_install_location: string
          p_ip_address: string
          p_memo: string
          p_reason?: string
        }
        Returns: Json
      }
      create_qr_batch: {
        Args: { p_count: number; p_label_format: string }
        Returns: string
      }
      adjust_consumable_stock: {
        Args: { p_delta: number; p_id: string }
        Returns: number
      }
      decrement_stock: {
        Args: { amount: number; row_id: string }
        Returns: number
      }
      get_my_org_id: { Args: never; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

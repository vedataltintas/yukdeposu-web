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
      admin_ledger: {
        Row: {
          amount: number
          carrier_id: string | null
          created_at: string
          id: string
          invoice_id: string | null
          request_id: string | null
        }
        Insert: {
          amount: number
          carrier_id?: string | null
          created_at?: string
          id?: string
          invoice_id?: string | null
          request_id?: string | null
        }
        Update: {
          amount?: number
          carrier_id?: string | null
          created_at?: string
          id?: string
          invoice_id?: string | null
          request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_ledger_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_ledger_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "load_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_signup_codes: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
        }
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          value: string
        }
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      assignments: {
        Row: {
          carrier_id: string
          created_at: string
          driver_id: string | null
          id: string
          notes: string | null
          request_id: string
          updated_at: string
          vehicle_id: string | null
        }
        Insert: {
          carrier_id: string
          created_at?: string
          driver_id?: string | null
          id?: string
          notes?: string | null
          request_id: string
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          carrier_id?: string
          created_at?: string
          driver_id?: string | null
          id?: string
          notes?: string | null
          request_id?: string
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assignments_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "load_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          carrier_approved_at: string | null
          carrier_id: string
          content: string
          created_at: string
          customer_approved_at: string | null
          customer_id: string
          fully_signed_at: string | null
          id: string
          offer_id: string
          price: number
          request_id: string
          updated_at: string
        }
        Insert: {
          carrier_approved_at?: string | null
          carrier_id: string
          content: string
          created_at?: string
          customer_approved_at?: string | null
          customer_id: string
          fully_signed_at?: string | null
          id?: string
          offer_id: string
          price: number
          request_id: string
          updated_at?: string
        }
        Update: {
          carrier_approved_at?: string | null
          carrier_id?: string
          content?: string
          created_at?: string
          customer_approved_at?: string | null
          customer_id?: string
          fully_signed_at?: string | null
          id?: string
          offer_id?: string
          price?: number
          request_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contracts_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "load_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_departments: {
        Row: {
          created_at: string
          created_by: string | null
          key: string
          label: string
          sections: string[]
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          key: string
          label: string
          sections?: string[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          key?: string
          label?: string
          sections?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      drivers: {
        Row: {
          carrier_id: string
          created_at: string
          full_name: string
          id: string
          license_image_url: string | null
          license_no: string | null
          phone: string | null
          updated_at: string
          vehicle_id: string | null
        }
        Insert: {
          carrier_id: string
          created_at?: string
          full_name: string
          id?: string
          license_image_url?: string | null
          license_no?: string | null
          phone?: string | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          carrier_id?: string
          created_at?: string
          full_name?: string
          id?: string
          license_image_url?: string | null
          license_no?: string | null
          phone?: string | null
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "drivers_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drivers_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount: number
          carrier_id: string | null
          created_at: string
          customer_id: string | null
          id: string
          issued_at: string
          notes: string | null
          request_id: string | null
          source: string
        }
        Insert: {
          amount: number
          carrier_id?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          issued_at?: string
          notes?: string | null
          request_id?: string | null
          source?: string
        }
        Update: {
          amount?: number
          carrier_id?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          issued_at?: string
          notes?: string | null
          request_id?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "load_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      job_messages: {
        Row: {
          action: Json | null
          action_for: string | null
          action_status: string | null
          content: string
          created_at: string
          id: string
          kind: string
          request_id: string
          resolved_by: string | null
          sender_id: string | null
        }
        Insert: {
          action?: Json | null
          action_for?: string | null
          action_status?: string | null
          content?: string
          created_at?: string
          id?: string
          kind?: string
          request_id: string
          resolved_by?: string | null
          sender_id?: string | null
        }
        Update: {
          action?: Json | null
          action_for?: string | null
          action_status?: string | null
          content?: string
          created_at?: string
          id?: string
          kind?: string
          request_id?: string
          resolved_by?: string | null
          sender_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "job_messages_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "load_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          assigned_to: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          ip_hash: string | null
          message: string | null
          notes: string | null
          phone: string | null
          source: string | null
          status: string
          updated_at: string
          user_agent: string | null
        }
        Insert: {
          assigned_to?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          ip_hash?: string | null
          message?: string | null
          notes?: string | null
          phone?: string | null
          source?: string | null
          status?: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          ip_hash?: string | null
          message?: string | null
          notes?: string | null
          phone?: string | null
          source?: string | null
          status?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      live_locations: {
        Row: {
          carrier_id: string
          heading: number | null
          latitude: number
          longitude: number
          speed_kmh: number | null
          updated_at: string
        }
        Insert: {
          carrier_id: string
          heading?: number | null
          latitude: number
          longitude: number
          speed_kmh?: number | null
          updated_at?: string
        }
        Update: {
          carrier_id?: string
          heading?: number | null
          latitude?: number
          longitude?: number
          speed_kmh?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      load_requests: {
        Row: {
          assigned_carrier_id: string | null
          created_at: string
          customer_id: string
          delivered_at: string | null
          delivery_address: string
          delivery_lat: number | null
          delivery_lng: number | null
          description: string | null
          height_cm: number | null
          id: string
          length_cm: number | null
          pickup_address: string
          pickup_lat: number | null
          pickup_lng: number | null
          recipient_name: string | null
          recipient_phone: string | null
          recipient_role: string | null
          status: Database["public"]["Enums"]["load_status"]
          title: string
          updated_at: string
          vehicle_type: string
          weight_kg: number | null
          width_cm: number | null
        }
        Insert: {
          assigned_carrier_id?: string | null
          created_at?: string
          customer_id: string
          delivered_at?: string | null
          delivery_address: string
          delivery_lat?: number | null
          delivery_lng?: number | null
          description?: string | null
          height_cm?: number | null
          id?: string
          length_cm?: number | null
          pickup_address: string
          pickup_lat?: number | null
          pickup_lng?: number | null
          recipient_name?: string | null
          recipient_phone?: string | null
          recipient_role?: string | null
          status?: Database["public"]["Enums"]["load_status"]
          title: string
          updated_at?: string
          vehicle_type: string
          weight_kg?: number | null
          width_cm?: number | null
        }
        Update: {
          assigned_carrier_id?: string | null
          created_at?: string
          customer_id?: string
          delivered_at?: string | null
          delivery_address?: string
          delivery_lat?: number | null
          delivery_lng?: number | null
          description?: string | null
          height_cm?: number | null
          id?: string
          length_cm?: number | null
          pickup_address?: string
          pickup_lat?: number | null
          pickup_lng?: number | null
          recipient_name?: string | null
          recipient_phone?: string | null
          recipient_role?: string | null
          status?: Database["public"]["Enums"]["load_status"]
          title?: string
          updated_at?: string
          vehicle_type?: string
          weight_kg?: number | null
          width_cm?: number | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          link: string | null
          read: boolean
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read?: boolean
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read?: boolean
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      offers: {
        Row: {
          carrier_id: string
          created_at: string
          id: string
          message: string | null
          price: number
          request_id: string
          status: Database["public"]["Enums"]["offer_status"]
          updated_at: string
        }
        Insert: {
          carrier_id: string
          created_at?: string
          id?: string
          message?: string | null
          price: number
          request_id: string
          status?: Database["public"]["Enums"]["offer_status"]
          updated_at?: string
        }
        Update: {
          carrier_id?: string
          created_at?: string
          id?: string
          message?: string | null
          price?: number
          request_id?: string
          status?: Database["public"]["Enums"]["offer_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "offers_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "load_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          address: string | null
          company_name: string | null
          created_at: string
          department: string | null
          full_name: string | null
          id: string
          phone: string | null
          tax_no: string | null
          tax_office: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          company_name?: string | null
          created_at?: string
          department?: string | null
          full_name?: string | null
          id: string
          phone?: string | null
          tax_no?: string | null
          tax_office?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          company_name?: string | null
          created_at?: string
          department?: string | null
          full_name?: string | null
          id?: string
          phone?: string | null
          tax_no?: string | null
          tax_office?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_seen_at: string
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_seen_at?: string
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_seen_at?: string
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      role_audit_log: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          id: string
          metadata: Json | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          id?: string
          metadata?: Json | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          id?: string
          metadata?: Json | null
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vehicles: {
        Row: {
          brand_model: string | null
          carrier_id: string
          created_at: string
          id: string
          load_capacity_kg: number | null
          load_height_cm: number | null
          load_length_cm: number | null
          load_width_cm: number | null
          plate: string
          updated_at: string
        }
        Insert: {
          brand_model?: string | null
          carrier_id: string
          created_at?: string
          id?: string
          load_capacity_kg?: number | null
          load_height_cm?: number | null
          load_length_cm?: number | null
          load_width_cm?: number | null
          plate: string
          updated_at?: string
        }
        Update: {
          brand_model?: string | null
          carrier_id?: string
          created_at?: string
          id?: string
          load_capacity_kg?: number | null
          load_height_cm?: number | null
          load_length_cm?: number | null
          load_width_cm?: number | null
          plate?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      carrier_has_offer_on_request: {
        Args: { _carrier_id: string; _request_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_job_participant: {
        Args: { _request_id: string; _uid: string }
        Returns: boolean
      }
      nearby_carriers: {
        Args: { _radius_km?: number; _request_id: string }
        Returns: {
          carrier_id: string
          distance_km: number
          full_name: string
          latitude: number
          longitude: number
          updated_at: string
        }[]
      }
    }
    Enums: {
      app_role: "musteri" | "tasiyici" | "admin"
      load_status:
        | "open"
        | "assigned"
        | "in_transit"
        | "completed"
        | "cancelled"
      offer_status: "pending" | "accepted" | "rejected" | "withdrawn"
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
    Enums: {
      app_role: ["musteri", "tasiyici", "admin"],
      load_status: ["open", "assigned", "in_transit", "completed", "cancelled"],
      offer_status: ["pending", "accepted", "rejected", "withdrawn"],
    },
  },
} as const

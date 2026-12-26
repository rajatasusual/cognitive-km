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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      inquiries: {
        Row: {
          answer: NonNullable<Json>
          created_at: string
          excluded_restricted: number
          id: string
          include_restricted: boolean
          model: string | null
          proposals_sent_at: string | null
          question: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer?: NonNullable<Json>
          created_at?: string
          excluded_restricted?: number
          id?: string
          include_restricted?: boolean
          model?: string | null
          proposals_sent_at?: string | null
          question: string
          user_id?: string
        }
        Update: {
          answer?: NonNullable<Json>
          created_at?: string
          excluded_restricted?: number
          id?: string
          include_restricted?: boolean
          model?: string | null
          proposals_sent_at?: string | null
          question?: string
          user_id?: string
        }
        Relationships: []
      }
      knowledge_events: {
        Row: {
          actor: string
          created_at: string
          event_type: string
          id: string
          model: string | null
          note: string
          object_id: string | null
          object_title: string | null
          previous_state: string | null
          resulting_state: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor?: string
          created_at?: string
          event_type: string
          id?: string
          model?: string | null
          note?: string
          object_id?: string | null
          object_title?: string | null
          previous_state?: string | null
          resulting_state?: string | null
          user_id?: string
        }
        Update: {
          actor?: string
          created_at?: string
          event_type?: string
          id?: string
          model?: string | null
          note?: string
          object_id?: string | null
          object_title?: string | null
          previous_state?: string | null
          resulting_state?: string | null
          user_id?: string
        }
        Relationships: []
      }
      knowledge_objects: {
        Row: {
          content: string
          context: string
          created_at: string
          details: NonNullable<Json>
          epistemic_status: string
          id: string
          institutional_status: string
          occurred_on: string | null
          origin: string
          source_excerpt: string | null
          source_id: string | null
          title: string
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          context?: string
          created_at?: string
          details?: NonNullable<Json>
          epistemic_status?: string
          id?: string
          institutional_status?: string
          occurred_on?: string | null
          origin?: string
          source_excerpt?: string | null
          source_id?: string | null
          title: string
          type: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          content?: string
          context?: string
          created_at?: string
          details?: NonNullable<Json>
          epistemic_status?: string
          id?: string
          institutional_status?: string
          occurred_on?: string | null
          origin?: string
          source_excerpt?: string | null
          source_id?: string | null
          title?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_objects_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      relationships: {
        Row: {
          contradiction_type: string | null
          created_at: string
          id: string
          origin: string
          rationale: string
          source_object_id: string
          status: string
          target_object_id: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contradiction_type?: string | null
          created_at?: string
          id?: string
          origin?: string
          rationale?: string
          source_object_id: string
          status?: string
          target_object_id: string
          type: string
          user_id?: string
        }
        Update: {
          contradiction_type?: string | null
          created_at?: string
          id?: string
          origin?: string
          rationale?: string
          source_object_id?: string
          status?: string
          target_object_id?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "relationships_source_object_id_fkey"
            columns: ["source_object_id"]
            isOneToOne: false
            referencedRelation: "knowledge_objects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "relationships_target_object_id_fkey"
            columns: ["target_object_id"]
            isOneToOne: false
            referencedRelation: "knowledge_objects"
            referencedColumns: ["id"]
          },
        ]
      }
      sources: {
        Row: {
          classification: string | null
          content: string
          created_at: string
          document_date: string | null
          file_name: string | null
          id: string
          is_reference: boolean
          kind: string
          notes: string
          owner: string | null
          scope: string | null
          source_family: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          classification?: string | null
          content: string
          created_at?: string
          document_date?: string | null
          file_name?: string | null
          id?: string
          is_reference?: boolean
          kind?: string
          notes?: string
          owner?: string | null
          scope?: string | null
          source_family?: string | null
          title: string
          user_id?: string
        }
        Update: {
          classification?: string | null
          content?: string
          created_at?: string
          document_date?: string | null
          file_name?: string | null
          id?: string
          is_reference?: boolean
          kind?: string
          notes?: string
          owner?: string | null
          scope?: string | null
          source_family?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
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

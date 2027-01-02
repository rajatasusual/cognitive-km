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
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_email: string
          actor_id: string | null
          actor_role: string
          created_at: string
          event_type: string
          id: string
          ip: string
          new_value: Json | null
          outcome: string
          previous_value: Json | null
          target_id: string
          target_label: string
          target_type: string
          tenant_id: string | null
          tenant_name: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          actor_email?: string
          actor_id?: string | null
          actor_role?: string
          created_at?: string
          event_type: string
          id?: string
          ip?: string
          new_value?: Json | null
          outcome?: string
          previous_value?: Json | null
          target_id?: string
          target_label?: string
          target_type?: string
          tenant_id?: string | null
          tenant_name?: string
        }
        Update: {
          action?: string
          actor_email?: string
          actor_id?: string | null
          actor_role?: string
          created_at?: string
          event_type?: string
          id?: string
          ip?: string
          new_value?: Json | null
          outcome?: string
          previous_value?: Json | null
          target_id?: string
          target_label?: string
          target_type?: string
          tenant_id?: string | null
          tenant_name?: string
        }
        Relationships: []
      }
      business_units: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          parent_id: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          name: string
          parent_id?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          parent_id?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_units_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "business_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_units_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      engagement_teams: {
        Row: {
          engagement_id: string
          team_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          engagement_id: string
          team_id: string
          tenant_id: string
        }
        Update: {
          engagement_id?: string
          team_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "engagement_teams_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "engagements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "engagement_teams_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "engagement_teams_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      engagements: {
        Row: {
          classification: string
          client: string
          code: string
          created_at: string
          end_date: string | null
          engagement_type: string
          id: string
          industry: string
          manager_id: string | null
          name: string
          partner: string
          programme_id: string | null
          service_line: string
          start_date: string | null
          status: string
          tenant_id: string
          theme: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          classification?: string
          client?: string
          code: string
          created_at?: string
          end_date?: string | null
          engagement_type?: string
          id?: string
          industry?: string
          manager_id?: string | null
          name: string
          partner?: string
          programme_id?: string | null
          service_line?: string
          start_date?: string | null
          status?: string
          tenant_id: string
          theme?: string
          updated_at?: string
        }
        Update: {
          classification?: string
          client?: string
          code?: string
          created_at?: string
          end_date?: string | null
          engagement_type?: string
          id?: string
          industry?: string
          manager_id?: string | null
          name?: string
          partner?: string
          programme_id?: string | null
          service_line?: string
          start_date?: string | null
          status?: string
          tenant_id?: string
          theme?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "engagements_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "engagements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      hypothesis_investigation_evidence: {
        Row: {
          created_at: string
          falsifier_index: number | null
          id: string
          investigation_id: string
          knowledge_object_id: string
          origin_key: string
          rationale: string
          relevance: string
          stance: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          falsifier_index?: number | null
          id?: string
          investigation_id: string
          knowledge_object_id: string
          origin_key?: string
          rationale?: string
          relevance: string
          stance: string
          user_id?: string
        }
        Update: {
          created_at?: string
          falsifier_index?: number | null
          id?: string
          investigation_id?: string
          knowledge_object_id?: string
          origin_key?: string
          rationale?: string
          relevance?: string
          stance?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hypothesis_investigation_evidence_investigation_id_fkey"
            columns: ["investigation_id"]
            isOneToOne: false
            referencedRelation: "hypothesis_investigations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hypothesis_investigation_evidence_knowledge_object_id_fkey"
            columns: ["knowledge_object_id"]
            isOneToOne: false
            referencedRelation: "knowledge_objects"
            referencedColumns: ["id"]
          },
        ]
      }
      hypothesis_investigations: {
        Row: {
          completed_at: string | null
          created_at: string
          error: string | null
          fingerprint: string
          hypothesis_id: string
          id: string
          include_restricted: boolean
          investigation_scope: string
          model: string | null
          result: Json | null
          run_number: number
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          error?: string | null
          fingerprint?: string
          hypothesis_id: string
          id?: string
          include_restricted?: boolean
          investigation_scope?: string
          model?: string | null
          result?: Json | null
          run_number?: number
          status?: string
          user_id?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error?: string | null
          fingerprint?: string
          hypothesis_id?: string
          id?: string
          include_restricted?: boolean
          investigation_scope?: string
          model?: string | null
          result?: Json | null
          run_number?: number
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hypothesis_investigations_hypothesis_id_fkey"
            columns: ["hypothesis_id"]
            isOneToOne: false
            referencedRelation: "knowledge_objects"
            referencedColumns: ["id"]
          },
        ]
      }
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
      invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          department: string
          designation: string
          email: string
          full_name: string
          id: string
          invited_by: string | null
          role_id: string
          status: string
          tenant_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          department?: string
          designation?: string
          email: string
          full_name?: string
          id?: string
          invited_by?: string | null
          role_id: string
          status?: string
          tenant_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          department?: string
          designation?: string
          email?: string
          full_name?: string
          id?: string
          invited_by?: string | null
          role_id?: string
          status?: string
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invitations_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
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
          embedding: string | null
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
          embedding?: string | null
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
          embedding?: string | null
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
      knowledge_scope_definitions: {
        Row: {
          created_at: string
          created_by: string
          id: string
          knowledge_object_id: string
          rationale: string
          scope_definition: NonNullable<Json>
          superseded_at: string | null
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          knowledge_object_id: string
          rationale?: string
          scope_definition: NonNullable<Json>
          superseded_at?: string | null
          user_id: string
          version: number
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          knowledge_object_id?: string
          rationale?: string
          scope_definition?: NonNullable<Json>
          superseded_at?: string | null
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_scope_definitions_knowledge_object_id_fkey"
            columns: ["knowledge_object_id"]
            isOneToOne: false
            referencedRelation: "knowledge_objects"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          category: string
          description: string
          key: string
          scope: string
        }
        ComputedFields: never
        Insert: {
          category: string
          description?: string
          key: string
          scope: string
        }
        Update: {
          category?: string
          description?: string
          key?: string
          scope?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string
          full_name?: string
          id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      programmes: {
        Row: {
          classification: string
          client: string
          code: string
          created_at: string
          description: string
          end_date: string | null
          id: string
          manager_id: string | null
          name: string
          sponsor: string
          start_date: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          classification?: string
          client?: string
          code: string
          created_at?: string
          description?: string
          end_date?: string | null
          id?: string
          manager_id?: string | null
          name: string
          sponsor?: string
          start_date?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          classification?: string
          client?: string
          code?: string
          created_at?: string
          description?: string
          end_date?: string | null
          id?: string
          manager_id?: string | null
          name?: string
          sponsor?: string
          start_date?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "programmes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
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
      repositories: {
        Row: {
          approval_required: boolean
          classification: string
          created_at: string
          description: string
          engagement_id: string | null
          id: string
          name: string
          owner_id: string | null
          programme_id: string | null
          purpose: string
          retention_policy: string
          review_months: number
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_required?: boolean
          classification?: string
          created_at?: string
          description?: string
          engagement_id?: string | null
          id?: string
          name: string
          owner_id?: string | null
          programme_id?: string | null
          purpose?: string
          retention_policy?: string
          review_months?: number
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          approval_required?: boolean
          classification?: string
          created_at?: string
          description?: string
          engagement_id?: string | null
          id?: string
          name?: string
          owner_id?: string | null
          programme_id?: string | null
          purpose?: string
          retention_policy?: string
          review_months?: number
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "repositories_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "engagements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repositories_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repositories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permission_key: string
          role_id: string
        }
        ComputedFields: never
        Insert: {
          permission_key: string
          role_id: string
        }
        Update: {
          permission_key?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string
          description: string
          id: string
          is_system: boolean
          key: string
          name: string
          scope: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          id?: string
          is_system?: boolean
          key: string
          name: string
          scope: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          is_system?: boolean
          key?: string
          name?: string
          scope?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      sources: {
        Row: {
          classification: string | null
          content: string
          content_hash: string | null
          created_at: string
          docling_json: Json | null
          document_date: string | null
          file_name: string | null
          id: string
          is_reference: boolean
          kind: string
          notes: string
          owner: string | null
          parse_error: string | null
          parse_status: string
          reference_code: string | null
          scope: string | null
          storage_path: string | null
          source_family: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          classification?: string | null
          content: string
          content_hash?: string | null
          created_at?: string
          docling_json?: Json | null
          document_date?: string | null
          file_name?: string | null
          id?: string
          is_reference?: boolean
          kind?: string
          notes?: string
          owner?: string | null
          parse_error?: string | null
          parse_status?: string
          reference_code?: string | null
          scope?: string | null
          storage_path?: string | null
          source_family?: string | null
          title: string
          user_id?: string
        }
        Update: {
          classification?: string | null
          content?: string
          content_hash?: string | null
          created_at?: string
          docling_json?: Json | null
          document_date?: string | null
          file_name?: string | null
          id?: string
          is_reference?: boolean
          kind?: string
          notes?: string
          owner?: string | null
          parse_error?: string | null
          parse_status?: string
          reference_code?: string | null
          scope?: string | null
          storage_path?: string | null
          source_family?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      source_pages: {
        Row: {
          content: string
          created_at: string
          id: string
          page_number: number
          provenance: Json
          source_id: string
          user_id: string
        }
        Insert: {
          content?: string
          created_at?: string
          id?: string
          page_number: number
          provenance?: Json
          source_id: string
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          page_number?: number
          provenance?: Json
          source_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_pages_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          team_id: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          team_id: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          team_id?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          business_unit_id: string | null
          created_at: string
          description: string
          id: string
          lead_id: string | null
          name: string
          service_line: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_unit_id?: string | null
          created_at?: string
          description?: string
          id?: string
          lead_id?: string | null
          name: string
          service_line?: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          business_unit_id?: string | null
          created_at?: string
          description?: string
          id?: string
          lead_id?: string | null
          name?: string
          service_line?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_business_unit_id_fkey"
            columns: ["business_unit_id"]
            isOneToOne: false
            referencedRelation: "business_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          activated_at: string | null
          contact_email: string
          contact_name: string
          country: string
          created_at: string
          created_by: string | null
          description: string
          governance: NonNullable<Json>
          id: string
          industry: string
          name: string
          region: string
          settings: NonNullable<Json>
          slug: string
          status: string
          tenant_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          contact_email?: string
          contact_name?: string
          country?: string
          created_at?: string
          created_by?: string | null
          description?: string
          governance?: NonNullable<Json>
          id?: string
          industry?: string
          name: string
          region?: string
          settings?: NonNullable<Json>
          slug: string
          status?: string
          tenant_type?: string
          updated_at?: string
        }
        Update: {
          activated_at?: string | null
          contact_email?: string
          contact_name?: string
          country?: string
          created_at?: string
          created_by?: string | null
          description?: string
          governance?: NonNullable<Json>
          id?: string
          industry?: string
          name?: string
          region?: string
          settings?: NonNullable<Json>
          slug?: string
          status?: string
          tenant_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          business_unit_id: string | null
          created_at: string
          created_by: string | null
          department: string
          designation: string
          id: string
          role_id: string
          status: string
          tenant_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          business_unit_id?: string | null
          created_at?: string
          created_by?: string | null
          department?: string
          designation?: string
          id?: string
          role_id: string
          status?: string
          tenant_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          business_unit_id?: string | null
          created_at?: string
          created_by?: string | null
          department?: string
          designation?: string
          id?: string
          role_id?: string
          status?: string
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_business_unit_id_fkey"
            columns: ["business_unit_id"]
            isOneToOne: false
            referencedRelation: "business_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      account_active: { Args: Record<PropertyKey, never>; Returns: boolean }
      knowledge_objects_for_ids: {
        Args: { _ids: string[] }
        Returns: {
          content: string
          details: Json
          epistemic_status: string
          id: string
          institutional_status: string
          occurred_on: string | null
          origin: string
          source_id: string | null
          title: string
          type: string
          updated_at: string
        }[]
      }
      knowledge_neighborhood: {
        Args: { _limit?: number; _max_depth?: number; _seed: string }
        Returns: { id: string; depth: number }[]
      }
      knowledge_relationships_for_objects: {
        Args: { _ids: string[] }
        Returns: {
          contradiction_type: string | null
          source_object_id: string
          status: string
          target_object_id: string
          type: string
        }[]
      }
      knowledge_sources_for_ids: {
        Args: { _ids: string[] }
        Returns: {
          classification: string | null
          document_date: string | null
          id: string
          reference_code: string | null
          scope: string | null
          source_family: string | null
          title: string
        }[]
      }
      search_knowledge_candidates: {
        Args: { _limit?: number; _query: string }
        Returns: { id: string; rank: number }[]
      }
      search_knowledge_semantic: {
        Args: { _embedding: string; _limit?: number }
        Returns: { id: string; similarity: number }[]
      }
      set_knowledge_embeddings: {
        Args: { _entries: Json }
        Returns: number
      }
      admin_list_tenants: {
        Args: {
          _limit: number
          _offset: number
          _search: string
          _status: string
        }
        Returns: {
          created_at: string
          engagements: number
          id: string
          industry: string
          last_activity: string
          name: string
          primary_admin: string
          region: string
          repositories: number
          slug: string
          status: string
          tenant_type: string
          total: number
          users: number
        }[]
      }
      admin_list_users: {
        Args: {
          _limit: number
          _offset: number
          _role: string
          _search: string
          _status: string
          _tenant: string
        }
        Returns: {
          account_status: string
          created_at: string
          email: string
          full_name: string
          last_sign_in_at: string
          memberships: Json
          mfa: boolean
          provider: string
          total: number
          user_id: string
        }[]
      }
      admin_platform_metrics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_tenant_metrics: { Args: { _tenant: string }; Returns: Json }
      get_my_access: { Args: Record<PropertyKey, never>; Returns: Json }
      has_permission: {
        Args: { _perm: string; _tenant?: string }
        Returns: boolean
      }
      independent_origin_count: {
        Args: { _hypothesis: string; _side: string }
        Returns: number
      }
      revise_scope: {
        Args: { _id: string; _rationale: string; _scope: Json }
        Returns: Json
      }
      set_evidence_status: {
        Args: {
          _expected: string
          _id: string
          _note?: string
          _target: string
        }
        Returns: Json
      }
      transition_hypothesis: {
        Args: {
          _exception?: string
          _expected: string
          _id: string
          _investigation?: string
          _rationale?: string
          _scope?: Json
          _target: string
        }
        Returns: Json
      }
      transition_hypothesis_current: {
        Args: {
          _current_fingerprint: string
          _expected: string
          _exception?: string
          _id: string
          _investigation?: string
          _rationale?: string
          _target: string
          _user_id: string
        }
        Returns: Json
      }
      user_has_permission: {
        Args: { _perm: string; _tenant?: string; _user: string }
        Returns: boolean
      }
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

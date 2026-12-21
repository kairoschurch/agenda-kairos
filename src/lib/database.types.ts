
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_name": string | null,"at": string,"details": Json | null,"entity": string,"entity_id": string | null,"id": number,"reason": string | null,"summary": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_name"?: string | null,"at"?: string,"details"?: Json | null,"entity": string,"entity_id"?: string | null,"id"?: never,"reason"?: string | null,"summary"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_name"?: string | null,"at"?: string,"details"?: Json | null,"entity"?: string,"entity_id"?: string | null,"id"?: never,"reason"?: string | null,"summary"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"calendar_marks": {
                  Row: {
                    "category": string,"created_at": string,"date": string,"id": string,"name_he": string | null,"name_pt": string | null,"note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"created_at"?: string,"date": string,"id"?: string,"name_he"?: string | null,"name_pt"?: string | null,"note"?: string | null
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"date"?: string,"id"?: string,"name_he"?: string | null,"name_pt"?: string | null,"note"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"event_changes": {
                  Row: {
                    "decided_at": string | null,"decided_by": string | null,"decision_reason": string | null,"ends_at": string,"event_id": string,"id": string,"location_text": string | null,"requested_at": string,"requested_by": string | null,"space_ids": (string)[],"starts_at": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "decided_at"?: string | null,"decided_by"?: string | null,"decision_reason"?: string | null,"ends_at": string,"event_id": string,"id"?: string,"location_text"?: string | null,"requested_at"?: string,"requested_by"?: string | null,"space_ids": (string)[],"starts_at": string,"status"?: string
                  }
                  Update: {
                    "decided_at"?: string | null,"decided_by"?: string | null,"decision_reason"?: string | null,"ends_at"?: string,"event_id"?: string,"id"?: string,"location_text"?: string | null,"requested_at"?: string,"requested_by"?: string | null,"space_ids"?: (string)[],"starts_at"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_changes_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_changes_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_changes_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_people": {
                  Row: {
                    "confirmed": boolean,"event_id": string,"id": string,"notes": string | null,"person_id": string,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed"?: boolean,"event_id": string,"id"?: string,"notes"?: string | null,"person_id": string,"role"?: string
                  }
                  Update: {
                    "confirmed"?: boolean,"event_id"?: string,"id"?: string,"notes"?: string | null,"person_id"?: string,"role"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_people_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_people_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    }
                  ]
                },"event_series": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"ministry_id": string,"recurrence": Json | null,"rrule": string | null,"summary": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"ministry_id": string,"recurrence"?: Json | null,"rrule"?: string | null,"summary"?: string | null,"title": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"ministry_id"?: string,"recurrence"?: Json | null,"rrule"?: string | null,"summary"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_series_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_series_ministry_id_fkey"
      columns: ["ministry_id"]
isOneToOne: false
      referencedRelation: "ministries"
      referencedColumns: ["id"]
    }
                  ]
                },"event_spaces": {
                  Row: {
                    "event_id": string,"space_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"space_id": string
                  }
                  Update: {
                    "event_id"?: string,"space_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_spaces_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_spaces_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"event_supports": {
                  Row: {
                    "event_id": string,"id": string,"note": string | null,"responded_at": string | null,"responded_by": string | null,"status": string,"support_type_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"id"?: string,"note"?: string | null,"responded_at"?: string | null,"responded_by"?: string | null,"status"?: string,"support_type_id": string
                  }
                  Update: {
                    "event_id"?: string,"id"?: string,"note"?: string | null,"responded_at"?: string | null,"responded_by"?: string | null,"status"?: string,"support_type_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_supports_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_supports_responded_by_fkey"
      columns: ["responded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_supports_support_type_id_fkey"
      columns: ["support_type_id"]
isOneToOne: false
      referencedRelation: "support_types"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"category": string,"conflict_override": boolean,"created_at": string,"created_by": string | null,"decided_at": string | null,"decided_by": string | null,"decision_reason": string | null,"description": string | null,"ends_at": string,"expected_attendance": number | null,"id": string,"is_fixed": boolean,"lead_override": boolean,"location_text": string | null,"ministry_id": string,"responsible": string | null,"series_id": string | null,"starts_at": string,"status": string,"time_tbd": boolean,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"category"?: string,"conflict_override"?: boolean,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"decision_reason"?: string | null,"description"?: string | null,"ends_at": string,"expected_attendance"?: number | null,"id"?: string,"is_fixed"?: boolean,"lead_override"?: boolean,"location_text"?: string | null,"ministry_id": string,"responsible"?: string | null,"series_id"?: string | null,"starts_at": string,"status"?: string,"time_tbd"?: boolean,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"category"?: string,"conflict_override"?: boolean,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"decision_reason"?: string | null,"description"?: string | null,"ends_at"?: string,"expected_attendance"?: number | null,"id"?: string,"is_fixed"?: boolean,"lead_override"?: boolean,"location_text"?: string | null,"ministry_id"?: string,"responsible"?: string | null,"series_id"?: string | null,"starts_at"?: string,"status"?: string,"time_tbd"?: boolean,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_ministry_id_fkey"
      columns: ["ministry_id"]
isOneToOne: false
      referencedRelation: "ministries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "event_series"
      referencedColumns: ["id"]
    }
                  ]
                },"ministries": {
                  Row: {
                    "active": boolean,"color": string,"created_at": string,"id": string,"is_general": boolean,"name": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"color"?: string,"created_at"?: string,"id"?: string,"is_general"?: boolean,"name": string,"sort"?: number
                  }
                  Update: {
                    "active"?: boolean,"color"?: string,"created_at"?: string,"id"?: string,"is_general"?: boolean,"name"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                },"people": {
                  Row: {
                    "active": boolean,"church": string | null,"created_at": string,"id": string,"kind": string,"name": string,"notes": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"church"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"name": string,"notes"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"church"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"name"?: string,"notes"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profile_ministries": {
                  Row: {
                    "ministry_id": string,"profile_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ministry_id": string,"profile_id": string
                  }
                  Update: {
                    "ministry_id"?: string,"profile_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profile_ministries_ministry_id_fkey"
      columns: ["ministry_id"]
isOneToOne: false
      referencedRelation: "ministries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "profile_ministries_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"decided_at": string | null,"decided_by": string | null,"email": string,"full_name": string,"ics_token": string,"id": string,"onboarded": boolean,"phone": string | null,"requested_ministry_ids": (string)[],"role": string,"status": string,"status_reason": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"email"?: string,"full_name"?: string,"ics_token"?: string,"id": string,"onboarded"?: boolean,"phone"?: string | null,"requested_ministry_ids"?: (string)[],"role"?: string,"status"?: string,"status_reason"?: string | null,"title"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"email"?: string,"full_name"?: string,"ics_token"?: string,"id"?: string,"onboarded"?: boolean,"phone"?: string | null,"requested_ministry_ids"?: (string)[],"role"?: string,"status"?: string,"status_reason"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"service_rules": {
                  Row: {
                    "active": boolean,"ceia_first_week": boolean,"end_time": string,"id": string,"sort": number,"space_ids": (string)[],"start_time": string,"title": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"ceia_first_week"?: boolean,"end_time": string,"id"?: string,"sort"?: number,"space_ids"?: (string)[],"start_time": string,"title": string,"weekday": number
                  }
                  Update: {
                    "active"?: boolean,"ceia_first_week"?: boolean,"end_time"?: string,"id"?: string,"sort"?: number,"space_ids"?: (string)[],"start_time"?: string,"title"?: string,"weekday"?: number
                  }
                  Relationships: [
                    
                  ]
                },"settings": {
                  Row: {
                    "id": number,"max_horizon_months": number,"min_lead_days": number,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: number,"max_horizon_months"?: number,"min_lead_days"?: number,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "id"?: number,"max_horizon_months"?: number,"min_lead_days"?: number,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"spaces": {
                  Row: {
                    "active": boolean,"id": string,"is_external": boolean,"name": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"id"?: string,"is_external"?: boolean,"name": string,"sort"?: number
                  }
                  Update: {
                    "active"?: boolean,"id"?: string,"is_external"?: boolean,"name"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                },"support_types": {
                  Row: {
                    "active": boolean,"id": string,"ministry_id": string,"name": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"id"?: string,"ministry_id": string,"name": string,"sort"?: number
                  }
                  Update: {
                    "active"?: boolean,"id"?: string,"ministry_id"?: string,"name"?: string,"sort"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_types_ministry_id_fkey"
      columns: ["ministry_id"]
isOneToOne: false
      referencedRelation: "ministries"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_generate_fixed_year":
{ Args: { "p_actor": string,"p_year": number }; Returns: number
                           },
"_raise_conflicts":
{ Args: { "p_conflicts": Json }; Returns: undefined
                           },
"_validate_spaces":
{ Args: { "p_location": string,"p_space_ids": (string)[] }; Returns: boolean
                           },
"admin_update_profile":
{ Args: { "p_ministry_ids": (string)[],"p_profile_id": string,"p_reason"?: string,"p_role": string,"p_status": string,"p_title": string }; Returns: undefined
                           },
"app_tz":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"cancel_events":
{ Args: { "p_event_ids": (string)[],"p_reason"?: string }; Returns: number
                           },
"complete_signup":
{ Args: { "p_full_name": string,"p_ministry_ids": (string)[],"p_phone": string,"p_title": string }; Returns: undefined
                           },
"create_events":
{ Args: { "p": Json }; Returns: Json
                           },
"decide_change":
{ Args: { "p_approve": boolean,"p_change_id": string,"p_reason"?: string }; Returns: undefined
                           },
"decide_events":
{ Args: { "p_approve": boolean,"p_event_ids": (string)[],"p_reason"?: string }; Returns: number
                           },
"event_label":
{ Args: { "p_ministry": string,"p_starts": string,"p_title": string }; Returns: string
                           },
"find_conflicts":
{ Args: { "p_ends": (string)[],"p_exclude_change"?: string,"p_exclude_event"?: string,"p_space_ids": (string)[],"p_starts": (string)[] }; Returns: {
              "ends_at": string,"event_id": string,"idx": number,"kind": string,"ministry": string,"space_names": (string)[],"starts_at": string,"status": string,"title": string
            }[]
                           },
"generate_fixed_year":
{ Args: { "p_year": number }; Returns: number
                           },
"is_active":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_master":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_member_of":
{ Args: { "p_ministry": string }; Returns: boolean
                           },
"local_date":
{ Args: { "ts": string }; Returns: string
                           },
"log_action":
{ Args: { "p_action": string,"p_details"?: Json,"p_entity": string,"p_entity_id": string,"p_reason"?: string,"p_summary": string }; Returns: undefined
                           },
"respond_support":
{ Args: { "p_note"?: string,"p_status": string,"p_support_id": string }; Returns: undefined
                           },
"update_event":
{ Args: { "p": Json,"p_event_id": string,"p_scope"?: string }; Returns: Json
                           },
"update_my_profile":
{ Args: { "p_full_name": string,"p_phone": string }; Returns: undefined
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const

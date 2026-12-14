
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
                    "action": string,"at": string,"diff": Json | null,"id": number,"row_id": string | null,"story_id": string | null,"table_name": string,"team_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"at"?: string,"diff"?: Json | null,"id"?: never,"row_id"?: string | null,"story_id"?: string | null,"table_name": string,"team_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"at"?: string,"diff"?: Json | null,"id"?: never,"row_id"?: string | null,"story_id"?: string | null,"table_name"?: string,"team_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"backlog_episodes": {
                  Row: {
                    "added_at": string | null,"added_by": string | null,"deleted_at": string | null,"done_at": string | null,"done_by": string | null,"ep": string,"ep_key": string,"id": string,"owner_person_id": string | null,"story_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string | null,"added_by"?: string | null,"deleted_at"?: string | null,"done_at"?: string | null,"done_by"?: string | null,"ep": string,"ep_key": string,"id"?: string,"owner_person_id"?: string | null,"story_id": string
                  }
                  Update: {
                    "added_at"?: string | null,"added_by"?: string | null,"deleted_at"?: string | null,"done_at"?: string | null,"done_by"?: string | null,"ep"?: string,"ep_key"?: string,"id"?: string,"owner_person_id"?: string | null,"story_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "backlog_episodes_owner_person_id_fkey"
      columns: ["owner_person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "backlog_episodes_story_id_fkey"
      columns: ["story_id"]
isOneToOne: false
      referencedRelation: "stories"
      referencedColumns: ["id"]
    }
                  ]
                },"day_links": {
                  Row: {
                    "created_at": string | null,"created_by": string | null,"day": string,"id": string,"label": string,"sort": number,"updated_at": string | null,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"created_by"?: string | null,"day": string,"id"?: string,"label"?: string,"sort": number,"updated_at"?: string | null,"url": string
                  }
                  Update: {
                    "created_at"?: string | null,"created_by"?: string | null,"day"?: string,"id"?: string,"label"?: string,"sort"?: number,"updated_at"?: string | null,"url"?: string
                  }
                  Relationships: [
                    
                  ]
                },"day_links_archive": {
                  Row: {
                    "id": string,"links": NonNullable<Json>,"saved_at": string | null,"saved_by": string | null,"saved_by_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"links": NonNullable<Json>,"saved_at"?: string | null,"saved_by"?: string | null,"saved_by_name"?: string
                  }
                  Update: {
                    "id"?: string,"links"?: NonNullable<Json>,"saved_at"?: string | null,"saved_by"?: string | null,"saved_by_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"people": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"id": string,"legacy_name": string | null,"name": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"legacy_name"?: string | null,"name": string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"legacy_name"?: string | null,"name"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string | null,"is_admin": boolean,"is_backup": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string | null,"is_admin"?: boolean,"is_backup"?: boolean,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string | null,"is_admin"?: boolean,"is_backup"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"stories": {
                  Row: {
                    "code": string,"coins_per_ep": number | null,"created_at": string | null,"created_by": string | null,"days": (string)[],"deleted_at": string | null,"dropped": string | null,"gdrive": string,"id": string,"last_ep": string | null,"lc_checked_at": string | null,"lc_checked_by": string | null,"lc_found": boolean,"lc_prev": Json | null,"legacy_id": string | null,"link": string,"month_dates": (number)[],"month_dates_since": string | null,"name": string,"orig_name": string,"pause_until": string | null,"person_id": string | null,"season_checked_at": string | null,"season_checked_by": string | null,"team_id": string,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string,"coins_per_ep"?: number | null,"created_at"?: string | null,"created_by"?: string | null,"days"?: (string)[],"deleted_at"?: string | null,"dropped"?: string | null,"gdrive"?: string,"id"?: string,"last_ep"?: string | null,"lc_checked_at"?: string | null,"lc_checked_by"?: string | null,"lc_found"?: boolean,"lc_prev"?: Json | null,"legacy_id"?: string | null,"link"?: string,"month_dates"?: (number)[],"month_dates_since"?: string | null,"name"?: string,"orig_name"?: string,"pause_until"?: string | null,"person_id"?: string | null,"season_checked_at"?: string | null,"season_checked_by"?: string | null,"team_id": string,"updated_at"?: string | null
                  }
                  Update: {
                    "code"?: string,"coins_per_ep"?: number | null,"created_at"?: string | null,"created_by"?: string | null,"days"?: (string)[],"deleted_at"?: string | null,"dropped"?: string | null,"gdrive"?: string,"id"?: string,"last_ep"?: string | null,"lc_checked_at"?: string | null,"lc_checked_by"?: string | null,"lc_found"?: boolean,"lc_prev"?: Json | null,"legacy_id"?: string | null,"link"?: string,"month_dates"?: (number)[],"month_dates_since"?: string | null,"name"?: string,"orig_name"?: string,"pause_until"?: string | null,"person_id"?: string | null,"season_checked_at"?: string | null,"season_checked_by"?: string | null,"team_id"?: string,"updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stories_lc_checked_by_fkey"
      columns: ["lc_checked_by"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stories_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stories_season_checked_by_fkey"
      columns: ["season_checked_by"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stories_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"story_status": {
                  Row: {
                    "day": string,"set_at": string | null,"set_by": string | null,"status": string,"story_id": string,"week_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"set_at"?: string | null,"set_by"?: string | null,"status": string,"story_id": string,"week_start": string
                  }
                  Update: {
                    "day"?: string,"set_at"?: string | null,"set_by"?: string | null,"status"?: string,"story_id"?: string,"week_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "story_status_story_id_fkey"
      columns: ["story_id"]
isOneToOne: false
      referencedRelation: "stories"
      referencedColumns: ["id"]
    }
                  ]
                },"team_members": {
                  Row: {
                    "created_at": string,"person_id": string,"role": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"person_id": string,"role": string,"team_id": string
                  }
                  Update: {
                    "created_at"?: string,"person_id"?: string,"role"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_members_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_members_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"id": string,"legacy_id": string | null,"name": string,"sort": number,"split_last": string | null,"split_next": number,"split_rotate": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"legacy_id"?: string | null,"name": string,"sort"?: number,"split_last"?: string | null,"split_next"?: number,"split_rotate"?: (string)[]
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"legacy_id"?: string | null,"name"?: string,"sort"?: number,"split_last"?: string | null,"split_next"?: number,"split_rotate"?: (string)[]
                  }
                  Relationships: [
                    
                  ]
                },"user_prefs": {
                  Row: {
                    "auto_today": boolean,"theme": string,"user_id": string,"view_team_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_today"?: boolean,"theme"?: string,"user_id": string,"view_team_id"?: string | null
                  }
                  Update: {
                    "auto_today"?: boolean,"theme"?: string,"user_id"?: string,"view_team_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_backlog":
{ Args: { "p_eps": (string)[],"p_story": string }; Returns: number
                           },
"admin_link_account":
{ Args: { "p_person": string,"p_user": string }; Returns: undefined
                           },
"admin_list_accounts":
{ Args: Record<PropertyKey, never>; Returns: {
              "display_name": string,"email": string,"is_admin": boolean,"is_backup": boolean,"last_sign_in_at": string,"person_id": string,"person_name": string,"user_id": string
            }[]
                           },
"archive_day_links":
{ Args: { "p_by_name": string }; Returns: undefined
                           },
"assert_can_work":
{ Args: { "p_story": string }; Returns: string
                           },
"bump_last_ep":
{ Args: { "p_ep": string,"p_story": string }; Returns: undefined
                           },
"can_lead_story":
{ Args: { "p_story": string }; Returns: boolean
                           },
"can_read_story":
{ Args: { "p_story": string }; Returns: boolean
                           },
"can_work_on":
{ Args: { "p_story": string }; Returns: boolean
                           },
"clear_backlog":
{ Args: { "p_story": string }; Returns: undefined
                           },
"finish_backlog":
{ Args: { "p_ep": string }; Returns: undefined
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_backup":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_in_team":
{ Args: { "p_team": string }; Returns: boolean
                           },
"is_later_ep":
{ Args: { "p_cur": string,"p_new": string }; Returns: boolean
                           },
"is_lead_anywhere":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_lead_of":
{ Args: { "p_team": string }; Returns: boolean
                           },
"lc_check":
{ Args: { "p_found": boolean,"p_story": string }; Returns: Json
                           },
"lc_undo":
{ Args: { "p_prev": Json,"p_story": string }; Returns: undefined
                           },
"lead_can_add_member":
{ Args: { "p_person": string,"p_team": string }; Returns: boolean
                           },
"lead_can_edit_person":
{ Args: { "p_person": string }; Returns: boolean
                           },
"missed_to_backlog":
{ Args: { "p_eps": (string)[],"p_key": string,"p_story": string }; Returns: undefined
                           },
"move_person_team":
{ Args: { "p_from": string,"p_person": string,"p_to": string }; Returns: undefined
                           },
"my_person_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"norm_ep":
{ Args: { "p_ep": string }; Returns: string
                           },
"remove_backlog":
{ Args: { "p_ep": string }; Returns: undefined
                           },
"season_check":
{ Args: { "p_story": string }; Returns: undefined
                           },
"set_last_ep":
{ Args: { "p_last_ep": string,"p_story": string }; Returns: undefined
                           },
"set_story_links":
{ Args: { "p_gdrive": string,"p_link": string,"p_story": string }; Returns: undefined
                           },
"set_story_status":
{ Args: { "p_key": string,"p_status": string,"p_story": string }; Returns: undefined
                           },
"team_role":
{ Args: { "p_team": string }; Returns: string
                           },
"unfinish_backlog":
{ Args: { "p_ep": string }; Returns: undefined
                           },
"work_day_at":
{ Args: { "p_at": string }; Returns: {
              "week_start": string,"weekday": string,"ymd": string
            }[]
                           },
"work_day_now":
{ Args: Record<PropertyKey, never>; Returns: {
              "week_start": string,"weekday": string,"ymd": string
            }[]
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

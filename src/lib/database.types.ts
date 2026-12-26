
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
            "app_state": {
                  Row: {
                    "key": string,"updated_at": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"audit_log": {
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
                },"backup_status": {
                  Row: {
                    "at": string,"counts": NonNullable<Json>,"id": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "at": string,"counts": NonNullable<Json>,"id"?: boolean
                  }
                  Update: {
                    "at"?: string,"counts"?: NonNullable<Json>,"id"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"coin_platforms": {
                  Row: {
                    "host": string,"key": string,"label": string,"opening_at": string | null,"opening_coins": number | null,"packs": NonNullable<Json>,"per_ep": number,"sort": number,"unit": string,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "host"?: string,"key": string,"label": string,"opening_at"?: string | null,"opening_coins"?: number | null,"packs"?: NonNullable<Json>,"per_ep": number,"sort"?: number,"unit"?: string,"updated_at"?: string | null
                  }
                  Update: {
                    "host"?: string,"key"?: string,"label"?: string,"opening_at"?: string | null,"opening_coins"?: number | null,"packs"?: NonNullable<Json>,"per_ep"?: number,"sort"?: number,"unit"?: string,"updated_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"coin_usage": {
                  Row: {
                    "backlog_ep_id": string | null,"by_person": string | null,"coins": number,"created_at": string | null,"created_by": string | null,"date": string,"deleted_at": string | null,"eps": (string)[],"id": string,"legacy_id": string | null,"note": string,"platform": string,"story_id": string | null,"team_id": string,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "backlog_ep_id"?: string | null,"by_person"?: string | null,"coins": number,"created_at"?: string | null,"created_by"?: string | null,"date"?: string,"deleted_at"?: string | null,"eps"?: (string)[],"id"?: string,"legacy_id"?: string | null,"note"?: string,"platform": string,"story_id"?: string | null,"team_id": string,"updated_at"?: string | null
                  }
                  Update: {
                    "backlog_ep_id"?: string | null,"by_person"?: string | null,"coins"?: number,"created_at"?: string | null,"created_by"?: string | null,"date"?: string,"deleted_at"?: string | null,"eps"?: (string)[],"id"?: string,"legacy_id"?: string | null,"note"?: string,"platform"?: string,"story_id"?: string | null,"team_id"?: string,"updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "coin_usage_backlog_ep_id_fkey"
      columns: ["backlog_ep_id"]
isOneToOne: true
      referencedRelation: "backlog_episodes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coin_usage_by_person_fkey"
      columns: ["by_person"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coin_usage_platform_fkey"
      columns: ["platform"]
isOneToOne: false
      referencedRelation: "coin_platforms"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "coin_usage_story_id_fkey"
      columns: ["story_id"]
isOneToOne: false
      referencedRelation: "stories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coin_usage_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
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
                },"expenses": {
                  Row: {
                    "amount": number,"coins": number | null,"created_at": string | null,"created_by": string | null,"date": string | null,"deleted_at": string | null,"id": string,"legacy_id": string | null,"note": string,"platform": string,"reimbursed": boolean,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"coins"?: number | null,"created_at"?: string | null,"created_by"?: string | null,"date"?: string | null,"deleted_at"?: string | null,"id"?: string,"legacy_id"?: string | null,"note"?: string,"platform": string,"reimbursed"?: boolean,"updated_at"?: string | null
                  }
                  Update: {
                    "amount"?: number,"coins"?: number | null,"created_at"?: string | null,"created_by"?: string | null,"date"?: string | null,"deleted_at"?: string | null,"id"?: string,"legacy_id"?: string | null,"note"?: string,"platform"?: string,"reimbursed"?: boolean,"updated_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"income": {
                  Row: {
                    "amount": number,"created_at": string | null,"created_by": string | null,"deleted_at": string | null,"id": string,"legacy_id": string | null,"month": string,"story_id": string,"team_id": string,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string | null,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"legacy_id"?: string | null,"month": string,"story_id": string,"team_id": string,"updated_at"?: string | null
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string | null,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"legacy_id"?: string | null,"month"?: string,"story_id"?: string,"team_id"?: string,"updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "income_story_id_fkey"
      columns: ["story_id"]
isOneToOne: false
      referencedRelation: "stories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "income_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"ledger_keys": {
                  Row: {
                    "created_at": string,"created_by": string | null,"key_hash": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"key_hash": string,"team_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"key_hash"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ledger_keys_team_id_fkey"
      columns: ["team_id"]
isOneToOne: true
      referencedRelation: "team_ledgers"
      referencedColumns: ["team_id"]
    }
                  ]
                },"new_stories": {
                  Row: {
                    "chain_id": string,"code": string,"code_keys": (string)[] | null,"created_at": string | null,"created_by": string | null,"days": (string)[],"deleted_at": string | null,"dl_link": string,"done_at": string | null,"from_schedule_id": string | null,"gdrive": string,"id": string,"legacy_id": string | null,"link": string,"month_dates": (number)[],"promoted_story_id": string | null,"split": Json | null,"team_id": string,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chain_id"?: string,"code"?: string,"code_keys"?: never,"created_at"?: string | null,"created_by"?: string | null,"days"?: (string)[],"deleted_at"?: string | null,"dl_link"?: string,"done_at"?: string | null,"from_schedule_id"?: string | null,"gdrive"?: string,"id"?: string,"legacy_id"?: string | null,"link"?: string,"month_dates"?: (number)[],"promoted_story_id"?: string | null,"split"?: Json | null,"team_id": string,"updated_at"?: string | null
                  }
                  Update: {
                    "chain_id"?: string,"code"?: string,"code_keys"?: never,"created_at"?: string | null,"created_by"?: string | null,"days"?: (string)[],"deleted_at"?: string | null,"dl_link"?: string,"done_at"?: string | null,"from_schedule_id"?: string | null,"gdrive"?: string,"id"?: string,"legacy_id"?: string | null,"link"?: string,"month_dates"?: (number)[],"promoted_story_id"?: string | null,"split"?: Json | null,"team_id"?: string,"updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "new_stories_from_schedule_id_fkey"
      columns: ["from_schedule_id"]
isOneToOne: false
      referencedRelation: "schedule_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "new_stories_promoted_story_id_fkey"
      columns: ["promoted_story_id"]
isOneToOne: false
      referencedRelation: "stories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "new_stories_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"new_story_ticks": {
                  Row: {
                    "new_story_id": string,"person_id": string,"ticked_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "new_story_id": string,"person_id": string,"ticked_at"?: string | null
                  }
                  Update: {
                    "new_story_id"?: string,"person_id"?: string,"ticked_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "new_story_ticks_new_story_id_fkey"
      columns: ["new_story_id"]
isOneToOne: false
      referencedRelation: "new_stories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "new_story_ticks_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    }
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
                },"schedule_entries": {
                  Row: {
                    "chain_id": string,"code": string,"code_keys": (string)[] | null,"created_at": string | null,"created_by": string | null,"deleted_at": string | null,"first_date": string | null,"id": string,"legacy_id": string | null,"link": string,"note": string,"open_date": string | null,"person_id": string | null,"sent_to_new": boolean,"status": Database["public"]['Enums']["schedule_status"],"team_id": string | null,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chain_id"?: string,"code"?: string,"code_keys"?: never,"created_at"?: string | null,"created_by"?: string | null,"deleted_at"?: string | null,"first_date"?: string | null,"id"?: string,"legacy_id"?: string | null,"link"?: string,"note"?: string,"open_date"?: string | null,"person_id"?: string | null,"sent_to_new"?: boolean,"status"?: Database["public"]['Enums']["schedule_status"],"team_id"?: string | null,"updated_at"?: string | null
                  }
                  Update: {
                    "chain_id"?: string,"code"?: string,"code_keys"?: never,"created_at"?: string | null,"created_by"?: string | null,"deleted_at"?: string | null,"first_date"?: string | null,"id"?: string,"legacy_id"?: string | null,"link"?: string,"note"?: string,"open_date"?: string | null,"person_id"?: string | null,"sent_to_new"?: boolean,"status"?: Database["public"]['Enums']["schedule_status"],"team_id"?: string | null,"updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "schedule_entries_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_entries_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"stories": {
                  Row: {
                    "chain_id": string,"code": string,"code_keys": (string)[] | null,"coins_per_ep": number | null,"created_at": string | null,"created_by": string | null,"days": (string)[],"deleted_at": string | null,"dropped": string | null,"gdrive": string,"id": string,"last_ep": string | null,"lc_checked_at": string | null,"lc_checked_by": string | null,"lc_found": boolean,"lc_prev": Json | null,"legacy_id": string | null,"link": string,"month_dates": (number)[],"month_dates_since": string | null,"name": string,"note": string,"orig_name": string,"pause_until": string | null,"person_id": string | null,"season_checked_at": string | null,"season_checked_by": string | null,"team_id": string,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chain_id"?: string,"code"?: string,"code_keys"?: never,"coins_per_ep"?: number | null,"created_at"?: string | null,"created_by"?: string | null,"days"?: (string)[],"deleted_at"?: string | null,"dropped"?: string | null,"gdrive"?: string,"id"?: string,"last_ep"?: string | null,"lc_checked_at"?: string | null,"lc_checked_by"?: string | null,"lc_found"?: boolean,"lc_prev"?: Json | null,"legacy_id"?: string | null,"link"?: string,"month_dates"?: (number)[],"month_dates_since"?: string | null,"name"?: string,"note"?: string,"orig_name"?: string,"pause_until"?: string | null,"person_id"?: string | null,"season_checked_at"?: string | null,"season_checked_by"?: string | null,"team_id": string,"updated_at"?: string | null
                  }
                  Update: {
                    "chain_id"?: string,"code"?: string,"code_keys"?: never,"coins_per_ep"?: number | null,"created_at"?: string | null,"created_by"?: string | null,"days"?: (string)[],"deleted_at"?: string | null,"dropped"?: string | null,"gdrive"?: string,"id"?: string,"last_ep"?: string | null,"lc_checked_at"?: string | null,"lc_checked_by"?: string | null,"lc_found"?: boolean,"lc_prev"?: Json | null,"legacy_id"?: string | null,"link"?: string,"month_dates"?: (number)[],"month_dates_since"?: string | null,"name"?: string,"note"?: string,"orig_name"?: string,"pause_until"?: string | null,"person_id"?: string | null,"season_checked_at"?: string | null,"season_checked_by"?: string | null,"team_id"?: string,"updated_at"?: string | null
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
                },"team_ledgers": {
                  Row: {
                    "created_at": string,"sheet_url": string,"summary": Json | null,"synced_at": string | null,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"sheet_url"?: string,"summary"?: Json | null,"synced_at"?: string | null,"team_id": string
                  }
                  Update: {
                    "created_at"?: string,"sheet_url"?: string,"summary"?: Json | null,"synced_at"?: string | null,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_ledgers_team_id_fkey"
      columns: ["team_id"]
isOneToOne: true
      referencedRelation: "teams"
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
                },"team_notes": {
                  Row: {
                    "team_id": string,"text": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "team_id": string,"text"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "team_id"?: string,"text"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_notes_team_id_fkey"
      columns: ["team_id"]
isOneToOne: true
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
{ Args: { "p_eps": (string)[],"p_free"?: boolean,"p_story": string }; Returns: number
                           },
"admin_link_account":
{ Args: { "p_person": string,"p_user": string }; Returns: undefined
                           },
"admin_list_accounts":
{ Args: Record<PropertyKey, never>; Returns: {
              "display_name": string,"email": string,"is_admin": boolean,"is_backup": boolean,"last_sign_in_at": string,"person_id": string,"person_name": string,"user_id": string
            }[]
                           },
"admin_set_backup":
{ Args: { "p_on": boolean,"p_user": string }; Returns: undefined
                           },
"archive_day_links":
{ Args: { "p_by_name": string }; Returns: undefined
                           },
"assert_can_work":
{ Args: { "p_story": string }; Returns: string
                           },
"assert_can_work_new":
{ Args: { "p_id": string }; Returns: string
                           },
"assert_ledger_manager":
{ Args: { "p_team": string }; Returns: undefined
                           },
"bkk_today":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"bump_last_ep":
{ Args: { "p_ep": string,"p_story": string }; Returns: undefined
                           },
"can_lead_story":
{ Args: { "p_story": string }; Returns: boolean
                           },
"can_read_new_story":
{ Args: { "p_id": string }; Returns: boolean
                           },
"can_read_story":
{ Args: { "p_story": string }; Returns: boolean
                           },
"can_work_on":
{ Args: { "p_story": string }; Returns: boolean
                           },
"can_work_on_new":
{ Args: { "p_id": string }; Returns: boolean
                           },
"clear_backlog":
{ Args: { "p_story": string }; Returns: undefined
                           },
"code_conflicts":
{ Args: { "p_chain"?: string,"p_code": string }; Returns: {
              "code": string,"kind": string,"team_name": string
            }[]
                           },
"code_keys":
{ Args: { "p_code": string }; Returns: (string)[]
                           },
"coin_platform_totals":
{ Args: Record<PropertyKey, never>; Returns: {
              "platform": string,"used": number
            }[]
                           },
"finish_backlog":
{ Args: { "p_ep": string }; Returns: undefined
                           },
"import_income":
{ Args: { "p_rows": Json }; Returns: number
                           },
"import_legacy":
{ Args: { "p": Json,"p_final"?: boolean }; Returns: Json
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
"is_worker_of":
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
"ledger_new_key":
{ Args: { "p_team": string }; Returns: string
                           },
"ledger_pull":
{ Args: { "p_key": string }; Returns: Json
                           },
"ledger_push":
{ Args: { "p_key": string,"p_summary": Json,"p_url": string }; Returns: string
                           },
"ledger_team_of":
{ Args: { "p_key": string }; Returns: string
                           },
"ledger_unlink":
{ Args: { "p_team": string }; Returns: undefined
                           },
"link_host":
{ Args: { "p_link": string }; Returns: string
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
"new_story_from_schedule":
{ Args: { "p_new": Json,"p_schedule": string }; Returns: string
                           },
"new_story_tray":
{ Args: Record<PropertyKey, never>; Returns: {
              "code": string,"days": (string)[],"id": string,"month_dates": (number)[],"team_id": string,"team_name": string
            }[]
                           },
"next_serials":
{ Args: Record<PropertyKey, never>; Returns: {
              "max_serial": number,"reserved": (number)[],"series": string
            }[]
                           },
"norm_ep":
{ Args: { "p_ep": string }; Returns: string
                           },
"promote_new_story":
{ Args: { "p_id": string,"p_story": Json }; Returns: string
                           },
"purge_trash":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"recalc_story_coins":
{ Args: { "p_apply": boolean,"p_story": string }; Returns: Json
                           },
"record_backup":
{ Args: { "p_counts": Json }; Returns: undefined
                           },
"record_coin_use":
{ Args: { "p_ep": string,"p_ep_id": string,"p_story": string }; Returns: undefined
                           },
"remove_backlog":
{ Args: { "p_ep": string }; Returns: undefined
                           },
"save_split":
{ Args: { "p_from": number,"p_id": string,"p_mode"?: string,"p_order": (string)[],"p_to": number }; Returns: undefined
                           },
"schedule_mark":
{ Args: { "p_id": string,"p_status": Database["public"]['Enums']["schedule_status"] }; Returns: undefined
                           },
"season_check":
{ Args: { "p_story": string }; Returns: undefined
                           },
"set_coin_opening":
{ Args: { "p_coins": number,"p_platform": string }; Returns: undefined
                           },
"set_income":
{ Args: { "p_amount": number,"p_month": string,"p_story": string }; Returns: undefined
                           },
"set_income_internal":
{ Args: { "p_amount": number,"p_month": string,"p_story": string }; Returns: boolean
                           },
"set_last_ep":
{ Args: { "p_last_ep": string,"p_story": string }; Returns: undefined
                           },
"set_new_story_tick":
{ Args: { "p_id": string,"p_on": boolean,"p_person": string }; Returns: string
                           },
"set_story_links":
{ Args: { "p_gdrive": string,"p_link": string,"p_story": string }; Returns: undefined
                           },
"set_story_status":
{ Args: { "p_key": string,"p_status": string,"p_story": string }; Returns: undefined
                           },
"split_rotation":
{ Args: { "p_team": string }; Returns: (string)[]
                           },
"story_platform":
{ Args: { "p_link": string }; Returns: string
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
            "schedule_status": "planned"|"preparing"|"firstout"|"opened"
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
            "schedule_status": ["planned", "preparing", "firstout", "opened"]
          }
        }
} as const

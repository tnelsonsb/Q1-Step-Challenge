export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  trail: {
    Tables: {
      audit_log: {
        Row: {
          action: string;
          actor_id: string;
          after: Json | null;
          at: string;
          before: Json | null;
          id: number;
          reason: string | null;
          report_id: string | null;
          week_start: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id: string;
          after?: Json | null;
          at: string;
          before?: Json | null;
          id?: never;
          reason?: string | null;
          report_id?: string | null;
          week_start?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string;
          after?: Json | null;
          at?: string;
          before?: Json | null;
          id?: never;
          reason?: string | null;
          report_id?: string | null;
          week_start?: string | null;
        };
        Relationships: [];
      };
      awards: {
        Row: {
          id: string;
          note: string | null;
          pool: NonNullable<Json>;
          prize_awarded: string;
          prize_type: Database["trail"]["Enums"]["prize_type"] | null;
          recorded_at: string;
          recorded_by: string;
          reference_value_usd: number | null;
          slot: Database["trail"]["Enums"]["award_slot"];
          status: Database["trail"]["Enums"]["award_status"];
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
          week_start: string | null;
          winner_id: string;
          winner_name: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          note?: string | null;
          pool: NonNullable<Json>;
          prize_awarded: string;
          prize_type?: Database["trail"]["Enums"]["prize_type"] | null;
          recorded_at: string;
          recorded_by: string;
          reference_value_usd?: number | null;
          slot: Database["trail"]["Enums"]["award_slot"];
          status?: Database["trail"]["Enums"]["award_status"];
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          week_start?: string | null;
          winner_id: string;
          winner_name: string;
        };
        Update: {
          id?: string;
          note?: string | null;
          pool?: NonNullable<Json>;
          prize_awarded?: string;
          prize_type?: Database["trail"]["Enums"]["prize_type"] | null;
          recorded_at?: string;
          recorded_by?: string;
          reference_value_usd?: number | null;
          slot?: Database["trail"]["Enums"]["award_slot"];
          status?: Database["trail"]["Enums"]["award_status"];
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          week_start?: string | null;
          winner_id?: string;
          winner_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "awards_week_start_fkey";
            columns: ["week_start"];
            isOneToOne: false;
            referencedRelation: "trail_weeks";
            referencedColumns: ["week_start"];
          },
          {
            foreignKeyName: "awards_winner_id_fkey";
            columns: ["winner_id"];
            isOneToOne: false;
            referencedRelation: "participants";
            referencedColumns: ["user_id"];
          },
        ];
      };
      challenge_config: {
        Row: {
          final_week_start: string;
          finale_date: string;
          id: boolean;
          launch_date: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          final_week_start?: string;
          finale_date?: string;
          id?: boolean;
          launch_date?: string;
          updated_at?: string;
        };
        Update: {
          final_week_start?: string;
          finale_date?: string;
          id?: boolean;
          launch_date?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      participants: {
        Row: {
          display_name: string;
          enrolled_at: string;
          removed_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          display_name: string;
          enrolled_at?: string;
          removed_at?: string | null;
          user_id: string;
        };
        Update: {
          display_name?: string;
          enrolled_at?: string;
          removed_at?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      published_results: {
        Row: {
          credited_steps: number;
          rank: number;
          report_id: string;
          user_id: string;
          week_start: string;
        };
        ComputedFields: never;
        Insert: {
          credited_steps: number;
          rank: number;
          report_id: string;
          user_id: string;
          week_start: string;
        };
        Update: {
          credited_steps?: number;
          rank?: number;
          report_id?: string;
          user_id?: string;
          week_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: "published_results_report_id_fkey";
            columns: ["report_id"];
            isOneToOne: true;
            referencedRelation: "weekly_reports";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "published_results_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "participants";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "published_results_week_start_fkey";
            columns: ["week_start"];
            isOneToOne: false;
            referencedRelation: "week_publications";
            referencedColumns: ["week_start"];
          },
        ];
      };
      trail_weeks: {
        Row: {
          prize_name: string | null;
          prize_type: Database["trail"]["Enums"]["prize_type"] | null;
          prompt: string;
          stop_name: string;
          updated_at: string;
          week_start: string;
        };
        ComputedFields: never;
        Insert: {
          prize_name?: string | null;
          prize_type?: Database["trail"]["Enums"]["prize_type"] | null;
          prompt: string;
          stop_name: string;
          updated_at?: string;
          week_start: string;
        };
        Update: {
          prize_name?: string | null;
          prize_type?: Database["trail"]["Enums"]["prize_type"] | null;
          prompt?: string;
          stop_name?: string;
          updated_at?: string;
          week_start?: string;
        };
        Relationships: [];
      };
      week_publications: {
        Row: {
          first_published_at: string;
          published_at: string;
          published_by: string;
          revision: number;
          week_start: string;
        };
        ComputedFields: never;
        Insert: {
          first_published_at: string;
          published_at: string;
          published_by: string;
          revision: number;
          week_start: string;
        };
        Update: {
          first_published_at?: string;
          published_at?: string;
          published_by?: string;
          revision?: number;
          week_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: "week_publications_week_start_fkey";
            columns: ["week_start"];
            isOneToOne: true;
            referencedRelation: "trail_weeks";
            referencedColumns: ["week_start"];
          },
        ];
      };
      weekly_reports: {
        Row: {
          bike_minutes: number;
          credited_steps: number;
          id: string;
          original: Json | null;
          status: Database["trail"]["Enums"]["report_status"];
          submitted_at: string;
          swim_minutes: number;
          tracked_steps: number;
          updated_at: string;
          user_id: string;
          week_start: string;
        };
        ComputedFields: never;
        Insert: {
          bike_minutes?: number;
          credited_steps?: never;
          id?: string;
          original?: Json | null;
          status?: Database["trail"]["Enums"]["report_status"];
          submitted_at?: string;
          swim_minutes?: number;
          tracked_steps: number;
          updated_at?: string;
          user_id: string;
          week_start: string;
        };
        Update: {
          bike_minutes?: number;
          credited_steps?: never;
          id?: string;
          original?: Json | null;
          status?: Database["trail"]["Enums"]["report_status"];
          submitted_at?: string;
          swim_minutes?: number;
          tracked_steps?: number;
          updated_at?: string;
          user_id?: string;
          week_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: "weekly_reports_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "participants";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "weekly_reports_week_start_fkey";
            columns: ["week_start"];
            isOneToOne: false;
            referencedRelation: "trail_weeks";
            referencedColumns: ["week_start"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      change_pin: { Args: { p_current: string; p_new: string }; Returns: Json };
      enroll: {
        Args: { p_code: string; p_display_name: string };
        Returns: Json;
      };
      get_home: { Args: Record<PropertyKey, never>; Returns: Json };
      get_me: { Args: Record<PropertyKey, never>; Returns: Json };
      get_progress: { Args: Record<PropertyKey, never>; Returns: Json };
      org_correct_report: {
        Args: {
          p_bike_minutes: number;
          p_reason: string;
          p_report_id: string;
          p_swim_minutes: number;
          p_tracked_steps: number;
        };
        Returns: undefined;
      };
      org_finale: { Args: Record<PropertyKey, never>; Returns: Json };
      org_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      org_people: { Args: Record<PropertyKey, never>; Returns: Json };
      org_record_award: {
        Args: {
          p_note?: string;
          p_prize_awarded: string;
          p_slot: Database["trail"]["Enums"]["award_slot"];
          p_verified: boolean;
          p_week_start?: string;
          p_winner_id: string;
        };
        Returns: string;
      };
      org_remove_person: {
        Args: { p_reason: string; p_user_id: string };
        Returns: Json;
      };
      org_rename_person: {
        Args: { p_display_name: string; p_user_id: string };
        Returns: undefined;
      };
      org_reset_pin: { Args: { p_user_id: string }; Returns: string };
      org_restore_person: { Args: { p_user_id: string }; Returns: undefined };
      org_set_launch_date: {
        Args: { p_launch_date: string };
        Returns: undefined;
      };
      org_set_report_status: {
        Args: {
          p_reason: string;
          p_report_id: string;
          p_status: Database["trail"]["Enums"]["report_status"];
        };
        Returns: undefined;
      };
      org_set_signup_code: { Args: { p_code: string }; Returns: undefined };
      org_update_trail_week: {
        Args: {
          p_prize_name?: string;
          p_prize_type?: Database["trail"]["Enums"]["prize_type"];
          p_prompt: string;
          p_stop_name: string;
          p_week_start: string;
        };
        Returns: undefined;
      };
      org_void_award: {
        Args: { p_award_id: string; p_reason: string };
        Returns: undefined;
      };
      org_week: { Args: { p_week_start: string }; Returns: Json };
      publish_week: {
        Args: {
          p_expected_revision: number;
          p_reason?: string;
          p_week_start: string;
        };
        Returns: Json;
      };
      published_weeks: { Args: Record<PropertyKey, never>; Returns: Json };
      season_standings: { Args: Record<PropertyKey, never>; Returns: Json };
      submit_report: {
        Args: {
          p_bike_minutes?: number;
          p_swim_minutes?: number;
          p_tracked_steps: number;
          p_week_start: string;
        };
        Returns: Json;
      };
      update_display_name: {
        Args: { p_display_name: string };
        Returns: undefined;
      };
      weekly_standings: { Args: { p_week_start: string }; Returns: Json };
    };
    Enums: {
      award_slot: "weekly" | "trilogy_top" | "trilogy_drawing";
      award_status: "verified" | "voided";
      prize_type: "coffee" | "merchandise";
      report_status: "active" | "excluded";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "trail">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  trail: {
    Enums: {
      award_slot: ["weekly", "trilogy_top", "trilogy_drawing"],
      award_status: ["verified", "voided"],
      prize_type: ["coffee", "merchandise"],
      report_status: ["active", "excluded"],
    },
  },
} as const;

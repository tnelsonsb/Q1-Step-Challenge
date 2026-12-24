/** Shapes of the JSON returned by the database functions in supabase/migrations. */

export type Badge = "milestone" | "stretch";
export type NextBadge = { badge: Badge; threshold: number; remaining: number };

export type Me = {
  enrolled: boolean;
  removed: boolean;
  display_name: string | null;
  is_organizer: boolean;
  registration_open: boolean;
  registration_closes_at: string;
};

export type Report = {
  tracked_steps: number;
  swim_minutes: number;
  swim_credit: number;
  bike_minutes: number;
  bike_credit: number;
  credited_steps: number;
  qualifies: boolean;
  badge: Badge | null;
  entries: number;
  next_badge: NextBadge | null;
  status: "active" | "excluded";
  adjusted: boolean;
  submitted_at: string;
  updated_at: string;
};

export type Stop = {
  week_start: string;
  stop_name: string;
  prompt: string;
  prize_name: string | null;
  stop_number: number;
};

export type Home = {
  phase: "before" | "active" | "finished";
  launch_date: string;
  finale_date: string;
  stop: Stop;
  stops: { week_start: string; stop_name: string }[];
  report_week: {
    week_start: string;
    stop_name: string;
    opens_at: string;
    closes_at: string;
    is_open: boolean;
    report: Report | null;
  } | null;
  latest_published: { week_start: string; stop_name: string; rank: number | null; credited_steps: number | null } | null;
};

/** Finale entries from one week. A prize week gives the same number in its drawing. Null without a counted report. */
export type Entries = { entries: number; estimated: boolean; remaining: number | null };

export type ProgressWeek = {
  week_start: string;
  stop_name: string;
  prize_name: string | null;
  opens_at: string;
  closes_at: string;
  state: "published" | "excluded" | "pending" | "missed" | "open" | "in_progress";
  report: Report | null;
  published: { credited_steps: number; rank: number; qualifies: boolean; badge: Badge | null } | null;
  entries: Entries | null;
};

export type Progress = {
  display_name: string;
  first_week: string;
  weeks: ProgressWeek[];
  season: { total: number; rank: number; finale_entries: number } | null;
  has_report: boolean;
  next_badge: (NextBadge & { week_start: string }) | null;
};

export type PublishedWeek = Stop & { total_stops: number; published_at: string; revision: number };
export type Standing = { rank: number; display_name: string; credited_steps: number; is_me: boolean };

export type OrgOverview = {
  launch_date: string;
  launch_locked: boolean;
  signup_code_set: boolean;
  participants: number;
  weeks: {
    week_start: string;
    stop_name: string;
    stop_number: number;
    prize_name: string | null;
    opens_at: string;
    closes_at: string;
    state: "published" | "ready" | "reporting" | "current" | "upcoming";
    reports: number;
    revision: number;
    published_at: string | null;
    unpublished_changes: number;
    award: string | null;
  }[];
};

export type Entrant = {
  user_id: string;
  display_name: string;
  credited_steps: number;
  in_pool: boolean;
  tickets: number;
  prior_win?: boolean;
  fallback?: boolean;
};

export type Award = {
  id: string;
  slot?: "weekly" | "trilogy_top" | "trilogy_drawing";
  winner_id: string;
  winner_name: string;
  winner_email: string | null;
  prize_awarded: string;
  reference_value_usd: number | null;
  note: string | null;
  status: "verified" | "voided";
  recorded_at: string;
  void_reason: string | null;
};

type Totals = { tracked_steps: number; swim_minutes: number; bike_minutes: number; credited_steps: number };

export type OrgReport = Report & {
  id: string;
  display_name: string;
  email: string | null;
  original: Totals | null;
  published_credited_steps: number | null;
  published_rank: number | null;
};

export type AuditEntry = {
  id: number;
  at: string;
  action: string;
  reason: string | null;
  actor: string;
  participant: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

export type OrgWeek = {
  week_start: string;
  stop_name: string;
  stop_number: number;
  prize_name: string | null;
  prize_type: "coffee" | "merchandise" | null;
  opens_at: string;
  closes_at: string;
  closed: boolean;
  revision: number;
  published_at: string | null;
  unpublished_changes: number;
  eligible_participants: number;
  reports: OrgReport[];
  audit: AuditEntry[];
  pool: Entrant[];
  award: Award | null;
  voided_awards: Award[];
};

export type OrgFinale = {
  finale_date: string;
  blockers: { week_start: string; stop_name: string; published: boolean }[];
  leaders: Entrant[];
  top_award: Award | null;
  drawing_pool: Entrant[];
  drawing_award: Award | null;
  voided_awards: Award[];
  ticket_counts: { user_id: string; display_name: string; credited_steps: number; rank: number; qualified_weeks: number; tickets: number }[];
};

export type OrgPeople = {
  people: {
    user_id: string;
    display_name: string;
    email: string;
    enrolled_at: string;
    removed_at: string | null;
    is_organizer: boolean;
    reports: number;
  }[];
  not_joined: { user_id: string; email: string; created_at: string }[];
};

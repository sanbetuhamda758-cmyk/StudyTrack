// Shared Supabase client for StudyTrack.
// The publishable/anon key is intended for browser use.
// Keep database tables protected with Supabase Row Level Security.
window.studyTrackSupabase = window.supabase.createClient(
    "https://atlszcrnebkwzmfkkwod.supabase.co",
    "sb_publishable_e74PvJu90igQF6gJvS8c4A_HzDMI3fw"
);

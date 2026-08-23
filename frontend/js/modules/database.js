// database.js — Supabase client + data fetchers
// Replace SUPABASE_URL and SUPABASE_ANON_KEY with your project values.

const SUPABASE_URL      = 'https://cicgcszmfpanlbwcxfwo.supabase.co/rest/v1/';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNpY2djc3ptZnBhbmxid2N4ZndvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIxNTMwODIsImV4cCI6MjA5NzcyOTA4Mn0.G2P0R6tmbrRlBUxP0g2Ph-YvJis0R1jmK5tE6hUpFsA';

// ─── Internal fetch wrapper ───────────────────────────────
async function supabaseFetch(path, options = {}) {
  const url = `${SUPABASE_URL}${path}`;
  const headers = {
    'apikey':        SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type':  'application/json',
    'Accept':        'application/json',
    ...options.headers,
  };
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase ${res.status}: ${body}`);
  }
  return res.json();
}
 
// ─── Wheel entries ────────────────────────────────────────
// Returns array of wheel entries, each with nested season + team data
// Shape: [{ id, pool_weight, is_active, seasons: { id, label, year_start, year_end, achievements, teams: { name, short_name, primary_color } } }]
export async function fetchWheelEntries() {
  return supabaseFetch(
    'wheel_entries' +
    '?select=id,pool_weight,seasons(id,label,year_start,year_end,achievements,teams(id,name,short_name,primary_color))' +
    '&is_active=eq.true'
  );
}
 
// ─── Players by season ────────────────────────────────────
// Returns all players for a given season_id, sorted by rating desc
// Shape: [{ id, name, position, overall_rating, notes, season_id }]
export async function fetchPlayersBySeason(seasonId) {
  return supabaseFetch(
    `players?season_id=eq.${seasonId}&select=id,name,position,overall_rating,notes&order=overall_rating.desc`
  );
}
 
// ─── Formations ───────────────────────────────────────────
// Returns active formations with their slot maps
// Shape: [{ id, name, label, slots: { GK:1, CB:2, ... } }]
export async function fetchFormations() {
  return supabaseFetch('formations?select=id,name,label,slots&is_active=eq.true&order=name.asc');
}
 
// ─── Save session (non-blocking, best-effort) ─────────────
export async function saveSession(payload) {
  try {
    await supabaseFetch('game_sessions', {
      method: 'POST',
      headers: { 'Prefer': 'return=minimal' },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    console.warn('Session save failed (non-critical):', e.message);
  }
}

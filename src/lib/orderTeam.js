import { supabase } from '../supabase.js';

// Saves the team name and captain on a quiz/trivia night order, as the signed-in Hub volunteer (update-order-team function).
const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export async function saveOrderTeam(id, team_name, captain) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`${URL}/functions/v1/update-order-team`, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: `Bearer ${data.session?.access_token || KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, team_name, captain }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.ok) throw new Error(j.error || 'Could not save');
  return j.answers;
}

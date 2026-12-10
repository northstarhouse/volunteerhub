import { supabase } from '../supabase.js';

// Calls the docent-inbox function as the signed-in Hub volunteer.
const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export async function call(payload) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`${URL}/functions/v1/docent-inbox`, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: `Bearer ${data.session?.access_token || KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json().catch(() => ({ success: false, error: 'No response from the server.' }));
}

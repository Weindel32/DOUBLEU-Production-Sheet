// Riconosce un utente dell'Order App dal suo token di sessione (Supabase): serve alle API che
// l'Order App chiama per conto di chi la sta usando. Nessun codice condiviso tra le due app.
// Essere autenticati non basta: is_app_user() controlla l'elenco degli utenti autorizzati.

export async function utenteOrderApp(authorization: string | null): Promise<boolean> {
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  const url = process.env.ORDER_APP_SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.ORDER_APP_SUPABASE_KEY;
  // Tre parti: solo un token utente (JWT). Una chiave del progetto non vale come utente.
  if (!url || !key || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false;
  const chiama = (path: string, init?: RequestInit) =>
    fetch(`${url}${path}`, {
      ...init, cache: "no-store", signal: AbortSignal.timeout(8000),
      headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    });
  const utente = await chiama("/auth/v1/user");
  if (!utente.ok || !(await utente.json())?.id) return false;
  const ammesso = await chiama("/rest/v1/rpc/is_app_user", { method: "POST", body: "{}" });
  return ammesso.ok && (await ammesso.json()) === true;
}

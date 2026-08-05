import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

/**
 * Cliente SSR autenticado pela sessão da profissional (via cookies).
 * Respeita RLS — use em Server Components, layouts e route handlers do painel.
 */
export async function createServerSupabaseClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options: CookieOptions }[],
        ) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // chamado a partir de um Server Component sem permissão de escrita
            // de cookie — o middleware já cuida do refresh de sessão nesse caso.
          }
        },
      },
    },
  );
}

/**
 * Cliente com a service role key — bypassa RLS por design do Supabase.
 * Uso exclusivo em rotas server-only (webhook do WhatsApp, cron de lembretes).
 * Toda query feita com este cliente DEVE filtrar `tenant_id` manualmente
 * (ver DESIGN_WHATSAPP_SCHEDULING_CRM.md > Security Considerations).
 */
export function createServiceRoleClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

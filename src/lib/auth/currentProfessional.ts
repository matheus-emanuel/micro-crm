import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function getCurrentProfessional() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: professional } = await supabase
    .from("professionals")
    .select("id, tenant_id, nome")
    .eq("user_id", user.id)
    .single();

  if (!professional) {
    redirect("/login");
  }

  return { supabase, professional };
}

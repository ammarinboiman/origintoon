import { supabase } from "./supabase";
import type { Novel, Profile } from "@/types/novel";

/** Fetch the signed-in user's profile, or null when there is no signed-in user/profile. */
export async function getCurrentProfile(): Promise<Profile | null> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) throw userError;
  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw error;
  return data as Profile | null;
}

/**
 * Ensure the authenticated user has a profile.
 * The database default supplies role='reader'; the client never writes role.
 */
export async function ensureMyProfile(): Promise<Profile> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) throw userError;
  if (!user) throw new Error("ไม่พบผู้ใช้งาน กรุณาเข้าสู่ระบบใหม่");

  const { data: existingProfile, error: selectError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (selectError) throw selectError;
  if (existingProfile) return existingProfile as Profile;

  const displayName =
    (typeof user.user_metadata?.username === "string" &&
      user.user_metadata.username.trim()) ||
    user.email?.split("@")[0] ||
    "สมาชิก";

  const { data: newProfile, error: insertError } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      display_name: displayName,
    })
    .select("*")
    .single();

  // In case another request created this row between SELECT and INSERT,
  // re-read it after a failed insert rather than reporting a false failure.
  if (insertError) {
    const { data: racedProfile, error: racedSelectError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (racedSelectError) throw racedSelectError;
    if (racedProfile) return racedProfile as Profile;
    throw insertError;
  }

  return newProfile as Profile;
}

export async function getMyNovels(providerId: string) {
  const { data, error } = await supabase
    .from("novels")
    .select("*, provider:providers(name)")
    .eq("provider_id", providerId)
    .order("updated_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as Novel[];
}

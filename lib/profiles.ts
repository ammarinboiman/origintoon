import { supabase } from "./supabase";
import type { Profile } from "@/types/novel";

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

  const metadataName =
    (typeof user.user_metadata?.username === "string" &&
      user.user_metadata.username.trim()) ||
    (typeof user.user_metadata?.full_name === "string" &&
      user.user_metadata.full_name.trim()) ||
    (typeof user.user_metadata?.name === "string" &&
      user.user_metadata.name.trim());

  const displayName =
    metadataName ||
    user.email?.split("@")[0] ||
    "สมาชิก";

  let profile = existingProfile as Profile | null;

  if (!profile) {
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
      if (racedProfile) profile = racedProfile as Profile;
      else throw insertError;
    } else {
      profile = newProfile as Profile;
    }
  }

  const { data: existingProvider, error: providerSelectError } = await supabase
    .from("providers")
    .select("id")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (providerSelectError) throw providerSelectError;

  if (!existingProvider) {
    const providerName = profile?.display_name?.trim() || displayName;
    const { error: providerInsertError } = await supabase.from("providers").insert({
      owner_id: user.id,
      name: providerName,
      description: null,
    });

    if (providerInsertError) {
      // Another request may have created this user's default pen name concurrently.
      const { data: racedProvider, error: racedProviderSelectError } =
        await supabase
          .from("providers")
          .select("id")
          .eq("owner_id", user.id)
          .limit(1)
          .maybeSingle();

      if (racedProviderSelectError) throw racedProviderSelectError;
      if (!racedProvider) {
        if (providerInsertError.code !== "23505") throw providerInsertError;

        // Provider names are globally unique; add a stable user suffix only
        // when the Google/profile name is already taken by another writer.
        const suffixes = [user.id.slice(0, 8), user.id];
        let providerCreated = false;

        for (const suffix of suffixes) {
          const { error: fallbackInsertError } = await supabase
            .from("providers")
            .insert({
              owner_id: user.id,
              name: `${providerName} (${suffix})`,
              description: null,
            });

          if (!fallbackInsertError) {
            providerCreated = true;
            break;
          }

          const { data: fallbackRacedProvider, error: fallbackSelectError } =
            await supabase
              .from("providers")
              .select("id")
              .eq("owner_id", user.id)
              .limit(1)
              .maybeSingle();

          if (fallbackSelectError) throw fallbackSelectError;
          if (fallbackRacedProvider) {
            providerCreated = true;
            break;
          }

          if (fallbackInsertError.code !== "23505") {
            throw fallbackInsertError;
          }
        }

        if (!providerCreated) throw providerInsertError;
      }
    }
  }

  return profile as Profile;
}

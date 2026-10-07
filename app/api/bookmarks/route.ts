import { NextRequest, NextResponse } from "next/server";
import { getSupabase } from "@/utils/supabaseServer";
import { checkTeamAccess } from "@/utils/teamAuth";

export const dynamic = "force-dynamic";

const ID_RE = /^(robinhood|arc|ethereum|base|solana):[A-Za-z0-9]{32,64}$/;
const STATUSES = ["to_contact", "contacted", "replied", "passed"];

function guard(req: NextRequest): NextResponse | null {
  const access = checkTeamAccess(req);
  if (access === "unconfigured") {
    return NextResponse.json({ error: "TEAM_ACCESS_CODE is not set on the server" }, { status: 500 });
  }
  if (access === "denied") {
    return NextResponse.json({ error: "Wrong or missing team code" }, { status: 401 });
  }
  return null;
}

function fail(e: unknown) {
  const message =
    typeof e === "object" && e !== null && "message" in e ? String((e as { message: unknown }).message) : "Server error";
  return NextResponse.json({ error: message }, { status: 500 });
}

export async function GET(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  try {
    const { data, error } = await getSupabase()
      .from("bookmarks")
      .select("*")
      .order("saved_at", { ascending: false });
    if (error) throw error;
    return NextResponse.json({ items: data });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    const lead = body?.lead;
    if (
      !lead ||
      typeof lead.id !== "string" || !ID_RE.test(lead.id) ||
      typeof lead.chainId !== "string" || typeof lead.address !== "string"
    ) {
      return NextResponse.json({ error: "Invalid lead" }, { status: 400 });
    }
    // Huge inline images aren't worth storing.
    const imageUrl =
      typeof lead.imageUrl === "string" && lead.imageUrl.startsWith("data:") && lead.imageUrl.length > 20000
        ? null
        : lead.imageUrl ?? null;

    const { data, error } = await getSupabase()
      .from("bookmarks")
      .upsert(
        { lead_id: lead.id, chain_id: lead.chainId, address: lead.address, lead: { ...lead, imageUrl } },
        { onConflict: "lead_id" },
      )
      .select()
      .single();
    if (error) throw error;
    return NextResponse.json({ item: data });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    const id = body?.id;
    if (typeof id !== "string" || !ID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.status !== undefined) {
      if (!STATUSES.includes(body.status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      patch.status = body.status;
    }
    if (body.note !== undefined) {
      if (typeof body.note !== "string" || body.note.length > 2000) {
        return NextResponse.json({ error: "Invalid note" }, { status: 400 });
      }
      patch.note = body.note;
    }
    const { data, error } = await getSupabase().from("bookmarks").update(patch).eq("lead_id", id).select().single();
    if (error) throw error;
    return NextResponse.json({ item: data });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  try {
    const id = req.nextUrl.searchParams.get("id") ?? "";
    if (!ID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    const { error } = await getSupabase().from("bookmarks").delete().eq("lead_id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
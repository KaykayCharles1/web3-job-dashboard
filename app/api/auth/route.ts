import { NextRequest, NextResponse } from "next/server";
import { checkTeamAccess } from "@/utils/teamAuth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const access = checkTeamAccess(req);
  if (access === "unconfigured") {
    return NextResponse.json({ error: "TEAM_ACCESS_CODE is not set on the server" }, { status: 500 });
  }
  if (access === "denied") {
    return NextResponse.json({ error: "Wrong or missing team code" }, { status: 401 });
  }
  return NextResponse.json({ ok: true });
}
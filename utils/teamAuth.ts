import { timingSafeEqual } from "crypto";
import type { NextRequest } from "next/server";

export function checkTeamAccess(req: NextRequest): "ok" | "denied" | "unconfigured" {
  const expected = process.env.TEAM_ACCESS_CODE;
  if (!expected) return "unconfigured";
  const given = Buffer.from(req.headers.get("x-team-code") ?? "");
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && timingSafeEqual(given, wanted) ? "ok" : "denied";
}
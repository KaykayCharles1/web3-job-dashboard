const CODE_KEY = "deploy-radar:team-code";

export function readTeamCode(): string {
  try {
    return localStorage.getItem(CODE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveTeamCode(code: string) {
  try {
    localStorage.setItem(CODE_KEY, code.trim());
  } catch {
    /* storage blocked */
  }
}

/** fetch() for your own /api routes: always sends the team code. */
export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(path, {
    ...init,
    headers: { "content-type": "application/json", "x-team-code": readTeamCode() },
  });
}
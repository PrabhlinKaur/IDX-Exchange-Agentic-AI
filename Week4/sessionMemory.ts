import {
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface UserSession {
  city?: string;
  maxPrice?: number;
  beds?: number;
  baths?: number;
  type?: string;
  pool?: boolean;
  lastResults?: unknown[];
  conversationStep?: string;
}

const SESSION_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../.idx_sessions.json"
);

const sessions = new Map<string, UserSession>();

function loadSessions(): void {
  if (!existsSync(SESSION_FILE)) return;

  const saved = JSON.parse(
    readFileSync(SESSION_FILE, "utf8")
  ) as Record<string, UserSession>;

  for (const [userId, session] of Object.entries(saved)) {
    sessions.set(userId, session);
  }
}

function saveSessions(): void {
  const data = Object.fromEntries(sessions.entries());

  writeFileSync(
    SESSION_FILE,
    JSON.stringify(data, null, 2),
    "utf8"
  );
}

loadSessions();

export function getSession(userId: string): UserSession {
  let session = sessions.get(userId);

  if (!session) {
    session = { conversationStep: "start" };
    sessions.set(userId, session);
  }

  return session;
}

export function updateSession(
  userId: string,
  updates: Partial<UserSession>
): UserSession {
  const session = getSession(userId);

  const updatedSession = {
    ...session,
    ...updates,
  };

  sessions.set(userId, updatedSession);
  saveSessions();

  return updatedSession;
}

export function clearSession(userId: string): void {
  sessions.delete(userId);
  saveSessions();
}

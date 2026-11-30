import "server-only";

import {
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const SESSION_COOKIE = "tier-session";
const CSRF_COOKIE = "tier-csrf";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;

type Session = {
  exp: number;
  iat: number;
  sid: string;
  sub: "owner";
  v: 1;
};

type LoginAttempt = {
  attempts: number;
  resetAt: number;
};

const loginAttempts = new Map<string, LoginAttempt>();

function getAuthSecret() {
  const secret = process.env.AUTH_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Authentication is not configured.");
  }

  return secret;
}

function sign(value: string) {
  return createHmac("sha256", getAuthSecret()).update(value).digest("base64url");
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function readCookie(request: Request, name: string) {
  const cookiesHeader = request.headers.get("cookie");

  if (!cookiesHeader) {
    return undefined;
  }

  return cookiesHeader
    .split(";")
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function encodeSession(session: Session) {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function decodeSession(value: string | undefined): Session | null {
  if (!value) {
    return null;
  }

  const [payload, signature, ...extra] = value.split(".");

  if (!payload || !signature || extra.length > 0 || !safeEqual(signature, sign(payload))) {
    return null;
  }

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session;

    if (
      session.v !== 1 ||
      session.sub !== "owner" ||
      typeof session.sid !== "string" ||
      session.sid.length < 32 ||
      typeof session.exp !== "number" ||
      session.exp <= Date.now()
    ) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

function createCsrfToken(sessionId: string) {
  const nonce = randomBytes(32).toString("base64url");
  return `${nonce}.${sign(`${sessionId}.${nonce}`)}`;
}

function isValidCsrfToken(sessionId: string, token: string) {
  const [nonce, signature, ...extra] = token.split(".");

  return (
    Boolean(nonce) &&
    Boolean(signature) &&
    extra.length === 0 &&
    safeEqual(signature, sign(`${sessionId}.${nonce}`))
  );
}

function getRequestOrigin(request: Request) {
  const origin = request.headers.get("origin");

  if (origin) {
    return origin;
  }

  const referer = request.headers.get("referer");

  if (!referer) {
    return null;
  }

  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

export function hasTrustedOrigin(request: Request) {
  const sourceOrigin = getRequestOrigin(request);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const protocol = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.slice(0, -1);

  return Boolean(sourceOrigin && host && sourceOrigin === `${protocol}://${host}`);
}

function getClientKey(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

function getLoginRetryAfter(request: Request) {
  const key = getClientKey(request);
  const now = Date.now();
  const attempt = loginAttempts.get(key);

  if (!attempt || attempt.resetAt <= now) {
    loginAttempts.set(key, { attempts: 0, resetAt: now + LOGIN_WINDOW_MS });
    return 0;
  }

  if (attempt.attempts >= LOGIN_MAX_ATTEMPTS) {
    return Math.ceil((attempt.resetAt - now) / 1000);
  }

  return 0;
}

function recordFailedLogin(request: Request) {
  const key = getClientKey(request);
  const now = Date.now();
  const current = loginAttempts.get(key);
  const attempt = !current || current.resetAt <= now ? { attempts: 0, resetAt: now + LOGIN_WINDOW_MS } : current;

  attempt.attempts += 1;
  loginAttempts.set(key, attempt);
}

function clearFailedLogins(request: Request) {
  loginAttempts.delete(getClientKey(request));
}

const cookieOptions = {
  httpOnly: true,
  maxAge: SESSION_MAX_AGE_SECONDS,
  path: "/",
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
};

export function validateOwnerPassword(password: unknown) {
  const configuredPassword = process.env.OWNER_PASSWORD;

  if (!configuredPassword) {
    throw new Error("Owner password is not configured.");
  }

  return typeof password === "string" && password.length <= 1024 && safeEqual(password, configuredPassword);
}

export function createAuthenticatedResponse() {
  const now = Date.now();
  const session: Session = {
    exp: now + SESSION_MAX_AGE_MS,
    iat: now,
    sid: randomBytes(32).toString("base64url"),
    sub: "owner",
    v: 1,
  };
  const response = NextResponse.json({ ok: true });

  response.cookies.set(SESSION_COOKIE, encodeSession(session), cookieOptions);
  response.cookies.set(CSRF_COOKIE, createCsrfToken(session.sid), {
    ...cookieOptions,
    httpOnly: false,
  });

  return response;
}

export function createSignedOutResponse() {
  const response = NextResponse.json({ ok: true });

  response.cookies.delete(SESSION_COOKIE);
  response.cookies.delete(CSRF_COOKIE);

  return response;
}

export async function hasPageSession() {
  const cookieStore = await cookies();
  return Boolean(decodeSession(cookieStore.get(SESSION_COOKIE)?.value));
}

export function requireApiSession(request: Request, options: { csrf?: boolean } = {}) {
  const session = decodeSession(readCookie(request, SESSION_COOKIE));

  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized." }, { status: 401 }) };
  }

  if (options.csrf) {
    const csrfCookie = readCookie(request, CSRF_COOKIE);
    const csrfHeader = request.headers.get("x-csrf-token");

    if (
      !hasTrustedOrigin(request) ||
      !csrfCookie ||
      !csrfHeader ||
      !safeEqual(csrfCookie, csrfHeader) ||
      !isValidCsrfToken(session.sid, csrfHeader)
    ) {
      return { error: NextResponse.json({ error: "Invalid request origin or CSRF token." }, { status: 403 }) };
    }
  }

  return { session };
}

export function checkLoginRateLimit(request: Request) {
  return getLoginRetryAfter(request);
}

export function registerFailedLogin(request: Request) {
  recordFailedLogin(request);
}

export function registerSuccessfulLogin(request: Request) {
  clearFailedLogins(request);
}

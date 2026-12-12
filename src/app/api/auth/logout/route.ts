import { NextRequest, NextResponse } from "next/server";
import { isTokenRevoked, revokeCurrentSession, verifyAuthToken } from "@/lib/auth/sessionStore";
import { logLogoutEvent } from "@/lib/audit/activityLogger";

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    {
      success: false,
      message:
        "\u063a\u064a\u0631 \u0645\u0635\u0631\u062d \u0628\u0627\u0644\u0648\u0635\u0648\u0644",
    },
    { status: 401 },
  );
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = extractBearerToken(request);
  if (!token) {
    return unauthorizedResponse();
  }

  const verified = verifyAuthToken(token);
  if (!verified.valid || !verified.payload || isTokenRevoked(token)) {
    return unauthorizedResponse();
  }

  return NextResponse.json(
    {
      authenticated: true,
      userId: verified.payload.sub,
      sessionId: verified.payload.sid,
    },
    { status: 200 },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const token = extractBearerToken(request);
  if (!token) {
    return unauthorizedResponse();
  }

  const verified = verifyAuthToken(token);
  if (!verified.payload) {
    return unauthorizedResponse();
  }

  let bodySessionId: string | undefined;
  try {
    const rawBody = await request.text();
    if (rawBody.trim().length > 0) {
      const parsed = JSON.parse(rawBody) as { sessionId?: unknown };
      if (parsed.sessionId !== undefined) {
        if (typeof parsed.sessionId !== "string" || !parsed.sessionId.trim()) {
          return unauthorizedResponse();
        }
        bodySessionId = parsed.sessionId.trim();
      }
    }
  } catch {
    return unauthorizedResponse();
  }

  const targetSessionId = bodySessionId ?? verified.payload.sid;
  if (targetSessionId !== verified.payload.sid) {
    return unauthorizedResponse();
  }

  const revocation = revokeCurrentSession({
    sessionId: targetSessionId,
    userId: verified.payload.sub,
    token,
    tokenExpiresAt: verified.payload.exp,
  });

  if (!revocation.ok) {
    return unauthorizedResponse();
  }

  if (!revocation.alreadyRevoked) {
    logLogoutEvent({
      userId: verified.payload.sub,
      sessionId: targetSessionId,
      loginEventId: revocation.session?.loginEventId ?? null,
      loginTimestamp: revocation.session?.createdAt ?? null,
    });
  }

  return NextResponse.json(
    {
      success: true,
      message:
        "\u062a\u0645 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062e\u0631\u0648\u062c \u0628\u0646\u062c\u0627\u062d",
    },
    { status: 200 },
  );
}

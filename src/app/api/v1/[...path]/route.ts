import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function resolveCandidateBackendBases(req: NextRequest): string[] {
  const explicit = process.env.FASTAPI_BACKEND_URL?.trim();
  if (explicit) {
    return [explicit.replace(/\/+$/, "")];
  }
  const candidates = ["http://127.0.0.1:8000"];
  // When deployed on Vercel without an external FASTAPI_BACKEND_URL, route to the native
  // Python ASGI FastAPI engine mounted at /api/py_engine (never a simulated TS fallback).
  if (process.env.VERCEL === "1" && req.nextUrl.origin) {
    candidates.push(`${req.nextUrl.origin}/api/py_engine`);
  }
  return candidates;
}

async function forwardToFastApi(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  const search = req.nextUrl.searchParams.toString();
  const apiSubpath = `/api/v1/${path.join("/")}`;
  const rawBody =
    req.method === "POST" || req.method === "PUT" || req.method === "PATCH"
      ? await req.text()
      : "";

  const forwardHeaders: Record<string, string> = {
    "Content-Type": req.headers.get("content-type") || "application/json",
    "X-FastAPI-Target-Path": apiSubpath,
  };
  const auth = req.headers.get("authorization");
  if (auth) {
    forwardHeaders["Authorization"] = auth;
  }

  const bases = resolveCandidateBackendBases(req);
  let lastError = "FastAPI engine unreachable.";

  for (const base of bases) {
    const isVercelAsgi = base.endsWith("/api/py_engine");
    const targetUrl = isVercelAsgi
      ? `${base}${search ? `?${search}` : ""}`
      : `${base}${apiSubpath}${search ? `?${search}` : ""}`;

    try {
      const upstream = await fetch(targetUrl, {
        method: req.method,
        headers: forwardHeaders,
        body: rawBody ? rawBody : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(28000),
      });

      const contentType = upstream.headers.get("content-type") || "";
      if (contentType.includes("application/pdf")) {
        const pdfBytes = await upstream.arrayBuffer();
        return new NextResponse(pdfBytes, {
          status: upstream.status,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition":
              upstream.headers.get("content-disposition") ||
              'attachment; filename="AgentCrashTest-Report.pdf"',
          },
        });
      }

      if (isVercelAsgi && upstream.status === 404 && !contentType.includes("application/json")) {
        lastError = "Native Vercel Python function not mounted in local next start.";
        continue;
      }

      const json = await upstream.json();
      if (json && typeof json === "object" && "ai_settings" in json && json.ai_settings) {
        json.ai_settings.backend_runtime = isVercelAsgi
          ? "python_fastapi_vercel_asgi"
          : "python_fastapi";
        json.ai_settings.websocket_url = isVercelAsgi
          ? process.env.NEXT_PUBLIC_WS_BACKEND_URL || null
          : process.env.NEXT_PUBLIC_WS_BACKEND_URL || base.replace(/^http/, "ws");
      }
      return NextResponse.json(json, { status: upstream.status });
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return NextResponse.json(
    {
      error_code: "FASTAPI_BACKEND_UNAVAILABLE",
      detail: `Python FastAPI reliability engine is offline (${lastError}). Start the Python backend or configure FASTAPI_BACKEND_URL — AgentCrashTest never substitutes simulated results when the verification backend is unreachable.`,
    },
    { status: 503 }
  );
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return forwardToFastApi(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return forwardToFastApi(req, context);
}

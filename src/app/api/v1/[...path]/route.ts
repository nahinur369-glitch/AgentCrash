import { NextRequest, NextResponse } from "next/server";
import { handleServerlessFallback } from "@/lib/platform/serverless-fallback";

export const dynamic = "force-dynamic";

function resolveFastApiBase(): string {
  return (
    process.env.FASTAPI_BACKEND_URL?.trim() || "http://127.0.0.1:8000"
  ).replace(/\/+$/, "");
}

async function proxyOrFallback(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  const search = req.nextUrl.searchParams.toString();
  const fastApiBase = resolveFastApiBase();
  const targetUrl = `${fastApiBase}/api/v1/${path.join("/")}${
    search ? `?${search}` : ""
  }`;

  const rawBody =
    req.method === "POST" || req.method === "PUT" || req.method === "PATCH"
      ? await req.text()
      : "";

  // 1. Primary Path: Forward to Python FastAPI + PostgreSQL + WebSocket backend
  try {
    const forwardHeaders: Record<string, string> = {
      "Content-Type": req.headers.get("content-type") || "application/json",
    };
    const auth = req.headers.get("authorization");
    if (auth) {
      forwardHeaders["Authorization"] = auth;
    }

    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      body: rawBody ? rawBody : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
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

    const json = await upstream.json();
    // Inject public WebSocket URL hint when connected to Python FastAPI
    if (json && typeof json === "object" && "ai_settings" in json && json.ai_settings) {
      json.ai_settings.backend_runtime = "python_fastapi";
      json.ai_settings.websocket_url =
        process.env.NEXT_PUBLIC_WS_BACKEND_URL ||
        fastApiBase.replace(/^http/, "ws");
    }
    return NextResponse.json(json, { status: upstream.status });
  } catch {
    // 2. Resilient Vercel Cloud Fallback when external Python host is not yet configured
    const fallback = await handleServerlessFallback(
      req.method,
      path,
      req.nextUrl.searchParams,
      rawBody
    );

    if (fallback.isPdf && Buffer.isBuffer(fallback.body)) {
      return new NextResponse(new Uint8Array(fallback.body), {
        status: fallback.status,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${
            fallback.filename || "AgentCrashTest-Report.pdf"
          }"`,
        },
      });
    }

    return NextResponse.json(fallback.body, { status: fallback.status });
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyOrFallback(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyOrFallback(req, context);
}

import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKEND_BASE = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
const ALLOWED_BG_POST_PATHS = new Set(["remove"]);
const MAX_BODY_BYTES = 14 * 1024 * 1024; // 14 MB limit

export async function POST(
  req: NextRequest,
  context: { params: { path: string[] } }
) {
  const segments = context.params.path || [];
  const subpath = segments.join("/");

  if (!ALLOWED_BG_POST_PATHS.has(subpath)) {
    return NextResponse.json({ detail: "Not found" }, { status: 404 });
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ detail: "Request payload too large" }, { status: 413 });
  }

  const targetUrl = `${BACKEND_BASE}/api/bg/${subpath}`;

  try {
    const bodyBuffer = await req.arrayBuffer();
    if (bodyBuffer.byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ detail: "Request payload too large" }, { status: 413 });
    }

    const contentType = req.headers.get("content-type") || "application/json";

    const upstream = await fetch(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": contentType,
      },
      body: bodyBuffer,
      cache: "no-store",
    });

    const resBuffer = await upstream.arrayBuffer();
    const headers = new Headers();
    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType) headers.set("Content-Type", upstreamType);
    headers.set("X-Content-Type-Options", "nosniff");

    return new NextResponse(resBuffer, {
      status: upstream.status,
      headers,
    });
  } catch {
    return NextResponse.json(
      { detail: "Background remover service is currently unreachable." },
      { status: 502 }
    );
  }
}

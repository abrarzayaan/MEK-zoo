import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKEND_BASE = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
const ALLOWED_ASCII_POST_PATHS = new Set(["remove-bg", "generate", "export/png"]);
const MAX_BODY_BYTES = 14 * 1024 * 1024; // 14 MB limit for base64 image payloads

export async function POST(
  req: NextRequest,
  context: { params: { path: string[] } }
) {
  const segments = context.params.path || [];
  const subpath = segments.join("/");

  if (!ALLOWED_ASCII_POST_PATHS.has(subpath)) {
    return NextResponse.json({ detail: "Not found" }, { status: 404 });
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ detail: "Request payload too large" }, { status: 413 });
  }

  const targetUrl = `${BACKEND_BASE}/api/ascii/${subpath}`;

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
    const upstreamDisp = upstream.headers.get("content-disposition");
    if (upstreamType) headers.set("Content-Type", upstreamType);
    if (upstreamDisp) headers.set("Content-Disposition", upstreamDisp);
    headers.set("X-Content-Type-Options", "nosniff");

    return new NextResponse(resBuffer, {
      status: upstream.status,
      headers,
    });
  } catch {
    return NextResponse.json(
      { detail: "Backend service is currently unreachable." },
      { status: 502 }
    );
  }
}

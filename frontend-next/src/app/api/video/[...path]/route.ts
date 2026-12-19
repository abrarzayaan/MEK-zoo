import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKEND_BASE = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";

function copyPassHeaders(upstream: Response): Headers {
  const headers = new Headers();
  const passHeaders = [
    "content-type",
    "content-disposition",
    "content-length",
    "x-download-filename",
  ];
  for (const h of passHeaders) {
    const val = upstream.headers.get(h);
    if (val) headers.set(h, val);
  }
  return headers;
}

export async function GET(
  _req: NextRequest,
  context: { params: { path: string[] } }
) {
  const subpath = (context.params.path || []).join("/");
  const targetUrl = `${BACKEND_BASE}/api/video/${subpath}`;

  try {
    const upstream = await fetch(targetUrl, {
      method: "GET",
      cache: "no-store",
    });

    return new Response(upstream.body, {
      status: upstream.status,
      headers: copyPassHeaders(upstream),
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        detail: `Video proxy error: ${err?.message || "FastAPI unreachable on 127.0.0.1:8000"}`,
      }),
      { status: 502, headers: { "Content-Type": "application/json" } }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: { path: string[] } }
) {
  const subpath = (context.params.path || []).join("/");
  const targetUrl = `${BACKEND_BASE}/api/video/${subpath}`;

  try {
    const bodyText = await req.text();
    const contentType = req.headers.get("content-type") || "application/json";

    const upstream = await fetch(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": contentType,
      },
      body: bodyText || undefined,
      cache: "no-store",
    });

    return new Response(upstream.body, {
      status: upstream.status,
      headers: copyPassHeaders(upstream),
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        detail: `Video proxy error: ${err?.message || "FastAPI unreachable on 127.0.0.1:8000"}`,
      }),
      { status: 502, headers: { "Content-Type": "application/json" } }
    );
  }
}

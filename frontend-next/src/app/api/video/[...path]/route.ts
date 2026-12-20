import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKEND_BASE = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
const JOB_ID_RE = /^[a-f0-9]{32}$/;
const MAX_POST_BODY_BYTES = 64 * 1024; // 64 KB limit for video JSON requests

function isAllowedGetPath(segments: string[]): boolean {
  return (
    segments.length === 2 &&
    (segments[0] === "progress" || segments[0] === "file") &&
    JOB_ID_RE.test(segments[1])
  );
}

function isAllowedPostPath(segments: string[]): boolean {
  if (segments.length === 1) {
    return segments[0] === "info" || segments[0] === "start" || segments[0] === "download";
  }
  return segments.length === 2 && segments[0] === "cancel" && JOB_ID_RE.test(segments[1]);
}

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
  headers.set("X-Content-Type-Options", "nosniff");
  return headers;
}

export async function GET(
  _req: NextRequest,
  context: { params: { path: string[] } }
) {
  const segments = context.params.path || [];
  if (!isAllowedGetPath(segments)) {
    return new Response(JSON.stringify({ detail: "Not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const targetUrl = `${BACKEND_BASE}/api/video/${segments[0]}/${segments[1]}`;

  try {
    const upstream = await fetch(targetUrl, {
      method: "GET",
      cache: "no-store",
    });

    return new Response(upstream.body, {
      status: upstream.status,
      headers: copyPassHeaders(upstream),
    });
  } catch {
    return new Response(
      JSON.stringify({ detail: "Video service is currently unreachable." }),
      { status: 502, headers: { "Content-Type": "application/json" } }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: { path: string[] } }
) {
  const segments = context.params.path || [];
  if (!isAllowedPostPath(segments)) {
    return new Response(JSON.stringify({ detail: "Not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_POST_BODY_BYTES) {
    return new Response(JSON.stringify({ detail: "Request payload too large" }), {
      status: 413,
      headers: { "Content-Type": "application/json" },
    });
  }

  const subpath = segments.join("/");
  const targetUrl = `${BACKEND_BASE}/api/video/${subpath}`;

  try {
    const bodyText = await req.text();
    if (bodyText.length > MAX_POST_BODY_BYTES) {
      return new Response(JSON.stringify({ detail: "Request payload too large" }), {
        status: 413,
        headers: { "Content-Type": "application/json" },
      });
    }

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
  } catch {
    return new Response(
      JSON.stringify({ detail: "Video service is currently unreachable." }),
      { status: 502, headers: { "Content-Type": "application/json" } }
    );
  }
}

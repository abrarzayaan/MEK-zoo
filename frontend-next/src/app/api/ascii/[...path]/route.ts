import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKEND_BASE = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";

export async function POST(
  req: NextRequest,
  context: { params: { path: string[] } }
) {
  const subpath = (context.params.path || []).join("/");
  const targetUrl = `${BACKEND_BASE}/api/ascii/${subpath}`;

  try {
    const bodyBuffer = await req.arrayBuffer();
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

    return new NextResponse(resBuffer, {
      status: upstream.status,
      headers,
    });
  } catch (err: any) {
    return NextResponse.json(
      { detail: `Backend proxy error: ${err?.message || "FastAPI unreachable on 127.0.0.1:8000"}` },
      { status: 502 }
    );
  }
}

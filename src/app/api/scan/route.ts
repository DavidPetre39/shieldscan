import { NextResponse } from "next/server";
import { ScanError, scanWebsite } from "@/lib/scanner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    if (
      typeof body !== "object" ||
      body === null ||
      !("url" in body) ||
      typeof body.url !== "string"
    ) {
      return NextResponse.json({ error: "A website URL is required." }, { status: 400 });
    }
    const result = await scanWebsite(body.url);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    if (error instanceof ScanError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    console.error("ShieldScan request failed:", error);
    return NextResponse.json({ error: "The scan could not be completed. Please try again." }, { status: 500 });
  }
}

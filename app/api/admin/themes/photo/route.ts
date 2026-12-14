import { NextResponse } from "next/server";
import { requireAdmin, forbidden } from "@/lib/admin";
import { photoPrefix } from "@/lib/coach";

// Hands a coach's theme photo to the studio as a download. Only files from our own photo storage are allowed.
export async function GET(req: Request) {
  if (!(await requireAdmin(req))) return forbidden();
  const u = new URL(req.url).searchParams.get("u") ?? "";
  if (!u.startsWith(photoPrefix()) || u.includes("..")) return NextResponse.json({ error: "Not a coach photo" }, { status: 400 });
  const r = await fetch(u).catch(() => null);
  if (!r || !r.ok) return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  return new NextResponse(await r.arrayBuffer(), {
    headers: { "Content-Type": r.headers.get("content-type") ?? "image/jpeg", "Cache-Control": "private, no-store" },
  });
}

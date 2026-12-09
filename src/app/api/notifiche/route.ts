import { NextResponse } from "next/server";
import { configNotifiche } from "@/lib/notifiche";

/** Se le notifiche sono configurate e la chiave pubblica con cui il telefono si iscrive. */
export async function GET() {
  const cfg = configNotifiche();
  return NextResponse.json({ configurate: !!cfg, chiave: cfg?.pubblica ?? null });
}

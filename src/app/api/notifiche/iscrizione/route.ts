import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const testo = (v: unknown, max = 2000) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Iscrive (o aggiorna) questo dispositivo alle notifiche: { subscription: {endpoint, keys}, etichetta }. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const endpoint = testo(body?.subscription?.endpoint);
  const p256dh = testo(body?.subscription?.keys?.p256dh, 200);
  const auth = testo(body?.subscription?.keys?.auth, 100);
  if (!endpoint || !/^https:\/\//.test(endpoint) || !p256dh || !auth) return NextResponse.json({ error: "Iscrizione non valida" }, { status: 400 });
  const etichetta = testo(body?.etichetta, 60);
  await prisma.iscrizionePush.upsert({
    where: { endpoint },
    create: { endpoint, p256dh, auth, etichetta },
    update: { p256dh, auth, etichetta },
  });
  return NextResponse.json({ ok: true }, { status: 201 });
}

/** Toglie questo dispositivo: { endpoint }. */
export async function DELETE(req: NextRequest) {
  const endpoint = testo((await req.json().catch(() => ({})))?.endpoint);
  if (endpoint) await prisma.iscrizionePush.deleteMany({ where: { endpoint } });
  return NextResponse.json({ ok: true });
}

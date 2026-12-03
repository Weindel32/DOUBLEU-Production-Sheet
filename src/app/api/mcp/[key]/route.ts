// Stesso connettore di /api/mcp, con il codice di accesso nell'indirizzo: /api/mcp/<codice>.
import { NextRequest } from "next/server";
import { rispondiMcp } from "@/lib/mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: Promise<{ key: string }> };

export const POST = async (req: NextRequest, { params }: Ctx) => rispondiMcp(req, (await params).key);
export const GET = async (req: NextRequest, { params }: Ctx) => rispondiMcp(req, (await params).key);
export const DELETE = async (req: NextRequest, { params }: Ctx) => rispondiMcp(req, (await params).key);

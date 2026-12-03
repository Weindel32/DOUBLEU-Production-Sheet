// Connettore MCP (solo lettura) per Claude e ChatGPT: vedi lib/mcp.ts.
import { NextRequest } from "next/server";
import { rispondiMcp } from "@/lib/mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = (req: NextRequest) => rispondiMcp(req, null);
export const GET = (req: NextRequest) => rispondiMcp(req, null);
export const DELETE = (req: NextRequest) => rispondiMcp(req, null);

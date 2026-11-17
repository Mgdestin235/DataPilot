import { NextResponse } from "next/server";
import { config } from "@/lib/server/llm";

// Expose uniquement des booléens de configuration — jamais de secret.
export async function GET() {
  const c = config();
  return NextResponse.json({ fournisseur: c.fournisseur, groqConfigure: c.groqConfigure, modeleParDefaut: c.modeleParDefaut, authActive: c.authActive });
}

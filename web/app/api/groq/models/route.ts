import { NextResponse } from "next/server";
import { config, erreurJson, modelesGroq } from "@/lib/server/llm";

export async function GET() {
  try {
    const modeles = await modelesGroq();
    return NextResponse.json({ modeles, parDefaut: config().modeleParDefaut });
  } catch (e) {
    const { corps, statut } = erreurJson(e);
    return NextResponse.json(corps, { status: statut });
  }
}

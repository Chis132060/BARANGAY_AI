import { NextRequest, NextResponse } from "next/server";
import { readOriginalKnowledgePdf } from "@/app/(dashboard)/knowledge/actions";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:NextRequest) {
  const id=request.nextUrl.searchParams.get("id")||"";
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    return NextResponse.json({error:"Invalid document ID."},{status:400});
  try {
    const original=await readOriginalKnowledgePdf(id);
    if(!original) return NextResponse.json({error:"Original PDF is unavailable. Use the extracted text or official source instead."},{status:404});
    return new NextResponse(await original.file.arrayBuffer(),{headers:{
      "X-Content-SHA256":original.sha256,
      "Content-Type":"application/pdf",
      "Content-Disposition":(request.nextUrl.searchParams.get("download")==="1"?"attachment":"inline")+'; filename="original.pdf"',
      "Cache-Control":"private, no-store",
      "X-Content-Type-Options":"nosniff",
      "Content-Security-Policy":"sandbox"
    }});
  } catch {
    return NextResponse.json({error:"Original PDF unavailable or access denied."},{status:403});
  }
}

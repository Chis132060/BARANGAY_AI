import { NextRequest, NextResponse } from "next/server";
import { readOriginalKnowledgeFile } from "@/app/(dashboard)/knowledge/actions";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:NextRequest) {
  const id=request.nextUrl.searchParams.get("id")||"";
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    return NextResponse.json({error:"Invalid document ID."},{status:400});
  try {
    const original=await readOriginalKnowledgeFile(id);
    if(!original) return NextResponse.json({error:"Original file is unavailable. Use the extracted text or official source instead."},{status:404});
    const isPdf = original.mime === "application/pdf";
    const attachment=request.nextUrl.searchParams.get("download")==="1"||original.mime.includes("wordprocessingml")||original.mime==="text/html";
    const filename=original.filename.replace(/[^a-zA-Z0-9 ._-]/g,"_");
    const encoded=encodeURIComponent(original.filename).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16));
    return new NextResponse(await original.file.arrayBuffer(),{headers:{
      "X-Content-SHA256":original.sha256,
      "Content-Type":original.mime==="text/html"?"application/octet-stream":original.mime,
      "Content-Disposition":(attachment?"attachment":"inline")+'; filename="'+filename+'"; filename*=UTF-8'+String.fromCharCode(39,39)+encoded,
      "Cache-Control":"private, no-store",
      "X-Content-Type-Options":"nosniff",
      "Content-Security-Policy": isPdf && !attachment ? "default-src 'none'; object-src 'self'; frame-ancestors 'self'" : "sandbox"
    }});
  } catch {
    return NextResponse.json({error:"Original file unavailable or access denied."},{status:403});
  }
}

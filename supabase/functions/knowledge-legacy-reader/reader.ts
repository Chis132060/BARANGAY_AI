// Narrow read-only recovery: live text must match the known public inventory.
export function makeHandler(manifest: Record<string,{i:number;h:string}[]>, env:(name:string)=>string|undefined, http:typeof fetch=fetch) {
  const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  const hash=async (s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
  return async (req:Request):Promise<Response>=>{
    try{
      if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
      const auth=req.headers.get("Authorization");
      if(!auth||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)||auth.length>8192)return reply(401,{error:"Authentication required"});
      if(Number(req.headers.get("content-length")||0)>1024)return reply(400,{error:"Invalid request"});
      const reader=req.body?.getReader();if(!reader)return reply(400,{error:"Invalid request"});
      const decoder=new TextDecoder();let raw="",size=0;
      while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>1024){await reader.cancel();return reply(400,{error:"Invalid request"})}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode();
      let body;try{body=JSON.parse(raw)}catch{return reply(400,{error:"Invalid request"})}
      const id=body?.id;
      if(typeof id!=="string"||!Object.hasOwn(manifest,id))return reply(404,{error:"Document unavailable"});
      const base=env("SUPABASE_URL")?.replace(/\/+$/,"");
      const namedKey=(name:string,prefix:string)=>{
        try{
          const key=JSON.parse(env(name)||"{}")?.default;
          return typeof key==="string"&&key.startsWith(prefix)&&/^[A-Za-z0-9_-]+$/.test(key)?key:undefined;
        }catch{return undefined}
      };
      const jwt=(key:string|undefined):key is string=>typeof key==="string"&&/^([A-Za-z0-9_-]+\.){2}[A-Za-z0-9_-]+$/.test(key);
      const legacyAnon=env("SUPABASE_ANON_KEY"),legacySecret=env("SUPABASE_SERVICE_ROLE_KEY");
      const anon=namedKey("SUPABASE_PUBLISHABLE_KEYS","sb_publishable_")||(jwt(legacyAnon)?legacyAnon:undefined);
      const modernSecret=namedKey("SUPABASE_SECRET_KEYS","sb_secret_");
      const secret=modernSecret||(jwt(legacySecret)?legacySecret:undefined);
      if(!base||!base.startsWith("https://")||!anon||!secret||secret===anon){
        console.warn("knowledge reader configuration unavailable");
        return reply(503,{error:"Reader unavailable"});
      }
      const serviceHeaders:Record<string,string>={apikey:secret};
      // Secret API keys are not JWTs. Never use them as Bearer tokens.
      if(!modernSecret)serviceHeaders.Authorization="Bearer "+secret;
      const caller={apikey:anon,Authorization:auth};
      const get=async(path:string,headers:Record<string,string>,body?:unknown)=>{
        const res=await http(base+path,{method:body===undefined?"GET":"POST",headers:{...headers,...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(8000)});
        return res.ok?await res.json():null;
      };
      const user=await get("/auth/v1/user",caller);
      if(!user||typeof user.id!=="string"||!/^[0-9a-f-]{36}$/i.test(user.id)||user.is_anonymous===true)return reply(401,{error:"Authentication required"});
      const permission=await get("/rest/v1/rpc/has_module_permission",caller,{p_module:"documents",p_action:"view"});
      if(permission!==true)return reply(403,{error:"Document permission required"});
      const account=await get("/rest/v1/users?select=role:roles(name)&id=eq."+encodeURIComponent(user.id)+"&limit=1",caller);
      const role=account?.[0]?.role;
      const name=Array.isArray(role)?role[0]?.name:role?.name;
      if(!["Super Admin","Barangay Captain","Secretary","Staff"].includes(name))return reply(403,{error:"Document permission required"});
      const metadataPath="/rest/v1/knowledge_docs?select=id,audience,status&id=eq."+encodeURIComponent(id)+"&audience=eq.public&status=eq.active&limit=1";
      const metadata=await get(metadataPath,caller);
      const allowed=(rows:any)=>Array.isArray(rows)&&rows.length===1&&rows[0]?.id===id&&rows[0]?.audience==="public"&&rows[0]?.status==="active";
      if(!allowed(metadata))return reply(404,{error:"Document unavailable"});
      const expected=manifest[id];
      const chunks=await get("/rest/v1/knowledge_chunks?select=chunk_index,content&doc_id=eq."+encodeURIComponent(id)+"&order=chunk_index.asc&limit="+(expected.length+1),serviceHeaders);
      if(!Array.isArray(chunks)||chunks.length!==expected.length)return reply(409,{error:"Stored document has changed or is unavailable"});
      for(let i=0;i<expected.length;i++){
        const c=chunks[i];
        if(c?.chunk_index!==expected[i].i||typeof c.content!=="string"||c.content.length>150000||await hash(c.content)!==expected[i].h)return reply(409,{error:"Stored document has changed or is unavailable"});
      }
      if(!allowed(await get(metadataPath,caller)))return reply(404,{error:"Document unavailable"});
      return reply(200,{chunks:chunks.map(c=>({chunk_index:c.chunk_index,content:c.content}))});
    }catch{console.warn("knowledge reader request failed");return reply(503,{error:"Reader unavailable"})}
  };
}
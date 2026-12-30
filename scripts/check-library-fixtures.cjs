// Offline Supabase contract checks. Use node --import tsx scripts/check-library-fixtures.cjs
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {NextRequest} = require("next/server");
const userId = randomUUID();
Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:"https://library.invalid",SUPABASE_SERVICE_ROLE_KEY:"fixtures-only"});

const stub = (path, exports) => {
  const id = require.resolve("../lib/"+path+".ts");
  require.cache[id] = {id,filename:id,loaded:true,exports};
};
stub("supabase-server",{createSupabaseServerClient:async()=>({auth:{getUser:async()=>({data:{user:{id:userId}}})}})});
stub("middleware/auditLog",{logAuditEvent:async()=>{}});
const rows=[], folders=[];
const unexpected=[];
globalThis.fetch = async (input, init) => {
  const req=new Request(input,init);
  const {pathname,host,searchParams:q} = new URL(req.url);
  assert.equal(host,"library.invalid");
  const table=pathname.split("/").pop();
  if (table==="user_settings") return Response.json([{current_plan:"free"}]);
  const data=table==="qr_codes" ? rows : table==="qr_folders" ? folders : null;
  if (!data) {unexpected.push(table); return Response.json([]);}
  if (req.method==="POST") {
    const row={...await req.json(),id:randomUUID()};
    data.push(row);
    return Response.json(row);
  }
  let matching=data.filter(row=> !q.has("user_id") || "eq."+row.user_id===q.get("user_id"));
  if (q.has("id")) matching=matching.filter(row=>q.get("id").includes(row.id));
  if (req.method==="HEAD") {
    if (table==="qr_codes") {
      assert.match(q.get("or") || "",/qr_mode.neq.static/);
      matching=matching.filter(row=>row.qr_mode!=="static");
      if (q.has("qr_type")) matching=matching.filter(row=>q.get("qr_type").includes(row.qr_type));
    }
    return new Response(null,{headers:{"content-range":"*/"+matching.length}});
  }
  if (req.method==="PATCH") {
    const patch=await req.json();
    for (const row of matching) Object.assign(row,patch);
    return new Response(null,{status:204});
  }
  return Response.json(matching);
};

const codes=require("../app/api/v1/qrcodes/route.ts");
const move=require("../app/api/v1/qrcodes/bulk/route.ts");
const folder=require("../app/api/v1/folders/route.ts");
const {getUserPlan}=require("../lib/check-plan.ts");
async function post(route,body,status=200) {
  const req=new NextRequest("https://library.invalid/api/v1/qrcodes",{method:"POST",
    headers:{"content-type":"application/json"}, body:JSON.stringify(body)});
  const res=await route.POST(req);
  const json=await res.json();
  assert.equal(res.status,status,JSON.stringify(json));
  return json;
}

(async()=>{
  const dir=(await post(folder,{name:"Ürünler"})).folder;
  assert.equal((await post(folder,{name:"Yeni"},402)).code,"FOLDER_LIMIT_REACHED");
  const base={title:"Dilim",short_slug:"dilim",target_url:"https://example.com"};
  const fixed=(await post(codes,{...base,qr_mode:"static",qr_type:"url",folder_id:dir.id})).qrcode;
  assert.equal(fixed.static_payload,base.target_url);
  assert.equal((await getUserPlan(userId)).qr_count,0);
  const person={...base,short_slug:"deniz",qr_type:"vcard",vcard_data:{firstName:"Deniz",lastName:"Kaya"}};
  const card=(await post(codes,person)).qrcode;
  assert.match(card.target_url,/\/card\/deniz$/);
  assert.equal((await post(codes,{...person,short_slug:"ikinci"},402)).code,"VCARD_LIMIT_REACHED");
  assert.equal((await getUserPlan(userId)).qr_count,1);
  const ids=[fixed.id,card.id];
  await post(move,{ids,action:"move",folderId:dir.id});
  assert.ok(rows.every(row=>row.folder_id===dir.id));
  await post(move,{ids,action:"move",folderId:null});
  assert.ok(rows.every(row=>row.folder_id===null));
  assert.equal(rows[0].static_payload,base.target_url);
  assert.equal(rows[1].short_slug,"deniz");
  assert.deepEqual(unexpected,[]);
  console.log("OK: free limits, static QR payload, card publication, bulk move and unfile.");

  const {renderQrPngBuffer} = require("../lib/qr-render.ts");
  const sharp = require("sharp");
  const decode = require("jsqr");
  for (const target of [base.target_url+"/pasta?tatli=kazandibi", "https://qrpublish.com/q/deniz123"]) {
    for (const size of [180,512,1024]) {
      for (const dotColor of ["#191b19","#194f3d","#274ed5","#753fbe","#b33342","#ab501a"]) {
        const png = await renderQrPngBuffer(target,{dotColor,dotType:"dots"},size);
        const pixels = await sharp(png).ensureAlpha().raw().toBuffer();
        assert.equal(decode(new Uint8ClampedArray(pixels),size,size)?.data,target, dotColor+" at "+size);
      }
    }
  }
  console.log("OK: dotted static and dynamic PNG decode in all six colors, 180/512/1024 px.");
})().catch(e=>{console.error(e);process.exitCode=1;});

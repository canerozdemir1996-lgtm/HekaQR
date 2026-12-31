// Offline route contract. Run with node --import tsx scripts/check-transfer-fixtures.cjs
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {NextRequest} = require("next/server");
const payer = randomUUID();
let account = payer;
const zeros = "0".repeat(22);
const iban = "TR" + String(98 - Number(BigInt(zeros + "292700") % 97n)).padStart(2,"0") + zeros;
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL:"https://transfer.invalid",
  SUPABASE_SERVICE_ROLE_KEY:"fixtures-only", TRANSFER_IBAN:iban, TRANSFER_RECIPIENT:"Test",
});
const auth = require.resolve("../lib/supabase-server.ts");
require.cache[auth] = {id:auth,filename:auth,loaded:true,exports:{
  createSupabaseServerClient:async()=>({auth:{getUser:async()=>({data:{user:{id:account}}})}}),
}};
const rows = [];
let card = false;
globalThis.fetch = async (input,init) => {
  const req = new Request(input,init);
  const {host,pathname,searchParams:q} = new URL(req.url);
  assert.equal(host,"transfer.invalid");
  const table = pathname.split("/").pop();
  if (table==="user_settings") return Response.json([{current_plan:"free"}]);
  if (table==="subscriptions") return Response.json(card ? [{id:"active"}] : []);
  assert.equal(table,"plan_transfers");
  if (req.method==="POST") {
    const data = await req.json();
    if (rows.some(r=>r.user_id===data.user_id && ["reported","requested"].includes(r.status)))
      return Response.json({message:"pending"}, {status:409});
    rows.unshift({...data,id:randomUUID(),status:"requested"});
    return new Response(null,{status:201});
  }
  const matches = rows.filter(r=>["user_id","status","id"].every(key=>!q.has(key) || q.get(key)==="eq."+r[key]));
  if (req.method==="PATCH") {
    const patch = await req.json();
    matches.forEach(r=>Object.assign(r,patch));
    if (req.headers.get("accept")?.includes("vnd.pgrst.object"))
      return matches.length===1 ? Response.json(matches[0]) : Response.json({message:"missing"},{status:406});
  }
  return Response.json(matches);
};
const {GET,POST} = require("../app/api/billing/transfers/route.ts");
const url = "https://app.invalid/api/billing/transfers";
const get = async ()=> (await GET(new NextRequest(url))).json();
const send = async (action, expected, args={})=>{
  const res = await POST(new NextRequest(url,{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({action,...args})}));
  assert.equal(res.status,expected,action+" "+await res.text());
};
(async()=>{
  const {config} = await get();
  assert.deepEqual(Object.keys(config),["amount"]);
  const {amount} = config;
  await send("request",409,{amount:amount+1});
  card = true;
  await send("request",409,{amount});
  card = false;
  await send("request",200,{amount});
  await send("request",409,{amount});
  assert.equal((await get()).config.iban,iban);
  const id = rows[0].id;
  account = randomUUID();
  assert.equal((await get()).rows.length,0);
  await send("withdraw",409,{id});
  await send("report",409,{id});
  account = payer;
  await send("withdraw",200,{id});
  await send("withdraw",409,{id});
  const closed = await get();
  assert.equal(closed.rows[0].status,"withdrawn");
  assert.ok(!("reviewed_by" in closed.rows[0]));
  assert.equal(closed.config.iban,undefined);
  await send("request",200,{amount});
  const next = {id:rows[0].id};
  process.env.TRANSFER_IBAN = "";
  await send("report",200,next);
  await send("withdraw",409,next);
  await send("report",409,next);
  await send("approve",403,next);
  assert.equal((await get()).rows[0].status,"reported");
  assert.equal((await get()).configured,false);
  console.log("Transfer route OK: price, card, duplicate, ownership, cancellation, notification and approval guards.");
})().catch(e=>{console.error(e);process.exitCode=1;});

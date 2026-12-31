import {test} from "node:test";
import assert from "node:assert/strict";
import {summarizeBackups,evidenceIssue} from "../lib/backup-health";

const now = Date.parse("2026-12-31T12:00:00Z");
const db = {kind:"db" as const, status:"success" as const, finished_at:"2026-12-31T11:00:00Z", size_bytes:340000,detail:null};

test("A fresh successful job cannot hide a later failure or an empty encrypted backup",()=>{
  const later={...db,finished_at:"2026-12-31T11:30:00Z"};
  for (const bytes of [null,0,210]) {
    const [state] = summarizeBackups([db,{...later,size_bytes:bytes}],now);
    assert.equal(state.state,"unverified");
    assert.equal(state.lastSuccessAt,db.finished_at);
  }
  assert.equal(summarizeBackups([db,{...later,status:"failed"}],now)[0].state,"failed");
});

test("Archive freshness and recovery evidence are separate",()=>{
  assert.deepEqual(summarizeBackups([db],now).map(x=>x.state),["current","missing","missing"]);
  assert.equal(summarizeBackups([db],now+31*3600000)[0].state,"stale");
  const trial={...db,kind:"restore_test" as const, size_bytes:null};
  assert.ok(evidenceIssue(trial));
  assert.ok(evidenceIssue({...trial,detail:"qr_codes satır sayısı: 0"}));
  assert.equal(evidenceIssue({...trial,detail:"qr_codes satır sayısı: 85"}),null);
});

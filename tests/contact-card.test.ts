import { test } from "node:test";
import assert from "node:assert/strict";
import { contactCardSchema } from "../lib/schemas/contact-card";
import { generateVCF, profileUrl } from "../lib/contact-card";

test("A contact keeps Turkish characters, escapes field separators and folds UTF-8 safely", () => {
  const vcf = generateVCF({
    firstName: "İrem", lastName: "Işık", company: "Ada; Kahve, Çay",
    address: "İstiklal\nNo: 8", bio: "Çiğdem ".repeat(25), website: "ornek.com",
  });
  assert.ok(vcf.includes("FN:İrem Işık\r\nN:Işık;İrem;;;"));
  assert.ok(vcf.includes("ORG:Ada\\; Kahve\\, Çay"));
  assert.ok(vcf.includes("ADR;TYPE=WORK:;;İstiklal\\nNo: 8;;;;"));
  assert.ok(vcf.includes("URL:https://ornek.com"));
  assert.ok(vcf.split("\r\n").every(s=>Buffer.byteLength(s)<=75));
  assert.ok(vcf.replace(/\r\n /g,"").includes("Çiğdem ".repeat(25).trim()));
});

test("Profiles normalize phone numbers and handles and preserve complete URLs", () => {
  assert.equal(profileUrl("whatsapp","https://wa.me/","+90 (555) 111"),"https://wa.me/90555111");
  assert.equal(profileUrl("instagram","https://instagram.com/","@ada"),"https://instagram.com/ada");
  assert.equal(profileUrl("linkedin","https://linkedin.com/in/","https://linkedin.com/company/ada"),"https://linkedin.com/company/ada");
});

test("Publishing needs a name and valid data for all contact fields", () => {
  assert.equal(contactCardSchema.safeParse({firstName:"   ", lastName:""}).success,false);
  assert.equal(contactCardSchema.safeParse({firstName:"Ege", website:"örnek.com", websites:[], blocks:[]}).success,true);
  assert.equal(contactCardSchema.safeParse({firstName:"Ege", phone:42}).success,false);
  assert.equal(contactCardSchema.safeParse({firstName:"Ege", blocks:[{type:"button",label:{}}]}).success,false);
});

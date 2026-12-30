import type { VCardData } from "@/app/card/[slug]/VCardPageClient";
import { webAddress } from "./instant-code";

const escapeField = (s = "") => s.trim().replace(/([\\;,])/g, "\\$1").replace(/\r\n?|\n/g, "\\n");

export function profileUrl(key: string, prefix: string, value: string) {
  const input = value.trim();
  if (/^https?:\/\//i.test(input)) return webAddress(input);
  const handle = key === "whatsapp" ? input.replace(/\D/g, "") : input.replace(/^@/, "");
  return handle ? prefix + handle : "";
}

function fold(line: string) {
  const encoder = new TextEncoder();
  let size = 0, result = "";
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      result += "\r\n ";
      size = 1;
    }
    result += char;
    size += bytes;
  }
  return result;
}

export function generateVCF(d: VCardData) {
  const lines = ["BEGIN:VCARD", "VERSION:3.0",
    "FN:" + [d.firstName, d.lastName].map(escapeField).filter(Boolean).join(" "),
    "N:" + escapeField(d.lastName) + ";" + escapeField(d.firstName) + ";;;"];
  function add(key: string, value?: string) {
    if (value?.trim()) lines.push(key + ":" + escapeField(value));
  }
  add("TITLE", d.title);
  if (d.company) lines.push("ORG:" + escapeField(d.company) + (d.department ? ";" + escapeField(d.department) : ""));
  add("TEL;TYPE=CELL", d.phone);
  add("TEL;TYPE=WORK", d.phone2);
  add("EMAIL;TYPE=WORK", d.email);
  add("EMAIL;TYPE=HOME", d.email2);
  if (d.website) add("URL", webAddress(d.website));
  if (d.linkedin) add("URL;TYPE=linkedin", profileUrl("linkedin", "https://linkedin.com/in/", d.linkedin));
  if (d.instagram) add("URL;TYPE=instagram", profileUrl("instagram", "https://instagram.com/", d.instagram));
  if (d.whatsapp) add("URL;TYPE=whatsapp", profileUrl("whatsapp", "https://wa.me/", d.whatsapp));
  if (d.address || d.city || d.country) {
    lines.push("ADR;TYPE=WORK:;;" + escapeField(d.address) + ";" + escapeField(d.city) + ";;;" + escapeField(d.country));
  }
  add("NOTE", d.bio);
  return [...lines, "END:VCARD"].map(fold).join("\r\n") + "\r\n";
}

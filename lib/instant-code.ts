import QRCode from "qrcode";

export function webAddress(input: string) {
  const raw = input.trim();
  if (
    !raw ||
    /[\s\\]/.test(raw) ||
    (/^[a-z][\w+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw) && !/^[^/:]+:\d+(?:\/|$)/.test(raw))
  )
    return "";
  const value = /^https?:\/\//i.test(raw) ? raw : "https://" + raw;
  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password || !parsed.hostname.includes(".") || parsed.hostname.endsWith("."))
      return "";
    return value;
  } catch {
    return "";
  }
}

export function wifiCode(network: string, password: string) {
  const escape = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
  if (!network.trim()) return "";
  return (
    "WIFI:T:" + (password ? "WPA" : "nopass") + ";S:" + escape(network) + ";P:" + escape(password) + ";;"
  );
}

export function createCode(value: string, color: string, round: boolean) {
  if (!value || !/^#[0-9a-f]{6}$/i.test(color) || new TextEncoder().encode(value).length > 2000) return null;
  let modules;
  try {
    modules = QRCode.create(value, { errorCorrectionLevel: "M" }).modules;
  } catch {
    return null;
  }
  const size = modules.size;
  const dim = size + 8;
  let path = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!modules.get(y, x)) continue;
      path +=
        round && !modules.isReserved(y, x)
          ? `M${x + 4.33} ${y + 4}h.34q.33 0 .33 .33v.34q0 .33 -.33 .33h-.34q-.33 0 -.33 -.33v-.34q0 -.33 .33 -.33z`
          : `M${x + 4} ${y + 4}h1v1h-1z`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 ${dim} ${dim}"><path fill="white" d="M0 0h${dim}v${dim}H0z"/><path fill="${color}" d="${path}"/></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

export async function downloadCode(src: string, extension: "png" | "svg", name = "qr-publish") {
  const link = document.createElement("a");
  link.download = name + "." + extension;
  if (extension === "svg") link.href = src;
  else {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.drawImage(image, 0, 0, 1024, 1024);
    link.href = canvas.toDataURL("image/png");
  }
  link.click();
}

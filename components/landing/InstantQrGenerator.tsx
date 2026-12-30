"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Check, Download, Link2, Maximize2, ScanLine, Type, Wifi, X } from "lucide-react";
import { createCode, downloadCode, webAddress, wifiCode } from "@/lib/instant-code";

const inks = [
  ["#191b19", "Siyah", "Black"],
  ["#194f3d", "Orman", "Forest"],
  ["#274ed5", "Mavi", "Blue"],
  ["#753fbe", "Mor", "Purple"],
  ["#b33342", "Bordo", "Burgundy"],
  ["#ab501a", "Bakır", "Copper"],
];

export default function InstantQrGenerator({ en = false }: { en?: boolean }) {
  const [mode, setMode] = useState<"url" | "text" | "wifi">("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [network, setNetwork] = useState("");
  const [password, setPassword] = useState("");
  const [color, setColor] = useState(inks[0][0]);
  const [round, setRound] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const data =
    mode === "url"
      ? webAddress(url)
      : mode === "text"
        ? text.trim()
          ? text
          : ""
        : wifiCode(network, password);
  const empty = mode === "url" ? !url : mode === "text" ? !text : !network;
  const src = useMemo(
    () => createCode(empty ? "https://qrpublish.com" : data, color, round),
    [empty, data, color, round],
  );
  const invalid = !empty && !src;
  const caption = empty
    ? "qrpublish.com"
    : mode === "url" && data
      ? new URL(data).hostname
      : mode === "wifi"
        ? network
        : en
          ? "Text"
          : "Metin";
  const error =
    !data && mode === "url"
      ? en
        ? "Enter a valid website address."
        : "Geçerli bir web adresi gir."
      : en
        ? "Check the content or shorten it."
        : "İçeriği kontrol et veya kısalt.";
  const tabs = [
    ["url", Link2, en ? "Link" : "Bağlantı"],
    ["text", Type, en ? "Text" : "Metin"],
    ["wifi", Wifi, "Wi-Fi"],
  ] as const;
  const download = async (format: "png" | "svg") => {
    if (!src || empty) return;
    setFailed(false);
    try {
      await downloadCode(src, format);
    } catch {
      setFailed(true);
    }
  };
  const code = src && (
    <Image
      unoptimized
      loading="eager"
      src={src}
      alt={en ? "QR preview" : "QR önizlemesi"}
      width={280}
      height={280}
    />
  );
  return (
    <section className="pub-generator">
      <div className="pub-controls">
        <h1>
          {en ? "Create a QR code" : "QR kod oluştur"}
          <span>.</span>
        </h1>
        <p className="pub-intro">
          {en
            ? "Create a free static code. No account required."
            : "Ücretsiz statik QR kodunu üyelik olmadan indir."}
        </p>
        <div className="pub-tabs" role="group" aria-label={en ? "Content" : "İçerik türü"}>
          {tabs.map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => {
                setMode(id);
                setFailed(false);
              }}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </div>
        <div className="pub-fields">
          {mode === "url" ? (
            <label>
              {en ? "Website address" : "Web adresi"}
              <input
                autoComplete="off"
                inputMode="url"
                placeholder={en ? "https://example.com" : "https://ornek.com"}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                aria-invalid={invalid}
              />
            </label>
          ) : mode === "text" ? (
            <label>
              {en ? "Your text" : "Metin"}
              <textarea
                rows={3}
                placeholder={en ? "Write a message" : "Mesajını yaz"}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
          ) : (
            <div className="pub-pair">
              <label>
                {en ? "Network name" : "Ağ adı"}
                <input
                  autoComplete="off"
                  value={network}
                  onChange={(e) => setNetwork(e.target.value)}
                  placeholder="Wi-Fi"
                />
              </label>
              <label>
                {en ? "WPA password" : "WPA şifresi"}
                <input
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={en ? "Open if blank" : "Boşsa açık ağ"}
                />
              </label>
            </div>
          )}
          {invalid && (
            <p role="alert" className="pub-error">
              {error}
            </p>
          )}
        </div>
        <div className="pub-design">
          <fieldset>
            <legend>{en ? "Color" : "QR rengi"}</legend>
            <div className="pub-inks">
              {inks.map(([ink, tr, eng]) => (
                <button
                  key={ink}
                  type="button"
                  style={{ background: ink }}
                  aria-pressed={ink === color}
                  aria-label={en ? eng : tr}
                  onClick={() => setColor(ink)}
                >
                  {color === ink && <Check size={16} strokeWidth={3} />}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{en ? "Pattern" : "Desen"}</legend>
            <div className="pub-shapes">
              {[false, true].map((dot) => (
                <button
                  key={String(dot)}
                  type="button"
                  aria-label={dot ? (en ? "Dots" : "Noktalı") : en ? "Squares" : "Kare"}
                  aria-pressed={dot === round}
                  onClick={() => setRound(dot)}
                >
                  <svg width="19" height="19" viewBox="0 0 19 19" aria-hidden>
                    {Array.from({ length: 9 }, (_, i) => (
                      <rect
                        key={i}
                        x={7 * (i % 3)}
                        y={7 * Math.floor(i / 3)}
                        width="5"
                        height="5"
                        fill="currentColor"
                        rx={dot ? 2.5 : 0.5}
                      />
                    ))}
                  </svg>
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="pub-download">
          <button className="pub-btn ink" disabled={!data || !src} onClick={() => download("png")}>
            <Download size={19} />
            {en ? "Download PNG" : "PNG indir"}
          </button>
          <button className="pub-btn" disabled={!data || !src} onClick={() => download("svg")}>
            <Download size={18} />
            {en ? "Download SVG" : "SVG indir"}
          </button>
        </div>
        {failed && (
          <p role="alert" className="pub-error">
            {en ? "Download failed. Try again." : "İndirme başarısız. Tekrar dene."}
          </p>
        )}
        {mode === "url" ? (
          <Link className="pub-dynamic" href="/dashboard/qrcodes/new?draft=link" onClick={() => {
            try {
              if (data) sessionStorage.setItem("qrpublish.link", JSON.stringify({ url:data, color, round, time:Date.now() }));
              else sessionStorage.removeItem("qrpublish.link");
            } catch { /* The editor still opens with a blank form. */ }
          }}>
            {en
              ? "Save in a folder or create a dynamic QR"
              : "Klasöre kaydet veya dinamik QR oluştur"}{" "}
            <ArrowUpRight size={15} />
          </Link>
        ) : (
          <p className="pub-dynamic">
            {en ? "Your content stays on this device." : "İçerik yalnızca bu cihazda işlenir."}
          </p>
        )}
      </div>
      <div className="pub-stage">
        <div className="pub-wave" aria-hidden />
        <div className="pub-stage-label">
          <ScanLine size={18} />
          {empty ? (en ? "Example QR" : "Örnek QR") : en ? "Preview" : "Önizleme"}
        </div>
        <button
          type="button"
          disabled={!src}
          aria-label={en ? "Enlarge" : "Önizlemeyi büyüt"}
          onClick={() => dialog.current?.showModal()}
          className="pub-enlarge"
        >
          <Maximize2 size={18} />
        </button>
        <div className="pub-ticket">
          <div className="pub-paper">{code || <ScanLine size={62} />}</div>
          <div className="pub-stub">
            <span>{src ? caption : "—"}</span>
            <ArrowUpRight size={20} />
          </div>
        </div>
        <div className="pub-size">1024 × 1024 px</div>
        <dialog
          className="pub-dialog"
          ref={dialog}
          aria-label={en ? "QR preview" : "QR önizlemesi"}
          onClick={(e) => {
            if (e.target === dialog.current) dialog.current?.close();
          }}
        >
          <button onClick={() => dialog.current?.close()} aria-label={en ? "Close" : "Kapat"}>
            <X />
          </button>
          {code}
        </dialog>
      </div>
    </section>
  );
}

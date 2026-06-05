import QRCode from "qrcode";
import { useEffect, useState } from "react";

interface QrCodeImageProps {
  value: string;
  alt: string;
  size?: number;
  className?: string;
}

/** Render a QR PNG client-side (works even when Python qrcode is unavailable). */
export function QrCodeImage({ value, alt, size = 224, className }: QrCodeImageProps) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    const text = value.trim();
    if (!text) {
      setSrc(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(text, {
      width: size,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#000000", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (!src) return null;

  return <img src={src} alt={alt} width={size} height={size} className={className} />;
}

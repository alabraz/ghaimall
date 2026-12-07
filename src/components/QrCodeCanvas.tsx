import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

export const QrCodeCanvas: React.FC<{
  value: string;
  size?: number;
  className?: string;
}> = ({ value, size = 140, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current || !value) return;
    QRCode.toCanvas(canvasRef.current, value, {
      width: size,
      margin: 1,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    }).catch((err) => console.error('QR render failed:', err));
  }, [value, size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      aria-label={`QR Code for ${value}`}
      className={`rounded-lg border border-slate-200 bg-white p-1 ${className}`}
    />
  );
};

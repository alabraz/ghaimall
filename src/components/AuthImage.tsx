import React, { useEffect, useState } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import { getActiveBearerToken } from '../lib/apiClient.ts';

interface AuthImageProps {
  photoId: string;
  alt: string;
  className?: string;
  onClick?: () => void;
}

export const AuthImage: React.FC<AuthImageProps> = ({
  photoId,
  alt,
  className = '',
  onClick,
}) => {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [autoDeleted, setAutoDeleted] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    async function load() {
      setLoading(true);
      setError(false);
      setAutoDeleted(false);
      try {
        const token = await getActiveBearerToken();
        if (!token) throw new Error('UNAUTHENTICATED');
        const res = await fetch(`/api/admin/orders/photos/${encodeURIComponent(photoId)}/file`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 410) {
          if (active) setAutoDeleted(true);
          return;
        }
        if (!res.ok) throw new Error('IMAGE_FETCH_FAILED');
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (active) setSrc(objectUrl);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoId]);

  if (loading) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 text-slate-400 ${className}`}>
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (autoDeleted) {
    return (
      <div className={`flex flex-col items-center justify-center gap-1 bg-slate-100 px-2 text-center text-slate-500 ${className}`}>
        <ImageOff className="h-5 w-5" />
        <span className="text-[11px] font-medium">حُذفت تلقائياً بعد التسليم (48 ساعة)</span>
      </div>
    );
  }

  if (error || !src) {
    return (
      <div className={`flex flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400 ${className}`}>
        <ImageOff className="h-5 w-5" />
        <span className="text-[11px]">تعذر عرض الصورة</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onClick={onClick}
      className={`${className} ${onClick ? 'cursor-zoom-in' : ''}`}
    />
  );
};

import React, { useState } from 'react';
import { useSiteSettings } from '../lib/siteSettingsContext.tsx';
import { useI18n } from '../lib/i18n.tsx';

export const BrandMark: React.FC<{ compact?: boolean; size?: 'sm' | 'md' | 'lg' }> = ({
  compact = false,
  size = 'md',
}) => {
  const { siteConfig } = useSiteSettings();
  const { locale } = useI18n();
  const [imgError, setImgError] = useState(false);

  const logoSrc =
    siteConfig.logoUrl ||
    '/assets/aistudio/WhatsApp_Image_2026-12-07_at_3.25.30_AM_44534b72.jpeg';

  const imgSizeClass =
    size === 'sm' ? 'h-8 w-10' : size === 'lg' ? 'h-11 w-14' : 'h-9 w-12';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      {!imgError ? (
        <img
          src={logoSrc}
          alt={locale === 'ar' ? siteConfig.brandNameAr : siteConfig.brandNameEn}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${imgSizeClass} rounded-lg object-cover border border-slate-200/80 bg-white`}
        />
      ) : (
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
          غ
        </span>
      )}
      {!compact && (
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          {locale === 'ar' ? siteConfig.brandNameAr : siteConfig.brandNameEn}
        </span>
      )}
    </span>
  );
};

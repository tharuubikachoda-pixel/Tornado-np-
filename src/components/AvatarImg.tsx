import { useState } from 'react';
import { Shield, User as UserIcon } from 'lucide-react';

interface AvatarImgProps {
  src?: string;
  alt: string;
  className?: string;
  sizeClass?: string;
}

export function AvatarImg({ src, alt, className = '', sizeClass = 'w-10 h-10' }: AvatarImgProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} rounded-xl bg-[#0B1220] border border-blue-500/20 flex items-center justify-center text-blue-300 shrink-0 ${className}`}
        aria-label={alt}
      >
        <UserIcon className="w-1/2 h-1/2" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-xl object-cover border border-blue-500/20 shrink-0 ${className}`}
    />
  );
}

interface BannerImgProps {
  src?: string;
  alt: string;
  className?: string;
  eager?: boolean;
}

export function BannerImg({ src, alt, className = '', eager = false }: BannerImgProps) {
  const [failed, setFailed] = useState(false);
  const hasExplicitSize = /\b(w-|h-)/.test(className);
  const sizeDefault = hasExplicitSize ? '' : 'w-full h-full';

  if (!src || failed) {
    return (
      <div
        className={`${sizeDefault} bg-gradient-to-br from-[#070B14] via-[#0B1220] to-[#132240] flex items-center justify-center ${className}`}
        aria-label={alt}
      >
        <Shield className="w-8 h-8 text-blue-400/60" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeDefault} object-cover ${className}`}
    />
  );
}

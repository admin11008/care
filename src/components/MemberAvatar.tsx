import React, { useState } from 'react';
import type { MemberPhoto } from '../types/care';
import { getMemberPhotoDisplayUrl } from '../services/googleDriveService';

interface MemberAvatarProps {
  name: string;
  photo?: MemberPhoto;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLS: Record<NonNullable<MemberAvatarProps['size']>, { box: string; text: string; px: 128 | 256 }> = {
  xs: { box: 'w-6 h-6 rounded-lg', text: 'text-[9px]', px: 128 },
  sm: { box: 'w-8 h-8 rounded-xl', text: 'text-[10px]', px: 128 },
  md: { box: 'w-10 h-10 rounded-2xl', text: 'text-xs', px: 128 },
  lg: { box: 'w-12 h-12 rounded-2xl', text: 'text-sm', px: 256 },
};

const PALETTE = [
  'from-pink-500 to-rose-400',
  'from-violet-500 to-purple-400',
  'from-sky-500 to-blue-400',
  'from-emerald-500 to-teal-400',
  'from-amber-500 to-orange-400',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase() || '?';
}

function getColorIdx(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return Math.abs(h) % PALETTE.length;
}

export const MemberAvatar: React.FC<MemberAvatarProps> = React.memo(
  ({ name, photo, size = 'sm', className = '' }) => {
    const [failed, setFailed] = useState(false);
    const meta = SIZE_CLS[size];
    const src = !failed ? getMemberPhotoDisplayUrl(photo, meta.px) : null;

    if (src) {
      return (
        <img
          src={src}
          alt={name}
          loading="lazy"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`${meta.box} object-cover border border-amber-400/80 shadow-sm shrink-0 bg-purple-50 select-none pointer-events-none ${className}`}
        />
      );
    }

    return (
      <span
        className={`${meta.box} bg-gradient-to-br ${PALETTE[getColorIdx(name)]} text-white font-extrabold ${meta.text} inline-flex items-center justify-center shrink-0 shadow-sm ${className}`}
      >
        {getInitials(name)}
      </span>
    );
  }
);
MemberAvatar.displayName = 'MemberAvatar';

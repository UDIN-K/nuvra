import React, { useEffect, useState } from 'react';
import { getUserInitials } from '../services/cpanelSyncClient';
import { isSafeAvatarUrl } from '../utils/avatarImage';

interface UserAvatarProps {
  name: string;
  avatarColor?: string;
  avatarUrl?: string;
  sizeClassName?: string;
  textClassName?: string;
  roundedClassName?: string;
  className?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  avatarColor = '#059669',
  avatarUrl,
  sizeClassName = 'h-8 w-8',
  textClassName = 'text-xs',
  roundedClassName = 'rounded-lg',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const canRenderImage = Boolean(avatarUrl && isSafeAvatarUrl(avatarUrl) && !imgError);

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden font-semibold text-white select-none ${sizeClassName} ${roundedClassName} ${className}`}
      style={{ backgroundColor: avatarColor }}
      aria-hidden="true"
    >
      {canRenderImage ? (
        <img
          src={avatarUrl}
          alt={name ? `Foto profil ${name}` : 'Foto profil'}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className={textClassName}>{getUserInitials(name)}</span>
      )}
    </span>
  );
};

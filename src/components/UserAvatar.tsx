import { getInitials, sanitizePhotoUrl } from '../utils/avatar';

interface UserAvatarProps {
  name: string;
  photoURL?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  online?: boolean;
  showStatusDot?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-lg',
};

const DOT_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-2 h-2 right-0 bottom-0',
  sm: 'w-2.5 h-2.5 right-0 bottom-0',
  md: 'w-3 h-3 right-0 bottom-0',
  lg: 'w-3.5 h-3.5 right-0.5 bottom-0.5',
};

export function UserAvatar({
  name,
  photoURL,
  size = 'sm',
  online = false,
  showStatusDot = false,
}: UserAvatarProps) {
  const safeUrl = sanitizePhotoUrl(photoURL || '');
  const initials = getInitials(name);

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${SIZE_CLASSES[size]}`}>
      {safeUrl ? (
        <img
          src={safeUrl}
          alt={name || 'User'}
          referrerPolicy="no-referrer"
          className="w-full h-full rounded-full object-cover border border-slate-200 bg-slate-100"
        />
      ) : (
        <div className="w-full h-full rounded-full bg-slate-900 text-white font-semibold flex items-center justify-center border border-slate-200 select-none">
          {initials}
        </div>
      )}

      {showStatusDot && (
        <span
          aria-label={online ? 'Online' : 'Offline'}
          className={`absolute rounded-full ring-2 ring-white ${DOT_CLASSES[size]} ${
            online ? 'bg-emerald-500' : 'bg-slate-300'
          }`}
        />
      )}
    </div>
  );
}

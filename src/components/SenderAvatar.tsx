import { useState } from 'react';
import { cn } from '../lib/classes';
import { initials } from '../lib/format';
import { useStore } from '../lib/store';

const avatarColors = [
  'bg-avatar-blue-soft text-avatar-blue',
  'bg-avatar-sand-soft text-avatar-sand',
  'bg-avatar-slate-soft text-avatar-slate',
  'bg-avatar-violet-soft text-avatar-violet',
];

export function SenderAvatar({
  name,
  email,
  className,
  photoUrl,
}: {
  name: string;
  email: string;
  className?: string;
  photoUrl?: string;
}) {
  const { senderPhotos, data } = useStore();
  const [failedUrl, setFailedUrl] = useState<string>();
  const address = email.trim().toLowerCase();
  const url = Object.hasOwn(senderPhotos, address) ? senderPhotos[address] : undefined;
  const brand =
    address.endsWith('@github.com') || (data?.account.demo && address === 'github@example.com')
      ? '/icons/github.png'
      : data?.account.demo && address === 'designacademy@example.com'
        ? '/icons/design-academy.png'
        : undefined;
  const photo = photoUrl || url || brand;
  const color =
    Array.from(address || name).reduce((total, letter) => total + letter.charCodeAt(0), 0) %
    avatarColors.length;
  return (
    <span
      className={cn(
        'sender-avatar relative inline-grid size-[30px] flex-none place-items-center overflow-hidden rounded-full text-[10px] font-semibold',
        avatarColors[color],
        className,
      )}
      aria-hidden="true"
    >
      {initials(name || email) || '?'}
      {photo && photo !== failedUrl && (
        <img
          alt=""
          className="absolute inset-0 size-full bg-inherit object-cover"
          src={photo}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(photo)}
        />
      )}
    </span>
  );
}

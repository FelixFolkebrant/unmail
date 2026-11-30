import { useState } from 'react';
import { initials } from '../lib/format';
import { useStore } from '../lib/store';

export function SenderAvatar({
  name,
  email,
  className = '',
}: {
  name: string;
  email: string;
  className?: string;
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
  const photo = url || brand;
  const color = Array.from(address || name).reduce((total, letter) => total + letter.charCodeAt(0), 0) % 4;
  return (
    <span className={`sender-avatar avatar-${color} ${className}`} aria-hidden="true">
      {initials(name || email) || '?'}
      {photo && photo !== failedUrl && (
        <img
          alt=""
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

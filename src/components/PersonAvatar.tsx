import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { getPersonPhoto, savePersonPhoto } from '../lib/indexedDbMedia';

interface PersonAvatarProps {
  birthdayId: string;
  fullName: string;
  hasLocalPhoto: boolean;
  photoVersion?: number;
  sizeClass?: string;
  textSizeClass?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const PersonAvatar: React.FC<PersonAvatarProps> = ({
  birthdayId,
  fullName,
  hasLocalPhoto,
  photoVersion = 0,
  sizeClass = 'w-14 h-14',
  textSizeClass = 'text-base',
}) => {
  const [photoSrc, setPhotoSrc] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let currentUrl: string | null = null;
    setImgFailed(false);

    if (!hasLocalPhoto) {
      setPhotoSrc(null);
      return;
    }

    getPersonPhoto(birthdayId)
      .then(async (record) => {
        if (!active) return;
        if (record?.blob) {
          currentUrl = URL.createObjectURL(record.blob);
          setPhotoSrc(currentUrl);
          return;
        }

        // Fallback: if local IndexedDB was cleared or user logged into another device,
        // restore the synced cloud preview from Firestore photo_previews/{birthdayId}.
        const currentUid = auth.currentUser?.uid;
        if (!currentUid) {
          setPhotoSrc(null);
          return;
        }
        try {
          const snap = await getDoc(doc(db, 'photo_previews', birthdayId));
          if (!active) return;
          const dataUrl = snap.exists() ? snap.data()?.photoDataUrl : null;
          if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
            setPhotoSrc(dataUrl);
            // Cache preview locally for fast display while online
            try {
              const res = await fetch(dataUrl);
              const blob = await res.blob();
              await savePersonPhoto({
                birthdayId,
                ownerId: currentUid,
                mimeType: blob.type || 'image/jpeg',
                fileName: `${birthdayId}.jpg`,
                blob,
                updatedAt: Date.now(),
              });
            } catch {
              // ignore cache hydration failure
            }
          } else {
            setPhotoSrc(null);
          }
        } catch {
          if (active) setPhotoSrc(null);
        }
      })
      .catch(() => {
        if (active) setPhotoSrc(null);
      });

    return () => {
      active = false;
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
      }
    };
  }, [birthdayId, hasLocalPhoto, photoVersion]);

  if (photoSrc && !imgFailed) {
    return (
      <img
        src={photoSrc}
        alt={fullName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-2xl object-cover border border-violet-200/70 dark:border-violet-800/70 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-2xl bg-gradient-to-br from-violet-600 via-purple-600 to-pink-500 text-white font-semibold ${textSizeClass} flex items-center justify-center shrink-0 shadow-sm`}
      aria-label={fullName}
    >
      {getInitials(fullName)}
    </div>
  );
};

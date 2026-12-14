/**
 * Compresses an uploaded image File into a compact JPEG data URL (<= 75 KB)
 * so photo thumbnails can be audited and restored across sessions on Firestore's free Spark plan
 * while the full-resolution image stays in local IndexedDB.
 */
export async function createCompressedPhotoThumbnail(file: File): Promise<string | null> {
  return compressImageToDataUrl(file, { maxDim: 160, maxChars: 75000, preferPng: false });
}

export async function compressImageToDataUrl(
  file: File,
  options: { maxDim: number; maxChars: number; preferPng?: boolean }
): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const attemptEncode = (limitDim: number): string | null => {
        let width = img.naturalWidth || limitDim;
        let height = img.naturalHeight || limitDim;

        if (width > height && width > limitDim) {
          height = Math.max(1, Math.round((height * limitDim) / width));
          width = limitDim;
        } else if (height >= width && height > limitDim) {
          width = Math.max(1, Math.round((width * limitDim) / height));
          height = limitDim;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        ctx.drawImage(img, 0, 0, width, height);

        if (options.preferPng && file.type === 'image/png') {
          const pngUrl = canvas.toDataURL('image/png');
          if (pngUrl.length <= options.maxChars) {
            return pngUrl;
          }
          for (const q of [0.88, 0.72, 0.55]) {
            const webpUrl = canvas.toDataURL('image/webp', q);
            if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= options.maxChars) {
              return webpUrl;
            }
          }
        }

        for (const quality of [0.85, 0.7, 0.55, 0.4, 0.28]) {
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          if (dataUrl.length <= options.maxChars) {
            return dataUrl;
          }
        }
        return null;
      };

      const pass1 = attemptEncode(options.maxDim);
      if (pass1) {
        resolve(pass1);
        return;
      }
      const pass2 = attemptEncode(Math.max(96, Math.round(options.maxDim * 0.65)));
      resolve(pass2);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };

    img.src = objectUrl;
  });
}

import { BLUEPRINT_LIMITS } from '../types';

export function sanitizePhotoUrl(raw: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (clean.length > BLUEPRINT_LIMITS.photoURLMax) return '';
  if (clean.startsWith('https://')) return clean;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(clean)) {
    return clean;
  }
  return '';
}

export function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      reject(new Error('Please select a JPG, PNG, or WebP image file.'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Image file is too large (max 10 MB).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas is unavailable in this browser.'));
          return;
        }

        // Center-crop square avatar
        const minSide = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - minSide) / 2);
        const sy = Math.max(0, (img.height - minSide) / 2);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > BLUEPRINT_LIMITS.photoURLMax) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.6);
        }
        if (dataUrl.length > BLUEPRINT_LIMITS.photoURLMax) {
          reject(new Error('Compressed avatar still exceeds size limit. Choose a simpler image.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function sanitizeProofImageUrl(raw: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (clean.length > BLUEPRINT_LIMITS.proofImageMax) return '';
  if (clean.startsWith('https://')) return clean;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(clean)) {
    return clean;
  }
  return '';
}

export function compressProofImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      reject(new Error('Please upload a JPG, PNG, or WebP photo as delivery proof.'));
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      reject(new Error('Photo file is too large (max 15 MB).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read proof image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const trySizes = [760, 620, 480];
        const tryQualities = [0.78, 0.62, 0.48];
        for (const maxDim of trySizes) {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas is unavailable in this browser.'));
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          for (const q of tryQualities) {
            const dataUrl = canvas.toDataURL('image/jpeg', q);
            if (dataUrl.length <= BLUEPRINT_LIMITS.proofImageMax) {
              resolve(dataUrl);
              return;
            }
          }
        }
        reject(new Error('Compressed delivery proof photo exceeds size limit. Choose another photo.'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

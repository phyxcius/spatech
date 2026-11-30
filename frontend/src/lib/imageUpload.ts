/**
 * Utilidad segura de procesamiento de imágenes para catálogo de negocios.
 * Acepta archivos de imagen de cualquier tamaño (incluso fotos HD de 10-30 MB de celular)
 * y los optimiza en el navegador mediante Canvas antes de enviarlos al servidor.
 */

export function isSafePhotoUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    /^https?:\/\/\S+$/i.test(trimmed) ||
    /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  );
}

async function decodeImageElement(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width || 800,
        height: img.naturalHeight || img.height || 800,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('No se pudo decodificar la imagen seleccionada.'));
    };
    img.src = objUrl;
  });
}

export async function compressCatalogImageFile(file: File): Promise<string> {
  if (!file) {
    throw new Error('Selecciona un archivo de imagen.');
  }
  const mime = (file.type || '').toLowerCase();
  if (mime && !mime.startsWith('image/')) {
    throw new Error('El archivo debe ser una imagen (JPG, PNG, WEBP, HEIC o GIF).');
  }

  const decoded = await decodeImageElement(file);
  try {
    const maxEdge = 1080;
    const srcW = Math.max(1, decoded.width);
    const srcH = Math.max(1, decoded.height);
    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Tu navegador no permite procesar imágenes.');
    }

    // Fondo blanco limpio para PNGs con transparencia
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dstW, dstH);
    decoded.draw(ctx, dstW, dstH);

    // Ajustar calidad progresivamente si la foto sigue muy pesada
    const qualities = [0.84, 0.72, 0.58];
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= 900_000) {
        return dataUrl;
      }
    }

    // Último recurso: reducir dimensiones a 720px para imágenes ultra densas
    const smallScale = Math.min(1, 720 / Math.max(dstW, dstH));
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(dstW * smallScale));
    smallCanvas.height = Math.max(1, Math.round(dstH * smallScale));
    const smallCtx = smallCanvas.getContext('2d');
    if (smallCtx) {
      smallCtx.fillStyle = '#FFFFFF';
      smallCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
      smallCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
      return smallCanvas.toDataURL('image/jpeg', 0.72);
    }

    return canvas.toDataURL('image/jpeg', 0.6);
  } finally {
    decoded.cleanup();
  }
}

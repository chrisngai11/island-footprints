/**
 * 照片 EXIF 解析與壓縮模組
 * 先從原始照片讀取 GPS 座標與拍攝時間，再透過 Canvas 壓縮以節省本機與雲端空間。
 */

/**
 * 從上傳的圖片檔案提取 GPS 經緯度與拍攝日期
 * @param {File} file 原始圖片檔
 * @returns {Promise<{ lat: number | null, lng: number | null, takenDate: string | null }>}
 */
export async function extractPhotoMetadata(file) {
  const result = {
    lat: null,
    lng: null,
    takenDate: null,
  };

  if (!window.exifr || !file) {
    return result;
  }

  try {
    // 讀取 GPS 經緯度
    const gps = await window.exifr.gps(file);
    if (
      gps &&
      typeof gps.latitude === 'number' &&
      typeof gps.longitude === 'number' &&
      Number.isFinite(gps.latitude) &&
      Number.isFinite(gps.longitude)
    ) {
      result.lat = Number(gps.latitude.toFixed(6));
      result.lng = Number(gps.longitude.toFixed(6));
    }
  } catch (err) {
    console.warn('無法解析照片 GPS 資訊：', err);
  }

  try {
    // 讀取拍攝日期
    const meta = await window.exifr.parse(file, ['DateTimeOriginal', 'CreateDate']);
    const rawDate = meta?.DateTimeOriginal || meta?.CreateDate;
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      const y = rawDate.getFullYear();
      const m = String(rawDate.getMonth() + 1).padStart(2, '0');
      const d = String(rawDate.getDate()).padStart(2, '0');
      result.takenDate = `${y}-${m}-${d}`;
    }
  } catch (err) {
    console.warn('無法解析照片拍攝日期：', err);
  }

  return result;
}

/**
 * 將圖片壓縮為適合儲存的 JPEG DataURL
 * @param {File} file 原始圖片檔
 * @param {number} maxDimension 最長邊上限（像素）
 * @param {number} quality JPEG 壓縮品質（0~1）
 * @returns {Promise<string>}
 */
export function compressImageToDataUrl(file, maxDimension = 1400, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式不支援或檔案已損毀'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

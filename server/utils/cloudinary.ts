import { v2 as cloudinary } from 'cloudinary';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const hasCloudinaryConfig = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
);

if (hasCloudinaryConfig) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

export const uploadsDir = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

export async function storeUploadedPuzzleImage(file: Express.Multer.File): Promise<{
  imageUrl: string;
  imagePublicId: string;
  storageProvider: 'cloudinary' | 'local';
}> {
  if (hasCloudinaryConfig) {
    try {
      const result = await new Promise<{ secure_url: string; public_id: string }>((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
            folder: 'puzzle-arena/puzzles',
            resource_type: 'image',
            transformation: [
              { width: 1024, height: 1024, crop: 'limit', quality: 'auto', fetch_format: 'auto' },
            ],
          },
          (error, res) => {
            if (error || !res) {
              return reject(error || new Error('Cloudinary upload failed'));
            }
            resolve({ secure_url: res.secure_url, public_id: res.public_id });
          }
        );
        uploadStream.end(file.buffer);
      });

      return {
        imageUrl: result.secure_url,
        imagePublicId: result.public_id,
        storageProvider: 'cloudinary',
      };
    } catch (err) {
      console.warn('[Upload] Cloudinary upload failed, falling back to local storage:', (err as Error).message);
    }
  }

  const ext = path.extname(file.originalname).toLowerCase() || '.png';
  const filename = `puzzle-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  const fullPath = path.join(uploadsDir, filename);
  await fs.promises.writeFile(fullPath, file.buffer);

  return {
    imageUrl: `/uploads/${filename}`,
    imagePublicId: filename,
    storageProvider: 'local',
  };
}

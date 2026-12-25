import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryResponse } from '../types/cloudinary';

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/**
 * Upload file to Cloudinary
 */
export const uploadFile = async (file: Express.Multer.File): Promise<CloudinaryResponse> => {
  try {
    const result = await cloudinary.uploader.upload(file.path, {
      resource_type: 'auto',
      folder: 'research-documents',
      use_filename: true,
      unique_filename: true,
      overwrite: false,
      transformation: [{ quality: 'auto' }, { fetch_format: 'auto' }],
    });

    return {
      public_id: result.public_id,
      secure_url: result.secure_url,
      url: result.url,
      format: result.format,
      resource_type: result.resource_type,
      bytes: result.bytes,
      width: result.width,
      height: result.height,
      created_at: result.created_at,
    };
  } catch (error) {
    console.error('Cloudinary upload error:', error);
    throw new Error('File upload failed', { cause: error });
  }
};

/**
 * Delete file from Cloudinary
 */
export const deleteFile = async (publicId: string, resourceType = 'image'): Promise<void> => {
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
  } catch (error) {
    console.error('Cloudinary delete error:', error);
    throw new Error('File deletion failed', { cause: error });
  }
};

/**
 * Get file info from Cloudinary
 */
export const getFileInfo = async (publicId: string) => {
  try {
    const result = await cloudinary.api.resource(publicId);
    return result;
  } catch (error) {
    console.error('Cloudinary get info error:', error);
    throw new Error('Failed to get file info', { cause: error });
  }
};

export default cloudinary;

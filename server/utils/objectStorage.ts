import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseAdmin, getSupabaseServerConfig } from './supabaseAdmin.ts';

export const MAX_MEDIA_BYTES = 4_500_000;
export const ALLOWED_MEDIA_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface SupabaseStorageStatus {
  provider: 'supabase' | 'local';
  isConfigured: boolean;
  orderBucket: string;
  catalogBucket: string;
}

export function getSupabaseStorageStatus(): SupabaseStorageStatus {
  const cfg = getSupabaseServerConfig();
  const orderBucket = (process.env.SUPABASE_ORDER_MEDIA_BUCKET || 'order-media').trim();
  const catalogBucket = (process.env.SUPABASE_CATALOG_MEDIA_BUCKET || 'catalog-media').trim();

  return {
    provider: cfg.isAdminConfigured ? 'supabase' : 'local',
    isConfigured: cfg.isAdminConfigured,
    orderBucket,
    catalogBucket,
  };
}

export interface MediaStorageAdapter {
  isStorageConfigured(): boolean;
  getBucketName(kind?: 'order' | 'catalog'): string | null;
  putObject(params: {
    objectKey: string;
    buffer: Buffer;
    mimeType: string;
    bucketKind?: 'order' | 'catalog';
  }): Promise<{
    provider: 'supabase' | 'local';
    bucketName: string | null;
    objectKey: string;
    sha256Hash: string;
    publicUrl?: string;
  }>;
  getObjectBuffer(params: {
    provider: 'supabase' | 'local';
    objectKey: string;
    bucketName?: string | null;
  }): Promise<{ buffer: Buffer; mimeType?: string } | null>;
  createSignedUrl(params: {
    objectKey: string;
    bucketName?: string | null;
    expiresInSeconds?: number;
  }): Promise<string | null>;
  deleteObject(params: {
    provider: 'supabase' | 'local';
    objectKey: string;
    bucketName?: string | null;
  }): Promise<void>;
}

const PRIVATE_ORDER_UPLOADS_DIR = path.resolve(process.cwd(), 'private_uploads', 'orders');
const PUBLIC_CATALOG_UPLOADS_DIR = path.resolve(process.cwd(), 'public', 'uploads', 'catalog');

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function resolveSafeLocalFile(objectKey: string, bucketKind: 'order' | 'catalog' = 'order'): string {
  const baseDir = bucketKind === 'catalog' ? PUBLIC_CATALOG_UPLOADS_DIR : PRIVATE_ORDER_UPLOADS_DIR;
  const normalized = objectKey
    .replace(/^\/+/, '')
    .replace(/^orders\//, '')
    .replace(/^catalog\//, '');
  const resolved = path.resolve(baseDir, normalized);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('UNSAFE_OBJECT_PATH');
  }
  return resolved;
}

export const defaultMediaStorageAdapter: MediaStorageAdapter = {
  isStorageConfigured() {
    return getSupabaseStorageStatus().isConfigured;
  },

  getBucketName(kind = 'order') {
    const st = getSupabaseStorageStatus();
    if (!st.isConfigured) return null;
    return kind === 'catalog' ? st.catalogBucket : st.orderBucket;
  },

  async putObject({ objectKey, buffer, mimeType, bucketKind = 'order' }) {
    if (!ALLOWED_MEDIA_MIME_EXT[mimeType]) {
      throw new Error('UNSUPPORTED_MEDIA_TYPE');
    }
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_MEDIA_BYTES) {
      throw new Error('INVALID_MEDIA_SIZE');
    }

    const hash = sha256Hex(buffer);
    const st = getSupabaseStorageStatus();
    const admin = getSupabaseAdmin();

    if (admin && st.isConfigured) {
      const bucket = bucketKind === 'catalog' ? st.catalogBucket : st.orderBucket;
      const cleanKey = objectKey.replace(/^\/+/, '');
      const { error } = await admin.storage.from(bucket).upload(cleanKey, buffer, {
        contentType: mimeType,
        upsert: true,
      });

      if (error) {
        throw new Error(`SUPABASE_STORAGE_PUT_FAILED (${error.message})`);
      }

      let publicUrl: string | undefined;
      if (bucketKind === 'catalog') {
        const { data } = admin.storage.from(bucket).getPublicUrl(cleanKey);
        publicUrl = data.publicUrl;
      }

      return {
        provider: 'supabase',
        bucketName: bucket,
        objectKey: cleanKey,
        sha256Hash: hash,
        publicUrl,
      };
    }

    // Controlled local filesystem fallback when Supabase Storage keys aren't configured yet
    const cleanKey = objectKey.replace(/^\/+/, '');
    const targetFile = resolveSafeLocalFile(cleanKey, bucketKind);
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, buffer);

    const relativeSubpath = cleanKey.replace(/^catalog\//, '');
    return {
      provider: 'local',
      bucketName: null,
      objectKey: cleanKey,
      sha256Hash: hash,
      ...(bucketKind === 'catalog' ? { publicUrl: `/uploads/catalog/${relativeSubpath}` } : {}),
    };
  },

  async getObjectBuffer({ provider, objectKey, bucketName }) {
    if (provider === 'supabase') {
      const admin = getSupabaseAdmin();
      const st = getSupabaseStorageStatus();
      if (!admin) return null;
      const bucket = bucketName || (objectKey.startsWith('catalog/') ? st.catalogBucket : st.orderBucket);
      const { data, error } = await admin.storage.from(bucket).download(objectKey.replace(/^\/+/, ''));
      if (error || !data) {
        if (error && /not\s*found|404/i.test(error.message)) return null;
        throw new Error(`SUPABASE_STORAGE_GET_FAILED (${error?.message || 'empty'})`);
      }
      const arr = await data.arrayBuffer();
      return {
        buffer: Buffer.from(arr),
        mimeType: data.type || undefined,
      };
    }

    const kind: 'order' | 'catalog' = objectKey.startsWith('catalog/') ? 'catalog' : 'order';
    const localFile = resolveSafeLocalFile(objectKey, kind);
    if (!fs.existsSync(localFile)) return null;
    return { buffer: fs.readFileSync(localFile) };
  },

  async createSignedUrl({ objectKey, bucketName, expiresInSeconds = 300 }) {
    const admin = getSupabaseAdmin();
    const st = getSupabaseStorageStatus();
    if (!admin) return null;
    const bucket = bucketName || st.orderBucket;
    const { data, error } = await admin.storage
      .from(bucket)
      .createSignedUrl(objectKey.replace(/^\/+/, ''), expiresInSeconds);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  },

  async deleteObject({ provider, objectKey, bucketName }) {
    if (provider === 'supabase') {
      const admin = getSupabaseAdmin();
      const st = getSupabaseStorageStatus();
      if (!admin) {
        throw new Error('SUPABASE_STORAGE_NOT_CONFIGURED');
      }
      const bucket = bucketName || (objectKey.startsWith('catalog/') ? st.catalogBucket : st.orderBucket);
      const { error } = await admin.storage.from(bucket).remove([objectKey.replace(/^\/+/, '')]);
      if (error && !/not\s*found|404/i.test(error.message)) {
        throw new Error(`SUPABASE_STORAGE_DELETE_FAILED (${error.message})`);
      }
      return;
    }

    const kind: 'order' | 'catalog' = objectKey.startsWith('catalog/') ? 'catalog' : 'order';
    const localFile = resolveSafeLocalFile(objectKey, kind);
    if (fs.existsSync(localFile)) {
      fs.unlinkSync(localFile);
    }
  },
};

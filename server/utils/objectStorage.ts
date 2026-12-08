import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ObjectStorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  isConfigured: boolean;
}

export function getObjectStorageConfig(): ObjectStorageConfig {
  const endpoint = (process.env.OBJECT_STORAGE_ENDPOINT || '').trim().replace(/\/+$/, '');
  const region = (process.env.OBJECT_STORAGE_REGION || 'auto').trim();
  const bucket = (process.env.OBJECT_STORAGE_BUCKET || '').trim();
  const accessKeyId = (process.env.OBJECT_STORAGE_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY || '').trim();
  const forcePathStyle = process.env.OBJECT_STORAGE_FORCE_PATH_STYLE !== 'false';

  return {
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    forcePathStyle,
    isConfigured: Boolean(endpoint && bucket && accessKeyId && secretAccessKey),
  };
}

export interface MediaStorageAdapter {
  isS3Configured(): boolean;
  getBucketName(): string | null;
  putObject(params: {
    objectKey: string;
    buffer: Buffer;
    mimeType: string;
  }): Promise<{
    provider: 's3' | 'local';
    bucketName: string | null;
    objectKey: string;
    sha256Hash: string;
  }>;
  getObjectBuffer(params: {
    provider: 's3' | 'local';
    objectKey: string;
  }): Promise<{ buffer: Buffer; mimeType?: string } | null>;
  deleteObject(params: {
    provider: 's3' | 'local';
    objectKey: string;
  }): Promise<void>;
}

const PRIVATE_ORDER_UPLOADS_DIR = path.resolve(process.cwd(), 'private_uploads', 'orders');

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function encodeS3Key(key: string): string {
  return key
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function buildS3Target(cfg: ObjectStorageConfig, objectKey: string): { url: URL; canonicalUri: string } {
  const baseUrl = new URL(cfg.endpoint);
  const encodedKey = encodeS3Key(objectKey);
  if (cfg.forcePathStyle) {
    const cleanBasePath = baseUrl.pathname.replace(/\/+$/, '');
    const pathPart = `${cleanBasePath}/${encodeURIComponent(cfg.bucket)}/${encodedKey}`;
    const target = new URL(baseUrl.origin + pathPart);
    return { url: target, canonicalUri: pathPart };
  }
  const hostUrl = new URL(`${baseUrl.protocol}//${cfg.bucket}.${baseUrl.host}/${encodedKey}`);
  return { url: hostUrl, canonicalUri: `/${encodedKey}` };
}

function signAwsV4Request(params: {
  cfg: ObjectStorageConfig;
  method: 'PUT' | 'GET' | 'DELETE';
  objectKey: string;
  payloadHash: string;
  contentType?: string;
}): { url: string; headers: Record<string, string> } {
  const { cfg, method, objectKey, payloadHash, contentType } = params;
  const { url, canonicalUri } = buildS3Target(cfg, objectKey);

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);

  const rawHeaders: Record<string, string> = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) {
    rawHeaders['content-type'] = contentType;
  }

  const sortedKeys = Object.keys(rawHeaders).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${rawHeaders[k].trim()}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: url.toString(),
    headers: {
      ...rawHeaders,
      Authorization: authorization,
    },
  };
}

function resolveSafeLocalFile(objectKey: string): string {
  const normalized = objectKey.replace(/^\/+/, '').replace(/^orders\//, '');
  const resolved = path.resolve(PRIVATE_ORDER_UPLOADS_DIR, normalized);
  if (!resolved.startsWith(PRIVATE_ORDER_UPLOADS_DIR + path.sep)) {
    throw new Error('UNSAFE_OBJECT_PATH');
  }
  return resolved;
}

export const defaultMediaStorageAdapter: MediaStorageAdapter = {
  isS3Configured() {
    return getObjectStorageConfig().isConfigured;
  },

  getBucketName() {
    const cfg = getObjectStorageConfig();
    return cfg.isConfigured ? cfg.bucket : null;
  },

  async putObject({ objectKey, buffer, mimeType }) {
    const cfg = getObjectStorageConfig();
    const hash = sha256Hex(buffer);

    if (cfg.isConfigured) {
      const signed = signAwsV4Request({
        cfg,
        method: 'PUT',
        objectKey,
        payloadHash: hash,
        contentType: mimeType,
      });

      const response = await fetch(signed.url, {
        method: 'PUT',
        headers: signed.headers,
        body: new Uint8Array(buffer),
      });

      if (!response.ok) {
        throw new Error(`OBJECT_STORAGE_PUT_FAILED (${response.status})`);
      }

      return {
        provider: 's3',
        bucketName: cfg.bucket,
        objectKey,
        sha256Hash: hash,
      };
    }

    // Controlled local dev preview fallback when S3 env vars are not yet configured
    const targetFile = resolveSafeLocalFile(objectKey);
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, buffer);

    return {
      provider: 'local',
      bucketName: null,
      objectKey,
      sha256Hash: hash,
    };
  },

  async getObjectBuffer({ provider, objectKey }) {
    if (provider === 's3') {
      const cfg = getObjectStorageConfig();
      if (!cfg.isConfigured) return null;
      const emptyHash = sha256Hex(Buffer.alloc(0));
      const signed = signAwsV4Request({
        cfg,
        method: 'GET',
        objectKey,
        payloadHash: emptyHash,
      });
      const response = await fetch(signed.url, {
        method: 'GET',
        headers: signed.headers,
      });
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error(`OBJECT_STORAGE_GET_FAILED (${response.status})`);
      }
      const arr = await response.arrayBuffer();
      return {
        buffer: Buffer.from(arr),
        mimeType: response.headers.get('content-type') || undefined,
      };
    }

    const localFile = resolveSafeLocalFile(objectKey);
    if (!fs.existsSync(localFile)) return null;
    return { buffer: fs.readFileSync(localFile) };
  },

  async deleteObject({ provider, objectKey }) {
    if (provider === 's3') {
      const cfg = getObjectStorageConfig();
      if (!cfg.isConfigured) {
        throw new Error('OBJECT_STORAGE_NOT_CONFIGURED');
      }
      const emptyHash = sha256Hex(Buffer.alloc(0));
      const signed = signAwsV4Request({
        cfg,
        method: 'DELETE',
        objectKey,
        payloadHash: emptyHash,
      });
      const response = await fetch(signed.url, {
        method: 'DELETE',
        headers: signed.headers,
      });
      if (response.ok || response.status === 404 || response.status === 204) {
        return;
      }
      throw new Error(`OBJECT_STORAGE_DELETE_FAILED (${response.status})`);
    }

    const localFile = resolveSafeLocalFile(objectKey);
    if (fs.existsSync(localFile)) {
      fs.unlinkSync(localFile);
    }
  },
};

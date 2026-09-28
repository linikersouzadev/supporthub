export interface ObjectStorage {
  readonly bucket: string;
  check(): Promise<void>;
  put(key: string, data: Buffer, mimeType: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  remove(key: string): Promise<void>;
  downloadUrl(key: string, name: string, mimeType: string): { url: string; expiresAt: Date };
}

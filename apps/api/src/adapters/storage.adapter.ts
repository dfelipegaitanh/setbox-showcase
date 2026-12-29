export interface UploadObjectInput {
  workspaceId: string;
  key: string;
  contentType: string;
  body: Uint8Array;
}

export interface UploadedObject {
  key: string;
  contentType: string;
  sizeBytes: number;
  etag?: string;
}

export interface SignedUrlInput {
  workspaceId: string;
  key: string;
  expiresInSeconds?: number;
}

export interface DeleteObjectInput {
  workspaceId: string;
  key: string;
}

export interface StorageAdapter {
  upload(input: UploadObjectInput): Promise<UploadedObject>;
  getSignedUrl(input: SignedUrlInput): Promise<string>;
  delete(input: DeleteObjectInput): Promise<void>;
}

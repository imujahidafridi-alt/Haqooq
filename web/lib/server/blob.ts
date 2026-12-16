import { head, issueSignedToken, presignUrl } from '@vercel/blob';

export async function privateBlobUrl(pathname: string): Promise<string> {
  await head(pathname);
  const validUntil = Date.now() + 5 * 60 * 1000;
  const signed = await issueSignedToken({ pathname, operations: ['get'], validUntil });
  const { presignedUrl } = await presignUrl(signed, { pathname, operation: 'get', access: 'private', validUntil });
  return presignedUrl;
}

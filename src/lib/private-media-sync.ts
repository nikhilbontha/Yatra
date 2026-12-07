/**
 * NIKDHARA 2.0 — Client-Side AES-256-GCM Encrypted Private Media Sync
 * Encrypts photos/videos/documents on-device BEFORE uploading to private Supabase Storage
 * (`nikdhara-private-media/{userId}/{tripId}/{noteId}.enc`).
 */
import { encryptString, decryptString, EncryptedPayload } from './crypto';
import { getSupabaseClient } from './supabase';

export async function uploadEncryptedMediaObject(params: {
  userId: string;
  tripId: string;
  noteId: string;
  dataUrl: string;
  mimeType: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  key: CryptoKey;
}): Promise<{ storagePath: string; payload: EncryptedPayload } | null> {
  const payload = await encryptString(params.dataUrl, params.key);
  const storagePath = `${params.userId}/${params.tripId}/${params.noteId}.enc`;
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { storagePath, payload };
  }

  const encBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const { error: uploadErr } = await supabase.storage
    .from('nikdhara-private-media')
    .upload(storagePath, encBlob, { upsert: true, contentType: 'application/json' });

  if (uploadErr) {
    throw new Error(`Encrypted media upload failed: ${uploadErr.message}`);
  }

  await supabase.from('encrypted_media_objects').upsert({
    id: params.noteId,
    user_id: params.userId,
    trip_id: params.tripId,
    note_id: params.noteId,
    storage_path: storagePath,
    iv_base64: payload.iv,
    mime_type: params.mimeType,
    original_size_bytes: params.originalSizeBytes,
    compressed_size_bytes: params.compressedSizeBytes,
  });

  return { storagePath, payload };
}

export async function downloadAndDecryptMediaObject(params: {
  storagePath: string;
  key: CryptoKey;
}): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.storage
    .from('nikdhara-private-media')
    .download(params.storagePath);
  if (error || !data) return null;
  const text = await data.text();
  const payload = JSON.parse(text) as EncryptedPayload;
  return decryptString(payload, params.key);
}

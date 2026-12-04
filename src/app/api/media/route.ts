import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import os from 'os';

export const dynamic = 'force-dynamic';

const MEDIA_DIR = path.join(process.cwd(), '.yatra-media-vault');
const LEGACY_MEDIA_DIR = path.join(os.tmpdir(), 'yatra-media-vault');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS, HEAD',
  'Access-Control-Allow-Headers': 'Content-Type, Range',
  'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length, Content-Type',
};

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

function findMediaFile(id: string): string | null {
  for (const dir of [MEDIA_DIR, LEGACY_MEDIA_DIR]) {
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir);
    const match = files.find((f) => f === id || f.startsWith(`${id}.`));
    if (match) return path.join(dir, match);
  }
  return null;
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mov') return 'video/quicktime';
  return 'image/jpeg';
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const chunkIdxParam = searchParams.get('chunk');
    const totalChunksParam = searchParams.get('totalChunks');

    // Chunked raw binary upload (prevents Out of Memory for large videos)
    if (chunkIdxParam !== null && totalChunksParam !== null) {
      const id = sanitizeId(searchParams.get('id') || '');
      const chunkIdx = parseInt(chunkIdxParam, 10);
      const extParam = (searchParams.get('ext') || '.mp4').replace(/[^a-zA-Z0-9.]/g, '');
      const ext = extParam.startsWith('.') ? extParam : `.${extParam}`;

      if (!id || Number.isNaN(chunkIdx)) {
        return NextResponse.json({ error: 'Invalid chunk parameters' }, { status: 400, headers: CORS_HEADERS });
      }

      if (!fs.existsSync(MEDIA_DIR)) {
        fs.mkdirSync(MEDIA_DIR, { recursive: true });
      }

      const targetPath = path.join(MEDIA_DIR, `${id}${ext}`);
      if (chunkIdx === 0) {
        const existing = findMediaFile(id);
        if (existing && fs.existsSync(/*turbopackIgnore: true*/ existing)) {
          fs.unlinkSync(/*turbopackIgnore: true*/ existing);
        }
        if (fs.existsSync(/*turbopackIgnore: true*/ targetPath)) {
          fs.unlinkSync(/*turbopackIgnore: true*/ targetPath);
        }
      }

      const arrayBuffer = await req.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      fs.appendFileSync(/*turbopackIgnore: true*/ targetPath, buffer);

      const finalSize = fs.statSync(/*turbopackIgnore: true*/ targetPath).size;
      return NextResponse.json(
        {
          success: true,
          url: `/api/media?id=${encodeURIComponent(id)}`,
          sizeBytes: finalSize,
        },
        { headers: CORS_HEADERS }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const rawId = String(formData.get('id') || '');
    const id = sanitizeId(rawId);

    if (!file || !id) {
      return NextResponse.json({ error: 'Missing file or id' }, { status: 400, headers: CORS_HEADERS });
    }

    if (!fs.existsSync(MEDIA_DIR)) {
      fs.mkdirSync(MEDIA_DIR, { recursive: true });
    }

    const extFromName = path.extname(file.name || '').toLowerCase();
    const fallbackExt = file.type.startsWith('video/') ? '.mp4' : '.jpg';
    const ext = extFromName || fallbackExt;

    const existing = findMediaFile(id);
    if (existing && fs.existsSync(/*turbopackIgnore: true*/ existing)) {
      fs.unlinkSync(/*turbopackIgnore: true*/ existing);
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const targetPath = path.join(MEDIA_DIR, `${id}${ext}`);
    fs.writeFileSync(targetPath, buffer);

    return NextResponse.json(
      {
        success: true,
        url: `/api/media?id=${encodeURIComponent(id)}`,
        sizeBytes: buffer.length,
      },
      { headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Upload failed' }, { status: 500, headers: CORS_HEADERS });
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = sanitizeId(searchParams.get('id') || '');
  const download = searchParams.get('download') === '1';

  if (!id) {
    return NextResponse.json({ error: 'Missing id' }, { status: 400, headers: CORS_HEADERS });
  }

  const filePath = findMediaFile(id);
  if (!filePath || !fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return NextResponse.json({ error: 'Original media not found' }, { status: 404, headers: CORS_HEADERS });
  }

  const stat = fs.statSync(/*turbopackIgnore: true*/ filePath);
  const fileSize = stat.size;
  const mime = getMimeType(filePath);
  const baseHeaders: Record<string, string> = {
    ...CORS_HEADERS,
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
  };

  if (download) {
    baseHeaders['Content-Disposition'] = `attachment; filename="${path.basename(filePath)}"`;
  }

  const rangeHeader = req.headers.get('range');
  if (rangeHeader && !download) {
    const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const requestedEnd = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
      const maxChunkEnd = Math.min(requestedEnd, start + 2 * 1024 * 1024 - 1, fileSize - 1);
      if (start >= 0 && start < fileSize && maxChunkEnd >= start) {
        const chunkSize = maxChunkEnd - start + 1;
        const fd = fs.openSync(/*turbopackIgnore: true*/ filePath, 'r');
        try {
          const chunk = Buffer.alloc(chunkSize);
          fs.readSync(fd, chunk, 0, chunkSize, start);
          return new NextResponse(chunk, {
            status: 206,
            headers: {
              ...baseHeaders,
              'Content-Range': `bytes ${start}-${maxChunkEnd}/${fileSize}`,
              'Content-Length': String(chunkSize),
            },
          });
        } finally {
          fs.closeSync(fd);
        }
      }
    }
  }

  const stream = fs.createReadStream(/*turbopackIgnore: true*/ filePath);
  const webStream = new ReadableStream({
    start(controller) {
      stream.on('data', (chunk) => controller.enqueue(chunk));
      stream.on('end', () => controller.close());
      stream.on('error', (err) => controller.error(err));
    },
    cancel() {
      stream.destroy();
    },
  });

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      ...baseHeaders,
      'Content-Length': String(fileSize),
    },
  });
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = sanitizeId(searchParams.get('id') || '');
  if (!id) {
    return NextResponse.json({ error: 'Missing id' }, { status: 400, headers: CORS_HEADERS });
  }

  const filePath = findMediaFile(id);
  if (filePath && fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    fs.unlinkSync(/*turbopackIgnore: true*/ filePath);
  }

  return NextResponse.json({ success: true }, { headers: CORS_HEADERS });
}

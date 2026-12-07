import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import os from 'os';

export const dynamic = 'force-dynamic';

const SUPPORT_DIR = path.join(os.tmpdir(), 'yatra-local-sync');
const SUPPORT_FILE = path.join(SUPPORT_DIR, 'support-tickets.json');

export interface SupportTicketReply {
  id: string;
  sender: 'user' | 'support';
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userEmail: string;
  category: string;
  description: string;
  screenshotDataUrl?: string;
  status: 'open' | 'in_review' | 'resolved';
  createdAt: string;
  updatedAt: string;
  replies: SupportTicketReply[];
}

interface SupportStore {
  tickets: SupportTicket[];
}

function readStore(): SupportStore {
  try {
    if (!fs.existsSync(SUPPORT_FILE)) return { tickets: [] };
    const raw = fs.readFileSync(SUPPORT_FILE, 'utf8');
    const parsed = JSON.parse(raw) as SupportStore;
    return Array.isArray(parsed?.tickets) ? parsed : { tickets: [] };
  } catch {
    return { tickets: [] };
  }
}

function writeStore(store: SupportStore): void {
  if (!fs.existsSync(SUPPORT_DIR)) {
    fs.mkdirSync(SUPPORT_DIR, { recursive: true });
  }
  fs.writeFileSync(SUPPORT_FILE, JSON.stringify(store, null, 2), 'utf8');
}

export async function GET(req: NextRequest) {
  const userId = req.nextUrl.searchParams.get('userId')?.trim();
  if (!userId) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 });
  }
  const store = readStore();
  const tickets = store.tickets
    .filter((t) => t.userId === userId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return NextResponse.json({ tickets });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      userId?: string;
      userEmail?: string;
      category?: string;
      description?: string;
      screenshotDataUrl?: string;
    };
    const userId = body.userId?.trim();
    const description = body.description?.trim();
    if (!userId || !description) {
      return NextResponse.json(
        { error: 'userId and description are required' },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const ticketId = `TKT-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;

    const ticket: SupportTicket = {
      id: ticketId,
      userId,
      userEmail: body.userEmail?.trim() || 'pilgrim@nikdhara.in',
      category: body.category?.trim() || 'General Support',
      description,
      screenshotDataUrl: body.screenshotDataUrl,
      status: 'open',
      createdAt: now,
      updatedAt: now,
      replies: [
        {
          id: `rep-${Date.now()}`,
          sender: 'user',
          message: description,
          createdAt: now,
        },
      ],
    };

    const store = readStore();
    store.tickets.push(ticket);
    writeStore(store);

    return NextResponse.json({ ticket }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid support ticket payload' }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      userId?: string;
      ticketId?: string;
      replyMessage?: string;
      status?: SupportTicket['status'];
    };
    const userId = body.userId?.trim();
    const ticketId = body.ticketId?.trim();
    if (!userId || !ticketId) {
      return NextResponse.json({ error: 'userId and ticketId are required' }, { status: 400 });
    }

    const store = readStore();
    const idx = store.tickets.findIndex((t) => t.id === ticketId && t.userId === userId);
    if (idx < 0) {
      return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const target = store.tickets[idx];
    if (body.replyMessage?.trim()) {
      target.replies.push({
        id: `rep-${Date.now()}`,
        sender: 'user',
        message: body.replyMessage.trim(),
        createdAt: now,
      });
    }
    if (body.status && ['open', 'in_review', 'resolved'].includes(body.status)) {
      target.status = body.status;
    }
    target.updatedAt = now;
    store.tickets[idx] = target;
    writeStore(store);

    return NextResponse.json({ ticket: target });
  } catch {
    return NextResponse.json({ error: 'Invalid ticket update payload' }, { status: 400 });
  }
}

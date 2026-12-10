import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import os from 'os';
import nodemailer from 'nodemailer';

export const dynamic = 'force-dynamic';
export const SUPPORT_INBOX_EMAIL = process.env.SUPPORT_EMAIL?.trim() || 'bharatoneyatra@gmail.com';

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

async function sendSupportEmailNotification(ticket: SupportTicket): Promise<{
  emailSent: boolean;
  emailConfigured: boolean;
  emailError?: string;
}> {
  const gmailUser = process.env.SUPPORT_SMTP_USER?.trim() || SUPPORT_INBOX_EMAIL;
  const gmailAppPassword = (
    process.env.GMAIL_APP_PASSWORD?.trim() ||
    process.env.SMTP_PASS?.trim() ||
    ''
  ).replace(/\s+/g, '');
  const resendApiKey = process.env.RESEND_API_KEY?.trim() || '';

  const subject = `[NIKDHARA Support - ${ticket.category}] ${ticket.id}`;
  const textBody = [
    `New Support Ticket: ${ticket.id}`,
    `Category: ${ticket.category}`,
    `From User Email: ${ticket.userEmail}`,
    `User ID: ${ticket.userId}`,
    `Created At: ${ticket.createdAt}`,
    '',
    'Message:',
    ticket.description,
  ].join('\n');

  if (gmailAppPassword) {
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST?.trim() || 'smtp.gmail.com',
        port: Number(process.env.SMTP_PORT || 465),
        secure: (process.env.SMTP_PORT || '465') === '465',
        auth: {
          user: gmailUser,
          pass: gmailAppPassword,
        },
      });

      const attachments: Array<{ filename: string; path: string }> = [];
      if (ticket.screenshotDataUrl && ticket.screenshotDataUrl.startsWith('data:image/')) {
        attachments.push({
          filename: `${ticket.id}-screenshot.png`,
          path: ticket.screenshotDataUrl,
        });
      }

      await transporter.sendMail({
        from: `"NIKDHARA Support" <${gmailUser}>`,
        to: SUPPORT_INBOX_EMAIL,
        replyTo: ticket.userEmail && ticket.userEmail !== 'Not signed in' ? ticket.userEmail : undefined,
        subject,
        text: textBody,
        attachments,
      });

      return { emailSent: true, emailConfigured: true };
    } catch (err: any) {
      return {
        emailSent: false,
        emailConfigured: true,
        emailError: err?.message || 'SMTP delivery failed',
      };
    }
  }

  if (resendApiKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL?.trim() || 'NIKDHARA Support <onboarding@resend.dev>',
          to: [SUPPORT_INBOX_EMAIL],
          reply_to: ticket.userEmail && ticket.userEmail !== 'Not signed in' ? ticket.userEmail : undefined,
          subject,
          text: textBody,
        }),
      });
      if (!res.ok) {
        const msg = await res.text().catch(() => 'Resend API error');
        return { emailSent: false, emailConfigured: true, emailError: msg };
      }
      return { emailSent: true, emailConfigured: true };
    } catch (err: any) {
      return {
        emailSent: false,
        emailConfigured: true,
        emailError: err?.message || 'Resend delivery failed',
      };
    }
  }

  return { emailSent: false, emailConfigured: false };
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

    const emailResult = await sendSupportEmailNotification(ticket);

    return NextResponse.json(
      {
        ticket,
        emailSent: emailResult.emailSent,
        emailConfigured: emailResult.emailConfigured,
        emailError: emailResult.emailError,
      },
      { status: 201 }
    );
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

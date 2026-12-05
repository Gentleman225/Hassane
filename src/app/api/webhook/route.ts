import { NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';
import { getSupabaseAdmin } from '@/lib/supabase';

const MAX_TIMESTAMP_DRIFT_SECONDS = 300;

function isTimestampValid(timestampHeader: string | null): boolean {
  if (!timestampHeader) return false;
  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts)) return false;
  const nowSeconds = Math.floor(Date.now() / 1000);
  return Math.abs(nowSeconds - ts) <= MAX_TIMESTAMP_DRIFT_SECONDS;
}

function isSignatureValid(
  rawBody: string,
  timestampHeader: string | null,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!timestampHeader || !signatureHeader) return false;
  const signedPayload = `${timestampHeader}.${rawBody}`;
  const expectedHex = createHmac('sha256', secret)
    .update(signedPayload, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(signatureHeader.trim().toLowerCase(), 'utf8');

  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

export async function GET() {
  return NextResponse.json(
    { ok: true, service: 'fondation-annoor-webhook' },
    { status: 200 }
  );
}

export async function HEAD() {
  return new NextResponse(null, { status: 200 });
}

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-webhook-signature');
    const timestamp = req.headers.get('x-webhook-timestamp');
    const webhookSecret = process.env.SASPAY_WEBHOOK_SECRET?.trim();

    // Répond 200 aux sondes de vérification d'URL sans en-têtes de signature
    if (!signature && !timestamp) {
      return NextResponse.json({ ok: true, probe: true }, { status: 200 });
    }

    if (!webhookSecret) {
      return NextResponse.json(
        { error: 'Webhook secret non configuré.' },
        { status: 500 }
      );
    }

    if (!isTimestampValid(timestamp)) {
      return NextResponse.json(
        { error: 'Horodatage webhook invalide ou expiré.' },
        { status: 401 }
      );
    }

    if (!isSignatureValid(rawBody, timestamp, signature, webhookSecret)) {
      return NextResponse.json(
        { error: 'Signature webhook invalide.' },
        { status: 401 }
      );
    }

    const payload = rawBody ? JSON.parse(rawBody) : {};
    const eventName: string = payload?.event || req.headers.get('x-webhook-event') || '';
    const data = payload?.data ?? {};

    if (eventName === 'webhook.test') {
      return NextResponse.json({ received: true, event: 'webhook.test' }, { status: 200 });
    }

    const transactionId: string | undefined =
      data?.metadata?.transaction_id || data?.reference || data?.merchant_reference;
    const saspayRef: string | undefined = data?.id || data?.payment_id || data?.session_id;

    if (!transactionId && !saspayRef) {
      return NextResponse.json({ received: true, ignored: 'missing_reference' }, { status: 200 });
    }

    const supabase = getSupabaseAdmin();

    if (eventName === 'transaction.success') {
      const query = supabase.from('donations').update({ status: 'COMPLETED' });
      const { error } = transactionId
        ? await query.eq('transaction_id', transactionId).neq('status', 'COMPLETED')
        : await query.eq('saspay_reference', String(saspayRef)).neq('status', 'COMPLETED');

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    } else if (eventName === 'transaction.failed' || eventName === 'transaction.cancelled') {
      const query = supabase.from('donations').update({ status: 'FAILED' });
      const { error } = transactionId
        ? await query.eq('transaction_id', transactionId).neq('status', 'COMPLETED')
        : await query.eq('saspay_reference', String(saspayRef)).neq('status', 'COMPLETED');

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({ received: true, event: eventName }, { status: 200 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur traitement webhook.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
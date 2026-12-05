import { NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';
import { getSupabaseAdmin } from '@/lib/supabase';

function verifySignature(rawBody: string, signatureHeader: string | null, secret: string): boolean {
  if (!signatureHeader) return false;
  const cleanedSig = signatureHeader.replace(/^sha256=/i, '').trim();
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');

  try {
    const a = Buffer.from(cleanedSig, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const webhookSecret = process.env.SASPAY_WEBHOOK_SECRET?.trim();

    if (webhookSecret) {
      const sig =
        req.headers.get('x-saspay-signature') ||
        req.headers.get('x-webhook-signature') ||
        req.headers.get('signature');

      if (sig && !verifySignature(rawBody, sig, webhookSecret)) {
        return NextResponse.json({ error: 'Signature invalide.' }, { status: 401 });
      }
    }

    const payload = JSON.parse(rawBody);
    const eventType = String(payload?.event || payload?.type || '').toLowerCase();
    const data = payload?.data ?? payload;

    const saspayId = data?.id ? String(data.id) : null;
    const internalTxId = data?.metadata?.transaction_id
      ? String(data.metadata.transaction_id)
      : null;
    const rawStatus = String(data?.status || '').toUpperCase();

    let nextStatus: 'COMPLETED' | 'FAILED' | null = null;

    if (
      eventType.includes('succeed') ||
      eventType.includes('complet') ||
      eventType.includes('paid') ||
      rawStatus === 'SUCCESS' ||
      rawStatus === 'SUCCEEDED' ||
      rawStatus === 'COMPLETED'
    ) {
      nextStatus = 'COMPLETED';
    } else if (
      eventType.includes('fail') ||
      eventType.includes('cancel') ||
      eventType.includes('expir') ||
      rawStatus === 'FAILED' ||
      rawStatus === 'CANCELLED' ||
      rawStatus === 'EXPIRED'
    ) {
      nextStatus = 'FAILED';
    }

    if (!nextStatus) {
      return NextResponse.json({ received: true, ignored: true });
    }

    const supabase = getSupabaseAdmin();

    if (internalTxId) {
      await supabase
        .from('donations')
        .update({
          status: nextStatus,
          ...(saspayId ? { saspay_reference: saspayId } : {}),
        })
        .eq('transaction_id', internalTxId);
    } else if (saspayId) {
      await supabase
        .from('donations')
        .update({ status: nextStatus })
        .eq('saspay_reference', saspayId);
    }

    return NextResponse.json({ received: true, status: nextStatus });
  } catch (err: unknown) {
    console.error('Erreur webhook SasPay:', err);
    return NextResponse.json({ error: 'Webhook invalide.' }, { status: 400 });
  }
}
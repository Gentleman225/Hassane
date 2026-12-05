import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { getSupabaseAdmin } from '@/lib/supabase';

const SASPAY_BASE_URL = 'https://api.saspay.me/api/v1';

function normalizePhone(rawPhone: unknown): string | undefined {
  if (typeof rawPhone !== 'string') return undefined;
  const cleaned = rawPhone.replace(/[^\d+]/g, '').trim();
  if (!cleaned) return undefined;

  if (cleaned.startsWith('+')) {
    return cleaned;
  }
  if (cleaned.startsWith('225') && cleaned.length >= 11) {
    return `+${cleaned}`;
  }
  // Format local CI (ex: 07XXXXXXXX ou 05XXXXXXXX ou 01XXXXXXXX) -> +225...
  if (cleaned.length === 10 && cleaned.startsWith('0')) {
    return `+225${cleaned}`;
  }
  return cleaned;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { amount, donorName, isAnonymous, email, phone, provider, message } = body;

    const numericAmount = Number(amount);
    if (!amount || Number.isNaN(numericAmount) || numericAmount < 100) {
      return NextResponse.json(
        { error: 'Montant invalide (minimum 100 FCFA).' },
        { status: 400 }
      );
    }

    const intAmount = Math.round(numericAmount);
    const supabase = getSupabaseAdmin();
    const transactionId = `ANNOOR-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const idempotencyKey = randomUUID();

    const saspayApiKey = process.env.SASPAY_API_KEY?.trim();
    const hasSasPay = Boolean(saspayApiKey);
    const resolvedDonorName = isAnonymous ? 'Anonyme' : donorName?.trim() || 'Donateur';
    const normalizedPhone = normalizePhone(phone);

    const { error: dbError } = await supabase.from('donations').insert([
      {
        transaction_id: transactionId,
        type: 'financial',
        donor_name: resolvedDonorName,
        is_anonymous: Boolean(isAnonymous),
        email: email?.trim() || null,
        phone: normalizedPhone || phone?.trim() || null,
        amount: intAmount,
        provider: provider || 'wave',
        message: message?.trim() || null,
        status: hasSasPay ? 'PENDING' : 'COMPLETED',
      },
    ]);

    if (dbError) {
      return NextResponse.json(
        { error: `Erreur base de données : ${dbError.message}` },
        { status: 500 }
      );
    }

    if (!hasSasPay) {
      return NextResponse.json({
        payment_url: '/?status=success',
        transaction_id: transactionId,
        mode: 'simulation',
      });
    }

    const appUrl = (
      process.env.APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'https://fondation-annoor.vercel.app'
    ).replace(/\/+$/, '');

    const checkoutPayload: Record<string, unknown> = {
      amount: intAmount,
      currency: 'XOF',
      description: `Don Fondation An-Noor (${transactionId})`,
      customer_email: email?.trim() || 'donateur@fondation-annoor.org',
      customer_name: resolvedDonorName,
      return_url: `${appUrl}/?status=success&ref=${encodeURIComponent(transactionId)}`,
      metadata: {
        transaction_id: transactionId,
        provider: String(provider || 'mobile_money'),
        is_anonymous: Boolean(isAnonymous),
      },
    };

    if (normalizedPhone) {
      checkoutPayload.customer_phone = normalizedPhone;
    }

    const saspayRes = await fetch(`${SASPAY_BASE_URL}/checkout-sessions/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${saspayApiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(checkoutPayload),
    });

    const rawText = await saspayRes.text();
    let saspayJson: unknown = null;
    try {
      saspayJson = rawText ? JSON.parse(rawText) : null;
    } catch {
      saspayJson = { raw: rawText };
    }

    if (!saspayRes.ok) {
      const parsedObj =
        typeof saspayJson === 'object' && saspayJson !== null
          ? (saspayJson as Record<string, any>)
          : null;

      const apiMessage =
        parsedObj?.error?.message ||
        parsedObj?.message ||
        parsedObj?.detail ||
        `Erreur SasPay (${saspayRes.status})`;

      console.error('SasPay checkout error:', {
        status: saspayRes.status,
        checkoutPayload,
        saspayJson,
      });

      await supabase
        .from('donations')
        .update({ status: 'FAILED' })
        .eq('transaction_id', transactionId);

      return NextResponse.json(
        {
          error: apiMessage,
          code: saspayRes.status,
          saspay_error: saspayJson,
          sent_payload: checkoutPayload,
        },
        { status: saspayRes.status >= 400 && saspayRes.status < 600 ? saspayRes.status : 502 }
      );
    }

    const rootObj =
      typeof saspayJson === 'object' && saspayJson !== null
        ? (saspayJson as Record<string, any>)
        : {};
    const sessionData = rootObj?.data ?? rootObj;
    const checkoutUrl: string | undefined = sessionData?.checkout_url;
    const saspaySessionId: string | undefined = sessionData?.id;

    if (!checkoutUrl) {
      return NextResponse.json(
        { error: 'SasPay n’a pas renvoyé de checkout_url.', saspay_response: saspayJson },
        { status: 502 }
      );
    }

    if (saspaySessionId) {
      await supabase
        .from('donations')
        .update({ saspay_reference: String(saspaySessionId) })
        .eq('transaction_id', transactionId);
    }

    return NextResponse.json({
      payment_url: checkoutUrl,
      transaction_id: transactionId,
      session_id: saspaySessionId ?? null,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur serveur inattendue.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
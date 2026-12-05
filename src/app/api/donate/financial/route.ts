import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { getSupabaseAdmin } from '@/lib/supabase';

const SASPAY_BASE_URL = 'https://api.saspay.me/api/v1';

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

    const formattedAmount = numericAmount.toFixed(2);
    const supabase = getSupabaseAdmin();
    const transactionId = `ANNOOR-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const idempotencyKey = randomUUID();

    const saspayApiKey = process.env.SASPAY_API_KEY?.trim();
    const hasSasPay = Boolean(saspayApiKey);
    const resolvedDonorName = isAnonymous ? 'Anonyme' : donorName?.trim() || 'Donateur';

    const { error: dbError } = await supabase.from('donations').insert([
      {
        transaction_id: transactionId,
        type: 'financial',
        donor_name: resolvedDonorName,
        is_anonymous: Boolean(isAnonymous),
        email: email?.trim() || null,
        phone: phone?.trim() || null,
        amount: numericAmount,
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
      amount: formattedAmount,
      currency: 'XOF',
      description: `Don Fondation An-Noor (${transactionId})`,
      customer_email: email?.trim() || 'donateur@fondation-annoor.org',
      customer_name: resolvedDonorName,
      return_url: `${appUrl}/?status=success&ref=${encodeURIComponent(transactionId)}`,
      metadata: {
        transaction_id: transactionId,
        provider: provider || 'mobile_money',
        is_anonymous: Boolean(isAnonymous),
      },
    };

    if (phone?.trim()) {
      checkoutPayload.customer_phone = phone.trim();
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

    const saspayJson = await saspayRes.json().catch(() => null);

    if (!saspayRes.ok) {
      const apiMessage =
        saspayJson?.error?.message ||
        saspayJson?.message ||
        saspayJson?.detail ||
        `Erreur SasPay (${saspayRes.status})`;

      await supabase
        .from('donations')
        .update({ status: 'FAILED' })
        .eq('transaction_id', transactionId);

      return NextResponse.json(
        {
          error: apiMessage,
          code: saspayRes.status,
          saspay_error: saspayJson,
        },
        { status: saspayRes.status >= 400 && saspayRes.status < 600 ? saspayRes.status : 502 }
      );
    }

    const sessionData = saspayJson?.data ?? saspayJson;
    const checkoutUrl: string | undefined = sessionData?.checkout_url;
    const saspaySessionId: string | undefined = sessionData?.id;

    if (!checkoutUrl) {
      return NextResponse.json(
        { error: 'SasPay n’a pas renvoyé de checkout_url.' },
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
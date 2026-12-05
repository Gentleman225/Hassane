import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

const SASPAY_BASE_URL = 'https://api.saspay.me/api/v1';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const transactionId = searchParams.get('transaction_id')?.trim();

  if (!transactionId) {
    return NextResponse.json({ error: 'transaction_id manquant.' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: donation, error } = await supabase
    .from('donations')
    .select('transaction_id, status, saspay_reference, amount, provider')
    .eq('transaction_id', transactionId)
    .single();

  if (error || !donation) {
    return NextResponse.json({ error: 'Transaction introuvable.' }, { status: 404 });
  }

  // Si déjà finalisée par le webhook, on renvoie directement l'état en base
  if (donation.status === 'COMPLETED' || donation.status === 'FAILED') {
    return NextResponse.json({
      transaction_id: donation.transaction_id,
      status: donation.status,
    });
  }

  // Sinon, on vérifie directement auprès de SasPay si on a saspay_reference
  const saspayApiKey = process.env.SASPAY_API_KEY?.trim();
  if (saspayApiKey && donation.saspay_reference) {
    try {
      const verifyRes = await fetch(
        `${SASPAY_BASE_URL}/payments/${encodeURIComponent(donation.saspay_reference)}/verify/`,
        {
          headers: {
            Authorization: `Bearer ${saspayApiKey}`,
            'Content-Type': 'application/json',
          },
          cache: 'no-store',
        }
      );

      if (verifyRes.ok) {
        const verifyJson = await verifyRes.json();
        const paymentData = verifyJson?.data ?? verifyJson;
        const remoteStatus = String(paymentData?.status || '').toUpperCase();

        if (remoteStatus === 'SUCCESS' || remoteStatus === 'SUCCEEDED' || remoteStatus === 'COMPLETED') {
          await supabase
            .from('donations')
            .update({ status: 'COMPLETED' })
            .eq('transaction_id', transactionId);

          return NextResponse.json({
            transaction_id: transactionId,
            status: 'COMPLETED',
          });
        }

        if (remoteStatus === 'FAILED' || remoteStatus === 'CANCELLED' || remoteStatus === 'EXPIRED') {
          await supabase
            .from('donations')
            .update({ status: 'FAILED' })
            .eq('transaction_id', transactionId);

          return NextResponse.json({
            transaction_id: transactionId,
            status: 'FAILED',
          });
        }
      }
    } catch (err) {
      console.error('Erreur vérification SasPay:', err);
    }
  }

  return NextResponse.json({
    transaction_id: donation.transaction_id,
    status: donation.status,
  });
}
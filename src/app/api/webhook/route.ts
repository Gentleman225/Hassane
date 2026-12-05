import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
      return NextResponse.json(
        { error: 'Configuration Supabase manquante sur le serveur' },
        { status: 500 }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    const formData = await req.formData();
    const transactionId = formData.get('cpm_trans_id') as string;

    if (!transactionId) {
      return NextResponse.json({ error: 'Transaction manquante' }, { status: 400 });
    }

    // Vérification officielle du statut auprès de CinetPay
    const checkRes = await fetch('https://api-checkout.cinetpay.com/v2/payment/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apikey: process.env.CINETPAY_API_KEY,
        site_id: process.env.CINETPAY_SITE_ID,
        transaction_id: transactionId,
      }),
    });

    const checkData = await checkRes.json();

    if (checkData.code === '00' && checkData.data?.status === 'ACCEPTED') {
      await supabaseAdmin
        .from('donations')
        .update({ status: 'COMPLETED' })
        .eq('transaction_id', transactionId)
        .eq('status', 'PENDING');
    } else if (checkData.data?.status === 'REFUSED') {
      await supabaseAdmin
        .from('donations')
        .update({ status: 'FAILED' })
        .eq('transaction_id', transactionId);
    }

    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ error: 'Erreur webhook' }, { status: 500 });
  }
}
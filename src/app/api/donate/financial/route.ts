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

    const body = await req.json();
    const { amount, donorName, isAnonymous, email, phone, provider, message } = body;

    if (!amount || Number(amount) < 100) {
      return NextResponse.json({ error: 'Montant minimum : 100 FCFA' }, { status: 400 });
    }

    const transactionId = `ANNOOR-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const displayName = isAnonymous ? 'Anonyme' : donorName;

    // 1. Créer la transaction en attente (PENDING) dans Supabase
    const { error: dbError } = await supabaseAdmin.from('donations').insert({
      transaction_id: transactionId,
      type: 'financial',
      donor_name: displayName,
      is_anonymous: Boolean(isAnonymous),
      email: email || null,
      phone: phone || null,
      amount: Number(amount),
      provider: provider || 'wave',
      message: message || null,
      status: 'PENDING',
    });

    if (dbError) {
      return NextResponse.json({ error: dbError.message }, { status: 500 });
    }

    // Mode test local si les clés CinetPay ne sont pas encore configurées
    if (!process.env.CINETPAY_API_KEY || !process.env.CINETPAY_SITE_ID) {
      await supabaseAdmin
        .from('donations')
        .update({ status: 'COMPLETED' })
        .eq('transaction_id', transactionId);

      return NextResponse.json({
        payment_url: `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/?tx=${transactionId}&status=success`,
      });
    }

    // 2. Appel réel à CinetPay v2 (Mobile Money : Wave, Orange, MTN, Moov)
    const cinetpayRes = await fetch('https://api-checkout.cinetpay.com/v2/payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apikey: process.env.CINETPAY_API_KEY,
        site_id: process.env.CINETPAY_SITE_ID,
        transaction_id: transactionId,
        amount: Number(amount),
        currency: 'XOF',
        description: `Don Fondation An-Noor - ${displayName}`,
        notify_url: `${process.env.NEXT_PUBLIC_APP_URL}/api/webhook`,
        return_url: `${process.env.NEXT_PUBLIC_APP_URL}/?tx=${transactionId}&status=success`,
        channels: 'MOBILE_MONEY',
        customer_name: displayName,
        customer_email: email || 'donateur@fondation-annoor.ci',
        customer_phone_number: phone || '0769896503',
        customer_country: 'CI',
      }),
    });

    const data = await cinetpayRes.json();

    if (data.code !== '201') {
      return NextResponse.json(
        { error: data.message || 'Erreur lors de la création du paiement CinetPay' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      payment_url: data.data.payment_url,
      transactionId,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erreur serveur' }, { status: 500 });
  }
}
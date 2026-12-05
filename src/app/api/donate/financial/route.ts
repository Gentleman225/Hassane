import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { amount, donorName, isAnonymous, email, phone, provider, message } = body;

    if (!amount || Number(amount) < 100) {
      return NextResponse.json(
        { error: 'Montant invalide (minimum 100 FCFA).' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const transactionId = `ANNOOR-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const hasSasPay = Boolean(
      process.env.SASPAY_API_KEY?.trim() && process.env.SASPAY_SECRET_KEY?.trim()
    );

    const { error: dbError } = await supabase.from('donations').insert([
      {
        transaction_id: transactionId,
        type: 'financial',
        donor_name: isAnonymous ? 'Anonyme' : donorName?.trim() || 'Donateur',
        is_anonymous: Boolean(isAnonymous),
        email: email || null,
        phone: phone || null,
        amount: Number(amount),
        provider: provider || 'wave',
        message: message || null,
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
        mode: 'simulation',
      });
    }

    // Appel SasPay à activer dès réception de tes clés API validées
    return NextResponse.json({
      payment_url: '/?status=success',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur serveur inattendue.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
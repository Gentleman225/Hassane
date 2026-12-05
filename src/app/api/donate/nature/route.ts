import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      donorName,
      isAnonymous,
      phone,
      natureItems,
      natureDetails,
      logisticsMode,
      message,
    } = body;

    if (!donorName?.trim() || !phone?.trim() || !Array.isArray(natureItems) || natureItems.length === 0) {
      return NextResponse.json(
        { error: 'Veuillez indiquer votre nom, téléphone et au moins un type de vivre.' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const transactionId = `NATURE-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const { error: dbError } = await supabase.from('donations').insert([
      {
        transaction_id: transactionId,
        type: 'nature',
        donor_name: isAnonymous ? 'Anonyme' : donorName.trim(),
        is_anonymous: Boolean(isAnonymous),
        phone: phone.trim(),
        amount: 0,
        nature_items: natureItems,
        nature_details: natureDetails || null,
        logistics_mode: logisticsMode || 'dropoff',
        message: message || null,
        status: 'COMPLETED',
      },
    ]);

    if (dbError) {
      return NextResponse.json(
        { error: `Erreur base de données : ${dbError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, transaction_id: transactionId });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur serveur inattendue.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
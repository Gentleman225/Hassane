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
    const { donorName, isAnonymous, phone, natureItems, natureDetails, logisticsMode, message } = body;

    if (!donorName || !phone || !natureItems || natureItems.length === 0) {
      return NextResponse.json(
        { error: 'Veuillez renseigner votre nom, téléphone et au moins un article.' },
        { status: 400 }
      );
    }

    const transactionId = `NATURE-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const { error } = await supabaseAdmin.from('donations').insert({
      transaction_id: transactionId,
      type: 'nature',
      donor_name: isAnonymous ? 'Anonyme' : donorName,
      is_anonymous: Boolean(isAnonymous),
      phone,
      amount: 0,
      nature_items: natureItems,
      nature_details: natureDetails || '',
      logistics_mode: logisticsMode || 'dropoff',
      message: message || '',
      status: 'PENDING', // L'admin valide dès réception physique du don
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, transactionId });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erreur serveur' }, { status: 500 });
  }
}
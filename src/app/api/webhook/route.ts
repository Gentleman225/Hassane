import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const transactionId =
      body.transaction_id || body.cpm_trans_id || body.reference || body.id;
    const rawStatus = String(body.status || body.state || '').toUpperCase();

    if (!transactionId) {
      return NextResponse.json(
        { error: 'Identifiant de transaction manquant.' },
        { status: 400 }
      );
    }

    const isSuccess = ['SUCCESS', 'COMPLETED', 'ACCEPTED', 'PAID'].includes(rawStatus);
    const isFailed = ['FAILED', 'CANCELLED', 'REFUSED', 'EXPIRED'].includes(rawStatus);

    if (!isSuccess && !isFailed) {
      return NextResponse.json({ received: true, ignored: true });
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('donations')
      .update({ status: isSuccess ? 'COMPLETED' : 'FAILED' })
      .eq('transaction_id', transactionId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ received: true, status: isSuccess ? 'COMPLETED' : 'FAILED' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur webhook.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
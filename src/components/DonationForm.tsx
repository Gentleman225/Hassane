'use client';

import React, { useState, useEffect } from 'react';

type PaymentProvider = 'wave_ci' | 'orange_ci' | 'mtn_ci' | 'moov_ci';
type PaymentState = 'IDLE' | 'SUBMITTING' | 'WAITING_PHONE' | 'SUCCESS' | 'FAILED';

const PROVIDERS: { id: PaymentProvider; label: string; hint: string }[] = [
  { id: 'wave_ci', label: 'Wave CI', hint: 'Redirection ou validation Wave' },
  { id: 'orange_ci', label: 'Orange Money CI', hint: 'Code OTP #144*82# requis' },
  { id: 'mtn_ci', label: 'MTN MoMo CI', hint: 'Validation sur votre téléphone' },
  { id: 'moov_ci', label: 'Moov Money CI', hint: 'Validation sur votre téléphone' },
];

const PRESET_AMOUNTS = [500, 1000, 2000, 5000, 10000];

export default function DonationForm() {
  const [amount, setAmount] = useState<string>('1000');
  const [provider, setProvider] = useState<PaymentProvider>('wave_ci');
  const [phone, setPhone] = useState<string>('');
  const [otp, setOtp] = useState<string>('');
  const [donorName, setDonorName] = useState<string>('');
  const [isAnonymous, setIsAnonymous] = useState<boolean>(false);
  const [email, setEmail] = useState<string>('');
  const [message, setMessage] = useState<string>('');

  const [paymentState, setPaymentState] = useState<PaymentState>('IDLE');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingTxId, setPendingTxId] = useState<string | null>(null);

  // Vérification périodique du statut en cas de push USSD direct sur le téléphone
  useEffect(() => {
    if (paymentState !== 'WAITING_PHONE' || !pendingTxId) return;

    let attempts = 0;
    const maxAttempts = 40; // ~2 minutes (40 x 3s)

    const interval = setInterval(async () => {
      attempts += 1;
      try {
        const res = await fetch(
          `/api/donate/status?transaction_id=${encodeURIComponent(pendingTxId)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;

        const data = await res.json();
        if (data.status === 'COMPLETED') {
          clearInterval(interval);
          setPaymentState('SUCCESS');
        } else if (data.status === 'FAILED') {
          clearInterval(interval);
          setErrorMessage('Le paiement a été refusé ou annulé sur le téléphone.');
          setPaymentState('FAILED');
        } else if (attempts >= maxAttempts) {
          clearInterval(interval);
          setErrorMessage(
            'Délai de confirmation dépassé. Si vous avez validé sur votre téléphone, votre don sera mis à jour automatiquement.'
          );
          setPaymentState('FAILED');
        }
      } catch {
        // Ignorer une erreur réseau temporaire pendant le polling
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [paymentState, pendingTxId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    const numericAmount = Number(amount);
    if (Number.isNaN(numericAmount) || numericAmount < 200) {
      setErrorMessage('Le montant minimum du don est de 200 FCFA.');
      return;
    }

    if (!phone.trim()) {
      setErrorMessage('Veuillez saisir votre numéro Mobile Money.');
      return;
    }

    if (provider === 'orange_ci' && !otp.trim()) {
      setErrorMessage('Composez #144*82# sur votre téléphone et saisissez le code OTP reçu.');
      return;
    }

    setPaymentState('SUBMITTING');

    try {
      const res = await fetch('/api/donate/financial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: numericAmount,
          donorName: isAnonymous ? 'Anonyme' : donorName.trim(),
          isAnonymous,
          email: email.trim() || undefined,
          phone: phone.trim(),
          provider,
          message: message.trim() || undefined,
          otp: provider === 'orange_ci' ? otp.trim() : undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || 'Une erreur est survenue lors de l’initiation du don.');
        setPaymentState('IDLE');
        return;
      }

      // Si l'opérateur renvoie une URL directe (ex: ouverture application Wave / lien paiement)
      if (data.payment_url) {
        window.location.href = data.payment_url;
        return;
      }

      // Sinon, push USSD direct sur le téléphone -> on attend la validation
      setPendingTxId(data.transaction_id);
      setPaymentState('WAITING_PHONE');
    } catch {
      setErrorMessage('Impossible de joindre le serveur. Vérifiez votre connexion internet.');
      setPaymentState('IDLE');
    }
  }

  function resetForm() {
    setPaymentState('IDLE');
    setErrorMessage(null);
    setPendingTxId(null);
    setOtp('');
  }

  if (paymentState === 'WAITING_PHONE') {
    return (
      <div className="max-w-lg mx-auto rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center shadow-sm">
        <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-amber-500 border-t-transparent" />
        <h3 className="text-lg font-semibold text-gray-900">
          Validez le paiement sur votre téléphone
        </h3>
        <p className="mt-2 text-sm text-gray-700">
          Une demande de paiement de <strong>{Number(amount).toLocaleString('fr-FR')} FCFA</strong> a
          été envoyée au numéro <strong>{phone}</strong>.
        </p>
        <p className="mt-1 text-xs text-gray-500">
          Référence : {pendingTxId}
        </p>
        <button
          type="button"
          onClick={resetForm}
          className="mt-5 text-sm font-medium text-gray-600 underline hover:text-gray-900"
        >
          Annuler ou modifier le numéro
        </button>
      </div>
    );
  }

  if (paymentState === 'SUCCESS') {
    return (
      <div className="max-w-lg mx-auto rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center shadow-sm">
        <h3 className="text-xl font-bold text-emerald-900">
          Merci pour votre don !
        </h3>
        <p className="mt-2 text-sm text-emerald-800">
          Votre contribution de <strong>{Number(amount).toLocaleString('fr-FR')} FCFA</strong> en
          faveur de la Fondation An-Noor a bien été confirmée.
        </p>
        {pendingTxId && (
          <p className="mt-1 text-xs text-emerald-700">Référence : {pendingTxId}</p>
        )}
        <button
          type="button"
          onClick={resetForm}
          className="mt-5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Faire un autre don
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-lg mx-auto space-y-5 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"
    >
      <div>
        <h2 className="text-xl font-bold text-gray-900">Faire un don</h2>
        <p className="text-sm text-gray-500">
          Paiement Mobile Money sécurisé (Côte d&apos;Ivoire)
        </p>
      </div>

      {errorMessage && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {errorMessage}
        </div>
      )}

      {/* Montants prédéfinis + champ libre */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Montant du don (FCFA)
        </label>
        <div className="grid grid-cols-5 gap-2 mb-2">
          {PRESET_AMOUNTS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setAmount(String(preset))}
              className={`rounded-lg border py-2 text-xs font-semibold transition ${
                Number(amount) === preset
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {preset.toLocaleString('fr-FR')}
            </button>
          ))}
        </div>
        <input
          type="number"
          min={200}
          step={50}
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Minimum 200 FCFA"
          className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
        />
      </div>

      {/* Choix de l'opérateur */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Opérateur Mobile Money
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          {PROVIDERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setProvider(item.id);
                setErrorMessage(null);
              }}
              className={`rounded-xl border p-3 text-left transition ${
                provider === item.id
                  ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <div className="text-sm font-semibold text-gray-900">{item.label}</div>
              <div className="text-xs text-gray-500">{item.hint}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Numéro de téléphone */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Numéro Mobile Money (CI)
        </label>
        <input
          type="tel"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Ex: 0788324394"
          className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
        />
      </div>

      {/* Champ OTP spécifique Orange Money CI */}
      {provider === 'orange_ci' && (
        <div className="rounded-xl border border-orange-200 bg-orange-50 p-3.5">
          <label className="block text-sm font-medium text-orange-900 mb-1">
            Code OTP Orange Money
          </label>
          <p className="text-xs text-orange-800 mb-2">
            Composez <strong>#144*82#</strong> sur votre téléphone Orange pour obtenir votre code
            temporaire.
          </p>
          <input
            type="text"
            required
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            placeholder="Saisissez le code OTP reçu"
            className="w-full rounded-lg border border-orange-300 bg-white px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
          />
        </div>
      )}

      {/* Identité du donateur */}
      <div className="space-y-3">
        <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={isAnonymous}
            onChange={(e) => setIsAnonymous(e.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
          />
          Faire un don anonyme
        </label>

        {!isAnonymous && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nom complet
            </label>
            <input
              type="text"
              value={donorName}
              onChange={(e) => setDonorName(e.target.value)}
              placeholder="Votre nom et prénom"
              className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Email (optionnel, pour le reçu)
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="exemple@email.com"
            className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Message de soutien (optionnel)
          </label>
          <textarea
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Un mot d'encouragement pour la fondation..."
            className="w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={paymentState === 'SUBMITTING'}
        className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
      >
        {paymentState === 'SUBMITTING'
          ? 'Initiation du paiement...'
          : `Donner ${Number(amount || 0).toLocaleString('fr-FR')} FCFA`}
      </button>
    </form>
  );
}
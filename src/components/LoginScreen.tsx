import React, { useState } from 'react';
import { ArrowRight, AlertCircle, IdCard, Smartphone } from 'lucide-react';

interface LoginScreenProps {
  onLogin: (dni: string) => Promise<void>;
  error: string | null;
  loading: boolean;
}

export function LoginScreen({ onLogin, error, loading }: LoginScreenProps) {
  const [dni, setDni] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const activeError = localError || error;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = dni.trim();
    if (!cleaned) {
      setLocalError(
        'Por favor, escribe tu número de DNI antes de pulsar "Entrar a mi agenda".',
      );
      return;
    }
    setLocalError(null);
    await onLogin(cleaned);
  }

  return (
    <section
      aria-labelledby="acceso-titulo"
      className="mx-auto my-6 max-w-xl rounded-3xl border-4 border-[#006837] bg-white p-6 shadow-lg sm:p-8"
    >
      <div className="mb-6 flex items-center gap-3">
        <div
          aria-hidden="true"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#006837] text-white"
        >
          <IdCard className="h-8 w-8" />
        </div>
        <div>
          <h1 id="acceso-titulo" className="text-2xl font-black text-[#004d28]">
            Accede a tu agenda
          </h1>
          <p className="text-base font-medium text-[#1f2937]">
            Introduce tu DNI para ver tu hotel, actividades y avisos.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <label
            htmlFor="dni-input"
            className="mb-2 block text-lg font-extrabold text-[#111827]"
          >
            Número de DNI (con o sin letra)
          </label>
          <input
            id="dni-input"
            name="dni"
            type="text"
            value={dni}
            onChange={(e) => {
              setDni(e.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder="Ejemplo: 12345678A o 12345678"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-required="true"
            aria-invalid={Boolean(activeError)}
            aria-describedby={activeError ? 'dni-ayuda dni-error' : 'dni-ayuda'}
            className="touch-target w-full rounded-2xl border-3 border-[#006837] bg-white px-4 py-4 text-xl font-bold tracking-wide text-[#111827] placeholder:font-normal placeholder:text-[#4b5563]"
          />
          <p id="dni-ayuda" className="mt-2 text-sm font-medium text-[#1f2937]">
            No importa si pones espacios, guiones, minúsculas o si escribes el
            DNI sin letra: el sistema lo reconoce automáticamente.
          </p>
        </div>

        {activeError && (
          <div
            id="dni-error"
            role="alert"
            aria-live="assertive"
            className="flex items-start gap-3 rounded-2xl border-2 border-[#8b0000] bg-[#fff5f5] p-4 text-[#8b0000]"
          >
            <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
            <p className="text-base font-bold">{activeError}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="touch-target flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-[#004d28] bg-[#006837] px-6 py-4 text-xl font-extrabold text-white shadow-md transition hover:bg-[#004d28] disabled:opacity-60"
        >
          <span>{loading ? 'Buscando tu agenda...' : 'Entrar a mi agenda'}</span>
          <ArrowRight className="h-6 w-6" aria-hidden="true" />
        </button>
      </form>

      <aside
        aria-label="Aviso para usuarios de iPhone"
        className="mt-8 flex items-start gap-3 rounded-2xl border-2 border-[#006837] bg-[#f4f8f5] p-4 text-sm font-semibold text-[#111827]"
      >
        <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-[#004d28]" aria-hidden="true" />
        <p>
          Si usas iPhone, pulsa el botón Compartir de Safari y selecciona
          &apos;Añadir a pantalla de inicio&apos; para recibir los avisos sonoros
        </p>
      </aside>
    </section>
  );
}

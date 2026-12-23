'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Login failed');
        return;
      }
      router.push(data.user.role === 'ADMIN' ? '/admin' : '/customer');
      router.refresh();
    } catch {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-navy p-4">
      {/* Background photo */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/login-bg.png"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover"
      />
      {/* Dark overlay to keep text & form readable */}
      <div className="absolute inset-0 bg-gradient-to-b from-navy/80 via-navy/70 to-navy/85" />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 w-full max-w-sm overflow-hidden rounded-xl border border-white/15 bg-white/10 p-2 shadow-xl backdrop-blur-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/maersk-banner.jpg"
              alt="Maersk"
              className="h-auto w-full rounded-lg object-cover"
            />
          </div>
          <h1 className="text-2xl font-bold text-white">
            ICT &amp; Delay Prediction System
          </h1>
          <p className="mt-1 text-sm text-blue-100">
            Intelligent Container Tracking &amp; Delay Prediction
          </p>
          <p className="mt-2 text-xs text-blue-200/70">
            Academic Maersk prototype — simulated data
          </p>
        </div>

        <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-white/95 p-6 shadow-2xl backdrop-blur">
          <label className="mb-1 block text-sm font-medium text-navy">Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@maersk-demo.id"
            className="mb-4 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-100"
            required
          />
          <label className="mb-1 block text-sm font-medium text-navy">Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="mb-4 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-100"
            required
          />
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-primary py-2.5 text-sm font-bold text-white shadow-md hover:bg-primary-700 disabled:opacity-60"
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="mt-4 rounded-xl border border-white/15 bg-navy/60 p-4 text-xs text-blue-100 shadow backdrop-blur-sm">
          <div className="mb-2 font-semibold text-white">Demo accounts (seeded)</div>
          <div>
            <span className="font-medium text-primary-100">Admin:</span>{' '}
            admin@maersk-demo.id / admin123
          </div>
          <div className="mt-1">
            <span className="font-medium text-primary-100">Customer:</span>{' '}
            customer1@maersk-demo.id / customer123
          </div>
        </div>
      </div>
    </div>
  );
}
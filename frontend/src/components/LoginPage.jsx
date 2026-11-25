import { useState } from 'react'
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/lib/use-auth'
import { getAuthErrorMessage } from '@/lib/auth-error'

export default function LoginPage() {
  const { authenticate } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // async function handleSubmit(event) {
  //   event.preventDefault()
  //   setError('')
  //   setSubmitting(true)

  //   try {
  //     await authenticate('login', { email, password })
  //   } 

  //   catch (requestError) {
  //     console.error('[Login Error]', requestError)
  //     setError(getAuthErrorMessage(requestError, 'login'))
  //   } finally {
  //     setSubmitting(false)
  //   }
  // }

  async function handleSubmit(event) {
    event.preventDefault();

    if (submitting) return;

    setError('');
    setSubmitting(true);

    try {
      await authenticate('login', {
        email: email.trim().toLowerCase(),
        password,
      });
    } catch (requestError) {
      console.error('[Login Error]', {
        message: requestError.message,
        status: requestError.response?.status ?? requestError.status,
        code: requestError.code,
        name: requestError.name,
      });

      setError(getAuthErrorMessage(requestError, 'login'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/40 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
        <div className="mb-7 flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ShieldCheck className="size-5" />
          </div>
          <div>
            <h1 className="font-semibold">Codebase Intelligence</h1>
            <p className="text-sm text-muted-foreground">
              Software Risk Analysis Platform
            </p>
          </div>
        </div>

        <h2 className="text-2xl font-semibold tracking-tight">
          Welcome back
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Sign in to continue to your workspace.
        </p>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <Label htmlFor="login-email">Email</Label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="login-password">Password</Label>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                maxLength={72}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="pr-10"
                required
              />
              <button
                type="button"
                className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword
                  ? <Eye className="size-4" aria-hidden="true" />
                  : <EyeOff className="size-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {error && (
            <div
              className="flex items-start gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3"
              role="alert"
              aria-live="polite"
            >
              <div className="mt-0.5 shrink-0">
                <ShieldCheck className="size-4 text-destructive" />
              </div>

              <p className="text-sm leading-5 text-destructive">
                {error}
              </p>
            </div>
          )}

          <Button className="w-full gap-2" type="submit" disabled={submitting}>
            {submitting ? 'Please wait...' : 'Sign in'}
            {!submitting && <ArrowRight className="size-4" />}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          New to Codebase Intelligence?{' '}
          <a
            className="font-medium text-foreground underline-offset-4 hover:underline"
            href="/signup"
          >
            Create an account
          </a>
        </p>
      </section>
    </main>
  )
}

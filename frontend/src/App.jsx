import './App.css'
import LandingPage from './pages/LandingPage'
import GuestAnalysisPage from './pages/GuestAnalysisPage'
import { Button } from '@/components/ui/button'
import { ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import LoginPage from './components/LoginPage'
import SignupPage from './components/SignupPage'
import AdminDashboard from './components/layout/AdminDashboard'
import DashboardLayout from './components/layout/Dashboard'
import CodeAnalysis from './components/CodeAnalysis'
import RepositoryWorkspace from './components/RepositoryWorkspace'
import { apiRequest } from './lib/api'
import { useAuth } from './lib/use-auth'
import UserProfile from './pages/Profile';
import AdminProfile from './pages/AdminProfile';
import Settings from './pages/Settings';
import CodeAnalysisPage from './components/CodeAnalysisPage'
import RiskReportsPage from './components/RiskReportsPage'
import DependencyAnalysisPage from './components/DependencyAnalysisPage'
import DeveloperOwnershipAnalysisPage from './components/DeveloperOwnershipAnalysisPage'
import FileSizeAnalysisPage from './components/FileSizeAnalysisPage'
import BugHistoryAnalysisPage from './components/BugHistoryAnalysisPage'

function App() {
  const { user, loading, error, refresh, signOut, syncProfile } = useAuth()
  const [signOutError, setSignOutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const [pathname, setPathname] = useState(window.location.pathname)
  const [repositoryState, setRepositoryState] = useState({
    userId: null,
    repositories: [],
    error: '',
  })
  const [repositoryJustAdded, setRepositoryJustAdded] = useState(false);

  useEffect(() => {
    function handlePopState() {
      setPathname(window.location.pathname)
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    let active = true
    if (user?.role !== 'user') return undefined

    apiRequest('/api/repositories')
      .then(({ repositories: savedRepositories }) => {
        if (active) {
          setRepositoryState((current) => {
            const recentRepositories = current.userId === user.id ? current.repositories : []
            const mergedRepositories = [
              ...recentRepositories,
              ...savedRepositories.filter((saved) => !recentRepositories.some(
                (recent) => recent.fullName.toLowerCase() === saved.fullName.toLowerCase(),
              )),
            ]
            return { userId: user.id, repositories: mergedRepositories, error: '' }
          })
        }
      })
      .catch((requestError) => {
        if (active) {
          setRepositoryState((current) => ({
            userId: user.id,
            repositories: current.userId === user.id ? current.repositories : [],
            error: requestError.message,
          }))
        }
      })

    return () => {
      active = false
    }
  }, [user?.id, user?.role])

  const navigate = useCallback((path) => {
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path)
    }
    setPathname(path)
  }, [])

  const currentUserId = user?.id
  const rememberRepository = useCallback((repository) => {
    if (!currentUserId) return;

    setRepositoryState((current) => {
      const previousRepositories =
        current.userId === currentUserId
          ? current.repositories
          : [];

      const alreadyExists = previousRepositories.some(
        (item) =>
          item.fullName.toLowerCase() ===
          repository.fullName.toLowerCase(),
      );

      if (!alreadyExists) {
        setRepositoryJustAdded(true);
      }

      return {
        userId: currentUserId,
        repositories: [
          repository,
          ...previousRepositories.filter(
            (item) =>
              item.fullName.toLowerCase() !==
              repository.fullName.toLowerCase(),
          ),
        ],
        error: '',
      };
    });
  }, [currentUserId]);

  const repositories = repositoryState.userId === user?.id
    ? repositoryState.repositories
    : []
  const repositoriesLoading = user?.role === 'user' && repositoryState.userId !== user.id
  const repositoriesError = repositoryState.userId === user?.id ? repositoryState.error : ''

  let repositoryRoute = null
  let dependencyRoute = null
  let developerRoute = null
  let fileSizeRoute = null
  let bugHistoryRoute = null
  const routeParts = pathname.split('/').filter(Boolean)
  if (routeParts.length === 3 && routeParts[0] === 'repositories') {
    try {
      repositoryRoute = {
        owner: decodeURIComponent(routeParts[1]),
        repo: decodeURIComponent(routeParts[2]),
      }
    } catch {
      repositoryRoute = null
    }
  }
  if (routeParts.length === 3 && routeParts[0] === 'dependency-analysis') {
    try {
      dependencyRoute = {
        owner: decodeURIComponent(routeParts[1]),
        repo: decodeURIComponent(routeParts[2]),
      }
    } catch {
      dependencyRoute = null
    }
  }
  if (routeParts.length === 3 && routeParts[0] === 'developer-ownership') {
    try {
      developerRoute = {
        owner: decodeURIComponent(routeParts[1]),
        repo: decodeURIComponent(routeParts[2]),
      }
    } catch {
      developerRoute = null
    }
  }
  if (routeParts.length === 3 && routeParts[0] === 'file-size') {
    try {
      fileSizeRoute = {
        owner: decodeURIComponent(routeParts[1]),
        repo: decodeURIComponent(routeParts[2]),
      }
    } catch {
      fileSizeRoute = null
    }
  }
  if (routeParts.length === 3 && routeParts[0] === 'bug-history') {
    try {
      bugHistoryRoute = {
        owner: decodeURIComponent(routeParts[1]),
        repo: decodeURIComponent(routeParts[2]),
      }
    } catch {
      bugHistoryRoute = null
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-4">
        <p className="text-sm text-muted-foreground">Checking your session...</p>
      </main>
    )
  }

  // if (error) {
  //   return (
  //     <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-4 text-center">
  //       <p className="max-w-md text-sm text-destructive" role="alert">{error}</p>
  //       <Button type="button" onClick={refresh}>Try again</Button>
  //     </main>
  //   )
  // }

    if (error) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-4 text-center">
        <div className="w-full max-w-md space-y-3 rounded-xl border bg-card p-6 shadow-sm">
          <ShieldCheck className="mx-auto size-8 text-muted-foreground" />

          <h2 className="text-lg font-semibold">
            We're having trouble connecting
          </h2>

          <p className="text-sm leading-6 text-muted-foreground">
            We couldn't check your account right now.
            Please check your internet connection and try again.
          </p>

          <Button type="button" onClick={refresh} className="w-full">
            Try again
          </Button>
        </div>
      </main>
    )
  }

  // if (!user) {
  //   return window.location.pathname === '/signup' ? <SignupPage /> : <LoginPage />
  // }

  if (!user) {
    if (pathname === '/signup') {
      return <SignupPage />
    }

    if (pathname === '/login') {
      return <LoginPage />
    }

    if (pathname === '/guest') {
      return <GuestAnalysisPage onNavigate={navigate} />
    }

    // All other public URLs show the landing page by default.
    return <LandingPage onNavigate={navigate} />
  }

  async function handleSignOut() {
    if (signingOut) return;

    setSigningOut(true);
    setSignOutError('');

    try {
      await signOut();
      // window.history.replaceState(null, '', '/login');

      window.history.replaceState(null, '', '/')
      setPathname('/')
    } catch (requestError) {
      setSignOutError(requestError.message || 'Unable to sign out. Please try again.');
    } finally {
      setSigningOut(false);
    }
  }

  const ProfilePage = user.role === 'admin' ? AdminProfile : UserProfile;

  return (
    <DashboardLayout
      role={user.role}
      user={user}
      onSignOut={handleSignOut}
      signingOut={signingOut}
      currentPath={pathname}
      repositories={user.role === 'user' ? repositories : []}
      onNavigate={navigate}
    >
      {signOutError && (
        <p className="px-4 pt-4 text-sm text-destructive sm:px-8" role="alert">
          {signOutError}
        </p>
      )}

      {pathname === '/profile' ? (
       <ProfilePage key={user.id} onNavigate={navigate} onSaved={syncProfile} />
      ) : pathname === '/settings' ? (
        <Settings role={user.role} />

      ) : (pathname === '/code-analysis' || pathname === '/analysis') && user.role === 'user' ? (
        <CodeAnalysisPage
          repositories={repositories}
          repositoriesLoading={repositoriesLoading}
          repositoriesError={repositoriesError}
          onNavigate={navigate}
        />
      ) : pathname === '/risk-reports' && user.role === 'user' ? (
        <RiskReportsPage
          repositories={repositories}
          repositoriesLoading={repositoriesLoading}
          repositoriesError={repositoriesError}
          onNavigate={navigate}
        />
      ) : dependencyRoute && user.role === 'user' ? (
        <DependencyAnalysisPage
          key={`${dependencyRoute.owner}/${dependencyRoute.repo}`}
          owner={dependencyRoute.owner}
          repo={dependencyRoute.repo}
          onNavigate={navigate}
        />

      ) : developerRoute && user.role === 'user' ? (
        <DeveloperOwnershipAnalysisPage
          key={`${developerRoute.owner}/${developerRoute.repo}`}
          owner={developerRoute.owner}
          repo={developerRoute.repo}
          onNavigate={navigate}
        />

      ) : fileSizeRoute && user.role === 'user' ? (
        <FileSizeAnalysisPage
          key={`${fileSizeRoute.owner}/${fileSizeRoute.repo}`}
          owner={fileSizeRoute.owner}
          repo={fileSizeRoute.repo}
          onNavigate={navigate}
        />

      ) : bugHistoryRoute && user.role === 'user' ? (
        <BugHistoryAnalysisPage
          key={`${bugHistoryRoute.owner}/${bugHistoryRoute.repo}`}
          owner={bugHistoryRoute.owner}
          repo={bugHistoryRoute.repo}
          onNavigate={navigate}
        />

      ) : pathname === '/login' || pathname === '/signup' ? (
        <RepositoryWorkspace
          repositoryRoute={repositoryRoute}
          showRepositoryList={pathname === '/repositories'}
          repositories={repositories}
          repositoriesLoading={repositoriesLoading}
          repositoriesError={repositoriesError}
          onRepositoryFetched={rememberRepository}
          onNavigate={navigate}
        />
      ) : user.role === 'user' ? (
        <RepositoryWorkspace
          repositoryRoute={repositoryRoute}
          showRepositoryList={pathname === '/repositories'}
          repositories={repositories}
          repositoriesLoading={repositoriesLoading}
          repositoriesError={repositoriesError}
          onRepositoryFetched={rememberRepository}
          onNavigate={navigate}
        />
      ) : (
        <AdminDashboard />
      )}
    </DashboardLayout>
  )
}

export default App

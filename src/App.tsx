import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  Archive, ArrowDownUp, BadgePlus, BookOpen, Check, ChevronDown, CircleHelp,
  Clock3, Filter, Gamepad2, Grid2X2, LogOut, MapPin, Menu, Plus, Search,
  Settings2, ShieldCheck, Sparkles, Users, X,
} from 'lucide-react'
import { coverStyles, sampleGames } from './data'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import type { Game, GameDraft, UserProfile } from './types'

type LookupGame = Omit<GameDraft, 'location'> & {
  catalogId?: string
  summaryOnly?: boolean
  approximate?: boolean
}
type AuthMode = 'sign-in' | 'sign-up' | 'recover'
type ViewMode = 'shelf' | 'admin'

const localKey = 'mygameshelf.demo.games'
const emptyDraft: LookupGame = {
  title: '', publisher: '', genre: '', minPlayers: 1, maxPlayers: 4,
  minMinutes: 30, maxMinutes: 60, yearPublished: null, description: '', imageUrl: null, barcode: null,
}

function getAuthRedirectUrl() {
  return new URL(window.location.pathname, window.location.origin).toString()
}

function readDemoGames(): Game[] {
  try {
    const stored = localStorage.getItem(localKey)
    return stored ? JSON.parse(stored) as Game[] : sampleGames
  } catch {
    return sampleGames
  }
}

function App() {
  const [session, setSession] = useState<{ id: string; email?: string } | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [games, setGames] = useState<Game[]>(() => readDemoGames())
  const [demoMode, setDemoMode] = useState(!isSupabaseConfigured)
  const [authMode, setAuthMode] = useState<AuthMode>('sign-in')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [confirmationPending, setConfirmationPending] = useState(false)
  const [view, setView] = useState<ViewMode>('shelf')
  const [query, setQuery] = useState('')
  const [genreFilter, setGenreFilter] = useState('All genres')
  const [playerFilter, setPlayerFilter] = useState('Any player count')
  const [publisherFilter, setPublisherFilter] = useState('All publishers')
  const [sortOrder, setSortOrder] = useState('Recently added')
  const [addOpen, setAddOpen] = useState(false)
  const [addMode, setAddMode] = useState<'search' | 'scan' | 'manual'>('search')
  const [lookupText, setLookupText] = useState('')
  const [lookupResults, setLookupResults] = useState<LookupGame[]>([])
  const [lookupBusy, setLookupBusy] = useState(false)
  const [draft, setDraft] = useState<LookupGame>(emptyDraft)
  const [saveBusy, setSaveBusy] = useState(false)
  const [mustChangePassword, setMustChangePassword] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [adminUsers, setAdminUsers] = useState<Array<{ id: string; email: string; username: string; role: string }>>([])
  const [adminPassword, setAdminPassword] = useState('')
  const [adminTarget, setAdminTarget] = useState('')
  const [appTitle, setAppTitle] = useState('MyGameShelf')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const deferredQuery = useDeferredValue(query)

  useEffect(() => {
    if (!supabase) return
    supabase.from('app_settings').select('value').eq('key', 'site').maybeSingle().then(({ data }) => {
      const title = data?.value?.app_title
      if (typeof title === 'string' && title.trim()) setAppTitle(title)
    })
    supabase.auth.getSession().then(({ data }) => {
      const current = data.session?.user
      setSession(current ? { id: current.id, email: current.email } : null)
      if (current) void loadAccount(current.id)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const current = nextSession?.user
      setSession(current ? { id: current.id, email: current.email } : null)
      if (current) window.setTimeout(() => void loadAccount(current.id), 0)
      else {
        setProfile(null)
        setGames(readDemoGames())
      }
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (demoMode) localStorage.setItem(localKey, JSON.stringify(games))
  }, [demoMode, games])

  async function loadAccount(userId: string) {
    if (!supabase) return
    const [profileResult, gamesResult] = await Promise.all([
      supabase.from('profiles').select('username, role, must_change_password').eq('id', userId).single(),
      supabase.from('games').select('*').order('created_at', { ascending: false }),
    ])
    if (profileResult.data) {
      setProfile(profileResult.data as UserProfile)
      setMustChangePassword(profileResult.data.must_change_password)
    }
    if (gamesResult.data) setGames(gamesResult.data.map(fromDatabaseGame))
  }

  const genres = useMemo(() => ['All genres', ...new Set(games.map((game) => game.genre).filter(Boolean))], [games])
  const publishers = useMemo(() => ['All publishers', ...new Set(games.map((game) => game.publisher).filter(Boolean))], [games])
  const visibleGames = useMemo(() => {
    const search = deferredQuery.trim().toLowerCase()
    return games.filter((game) => {
      const matchesText = !search || [game.title, game.genre, game.publisher, game.description, game.location]
        .some((value) => value?.toLowerCase().includes(search))
      const matchesGenre = genreFilter === 'All genres' || game.genre === genreFilter
      const matchesPublisher = publisherFilter === 'All publishers' || game.publisher === publisherFilter
      const playerCount = playerFilter === 'Any player count' ? null : Number(playerFilter)
      const matchesPlayers = playerCount === null || (game.minPlayers <= playerCount && game.maxPlayers >= playerCount)
      return matchesText && matchesGenre && matchesPublisher && matchesPlayers
    }).sort((a, b) => sortOrder === 'Title A–Z'
      ? a.title.localeCompare(b.title)
      : new Date(b.ownedSince).getTime() - new Date(a.ownedSince).getTime())
  }, [deferredQuery, games, genreFilter, playerFilter, publisherFilter, sortOrder])

  async function handleAuth(event: FormEvent) {
    event.preventDefault()
    setMessage('')
    if (!supabase) {
      setMessage('Connect Supabase to create an account. You can still explore the demo shelf.')
      return
    }
    if (authMode === 'recover') {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: getAuthRedirectUrl() })
      setMessage(error?.message ?? 'Password recovery instructions sent if that email is registered.')
      return
    }
    if (authMode === 'sign-up') {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { username: username.trim() },
          emailRedirectTo: getAuthRedirectUrl(),
        },
      })
      setConfirmationPending(!error)
      setMessage(error?.message ?? 'Account created. Check your email to confirm your address.')
      return
    }
    const { data, error } = await supabase.functions.invoke('account-auth', {
      body: { username: username.trim(), password },
    })
    if (error || !data?.session?.access_token || !data?.session?.refresh_token) {
      let signInMessage = error?.message ?? 'Invalid username or password.'
      if (error && 'context' in error && error.context instanceof Response) {
        try {
          const errorBody = await error.context.clone().json() as { error?: string; message?: string }
          signInMessage = errorBody.error ?? errorBody.message ?? signInMessage
        } catch {
          signInMessage = error.message
        }
      }
      if (signInMessage === 'Invalid username or password.') {
        signInMessage = 'Invalid username or password. Sign in with your username, not your email, and confirm your email address if prompted.'
      }
      setMessage(signInMessage)
      return
    }
    const { error: sessionError } = await supabase.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    })
    if (sessionError) setMessage(sessionError.message)
  }

  async function resendConfirmation() {
    if (!supabase) return
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: getAuthRedirectUrl() },
    })
    setMessage(error?.message ?? 'A new confirmation email has been sent.')
  }

  async function startDemo() {
    setDemoMode(true)
    setSession({ id: 'demo', email: 'demo@mygameshelf.local' })
    setProfile({ username: 'shelf explorer', role: 'user', must_change_password: false })
    setGames(readDemoGames())
    setMessage('')
  }

  async function signOut() {
    if (supabase && session?.id !== 'demo') await supabase.auth.signOut()
    setDemoMode(!isSupabaseConfigured)
    setSession(null)
    setProfile(null)
    setView('shelf')
  }

  async function lookupGames(kind: 'search' | 'barcode' | 'details', value: string): Promise<LookupGame[] | null> {
    if (!value.trim()) return null
    if (!supabase || !session || session.id === 'demo') {
      setMessage('Online lookup needs a connected Supabase project. Use manual entry in the meantime.')
      return null
    }
    setLookupBusy(true)
    setMessage('')
    const { data, error } = await supabase.functions.invoke('game-lookup', { body: { kind, value: value.trim() } })
    setLookupBusy(false)
    if (error) {
      let lookupMessage = error.message || 'Game lookup failed. You can enter the details manually.'
      if ('context' in error && error.context instanceof Response) {
        try {
          const errorBody = await error.context.clone().json() as { error?: string; message?: string }
          lookupMessage = errorBody.error ?? errorBody.message ?? lookupMessage
        } catch {
          lookupMessage = error.message
        }
      }
      setMessage(lookupMessage)
      return null
    }
    const results = (data?.results ?? []) as LookupGame[]
    if (kind === 'details') return results
    setLookupResults(results)
    if (!results.length) {
      setMessage(kind === 'barcode'
        ? 'No game matched that barcode. Search by title or enter the details manually.'
        : 'No matching games found. Try a different title or enter the details manually.')
    }
    return results
  }

  async function addSelectedGame(game: LookupGame) {
    if (!game.catalogId) {
      await saveGame(game)
      return
    }
    const details = await lookupGames('details', game.catalogId)
    if (!details?.[0]) return
    setLookupResults([])
    await saveGame({ ...details[0], barcode: game.barcode ?? details[0].barcode })
  }

  async function saveGame(game: LookupGame) {
    setSaveBusy(true)
    const normalized = { ...emptyDraft, ...game }
    if (session?.id === 'demo' || !supabase) {
      const newGame: Game = { ...normalized, id: crypto.randomUUID(), ownedSince: new Date().toISOString(), location: 'Unassigned' }
      setGames((previous) => [newGame, ...previous])
      setSaveBusy(false)
      setAddOpen(false)
      setLookupResults([])
      setDraft(emptyDraft)
      setMessage('Game added to your demo shelf. It is saved in this browser only.')
      return
    }
    const { data, error } = await supabase.from('games').insert(toDatabaseGame(normalized)).select('*').single()
    setSaveBusy(false)
    if (error) {
      setMessage(error.message)
      return
    }
    setGames((previous) => [fromDatabaseGame(data), ...previous])
    setAddOpen(false)
    setLookupResults([])
    setDraft(emptyDraft)
  }

  async function removeGame(gameId: string) {
    if (session?.id !== 'demo' && supabase) {
      const { error } = await supabase.from('games').delete().eq('id', gameId)
      if (error) {
        setMessage(error.message)
        return
      }
    }
    setGames((previous) => previous.filter((game) => game.id !== gameId))
  }

  async function changeOwnPassword(event: FormEvent) {
    event.preventDefault()
    if (!supabase || newPassword.length < 12) {
      setMessage('Use a password with at least 12 characters.')
      return
    }
    const { error } = await supabase.functions.invoke('admin-users', {
      body: { action: 'complete-password-change', password: newPassword },
    })
    if (error) {
      setMessage(error.message)
      return
    }
    setMustChangePassword(false)
    setNewPassword('')
    setMessage('Password updated.')
  }

  async function openAdmin() {
    setView('admin')
    if (!supabase || !session || profile?.role !== 'admin') return
    const { data, error } = await supabase.functions.invoke('admin-users', { body: { action: 'list-users' } })
    if (error) setMessage(error.message)
    else {
      setAdminUsers(data.users ?? [])
      setAppTitle(data.settings?.app_title ?? 'MyGameShelf')
    }
  }

  async function adminAction(action: string) {
    if (!supabase) return
    const payload = action === 'reset-password'
      ? { action, user_id: adminTarget, password: adminPassword }
      : { action: 'update-settings', settings: { app_title: appTitle } }
    const { error } = await supabase.functions.invoke('admin-users', { body: payload })
    setMessage(error?.message ?? (action === 'reset-password' ? 'Temporary password set. The user must change it at next sign-in.' : 'Site settings saved.'))
    setAdminPassword('')
  }

  function openAdd(mode: 'search' | 'scan' | 'manual' = 'search') {
    setAddMode(mode)
    setLookupText('')
    setLookupResults([])
    setDraft(emptyDraft)
    setMessage('')
    setAddOpen(true)
  }

  const isLoggedIn = Boolean(session)
  const needsPasswordChange = mustChangePassword && session?.id !== 'demo'

  if (!isLoggedIn) {
    return (
      <main className="auth-page">
        <div className="auth-art" aria-hidden="true"><div className="art-stamp">YOUR<br />GAME<br />NIGHT<br /><span>STARTS<br />HERE</span></div><div className="art-caption">GAMES THAT<br />BRING US<br />TOGETHER.</div></div>
        <section className="auth-panel">
          <div className="brand"><span className="brand-mark"><Grid2X2 size={19} /></span><span>{appTitle}</span></div>
          <div className="auth-content">
            <p className="eyebrow">A HOME FOR YOUR COLLECTION</p>
            <h1>{authMode === 'sign-up' ? 'Start your shelf.' : authMode === 'recover' ? 'Reset your password.' : 'Keep game night close.'}</h1>
            <p className="auth-intro">Every box, every favorite, all in one place.</p>
            <form className="auth-form" onSubmit={handleAuth}>
              {(authMode === 'sign-up' || authMode === 'sign-in') && <label>Username<input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required minLength={3} /></label>}
              {(authMode === 'sign-up' || authMode === 'recover') && <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => { setEmail(event.target.value); setConfirmationPending(false) }} required /></label>}
              {authMode !== 'recover' && <label>Password<input type="password" autoComplete={authMode === 'sign-in' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={authMode === 'sign-up' ? 12 : 1} /></label>}
              <button className="button button-primary auth-submit" type="submit">{authMode === 'sign-up' ? 'Create account' : authMode === 'recover' ? 'Send recovery email' : 'Sign in'}<ChevronDown size={16} className="button-arrow" /></button>
            </form>
            {message && <p className="inline-message" role="status">{message}</p>}
            <div className="auth-links">
              {authMode === 'sign-in' && <><button onClick={() => setAuthMode('recover')}>Forgot password?</button><span>·</span><button onClick={() => setAuthMode('sign-up')}>Create an account</button></>}
              {authMode !== 'sign-in' && <button onClick={() => setAuthMode('sign-in')}>Back to sign in</button>}
            </div>
            {authMode === 'sign-up' && confirmationPending && <button className="demo-link" onClick={() => void resendConfirmation()}>Resend confirmation email</button>}
            <button className="demo-link" onClick={() => void startDemo()}><Sparkles size={15} /> Explore the demo shelf</button>
            {!isSupabaseConfigured && <p className="setup-note"><CircleHelp size={15} /> Supabase setup is needed for accounts and cloud storage.</p>}
          </div>
          <footer className="auth-footer">A little more shelf space for the things you love.</footer>
        </section>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''}`}>
        <div className="brand sidebar-brand"><span className="brand-mark"><Grid2X2 size={18} /></span><span>{appTitle}</span></div>
        <div className="side-label">COLLECTION</div>
        <button className={`nav-item ${view === 'shelf' ? 'nav-active' : ''}`} onClick={() => { setView('shelf'); setMobileMenuOpen(false) }}><BookOpen size={17} /> My shelf <span className="nav-count">{games.length}</span></button>
        {profile?.role === 'admin' && <><div className="side-label side-label-spaced">MANAGE</div><button className={`nav-item ${view === 'admin' ? 'nav-active' : ''}`} onClick={() => { void openAdmin(); setMobileMenuOpen(false) }}><ShieldCheck size={17} /> Admin</button></>}
        <div className="sidebar-bottom">
          <div className="storage-note"><div className="storage-icon"><Archive size={16} /></div><div><strong>{demoMode || session?.id === 'demo' ? 'Demo shelf' : 'Your collection'}</strong><span>{demoMode || session?.id === 'demo' ? 'Saved on this device' : 'Private to your account'}</span></div></div>
          <button className="account-row" onClick={() => void signOut()}><span className="avatar">{(profile?.username ?? session?.email ?? 'G').slice(0, 1).toUpperCase()}</span><span className="account-name"><strong>{profile?.username ?? session?.email?.split('@')[0] ?? 'Your account'}</strong><small>{profile?.role === 'admin' ? 'Administrator' : 'Account'}</small></span><LogOut size={16} /></button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setMobileMenuOpen((open) => !open)}><Menu size={19} /></button>
          <div className="breadcrumb">COLLECTION <span>/</span> <strong>{view === 'shelf' ? 'MY SHELF' : 'ADMIN'}</strong></div>
          <div className="topbar-right"><span className="sync-indicator"><span /> {demoMode || session?.id === 'demo' ? 'DEMO MODE' : 'SYNCED'}</span><button className="avatar top-avatar" aria-label="Account" onClick={() => void signOut()}>{(profile?.username ?? 'G').slice(0, 1).toUpperCase()}</button></div>
        </header>

        {view === 'shelf' ? <>
          <section className="page-heading">
            <div><p className="eyebrow">YOUR PERSONAL GAME LIBRARY</p><h1>The shelf<span className="heading-period">.</span></h1><p className="heading-copy">All your games, easy to find and ready to play.</p></div>
            <button className="button button-primary add-button" onClick={() => openAdd()}><Plus size={18} /> Add a game</button>
          </section>

          <section className="stats-row" aria-label="Collection summary">
            <div className="stat-item"><span className="stat-icon stat-coral"><Grid2X2 size={17} /></span><div><strong>{games.length}</strong><span>GAMES OWNED</span></div></div>
            <div className="stat-item"><span className="stat-icon stat-blue"><Users size={18} /></span><div><strong>{games.length ? `${Math.min(...games.map((game) => game.minPlayers))}–${Math.max(...games.map((game) => game.maxPlayers))}` : '—'}</strong><span>PLAYER RANGE</span></div></div>
            <div className="stat-item"><span className="stat-icon stat-yellow"><Clock3 size={17} /></span><div><strong>{games.length ? `${Math.round(games.reduce((sum, game) => sum + game.minMinutes, 0) / games.length)} min` : '—'}</strong><span>AVG. PLAY TIME</span></div></div>
            <div className="stat-item stat-last"><span className="stat-icon stat-green"><MapPin size={17} /></span><div><strong>{new Set(games.map((game) => game.location).filter(Boolean)).size || 0}</strong><span>STORAGE SPOTS</span></div></div>
          </section>

          {message && <div className="toast-message" role="status"><span>{message}</span><button aria-label="Dismiss message" onClick={() => setMessage('')}><X size={15} /></button></div>}

          <section className="library-section">
            <div className="section-title-row"><div><h2>All games <span>{visibleGames.length}</span></h2><p>Your collection, at a glance.</p></div><button className="text-button" onClick={() => setSortOrder((current) => current === 'Recently added' ? 'Title A–Z' : 'Recently added')}><ArrowDownUp size={15} /> {sortOrder}</button></div>
            <div className="filter-bar">
              <label className="search-field"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title, publisher, genre..." aria-label="Search games" />{query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={14} /></button>}</label>
              <label className="select-wrap"><Filter size={15} /><select value={genreFilter} onChange={(event) => setGenreFilter(event.target.value)} aria-label="Filter by genre">{genres.map((genre) => <option key={genre}>{genre}</option>)}</select><ChevronDown size={14} /></label>
              <label className="select-wrap select-publisher"><select value={publisherFilter} onChange={(event) => setPublisherFilter(event.target.value)} aria-label="Filter by publisher">{publishers.map((publisher) => <option key={publisher}>{publisher}</option>)}</select><ChevronDown size={14} /></label>
              <label className="select-wrap"><Users size={15} /><select value={playerFilter} onChange={(event) => setPlayerFilter(event.target.value)} aria-label="Filter by player count"><option>Any player count</option>{[1, 2, 3, 4, 5, 6, 7, 8].map((count) => <option key={count} value={count}>{count} players</option>)}</select><ChevronDown size={14} /></label>
            </div>

            {visibleGames.length ? <div className="game-grid">{visibleGames.map((game, index) => <GameCard key={game.id} game={game} index={index} onRemove={() => void removeGame(game.id)} />)}</div> : <div className="empty-state"><div className="empty-mark"><Search size={22} /></div><h3>No games found</h3><p>Try clearing a filter or add a new game to your shelf.</p><button className="button button-secondary" onClick={() => { setQuery(''); setGenreFilter('All genres'); setPublisherFilter('All publishers'); setPlayerFilter('Any player count') }}>Clear filters</button></div>}
          </section>
        </> : <AdminView users={adminUsers} appTitle={appTitle} setAppTitle={setAppTitle} target={adminTarget} setTarget={setAdminTarget} password={adminPassword} setPassword={setAdminPassword} onSavePassword={() => void adminAction('reset-password')} onSaveSettings={() => void adminAction('update-settings')} />}

        <footer className="page-footer"><span>MYGAMESHELF</span><span>Data from <a href="https://theboardgamedb.com" target="_blank" rel="noreferrer">theboardgamedb.com</a></span><span>Made for the next game night.</span></footer>
      </main>

      {message && view === 'admin' && <div className="toast-message admin-toast" role="status"><span>{message}</span><button aria-label="Dismiss message" onClick={() => setMessage('')}><X size={15} /></button></div>}
      {needsPasswordChange && <Modal title="Update your password" subtitle="Your administrator issued a temporary password. Set a new one to continue." onClose={() => undefined} closeable={false}><form className="stacked-form" onSubmit={changeOwnPassword}><label>New password<input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={12} required /></label><small>Use at least 12 characters.</small><button className="button button-primary" type="submit">Update password</button>{message && <p className="inline-message">{message}</p>}</form></Modal>}
      {addOpen && <AddGameModal mode={addMode} setMode={setAddMode} lookupText={lookupText} setLookupText={setLookupText} results={lookupResults} busy={lookupBusy} draft={draft} setDraft={setDraft} saveBusy={saveBusy} onLookup={(kind, value) => void lookupGames(kind, value)} onSelect={(game) => void addSelectedGame(game)} onSave={(game) => void saveGame(game)} onClose={() => setAddOpen(false)} message={message} />}
    </div>
  )
}

function GameCard({ game, index, onRemove }: { game: Game; index: number; onRemove: () => void }) {
  const coverClass = coverStyles[index % coverStyles.length]
  return <article className="game-card" style={{ animationDelay: `${index * 45}ms` }}>
    <div className={`game-cover ${coverClass}`}>
      {game.imageUrl ? <img src={game.imageUrl} alt={`${game.title} box cover`} loading="lazy" /> : <div className="cover-art"><div className="cover-symbol"><Gamepad2 size={25} strokeWidth={1.5} /></div><span className="cover-type">{game.genre || 'BOARD GAME'}</span><strong>{game.title}</strong><span className="cover-edition">THE GAME COLLECTION</span></div>}
      <span className="cover-year">{game.yearPublished ?? '—'}</span>
      <button className="remove-game" title={`Remove ${game.title}`} aria-label={`Remove ${game.title}`} onClick={onRemove}><X size={15} /></button>
    </div>
    <div className="game-info"><div className="game-title-row"><h3>{game.title}</h3><span className="genre-tag">{game.genre || 'Uncategorized'}</span></div><p className="game-publisher">{game.publisher || 'Publisher not listed'}</p><div className="game-meta"><span><Users size={14} />{game.minPlayers}–{game.maxPlayers}</span><span><Clock3 size={14} />{game.minMinutes === game.maxMinutes ? game.minMinutes : `${game.minMinutes}–${game.maxMinutes}`} min</span></div><div className="game-location"><MapPin size={13} />{game.location || 'Unassigned'}</div></div>
  </article>
}

function AddGameModal({ mode, setMode, lookupText, setLookupText, results, busy, draft, setDraft, saveBusy, onLookup, onSelect, onSave, onClose, message }: {
  mode: 'search' | 'scan' | 'manual'
  setMode: (mode: 'search' | 'scan' | 'manual') => void
  lookupText: string
  setLookupText: (value: string) => void
  results: LookupGame[]
  busy: boolean
  draft: LookupGame
  setDraft: (draft: LookupGame) => void
  saveBusy: boolean
  onLookup: (kind: 'search' | 'barcode', value: string) => void
  onSelect: (game: LookupGame) => void
  onSave: (game: LookupGame) => void
  onClose: () => void
  message: string
}) {
  const [scanError, setScanError] = useState('')
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  useEffect(() => {
    if (mode !== 'scan' || !video) return
    let controls: { stop: () => void } | undefined
    let cancelled = false
    void import('@zxing/browser').then(async ({ BrowserMultiFormatReader }) => {
      if (cancelled) return
      const reader = new BrowserMultiFormatReader()
      try {
        const activeControls = await reader.decodeFromVideoDevice(undefined, video, (result, _error, readerControls) => {
          controls = readerControls
          if (!cancelled && result) {
            const code = result.getText()
            setLookupText(code)
            readerControls.stop()
            onLookup('barcode', code)
          }
        })
        controls = activeControls
        if (cancelled) activeControls.stop()
      } catch (error) {
        if (!cancelled) setScanError(error instanceof Error ? error.message : 'Camera access is not available.')
      }
    }).catch((error: unknown) => {
      if (!cancelled) setScanError(error instanceof Error ? error.message : 'Camera access is not available.')
    })
    return () => {
      cancelled = true
      controls?.stop()
    }
  }, [mode, video])

  const update = (key: keyof LookupGame, value: string | number | null) => setDraft({ ...draft, [key]: value })
  const resultList = results.length > 0 && <div className="lookup-results">{results.map((result, index) => <button className="lookup-result" key={`${result.catalogId}-${index}`} onClick={() => onSelect(result)}><span className={`result-art ${coverStyles[index % coverStyles.length]}`}><Gamepad2 size={18} /></span><span className="result-copy"><strong>{result.title}</strong><small>{result.summaryOnly
    ? `${result.minPlayers}–${result.maxPlayers} players · ${result.yearPublished ?? 'Year unknown'}${result.approximate ? ' · Close match' : ''}`
    : `${result.publisher || 'Publisher unknown'} · ${result.minPlayers}–${result.maxPlayers} players · ${result.minMinutes}–${result.maxMinutes} min`}</small></span><Plus size={17} /></button>)}</div>
  return <Modal title="Add a game" subtitle="Find it online, scan the box, or enter the details yourself." onClose={onClose}>
    <div className="modal-tabs" role="tablist" aria-label="Add game method">
      <button className={mode === 'search' ? 'tab-active' : ''} onClick={() => setMode('search')}><Search size={15} /> Search online</button>
      <button className={mode === 'scan' ? 'tab-active' : ''} onClick={() => setMode('scan')}><BadgePlus size={15} /> Scan barcode</button>
      <button className={mode === 'manual' ? 'tab-active' : ''} onClick={() => setMode('manual')}><Plus size={15} /> Manual entry</button>
    </div>
    {mode === 'search' && <div className="lookup-area"><form className="lookup-form" onSubmit={(event) => { event.preventDefault(); onLookup('search', lookupText) }}><Search size={17} /><input autoFocus value={lookupText} onChange={(event) => setLookupText(event.target.value)} placeholder="Search by game title..." aria-label="Game title" /><button className="button button-primary" disabled={busy || !lookupText.trim()}>{busy ? 'Searching...' : 'Search'}</button></form><p className="lookup-hint">Data from <a href="https://theboardgamedb.com" target="_blank" rel="noreferrer">theboardgamedb.com</a>.</p>{resultList}</div>}
    {mode === 'scan' && <><div className="scanner-area"><div className="scanner-frame"><video ref={setVideo} muted playsInline /><span className="scan-corners" /></div><p>Hold the barcode inside the frame.</p>{scanError && <p className="inline-message">{scanError}</p>}{lookupText && <div className="scan-code"><Check size={15} /> Barcode detected: {lookupText}</div>}{busy && <div className="lookup-loading">Looking up game details...</div>}</div>{resultList}<p className="lookup-hint attribution-hint">Data from <a href="https://theboardgamedb.com" target="_blank" rel="noreferrer">theboardgamedb.com</a>.</p></>}
    {mode === 'manual' && <GameEntryForm draft={draft} update={update} onSave={onSave} saveBusy={saveBusy} />}
    {mode !== 'manual' && message && <p className="inline-message modal-message">{message}</p>}
    {(mode === 'search' || mode === 'scan') && results.length > 0 && <p className="modal-footnote">Choose a result to add it. You can edit details later from your shelf.</p>}
    {mode === 'scan' && <div className="scanner-bottom"><button className="text-button" onClick={() => setMode('manual')}>Enter details manually</button></div>}
  </Modal>
}

function GameEntryForm({ draft, update, onSave, saveBusy }: { draft: LookupGame; update: (key: keyof LookupGame, value: string | number | null) => void; onSave: (game: LookupGame) => void; saveBusy: boolean }) {
  return <form className="game-entry-form" onSubmit={(event) => { event.preventDefault(); onSave(draft) }}>
    <label className="field-wide">Title<input autoFocus value={draft.title} onChange={(event) => update('title', event.target.value)} required /></label>
    <label>Publisher<input value={draft.publisher} onChange={(event) => update('publisher', event.target.value)} /></label>
    <label>Genre<input value={draft.genre} onChange={(event) => update('genre', event.target.value)} placeholder="e.g. Cooperative" /></label>
    <label>Min players<input type="number" min="1" max="99" value={draft.minPlayers} onChange={(event) => update('minPlayers', Number(event.target.value))} /></label>
    <label>Max players<input type="number" min="1" max="99" value={draft.maxPlayers} onChange={(event) => update('maxPlayers', Number(event.target.value))} /></label>
    <label>Min. minutes<input type="number" min="1" value={draft.minMinutes} onChange={(event) => update('minMinutes', Number(event.target.value))} /></label>
    <label>Max. minutes<input type="number" min="1" value={draft.maxMinutes} onChange={(event) => update('maxMinutes', Number(event.target.value))} /></label>
    <label className="field-wide">Barcode <span className="optional-label">OPTIONAL</span><input value={draft.barcode ?? ''} onChange={(event) => update('barcode', event.target.value || null)} /></label>
    <button className="button button-primary field-wide save-game-button" disabled={saveBusy}>{saveBusy ? 'Adding...' : 'Add to my shelf'}<Plus size={17} /></button>
  </form>
}

function AdminView({ users, appTitle, setAppTitle, target, setTarget, password, setPassword, onSavePassword, onSaveSettings }: {
  users: Array<{ id: string; email: string; username: string; role: string }>
  appTitle: string
  setAppTitle: (value: string) => void
  target: string
  setTarget: (value: string) => void
  password: string
  setPassword: (value: string) => void
  onSavePassword: () => void
  onSaveSettings: () => void
}) {
  return <section className="admin-page"><div className="page-heading admin-heading"><div><p className="eyebrow">SITE MANAGEMENT</p><h1>Admin<span className="heading-period">.</span></h1><p className="heading-copy">Manage accounts and shared settings.</p></div><span className="admin-badge"><ShieldCheck size={16} /> ADMINISTRATOR</span></div>
    <div className="admin-grid"><section className="admin-section"><div className="admin-section-heading"><div><h2>User accounts</h2><p>{users.length} registered accounts</p></div><span className="admin-section-icon"><Users size={18} /></span></div><div className="user-list">{users.map((user) => <div className="user-row" key={user.id}><span className="avatar user-avatar">{(user.username || user.email || '?').slice(0, 1).toUpperCase()}</span><div className="user-details"><strong>{user.username || 'New member'}</strong><small>{user.email}</small></div><span className={`role-pill ${user.role === 'admin' ? 'role-admin' : ''}`}>{user.role}</span></div>)}{users.length === 0 && <div className="admin-empty">User list appears after connecting Supabase.</div>}</div><div className="admin-form-block"><h3>Set temporary password</h3><p>The user will be required to set a new password at their next sign-in.</p><label>Account<select value={target} onChange={(event) => setTarget(event.target.value)}><option value="">Choose a user...</option>{users.map((user) => <option value={user.id} key={user.id}>{user.username || user.email}</option>)}</select></label><label>Temporary password<input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} placeholder="At least 12 characters" /></label><button className="button button-secondary" disabled={!target || password.length < 12} onClick={onSavePassword}>Set password</button></div></section>
      <section className="admin-section settings-section"><div className="admin-section-heading"><div><h2>Site settings</h2><p>Small details across the application.</p></div><span className="admin-section-icon settings-icon"><Settings2 size={18} /></span></div><label>Application name<input value={appTitle} onChange={(event) => setAppTitle(event.target.value)} maxLength={40} /></label><button className="button button-secondary" onClick={onSaveSettings}>Save settings</button><div className="admin-security-note"><ShieldCheck size={17} /><p><strong>Protected admin actions</strong><span>Password resets and settings changes run on Supabase Edge Functions. The service key stays server-side.</span></p></div></section>
    </div>
  </section>
}

function Modal({ title, subtitle, children, onClose, closeable = true }: { title: string; subtitle: string; children: ReactNode; onClose: () => void; closeable?: boolean }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && closeable) onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeable, onClose])
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && closeable) onClose() }}><section className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header className="modal-header"><div><p className="eyebrow">YOUR COLLECTION</p><h2 id="modal-title">{title}</h2><p>{subtitle}</p></div>{closeable && <button className="icon-button modal-close" aria-label="Close dialog" onClick={onClose}><X size={19} /></button>}</header>{children}</section></div>
}

function fromDatabaseGame(row: Record<string, unknown>): Game {
  return {
    id: String(row.id), title: String(row.title ?? ''), publisher: String(row.publisher ?? ''), genre: String(row.genre ?? ''),
    minPlayers: Number(row.min_players ?? 1), maxPlayers: Number(row.max_players ?? 4), minMinutes: Number(row.min_minutes ?? 30),
    maxMinutes: Number(row.max_minutes ?? 60), yearPublished: row.year_published == null ? null : Number(row.year_published),
    description: String(row.description ?? ''), imageUrl: row.image_url == null ? null : String(row.image_url),
    barcode: row.barcode == null ? null : String(row.barcode), location: String(row.location ?? 'Unassigned'),
    ownedSince: String(row.created_at ?? new Date().toISOString()),
  }
}

function toDatabaseGame(game: LookupGame) {
  return {
    title: game.title, publisher: game.publisher, genre: game.genre, min_players: game.minPlayers,
    max_players: game.maxPlayers, min_minutes: game.minMinutes, max_minutes: game.maxMinutes,
    year_published: game.yearPublished, description: game.description, image_url: game.imageUrl,
    barcode: game.barcode, location: 'Unassigned',
  }
}

export default App
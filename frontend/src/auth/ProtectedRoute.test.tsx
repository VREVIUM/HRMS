import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ProtectedRoute } from './ProtectedRoute'
import { useAuth } from './AuthContext'

vi.mock('./AuthContext', () => ({
  useAuth: vi.fn(),
}))

const mockedUseAuth = vi.mocked(useAuth)

function renderRoute() {
  return render(
    <MemoryRouter initialEntries={['/private']}>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/private" element={<div>Private content</div>} />
        </Route>
        <Route path="/login" element={<div>Login page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('ProtectedRoute', () => {
  const baseAuth = {
    user: null,
    login: vi.fn(),
    verifyMfaLogin: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }

  beforeEach(() => {
    mockedUseAuth.mockReset()
  })

  it('shows a restoring state while the session is loading', () => {
    mockedUseAuth.mockReturnValue({ ...baseAuth, status: 'loading' })
    renderRoute()

    expect(screen.getByText('Restoring session...')).toBeInTheDocument()
  })

  it('redirects anonymous visitors to login', () => {
    mockedUseAuth.mockReturnValue({ ...baseAuth, status: 'anonymous' })
    renderRoute()

    expect(screen.getByText('Login page')).toBeInTheDocument()
  })

  it('renders the protected content for authenticated users', () => {
    mockedUseAuth.mockReturnValue({ ...baseAuth, status: 'authenticated' })
    renderRoute()

    expect(screen.getByText('Private content')).toBeInTheDocument()
  })
})

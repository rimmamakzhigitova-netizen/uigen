import { vi, describe, it, expect, beforeEach } from 'vitest'
import { SignJWT } from 'jose'

vi.mock('server-only', () => ({}))

const mockSet = vi.fn()
const mockGet = vi.fn()
const mockDelete = vi.fn()

vi.mock('next/headers', () => ({
  cookies: vi.fn(() =>
    Promise.resolve({
      set: mockSet,
      get: mockGet,
      delete: mockDelete,
    })
  ),
}))

import { createSession, getSession, deleteSession, verifySession } from '../src/lib/auth'
import { NextRequest } from 'next/server'

const JWT_SECRET = new TextEncoder().encode('development-secret-key')

async function signToken(payload: Record<string, unknown>, expiresIn = '7d') {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime(expiresIn)
    .setIssuedAt()
    .sign(JWT_SECRET)
}

describe('auth', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('createSession', () => {
    it('sets the auth-token cookie with a valid JWT', async () => {
      await createSession('user-123', 'user@example.com')

      expect(mockSet).toHaveBeenCalledOnce()
      const [name, token] = mockSet.mock.calls[0]
      expect(name).toBe('auth-token')
      expect(token.split('.')).toHaveLength(3)
    })

    it('encodes userId and email in the JWT payload', async () => {
      await createSession('user-abc', 'test@example.com')

      const [, token] = mockSet.mock.calls[0]
      const payloadBase64 = token.split('.')[1]
      const payload = JSON.parse(Buffer.from(payloadBase64, 'base64url').toString())

      expect(payload.userId).toBe('user-abc')
      expect(payload.email).toBe('test@example.com')
    })

    it('sets httpOnly, sameSite lax, and path /', async () => {
      await createSession('user-123', 'user@example.com')

      const [, , options] = mockSet.mock.calls[0]
      expect(options.httpOnly).toBe(true)
      expect(options.sameSite).toBe('lax')
      expect(options.path).toBe('/')
    })

    it('sets cookie expiry approximately 7 days from now', async () => {
      const before = Date.now()
      await createSession('user-123', 'user@example.com')
      const after = Date.now()

      const [, , options] = mockSet.mock.calls[0]
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000
      expect(options.expires.getTime()).toBeGreaterThanOrEqual(before + sevenDaysMs - 1000)
      expect(options.expires.getTime()).toBeLessThanOrEqual(after + sevenDaysMs + 1000)
    })

    it('does not set secure flag outside production', async () => {
      // NODE_ENV is 'test' in vitest
      await createSession('user-123', 'user@example.com')

      const [, , options] = mockSet.mock.calls[0]
      expect(options.secure).toBe(false)
    })

    it('sets secure flag in production', async () => {
      const original = process.env.NODE_ENV
      Object.defineProperty(process.env, 'NODE_ENV', { value: 'production', configurable: true })

      await createSession('user-123', 'user@example.com')

      const [, , options] = mockSet.mock.calls[0]
      expect(options.secure).toBe(true)

      Object.defineProperty(process.env, 'NODE_ENV', { value: original, configurable: true })
    })
  })

  describe('getSession', () => {
    it('returns null when no cookie is present', async () => {
      mockGet.mockReturnValue(undefined)

      expect(await getSession()).toBeNull()
    })

    it('returns null when cookie value is an empty string', async () => {
      mockGet.mockReturnValue({ value: '' })

      expect(await getSession()).toBeNull()
    })

    it('returns the session payload for a valid token', async () => {
      const token = await signToken({
        userId: 'user-123',
        email: 'user@example.com',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      })
      mockGet.mockReturnValue({ value: token })

      const session = await getSession()
      expect(session?.userId).toBe('user-123')
      expect(session?.email).toBe('user@example.com')
    })

    it('returns null for an expired token', async () => {
      const token = await new SignJWT({ userId: 'user-123', email: 'user@example.com' })
        .setProtectedHeader({ alg: 'HS256' })
        .setExpirationTime(Math.floor(Date.now() / 1000) - 1) // 1 second in the past
        .setIssuedAt()
        .sign(JWT_SECRET)
      mockGet.mockReturnValue({ value: token })

      expect(await getSession()).toBeNull()
    })

    it('returns null for a malformed token', async () => {
      mockGet.mockReturnValue({ value: 'not.a.valid.jwt' })

      expect(await getSession()).toBeNull()
    })

    it('returns null for a token signed with a different secret', async () => {
      const wrongSecret = new TextEncoder().encode('wrong-secret')
      const token = await new SignJWT({ userId: 'user-123' })
        .setProtectedHeader({ alg: 'HS256' })
        .setExpirationTime('7d')
        .setIssuedAt()
        .sign(wrongSecret)
      mockGet.mockReturnValue({ value: token })

      expect(await getSession()).toBeNull()
    })

    it('returns null for a token with a tampered payload', async () => {
      const validToken = await signToken({ userId: 'user-123', email: 'user@example.com' })
      const [header, , signature] = validToken.split('.')
      const tamperedPayload = Buffer.from(
        JSON.stringify({ userId: 'attacker', email: 'evil@example.com', exp: 9999999999 })
      ).toString('base64url')
      mockGet.mockReturnValue({ value: `${header}.${tamperedPayload}.${signature}` })

      expect(await getSession()).toBeNull()
    })
  })

  describe('deleteSession', () => {
    it('deletes the auth-token cookie', async () => {
      await deleteSession()

      expect(mockDelete).toHaveBeenCalledOnce()
      expect(mockDelete).toHaveBeenCalledWith('auth-token')
    })
  })

  describe('verifySession', () => {
    it('returns null when no auth-token cookie in the request', async () => {
      const request = new NextRequest('http://localhost/api/test')

      expect(await verifySession(request)).toBeNull()
    })

    it('returns the session payload for a valid token in the request', async () => {
      const token = await signToken({ userId: 'user-456', email: 'api@example.com' })
      const request = new NextRequest('http://localhost/api/test', {
        headers: { Cookie: `auth-token=${token}` },
      })

      const session = await verifySession(request)
      expect(session?.userId).toBe('user-456')
      expect(session?.email).toBe('api@example.com')
    })

    it('returns null for an expired token in the request', async () => {
      const token = await new SignJWT({ userId: 'user-123' })
        .setProtectedHeader({ alg: 'HS256' })
        .setExpirationTime(Math.floor(Date.now() / 1000) - 1)
        .setIssuedAt()
        .sign(JWT_SECRET)
      const request = new NextRequest('http://localhost/api/test', {
        headers: { Cookie: `auth-token=${token}` },
      })

      expect(await verifySession(request)).toBeNull()
    })

    it('returns null for a malformed token in the request', async () => {
      const request = new NextRequest('http://localhost/api/test', {
        headers: { Cookie: 'auth-token=garbage.token.value' },
      })

      expect(await verifySession(request)).toBeNull()
    })

    it('returns null for a token signed with the wrong secret in the request', async () => {
      const wrongSecret = new TextEncoder().encode('wrong-secret')
      const token = await new SignJWT({ userId: 'user-123' })
        .setProtectedHeader({ alg: 'HS256' })
        .setExpirationTime('7d')
        .setIssuedAt()
        .sign(wrongSecret)
      const request = new NextRequest('http://localhost/api/test', {
        headers: { Cookie: `auth-token=${token}` },
      })

      expect(await verifySession(request)).toBeNull()
    })

    it('ignores unrelated cookies and returns null without auth-token', async () => {
      const request = new NextRequest('http://localhost/api/test', {
        headers: { Cookie: 'session=abc123; theme=dark' },
      })

      expect(await verifySession(request)).toBeNull()
    })
  })
})

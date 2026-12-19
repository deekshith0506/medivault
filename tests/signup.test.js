// Self-registration + admin verification (demo-mode store)
import { describe, it, expect, beforeEach } from 'vitest'
import { signUpUser, loginEmail, reviewRegistration, login, logout, getState, resetDemo } from '../src/lib/store.js'

const base = { name: 'Ravi Kumar', email: 'ravi@example.com', phone: '9876543210', password: 'secret123', confirm: 'secret123' }
const doctor = { ...base, role: 'doctor', name: 'Dr. Meera Rao', email: 'meera@example.com', regNo: 'KMC-123456', council: 'Karnataka Medical Council', qualification: 'MBBS, MD' }
const find = (email) => getState().users.find((u) => u.email === email)

describe('Sign up', () => {
  beforeEach(() => { logout(); resetDemo(); logout() })
  it('patient account is active at once, gets a PAT id and is signed in', async () => {
    const r = await signUpUser({ ...base, age: '34', allergies: 'Penicillin, NSAID' })
    expect(r.ok).toBe(true); expect(r.pending).toBeUndefined()
    const u = find('ravi@example.com')
    expect(u.role).toBe('patient'); expect(u.active).toBe(true); expect(u.pid).toMatch(/^PAT-\d{4}$/); expect(u.allergies).toEqual(['Penicillin', 'NSAID'])
    expect(getState().session.id).toBe(u.id)
  })
  it('rejects bad input', async () => {
    expect((await signUpUser({ ...base, email: 'nope' })).ok).toBe(false)
    expect((await signUpUser({ ...base, password: 'short', confirm: 'short' })).ok).toBe(false)
    expect((await signUpUser({ ...base, confirm: 'different1' })).ok).toBe(false)
    expect((await signUpUser({ ...doctor, regNo: '' })).ok).toBe(false)
  })
  it('cannot sign up as admin or manager', async () => {
    await signUpUser({ ...base, role: 'admin' }); expect(find('ravi@example.com').role).toBe('patient')
  })
  it('duplicate email is refused', async () => {
    await signUpUser(base); logout()
    expect((await signUpUser(base)).reason).toMatch(/already exists/)
  })
})

describe('Doctor / pharmacist verification', () => {
  beforeEach(() => { logout(); resetDemo(); logout() })
  it('doctor sign-up is locked and pending, and cannot sign in', async () => {
    const r = await signUpUser(doctor)
    expect(r.pending).toBe(true); expect(getState().session).toBeNull()
    const u = find('meera@example.com'); expect(u.active).toBe(false); expect(u.verification).toBe('pending'); expect(u.credentials.regNo).toBe('KMC-123456')
    const l = await loginEmail('meera@example.com', 'secret123'); expect(l.ok).toBe(false); expect(l.reason).toMatch(/waiting for admin verification/)
  })
  it('only the admin can approve', async () => {
    await signUpUser(doctor); const u = find('meera@example.com')
    await login('u2', 'demo-password')   // pharmacist
    expect(reviewRegistration(u.id, true).ok).toBe(false)
  })
  it('admin approval unlocks the account', async () => {
    await signUpUser(doctor); const u = find('meera@example.com')
    await login('u1', 'demo-password')   // admin
    expect(reviewRegistration(u.id, true).ok).toBe(true); logout()
    expect((await loginEmail('meera@example.com', 'secret123')).ok).toBe(true)
    expect(getState().session.role).toBe('doctor')
  })
  it('rejection needs a reason and keeps the account locked', async () => {
    await signUpUser({ ...doctor, role: 'pharmacist', regNo: 'KSPC-1' }); const u = find('meera@example.com')
    await login('u1', 'demo-password')
    expect(reviewRegistration(u.id, false, '').ok).toBe(false)
    expect(reviewRegistration(u.id, false, 'Not found in council register').ok).toBe(true); logout()
    const l = await loginEmail('meera@example.com', 'secret123'); expect(l.ok).toBe(false); expect(l.reason).toMatch(/not approved: Not found/)
  })
})

import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { pool } from '../db.js'

const SECRET = process.env.SESSION_SECRET || 'dev-only-secret-change-me'
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export class HttpError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}

export const normalizeEmail = (email) => String(email || '').trim().toLowerCase()
export const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
export const PRO_EMAIL_DOMAIN = '@gs2e.ci'
export const isProEmail = (email) => isValidEmail(email) && normalizeEmail(email).endsWith(PRO_EMAIL_DOMAIN)
export const cleanText = (value, max = 200) => String(value ?? '').trim().slice(0, max)
export const PASSWORD_MIN_LENGTH = 8
export const isValidPassword = (pwd) => typeof pwd === 'string' && pwd.length >= PASSWORD_MIN_LENGTH

export function generateAccessCode(length = 6) {
  const bytes = crypto.randomBytes(length)
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')
}

export function generatePassword() {
  const part = generateAccessCode(4)
  const digits = String(crypto.randomInt(100, 999))
  return `Dsd-${part}${digits}`
}

export const hashSecret = (value) => bcrypt.hash(value, 10)
export const compareSecret = (value, hash) => (hash ? bcrypt.compare(value, hash) : Promise.resolve(false))

export const signToken = (payload, expiresIn) => jwt.sign(payload, SECRET, { expiresIn })
export function verifyToken(token, type) {
  try {
    const payload = jwt.verify(token, SECRET)
    return payload.type === type ? payload : null
  } catch {
    return null
  }
}

export async function getSettings(db = pool) {
  const { rows } = await db.query('SELECT key, value FROM settings')
  return Object.fromEntries(rows.map((r) => [r.key, r.value]))
}

export async function setSettings(values, db = pool) {
  for (const [key, value] of Object.entries(values)) {
    await db.query(
      `INSERT INTO settings(key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [key, value == null ? '' : String(value)]
    )
  }
}

export function registrationState(settings, now = new Date()) {
  const deadline = settings.registration_deadline ? new Date(settings.registration_deadline) : null
  const manuallyClosed = settings.registrations_closed === 'true'
  const deadlinePassed = deadline && !Number.isNaN(deadline.getTime()) && now >= deadline
  return {
    open: !manuallyClosed && !deadlinePassed,
    deadline: deadline && !Number.isNaN(deadline.getTime()) ? deadline.toISOString() : null,
    reason: manuallyClosed ? 'manual' : deadlinePassed ? 'deadline' : null
  }
}

export async function audit(actor, action, entity, entityId, details, db = pool) {
  await db.query(
    'INSERT INTO audit_logs(actor, action, entity, entity_id, details) VALUES ($1, $2, $3, $4, $5)',
    [actor || 'system', action, entity || null, entityId || null, details ? JSON.stringify(details) : null]
  )
}

export async function notify({ type = 'info', title, message = '', gameId = null, isPublic = true }, db = pool) {
  await db.query(
    'INSERT INTO notifications(type, title, message, game_id, is_public) VALUES ($1, $2, $3, $4, $5)',
    [type, title, message, gameId, isPublic]
  )
}

export function toCsv(rows, columns) {
  const escape = (v) => {
    const s = v == null ? '' : String(v)
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '\uFEFF' + [columns.map((c) => escape(c.label)).join(';'), ...rows.map((r) => columns.map((c) => escape(r[c.key])).join(';'))].join('\r\n')
}

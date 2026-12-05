import type { SelectableRole } from '@/hooks/useAuth';

/**
 * Temporary Demo Registration feature toggle.
 * Set to false or delete this file & its usages in AuthPage / useAuth when removing demo sign-ups.
 */
export const DEMO_SIGNUP_ENABLED = true;

const ROLE_DISPLAY_TR: Record<SelectableRole, string> = {
  musteri: 'Demo Müşteri',
  tasiyici: 'Demo Taşıyıcı',
  surucu: 'Demo Sürücü',
};

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function buildDemoSignupPayload(role: SelectableRole, customFullName?: string) {
  const shortTag = randomHex(2).toUpperCase();
  const suffix = `${Date.now().toString(36)}-${randomHex(3)}`;
  const email = `demo.${role}.${suffix}@demo.yukdeposu.app`;
  const password = `Yd!${randomHex(8)}9a`;
  const trimmedName = customFullName?.trim() ?? '';
  const fullName =
    trimmedName.length >= 2 ? trimmedName.slice(0, 100) : `${ROLE_DISPLAY_TR[role]} ${shortTag}`;

  return {
    email,
    password,
    fullName,
    role,
  };
}

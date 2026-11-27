// Pure authorization rules (no I/O) so they can be unit-tested. The API enforces these server-side.
export type Role = 'dev' | 'junior' | 'admin' | 'user';
export const ROLES: Role[] = ['dev', 'junior', 'admin', 'user'];
export const PERMISSION_KEYS = ['manageStories', 'manageUsers', 'manageAdmins', 'viewHistory', 'viewActivity'] as const;
export type PermKey = (typeof PERMISSION_KEYS)[number];
export type Perms = Partial<Record<PermKey, boolean>>;
export interface Person { id: string; role: Role; permissions: Perms; isOriginal: boolean }
export const MAX_ADDITIONAL_DEV = 3; // excludes the original DEV
export const MAX_JUNIOR = 10;
export const DEFAULT_ADMIN_PERMS: Record<PermKey, boolean> = {
  manageStories: true, manageUsers: true, manageAdmins: true, viewHistory: true, viewActivity: true,
};
export interface Denial { status: number; message: string }

export function can(u: Pick<Person, 'role' | 'permissions'>, p: PermKey): boolean {
  if (u.role === 'dev' || u.role === 'junior') return true;
  if (u.role === 'admin') return u.permissions?.[p] === true; // must be explicitly granted
  return false;
}

export interface Counts { additionalDev: number; junior: number }

export function roleChangeDenial(actor: Person, target: Person, newRole: Role, counts: Counts): Denial | null {
  if (!ROLES.includes(newRole)) return { status: 422, message: 'Unknown role.' };
  if (target.isOriginal) return { status: 403, message: 'The original DEV account is protected and cannot be changed.' };
  if (actor.id === target.id) {
    return newRole === 'user' && actor.role !== 'user' ? null : { status: 403, message: 'You can only demote your own account.' };
  }
  if (target.role === newRole) return { status: 409, message: 'Account already has that role.' };
  if (actor.role === 'dev') {
    if (newRole === 'dev' && counts.additionalDev >= MAX_ADDITIONAL_DEV)
      return { status: 409, message: 'Maximum of 3 additional DEV accounts (besides the original DEV) reached.' };
    if (newRole === 'junior' && counts.junior >= MAX_JUNIOR)
      return { status: 409, message: `Maximum of ${MAX_JUNIOR} Junior DEV accounts reached.` };
    return null;
  }
  if (actor.role === 'junior') {
    if (target.role === 'dev' || target.role === 'junior') return { status: 403, message: 'Junior DEV cannot change DEV or Junior DEV accounts.' };
    if (newRole === 'dev' || newRole === 'junior') return { status: 403, message: 'Only a DEV can assign developer roles.' };
    return null;
  }
  if (actor.role === 'admin') {
    if (!can(actor, 'manageUsers')) return { status: 403, message: 'You were not granted user management.' };
    if (target.role === 'dev' || target.role === 'junior' || newRole === 'dev' || newRole === 'junior')
      return { status: 403, message: 'Admins cannot manage developer roles.' };
    if ((newRole === 'admin' || target.role === 'admin') && !can(actor, 'manageAdmins'))
      return { status: 403, message: 'You were not granted admin management.' };
    return null;
  }
  return { status: 403, message: 'Insufficient role.' };
}

/** Applies to deleting or disabling an account. */
export function accountRemovalDenial(actor: Person, target: Person): Denial | null {
  if (target.isOriginal) return { status: 403, message: 'The original DEV account is protected.' };
  if (actor.id === target.id) return { status: 403, message: 'You cannot do this to your own account.' };
  if (actor.role === 'dev') return null;
  if (target.role === 'dev' || target.role === 'junior') return { status: 403, message: 'Only a DEV can do this to developer accounts.' };
  if (actor.role === 'junior') return null;
  if (actor.role === 'admin') {
    if (!can(actor, 'manageUsers')) return { status: 403, message: 'You were not granted user management.' };
    if (target.role === 'admin' && !can(actor, 'manageAdmins')) return { status: 403, message: 'You were not granted admin management.' };
    return null;
  }
  return { status: 403, message: 'Insufficient role.' };
}

export function permissionEditDenial(actor: Person, target: Person): Denial | null {
  if (actor.role !== 'dev') return { status: 403, message: 'Only a DEV can configure admin permissions.' };
  if (target.role !== 'admin') return { status: 400, message: 'Permissions apply to admin accounts only.' };
  return null;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { Person, Role, DEFAULT_ADMIN_PERMS, can, roleChangeDenial, accountRemovalDenial, permissionEditDenial } from '../src/policy';

const p = (id: string, role: Role, extra: Partial<Person> = {}): Person => ({ id, role, permissions: { ...DEFAULT_ADMIN_PERMS }, isOriginal: false, ...extra });
const none = { additionalDev: 0, junior: 0 };
const original = p('orig', 'dev', { isOriginal: true });
const dev = p('dev2', 'dev'), junior = p('j1', 'junior'), junior2 = p('j2', 'junior'), admin = p('a1', 'admin'), user = p('u1', 'user');

test('users have no admin abilities', () => {
  assert.equal(can(user, 'manageStories'), false);
  assert.ok(roleChangeDenial(user, admin, 'user', none));
  assert.ok(accountRemovalDenial(user, admin));
  assert.ok(permissionEditDenial(user, admin));
});
test('admin cannot remove or demote DEV / Junior DEV / original DEV', () => {
  for (const t of [original, dev, junior]) {
    assert.ok(roleChangeDenial(admin, t, 'user', none), 'demote ' + t.role);
    assert.ok(accountRemovalDenial(admin, t), 'delete ' + t.role);
  }
});
test('junior cannot remove or demote DEV or other Junior DEV, nor mint developers', () => {
  assert.ok(roleChangeDenial(junior, dev, 'user', none));
  assert.ok(roleChangeDenial(junior, original, 'user', none));
  assert.ok(roleChangeDenial(junior, junior2, 'user', none));
  assert.ok(accountRemovalDenial(junior, dev));
  assert.ok(accountRemovalDenial(junior, junior2));
  assert.ok(roleChangeDenial(junior, user, 'junior', none));
  assert.ok(roleChangeDenial(junior, user, 'dev', none));
});
test('junior manages admins and users, and can demote themselves', () => {
  assert.equal(roleChangeDenial(junior, user, 'admin', none), null);
  assert.equal(roleChangeDenial(junior, admin, 'user', none), null);
  assert.equal(roleChangeDenial(junior, junior, 'user', none), null);
  assert.ok(roleChangeDenial(junior, junior, 'dev', none), 'no self-promotion');
});
test('DEV manages permitted roles', () => {
  assert.equal(roleChangeDenial(dev, junior, 'user', none), null);
  assert.equal(roleChangeDenial(dev, user, 'admin', none), null);
  assert.equal(roleChangeDenial(dev, p('d3', 'dev'), 'user', none), null);
  assert.equal(accountRemovalDenial(dev, junior), null);
});
test('original DEV is untouchable, even by DEVs and themselves', () => {
  assert.ok(roleChangeDenial(dev, original, 'user', none));
  assert.ok(roleChangeDenial(original, original, 'user', none));
  assert.ok(accountRemovalDenial(dev, original));
});
test('limit: at most 3 additional DEVs (original excluded)', () => {
  assert.equal(roleChangeDenial(original, user, 'dev', { additionalDev: 2, junior: 0 }), null);
  assert.equal(roleChangeDenial(original, user, 'dev', { additionalDev: 3, junior: 0 })?.status, 409);
});
test('limit: junior cap', () => {
  assert.equal(roleChangeDenial(dev, user, 'junior', { additionalDev: 0, junior: 10 })?.status, 409);
});
test('users and admins cannot self-promote', () => {
  assert.ok(roleChangeDenial(user, user, 'admin', none));
  assert.ok(roleChangeDenial(admin, admin, 'dev', none));
  assert.equal(roleChangeDenial(admin, admin, 'user', none), null);
});
test('admin permissions are enforced when revoked', () => {
  const limited = p('a2', 'admin', { permissions: { ...DEFAULT_ADMIN_PERMS, manageUsers: false } });
  assert.equal(can(limited, 'manageUsers'), false);
  assert.ok(roleChangeDenial(limited, user, 'admin', none));
  assert.ok(accountRemovalDenial(limited, user));
  const noAdmins = p('a3', 'admin', { permissions: { ...DEFAULT_ADMIN_PERMS, manageAdmins: false } });
  assert.ok(roleChangeDenial(noAdmins, user, 'admin', none));
  assert.ok(roleChangeDenial(noAdmins, admin, 'user', none));
  assert.equal(can(p('a4', 'admin', { permissions: {} }), 'manageStories'), false, 'ungranted = denied');
});
test('only DEV edits admin permissions, only on admins', () => {
  assert.equal(permissionEditDenial(dev, admin), null);
  assert.ok(permissionEditDenial(junior, admin));
  assert.ok(permissionEditDenial(admin, admin));
  assert.ok(permissionEditDenial(dev, user));
});

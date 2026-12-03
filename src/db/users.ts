import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { roleAuditLog, users } from './schema.ts';

export type DbUser = typeof users.$inferSelect;

const BOOTSTRAP_ADMIN_EMAILS = new Set(['pedroalenzinho@gmail.com']);

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
): Promise<DbUser> {
  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing[0]) {
      const current = existing[0];
      const shouldUpdateEmail = current.email !== email;
      const shouldPromoteOwner =
        BOOTSTRAP_ADMIN_EMAILS.has(email.toLowerCase()) && current.role !== 'admin';

      if (shouldUpdateEmail || shouldPromoteOwner) {
        const updated = await db
          .update(users)
          .set({
            email,
            ...(shouldPromoteOwner ? { role: 'admin', department: 'mudur' } : {}),
            updatedAt: new Date(),
          })
          .where(eq(users.id, current.id))
          .returning();
        return updated[0];
      }
      return current;
    }

    // Check if any admin exists yet; first user or bootstrap email gets admin role
    const existingAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'admin'))
      .limit(1);

    const isInitialAdmin =
      BOOTSTRAP_ADMIN_EMAILS.has(email.toLowerCase()) || existingAdmins.length === 0;

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName: displayName || email.split('@')[0],
        role: isInitialAdmin ? 'admin' : 'musteri',
        department: isInitialAdmin ? 'mudur' : null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();

    const createdUser = inserted[0];

    if (createdUser) {
      await db.insert(roleAuditLog).values({
        userId: createdUser.id,
        action: isInitialAdmin ? 'initial_admin_assigned' : 'user_registered',
        role: createdUser.role,
        department: createdUser.department,
        changedBy: createdUser.id,
      });
    }

    return createdUser;
  } catch (error) {
    console.error('Failed to sync user in database:', error);
    throw new Error('Kullanıcı profili senkronize edilemedi.', { cause: error });
  }
}

// Repositories hold ALL SQL. Controllers call these functions and never write SQL.
// Each factory receives the db connection, which keeps them testable with ':memory:'.

export function createUserRepository(db) {
  const insert = db.prepare(
    'INSERT INTO users (full_name, email, password_hash) VALUES (@fullName, @email, @passwordHash)'
  );
  const byId = db.prepare('SELECT id, full_name, email, created_at FROM users WHERE id = ?');
  // password_hash is only returned by the login lookup, never by general queries.
  const byEmailForLogin = db.prepare('SELECT * FROM users WHERE email = ?');

  const byIdWithHash = db.prepare('SELECT * FROM users WHERE id = ?');
  const updateProfile = db.prepare('UPDATE users SET full_name = @fullName, email = @email WHERE id = @id');
  const updateHash = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?');

  return {
    findByIdForLogin: (id) => byIdWithHash.get(id),
    /** Throws SQLITE_CONSTRAINT_UNIQUE when the email belongs to another account. */
    updateProfile(id, { fullName, email }) {
      updateProfile.run({ id, fullName, email: email.trim().toLowerCase() });
      return byId.get(id);
    },
    updatePassword(id, passwordHash) {
      updateHash.run(passwordHash, id);
    },
    create({ fullName, email, passwordHash }) {
      const info = insert.run({ fullName, email: email.trim().toLowerCase(), passwordHash });
      return byId.get(info.lastInsertRowid);
    },
    findById: (id) => byId.get(id),
    findByEmailForLogin: (email) => byEmailForLogin.get(email.trim().toLowerCase()),
  };
}
